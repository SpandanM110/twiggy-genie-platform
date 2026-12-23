import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { addToCart, updateCartItem } from "@/lib/commerce";
import { addToCartInputSchema, updateCartItemSchema } from "@/lib/contracts";
import { toErrorPayload } from "@/lib/errors";

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await request.json();
    const parsed = addToCartInputSchema.parse(raw);
    const cart = await addToCart(user, parsed);
    return NextResponse.json(cart, { status: 201 });
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await request.json();
    const parsed = updateCartItemSchema.parse(raw);
    const cart = await updateCartItem(user, parsed);
    return NextResponse.json(cart);
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
