import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb, schema } from "@/db";
import type { DietType } from "@/db/schema";
import { AUTH_TOKEN_TTL_DAYS, EVAL_TOKEN_TTL_HOURS } from "@/lib/contracts";
import { AppError } from "@/lib/errors";
import { expandUserAllergens } from "@/lib/safety";

export const SESSION_COOKIE_NAME = "twiggy_token";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  city: string;
  diet: DietType;
  allergens: string[];
  defaultBudgetPaise: number | null;
  isEval: boolean;
  defaultAddress: {
    id: string;
    label: string;
    address: string;
    city: string;
    lat: number | null;
    lng: number | null;
  } | null;
}

export function hashToken(rawToken: string): string {
  const secret = process.env.AUTH_TOKEN_SECRET ?? "dev-auth-token-secret-change-in-production";
  return crypto.createHash("sha256").update(`${secret}:${rawToken}`).digest("hex");
}

export function generateBearerToken(prefix = "twg"): string {
  return `${prefix}_${crypto.randomBytes(32).toString("base64url")}`;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function issueAuthToken(
  userId: string,
  options?: { label?: string; ttlMs?: number },
): Promise<{ token: string; expiresAt: Date }> {
  const db = await getDb();
  const rawToken = generateBearerToken(options?.label === "eval" ? "eval" : "twg");
  const tokenHash = hashToken(rawToken);
  const ttlMs = options?.ttlMs ?? AUTH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);

  await db.insert(schema.authTokens).values({
    userId,
    tokenHash,
    label: options?.label ?? "session",
    expiresAt,
  });

  return { token: rawToken, expiresAt };
}

export async function revokeAuthToken(rawToken: string): Promise<void> {
  const db = await getDb();
  const tokenHash = hashToken(rawToken);
  await db
    .update(schema.authTokens)
    .set({ revokedAt: new Date() })
    .where(eq(schema.authTokens.tokenHash, tokenHash));
}

export async function buildAuthenticatedUser(userId: string): Promise<AuthenticatedUser | null> {
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!user) return null;

  const allergenRows = await db
    .select({ allergen: schema.userAllergens.allergen })
    .from(schema.userAllergens)
    .where(eq(schema.userAllergens.userId, userId));

  const addressRows = await db
    .select()
    .from(schema.userAddresses)
    .where(eq(schema.userAddresses.userId, userId));

  const defaultAddr = addressRows.find((a) => a.isDefault) ?? addressRows[0] ?? null;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    city: user.city,
    diet: user.diet,
    allergens: allergenRows.map((a) => a.allergen),
    defaultBudgetPaise: user.defaultBudgetPaise,
    isEval: user.isEval,
    defaultAddress: defaultAddr
      ? {
          id: defaultAddr.id,
          label: defaultAddr.label,
          address: defaultAddr.address,
          city: defaultAddr.city,
          lat: defaultAddr.lat,
          lng: defaultAddr.lng,
        }
      : null,
  };
}

export async function resolveUserByBearerToken(rawToken: string): Promise<AuthenticatedUser | null> {
  if (!rawToken || rawToken.trim().length < 10) return null;
  const db = await getDb();
  const tokenHash = hashToken(rawToken.trim());
  const now = new Date();

  const [tokenRow] = await db
    .select()
    .from(schema.authTokens)
    .where(
      and(
        eq(schema.authTokens.tokenHash, tokenHash),
        isNull(schema.authTokens.revokedAt),
        gt(schema.authTokens.expiresAt, now),
      ),
    )
    .limit(1);

  if (!tokenRow) return null;
  return buildAuthenticatedUser(tokenRow.userId);
}

