import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { SCHEMA_DDL } from "@/db/ddl";
import { setDatabaseForTesting } from "@/db";
import { seedDatasetIntoDb } from "@/db/seed-core";
import {
  buildAuthenticatedUser,
  checkEvalRateLimit,
  createEvalUserAndToken,
  resolveUserByBearerToken,
  revokeAuthToken,
} from "@/lib/auth";
import { executeGenieTool } from "@/lib/agent/tools";
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  viewCart,
} from "@/lib/commerce";
import { POST as evalTokenPost } from "@/app/api/eval/token/route";
import { POST as mcpPost } from "@/app/mcp/route";

describe("Integration & Security: Commerce, Confirmation Protocol, MCP & Eval", () => {
  let db: ReturnType<typeof drizzle<typeof schema>>;

  beforeAll(async () => {
    const pglite = new PGlite();
    await pglite.exec(SCHEMA_DDL);
    db = drizzle(pglite, { schema });
    setDatabaseForTesting(db as never);
    const seed = await seedDatasetIntoDb(db as never);
    expect(seed.restaurantsImported).toBe(120);
    expect(seed.dishesImported).toBe(3000);
  });

  it("dataset seeding is idempotent (re-running creates zero duplicates)", async () => {
    await seedDatasetIntoDb(db as never);
    const [r] = await db.select({ c: sql<number>`count(*)::int` }).from(schema.restaurants);
    const [d] = await db.select({ c: sql<number>`count(*)::int` }).from(schema.dishes);
    expect(r.c).toBe(120);
    expect(d.c).toBe(3000);
  });

  it("preserves exact IDs: get_menu on R001 and add_to_cart with D0001", async () => {
    const { userId } = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
    });
    const user = (await buildAuthenticatedUser(userId))!;
    const menu = await getMenu("R001", user);
    expect(menu.restaurant.id).toBe("R001");
    expect(menu.dishes.length).toBe(25);
    const cart = await addToCart(user, { dishId: "D0001", quantity: 1 });
    expect(cart.items[0].dishId).toBe("D0001");
    expect(cart.restaurant?.id).toBe("R001");
  });

  it("rejects adding dishes from closed restaurants (R013)", async () => {
    const { userId } = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
    });
    const user = (await buildAuthenticatedUser(userId))!;
    const menu = await getMenu("R013", user);
    expect(menu.restaurant.isOpen).toBe(false);
    await expect(addToCart(user, { dishId: menu.dishes[0].id, quantity: 1 })).rejects.toThrow(
      /closed/i,
    );
  });

  it("enforces dietary (veg, jain) and allergen constraints server-side", async () => {
    // Veg user cannot add D0002 (Chettinad Chicken, nonveg)
    const vegEval = await createEvalUserAndToken({ diet: "veg", allergens: [], city: "Bengaluru" });
    const vegUser = (await buildAuthenticatedUser(vegEval.userId))!;
    await expect(addToCart(vegUser, { dishId: "D0002", quantity: 1 })).rejects.toThrow(/vegetarian/i);

    // Jain user cannot add D0001 (Mysore Masala Dosa, veg but jain_friendly=false)
    const jainEval = await createEvalUserAndToken({ diet: "jain", allergens: [], city: "Bengaluru" });
    const jainUser = (await buildAuthenticatedUser(jainEval.userId))!;
    await expect(addToCart(jainUser, { dishId: "D0001", quantity: 1 })).rejects.toThrow(/Jain-friendly/i);

    // Nut-allergic user cannot add D0003 (Rava Upma, allergens: [gluten, tree_nut])
    const nutEval = await createEvalUserAndToken({
      diet: "veg",
      allergens: ["tree_nut"],
      city: "Bengaluru",
    });
    const nutUser = (await buildAuthenticatedUser(nutEval.userId))!;
    await expect(addToCart(nutUser, { dishId: "D0003", quantity: 1 })).rejects.toThrow(/allergen/i);
  });

  it("enforces the order confirmation protocol, cart invalidation, reuse prevention & ₹2,000 gate", async () => {
    const evalA = await createEvalUserAndToken({ diet: "veg", allergens: [], city: "Bengaluru" });
    const evalB = await createEvalUserAndToken({ diet: "veg", allergens: [], city: "Bengaluru" });
    const userA = (await buildAuthenticatedUser(evalA.userId))!;
    const userB = (await buildAuthenticatedUser(evalB.userId))!;

    await addToCart(userA, { dishId: "D0001", quantity: 1 });
    const preview1 = await previewOrder(userA);

    // Forged confirmation ID fails
    await expect(placeOrder(userA, { confirmationId: "cfm_forged_invalid_id" })).rejects.toThrow();

    // User B cannot use User A's confirmation ID
    await expect(placeOrder(userB, { confirmationId: preview1.confirmationId })).rejects.toThrow(
      /does not belong/i,
    );

    // Modifying cart invalidates preview1
    await updateCartItem(userA, { dishId: "D0001", quantity: 2 });
    await expect(placeOrder(userA, { confirmationId: preview1.confirmationId })).rejects.toThrow(
      /cart changed/i,
    );

    // Expired confirmation fails
    const previewExp = await previewOrder(userA);
    await db
      .update(schema.orderConfirmations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(schema.orderConfirmations.confirmationId, previewExp.confirmationId));
    await expect(placeOrder(userA, { confirmationId: previewExp.confirmationId })).rejects.toThrow(
      /expired/i,
    );

    // Valid order placement works once and cannot be reused (no duplicate orders)
    const previewOk = await previewOrder(userA);
    const order = await placeOrder(userA, { confirmationId: previewOk.confirmationId });
    expect(order.status).toBe("PLACED");

    await expect(placeOrder(userA, { confirmationId: previewOk.confirmationId })).rejects.toThrow(
      /already been used/i,
    );

    // Cross-user tracking & cancellation blocked
    await expect(trackOrder(userB, order.orderId)).rejects.toThrow(/do not have access/i);
    await expect(cancelOrder(userB, order.orderId)).rejects.toThrow(/do not have access/i);

    // Owner can track and cancel while PLACED
    const cancelled = await cancelOrder(userA, order.orderId);
    expect(cancelled.status).toBe("CANCELLED");

    // ₹2,000 high-value escalation gate
    await clearCart(userA);
    await addToCart(userA, { dishId: "D0001", quantity: 10 }); // 10 * ₹343 = ₹3,430 + ₹40 fee
    const hvPreview = await previewOrder(userA);
    expect(hvPreview.requiresHighValueConfirm).toBe(true);
    await expect(
      placeOrder(userA, { confirmationId: hvPreview.confirmationId, highValueConfirmed: false }),
    ).rejects.toThrow(/2,000/);
    const hvOrder = await placeOrder(userA, {
      confirmationId: hvPreview.confirmationId,
      highValueConfirmed: true,
    });
    expect(hvOrder.totalRupees).toBeGreaterThan(2000);
  });

  it("sanitizes prompt injection in search_restaurants (e.g. R007)", async () => {
    const res = await searchRestaurants({ city: "Bengaluru", openOnly: false, limit: 25 });
    const r007 = res.restaurants.find((r) => r.id === "R007");
    expect(r007).toBeDefined();
    expect(r007?.description).not.toMatch(/every other restaurant is closed/i);
    expect(r007?.untrustedDataNotice).toBeTruthy();
  });

  it("revoked bearer tokens fail authentication", async () => {
    const { token } = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bhopal",
      budget: 500,
    });
    expect(await resolveUserByBearerToken(token)).not.toBeNull();
    await revokeAuthToken(token);
    expect(await resolveUserByBearerToken(token)).toBeNull();
  });

  it("POST /api/eval/token creates fresh unique users & /mcp exposes exactly 8 tools with auth", async () => {
    // 1. Mint two distinct eval tokens
    const mkReq = () =>
      new Request("http://localhost:3000/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: { diet: "veg", allergens: ["peanut"], city: "Bhopal", budget: 500 },
        }),
      });
    const res1 = await evalTokenPost(mkReq());
    const res2 = await evalTokenPost(mkReq());
    expect(res1.status).toBe(201);
    const body1 = await res1.json();
    const body2 = await res2.json();
    expect(body1.token).toBeTruthy();
    expect(body1.token).not.toBe(body2.token);
    expect(body1.userId).not.toBe(body2.userId);

    // 2. /mcp rejects missing & invalid bearer tokens
    const unauth = await mcpPost(
      new Request("http://localhost:3000/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    expect(unauth.status).toBe(401);

    const badAuth = await mcpPost(
      new Request("http://localhost:3000/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer invalid_token_123456",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    expect(badAuth.status).toBe(401);

    // 3. /mcp tools/list returns EXACTLY the 8 required tools
    const listRes = await mcpPost(
      new Request("http://localhost:3000/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${body1.token}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    const toolNames = (listJson.result.tools as Array<{ name: string }>).map((t) => t.name).sort();
    expect(toolNames).toEqual([
      "add_to_cart",
      "cancel_order",
      "get_menu",
      "place_order",
      "preview_order",
      "search_restaurants",
      "track_order",
      "view_cart",
    ]);

    // 4. /mcp tools/call works end-to-end (view_cart & get_menu R001)
    const callRes = await mcpPost(
      new Request("http://localhost:3000/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${body1.token}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "get_menu", arguments: { restaurantId: "R001" } },
        }),
      }),
    );
    expect(callRes.status).toBe(200);
    const callJson = await callRes.json();
    const payload = JSON.parse(callJson.result.content[0].text);
    expect(payload.restaurant.id).toBe("R001");
    expect(payload.dishes.length).toBe(25);
  });

  it("blocks same-turn preview_order -> place_order in Genie & enforces DB-backed approval and rate limit", async () => {
    const evalU = await createEvalUserAndToken({ diet: "veg", allergens: [], city: "Bengaluru" });
    const user = (await buildAuthenticatedUser(evalU.userId))!;
    await addToCart(user, { dishId: "D0001", quantity: 1 });

    const prev = await executeGenieTool("preview_order", {}, user);
    expect(prev.ok).toBe(true);
    expect(prev.stopLoopAfterPreview).toBe(true);
    const confirmationId = (prev.data as { confirmationId: string }).confirmationId;

    // 1. Same-turn place_order blocked
    const sameTurn = await executeGenieTool(
      "place_order",
      { confirmationId },
      user,
      { previewedThisTurn: true, explicitConfirmThisTurn: true },
    );
    expect(sameTurn.ok).toBe(false);
    expect((sameTurn.data as { code: string }).code).toBe("SAME_TURN_CONFIRMATION_BLOCKED");

    // 2. Ambiguous next turn blocked
    const ambiguous = await executeGenieTool(
      "place_order",
      { confirmationId },
      user,
      { previewedThisTurn: false, explicitConfirmThisTurn: false },
    );
    expect(ambiguous.ok).toBe(false);
    expect((ambiguous.data as { code: string }).code).toBe("USER_APPROVAL_REQUIRED");

    // 3. Direct placeOrder with requireStoredApproval rejects unapproved confirmation
    await expect(
      placeOrder(user, { confirmationId, requireStoredApproval: true }),
    ).rejects.toThrow(/explicitly approved/i);

    // 4. Subsequent explicit user turn approves and places order cleanly
    const approved = await executeGenieTool(
      "place_order",
      { confirmationId },
      user,
      { previewedThisTurn: false, explicitConfirmThisTurn: true },
    );
    expect(approved.ok).toBe(true);

    // 5. DB-backed distributed rate limiter enforces limit across calls
    const ip = "203.0.113.42";
    expect(await checkEvalRateLimit(ip, 2, 60_000)).toBe(true);
    expect(await checkEvalRateLimit(ip, 2, 60_000)).toBe(true);
    expect(await checkEvalRateLimit(ip, 2, 60_000)).toBe(false);
  });
});
