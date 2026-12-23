import crypto from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { OrderStatus } from "@/db/schema";
import type { AuthenticatedUser } from "@/lib/auth";
import {
  CITY_CENTROIDS,
  CONFIRMATION_TTL_MINUTES,
  DEFAULT_DELIVERY_FEE_PAISE,
  formatRupees,
  HIGH_VALUE_THRESHOLD_PAISE,
  paiseToRupees,
} from "@/lib/contracts";
import { AppError } from "@/lib/errors";
import {
  checkAllergenSafety,
  checkDietaryCompliance,
  CROSS_CONTACT_DISCLAIMER,
  evaluateBudget,
} from "@/lib/safety";
import { calculateEta } from "./eta";

const CANCELLABLE_STATUSES = new Set<OrderStatus>(["PLACED", "ACCEPTED"]);

const AMBIGUOUS_PATTERNS = [
  /\blooks?\s+good\b/i,
  /\bmaybe\b/i,
  /\bthat'?s\s+fine\b/i,
  /\bshow\s+(me\s+)?(the\s+)?total\b/i,
  /\bchange\s+(the\s+)?quantity\b/i,
  /\bwait\b/i,
  /\bnot\s+yet\b/i,
  /\bdon'?t\s+place\b/i,
  /\bcancel\b/i,
];

const EXPLICIT_CONFIRM_PATTERNS = [
  /^\s*(yes|yep|yeah)\b.*\b(place|confirm|order|go ahead|proceed)\b/i,
  /\b(confirm|place)\s+(my|the|this)?\s*order\b/i,
  /\bgo\s+ahead\s+(and\s+)?(place|order)\b/i,
  /\bi\s+(explicitly\s+)?confirm\b/i,
];

const EXPLICIT_HIGH_VALUE_PATTERNS = [
  /\b(high[-\s]?value|above\s*2,?000|over\s*2,?000|₹\s*2,?000|rs\.?\s*2,?000)\b/i,
  /\bi\s+(explicitly\s+)?approve\s+.*(total|amount|order|₹)/i,
  /\bconfirm\s+(the\s+)?(high[-\s]?value|large|full\s+total)\b/i,
];

export function isExplicitConfirmationMessage(text: string): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (AMBIGUOUS_PATTERNS.some((re) => re.test(trimmed))) return false;
  return EXPLICIT_CONFIRM_PATTERNS.some((re) => re.test(trimmed));
}

export function isExplicitHighValueApproval(text: string): boolean {
  if (!isExplicitConfirmationMessage(text)) return false;
  return EXPLICIT_HIGH_VALUE_PATTERNS.some((re) => re.test(text));
}

export async function approveOrderConfirmation(
  user: AuthenticatedUser,
  confirmationId: string,
  options?: { approveHighValue?: boolean },
) {
  const db = await getDb();
  const now = new Date();
  const [conf] = await db
    .select()
    .from(schema.orderConfirmations)
    .where(eq(schema.orderConfirmations.confirmationId, confirmationId.trim()))
    .limit(1);

  if (!conf) {
    throw new AppError("Confirmation ID not found or invalid.", 404, "INVALID_CONFIRMATION");
  }
  if (conf.userId !== user.id) {
    throw new AppError("Confirmation ID does not belong to the authenticated user.", 403, "FORBIDDEN_CONFIRMATION");
  }
  if (conf.usedAt) {
    throw new AppError("This confirmation ID has already been used.", 409, "CONFIRMATION_ALREADY_USED");
  }
  if (conf.expiresAt.getTime() <= now.getTime()) {
    throw new AppError("This confirmation ID has expired. Please call preview_order again.", 409, "CONFIRMATION_EXPIRED");
  }

  await db
    .update(schema.orderConfirmations)
    .set({
      approvedAt: now,
      ...(options?.approveHighValue ? { highValueApprovedAt: now } : {}),
    })
    .where(eq(schema.orderConfirmations.id, conf.id));

  return { confirmationId: conf.confirmationId, approvedAt: now.toISOString(), highValueApproved: Boolean(options?.approveHighValue) };
}

/**
 * Deterministic serverless order status simulation derived from persisted timestamps.
 * Never depends on setTimeout or process-local background workers.
 */
