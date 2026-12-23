# Twiggy + Genie

AI-powered food ordering platform combining a production-style Next.js commerce backend, a stateless authenticated remote MCP server, and a conversational Genie assistant with strict server-side safety enforcement.

> **Core Engineering Principle:** *The AI proposes. The backend validates. The database records. The user authorizes.*

## Features

- **Twiggy Commerce Platform:** Restaurant discovery (120 restaurants across 6 cities), menus (3,000 dishes), filtering by city/cuisine/diet/price/ETA/open status, live cart, order preview, atomic order placement, timestamp-simulated order tracking, and cancellation.
- **Genie AI Assistant:** Multi-turn conversational interface with visible live tool calls, streaming NDJSON responses, conversation persistence, and automatic **Groq → FreeAI** provider-level fallback.
- **Authenticated Remote MCP Server (`/mcp`):** Stateless Streamable HTTP endpoint built with the official TypeScript MCP SDK exposing the exact 8 required tools:
  1. `search_restaurants`
  2. `get_menu`
  3. `add_to_cart`
  4. `view_cart`
  5. `preview_order`
  6. `place_order`
  7. `track_order`
  8. `cancel_order`
- **Mandatory Evaluation Endpoint (`POST /api/eval/token`):** Mints a fresh synthetic evaluation user and SHA-256-hashed bearer token for each request.
- **Backend-Enforced Safety:**
  - Strict dietary enforcement (`veg`, `jain`, `eggetarian`, `nonveg` — never assumes veg = Jain)
  - Normalized allergen rejection + conservative dish-name checks + cross-contact disclosure
  - Prompt-injection detection & stripping on untrusted restaurant descriptions
  - Single-use, user-scoped, cart-version-bound confirmation IDs
  - Separate explicit high-value escalation gate for orders exceeding **₹2,000**

## Tech Stack

- **Framework / Backend:** Next.js 15 (App Router) + React 19 + TypeScript
- **Styling:** Tailwind CSS v4 + Lucide Icons
- **Database / ORM:** PostgreSQL (Neon-compatible) + Drizzle ORM (exact paise integer arithmetic)
- **MCP:** `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport`)
- **AI Providers:** Groq (`openai/gpt-oss-120b`) primary + FreeAI (`auto/coding:free`) fallback
- **Validation & Auth:** Zod + bcryptjs + SHA-256 hashed bearer tokens
- **Testing:** Vitest (unit + real PostgreSQL/PGlite integration & security tests)
- **Supporting Python Tooling:** Dataset inspection, validation, evaluation runner, and reporting

## Quick Start

```bash
# 1. Install dependencies
pnpm install

# 2. Configure environment variables
cp .env.example .env.local
# Fill in DATABASE_URL (Neon Postgres), GROQ_API_KEY, FREEAI_API_KEY, and strong secrets

# 3. Push schema & seed dataset (idempotent)
pnpm db:seed

# 4. Run development server
pnpm dev
```

Open `http://localhost:3000`.

> When `DATABASE_URL` is unset in local development, the app automatically initializes an embedded PostgreSQL instance via PGlite and seeds the 120 restaurants and 3,000 dishes automatically so local verification works out of the box. Production deployments on Vercel connect directly to Neon PostgreSQL via `DATABASE_URL`.

## Commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Start Next.js dev server |
| `pnpm build` | Build production Next.js app |
| `pnpm typecheck` | Run TypeScript strict type checking |
| `pnpm test` | Run unit, integration, MCP, and security tests |
| `pnpm db:seed` | Idempotently create tables and import Twiggy dataset |
| `pnpm eval:inspect` | Inspect dataset schema, counts, and prompt injections |
| `pnpm eval:validate` | Validate dataset referential integrity and constraints |
| `pnpm eval:run` | Run Python evaluation script against a live server |

## MCP & Evaluation Endpoint

```bash
# Mint a fresh eval user bearer token
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"profile":{"diet":"veg","allergens":["peanut"],"city":"Bhopal","budget":500}}'
```

Then connect any MCP client (MCP Inspector, Claude Desktop, Cursor) to `https://YOUR_DOMAIN/mcp` with:

```text
Authorization: Bearer <token>
```

## Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — System design, database schema, ETA & confirmation flows
- [SECURITY.md](./SECURITY.md) — Threat model, auth, token hashing, prompt-injection & safety enforcement
- [EVALUATION.md](./EVALUATION.md) — Dataset stats, evaluation methodology, and safety acceptance criteria
