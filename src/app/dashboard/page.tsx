"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Send,
  Sparkles,
  Wrench,
  CheckCircle2,
  XCircle,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CartPanel, type CartData } from "@/components/CartPanel";
import { GenieToolCards, type GenieToolCardData } from "@/components/GenieToolCards";

interface UserProfile {
  id: string;
  name: string;
  city: string;
  diet: string;
  allergens: string[];
  defaultBudgetPaise: number | null;
}

type ToolEvent = GenieToolCardData;

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools?: ToolEvent[];
  provider?: string;
  fallbackUsed?: boolean;
}

function renderSimpleMarkdown(text: string): React.ReactNode {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      return (
        <code key={idx} className="rounded bg-black/5 px-1 py-0.5 font-mono text-[12px]">
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return (
        <em key={idx} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{tok}</span>;
  });
}

const SUGGESTIONS = [
  "Find spicy veg options under ₹300",
  "Show me top rated restaurants in my city",
  "What's in my cart right now?",
  "Preview my order",
];

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<CartData | null>(null);
  const [loading, setLoading] = useState(true);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hi! I'm **Genie**, your Twiggy ordering assistant. Tell me what you're craving — I'll check live restaurant menus, enforce your dietary and allergen rules on the backend, and always ask for explicit confirmation before placing an order.",
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function load() {
      const [profileRes, cartRes] = await Promise.all([
        fetch("/api/profile"),
        fetch("/api/cart"),
      ]);
      if (profileRes.status === 401) {
        router.push("/login");
        return;
      }
      if (profileRes.ok) {
        const pd = await profileRes.json();
        setUser(pd.user);
      }
      if (cartRes.ok) {
        const cd = await cartRes.json();
        setCart(cd);
      }
      setLoading(false);
    }
    load();
  }, [router]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  async function sendMessage(textOverride?: string) {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;
    setInput("");
    setSending(true);

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: text,
    };
    const assistantId = `a_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: "assistant", content: "", tools: [] },
    ]);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, conversationId }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({ error: "Request failed" }));
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: `Error: ${errData.error || "Unable to reach Genie."}` }
              : m,
          ),
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const event = JSON.parse(line);
            if (event.type === "meta") {
              if (event.conversationId) setConversationId(event.conversationId);
              if (event.provider) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId
                      ? { ...m, provider: event.provider, fallbackUsed: event.fallbackUsed }
                      : m,
                  ),
                );
              }
            } else if (event.type === "tool_start") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        tools: [
                          ...(m.tools ?? []),
                          { tool: event.tool, status: "running", args: event.args },
                        ],
                      }
                    : m,
                ),
              );
            } else if (event.type === "tool_result") {
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== assistantId) return m;
                  const nextTools = [...(m.tools ?? [])];
                  const idx = nextTools.findIndex(
                    (t) => t.tool === event.tool && t.status === "running",
                  );
                  if (idx >= 0) {
                    nextTools[idx] = {
                      ...nextTools[idx],
                      status: event.ok ? "ok" : "error",
                      data: event.data,
                    };
                  }
                  return { ...m, tools: nextTools };
                }),
              );
            } else if (event.type === "cart_update" && event.cart) {
              setCart(event.cart);
            } else if (event.type === "text" && event.delta) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: m.content + event.delta } : m,
                ),
              );
            } else if (event.type === "error") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: m.content || `Error: ${event.message}` }
                    : m,
                ),
              );
            }
          } catch {
            // ignore malformed line chunk
          }
        }
      }
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: err instanceof Error ? err.message : "Network error." }
            : m,
        ),
      );
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return (
      <AppShell>
        <div className="flex h-[70vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-orange-600" />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell user={user}>
      <div className="mx-auto grid max-w-7xl gap-5 px-4 py-5 lg:grid-cols-12 sm:px-6">
        {/* Main Genie Conversation Pane */}
        <section className="flex h-[calc(100vh-130px)] min-h-[520px] flex-col rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <h1 className="text-sm font-bold text-slate-900">Genie Assistant</h1>
                <p className="text-xs text-slate-500">
                  Live tool calling · Groq primary + FreeAI fallback
                </p>
              </div>
            </div>
            {user && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700 capitalize">
                  {user.diet}
                </span>
                {user.allergens.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 font-medium text-red-700">
                    <ShieldAlert className="h-3 w-3" />
                    No {user.allergens.join(", ")}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-orange-600 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-800"
                  }`}
                >
                  {msg.tools && msg.tools.length > 0 && (
                    <div className="mb-2.5 flex flex-wrap gap-1.5">
                      {msg.tools.map((t, i) => (
                        <span
                          key={`${t.tool}-${i}`}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                            t.status === "ok"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : t.status === "error"
                                ? "border-red-200 bg-red-50 text-red-800"
                                : "border-slate-200 bg-white text-slate-600"
                          }`}
                        >
                          {t.status === "running" ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : t.status === "ok" ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <XCircle className="h-3 w-3" />
                          )}
                          <Wrench className="h-3 w-3" />
                          {t.tool}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="whitespace-pre-wrap">
                    {msg.content ? renderSimpleMarkdown(msg.content) : sending ? "Thinking…" : ""}
                  </div>

                  {msg.tools && msg.tools.length > 0 && (
                    <GenieToolCards
                      tools={msg.tools}
                      onExploreMenu={(restaurantId) =>
                        sendMessage(`Show me the menu for ${restaurantId}`)
                      }
                      onCartUpdate={setCart}
                    />
                  )}

                  {msg.provider && (
                    <p className="mt-2 text-[10px] text-slate-400">
                      via {msg.provider}
                      {msg.fallbackUsed ? " (fallback)" : ""}
                    </p>
                  )}
                </div>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>

          <div className="border-t border-slate-100 p-3 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={sending}
                  onClick={() => sendMessage(s)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600 hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700 cursor-pointer"
                >
                  {s}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="flex gap-2"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Genie for restaurants, menus, cart updates, or order status..."
                disabled={sending}
                className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50 cursor-pointer"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        </section>

        {/* Live Cart Pane */}
        <aside className="lg:col-span-4">
          <CartPanel cart={cart} onCartChange={setCart} compact />
        </aside>
      </div>
    </AppShell>
  );
}
