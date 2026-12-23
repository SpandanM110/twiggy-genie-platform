import { z } from "zod";
import { DIET_VALUES } from "@/db/schema";

export const HIGH_VALUE_THRESHOLD_PAISE = 200_000; // ₹2,000
export const HIGH_VALUE_THRESHOLD_RUPEES = 2000;
export const DEFAULT_DELIVERY_FEE_PAISE = 4_000; // ₹40
export const CONFIRMATION_TTL_MINUTES = 15;
export const AUTH_TOKEN_TTL_DAYS = 30;
export const EVAL_TOKEN_TTL_HOURS = 24;

export const CITY_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Pune: { lat: 18.5204, lng: 73.8567 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Bhopal: { lat: 23.2599, lng: 77.4126 },
};

export const ALLERGEN_OPTIONS = [
  "gluten",
  "dairy",
  "peanut",
  "tree_nut",
  "soy",
  "egg",
  "shellfish",
] as const;

export const dietSchema = z.enum(DIET_VALUES);

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(128),
  city: z.string().trim().min(2).max(60).default("Bengaluru"),
  diet: dietSchema.default("veg"),
  allergens: z.array(z.string().trim().min(1)).default([]),
  defaultBudgetRupees: z.number().positive().max(100000).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1).max(128),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  city: z.string().trim().min(2).max(60).optional(),
  diet: dietSchema.optional(),
  allergens: z.array(z.string().trim().min(1)).optional(),
  defaultBudgetRupees: z.number().positive().max(100000).nullable().optional(),
});

export const addAddressSchema = z.object({
  label: z.string().trim().min(1).max(40),
  address: z.string().trim().min(5).max(300),
  city: z.string().trim().min(2).max(60),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  isDefault: z.boolean().default(false),
});

export const evalTokenRequestSchema = z.object({
  profile: z.object({
    diet: dietSchema,
    allergens: z.array(z.string().trim().min(1)).default([]),
    city: z.string().trim().min(2).max(60),
    budget: z.number().positive().max(100000).optional(),
  }),
});

export const searchRestaurantsInputSchema = z.object({
  query: z.string().trim().max(120).optional(),
  city: z.string().trim().max(60).optional(),
  cuisine: z.string().trim().max(60).optional(),
  diet: dietSchema.optional(),
  vegOnly: z.boolean().optional(),
  maxPrice: z.number().positive().max(50000).optional(),
  minRating: z.number().min(0).max(5).optional(),
  openOnly: z.boolean().optional().default(true),
  maxEtaMinutes: z.number().positive().max(180).optional(),
  limit: z.number().int().min(1).max(50).optional().default(15),
});

export const addToCartInputSchema = z.object({
  dishId: z.string().trim().min(1).max(40),
  quantity: z.number().int().min(1).max(50).default(1),
  specialInstructions: z.string().trim().max(240).optional().default(""),
  replaceCart: z.boolean().optional().default(false),
});

export const updateCartItemSchema = z.object({
  dishId: z.string().trim().min(1).max(40),
  quantity: z.number().int().min(0).max(50),
  specialInstructions: z.string().trim().max(240).optional(),
});

export const placeOrderInputSchema = z.object({
  confirmationId: z.string().trim().min(8).max(128),
  highValueConfirmed: z.boolean().optional().default(false),
});

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function formatRupees(paise: number): string {
  const rupees = paiseToRupees(paise);
  return Number.isInteger(rupees) ? `₹${rupees}` : `₹${rupees.toFixed(2)}`;
}
