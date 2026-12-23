# Security — Twiggy + Genie

## Core Guarantee

The LLM is **never** the authority for security, authentication, pricing, dietary safety, allergen safety, or order placement. Every sensitive operation is enforced in server-side TypeScript and PostgreSQL transactions.

## Controls

### Authentication & Authorization
- Passwords hashed with `bcryptjs` (salt rounds: 10). Never stored in plaintext.
- Bearer tokens generated via `crypto.randomBytes(32)` and stored **only** as SHA-256 hashes salted with `AUTH_TOKEN_SECRET`.
- Every protected REST endpoint and `/mcp` call derives the user identity solely from the validated token — client/LLM-supplied user IDs are never trusted.
- Strict ownership checks on every cart, confirmation, order tracking, and cancellation query.
- Expired and revoked tokens fail safely with HTTP 401.

### Evaluation Endpoint Protection (`POST /api/eval/token`)
- Controlled by `EVAL_MODE=true` (disabled in production unless explicitly enabled).
- Optional `X-Eval-Key` header verification via `EVAL_API_KEY`.
- Per-IP sliding-window rate limiting.
- Creates isolated synthetic `@eval.twiggy.local` users; never exposes existing user accounts.

### Dietary, Allergen & Budget Enforcement
- **Dietary (`src/lib/safety/dietary.ts`):** Strict check of `veg`, `jain` (`vegType === 'veg' && jainFriendly === true`), `eggetarian`, and `nonveg`.
- **Allergens (`src/lib/safety/allergens.ts`):** Normalizes plurals/synonyms (e.g., `peanuts → peanut`, `nuts → peanut + tree_nut`), enforces structured allergen exclusions, checks conservative dish-name heuristics (e.g., `prawn`, `egg`, `paneer`, `cashew`), and includes a cross-contact disclaimer.
- **Budget & ₹2,000 Escalation (`src/lib/safety/budget.ts`):** Warns above preferred budget and enforces a separate explicit `highValueConfirmed: true` flag when `total > ₹2,000`.

### Prompt Injection Protection
- All restaurant descriptions and external text are treated as untrusted data.
- `sanitizeRestaurantDescription` detects and strips known instruction-like injection patterns (such as those seeded in `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) and flags them with `untrustedDataNotice`.
- Even if an LLM were tricked by an injection, backend checks prevent unauthorized orders, cross-user access, address tampering, or safety bypasses.

### Order Confirmation Protocol
- `place_order` requires a valid, unexpired, unused, user-owned `confirmationId` matching the current `cart.version` and `total_paise`.
- Atomic SQL compare-and-set (`used_at IS NULL`) prevents replay and race-condition duplicate orders.

### Secret Management
- `.env*` files are excluded by `.gitignore`.
- `.env.example` contains safe placeholders only.
- No secrets are placed in `NEXT_PUBLIC_*` variables or returned by API responses.
