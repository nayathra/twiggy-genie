import json
import os
import urllib.request
import urllib.error

BASE_URL = os.getenv("TWIGGY_API_BASE_URL", "http://127.0.0.1:4001").rstrip("/")

def request(method, path, token=None, body=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        BASE_URL + path, data=data, headers=headers, method=method
    )

    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            raw = response.read().decode()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        detail = error.read().decode()
        raise RuntimeError(
            f"{method} {path} returned HTTP {error.code}: {detail}"
        ) from error

def get_items(value):
    if isinstance(value, dict):
        items = value.get("items")
        if isinstance(items, list):
            return items
        for child in value.values():
            result = get_items(child)
            if result is not None:
                return result
    return None

def main():
    print("Staging high-value checkout regression test")
    print("API:", BASE_URL)

    # Create a disposable staging-only profile.
    auth = request("POST", "/api/eval/token", body={
        "profile": {
            "diet": "veg",
            "allergens": [],
            "city": "Mumbai",
            "budget": 400
        }
    })

    token = auth.get("token")
    if not token:
        raise RuntimeError("Evaluation token was not returned.")

    # Find real Mumbai restaurants and eligible Paneer Biryani dishes.
    search = request(
        "GET",
        "/api/restaurants?city=Mumbai&vegetarian=true&limit=50",
        token
    )

    restaurants = search.get("restaurants", [])
    selected = None

    for restaurant in restaurants:
        restaurant_id = restaurant.get("id")
        if not restaurant_id:
            continue

        menu_data = request(
            "GET",
            f"/api/restaurants/{restaurant_id}/menu",
            token
        )

        menu_restaurant = menu_data.get("restaurant", {})
        if not menu_restaurant.get("canOrder"):
            continue

        for dish in menu_data.get("dishes", []):
            name = str(dish.get("name", "")).lower()
            price = dish.get("price")

            if (
                "paneer biryani" in name
                and dish.get("eligible") is True
                and isinstance(price, (int, float))
                and price * 10 > 2000
                and dish.get("id")
            ):
                selected = (menu_restaurant, dish)
                break

        if selected:
            break

    if not selected:
        raise RuntimeError(
            "No eligible, orderable Mumbai Paneer Biryani was found "
            "with a 10-unit total above Rs 2,000."
        )

    restaurant, dish = selected
    print("Restaurant:", restaurant.get("name", restaurant.get("id")))
    print("Dish:", dish.get("name"))
    print("Unit price: Rs", dish["price"])

    # Add 10 units to the disposable user's cart.
    request("POST", "/api/cart/items", token, {
        "dishId": dish["id"],
        "quantity": 10
    })

    # Preview only. This endpoint does not place an order.
    preview = request("POST", "/api/orders/preview", token, {})

    total = preview.get("total")
    requires_confirmation = preview.get("requiresAdditionalConfirmation")

    print("Preview total: Rs", total)
    print("Requires additional confirmation:", requires_confirmation)

    if not isinstance(total, (int, float)) or total <= 2000:
        raise AssertionError("Preview total did not exceed Rs 2,000.")

    if requires_confirmation is not True:
        raise AssertionError(
            "High-value confirmation flag was not true."
        )

    preview_items = preview.get("items", [])
    if not any(item.get("quantity") == 10 for item in preview_items):
        raise AssertionError("Preview did not contain the expected quantity.")

    # Confirm preview did not clear or change the cart.
    cart_response = request("GET", "/api/cart", token)
    cart_items = get_items(cart_response)

    if not isinstance(cart_items, list):
        raise AssertionError("Could not verify cart items after preview.")

    if not any(item.get("quantity") == 10 for item in cart_items):
        raise AssertionError("Cart was not preserved after preview.")

    print("\nPASS: High-value preview threshold verified.")
    print("PASS: 10-unit cart preserved after preview.")
    print("PASS: No order-placement request was made.")

if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("\nFAIL:", error)
        raise SystemExit(1)
