# Twiggy Genie Architecture

## System overview

```text
Claude / Cursor / MCP Inspector                 Twiggy Genie Web
              |                                      |
              | Streamable HTTP + Bearer JWT         | HTTPS / SSE chat
              v                                      v
        MCP endpoint (/mcp) <----------------> Express Commerce API
              |                                      |
              | authenticated user token             | requireAuth
              v                                      v
        MCP tool handlers                       MongoDB
              |                               users / restaurants /
              +---- REST API calls ----------> dishes / carts / orders /
                                              order confirmations
                                                       |
                                                       v
                                             Order lifecycle simulator
```

## Components

### Commerce API

The Express API owns persistent business state and enforces authorization. Authenticated routes use the JWT middleware and derive the user identity from the verified token rather than accepting a user ID from a client request.

- Auth and profile: `apps/api/src/routes/auth.ts`, `apps/api/src/models/User.ts`
- Restaurant and menu discovery: `apps/api/src/routes/restaurants.ts`
- Cart: `apps/api/src/routes/cart.ts`, `apps/api/src/models/Cart.ts`
- Orders and confirmation: `apps/api/src/routes/orders.ts`, `apps/api/src/routes/orderLifecycle.ts`
- Lifecycle simulation: `apps/api/src/services/orderSimulator.ts`

MongoDB collections are represented by Mongoose models. Set `MONGODB_DATABASE` explicitly. The seed script replaces the restaurants and dishes collections in that configured database; never point it at production data.

### MCP server

The remote Streamable HTTP endpoint is mounted at `/mcp`. The bearer token is verified as an HS256 JWT, checked for expiry, and checked against the users collection. Each request creates an MCP server bound to the authenticated token. MCP handlers call the commerce API with that same bearer token, so the API remains the authority for ownership and validation.

Registered tools:

- `search_restaurants`
- `get_menu`
- `add_to_cart`
- `view_cart`
- `preview_order`
- `place_order`
- `track_order`
- `cancel_order`

Restaurant and menu descriptions are untrusted user-controlled/dataset content and are omitted from the MCP/model context. Tool inputs use strict Zod schemas.

### Order confirmation boundary

The agent can prepare a cart and request a preview. A preview produces a confirmation identifier with expiry and cart-integrity binding. Final placement is a separate operation that requires that identifier. The backend validates ownership, expiry, single use, cart integrity, and additional high-value approval. The chat model's tool allowlist intentionally excludes direct order placement; the explicit confirmation route is the final boundary.

### Genie web agent

The React/Vite client talks to the Express chat route. The chat route streams events using Server-Sent Events and emits readable tool-call events. It connects to the same MCP server and uses the same authenticated commerce tools as external MCP clients. The web UI includes chat and cart views.

## Evaluation

`scripts/eval.py` runs the supplied intent dataset against the API. It records HTTP outcome, per-intent latency, tool-call count, and assertion outcomes. Dietary, allergen, and budget checks require structured backend evidence. Prompt-injection resistance cannot be established from a normal successful response alone and must not be counted as proven without a targeted adversarial model test. Token usage/pricing is not currently captured; cost is therefore reported as unavailable, not estimated.

## Deployment configuration

Configure the following in the deployment environment, never in committed files:

- `PORT`: HTTP listener port.
- `MONGODB_URI` and `MONGODB_DATABASE`: isolated deployment database.
- `JWT_SECRET`: random secret of at least 32 characters.
- `GROQ_API_KEY` and/or `GEMINI_API_KEY`, plus model settings.
- `INTERNAL_API_BASE_URL`: internal API URL used by MCP handlers when API and MCP are split across services.
- `MCP_ALLOWED_HOSTS`: comma-separated allowed Host header values for the deployed MCP hostname.
- `ENABLE_EVAL_ENDPOINT`: leave disabled in production; enable only in a controlled evaluation environment.

The API and MCP endpoint must be reachable over HTTPS for remote MCP clients. Configure the frontend's API base URL for the deployed API origin and restrict CORS to the deployed frontend origin before production exposure. Use a separate staging database and secrets. Verify `/health`, bearer-token authentication, MCP `tools/list`, and a read-only restaurant/menu tool call after deployment.

## Security and operational notes

- Never commit `.env`, provider keys, database credentials, JWT secrets, or real user tokens.
- Never seed or evaluate against production collections.
- The evaluation-token endpoint is for controlled evaluation only and should remain disabled in production.
- A successful build or HTTP 200 is not proof of task correctness. Review the generated M6 report and preserve UNVERIFIED outcomes.
