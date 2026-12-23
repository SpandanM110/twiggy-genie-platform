import { NextResponse } from "next/server";
import { getTokenFromRequest, resolveUserByBearerToken } from "@/lib/auth";
import { getRestaurantById } from "@/lib/commerce";
import { toErrorPayload } from "@/lib/errors";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const token = await getTokenFromRequest(request);
    const user = token ? await resolveUserByBearerToken(token) : null;
    const restaurant = await getRestaurantById(id, user);
    return NextResponse.json({ restaurant });
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
