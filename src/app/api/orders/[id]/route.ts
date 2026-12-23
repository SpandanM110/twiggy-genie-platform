import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { trackOrder } from "@/lib/commerce";
import { toErrorPayload } from "@/lib/errors";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const user = await requireAuth(request);
    const order = await trackOrder(user, id);
    return NextResponse.json(order);
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
