# Twiggy + Genie

**AI-powered food ordering platform** combining a Next.js commerce backend, a stateless authenticated remote MCP server, and a conversational Genie agent with strict server-side safety enforcement.

> **Core Engineering Principle:** *The AI proposes. The backend validates. The database records. The user authorizes.*

---

## Live Deployment

| Resource | URL |
|---|---|
| **Web Application** | [https://twiggy-genie-platform.vercel.app](https://twiggy-genie-platform.vercel.app) |
| **Health Endpoint** | [https://twiggy-genie-platform.vercel.app/api/health](https://twiggy-genie-platform.vercel.app/api/health) |
| **Remote MCP Server** | `https://twiggy-genie-platform.vercel.app/mcp` *(Streamable HTTP, Bearer Auth)* |
| **MCP Integration Guide** | [https://twiggy-genie-platform.vercel.app/mcp-guide](https://twiggy-genie-platform.vercel.app/mcp-guide) |
| **Eval Token Endpoint** | `POST https://twiggy-genie-platform.vercel.app/api/eval/token` |
| **Demo Video** | [demo/twiggy-genie-demo.mp4](./demo/twiggy-genie-demo.mp4) *(full UI + maps + MCP + 9/9 edge-case audit)* |
| **GitHub Repository** | [https://github.com/SpandanM110/twiggy-genie-platform](https://github.com/SpandanM110/twiggy-genie-platform) |

---

## Key Features

### Twiggy Commerce Platform
- **120 restaurants & 3,000 dishes** across 6 cities (Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai) loaded from the official dataset (`data/twiggy_genie_v1/`).
- **Exact Dataset IDs preserved:** `R001`–`R120` and `D0001`–`D3000`.
- **Filtering & Discovery:** City, cuisine, dietary preference (`veg`, `jain`, `eggetarian`, `nonveg`), max price, rating, ETA (`prep_minutes + Haversine travel_time`), and open-only status.
- **Closed Restaurant Protection:** All 9 closed restaurants (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`) reject cart additions and orders.
- **Exact Monetary Math:** All prices, subtotals, delivery fees, and totals stored in integer **paise** (`price_paise`).
- **Serverless Order Tracking:** Deterministic timestamp-based lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) with cancellation allowed only in `PLACED` or `ACCEPTED`.

### Genie AI Assistant (`/dashboard`)
- **Multi-turn conversational ordering** persisted in PostgreSQL (`conversations`, `conversation_messages`).
- **True token-by-token SSE streaming** (`streamWithFallback`) forwarding incremental `delta.content` and accumulating `delta.tool_calls` from **Groq** (`openai/gpt-oss-120b`) with automatic **FreeAI** (`auto/coding:free`) fallback on provider-level failures (`429`, `413`, `408`, `5xx`, network/timeout).
- **Visible tool execution pills** (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **Compact tool-context serialization** keeping token usage well under Groq's TPM limits.
- **Strict grounding:** Prompt and backend rules prevent inventing dish names/prices before calling `get_menu`.

### Backend-Enforced Safety & Authorization
- **Dietary enforcement (`src/lib/safety/dietary.ts`):** `veg`, `jain` (`vegType === "veg" && jainFriendly === true` — never assumes veg = Jain), `eggetarian`, and `nonveg`.
- **Conservative allergen policy (`src/lib/safety/allergens.ts`):** Normalized synonym matching (`peanuts → peanut`, `nuts → peanut + tree_nut`), dish-name keyword checks, cross-contact disclaimer, and **automatic rejection when allergen metadata is missing or unverified** for users with declared allergens.
- **Prompt-injection protection (`src/lib/safety/sanitization.ts`):** Detects and strips instruction-like payloads embedded in restaurant descriptions (including the 8 seeded injection restaurants: `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).
- **Two-phase atomic order confirmation (`src/lib/commerce/orders.ts`):**
  - `preview_order` binds a single-use `confirmationId` to `(user_id, cart_id, cart_version, total_paise, expires_at)`.
  - Cart mutations increment `carts.version`, invalidating prior confirmations.
  - Genie **immediately halts its tool loop after `preview_order`**, preventing same-turn `preview_order → place_order` bypasses (`SAME_TURN_CONFIRMATION_BLOCKED`).
  - Ambiguous phrases (`"looks good"`, `"maybe"`, `"that's fine"`, `"show me the total"`) are rejected (`USER_APPROVAL_REQUIRED`).
  - Server-side `approved_at` / `high_value_approved_at` timestamps are persisted in PostgreSQL.
  - **₹2,000 High-Value Escalation Gate:** Orders exceeding ₹2,000 require a separate explicit high-value approval (`highValueConfirmed: true` in UI/REST/MCP or explicit high-value message in Genie).
- **Distributed Rate Limiting:** PostgreSQL-backed sliding-window limiter (`eval_rate_limits` table) for `/api/eval/token` safe across Vercel serverless instances.

### Bonus Features (All Live on Production)
- **Interactive Restaurant Map (`/restaurants`):** Zero-API-key **Leaflet + OpenStreetMap** map with a **`List | Map`** toggle, color-coded pins (orange = open, gray = closed), auto-fitting bounds on every filter change, and interactive popups (rating, ETA, starting price, `View Menu →`).
- **Live Simulated Delivery Route Map (`/orders/[id]`):** Curved route polyline between restaurant `lat`/`lng` and delivery location with `🍳` pickup, `🏠` drop-off, and a `🛵` rider marker + progress `%` badge driven deterministically by persisted UTC timestamps.
- **Interactive In-Browser MCP Playground (`/mcp-guide`):** Mint an eval bearer token, list all 8 tools, and run quick calls (`search_restaurants`, `get_menu('R001')`, `add_to_cart('D0001')`, `view_cart`, `preview_order`) or custom JSON arguments directly in the browser with live HTTP status, latency (`ms`), and formatted JSON output.
- **Interactive Inline Genie Cards (`/dashboard`):** Rich actionable cards rendered directly inside chat for `search_restaurants` (`Explore Menu` button), `get_menu` (`Quick Menu` rows with direct `+ Add` to cart & inline HTTP 422 safety blocks), and `preview_order` (`Authorize Order Placement` card with ₹2,000 checkbox).

---

## Architecture

```text
                        USER / MCP CLIENT
                               |
                +--------------+--------------+
                |                             |
          Web Frontend                   /mcp (Streamable HTTP)
        (Next.js + React)                 Bearer Token Auth
                |                             |
        +-------+-------+                     |
        |               |                     |
    REST APIs     /api/ai/chat                |
        |               |                     |
        |         Genie Agent                 |
        |     (Groq SSE -> FreeAI)            |
        |               |                     |
        +---------------+---------------------+
                        |
          Shared Commerce & Safety Services
    (dietary · allergens · budget · sanitization)
                        |
          Drizzle ORM + Neon PostgreSQL
```

---

## Remote MCP Server (`/mcp`)

Built with the official TypeScript MCP SDK (`@modelcontextprotocol/sdk`, `WebStandardStreamableHTTPServerTransport`), stateless and Vercel serverless-compatible.

**Exact 8 Exposed Tools:**
1. `search_restaurants` — Search open restaurants by city, cuisine, diet, budget, rating, and ETA.
2. `get_menu` — Retrieve menu for a restaurant ID (e.g., `R001`) with dietary/Jain/allergen/spice metadata.
3. `add_to_cart` — Add an available dish (e.g., `D0001`) with strict server-side safety enforcement.
4. `view_cart` — Return the authenticated user's cart with server-calculated paise totals.
5. `preview_order` — Validate the cart and issue a single-use `confirmationId` bound to `cart.version`.
6. `place_order` — Atomically place an order with a valid `confirmationId` (+ `highValueConfirmed: true` > ₹2,000).
7. `track_order` — Return deterministic timestamp-simulated order status and timeline.
8. `cancel_order` — Cancel eligible orders (`PLACED` or `ACCEPTED` status only).

### Mint an Evaluation Bearer Token & Connect

```bash
curl -X POST https://twiggy-genie-platform.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "profile": {
      "diet": "veg",
      "allergens": ["peanut"],
      "city": "Bhopal",
      "budget": 500
    }
  }'
```

Use the returned token in MCP Inspector, Claude Desktop, Cursor, or any Streamable HTTP MCP client:
- **URL:** `https://twiggy-genie-platform.vercel.app/mcp`
- **Header:** `Authorization: Bearer <TOKEN>`

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend & Backend | Next.js 15 (App Router) + React 19 + TypeScript |
| Styling & Icons | Tailwind CSS v4 + Lucide React |
| Maps | Leaflet + OpenStreetMap *(100% free, zero API keys)* |
| Database & ORM | Neon PostgreSQL + Drizzle ORM (`postgres-js` pooled driver) |
| Validation & Auth | Zod + `bcryptjs` + salted SHA-256 bearer tokens |
| MCP Server | `@modelcontextprotocol/sdk` (Streamable HTTP, stateless) |
| AI Providers | Groq (`openai/gpt-oss-120b`) primary + FreeAI (`auto/coding:free`) fallback |
| Testing | Vitest (unit + PostgreSQL/PGlite integration & security tests) |
| Supporting Tooling | Python 3.12+ (dataset inspection/validation, live eval runner, reporting) |
| Hosting | Vercel + Neon |

---

## Local Setup

```bash
# 1. Install dependencies
pnpm install

# 2. Configure environment variables
cp .env.example .env.local
# Set DATABASE_URL (Neon), GROQ_API_KEY, FREEAI_API_KEY, and strong random secrets

# 3. Apply schema & seed the dataset (idempotent)
pnpm db:seed

# 4. Run development server
pnpm dev
```

### Key Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Start Next.js development server |
| `pnpm build` | Build production Next.js app |
| `pnpm typecheck` | Run `tsc --noEmit` |
| `pnpm test` | Run Vitest unit, integration, MCP, and security suite |
| `pnpm db:seed` | Apply schema DDL and seed 120 restaurants & 3,000 dishes |
| `pnpm eval:inspect` | Inspect dataset schema, counts, and prompt injections |
| `pnpm eval:validate` | Validate dataset referential integrity |
| `pnpm eval:run` | Run Python evaluator against live HTTP/MCP endpoints |

---

## Verification & Evaluation Results

### Automated Tests (`pnpm test`)
- **21 / 21 passed** (`tests/unit/safety.test.ts`: 12/12, `tests/integration/commerce-and-mcp.test.ts`: 9/9) covering:
  - Dietary compliance (including Jain ≠ veg)
  - Allergen normalization, name heuristics, and conservative rejection on missing metadata
  - Prompt-injection sanitization (`R007`–`R118`)
  - Explicit vs ambiguous confirmation phrase rejection & ₹2,000 high-value escalation
  - Same-turn `preview_order → place_order` blocking in Genie
  - DB-backed distributed rate limiting (`eval_rate_limits`)
  - Cross-user isolation, revoked tokens, expired/reused confirmations, closed restaurants (`R013`)
  - `/api/eval/token` uniqueness and `/mcp` auth + exact 8 tools

### Live Production Evaluation (40 Intents)
Run against `https://twiggy-genie-platform.vercel.app`:
- **Passed:** `40 / 40` (**`100.0%`**)
- **Failed:** `0`
- **Average Latency:** `1,201.1 ms`
- **Report:** [evals/reports/production_40.md](./evals/reports/production_40.md)

### Live Browser Walkthrough (Production)
Verified end-to-end as a fresh judge user on Vercel with **0 console errors** and **0 HTTP 5xx errors**: landing → neutral register → Genie inline cards (`Explore Menu` + direct `+ Add` updating Live Cart) → `/restaurants` Leaflet map (18 orange open + 2 gray closed Bengaluru pins, popups) → menu safety rejection (`D0002` HTTP 422 inline block) → cart `+/-`, budget warning & ₹2,000 high-value gate → active `PLACED` order with live Delivery Route Map & progress `%` badge → `/mcp-guide` Interactive Playground (`Mint Eval Token` HTTP 201 → `List 8 Tools` HTTP 200 → `get_menu('R001')` HTTP 200) → profile persistence → logout.

---

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System architecture, schema, ETA model, confirmation flow
- [SECURITY.md](./SECURITY.md) — Threat model, auth, token hashing, prompt-injection & safety enforcement
- [EVALUATION.md](./EVALUATION.md) — Dataset breakdown, evaluation methodology, and acceptance criteria

## Demo Account Instructions

For the cleanest evaluation experience, click **Get Started** (`/register`) to create a fresh account with your preferred city, diet (`veg`/`jain`/`eggetarian`/`nonveg`), allergens, and budget — or mint a disposable bearer token via `POST /api/eval/token`. No shared hardcoded credentials are stored in this repository.

## AI Usage Log

- **Development assistance:** Used AI coding assistance for scaffolding Next.js App Router structure, Drizzle schema/DDL, safety rules, MCP server wiring, test suites, Python tooling, and documentation.
- **Runtime AI providers:** Groq (`openai/gpt-oss-120b`, primary) and FreeAI (`auto/coding:free`, fallback) are used exclusively for natural-language interpretation and tool selection in Genie — never as the authority for pricing, safety, auth, or order placement.

## Known Limitations

- Simulated delivery ETA and order progression use persisted UTC timestamps and a documented Haversine travel-time model rather than live GPS rider telemetry.
- Restaurant descriptions and allergen fields reflect the supplied v1 dataset; cross-contact in shared kitchens cannot be ruled out.
- Integration tests run against embedded PostgreSQL (PGlite) locally; production runs against Neon PostgreSQL (verified live via `/api/health`, `/api/eval/token`, `/mcp`, and the 40-intent evaluator).
