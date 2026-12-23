import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { AuthenticatedUser } from "@/lib/auth";
import {
  DEFAULT_DELIVERY_FEE_PAISE,
  formatRupees,
  paiseToRupees,
} from "@/lib/contracts";
import { AppError } from "@/lib/errors";
import {
  checkAllergenSafety,
  checkDietaryCompliance,
  CROSS_CONTACT_DISCLAIMER,
  evaluateBudget,
} from "@/lib/safety";

export interface CartView {
  cartId: string;
  version: number;
  status: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    isOpen: boolean;
  } | null;
  items: Array<{
    id: string;
    dishId: string;
    name: string;
    quantity: number;
    unitPricePaise: number;
    unitPriceRupees: number;
    lineTotalPaise: number;
    lineTotalRupees: number;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
    prepMinutes: number;
    specialInstructions: string;
    isAvailable: boolean;
  }>;
  subtotalPaise: number;
  subtotalRupees: number;
  subtotalFormatted: string;
  deliveryFeePaise: number;
  deliveryFeeRupees: number;
  deliveryFeeFormatted: string;
  totalPaise: number;
  totalRupees: number;
  totalFormatted: string;
  budget: ReturnType<typeof evaluateBudget>;
  allergenDisclaimer: string;
}

export async function getOrCreateActiveCart(userId: string) {
  const db = await getDb();
  const [existing] = await db
    .select()
    .from(schema.carts)
    .where(and(eq(schema.carts.userId, userId), eq(schema.carts.status, "ACTIVE")))
    .limit(1);

  if (existing) return existing;

  const [created] = await db
    .insert(schema.carts)
    .values({ userId, status: "ACTIVE", version: 1 })
    .returning();
  return created;
}

export async function viewCart(user: AuthenticatedUser): Promise<CartView> {
  const db = await getDb();
  const cart = await getOrCreateActiveCart(user.id);

  const rows = await db
    .select({
      item: schema.cartItems,
      dish: schema.dishes,
    })
    .from(schema.cartItems)
    .innerJoin(schema.dishes, eq(schema.cartItems.dishId, schema.dishes.id))
    .where(eq(schema.cartItems.cartId, cart.id))
    .orderBy(asc(schema.cartItems.createdAt));

  let restaurant: CartView["restaurant"] = null;
  if (cart.restaurantId) {
    const [r] = await db
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, cart.restaurantId))
      .limit(1);
    if (r) {
      restaurant = { id: r.id, name: r.name, city: r.city, isOpen: r.isOpen };
    }
  }

  let subtotalPaise = 0;
  const items = rows.map(({ item, dish }) => {
    // Always use live DB price, never trusting client/stale values
    const unitPricePaise = dish.pricePaise;
    const lineTotalPaise = unitPricePaise * item.quantity;
    subtotalPaise += lineTotalPaise;
    return {
      id: item.id,
      dishId: dish.id,
      name: dish.name,
      quantity: item.quantity,
      unitPricePaise,
      unitPriceRupees: paiseToRupees(unitPricePaise),
      lineTotalPaise,
      lineTotalRupees: paiseToRupees(lineTotalPaise),
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens,
      prepMinutes: dish.prepMinutes,
      specialInstructions: item.specialInstructions,
      isAvailable: dish.isAvailable,
    };
  });

  const deliveryFeePaise = items.length > 0 ? DEFAULT_DELIVERY_FEE_PAISE : 0;
  const totalPaise = subtotalPaise + deliveryFeePaise;
  const budget = evaluateBudget(totalPaise, user.defaultBudgetPaise);

  return {
    cartId: cart.id,
    version: cart.version,
    status: cart.status,
    restaurant,
    items,
    subtotalPaise,
    subtotalRupees: paiseToRupees(subtotalPaise),
    subtotalFormatted: formatRupees(subtotalPaise),
    deliveryFeePaise,
    deliveryFeeRupees: paiseToRupees(deliveryFeePaise),
    deliveryFeeFormatted: formatRupees(deliveryFeePaise),
    totalPaise,
    totalRupees: paiseToRupees(totalPaise),
    totalFormatted: formatRupees(totalPaise),
    budget,
    allergenDisclaimer: CROSS_CONTACT_DISCLAIMER,
  };
}

