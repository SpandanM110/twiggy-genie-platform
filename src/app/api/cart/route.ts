import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { clearCart, viewCart } from "@/lib/commerce";
import { toErrorPayload } from "@/lib/errors";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const cart = await viewCart(user);
    return NextResponse.json(cart);
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAuth(request);
    const cart = await clearCart(user);
    return NextResponse.json(cart);
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
