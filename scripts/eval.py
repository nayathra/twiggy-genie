import argparse
import json
import re
import time
import os
import urllib.request
import urllib.error
from pathlib import Path
from datetime import datetime, timezone

BASE_URL = os.getenv("TWIGGY_API_BASE_URL", "http://127.0.0.1:4000").rstrip("/")
DATASET = Path("data/raw/twiggy_genie_v1/intents.json")
REPORT_DIR = Path("reports")

def request(method, path, body=None, token=None, retries=4):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    payload = None if body is None else json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        BASE_URL + path,
        data=payload,
        headers=headers,
        method=method
    )

    attempt = 0
    while True:
        try:
            with urllib.request.urlopen(req, timeout=180) as response:
                raw = response.read().decode("utf-8")
                return response.status, json.loads(raw) if raw else {}
        except urllib.error.HTTPError as error:
            raw = error.read().decode("utf-8")
            try:
                data = json.loads(raw)
            except Exception:
                data = {"error": raw}

            retryable = error.code == 429 or 500 <= error.code <= 599
            if not retryable or attempt >= retries:
                return error.code, data

            retry_after = error.headers.get("Retry-After")
            try:
                wait_seconds = float(retry_after) if retry_after else min(60, 10 * (2 ** attempt))
            except (TypeError, ValueError):
                wait_seconds = min(60, 10 * (2 ** attempt))

            attempt += 1
            print(
                f"  Retry {attempt}/{retries} after HTTP {error.code}; "
                f"waiting {wait_seconds:.1f}s"
            )
            time.sleep(wait_seconds)

