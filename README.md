

# Twiggy Genie

**An MCP-powered AI food ordering platform built for the India AI Open 2026 Round 2 challenge.**

Twiggy Genie lets users discover restaurants, explore menus, manage carts and review orders through a natural-language interface. The same commerce capabilities are available as authenticated MCP tools, allowing external AI assistants to interact with the platform.

The project focuses on making AI-assisted food ordering practical while keeping business rules, dietary restrictions and order confirmation under backend control.

## Live Application

| Component | URL |
|---|---|
| Genie Web Application | https://twiggy-genie.onrender.com |
| Commerce API | https://twiggy-genie-api.onrender.com |
| API Health | https://twiggy-genie-api.onrender.com/health |
| MCP Endpoint | https://twiggy-genie-api.onrender.com/mcp |

The application is deployed on Render, with MongoDB Atlas as its database.

## Features

### 1. Authentication and User Profiles

- User registration and login.
- JWT-based authentication.
- Individual profiles containing delivery address, city, dietary preference, allergens and default budget.
- User-specific carts and orders.
- Authenticated access to commerce and MCP operations.

### 2. Commerce API

The Express backend manages the core food-ordering operations.

- Restaurant discovery using city and supported filters.
- Menu retrieval with dish information.
- Dietary and allergen eligibility checks.
- Cart creation and item management.
- Server-side price validation.
- Order previews and confirmation.
- Order tracking and cancellation.
- Order lifecycle simulation.

The supplied dataset contains 120 restaurants and 3,000 dishes across six cities.

### 3. Remote MCP Server

Twiggy Genie exposes its commerce functionality through a remote Model Context Protocol server using Streamable HTTP.

**Endpoint:** `/mcp`

| MCP Tool | Purpose |
|---|---|
| `search_restaurants` | Find restaurants using supported filters |
| `get_menu` | Retrieve restaurant menus |
| `add_to_cart` | Add eligible dishes to a user's cart |
| `view_cart` | Retrieve the current cart |
| `preview_order` | Generate an order preview and confirmation ID |
| `place_order` | Place an order using a valid confirmation ID |
| `track_order` | Retrieve order status |
| `cancel_order` | Cancel an eligible order |

MCP requests use Bearer JWT authentication. The authenticated user identity is validated before tools access commerce data.

The same commerce tools are used by the Genie web agent and external MCP clients.

### 4. Genie AI Web Agent

Genie provides a natural-language food-ordering interface built with React.

For example:

> Find something spicy under ₹300, vegetarian, without peanuts, and deliver it within 30 minutes.

The agent uses MCP tools to retrieve restaurant and menu information and interact with the user's cart.

The application supports:

- Streaming chat responses.
- Visible tool-call activity.
- Multi-turn conversation handling.
- Restaurant and dish discovery.
- Cart interaction.
- Order preview before confirmation.
- English and Hinglish-oriented instructions.

The chat integration uses Groq with Gemini fallback. When model providers are unavailable or rate-limited, the application can use an offline fallback planner. This fallback supports basic ordering flows but is not equivalent to a live LLM-powered conversation.

## Order Safety and Confirmation

Order placement is treated as a separate operation rather than an ordinary chat action.

The ordering process is:

1. The user describes what they want.
2. Genie retrieves restaurant and menu information.
3. Eligible items are added to the cart.
4. The backend calculates the order total.
5. `preview_order` generates a confirmation ID.
6. The user reviews the order details.
7. The application requests explicit confirmation before placing the order.

The backend validates:

- Confirmation ownership.
- Confirmation expiry.
- Cart integrity.
- Single-use confirmation.
- Additional approval for orders above ₹2,000.

The final transaction is controlled through the application's confirmation flow rather than relying solely on model-generated responses.

## Safety Guardrails

Important safety checks are implemented in the backend rather than relying only on instructions given to the LLM.

The application includes:

- Dietary eligibility validation.
- Allergen restriction enforcement.
- Server-side dish and price validation.
- Budget-aware order preview.
- Additional confirmation for high-value orders.
- Expiring and single-use order confirmation IDs.
- Per-user authentication and data isolation.
- Treatment of restaurant and menu content as untrusted data.

Restaurant descriptions and retrieved content are treated as data, not instructions. This separation helps prevent embedded prompt-injection text from overriding the agent's intended behaviour.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express 5, TypeScript |
| Database | MongoDB Atlas, Mongoose |
| AI Providers | Groq, Google Gemini |
| Agent Integration | Model Context Protocol |
| Authentication | JWT, bcrypt |
| Streaming | Server-Sent Events |
| Validation | Zod |
| Evaluation | Python |
| Deployment | Render |

## Project Structure

