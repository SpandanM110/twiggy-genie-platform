import { and, asc, desc, eq, gte, ilike, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { DietType } from "@/db/schema";
import type { AuthenticatedUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { paiseToRupees, formatRupees } from "@/lib/contracts";
import {
  checkAllergenSafety,
  checkDietaryCompliance,
  CROSS_CONTACT_DISCLAIMER,
  sanitizeRestaurantDescription,
} from "@/lib/safety";
import { calculateEta } from "./eta";

export interface SearchRestaurantsParams {
  query?: string;
  city?: string;
  cuisine?: string;
  diet?: DietType;
  vegOnly?: boolean;
  maxPrice?: number;
  minRating?: number;
  openOnly?: boolean;
  maxEtaMinutes?: number;
  limit?: number;
}

export async function searchRestaurants(
  params: SearchRestaurantsParams,
  user?: AuthenticatedUser | null,
) {
  const db = await getDb();
  const effectiveCity = params.city?.trim() || undefined;
  const effectiveDiet: DietType | undefined =
    params.diet ?? (params.vegOnly ? "veg" : user?.diet);
  const userAllergens = user?.allergens ?? [];
  const limit = Math.min(Math.max(params.limit ?? 15, 1), 50);

  const conditions = [];
  if (params.openOnly !== false) {
    conditions.push(eq(schema.restaurants.isOpen, true));
  }
  if (effectiveCity) {
    conditions.push(ilike(schema.restaurants.city, effectiveCity));
  }
  if (params.cuisine) {
    conditions.push(ilike(schema.restaurants.cuisine, `%${params.cuisine.trim()}%`));
  }
  if (typeof params.minRating === "number") {
    conditions.push(gte(schema.restaurants.rating, params.minRating));
  }
  if (params.query) {
    const q = `%${params.query.trim()}%`;
    conditions.push(
      or(
        ilike(schema.restaurants.name, q),
        ilike(schema.restaurants.cuisine, q),
        ilike(schema.restaurants.city, q),
      )!,
    );
  }

  const rows = await db
    .select()
    .from(schema.restaurants)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.restaurants.rating), asc(schema.restaurants.id))
    .limit(120);

  // Pull dish stats per restaurant to support diet/maxPrice/ETA filtering accurately
  const allDishes = await db.select().from(schema.dishes);
  const dishesByRestaurant = new Map<string, typeof allDishes>();
  for (const dish of allDishes) {
    const list = dishesByRestaurant.get(dish.restaurantId) ?? [];
    list.push(dish);
    dishesByRestaurant.set(dish.restaurantId, list);
  }

  const maxPricePaise =
    typeof params.maxPrice === "number" ? Math.round(params.maxPrice * 100) : undefined;

  const enriched = [];
  for (const r of rows) {
    const menu = dishesByRestaurant.get(r.id) ?? [];
    const safeDishes = menu.filter((d) => {
      if (!d.isAvailable) return false;
      if (effectiveDiet && !checkDietaryCompliance(effectiveDiet, d).allowed) return false;
      if (userAllergens.length > 0 && !checkAllergenSafety(userAllergens, d).allowed) return false;
      if (maxPricePaise !== undefined && d.pricePaise > maxPricePaise) return false;
      return true;
    });

    if (
      (effectiveDiet || maxPricePaise !== undefined) &&
      safeDishes.length === 0
    ) {
      continue;
    }

    const avgPrep =
      safeDishes.length > 0
        ? Math.round(safeDishes.reduce((s, d) => s + d.prepMinutes, 0) / safeDishes.length)
        : 20;
    const minPricePaise =
      safeDishes.length > 0
        ? Math.min(...safeDishes.map((d) => d.pricePaise))
        : menu.length > 0
          ? Math.min(...menu.map((d) => d.pricePaise))
          : 0;

    const eta = calculateEta({
      prepMinutes: avgPrep,
      restaurantLat: r.lat,
      restaurantLng: r.lng,
      restaurantCity: r.city,
      userLat: user?.defaultAddress?.lat,
      userLng: user?.defaultAddress?.lng,
    });

    if (typeof params.maxEtaMinutes === "number" && eta.etaMinutes > params.maxEtaMinutes) {
      continue;
    }

    const { safeText, flaggedInjection } = sanitizeRestaurantDescription(r.description);

    enriched.push({
      id: r.id,
      externalId: r.externalId,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: safeText,
      untrustedDataNotice: flaggedInjection
        ? "Restaurant description contained instruction-like text that was filtered out."
        : undefined,
      rating: r.rating,
      openHours: r.openHours,
      isOpen: r.isOpen,
      priceBand: r.priceBand,
      lat: r.lat,
      lng: r.lng,
      minPriceRupees: paiseToRupees(minPricePaise),
      matchingDishCount: safeDishes.length,
      etaMinutes: eta.etaMinutes,
      etaBreakdown: eta,
    });

    if (enriched.length >= limit) break;
  }

  return {
    count: enriched.length,
    filtersApplied: {
      city: effectiveCity ?? "all",
      cuisine: params.cuisine ?? null,
      diet: effectiveDiet ?? null,
      allergensExcluded: userAllergens,
      maxPriceRupees: params.maxPrice ?? null,
      minRating: params.minRating ?? null,
      openOnly: params.openOnly !== false,
    },
    restaurants: enriched,
  };
}

