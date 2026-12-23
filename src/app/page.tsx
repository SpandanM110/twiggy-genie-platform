import Link from "next/link";
import {
  Sparkles,
  ShieldCheck,
  Plug,
  Database,
  ArrowRight,
  UtensilsCrossed,
  CheckCircle2,
} from "lucide-react";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-white">
              <UtensilsCrossed className="h-5 w-5" />
            </span>
            <span className="text-xl tracking-tight">
              Twiggy <span className="text-orange-600">+ Genie</span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/restaurants"
              className="hidden sm:inline text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Browse Restaurants
            </Link>
            <Link
              href="/mcp-guide"
              className="hidden sm:inline text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              MCP Docs
            </Link>
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Log in
            </Link>
            <Link
              href="/register"
              className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-6 py-16 lg:py-24">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
            <Sparkles className="h-3.5 w-3.5" />
            AI proposes · Backend validates · Database records · User authorizes
          </div>
          <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-6xl">
            Food ordering with an AI agent you can{" "}
            <span className="text-orange-600">actually trust.</span>
          </h1>
          <p className="mt-6 text-lg leading-relaxed text-slate-600">
            Twiggy + Genie pairs a complete food-ordering backend across 120 restaurants and
            3,000 dishes with a conversational AI assistant and an authenticated remote MCP
            server. Dietary safety, allergen protection, pricing, and order confirmations are
            enforced strictly on the server.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-orange-700"
            >
              Open Genie Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/restaurants"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Explore 120 Restaurants
            </Link>
            <Link
              href="/mcp-guide"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-5 py-3 text-sm font-medium text-slate-700 hover:bg-slate-200"
            >
              <Plug className="h-4 w-4" />
              MCP Endpoint
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <ShieldCheck className="h-8 w-8 text-emerald-600" />
            <h3 className="mt-4 text-lg font-bold text-slate-900">Backend-Enforced Safety</h3>
            <p className="mt-2 text-sm text-slate-600">
              Strict veg, Jain, eggetarian, and nonveg checks, normalized allergen rejection,
              prompt-injection filtering, and atomic single-use order confirmation IDs.
            </p>
            <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ₹2,000 high-value escalation gate
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Cart changes invalidate prior confirmations
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <Plug className="h-8 w-8 text-orange-600" />
            <h3 className="mt-4 text-lg font-bold text-slate-900">Remote MCP Server</h3>
            <p className="mt-2 text-sm text-slate-600">
              Stateless Streamable HTTP endpoint at <code className="rounded bg-slate-100 px-1">/mcp</code>{" "}
              powered by the official TypeScript MCP SDK with bearer-token user isolation.
            </p>
            <p className="mt-4 text-xs font-mono text-slate-500">
              search_restaurants · get_menu · add_to_cart · view_cart · preview_order · place_order · track_order · cancel_order
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <Database className="h-8 w-8 text-sky-600" />
            <h3 className="mt-4 text-lg font-bold text-slate-900">One Source of Truth</h3>
            <p className="mt-2 text-sm text-slate-600">
              Next.js + TypeScript + Drizzle ORM + PostgreSQL (Neon) power the web UI, REST APIs,
              Genie agent (Groq + FreeAI fallback), and external MCP clients uniformly.
            </p>
            <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-sky-600" />
                120 restaurants · 3,000 dishes · 6 cities
              </li>
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-sky-600" />
                Exact paise arithmetic &amp; deterministic ETA
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
