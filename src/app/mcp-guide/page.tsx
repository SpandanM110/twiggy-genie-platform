import { Plug, ShieldCheck, Terminal } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import McpPlayground from "@/components/McpPlayground";

const TOOLS = [
  { name: "search_restaurants", desc: "Search open restaurants by city, cuisine, diet, budget, rating, and ETA." },
  { name: "get_menu", desc: "Fetch restaurant menu (e.g. R001) with diet, Jain, allergen, spice, and ETA metadata." },
  { name: "add_to_cart", desc: "Add an available dish (e.g. D0001) with strict server-side safety checks." },
  { name: "view_cart", desc: "View active user cart with server-calculated paise totals." },
  { name: "preview_order", desc: "Validate cart and issue a single-use confirmationId bound to cart version." },
  { name: "place_order", desc: "Atomically place an order with a valid confirmationId (+ highValueConfirmed > ₹2,000)." },
  { name: "track_order", desc: "Track order status deterministically from persisted UTC timestamps." },
  { name: "cancel_order", desc: "Cancel eligible orders (PLACED or ACCEPTED status only)." },
];

export default function McpGuidePage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
            <Plug className="h-3.5 w-3.5" />
            Streamable HTTP · Stateless MCP Server
          </div>
          <h1 className="mt-3 text-3xl font-bold text-slate-900">MCP Integration Guide</h1>
          <p className="mt-2 text-sm text-slate-600">
            Connect MCP Inspector, Claude Desktop, Cursor, or automated evaluation harnesses to{" "}
            <code className="rounded bg-slate-200 px-1.5 py-0.5">/mcp</code> using a Bearer token.
          </p>
        </div>

        <McpPlayground />

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Terminal className="h-5 w-5 text-orange-600" />
            1. Mint an Evaluation Bearer Token
          </h2>
          <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 text-xs text-slate-100">
{`curl -X POST https://YOUR_DOMAIN/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{
    "profile": {
      "diet": "veg",
      "allergens": ["peanut"],
      "city": "Bhopal",
      "budget": 500
    }
  }'`}
          </pre>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            2. Call /mcp with Authorization Header
          </h2>
          <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 text-xs text-slate-100">
{`Authorization: Bearer <TOKEN_FROM_EVAL_ENDPOINT>
Endpoint:      https://YOUR_DOMAIN/mcp
Transport:     Streamable HTTP (stateless, JSON/SSE compatible)`}
          </pre>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900 mb-4">8 Exposed MCP Tools</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {TOOLS.map((t) => (
              <div key={t.name} className="rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                <code className="text-xs font-bold text-orange-700">{t.name}</code>
                <p className="mt-1 text-xs text-slate-600">{t.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
