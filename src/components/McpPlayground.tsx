"use client";

import { useState } from "react";
import { KeyRound, ListChecks, Play, Loader2, CheckCircle2, XCircle, Copy, Check } from "lucide-react";

const QUICK_CALLS: Array<{ label: string; name: string; args: Record<string, unknown> }> = [
  { label: "search_restaurants", name: "search_restaurants", args: { city: "Bengaluru", diet: "veg", limit: 3 } },
  { label: "get_menu('R001')", name: "get_menu", args: { restaurantId: "R001" } },
  { label: "add_to_cart('D0001')", name: "add_to_cart", args: { dishId: "D0001", quantity: 1 } },
  { label: "view_cart", name: "view_cart", args: {} },
  { label: "preview_order", name: "preview_order", args: {} },
];

export default function McpPlayground() {
  const [diet, setDiet] = useState<"veg" | "jain" | "eggetarian" | "nonveg">("veg");
  const [city, setCity] = useState("Bengaluru");
  const [allergens, setAllergens] = useState("peanut");
  const [budget, setBudget] = useState("500");

  const [token, setToken] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [toolName, setToolName] = useState("get_menu");
  const [argsText, setArgsText] = useState(JSON.stringify({ restaurantId: "R001" }, null, 2));

  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{
    step: string;
    status: number;
    ok: boolean;
    latencyMs: number;
    body: unknown;
  } | null>(null);

  async function mintToken() {
    setBusy("mint");
    const t0 = performance.now();
    try {
      const allergenList = allergens
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: {
            diet,
            allergens: allergenList,
            city,
            budget: Number(budget) || 500,
          },
        }),
      });
      const json = await res.json();
      const latencyMs = Math.round(performance.now() - t0);
      if (res.ok && json.token) {
        setToken(json.token);
        setUserId(json.userId ?? null);
      }
      setResult({
        step: "POST /api/eval/token",
        status: res.status,
        ok: res.ok,
        latencyMs,
        body: json,
      });
    } catch (e) {
      setResult({
        step: "POST /api/eval/token",
        status: 0,
        ok: false,
        latencyMs: Math.round(performance.now() - t0),
        body: { error: e instanceof Error ? e.message : "Network error" },
      });
    } finally {
      setBusy(null);
    }
  }

  async function listTools() {
    if (!token) return;
    setBusy("list");
    const t0 = performance.now();
    try {
      const res = await fetch("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
      const json = await res.json();
      setResult({
        step: "POST /mcp · tools/list",
        status: res.status,
        ok: res.ok && !json.error,
        latencyMs: Math.round(performance.now() - t0),
        body: json,
      });
    } finally {
      setBusy(null);
    }
  }

  async function callTool(overrideName?: string, overrideArgs?: Record<string, unknown>) {
    if (!token) return;
    const name = overrideName ?? toolName;
    let parsedArgs: Record<string, unknown> = {};
    if (overrideArgs) {
      parsedArgs = overrideArgs;
      setToolName(name);
      setArgsText(JSON.stringify(overrideArgs, null, 2));
    } else {
      try {
        parsedArgs = JSON.parse(argsText || "{}");
      } catch {
        setResult({
          step: `POST /mcp · ${name}`,
          status: 400,
          ok: false,
          latencyMs: 0,
          body: { error: "Invalid JSON in tool arguments." },
        });
        return;
      }
    }

    setBusy("call");
    const t0 = performance.now();
    try {
      const res = await fetch("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name, arguments: parsedArgs },
        }),
      });
      const json = await res.json();
      // Unwrap MCP text payload for easier reading when JSON
      let displayBody: unknown = json;
      const maybeText = json?.result?.content?.[0]?.text;
      if (typeof maybeText === "string") {
        try {
          displayBody = {
            ...json,
            parsedToolOutput: JSON.parse(maybeText),
          };
        } catch {
          displayBody = json;
        }
      }
      setResult({
        step: `POST /mcp · tools/call (${name})`,
        status: res.status,
        ok: res.ok && !json.error && !json?.result?.isError,
        latencyMs: Math.round(performance.now() - t0),
        body: displayBody,
      });
    } finally {
      setBusy(null);
    }
  }

  function copyToken() {
    if (!token) return;
    navigator.clipboard.writeText(token).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="rounded-2xl border border-orange-200 bg-white p-6 shadow-sm space-y-5">
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-bold text-orange-800">
          LIVE PLAYGROUND
        </span>
        <h2 className="mt-2 text-xl font-bold text-slate-900">
          Interactive In-Browser MCP Playground
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Test the live <code className="rounded bg-slate-100 px-1">/api/eval/token</code> and{" "}
          <code className="rounded bg-slate-100 px-1">/mcp</code> Streamable HTTP server right here —
          no terminal required.
        </p>
      </div>

      {/* Step 1: Mint token */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
        <div className="text-xs font-bold uppercase tracking-wide text-slate-700">
          Step 1 · Mint Evaluation Bearer Token
        </div>
        <div className="grid gap-2.5 sm:grid-cols-4">
          <select
            value={diet}
            onChange={(e) => setDiet(e.target.value as typeof diet)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            aria-label="Evaluation diet"
          >
            <option value="veg">veg</option>
            <option value="jain">jain</option>
            <option value="eggetarian">eggetarian</option>
            <option value="nonveg">nonveg</option>
          </select>
          <input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="City"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            aria-label="Evaluation city"
          />
          <input
            value={allergens}
            onChange={(e) => setAllergens(e.target.value)}
            placeholder="Allergens (comma-sep)"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            aria-label="Evaluation allergens"
          />
          <input
            type="number"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            placeholder="Budget ₹"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            aria-label="Evaluation budget"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={mintToken}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50 cursor-pointer"
          >
            {busy === "mint" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
            Mint Eval Token
          </button>

          {token && (
            <button
              onClick={copyToken}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {token.slice(0, 14)}… {userId ? `(${userId.slice(0, 8)})` : ""}
            </button>
          )}
        </div>
      </div>

      {/* Step 2 & 3: List & Call MCP tools */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-700">
            Step 2 &amp; 3 · Discover &amp; Execute MCP Tools
          </div>
          <button
            onClick={listTools}
            disabled={!token || busy !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            {busy === "list" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ListChecks className="h-3.5 w-3.5 text-orange-600" />}
            List 8 Tools
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_CALLS.map((q) => (
            <button
              key={q.label}
              disabled={!token || busy !== null}
              onClick={() => callTool(q.name, q.args)}
              className="rounded-full border border-orange-200 bg-white px-3 py-1 font-mono text-[11px] font-medium text-orange-700 hover:bg-orange-50 disabled:opacity-40 cursor-pointer"
            >
              {q.label}
            </button>
          ))}
        </div>

        <div className="grid gap-2 sm:grid-cols-3">
          <select
            value={toolName}
            onChange={(e) => setToolName(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs"
            aria-label="MCP tool name"
          >
            {[
              "search_restaurants",
              "get_menu",
              "add_to_cart",
              "view_cart",
              "preview_order",
              "place_order",
              "track_order",
              "cancel_order",
            ].map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input
            value={argsText}
            onChange={(e) => setArgsText(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs sm:col-span-2"
            placeholder='{"restaurantId": "R001"}'
            aria-label="MCP tool JSON arguments"
          />
        </div>

        <button
          onClick={() => callTool()}
          disabled={!token || busy !== null}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
        >
          {busy === "call" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
          Run Tool on /mcp
        </button>
      </div>

      {/* Live Response Viewer */}
      {result && (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono font-semibold">
              {result.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <XCircle className="h-4 w-4 text-red-400" />
              )}
              {result.step}
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              HTTP {result.status} · {result.latencyMs} ms
            </span>
          </div>
          <pre className="max-h-[340px] overflow-auto p-4 text-[11px] leading-relaxed">
            {JSON.stringify(result.body, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