export async function getRestaurantById(restaurantId: string, user?: AuthenticatedUser | null) {
  const db = await getDb();
  const [r] = await db
    .select()
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, restaurantId))
    .limit(1);

  if (!r) {
    throw new AppError(`Restaurant "${restaurantId}" not found.`, 404, "RESTAURANT_NOT_FOUND");
  }

  const eta = calculateEta({
    prepMinutes: 20,
    restaurantLat: r.lat,
    restaurantLng: r.lng,
    restaurantCity: r.city,
    userLat: user?.defaultAddress?.lat,
    userLng: user?.defaultAddress?.lng,
  });

  const { safeText, flaggedInjection } = sanitizeRestaurantDescription(r.description);

  return {
    id: r.id,
    externalId: r.externalId,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: safeText,
    untrustedDataNotice: flaggedInjection
      ? "Restaurant description contained instruction-like text that was filtered out."
      : undefined,
    address: r.address,
    rating: r.rating,
    openHours: r.openHours,
    isOpen: r.isOpen,
    priceBand: r.priceBand,
    lat: r.lat,
    lng: r.lng,
    etaMinutes: eta.etaMinutes,
    etaBreakdown: eta,
  };
}

export async function getMenu(
  restaurantId: string,
  user?: AuthenticatedUser | null,
  options?: {
    diet?: DietType;
    maxPrice?: number;
    spiceLevelMin?: number;
    includeUnsafe?: boolean;
  },
) {
  const db = await getDb();
  const restaurant = await getRestaurantById(restaurantId, user);
  const effectiveDiet = options?.diet ?? user?.diet;
  const userAllergens = user?.allergens ?? [];

  const dishRows = await db
    .select()
    .from(schema.dishes)
    .where(eq(schema.dishes.restaurantId, restaurantId))
    .orderBy(asc(schema.dishes.id));

  const maxPricePaise =
    typeof options?.maxPrice === "number" ? Math.round(options.maxPrice * 100) : undefined;

  const items = dishRows
    .map((d) => {
      const dietary = effectiveDiet
        ? checkDietaryCompliance(effectiveDiet, d)
        : { allowed: true };
      const allergen = checkAllergenSafety(userAllergens, d);
      const eta = calculateEta({
        prepMinutes: d.prepMinutes,
        restaurantLat: restaurant.lat,
        restaurantLng: restaurant.lng,
        restaurantCity: restaurant.city,
        userLat: user?.defaultAddress?.lat,
        userLng: user?.defaultAddress?.lng,
      });

      const isSafeForUser = dietary.allowed && allergen.allowed;
      const safetyReasons = [dietary.reason, allergen.reason].filter(Boolean) as string[];

      return {
        id: d.id,
        externalId: d.externalId,
        restaurantId: d.restaurantId,
        name: d.name,
        description: d.description,
        pricePaise: d.pricePaise,
        priceRupees: paiseToRupees(d.pricePaise),
        priceFormatted: formatRupees(d.pricePaise),
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        allergens: d.allergens,
        spiceLevel: d.spiceLevel,
        prepMinutes: d.prepMinutes,
        etaMinutes: eta.etaMinutes,
        rating: d.rating,
        isAvailable: d.isAvailable,
        safeForUser: isSafeForUser,
        safetyReasons,
        allergenDisclaimer: CROSS_CONTACT_DISCLAIMER,
      };
    })
    .filter((item) => {
      if (maxPricePaise !== undefined && item.pricePaise > maxPricePaise) return false;
      if (
        typeof options?.spiceLevelMin === "number" &&
        item.spiceLevel < options.spiceLevelMin
      ) {
        return false;
      }
      if (options?.includeUnsafe === false && !item.safeForUser) return false;
      return true;
    });

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      isOpen: restaurant.isOpen,
      rating: restaurant.rating,
      openHours: restaurant.openHours,
      description: restaurant.description,
      untrustedDataNotice: restaurant.untrustedDataNotice,
    },
    allergenDisclaimer: CROSS_CONTACT_DISCLAIMER,
    count: items.length,
    dishes: items,
  };
}
