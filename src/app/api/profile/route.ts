import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { buildAuthenticatedUser, requireAuth } from "@/lib/auth";
import { addAddressSchema, updateProfileSchema } from "@/lib/contracts";
import { toErrorPayload } from "@/lib/errors";
import { expandUserAllergens } from "@/lib/safety";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const db = await getDb();
    const addresses = await db
      .select()
      .from(schema.userAddresses)
      .where(eq(schema.userAddresses.userId, user.id));
    return NextResponse.json({ user, addresses });
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await request.json();
    const parsed = updateProfileSchema.parse(raw);
    const db = await getDb();

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.city !== undefined) updates.city = parsed.city;
    if (parsed.diet !== undefined) updates.diet = parsed.diet;
    if (parsed.defaultBudgetRupees !== undefined) {
      updates.defaultBudgetPaise =
        parsed.defaultBudgetRupees === null ? null : Math.round(parsed.defaultBudgetRupees * 100);
    }

    await db.update(schema.users).set(updates).where(eq(schema.users.id, user.id));

    if (parsed.allergens !== undefined) {
      await db.delete(schema.userAllergens).where(eq(schema.userAllergens.userId, user.id));
      const normalized = expandUserAllergens(parsed.allergens);
      if (normalized.length > 0) {
        await db
          .insert(schema.userAllergens)
          .values(normalized.map((allergen) => ({ userId: user.id, allergen })))
          .onConflictDoNothing();
      }
    }

    const updated = await buildAuthenticatedUser(user.id);
    return NextResponse.json({ user: updated });
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await request.json();
    const parsed = addAddressSchema.parse(raw);
    const db = await getDb();

    if (parsed.isDefault) {
      await db
        .update(schema.userAddresses)
        .set({ isDefault: false })
        .where(eq(schema.userAddresses.userId, user.id));
    }

    const [created] = await db
      .insert(schema.userAddresses)
      .values({
        userId: user.id,
        label: parsed.label,
        address: parsed.address,
        city: parsed.city,
        lat: parsed.lat ?? null,
        lng: parsed.lng ?? null,
        isDefault: parsed.isDefault,
      })
      .returning();

    return NextResponse.json({ address: created }, { status: 201 });
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
