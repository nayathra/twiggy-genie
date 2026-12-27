# Twiggy Genie

MCP-powered AI food-ordering assistant built with TypeScript, Express, MongoDB, React, and LLM tool calling. Twiggy Genie discovers restaurants and menus, checks dietary and allergen eligibility, manages a cart, previews checkout, and keeps final order placement behind an explicit confirmation step.

## Core capabilities

- Restaurant discovery by city and supported filters.
- Menu retrieval with dish-level dietary and allergen eligibility.
- Cart operations backed by database prices and server-side validation.
- Secure order previews with expiring, single-use confirmation tokens.
- Additional explicit confirmation for orders above ₹2,000.
- Order tracking and cancellation through authenticated APIs.
- MCP tools exposed over Streamable HTTP at `/mcp`.
- Groq model integration with Gemini fallback.

## Architecture

- **API:** Express 5 + TypeScript (`apps/api`)
- **MCP server:** Model Context Protocol tools (`apps/mcp`)
- **Web client:** React + Vite (`apps/web`)
- **Database:** MongoDB + Mongoose
- **Evaluation:** Python intent runner (`scripts/eval.py`)

The chat agent is not given the `place_order` tool. A separate authenticated confirmation endpoint accepts an explicit approval and a valid preview confirmation ID. The backend validates ownership, expiry, cart integrity, replay protection, and high-value confirmation.

## Prerequisites

- Node.js compatible with the installed Vite version (Node.js 20.19+ or 22.12+ recommended).
- npm.
- Python 3.10+.
- A running MongoDB instance.
- API keys for the configured model providers.

## Local setup

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Create your local environment file:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Set `MONGODB_URI`, `MONGODB_DATABASE`, `JWT_SECRET`, and your provider API keys in `.env`. Keep `.env` private; it is ignored by Git.

4. Import the supplied dataset into the explicitly configured database:

   ```powershell
   npm run seed
   ```

   The seed script replaces the `restaurants` and `dishes` collections in the database named by `MONGODB_DATABASE`. Verify the URI and database name before running it.

5. Start the API:

   ```powershell
   npm run dev
   ```

   API health: `http://127.0.0.1:4000/health`  
   MCP endpoint: `http://127.0.0.1:4000/mcp`

6. In a second terminal, start the web client:

   ```powershell
   npm run web:dev
   ```

## Automated test token and MCP client

For the competition harness, create a fresh evaluation user:

```bash
curl -X POST http://127.0.0.1:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

The response is `{"token":"..."}`. Keep the token private. Use it as the Bearer token when connecting an MCP client to `https://YOUR_API_HOST/mcp` (or the local `http://127.0.0.1:4000/mcp` during development). In MCP Inspector, choose Streamable HTTP, enter the MCP URL, and configure an Authorization header with `Bearer YOUR_TOKEN`. The MCP server validates the JWT and user record on each authenticated request.

The evaluation-token endpoint is intentionally disabled in production unless `ENABLE_EVAL_ENDPOINT=true`; do not enable it on a public production deployment just to expose test credentials. Provide the competition harness with a controlled evaluation environment instead.

## Deployment checklist

- Deploy the API and MCP endpoint over HTTPS with a dedicated MongoDB database.
- Set `MONGODB_URI`, `MONGODB_DATABASE`, `JWT_SECRET`, provider keys, `PORT`, and `MCP_ALLOWED_HOSTS` in the hosting provider's secret/environment settings.
- Set `INTERNAL_API_BASE_URL` when MCP handlers call a separately hosted API.
- Set the web client's API origin and restrict CORS to the web origin.
- Keep `ENABLE_EVAL_ENDPOINT` disabled on production.
- Verify `/health`, MCP authentication, `tools/list`, and read-only restaurant/menu calls after deployment.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for component boundaries and deployment topology.

## Validation commands

```powershell
npm run typecheck
npm run build
npm run web:typecheck
npm run web:build
python -m py_compile .\scripts\eval.py
```

## M6 evaluation

The evaluator reads `data/raw/twiggy_genie_v1/intents.json`, checks the local API, creates a fresh evaluation user for each intent, and submits chat requests. It writes:

- `reports/eval-results.json`
- `reports/eval-summary.md`

Run a connectivity smoke test first:

```powershell
python .\scripts\eval.py --smoke-test --delay 0 --retries 0
```

Run the required evaluation set only after the smoke test and provider quota checks:

```powershell
python .\scripts\eval.py --limit 25 --delay 10 --retries 2
```

Use `--limit 40` to run the full supplied dataset. The report deliberately marks checks as unverified when the API response does not expose sufficient structured evidence. Do not describe unverified assertions as passed. Model token usage is not currently captured, so evaluation cost is reported as unavailable.

## Safety notes

- Never commit `.env`, API keys, database credentials, or JWT secrets.
- Use a dedicated development database for seeding and evaluation.
- The seed script deletes and replaces the `restaurants` and `dishes` collections in its configured database.
- The disposable-user evaluation endpoint returns 404 in production unless `ENABLE_EVAL_ENDPOINT=true` is explicitly set. Keep it disabled in production unless you have a controlled reason to enable it.
- Do not expose test credentials in a production deployment.
- A successful chat response alone does not prove dietary, allergen, budget, or prompt-injection correctness; validate those behaviors with backend evidence.

## Project status

Build and typecheck commands should be run in the target environment before release. Evaluation metrics belong in this README only after a real run has completed and its generated report has been reviewed.
