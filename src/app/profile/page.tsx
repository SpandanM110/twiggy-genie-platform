"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai", "Bhopal"];
const ALLERGENS = ["gluten", "dairy", "peanut", "tree_nut", "soy", "egg", "shellfish"];

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<{
    name: string;
    email: string;
    city: string;
    diet: "veg" | "jain" | "eggetarian" | "nonveg";
    allergens: string[];
    defaultBudgetPaise: number | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<"veg" | "jain" | "eggetarian" | "nonveg">("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState("");

  useEffect(() => {
    async function load() {
      const res = await fetch("/api/profile");
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      setUser(data.user);
      setName(data.user.name);
      setCity(data.user.city);
      setDiet(data.user.diet);
      setAllergens(data.user.allergens ?? []);
      setBudget(
        data.user.defaultBudgetPaise ? String(data.user.defaultBudgetPaise / 100) : "",
      );
      setLoading(false);
    }
    load();
  }, [router]);

  function toggleAllergen(a: string) {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  }

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        city,
        diet,
        allergens,
        defaultBudgetRupees: budget ? Number(budget) : null,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setUser(data.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
    setSaving(false);
  }

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-bold text-slate-900">Profile &amp; Safety Preferences</h1>
        <p className="mt-1 text-sm text-slate-500">
          These preferences are enforced strictly by the backend across REST, Genie, and MCP.
        </p>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-orange-600" />
          </div>
        ) : (
          <form
            onSubmit={onSave}
            className="mt-6 space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-name" className="block text-sm font-medium text-slate-700">Name</label>
                <input
                  id="profile-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="profile-city" className="block text-sm font-medium text-slate-700">City</label>
                <select
                  id="profile-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Diet</label>
              <div className="grid grid-cols-4 gap-2">
                {(["veg", "jain", "eggetarian", "nonveg"] as const).map((d) => (
                  <button
                    type="button"
                    key={d}
                    onClick={() => setDiet(d)}
                    className={`rounded-lg border px-2 py-2 text-xs font-semibold capitalize cursor-pointer ${
                      diet === d
                        ? "border-orange-600 bg-orange-50 text-orange-700"
                        : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Allergens to Exclude
              </label>
              <div className="flex flex-wrap gap-2">
                {ALLERGENS.map((a) => {
                  const active = allergens.includes(a);
                  return (
                    <button
                      type="button"
                      key={a}
                      onClick={() => toggleAllergen(a)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer ${
                        active
                          ? "border-red-500 bg-red-50 text-red-700"
                          : "border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      {a.replace("_", " ")}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="profile-budget" className="block text-sm font-medium text-slate-700">
                Preferred Budget (₹)
              </label>
              <input
                id="profile-budget"
                type="number"
                min={50}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="500"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-xs text-slate-500">
                Orders above ₹2,000 always require a separate explicit high-value confirmation.
              </p>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : saved ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {saved ? "Saved!" : "Save preferences"}
            </button>
          </form>
        )}
      </div>
    </AppShell>
  );
}
