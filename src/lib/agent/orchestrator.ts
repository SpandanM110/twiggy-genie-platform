import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { AuthenticatedUser } from "@/lib/auth";
import {
  isExplicitConfirmationMessage,
  isExplicitHighValueApproval,
  searchRestaurants,
  viewCart,
} from "@/lib/commerce";
import { formatRupees } from "@/lib/contracts";
import { streamWithFallback, getConfiguredProviders, type ProviderMessage } from "./providers";
import { buildGenieSystemPrompt } from "./system-prompt";
import { executeGenieTool, GENIE_TOOLS } from "./tools";

function compactToolResultForLlm(toolName: string, data: unknown): string {
  if (!data || typeof data !== "object") return JSON.stringify(data);
  const obj = data as Record<string, unknown>;

  if (toolName === "search_restaurants" && Array.isArray(obj.restaurants)) {
    const compact = obj.restaurants.slice(0, 8).map((r) => {
      const rest = r as Record<string, unknown>;
      return {
        id: rest.id,
        name: rest.name,
        city: rest.city,
        cuisine: rest.cuisine,
        rating: rest.rating,
        isOpen: rest.isOpen,
        etaMin: rest.etaMinutes,
        minPriceRs: rest.minPriceRupees,
        matches: rest.matchingDishCount,
      };
    });
    return JSON.stringify({ count: obj.count, restaurants: compact });
  }

  if (toolName === "get_menu" && Array.isArray(obj.dishes)) {
    const restaurant = obj.restaurant as Record<string, unknown> | undefined;
    const safeDishes = (obj.dishes as Array<Record<string, unknown>>).filter(
      (d) => d.safeForUser !== false,
    );
    const sample = (safeDishes.length > 0 ? safeDishes : (obj.dishes as Array<Record<string, unknown>>))
      .slice(0, 12)
      .map((d) => ({
        id: d.id,
        name: d.name,
        rs: d.priceRupees,
        veg: d.vegType,
        jain: d.jainFriendly,
        spice: d.spiceLevel,
        etaMin: d.etaMinutes,
        allergens: d.allergens,
        safe: d.safeForUser,
      }));
    return JSON.stringify({
      restaurant: restaurant
        ? { id: restaurant.id, name: restaurant.name, city: restaurant.city, isOpen: restaurant.isOpen }
        : undefined,
      totalDishes: obj.count,
      safeDishes: safeDishes.length,
      dishes: sample,
    });
  }

  return JSON.stringify(data);
}

function sanitizePublicErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : "Genie encountered an unexpected error.";
  if (/TPM|413|request too large/i.test(raw)) {
    return "The AI provider briefly hit a request-size limit while checking multiple menus. Please try narrowing your query (e.g., ask for a specific restaurant or city).";
  }
  if (/429|rate limit/i.test(raw)) {
    return "The AI provider is temporarily rate-limited. Please try again in a few seconds.";
  }
  if (/HTTP\s+\d{3}|\{.*"error"/i.test(raw)) {
    return "Genie had trouble reaching the AI provider just now. Please try again in a moment.";
  }
  return raw;
}

export type GenieStreamEvent =
  | { type: "meta"; conversationId: string; provider?: string; model?: string; fallbackUsed?: boolean }
  | { type: "tool_start"; tool: string; args: Record<string, unknown> }
  | { type: "tool_result"; tool: string; ok: boolean; data: unknown }
  | { type: "cart_update"; cart: unknown }
  | { type: "text"; delta: string }
  | { type: "error"; message: string }
  | { type: "done"; conversationId: string };

export async function getOrCreateConversation(userId: string, conversationId?: string | null) {
  const db = await getDb();
  if (conversationId) {
    const [existing] = await db
      .select()
      .from(schema.conversations)
      .where(eq(schema.conversations.id, conversationId))
      .limit(1);
    if (existing && existing.userId === userId) {
      return existing;
    }
  }

  const [created] = await db
    .insert(schema.conversations)
    .values({ userId, title: "Genie Order Session" })
    .returning();
  return created;
}