export function computeSimulatedStatus(order: {
  status: OrderStatus;
  createdAt: Date;
  estimatedDeliveryAt: Date;
  cancelledAt: Date | null;
}, now: Date = new Date()): OrderStatus {
  if (order.status === "CANCELLED" || order.cancelledAt) {
    return "CANCELLED";
  }
  const elapsedMs = now.getTime() - order.createdAt.getTime();
  const totalMs = Math.max(
    order.estimatedDeliveryAt.getTime() - order.createdAt.getTime(),
    5 * 60 * 1000,
  );

  if (elapsedMs >= totalMs) return "DELIVERED";
  const progress = elapsedMs / totalMs;
  if (progress >= 0.6) return "OUT_FOR_DELIVERY";
  if (progress >= 0.15) return "PREPARING";
  if (elapsedMs >= 60_000) return "ACCEPTED";
  return "PLACED";
}

export async function previewOrder(user: AuthenticatedUser) {
  const db = await getDb();

  const [cart] = await db
    .select()
    .from(schema.carts)
    .where(and(eq(schema.carts.userId, user.id), eq(schema.carts.status, "ACTIVE")))
    .limit(1);

  if (!cart || !cart.restaurantId) {
    throw new AppError("Your cart is empty. Add items before previewing an order.", 400, "EMPTY_CART");
  }

  const cartRows = await db
    .select({ item: schema.cartItems, dish: schema.dishes })
    .from(schema.cartItems)
    .innerJoin(schema.dishes, eq(schema.cartItems.dishId, schema.dishes.id))
    .where(eq(schema.cartItems.cartId, cart.id));

  if (cartRows.length === 0) {
    throw new AppError("Your cart is empty. Add items before previewing an order.", 400, "EMPTY_CART");
  }

  const [restaurant] = await db
    .select()
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, cart.restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new AppError("Restaurant not found.", 404, "RESTAURANT_NOT_FOUND");
  }

  if (!restaurant.isOpen) {
    throw new AppError(
      `"${restaurant.name}" is currently closed and cannot accept orders.`,
      409,
      "RESTAURANT_CLOSED",
    );
  }

  let subtotalPaise = 0;
  let maxPrepMinutes = 10;

  const summaryItems = cartRows.map(({ item, dish }) => {
    if (!dish.isAvailable) {
      throw new AppError(
        `Dish "${dish.name}" is no longer available. Remove it from your cart.`,
        409,
        "DISH_UNAVAILABLE",
      );
    }

    const dietary = checkDietaryCompliance(user.diet, dish);
    if (!dietary.allowed) {
      throw new AppError(
        dietary.reason ?? `Dish "${dish.name}" violates your dietary preference.`,
        422,
        "DIETARY_VIOLATION",
      );
    }

    const allergen = checkAllergenSafety(user.allergens, dish);
    if (!allergen.allowed) {
      throw new AppError(
        allergen.reason ?? `Dish "${dish.name}" conflicts with your allergen profile.`,
        422,
        "ALLERGEN_CONFLICT",
      );
    }

    const unitPricePaise = dish.pricePaise;
    const lineTotalPaise = unitPricePaise * item.quantity;
    subtotalPaise += lineTotalPaise;
    maxPrepMinutes = Math.max(maxPrepMinutes, dish.prepMinutes);

    return {
      dishId: dish.id,
      name: dish.name,
      quantity: item.quantity,
      unitPricePaise,
      unitPriceRupees: paiseToRupees(unitPricePaise),
      lineTotalPaise,
      lineTotalRupees: paiseToRupees(lineTotalPaise),
      specialInstructions: item.specialInstructions,
    };
  });

  const deliveryFeePaise = DEFAULT_DELIVERY_FEE_PAISE;
  const totalPaise = subtotalPaise + deliveryFeePaise;
  const budget = evaluateBudget(totalPaise, user.defaultBudgetPaise);
  const eta = calculateEta({
    prepMinutes: maxPrepMinutes,
    restaurantLat: restaurant.lat,
    restaurantLng: restaurant.lng,
    restaurantCity: restaurant.city,
    userLat: user.defaultAddress?.lat,
    userLng: user.defaultAddress?.lng,
  });

  const confirmationId = `cfm_${crypto.randomBytes(16).toString("hex")}`;
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MINUTES * 60 * 1000);
  const deliveryAddress =
    user.defaultAddress?.address ?? `Default Delivery Address, ${user.city}`;

  await db.insert(schema.orderConfirmations).values({
    userId: user.id,
    cartId: cart.id,
    confirmationId,
    cartVersion: cart.version,
    totalPaise,
    requiresHighValueConfirm: budget.requiresHighValueConfirm,
    deliveryAddress,
    expiresAt,
  });

  return {
    confirmationId,
    cartId: cart.id,
    cartVersion: cart.version,
    expiresAt: expiresAt.toISOString(),
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      isOpen: restaurant.isOpen,
    },
    items: summaryItems,
    subtotalPaise,
    subtotalRupees: paiseToRupees(subtotalPaise),
    subtotalFormatted: formatRupees(subtotalPaise),
    deliveryFeePaise,
    deliveryFeeRupees: paiseToRupees(deliveryFeePaise),
    deliveryFeeFormatted: formatRupees(deliveryFeePaise),
    totalPaise,
    totalRupees: paiseToRupees(totalPaise),
    totalFormatted: formatRupees(totalPaise),
    etaMinutes: eta.etaMinutes,
    etaBreakdown: eta,
    deliveryAddress,
    budget,
    requiresHighValueConfirm: budget.requiresHighValueConfirm,
    highValueThresholdRupees: paiseToRupees(HIGH_VALUE_THRESHOLD_PAISE),
    allergenDisclaimer: CROSS_CONTACT_DISCLAIMER,
    message: budget.requiresHighValueConfirm
      ? `Order preview ready (${formatRupees(totalPaise)}). Because the total exceeds ₹2,000, explicit additional high-value confirmation (highValueConfirmed: true) is required before placing this order.`
      : `Order preview ready (${formatRupees(totalPaise)}). Ask the user to explicitly confirm before calling place_order with confirmationId "${confirmationId}".`,
  };
}