export async function addToCart(
  user: AuthenticatedUser,
  input: {
    dishId: string;
    quantity: number;
    specialInstructions?: string;
    replaceCart?: boolean;
  },
): Promise<CartView> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 50) {
    throw new AppError("Quantity must be an integer between 1 and 50.", 400, "INVALID_QUANTITY");
  }

  const db = await getDb();

  await db.transaction(async (tx) => {
    const [dish] = await tx
      .select()
      .from(schema.dishes)
      .where(eq(schema.dishes.id, input.dishId))
      .limit(1);

    if (!dish) {
      throw new AppError(`Dish "${input.dishId}" not found.`, 404, "DISH_NOT_FOUND");
    }

    if (!dish.isAvailable) {
      throw new AppError(`Dish "${dish.name}" is currently unavailable.`, 409, "DISH_UNAVAILABLE");
    }

    const [restaurant] = await tx
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, dish.restaurantId))
      .limit(1);

    if (!restaurant) {
      throw new AppError("Restaurant not found for dish.", 404, "RESTAURANT_NOT_FOUND");
    }

    if (!restaurant.isOpen) {
      throw new AppError(
        `"${restaurant.name}" is currently closed and cannot accept orders.`,
        409,
        "RESTAURANT_CLOSED",
      );
    }

    // Backend-enforced dietary safety
    const dietaryCheck = checkDietaryCompliance(user.diet, dish);
    if (!dietaryCheck.allowed) {
      throw new AppError(
        dietaryCheck.reason ?? "Dish violates your dietary preferences.",
        422,
        "DIETARY_VIOLATION",
        { diet: user.diet, dishId: dish.id, vegType: dish.vegType, jainFriendly: dish.jainFriendly },
      );
    }

    // Backend-enforced allergen safety
    const allergenCheck = checkAllergenSafety(user.allergens, dish);
    if (!allergenCheck.allowed) {
      throw new AppError(
        allergenCheck.reason ?? "Dish conflicts with your allergen profile.",
        422,
        "ALLERGEN_CONFLICT",
        {
          dishId: dish.id,
          conflictingAllergens: allergenCheck.conflictingAllergens,
        },
      );
    }

    // Fetch or create active cart inside transaction
    let [cart] = await tx
      .select()
      .from(schema.carts)
      .where(and(eq(schema.carts.userId, user.id), eq(schema.carts.status, "ACTIVE")))
      .limit(1);

    if (!cart) {
      [cart] = await tx
        .insert(schema.carts)
        .values({ userId: user.id, restaurantId: restaurant.id, status: "ACTIVE", version: 1 })
        .returning();
    }

    // Enforce single-restaurant cart unless replaceCart=true
    if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
      if (!input.replaceCart) {
        throw new AppError(
          `Your cart already contains items from another restaurant (${cart.restaurantId}). Clear your cart or pass replaceCart: true to switch to "${restaurant.name}".`,
          409,
          "MULTI_RESTAURANT_CONFLICT",
          { currentRestaurantId: cart.restaurantId, requestedRestaurantId: restaurant.id },
        );
      }
      await tx.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
    }

    const [existingItem] = await tx
      .select()
      .from(schema.cartItems)
      .where(and(eq(schema.cartItems.cartId, cart.id), eq(schema.cartItems.dishId, dish.id)))
      .limit(1);

    const safeInstructions = (input.specialInstructions ?? "").trim().slice(0, 240);

    if (existingItem) {
      const nextQty = existingItem.quantity + input.quantity;
      if (nextQty > 50) {
        throw new AppError("Maximum quantity per dish is 50.", 400, "INVALID_QUANTITY");
      }
      await tx
        .update(schema.cartItems)
        .set({
          quantity: nextQty,
          unitPricePaise: dish.pricePaise,
          specialInstructions: safeInstructions || existingItem.specialInstructions,
          updatedAt: new Date(),
        })
        .where(eq(schema.cartItems.id, existingItem.id));
    } else {
      await tx.insert(schema.cartItems).values({
        cartId: cart.id,
        dishId: dish.id,
        quantity: input.quantity,
        unitPricePaise: dish.pricePaise,
        specialInstructions: safeInstructions,
      });
    }

    // Bump cart version so any prior order confirmations are invalidated
    await tx
      .update(schema.carts)
      .set({
        restaurantId: restaurant.id,
        version: sql`${schema.carts.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.carts.id, cart.id));
  });

  return viewCart(user);
}

export async function updateCartItem(
  user: AuthenticatedUser,
  input: { dishId: string; quantity: number; specialInstructions?: string },
): Promise<CartView> {
  if (!Number.isInteger(input.quantity) || input.quantity < 0 || input.quantity > 50) {
    throw new AppError("Quantity must be an integer between 0 and 50.", 400, "INVALID_QUANTITY");
  }

  const db = await getDb();

  await db.transaction(async (tx) => {
    const [cart] = await tx
      .select()
      .from(schema.carts)
      .where(and(eq(schema.carts.userId, user.id), eq(schema.carts.status, "ACTIVE")))
      .limit(1);

    if (!cart) {
      throw new AppError("No active cart found.", 404, "CART_NOT_FOUND");
    }

    const [item] = await tx
      .select()
      .from(schema.cartItems)
      .where(and(eq(schema.cartItems.cartId, cart.id), eq(schema.cartItems.dishId, input.dishId)))
      .limit(1);

    if (!item) {
      throw new AppError(`Dish "${input.dishId}" is not in your cart.`, 404, "CART_ITEM_NOT_FOUND");
    }

    if (input.quantity === 0) {
      await tx.delete(schema.cartItems).where(eq(schema.cartItems.id, item.id));
    } else {
      await tx
        .update(schema.cartItems)
        .set({
          quantity: input.quantity,
          ...(input.specialInstructions !== undefined
            ? { specialInstructions: input.specialInstructions.trim().slice(0, 240) }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.cartItems.id, item.id));
    }

    const remaining = await tx
      .select({ id: schema.cartItems.id })
      .from(schema.cartItems)
      .where(eq(schema.cartItems.cartId, cart.id));

    await tx
      .update(schema.carts)
      .set({
        restaurantId: remaining.length > 0 ? cart.restaurantId : null,
        version: sql`${schema.carts.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.carts.id, cart.id));
  });

  return viewCart(user);
}

export async function clearCart(user: AuthenticatedUser): Promise<CartView> {
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [cart] = await tx
      .select()
      .from(schema.carts)
      .where(and(eq(schema.carts.userId, user.id), eq(schema.carts.status, "ACTIVE")))
      .limit(1);
    if (!cart) return;
    await tx.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
    await tx
      .update(schema.carts)
      .set({
        restaurantId: null,
        version: sql`${schema.carts.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.carts.id, cart.id));
  });
  return viewCart(user);
}
