import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import {
  buildAuthenticatedUser,
  hashPassword,
  issueAuthToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { registerSchema } from "@/lib/contracts";
import { AppError, toErrorPayload } from "@/lib/errors";
import { expandUserAllergens } from "@/lib/safety";

export async function POST(request: Request) {
  try {
    const raw = await request.json();
    const parsed = registerSchema.parse(raw);
    const db = await getDb();

    const [existing] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, parsed.email))
      .limit(1);

    if (existing) {
      throw new AppError("An account with this email already exists.", 409, "EMAIL_EXISTS");
    }

    const passwordHash = await hashPassword(parsed.password);
    const defaultBudgetPaise = parsed.defaultBudgetRupees
      ? Math.round(parsed.defaultBudgetRupees * 100)
      : null;

    const [created] = await db
      .insert(schema.users)
      .values({
        name: parsed.name,
        email: parsed.email,
        passwordHash,
        city: parsed.city,
        diet: parsed.diet,
        defaultBudgetPaise,
      })
      .returning();

    const allergens = expandUserAllergens(parsed.allergens);
    if (allergens.length > 0) {
      await db
        .insert(schema.userAllergens)
        .values(allergens.map((allergen) => ({ userId: created.id, allergen })))
        .onConflictDoNothing();
    }

    await db.insert(schema.userAddresses).values({
      userId: created.id,
      label: "Home",
      address: `${parsed.city}, India`,
      city: parsed.city,
      isDefault: true,
    });

    const { token, expiresAt } = await issueAuthToken(created.id, { label: "web" });
    const user = await buildAuthenticatedUser(created.id);

    const response = NextResponse.json(
      { user, token, expiresAt: expiresAt.toISOString() },
      { status: 201 },
    );
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });
    return response;
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
