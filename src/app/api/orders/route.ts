import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { listOrders } from "@/lib/commerce";
import { toErrorPayload } from "@/lib/errors";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const orders = await listOrders(user);
    return NextResponse.json({ orders });
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
