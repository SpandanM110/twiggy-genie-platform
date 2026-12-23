import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { approveOrderConfirmation, placeOrder } from "@/lib/commerce";
import { placeOrderInputSchema } from "@/lib/contracts";
import { toErrorPayload } from "@/lib/errors";

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await request.json();
    const parsed = placeOrderInputSchema.parse(raw);
    // Explicit REST confirmation records server-side approval atomically before placement
    await approveOrderConfirmation(user, parsed.confirmationId, {
      approveHighValue: parsed.highValueConfirmed,
    });
    const order = await placeOrder(user, {
      ...parsed,
      requireStoredApproval: true,
    });
    return NextResponse.json(order, { status: 201 });
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