export async function getConversationMessages(userId: string, conversationId: string) {
  const db = await getDb();
  const [conv] = await db
    .select()
    .from(schema.conversations)
    .where(eq(schema.conversations.id, conversationId))
    .limit(1);
  if (!conv || conv.userId !== userId) return [];

  return db
    .select()
    .from(schema.conversationMessages)
    .where(eq(schema.conversationMessages.conversationId, conversationId))
    .orderBy(asc(schema.conversationMessages.createdAt));
}

export async function runGenieTurn(options: {
  user: AuthenticatedUser;
  message: string;
  conversationId?: string | null;
  emit: (event: GenieStreamEvent) => void;
}): Promise<void> {
  const { user, message, emit } = options;
  const db = await getDb();
  const conversation = await getOrCreateConversation(user.id, options.conversationId);

  emit({ type: "meta", conversationId: conversation.id });

  // Persist user message
  await db.insert(schema.conversationMessages).values({
    conversationId: conversation.id,
    role: "user",
    content: message,
  });

  // Load recent history for multi-turn context
  const historyRows = await db
    .select()
    .from(schema.conversationMessages)
    .where(eq(schema.conversationMessages.conversationId, conversation.id))
    .orderBy(asc(schema.conversationMessages.createdAt));

  const providerMessages: ProviderMessage[] = [
    { role: "system", content: buildGenieSystemPrompt(user) },
    ...historyRows
      .filter((r) => r.role === "user" || r.role === "assistant")
      .slice(-16)
      .map((r) => ({ role: r.role as "user" | "assistant", content: r.content })),
  ];

  // If no LLM API keys are configured, perform a real DB-backed discovery fallback so the UI stays useful & honest
  if (getConfiguredProviders().length === 0) {
    emit({ type: "tool_start", tool: "search_restaurants", args: { city: user.city, diet: user.diet, limit: 5 } });
    const searchRes = await searchRestaurants({ city: user.city, diet: user.diet, limit: 5 }, user);
    emit({ type: "tool_result", tool: "search_restaurants", ok: true, data: searchRes });

    const lines = searchRes.restaurants
      .slice(0, 5)
      .map(
        (r) =>
          `- **${r.name}** (\`${r.id}\`) · ${r.cuisine} · ⭐ ${r.rating} · ~${r.etaMinutes} min · from ₹${r.minPriceRupees}`,
      )
      .join("\n");

    const assistantText = [
      `No live LLM key is configured yet (\`GROQ_API_KEY\` / \`FREEAI_API_KEY\`), so I ran a direct backend search for **${user.diet}** options in **${user.city}** (excluding: ${user.allergens.join(", ") || "none"}):`,
      "",
      lines || "No matching open restaurants found.",
      "",
      "You can browse menus directly from **Restaurants**, add items to your cart, preview, and place orders—all backed by the exact same database and MCP tools.",
    ].join("\n");

    emit({ type: "text", delta: assistantText });
    await db.insert(schema.conversationMessages).values({
      conversationId: conversation.id,
      role: "assistant",
      content: assistantText,
      toolMetadata: { mode: "no_llm_key_db_fallback", tool: "search_restaurants" },
    });
    emit({ type: "done", conversationId: conversation.id });
    return;
  }

  const toolLog: Array<{ tool: string; ok: boolean; args: unknown }> = [];
  let finalText = "";
  let usedProvider: string | undefined;
  let usedModel: string | undefined;
  let fallbackUsed = false;
  let previewedThisTurn = false;
  const explicitConfirmThisTurn = isExplicitConfirmationMessage(message);
  const explicitHighValueThisTurn = isExplicitHighValueApproval(message);

  try {
    for (let step = 0; step < 6; step++) {
      let stepText = "";
      const completion = await streamWithFallback(
        providerMessages,
        GENIE_TOOLS,
        (delta) => {
          stepText += delta;
          emit({ type: "text", delta });
        },
      );
      usedProvider = completion.provider;
      usedModel = completion.model;
      fallbackUsed = fallbackUsed || completion.fallbackUsed;

      emit({
        type: "meta",
        conversationId: conversation.id,
        provider: usedProvider,
        model: usedModel,
        fallbackUsed,
      });

      const assistantMsg = completion.message;
      const toolCalls = assistantMsg.tool_calls ?? [];

      if (toolCalls.length === 0) {
        finalText = stepText || assistantMsg.content || "I'm ready to help with your Twiggy order.";
        if (!stepText) {
          emit({ type: "text", delta: finalText });
        }
        break;
      }

      providerMessages.push({
        role: "assistant",
        content: assistantMsg.content,
        tool_calls: toolCalls,
      });

      let cartDirty = false;
      let stoppedForPreview: Record<string, unknown> | null = null;
      for (const tc of toolCalls) {
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
        } catch {
          parsedArgs = {};
        }

        emit({ type: "tool_start", tool: tc.function.name, args: parsedArgs });
        const result = await executeGenieTool(tc.function.name, parsedArgs, user, {
          previewedThisTurn,
          explicitConfirmThisTurn,
          explicitHighValueThisTurn,
        });
        toolLog.push({ tool: tc.function.name, ok: result.ok, args: parsedArgs });
        emit({
          type: "tool_result",
          tool: tc.function.name,
          ok: result.ok,
          data: result.data,
        });

        if (result.cartChanged) {
          cartDirty = true;
        }
        if (result.stopLoopAfterPreview && result.ok && result.data && typeof result.data === "object") {
          previewedThisTurn = true;
          stoppedForPreview = result.data as Record<string, unknown>;
        }

        providerMessages.push({
          role: "tool",
          tool_call_id: tc.id,
          name: tc.function.name,
          content: compactToolResultForLlm(tc.function.name, result.data),
        });
      }

      if (cartDirty) {
        const latestCart = await viewCart(user);
        emit({ type: "cart_update", cart: latestCart });
      }

      // P0 SECURITY: Immediately stop the tool loop after preview_order so the LLM can NEVER
      // call place_order in the same user turn without seeing explicit user approval next turn.
      if (stoppedForPreview) {
        const hv = Boolean(stoppedForPreview.requiresHighValueConfirm);
        const total =
          typeof stoppedForPreview.totalPaise === "number"
            ? formatRupees(stoppedForPreview.totalPaise)
            : String(stoppedForPreview.totalFormatted ?? "");
        const summary = [
          `**Order Preview Ready** (${stoppedForPreview.confirmationId})`,
          `- Subtotal: ${stoppedForPreview.subtotalFormatted} · Delivery: ${stoppedForPreview.deliveryFeeFormatted} · **Total: ${total}**`,
          `- ETA: ~${stoppedForPreview.etaMinutes} min`,
          "",
          hv
            ? "This order exceeds **₹2,000**. Please reply with an explicit high-value confirmation (e.g., *Yes, I explicitly confirm placing this high-value order*) or use the Live Cart confirmation checkbox."
            : "Please reply **Yes, place my order** (or use the Live Cart button) to authorize placement.",
        ].join("\n");
        finalText = stepText ? `${stepText}\n\n${summary}` : summary;
        emit({ type: "text", delta: stepText ? `\n\n${summary}` : summary });
        break;
      }
    }

    if (!finalText) {
      finalText = "I completed the requested tool checks. Please check your cart or tell me what you'd like to do next.";
      emit({ type: "text", delta: finalText });
    }

    await db.insert(schema.conversationMessages).values({
      conversationId: conversation.id,
      role: "assistant",
      content: finalText,
      toolMetadata: {
        provider: usedProvider,
        model: usedModel,
        fallbackUsed,
        tools: toolLog,
      },
    });
  } catch (err) {
    console.error("[Genie] Turn failed:", err);
    emit({ type: "error", message: sanitizePublicErrorMessage(err) });
  } finally {
    await db
      .update(schema.conversations)
      .set({ updatedAt: new Date() })
      .where(eq(schema.conversations.id, conversation.id));
    emit({ type: "done", conversationId: conversation.id });
  }
}
