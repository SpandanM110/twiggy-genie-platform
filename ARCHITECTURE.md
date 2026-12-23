# Architecture — Twiggy + Genie

## Overview

Twiggy + Genie uses **one production backend**: Next.js App Router + TypeScript. Web UI, REST APIs, Genie AI orchestration, and the remote Streamable HTTP MCP server all execute the exact same commerce and safety services backed by PostgreSQL (Neon) and Drizzle ORM.

```text
                        USER / MCP CLIENT
                               |
                +--------------+--------------+
                |                             |
          Web Frontend                   /mcp (Streamable HTTP)
                |                        Bearer Auth
        +-------+-------+                     |
        |               |                     |
    REST APIs     /api/ai/chat                |
        |               |                     |
        |         Genie Agent                 |
        |      (Groq -> FreeAI)               |
        |               |                     |
        +---------------+---------------------+
                        |
          Shared Commerce & Safety Services
    (dietary · allergens · budget · sanitization)
                        |
          Drizzle ORM + PostgreSQL (Neon)
```

## Key Design Decisions

1. **Exact Money Representation:** All prices, subtotals, delivery fees, and totals are stored as integer **paise** (`price_paise`) to eliminate floating-point rounding bugs.
2. **Original Dataset IDs Preserved:** Restaurants use `R001`–`R120` and dishes use `D0001`–`D3000` directly as primary keys and `external_id` values so automated tests calling `get_menu("R001")` and `add_to_cart("D0001")` work seamlessly.
3. **Stateless Serverless Design:**
   - No process-local carts or sessions.
   - `/mcp` uses `WebStandardStreamableHTTPServerTransport` with `sessionIdGenerator: undefined`.
   - Order progression (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) is computed deterministically from persisted UTC timestamps (`created_at`, `estimated_delivery_at`).
4. **Two-Phase Atomic Order Confirmation:**
   - `preview_order` verifies ownership, availability, open status, diet, allergens, and budget, then persists a single-use `confirmationId` tied to `(user_id, cart_id, cart_version, total_paise, expires_at)`.
   - Any cart mutation increments `carts.version`, invalidating prior confirmations.
   - `place_order` executes an atomic transaction with a compare-and-set update on `used_at IS NULL` to guarantee zero duplicate orders under concurrent requests.
   - Orders above **₹2,000** (`200000` paise) require an additional explicit `highValueConfirmed: true` flag.
5. **ETA Model:**
   - `ETA = prep_minutes + travel_time`
   - `travel_time = clamp(5, 60, ceil((haversineKm / 20 km/h) * 60) + 3)` minutes using restaurant `lat`/`lng` and user address (or city centroid fallback).
6. **Provider Fallback Policy:**
   - Groq (`openai/gpt-oss-120b`) is primary; FreeAI (`auto/coding:free`) is fallback.
   - Fallback triggers **only** on provider-level errors (429, 408, 5xx, timeout, network error) — never on business/safety/validation/confirmation errors.
7. **Python Boundary:** Python scripts in `tools/python/` are strictly limited to dataset inspection/validation, evaluation execution against live HTTP/MCP endpoints, and report generation. Zero commerce logic is duplicated in Python.
