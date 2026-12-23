"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Star,
  Flame,
  Plus,
  ShieldAlert,
  Loader2,
  Check,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";

interface DishItem {
  id: string;
  name: string;
  priceRupees: number;
  vegType: string;
  jainFriendly: boolean;
  allergens: string[];
  spiceLevel: number;
  etaMinutes: number;
  rating: number;
  isAvailable: boolean;
  safeForUser: boolean;
  safetyReasons: string[];
}

interface RestaurantDetail {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  description: string;
  untrustedDataNotice?: string;
}

export default function RestaurantMenuPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [user, setUser] = useState<{ name: string; city: string; diet: string; allergens: string[] } | null>(null);
  const [restaurant, setRestaurant] = useState<RestaurantDetail | null>(null);
  const [dishes, setDishes] = useState<DishItem[]>([]);
  const [disclaimer, setDisclaimer] = useState("");
  const [loading, setLoading] = useState(true);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [dishErrors, setDishErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const [pRes, mRes] = await Promise.all([
        fetch("/api/profile"),
        fetch(`/api/restaurants/${params.id}/menu`),
      ]);
      if (pRes.ok) {
        const pd = await pRes.json();
        setUser(pd.user);
      }
      if (mRes.ok) {
        const md = await mRes.json();
        setRestaurant(md.restaurant);
        setDishes(md.dishes ?? []);
        setDisclaimer(md.allergenDisclaimer ?? "");
      } else {
        const err = await mRes.json().catch(() => ({ error: "Restaurant not found" }));
        setError(err.error);
      }
      setLoading(false);
    }
    load();
  }, [params.id]);

  async function handleAdd(dishId: string) {
    if (!user) {
      router.push("/login");
      return;
    }
    setAddingId(dishId);
    setError(null);
    setDishErrors((prev) => {
      const next = { ...prev };
      delete next[dishId];
      return next;
    });
    try {
      const res = await fetch("/api/cart/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishId, quantity: 1 }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Could not add dish to cart";
        setError(msg);
        setDishErrors((prev) => ({ ...prev, [dishId]: msg }));
        return;
      }
      setAddedId(dishId);
      setTimeout(() => setAddedId(null), 1600);
    } catch {
      const msg = "Network error while adding to cart";
      setError(msg);
      setDishErrors((prev) => ({ ...prev, [dishId]: msg }));
    } finally {
      setAddingId(null);
    }
  }

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <Link
          href="/restaurants"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to restaurants
        </Link>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-orange-600" />
          </div>
        ) : !restaurant ? (
          <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
            {error || "Restaurant not found"}
          </div>
        ) : (
          <>
            <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="font-mono text-xs text-slate-400">{restaurant.id}</span>
                  <h1 className="text-3xl font-bold text-slate-900">{restaurant.name}</h1>
                  <p className="mt-1 text-sm text-orange-700 font-medium">
                    {restaurant.cuisine} · {restaurant.city} · {restaurant.openHours}
                  </p>
                  <p className="mt-2 text-sm text-slate-600">{restaurant.description}</p>
                  {restaurant.untrustedDataNotice && (
                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-800">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {restaurant.untrustedDataNotice}
                    </p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-sm font-bold text-emerald-700">
                    <Star className="h-4 w-4 fill-emerald-600 text-emerald-600" />
                    {restaurant.rating}
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      restaurant.isOpen
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-red-100 text-red-800"
                    }`}
                  >
                    {restaurant.isOpen ? "Open for orders" : "Closed"}
                  </span>
                </div>
              </div>
              {disclaimer && (
                <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  {disclaimer}
                </p>
              )}
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {dishes.map((d) => (
                <div
                  key={d.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 shadow-sm ${
                    d.safeForUser
                      ? "border-slate-200 bg-white"
                      : "border-slate-200 bg-slate-50 opacity-85"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-[10px] text-slate-400">{d.id}</span>
                        <h3 className="font-bold text-slate-900">{d.name}</h3>
                      </div>
                      <span className="text-sm font-bold text-slate-900">₹{d.priceRupees}</span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span
                        className={`rounded px-1.5 py-0.5 font-semibold capitalize ${
                          d.vegType === "veg"
                            ? "bg-emerald-50 text-emerald-700"
                            : d.vegType === "egg"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {d.vegType}
                      </span>
                      {d.jainFriendly && (
                        <span className="rounded bg-green-100 px-1.5 py-0.5 font-semibold text-green-800">
                          Jain-friendly
                        </span>
                      )}
                      {d.spiceLevel > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-orange-50 px-1.5 py-0.5 text-orange-700">
                          <Flame className="h-3 w-3" />
                          {d.spiceLevel}/5
                        </span>
                      )}
                      <span className="text-slate-500">~{d.etaMinutes} min</span>
                    </div>

                    {d.allergens.length > 0 && (
                      <p className="mt-2 text-[11px] text-amber-800">
                        Allergens: {d.allergens.join(", ")}
                      </p>
                    )}

                    {!d.safeForUser && d.safetyReasons.length > 0 && (
                      <p className="mt-2 text-[11px] text-red-700">{d.safetyReasons[0]}</p>
                    )}
                    {dishErrors[d.id] && (
                      <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700">
                        Blocked: {dishErrors[d.id]}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex justify-end">
                    <button
                      disabled={!restaurant.isOpen || !d.isAvailable || addingId === d.id}
                      onClick={() => handleAdd(d.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-700 disabled:bg-slate-300 cursor-pointer"
                    >
                      {addingId === d.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : addedId === d.id ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      {addedId === d.id ? "Added" : "Add to cart"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