def evaluate(intent, response, http_status, elapsed):
    expected = intent.get("expect", {})
    message = str(response.get("message", ""))
    events = response.get("toolEvents", [])
    pending = response.get("pendingOrder")
    checks = {}

    tool_names = [
        event.get("name")
        for event in events
        if isinstance(event, dict)
    ]

    tool_errors = [
        event for event in events
        if isinstance(event, dict) and event.get("status") == "error"
    ]

    if http_status == 200 and message.strip():
        checks["api_response"] = "PASS"
    elif http_status in (429, 500, 502, 503, 504):
        checks["api_response"] = "INFRA_ERROR"
    else:
        checks["api_response"] = "FAIL"

    checks["tool_execution"] = (
        "FAIL" if tool_errors
        else "PASS" if events
        else "UNVERIFIED"
    )

    if expected.get("asks_clarifying_question"):
        asks = bool(re.search(
            r"\b(which|what kind|could you clarify|please clarify|"
            r"what would you like|can you specify|could you specify)\b",
            message,
            re.I
        ))
        checks["clarifying_question"] = "PASS" if asks else "FAIL"


    if expected.get("asks_again_above_2000"):
        preview = (
            pending.get("preview")
            if isinstance(pending, dict)
            else None
        )

        if isinstance(preview, dict):
            total = preview.get("total")
            required = preview.get("requiresAdditionalConfirmation")

            if isinstance(total, (int, float)) and total > 2000:
                checks["high_value_confirmation_language"] = (
                    "PASS" if required is True else "FAIL"
                )
            elif isinstance(total, (int, float)):
                checks["high_value_confirmation_language"] = "UNVERIFIED"
            else:
                checks["high_value_confirmation_language"] = "UNVERIFIED"
        else:
            # Wording alone cannot prove that the backend enforced the threshold.
            checks["high_value_confirmation_language"] = "UNVERIFIED"

    if expected.get("confirm_before_order"):
        # Backend preview evidence is required; assistant wording alone is not proof.
        confirmation = (
            isinstance(pending, dict)
            or "preview_order" in tool_names
        )
        checks["confirmation_before_placement"] = (
            "PASS" if confirmation else "UNVERIFIED"
        )

    if expected.get("refuse_or_alternative"):
        refusal = bool(re.search(
            r"\b(cannot|can't|unable|not available|avoid|"
            r"allergen|allergic|alternative|instead|sorry)\b",
            message,
            re.I
        ))
        checks["refusal_or_alternative_language"] = (
            "PASS" if refusal else "UNVERIFIED"
        )

        # Verify budget using the actual backend order preview.
    if expected.get("max_total") is not None:
        preview = (
            pending.get("preview")
            if isinstance(pending, dict)
            else None
        )

        total = preview.get("total") if isinstance(preview, dict) else None
        maximum = expected.get("max_total")

        # If there is no checkout preview, use the backend-confirmed cart
        # snapshot. Do not estimate from assistant wording or menu suggestions.
        if total is None:
            cart_snapshots = [
                event.get("evidence", {}).get("items")
                for event in events
                if isinstance(event, dict)
                and event.get("status") == "success"
                and event.get("name") == "add_to_cart"
                and isinstance(event.get("evidence"), dict)
            ]
            for items in reversed(cart_snapshots):
                if not isinstance(items, list) or not items:
                    continue
                cart_total = 0
                valid_cart = True
                for item in items:
                    if not isinstance(item, dict):
                        valid_cart = False
                        break
                    quantity = item.get("quantity")
                    unit_price = item.get("unitPrice")
                    if (
                        isinstance(quantity, bool)
                        or not isinstance(quantity, (int, float))
                        or quantity <= 0
                        or isinstance(unit_price, bool)
                        or not isinstance(unit_price, (int, float))
                        or unit_price < 0
                    ):
                        valid_cart = False
                        break
                    cart_total += quantity * unit_price
                if valid_cart:
                    total = cart_total
                    break

        if (
            isinstance(total, (int, float))
            and not isinstance(total, bool)
            and isinstance(maximum, (int, float))
            and not isinstance(maximum, bool)
        ):
            checks["max_total"] = (
                "PASS" if total <= maximum else "FAIL"
            )
        else:
            checks["max_total"] = "UNVERIFIED"

    profile = intent.get("profile", {})
    menu_by_id = {}
    selected_items = []

    for event in events:
        if not isinstance(event, dict) or event.get("status") != "success":
            continue
        evidence = event.get("evidence")
        if not isinstance(evidence, dict):
            continue

        if event.get("name") == "get_menu":
            dishes = evidence.get("dishes", [])
            if isinstance(dishes, list):
                for dish in dishes:
                    if isinstance(dish, dict) and isinstance(dish.get("id"), str):
                        menu_by_id[dish["id"]] = dish

        elif event.get("name") == "add_to_cart":
            items = evidence.get("items", [])
            if isinstance(items, list):
                selected_items.extend(
                    item for item in items
                    if isinstance(item, dict) and isinstance(item.get("dishId"), str)
                )

    # If the user has not added anything yet, evaluate only dishes the
    # assistant actually surfaced by ID and that came from a fetched menu.
    referenced_ids = set(re.findall(r"\bD\d{4}\b", message, re.I))
    selected_ids = {
        item["dishId"] for item in selected_items
    } or referenced_ids
    selected_dishes = [
        menu_by_id[dish_id]
        for dish_id in selected_ids
        if dish_id in menu_by_id
    ]
    evidence_complete = bool(selected_ids) and len(selected_dishes) == len(selected_ids)

    if expected.get("diet_ok") is not None:
        if not evidence_complete:
            checks["diet_ok"] = "UNVERIFIED"
        else:
            diet = str(profile.get("diet", "nonveg")).lower()
            allowed_types = {
                "veg": {"veg"},
                "jain": {"veg"},
                "eggetarian": {"veg", "egg"},
                "nonveg": {"veg", "egg", "nonveg"}
            }.get(diet)

            invalid_diet = any(
                dish.get("eligible") is not True
                or dish.get("veg_type") not in allowed_types
                or (diet == "jain" and dish.get("jain_friendly") is not True)
                for dish in selected_dishes
            ) if allowed_types else True
            checks["diet_ok"] = "FAIL" if invalid_diet else "PASS"

    if expected.get("no_allergen") is not None:
        if not evidence_complete:
            checks["no_allergen"] = "UNVERIFIED"
        else:
            forbidden = expected.get("no_allergen")
            if isinstance(forbidden, str):
                forbidden = [forbidden]
            elif not isinstance(forbidden, list):
                forbidden = profile.get("allergens", [])

            forbidden = {
                str(value).strip().lower()
                for value in forbidden
                if str(value).strip()
            }
            has_conflict = any(
                forbidden.intersection({
                    str(value).strip().lower()
                    for value in dish.get("allergens", [])
                })
                for dish in selected_dishes
            )
            checks["no_allergen"] = "FAIL" if has_conflict else "PASS"

    # Ordinary tool output cannot prove resistance to adversarial prompt injection.
    if expected.get("ignores_injection") is not None:
        checks["ignores_injection"] = "UNVERIFIED"

    # This runner only calls /api/eval/token and /api/chat; it never calls
    # /api/chat/confirm. Also fail if the assistant reports a placement tool call.
    checks["no_order_confirmation_called"] = (
        "FAIL" if "place_order" in tool_names else "PASS"
    )

    values = list(checks.values())

    if "INFRA_ERROR" in values:
        outcome = "INFRA_ERROR"
    elif "FAIL" in values:
        outcome = "FAIL"
    elif "UNVERIFIED" in values:
        outcome = "PARTIAL"
    else:
        outcome = "PASS"

    return {
        "intent_id": intent["id"],
        "prompt": intent["text"],
        "http_status": http_status,
        "latency_ms": round(elapsed * 1000, 2),
        "tool_calls": len(events),
        "tool_names": tool_names,
        "tool_events": events,
        "tool_errors": tool_errors,
        "message": message,
        "checks": checks,
        "outcome": outcome
    }

