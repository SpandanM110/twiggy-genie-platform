import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { cancelOrder } from "@/lib/commerce";
import { toErrorPayload } from "@/lib/errors";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const user = await requireAuth(request);
    const order = await cancelOrder(user, id);
    return NextResponse.json(order);
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