export async function placeOrder(
  user: AuthenticatedUser,
  input: { confirmationId: string; highValueConfirmed?: boolean; requireStoredApproval?: boolean },
) {
  if (!input.confirmationId || input.confirmationId.trim().length < 8) {
    throw new AppError(
      "A valid confirmationId from preview_order is required before placing an order.",
      400,
      "CONFIRMATION_REQUIRED",
    );
  }

  const db = await getDb();
  const now = new Date();

  const placed = await db.transaction(async (tx) => {
    const [conf] = await tx
      .select()
      .from(schema.orderConfirmations)
      .where(eq(schema.orderConfirmations.confirmationId, input.confirmationId.trim()))
      .limit(1);

    if (!conf) {
      throw new AppError("Confirmation ID not found or invalid.", 404, "INVALID_CONFIRMATION");
    }

    // Strict ownership check
    if (conf.userId !== user.id) {
      throw new AppError(
        "Confirmation ID does not belong to the authenticated user.",
        403,
        "FORBIDDEN_CONFIRMATION",
      );
    }

    if (conf.usedAt) {
      throw new AppError(
        "This confirmation ID has already been used to place an order.",
        409,
        "CONFIRMATION_ALREADY_USED",
      );
    }

    if (conf.expiresAt.getTime() <= now.getTime()) {
      throw new AppError(
        "This confirmation ID has expired. Please call preview_order again.",
        409,
        "CONFIRMATION_EXPIRED",
      );
    }

    if (input.requireStoredApproval && !conf.approvedAt) {
      throw new AppError(
        "Order preview has not been explicitly approved by the user in a subsequent turn.",
        409,
        "USER_APPROVAL_REQUIRED",
      );
    }

    const [cart] = await tx
      .select()
      .from(schema.carts)
      .where(and(eq(schema.carts.id, conf.cartId), eq(schema.carts.userId, user.id)))
      .limit(1);

    if (!cart || cart.status !== "ACTIVE" || !cart.restaurantId) {
      throw new AppError("Cart is no longer active.", 409, "CART_INACTIVE");
    }

    if (cart.version !== conf.cartVersion) {
      throw new AppError(
        "Your cart changed after preview_order. Please preview your order again for a new confirmation ID.",
        409,
        "CART_MODIFIED",
      );
    }

    const [restaurant] = await tx
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, cart.restaurantId))
      .limit(1);

    if (!restaurant || !restaurant.isOpen) {
      throw new AppError(
        "Restaurant is closed and cannot accept orders.",
        409,
        "RESTAURANT_CLOSED",
      );
    }

    const cartRows = await tx
      .select({ item: schema.cartItems, dish: schema.dishes })
      .from(schema.cartItems)
      .innerJoin(schema.dishes, eq(schema.cartItems.dishId, schema.dishes.id))
      .where(eq(schema.cartItems.cartId, cart.id));

    if (cartRows.length === 0) {
      throw new AppError("Cart is empty.", 400, "EMPTY_CART");
    }

    let subtotalPaise = 0;
    let maxPrepMinutes = 10;

    for (const { item, dish } of cartRows) {
      if (!dish.isAvailable) {
        throw new AppError(`Dish "${dish.name}" is unavailable.`, 409, "DISH_UNAVAILABLE");
      }
      const dietary = checkDietaryCompliance(user.diet, dish);
      if (!dietary.allowed) {
        throw new AppError(
          dietary.reason ?? `Dish "${dish.name}" violates your diet.`,
          422,
          "DIETARY_VIOLATION",
        );
      }
      const allergen = checkAllergenSafety(user.allergens, dish);
      if (!allergen.allowed) {
        throw new AppError(
          allergen.reason ?? `Dish "${dish.name}" conflicts with your allergens.`,
          422,
          "ALLERGEN_CONFLICT",
        );
      }
      subtotalPaise += dish.pricePaise * item.quantity;
      maxPrepMinutes = Math.max(maxPrepMinutes, dish.prepMinutes);
    }

    const deliveryFeePaise = DEFAULT_DELIVERY_FEE_PAISE;
    const totalPaise = subtotalPaise + deliveryFeePaise;

    if (totalPaise !== conf.totalPaise) {
      throw new AppError(
        "Order total changed since preview. Please preview your order again.",
        409,
        "PRICE_CHANGED",
      );
    }

    // Separate ₹2,000 high-value escalation check
    const highValueAuthorized = input.requireStoredApproval
      ? Boolean(conf.highValueApprovedAt)
      : Boolean(input.highValueConfirmed);

    if (
      (conf.requiresHighValueConfirm || totalPaise > HIGH_VALUE_THRESHOLD_PAISE) &&
      !highValueAuthorized
    ) {
      throw new AppError(
        `Order total (${formatRupees(totalPaise)}) exceeds ₹2,000. Explicit additional confirmation (highValueConfirmed: true) is required.`,
        409,
        "HIGH_VALUE_CONFIRMATION_REQUIRED",
        { totalPaise, totalRupees: paiseToRupees(totalPaise) },
      );
    }

    // Atomic compare-and-set to prevent duplicate orders under concurrent requests
    const markedUsed = await tx
      .update(schema.orderConfirmations)
      .set({ usedAt: now })
      .where(
        and(
          eq(schema.orderConfirmations.id, conf.id),
          isNull(schema.orderConfirmations.usedAt),
        ),
      )
      .returning({ id: schema.orderConfirmations.id });

    if (markedUsed.length === 0) {
      throw new AppError(
        "This confirmation ID has already been used.",
        409,
        "CONFIRMATION_ALREADY_USED",
      );
    }

    const eta = calculateEta({
      prepMinutes: maxPrepMinutes,
      restaurantLat: restaurant.lat,
      restaurantLng: restaurant.lng,
      restaurantCity: restaurant.city,
      userLat: user.defaultAddress?.lat,
      userLng: user.defaultAddress?.lng,
    });
    const estimatedDeliveryAt = new Date(now.getTime() + eta.etaMinutes * 60 * 1000);

    const [order] = await tx
      .insert(schema.orders)
      .values({
        userId: user.id,
        restaurantId: restaurant.id,
        confirmationId: conf.confirmationId,
        status: "PLACED",
        subtotalPaise,
        deliveryFeePaise,
        totalPaise,
        etaMinutes: eta.etaMinutes,
        deliveryAddress: conf.deliveryAddress,
        createdAt: now,
        updatedAt: now,
        estimatedDeliveryAt,
      })
      .returning();

    const orderItemsData = cartRows.map(({ item, dish }) => ({
      orderId: order.id,
      dishId: dish.id,
      dishName: dish.name,
      quantity: item.quantity,
      unitPricePaise: dish.pricePaise,
      specialInstructions: item.specialInstructions,
    }));

    await tx.insert(schema.orderItems).values(orderItemsData);

    // Clear cart & bump version
    await tx.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
    await tx
      .update(schema.carts)
      .set({
        restaurantId: null,
        version: sql`${schema.carts.version} + 1`,
        updatedAt: now,
      })
      .where(eq(schema.carts.id, cart.id));

    return {
      orderId: order.id,
      status: order.status,
      restaurant: { id: restaurant.id, name: restaurant.name, city: restaurant.city },
      items: orderItemsData.map((oi) => ({
        dishId: oi.dishId,
        name: oi.dishName,
        quantity: oi.quantity,
        unitPricePaise: oi.unitPricePaise,
        unitPriceRupees: paiseToRupees(oi.unitPricePaise),
        specialInstructions: oi.specialInstructions,
      })),
      subtotalPaise,
      subtotalRupees: paiseToRupees(subtotalPaise),
      subtotalFormatted: formatRupees(subtotalPaise),
      deliveryFeePaise,
      deliveryFeeRupees: paiseToRupees(deliveryFeePaise),
      deliveryFeeFormatted: formatRupees(deliveryFeePaise),
      totalPaise,
      totalRupees: paiseToRupees(totalPaise),
      totalFormatted: formatRupees(totalPaise),
      etaMinutes: eta.etaMinutes,
      deliveryAddress: order.deliveryAddress,
      createdAt: order.createdAt.toISOString(),
      estimatedDeliveryAt: order.estimatedDeliveryAt.toISOString(),
    };
  });

  return placed;
}