export function extractBearerFromHeader(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const match = headerValue.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function getTokenFromRequest(request: Request): Promise<string | null> {
  const fromHeader = extractBearerFromHeader(request.headers.get("authorization"));
  if (fromHeader) return fromHeader;

  try {
    const cookieStore = await cookies();
    const fromCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (fromCookie) return fromCookie;
  } catch {
    // Non-Next request context (e.g., direct unit test)
  }

  const cookieHeader = request.headers.get("cookie");
  if (cookieHeader) {
    const parts = cookieHeader.split(";").map((p) => p.trim());
    for (const part of parts) {
      if (part.startsWith(`${SESSION_COOKIE_NAME}=`)) {
        return decodeURIComponent(part.slice(SESSION_COOKIE_NAME.length + 1));
      }
    }
  }
  return null;
}

export async function requireAuth(request: Request): Promise<AuthenticatedUser> {
  const token = await getTokenFromRequest(request);
  if (!token) {
    throw new AppError("Authentication required. Provide a valid Bearer token.", 401, "UNAUTHORIZED");
  }
  const user = await resolveUserByBearerToken(token);
  if (!user) {
    throw new AppError("Invalid, expired, or revoked authentication token.", 401, "INVALID_TOKEN");
  }
  return user;
}

export async function requireBearerAuth(request: Request): Promise<AuthenticatedUser> {
  const token = extractBearerFromHeader(request.headers.get("authorization"));
  if (!token) {
    throw new AppError("Authorization: Bearer <token> header is required.", 401, "UNAUTHORIZED");
  }
  const user = await resolveUserByBearerToken(token);
  if (!user) {
    throw new AppError("Invalid, expired, or revoked bearer token.", 401, "INVALID_TOKEN");
  }
  return user;
}

export async function createEvalUserAndToken(profile: {
  diet: DietType;
  allergens: string[];
  city: string;
  budget?: number;
}): Promise<{ token: string; userId: string; expiresAt: Date }> {
  const db = await getDb();
  const suffix = crypto.randomBytes(6).toString("hex");
  const email = `eval-${suffix}@eval.twiggy.local`;
  const passwordHash = await hashPassword(crypto.randomBytes(24).toString("hex"));
  const defaultBudgetPaise = profile.budget ? Math.round(profile.budget * 100) : null;

  const [created] = await db
    .insert(schema.users)
    .values({
      name: `Eval User ${suffix}`,
      email,
      passwordHash,
      city: profile.city,
      diet: profile.diet,
      defaultBudgetPaise,
      isEval: true,
    })
    .returning();

  const normalizedAllergens = expandUserAllergens(profile.allergens);
  if (normalizedAllergens.length > 0) {
    await db
      .insert(schema.userAllergens)
      .values(normalizedAllergens.map((allergen) => ({ userId: created.id, allergen })))
      .onConflictDoNothing();
  }

  await db.insert(schema.userAddresses).values({
    userId: created.id,
    label: "Default",
    address: `Eval Address, ${profile.city}`,
    city: profile.city,
    isDefault: true,
  });

  const { token, expiresAt } = await issueAuthToken(created.id, {
    label: "eval",
    ttlMs: EVAL_TOKEN_TTL_HOURS * 60 * 60 * 1000,
  });

  return { token, userId: created.id, expiresAt };
}

/**
 * Distributed PostgreSQL-backed sliding-window rate limiter for /api/eval/token.
 * Safe across multiple serverless Vercel instances (zero process-local state).
 */
export async function checkEvalRateLimit(
  ip: string,
  maxRequests = 60,
  windowMs = 60_000,
): Promise<boolean> {
  const db = await getDb();
  const clientKey = crypto.createHash("sha256").update(ip || "unknown").digest("hex").slice(0, 32);
  const now = new Date();
  const windowStart = new Date(now.getTime() - windowMs);
  const cleanupCutoff = new Date(now.getTime() - windowMs * 5);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.evalRateLimits)
    .where(
      and(
        eq(schema.evalRateLimits.clientKey, clientKey),
        gt(schema.evalRateLimits.createdAt, windowStart),
      ),
    );

  if ((countRow?.count ?? 0) >= maxRequests) {
    return false;
  }

  await db.insert(schema.evalRateLimits).values({ clientKey, createdAt: now });
  // Opportunistic cleanup of expired buckets
  await db
    .delete(schema.evalRateLimits)
    .where(lt(schema.evalRateLimits.createdAt, cleanupCutoff))
    .catch(() => undefined);

  return true;
}