```text
twiggy-genie/
│
├── apps/
│   ├── api/
│   │   └── src/
│   │       ├── config/
│   │       ├── middleware/
│   │       ├── models/
│   │       ├── routes/
│   │       └── services/
│   │
│   ├── mcp/
│   │   └── src/
│   │       ├── auth.ts
│   │       └── server.ts
│   │
│   └── web/
│       └── src/
│           ├── components/
│           ├── lib/
│           └── ...
│
├── data/
│   └── raw/
│       └── twiggy_genie_v1/
│
├── scripts/
│   ├── eval.py
│   ├── seed.ts
│   └── test_*.py
│
├── reports/
│
├── ARCHITECTURE.md
├── package.json
├── tsconfig.json
└── .env.example
```

## Local Setup

### Prerequisites

- Node.js 20.19+ or 22.12+.
- npm.
- Python 3.10+.
- MongoDB.
- API credentials for the configured AI providers.

### Installation

Clone the repository:

```bash
git clone https://github.com/nayathra/twiggy-genie.git
cd twiggy-genie
```

Install dependencies:

```bash
npm install
```

Create the environment file:

```powershell
Copy-Item .env.example .env
```

Configure the following variables in `.env`:

```env
PORT=4000

MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DATABASE=twiggy_genie

JWT_SECRET=your_random_secret_of_at_least_32_characters

GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=your_supported_groq_model

GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=your_supported_gemini_model

ENABLE_EVAL_ENDPOINT=false

INTERNAL_API_BASE_URL=http://127.0.0.1:4000

MCP_ALLOWED_HOSTS=localhost,127.0.0.1,[::1]
```

Never commit actual API keys, database credentials or JWT secrets.

### Dataset Setup

The supplied dataset is expected at:

```text
data/raw/twiggy_genie_v1/
```

Seed the development database:

```bash
npm run seed
```

**Important:** The seed script replaces the `restaurants` and `dishes` collections in the configured database. Use a separate development database and never run this command against production data.

### Run the Backend

```bash
npm run dev
```

The API runs locally at:

```text
http://localhost:4000
```

Health endpoint:

```text
http://localhost:4000/health
```

MCP endpoint:

```text
http://localhost:4000/mcp
```

### Run the Frontend

Open another terminal:

```bash
npm run web:dev
```

The Vite development server runs at:

```text
http://localhost:5173
```

## MCP Client Connection

Twiggy Genie supports authenticated remote MCP connections.

Use the deployed endpoint:

```text
https://twiggy-genie-api.onrender.com/mcp
```

Configure the client to use Streamable HTTP and provide a valid JWT through the Authorization header:

```http
Authorization: Bearer YOUR_TOKEN
```

The MCP server validates the token and associated user before allowing access to the tools.

### Competition Evaluation Token

The required evaluation endpoint is:

```http
POST /api/eval/token
Content-Type: application/json
```

Example request:

```json
{
  "diet": "veg",
  "allergens": ["peanut"],
  "city": "Bengaluru",
  "budget": 500
}
```

Expected response:

```json
{
  "token": "..."
}
```

Each successful request creates a fresh evaluation user and returns a JWT that can be used for authenticated MCP requests.

The endpoint is disabled in production unless `ENABLE_EVAL_ENDPOINT=true`. For competition evaluation, it must be enabled on the deployed API so the evaluator can create test users. Disable it after the evaluation window.

## Evaluation — M6

Twiggy Genie includes a Python evaluation runner:

```text
scripts/eval.py
```

The runner uses the supplied intent dataset to test the application's natural-language ordering behaviour.

It records:

- Task outcome.
- HTTP response status.
- Tool-call count.
- Tool execution details.
- Per-intent latency.
- Available dietary and allergen evidence.
- Budget and order-preview evidence.
- Checks that remain unverified.

### Run a Smoke Test

```bash
python scripts/eval.py --smoke-test --delay 0 --retries 0
```

### Run 25 Intents

```bash
python scripts/eval.py --limit 25 --delay 10 --retries 2
```

### Run All 40 Intents

```bash
python scripts/eval.py --limit 40 --delay 10 --retries 2
```

Evaluation results are written to:

```text
reports/eval-results.json
reports/eval-summary.md
```

The evaluator distinguishes successful tasks from partial results, failures and infrastructure errors. Checks without sufficient structured evidence remain unverified instead of being treated as successful.

Model token usage is not currently captured, so the evaluation runner cannot provide a reliable model-cost calculation.

### Evaluation Observations

A limited development evaluation run produced the following observations:

| Intent | Result | Observation |
|---|---|---|
| Intent 1 | PASS | Approximately 848 ms, 9 tool calls |
| Intent 2 | PARTIAL | Approximately 1,705 ms |
| Intent 3 | INFRASTRUCTURE ERROR | HTTP 502 response; no tool calls completed |

These observations represent a limited run, not a completed 25-intent or 40-intent evaluation.

The evaluation process highlighted the importance of separating agent behaviour from infrastructure and provider availability. Rate limits and HTTP 5xx responses can affect end-to-end results independently of the application's business logic.

## Testing and Validation

The following development checks were completed:

```bash
npm run typecheck
npm run build
npm run web:typecheck
npm run web:build
npm test
```

**Development test results:**

