import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { previewOrder } from "@/lib/commerce";
import { toErrorPayload } from "@/lib/errors";

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const preview = await previewOrder(user);
    return NextResponse.json(preview);
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
