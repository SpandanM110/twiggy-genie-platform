import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import {
  buildAuthenticatedUser,
  issueAuthToken,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { loginSchema } from "@/lib/contracts";
import { AppError, toErrorPayload } from "@/lib/errors";

export async function POST(request: Request) {
  try {
    const raw = await request.json();
    const parsed = loginSchema.parse(raw);
    const db = await getDb();

    const [userRow] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, parsed.email))
      .limit(1);

    if (!userRow || !(await verifyPassword(parsed.password, userRow.passwordHash))) {
      throw new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }

    const { token, expiresAt } = await issueAuthToken(userRow.id, { label: "web" });
    const user = await buildAuthenticatedUser(userRow.id);

    const response = NextResponse.json({
      user,
      token,
      expiresAt: expiresAt.toISOString(),
    });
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
