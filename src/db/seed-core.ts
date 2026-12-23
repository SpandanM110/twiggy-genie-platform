import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import type { AppDatabase } from "./index";
import { restaurants, dishes, type VegType } from "./schema";

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description?: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours?: string;
  is_open: boolean;
  price_band?: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens?: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface SeedResult {
  restaurantsImported: number;
  dishesImported: number;
  warnings: string[];
  datasetDir: string;
}

const VALID_VEG_TYPES = new Set<string>(["veg", "egg", "nonveg"]);

export function resolveDatasetDir(overrideDir?: string): string {
  const candidates = [
    overrideDir,
    process.env.DATASET_DIR,
    path.resolve(process.cwd(), "../twiggy-genie-data/extracted/twiggy_genie_v1"),
    path.resolve(process.cwd(), "data/twiggy_genie_v1"),
    path.resolve(process.cwd(), "../../twiggy-genie-data/extracted/twiggy_genie_v1"),
  ].filter(Boolean) as string[];

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "restaurants.json")) && fs.existsSync(path.join(dir, "dishes.json"))) {
      return dir;
    }
  }
  throw new Error(
    `Twiggy dataset not found. Checked: ${candidates.join(", ")}. Set DATASET_DIR to the extracted dataset folder.`,
  );
}

export async function seedDatasetIntoDb(db: AppDatabase, overrideDir?: string): Promise<SeedResult> {
  const datasetDir = resolveDatasetDir(overrideDir);
  const warnings: string[] = [];

  const rawRestaurants = JSON.parse(
    fs.readFileSync(path.join(datasetDir, "restaurants.json"), "utf-8"),
  ) as RawRestaurant[];
  const rawDishes = JSON.parse(
    fs.readFileSync(path.join(datasetDir, "dishes.json"), "utf-8"),
  ) as RawDish[];

  const validRestaurantIds = new Set<string>();
  const restaurantRows = rawRestaurants
    .filter((r) => {
      if (!r.id || !r.name || !r.city) {
        warnings.push(`Skipped invalid restaurant record: ${JSON.stringify(r)}`);
        return false;
      }
      if (validRestaurantIds.has(r.id)) {
        warnings.push(`Duplicate restaurant id skipped: ${r.id}`);
        return false;
      }
      validRestaurantIds.add(r.id);
      return true;
    })
    .map((r) => ({
      id: r.id,
      externalId: r.id,
      name: r.name,
      description: r.description ?? "",
      city: r.city,
      cuisine: r.cuisine,
      address: `${r.name}, ${r.city}`,
      lat: Number(r.lat),
      lng: Number(r.lng),
      rating: Number(r.rating),
      openHours: r.open_hours ?? "10:00-23:00",
      isOpen: Boolean(r.is_open),
      priceBand: Number(r.price_band ?? 2),
    }));

  // Upsert restaurants in batches
  const rBatchSize = 50;
  for (let i = 0; i < restaurantRows.length; i += rBatchSize) {
    const batch = restaurantRows.slice(i, i + rBatchSize);
    await db
      .insert(restaurants)
      .values(batch)
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: sql`excluded.name`,
          description: sql`excluded.description`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
        },
      });
  }

  const seenDishIds = new Set<string>();
  const dishRows = rawDishes
    .filter((d) => {
      if (!d.id || !d.restaurant_id || !d.name) {
        warnings.push(`Skipped invalid dish record: ${JSON.stringify(d)}`);
        return false;
      }
      if (!validRestaurantIds.has(d.restaurant_id)) {
        warnings.push(`Orphan dish skipped: ${d.id} (missing restaurant ${d.restaurant_id})`);
        return false;
      }
      if (seenDishIds.has(d.id)) {
        warnings.push(`Duplicate dish id skipped: ${d.id}`);
        return false;
      }
      if (!VALID_VEG_TYPES.has(d.veg_type)) {
        warnings.push(`Dish ${d.id} has unexpected veg_type "${d.veg_type}", defaulting conservatively.`);
      }
      seenDishIds.add(d.id);
      return true;
    })
    .map((d) => ({
      id: d.id,
      externalId: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      description: `${d.name} (${d.veg_type}${d.jain_friendly ? ", Jain-friendly" : ""})`,
      pricePaise: Math.round(Number(d.price) * 100),
      vegType: (VALID_VEG_TYPES.has(d.veg_type) ? d.veg_type : "nonveg") as VegType,
      jainFriendly: Boolean(d.jain_friendly),
      allergens: Array.isArray(d.allergens)
        ? d.allergens.map((a) => String(a).trim().toLowerCase()).filter(Boolean)
        : [],
      spiceLevel: Number(d.spice_level ?? 1),
      prepMinutes: Number(d.prep_minutes ?? 20),
      rating: Number(d.rating ?? 4.0),
      isAvailable: true,
    }));

  // Upsert dishes in batches
  const dBatchSize = 200;
  for (let i = 0; i < dishRows.length; i += dBatchSize) {
    const batch = dishRows.slice(i, i + dBatchSize);
    await db
      .insert(dishes)
      .values(batch)
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          description: sql`excluded.description`,
          pricePaise: sql`excluded.price_paise`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          allergens: sql`excluded.allergens`,
          spiceLevel: sql`excluded.spice_level`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
          isAvailable: sql`excluded.is_available`,
        },
      });
  }

  return {
    restaurantsImported: restaurantRows.length,
    dishesImported: dishRows.length,
    warnings,
    datasetDir,
  };
}