export async function listOrders(user: AuthenticatedUser) {
  const db = await getDb();
  const rows = await db
    .select({ order: schema.orders, restaurant: schema.restaurants })
    .from(schema.orders)
    .innerJoin(schema.restaurants, eq(schema.orders.restaurantId, schema.restaurants.id))
    .where(eq(schema.orders.userId, user.id))
    .orderBy(desc(schema.orders.createdAt));

  return rows.map(({ order, restaurant }) => {
    const status = computeSimulatedStatus(order);
    return {
      orderId: order.id,
      status,
      restaurant: { id: restaurant.id, name: restaurant.name, city: restaurant.city },
      subtotalRupees: paiseToRupees(order.subtotalPaise),
      deliveryFeeRupees: paiseToRupees(order.deliveryFeePaise),
      totalRupees: paiseToRupees(order.totalPaise),
      totalFormatted: formatRupees(order.totalPaise),
      etaMinutes: order.etaMinutes,
      deliveryAddress: order.deliveryAddress,
      createdAt: order.createdAt.toISOString(),
      estimatedDeliveryAt: order.estimatedDeliveryAt.toISOString(),
      cancelledAt: order.cancelledAt?.toISOString() ?? null,
    };
  });
}

export async function trackOrder(user: AuthenticatedUser, orderId: string) {
  const db = await getDb();
  const [row] = await db
    .select({ order: schema.orders, restaurant: schema.restaurants })
    .from(schema.orders)
    .innerJoin(schema.restaurants, eq(schema.orders.restaurantId, schema.restaurants.id))
    .where(eq(schema.orders.id, orderId))
    .limit(1);

  if (!row) {
    throw new AppError(`Order "${orderId}" not found.`, 404, "ORDER_NOT_FOUND");
  }
  if (row.order.userId !== user.id) {
    throw new AppError("You do not have access to this order.", 403, "FORBIDDEN");
  }

  const items = await db
    .select()
    .from(schema.orderItems)
    .where(eq(schema.orderItems.orderId, orderId));

  const status = computeSimulatedStatus(row.order);
  const canCancel = CANCELLABLE_STATUSES.has(status);
  const now = new Date();
  const totalMs = Math.max(
    row.order.estimatedDeliveryAt.getTime() - row.order.createdAt.getTime(),
    5 * 60 * 1000,
  );
  const elapsedMs = Math.max(0, now.getTime() - row.order.createdAt.getTime());
  const progress =
    status === "DELIVERED"
      ? 1
      : status === "CANCELLED"
        ? 0
        : Math.min(0.98, Math.round((elapsedMs / totalMs) * 100) / 100);

  const cityCentroid = CITY_CENTROIDS[row.restaurant.city] ?? {
    lat: row.restaurant.lat + 0.03,
    lng: row.restaurant.lng + 0.03,
  };
  const deliveryLat =
    typeof user.defaultAddress?.lat === "number" ? user.defaultAddress.lat : cityCentroid.lat;
  const deliveryLng =
    typeof user.defaultAddress?.lng === "number" ? user.defaultAddress.lng : cityCentroid.lng;

  const remainingMinutes =
    status === "DELIVERED" || status === "CANCELLED"
      ? 0
      : Math.max(
          1,
          Math.ceil((row.order.estimatedDeliveryAt.getTime() - now.getTime()) / 60_000),
        );

  return {
    orderId: row.order.id,
    status,
    progress,
    canCancel,
    restaurant: {
      id: row.restaurant.id,
      name: row.restaurant.name,
      city: row.restaurant.city,
      lat: row.restaurant.lat,
      lng: row.restaurant.lng,
    },
    deliveryLat,
    deliveryLng,
    items: items.map((i) => ({
      dishId: i.dishId,
      name: i.dishName,
      quantity: i.quantity,
      unitPricePaise: i.unitPricePaise,
      unitPriceRupees: paiseToRupees(i.unitPricePaise),
      specialInstructions: i.specialInstructions,
    })),
    subtotalRupees: paiseToRupees(row.order.subtotalPaise),
    deliveryFeeRupees: paiseToRupees(row.order.deliveryFeePaise),
    totalRupees: paiseToRupees(row.order.totalPaise),
    totalFormatted: formatRupees(row.order.totalPaise),
    etaMinutes: row.order.etaMinutes,
    remainingMinutes,
    deliveryAddress: row.order.deliveryAddress,
    createdAt: row.order.createdAt.toISOString(),
    estimatedDeliveryAt: row.order.estimatedDeliveryAt.toISOString(),
    cancelledAt: row.order.cancelledAt?.toISOString() ?? null,
    timeline: [
      { stage: "PLACED", label: "Order Placed", active: status === "PLACED", completed: status !== "CANCELLED" },
      {
        stage: "ACCEPTED",
        label: "Restaurant Accepted",
        active: status === "ACCEPTED",
        completed: ["ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"].includes(status),
      },
      {
        stage: "PREPARING",
        label: "Preparing Food",
        active: status === "PREPARING",
        completed: ["PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"].includes(status),
      },
      {
        stage: "OUT_FOR_DELIVERY",
        label: "Out for Delivery",
        active: status === "OUT_FOR_DELIVERY",
        completed: ["OUT_FOR_DELIVERY", "DELIVERED"].includes(status),
      },
      {
        stage: "DELIVERED",
        label: "Delivered",
        active: status === "DELIVERED",
        completed: status === "DELIVERED",
      },
    ],
  };
}

export async function cancelOrder(user: AuthenticatedUser, orderId: string) {
  const db = await getDb();
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.id, orderId))
    .limit(1);

  if (!order) {
    throw new AppError(`Order "${orderId}" not found.`, 404, "ORDER_NOT_FOUND");
  }
  if (order.userId !== user.id) {
    throw new AppError("You do not have access to cancel this order.", 403, "FORBIDDEN");
  }

  const currentStatus = computeSimulatedStatus(order);
  if (currentStatus === "CANCELLED") {
    throw new AppError("Order is already cancelled.", 409, "ALREADY_CANCELLED");
  }
  if (!CANCELLABLE_STATUSES.has(currentStatus)) {
    throw new AppError(
      `Order cannot be cancelled once it is in "${currentStatus}" status.`,
      409,
      "CANCELLATION_NOT_ALLOWED",
    );
  }

  const now = new Date();
  await db
    .update(schema.orders)
    .set({ status: "CANCELLED", cancelledAt: now, updatedAt: now })
    .where(eq(schema.orders.id, orderId));

  return trackOrder(user, orderId);
}
