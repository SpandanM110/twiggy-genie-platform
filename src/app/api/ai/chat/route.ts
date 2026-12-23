import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getConversationMessages, runGenieTurn } from "@/lib/agent/orchestrator";
import { toErrorPayload } from "@/lib/errors";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const chatBodySchema = z.object({
  message: z.string().trim().min(1).max(2000),
  conversationId: z.string().uuid().optional().nullable(),
});

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const url = new URL(request.url);
    const conversationId = url.searchParams.get("conversationId");
    if (!conversationId) {
      return NextResponse.json({ messages: [] });
    }
    const messages = await getConversationMessages(user.id, conversationId);
    return NextResponse.json({ messages });
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await request.json();
    const parsed = chatBodySchema.parse(raw);

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const emit = (event: unknown) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        };
        try {
          await runGenieTurn({
            user,
            message: parsed.message,
            conversationId: parsed.conversationId,
            emit,
          });
        } catch (err) {
          emit({
            type: "error",
            message: err instanceof Error ? err.message : "Streaming error",
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    const { status, body } = toErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}