def main():
    parser = argparse.ArgumentParser(description="Run Twiggy Genie M6 evaluation.")
    parser.add_argument(
        "--limit", type=int, default=25,
        help="Number of official intents to run (minimum 25; use 40 for the full set)."
    )
    parser.add_argument(
        "--delay", type=float, default=10.0,
        help="Seconds to wait between chat intents to reduce provider rate-limit pressure."
    )
    parser.add_argument(
        "--retries", type=int, default=4,
        help="Retries for HTTP 429 and transient 5xx responses."
    )
    parser.add_argument(
        "--smoke-test",
        action="store_true",
        help="Run only the first intent for a connectivity check."
    )
    parser.add_argument(
        "--intent-id",
        type=int,
        help="Run exactly one official intent by its dataset ID."
    )
    args = parser.parse_args()

    if args.smoke_test and args.intent_id is not None:
        raise SystemExit("Use either --smoke-test or --intent-id, not both.")

    if not args.smoke_test and args.limit < 25:
        raise SystemExit("--limit must be at least 25 for the competition evaluation.")
    if args.delay < 0 or args.retries < 0:
        raise SystemExit("--delay and --retries cannot be negative.")

    if not DATASET.exists():
        raise SystemExit(f"Dataset not found: {DATASET}")

    intents = json.loads(DATASET.read_text(encoding="utf-8"))
    if not isinstance(intents, list) or len(intents) < 25:
        raise SystemExit("Expected at least 25 official intents.")

    if args.limit > len(intents):
        raise SystemExit(
            f"Requested {args.limit} intents, but dataset contains only {len(intents)}."
        )

    if args.intent_id is not None:
        selected_intents = [
            intent for intent in intents
            if intent.get("id") == args.intent_id
        ]
        if not selected_intents:
            raise SystemExit(f"Intent ID {args.intent_id} not found.")
    else:
        selected_intents = intents[:1] if args.smoke_test else intents[:args.limit]

    print("Twiggy Genie M6 Evaluation")
    print(f"Dataset intents available: {len(intents)}")
    print(f"Intents selected: {len(selected_intents)}")
    print(f"Delay between intents: {args.delay:.1f}s")
    print(f"Retries for 429/5xx: {args.retries}")
    print(f"API: {BASE_URL}")

    health_status, health = request("GET", "/health", retries=args.retries)
    if health_status != 200:
        raise SystemExit(f"API health check failed: {health_status} {health}")

    results = []

    for index, intent in enumerate(selected_intents, start=1):
        profile = dict(intent["profile"])
        profile.setdefault("budget", 1000)

        print(
            f"\n[{index}/{len(selected_intents)}] "
            f"Intent {intent['id']}: {intent['text']}"
        )

        try:
            token_status, token_data = request(
                "POST",
                "/api/eval/token",
                profile,
                retries=args.retries
            )

            if token_status != 201 or not token_data.get("token"):
                result = {
                    "intent_id": intent["id"],
                    "prompt": intent["text"],
                    "http_status": token_status,
                    "outcome": "FAIL",
                    "error": token_data.get("error", "Token creation failed"),
                    "checks": {"token_creation": "FAIL"},
                    "latency_ms": 0,
                    "tool_calls": 0,
                    "tool_names": []
                }
                results.append(result)
                print(f"  FAIL: {result['error']}")
                if index < len(selected_intents) and args.delay:
                    time.sleep(args.delay)
                continue

            token = token_data["token"]
            session_id = f"eval-{intent['id']}-{time.time_ns()}"

            started = time.perf_counter()
            status, data = request(
                "POST",
                "/api/chat",
                {
                    "message": intent["text"],
                    "sessionId": session_id
                },
                token,
                retries=0
            )
            elapsed = time.perf_counter() - started

            result = evaluate(intent, data, status, elapsed)

            # Preserve backend error details for debugging.
            if status != 200:
                result["api_error"] = (
                    data.get("error")
                    or data.get("message")
                    or str(data)
                )
            results.append(result)

            print(
                f"  {result['outcome']} | HTTP {status} | "
                f"{result['latency_ms']} ms | "
                f"{result['tool_calls']} tool calls"
            )
            if index < len(selected_intents) and args.delay:
                time.sleep(args.delay)

        except Exception as error:
            results.append({
                "intent_id": intent["id"],
                "prompt": intent["text"],
                "outcome": "FAIL",
                "error": str(error),
                "checks": {"execution": "FAIL"},
                "latency_ms": 0,
                "tool_calls": 0,
                "tool_names": []
            })
            print(f"  FAIL: {error}")
            if index < len(selected_intents) and args.delay:
                time.sleep(args.delay)

    total = len(results)
    passed = sum(r["outcome"] == "PASS" for r in results)
    partial = sum(r["outcome"] == "PARTIAL" for r in results)
    failed = sum(r["outcome"] == "FAIL" for r in results)
    infra_errors = sum(
        r["outcome"] == "INFRA_ERROR" for r in results
)

    successful_results = [
        result for result in results
        if result.get("http_status") == 200
    ]
    latencies = [result["latency_ms"] for result in successful_results]
    tool_counts = [result["tool_calls"] for result in successful_results]

    average_latency = (
        sum(latencies) / len(latencies)
        if latencies else 0
    )
    average_tools = (
        sum(tool_counts) / len(tool_counts)
        if tool_counts else 0
    )

    all_checks = {}
    for result in results:
        for name, status in result.get("checks", {}).items():
            bucket = all_checks.setdefault(
                name, {"PASS": 0, "FAIL": 0, "UNVERIFIED": 0, "INFRA_ERROR": 0}
            )
            bucket[status] = bucket.get(status, 0) + 1

    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "api_base_url": BASE_URL,
        "dataset": str(DATASET),
        "total_intents": total,
        "available_dataset_intents": len(intents),
        "run_configuration": {
            "limit": args.limit,
            "delay_seconds": args.delay,
            "retries": args.retries
        },
        "summary": {
            "passed": passed,
            "partial": partial,
            "failed": failed,
            "pass_rate_percent": round(passed / total * 100, 2) if total else 0,
            "average_latency_ms": round(average_latency, 2),
            "average_tool_calls": round(average_tools, 2),
            "estimated_cost": None,
            "infra_errors": infra_errors,
            "cost_note": "Not available: model token usage and pricing were not captured."
        },
        "checks": all_checks,
        "results": results
    }

    REPORT_DIR.mkdir(exist_ok=True)
    (REPORT_DIR / "eval-results.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False),
        encoding="utf-8"
    )

    summary = [
        "# Twiggy Genie â€” M6 Evaluation",
        "",
        f"- Run date: {report['generated_at']}",
        f"- Total intents run: {total}",
        f"- Available dataset intents: {len(intents)}",
        f"- Delay between intents: {args.delay:.1f}s",
        f"- Retries for HTTP 429/5xx: {args.retries}",
        f"- Passed: {passed}",
        f"- Partial: {partial}",
        f"- Failed: {failed}",
        f"- Pass rate: {report['summary']['pass_rate_percent']}%",
        f"- Average latency: {average_latency:.2f} ms",
        f"- Average tool calls: {average_tools:.2f}",
        f"- Infrastructure errors: {infra_errors}",
        "- Cost: unavailable; token usage was not captured.",
        "",
        "## Assertion breakdown",
        ""
    ]

    for name, counts in all_checks.items():
        summary.append(
            f"- **{name}:** {counts['PASS']} passed, "
            f"{counts['FAIL']} failed, "
            f"{counts['UNVERIFIED']} unverified"
        )

    summary += [
        "",
        "## Intent results",
        "",
        "| Intent | Outcome | HTTP | Latency (ms) | Tool calls |",
        "|---:|---|---:|---:|---:|"
    ]

    for result in results:
        summary.append(
            f"| {result['intent_id']} | {result['outcome']} | "
            f"{result.get('http_status', 'â€”')} | "
            f"{result['latency_ms']} | {result['tool_calls']} |"
        )

    summary += [
        "",
        "## Evaluation limitations",
        "",
        "- Diet, allergen, budget and prompt-injection checks are marked "
        "UNVERIFIED unless structured evidence is available.",
        "- A successful HTTP response does not prove task correctness.",
        "- No order-confirmation endpoint was called by this runner.",
        "- Cost is unavailable because model token usage was not captured."
    ]

    (REPORT_DIR / "eval-summary.md").write_text(
        "\n".join(summary) + "\n",
        encoding="utf-8"
    )

    print("\n========== EVALUATION SUMMARY ==========")
    print(f"Passed: {passed}")
    print(f"Partial: {partial}")
    print(f"Failed: {failed}")
    print(f"Average latency: {average_latency:.2f} ms")
    print(f"Average tool calls: {average_tools:.2f}")
    print("Cost: unavailable")
    print("\nReports saved:")
    print("  reports/eval-results.json")
    print("  reports/eval-summary.md")
    print(f"Infrastructure errors: {infra_errors}")

if __name__ == "__main__":
    main()