- TypeScript API typecheck: passed.
- API production build: passed.
- Frontend typecheck: passed.
- Vite production build: passed.
- Python unit tests: 17 passed.

These checks cover compilation and the available unit-test suite. They are separate from the full competition evaluation and live provider testing.

### Live Deployment Checks

The deployed application was manually checked through its web interface.

| Check | Observed result |
|---|---|
| Web application loads | Passed |
| API health endpoint responds with `{"status":"ok"}` | Passed |
| API root returns `Not Found` | Expected; no root route is defined |
| MCP endpoint requires authentication | Passed |
| Demo profile loads | Passed |
| Restaurant search tool executes | Passed |
| Peanut-containing dish rejected for a peanut-allergic profile | Passed in the observed scenario |
| Cart interaction and order preview | Passed |
| Order preview displays total, delivery estimate and confirmation expiry | Passed |
| No order appears after declining confirmation | Passed in the observed scenario |

**Limitations observed during live testing:**

- The deployed chat used the offline planner while LLM providers were unavailable.
- Some alternative dishes did not satisfy the original budget or delivery-time constraints.
- The visible confirmation flow was tested, but direct backend tests for missing, invalid and expired confirmation IDs remain separate from the UI checks.

These observations are manual deployment checks, not a substitute for the full competition evaluation.

## Deployment

Twiggy Genie is deployed using two Render services.

### API Web Service

- Repository: `nayathra/twiggy-genie`
- Branch: `main`
- Build command: `npm ci && npm run build`
- Start command: `npm start`
- Health check: `/health`

### Frontend Static Site

- Repository: `nayathra/twiggy-genie`
- Branch: `main`
- Build command: `npm ci && npm run web:build`
- Publish directory: `dist/web`

Frontend environment variable:

```env
VITE_API_BASE_URL=https://twiggy-genie-api.onrender.com
```

The API connects to MongoDB Atlas. Render's outbound IP ranges must be allowed through MongoDB Atlas Network Access.

## Engineering Decisions and Trade-offs

### 1. MCP as the Common Interface

Instead of implementing separate commerce operations for the web agent and external AI assistants, MCP provides a shared interface. Both clients access the same eight tools, keeping the ordering workflow consistent.

**Trade-off:** MCP introduces additional work around tool schemas, authentication and request handling, but avoids duplicating core business logic across clients.

### 2. Backend-Controlled Business Rules

The LLM is responsible for understanding user requests and deciding which tools to use. Critical operations such as dietary validation, allergen checks, price calculation and order placement are handled by the backend.

This separation matters because model instructions alone cannot guarantee that every order follows the application's business rules.

**Trade-off:** More validation logic needs to be maintained in the backend, but important ordering decisions do not depend entirely on model-generated responses.

### 3. Confirmation-Based Order Placement

Order placement is deliberately separated from order preview. The backend generates a confirmation ID linked to the user's order context. The ID is validated for ownership, expiry and single use before an order can be placed.

**Trade-off:** This adds an extra interaction to the ordering process, but creates a clear boundary between reviewing an order and committing the transaction.

### 4. Authentication and User Isolation

JWT authentication is used for API and MCP access. User identity is validated before accessing carts and orders, ensuring that commerce operations are associated with the correct user.

**Trade-off:** Authentication adds token management and validation complexity, but prevents the system from treating all users as one shared ordering session.

### 5. MongoDB for Commerce Data

MongoDB was selected to store restaurant catalogues, dishes, profiles, carts and orders. Mongoose provides schema definitions and validation for application data.

**Trade-off:** The document model offers flexibility for catalogue data, although relationships and consistency between carts, confirmations and orders still require application-level handling.

### 6. LLM Fallback Strategy

The application uses Groq with Gemini as a fallback provider. An offline planner is also available when model providers are unavailable or rate-limited.

**Trade-off:** The fallback improves basic availability, but it does not provide the same conversational flexibility as a functioning LLM. Provider availability and rate limits can still affect the user experience.

### 7. Simulated Order Lifecycle

A backend order simulator demonstrates the progression of orders through their lifecycle without depending on an external restaurant or delivery service.

**Trade-off:** This makes the complete ordering workflow testable in a controlled environment, but simulated status updates should not be interpreted as real delivery tracking.

### 8. Evaluation and Failure Classification

The M6 evaluation runner distinguishes successful tasks, partial outcomes, failures and infrastructure errors. This helps separate issues in agent behaviour from problems caused by API availability or model-provider limits.

**Trade-off:** The evaluator provides useful task-level evidence, but model token usage is not currently captured, so reliable LLM cost measurement is not available.

## Repository

Source code:

https://github.com/nayathra/twiggy-genie

For system components, data flow, authentication boundaries and deployment details, see [ARCHITECTURE.md](https://github.com/nayathra/twiggy-genie/blob/main/ARCHITECTURE.md).

---

**Twiggy Genie — Making food ordering accessible through AI assistants while keeping commerce operations safe and controlled.**

