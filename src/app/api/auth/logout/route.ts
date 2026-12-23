import { NextResponse } from "next/server";
import { getTokenFromRequest, revokeAuthToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { toErrorPayload } from "@/lib/errors";

export async function POST(request: Request) {
  try {
    const token = await getTokenFromRequest(request);
    if (token) {
      await revokeAuthToken(token);
    }
    const response = NextResponse.json({ status: "logged_out" });
    response.cookies.set(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
