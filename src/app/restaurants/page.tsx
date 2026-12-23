"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Search, Star, Clock, MapPin, Loader2, LayoutGrid, Map as MapIcon } from "lucide-react";
import { AppShell } from "@/components/AppShell";

const RestaurantMap = dynamic(() => import("@/components/RestaurantMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[520px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
      <Loader2 className="h-8 w-8 animate-spin text-orange-600" />
    </div>
  ),
});

interface RestaurantItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  lat: number;
  lng: number;
  priceBand: number;
  minPriceRupees: number;
  matchingDishCount: number;
  etaMinutes: number;
}

const CITIES = ["", "Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];
const CUISINES = [
  "",
  "South Indian",
  "North Indian",
  "Chinese",
  "Biryani",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
];

export default function RestaurantsPage() {
  const [user, setUser] = useState<{ name: string; city: string; diet: string; allergens: string[] } | null>(null);
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [diet, setDiet] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [openOnly, setOpenOnly] = useState(true);
  const [viewMode, setViewMode] = useState<"list" | "map">("list");

  useEffect(() => {
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) setUser(d.user);
      })
      .catch(() => null);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      const sp = new URLSearchParams();
      if (query) sp.set("q", query);
      if (city) sp.set("city", city);
      if (cuisine) sp.set("cuisine", cuisine);
      if (diet) sp.set("diet", diet);
      if (maxPrice) sp.set("maxPrice", maxPrice);
      sp.set("openOnly", String(openOnly));
      sp.set("limit", "40");

      const res = await fetch(`/api/restaurants?${sp.toString()}`, {
        signal: controller.signal,
      });
      if (res.ok) {
        const data = await res.json();
        setRestaurants(data.restaurants ?? []);
      }
      setLoading(false);
    }
    load().catch(() => null);
    return () => controller.abort();
  }, [query, city, cuisine, diet, maxPrice, openOnly]);

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Discover Restaurants</h1>
            <p className="mt-1 text-sm text-slate-500">
              Live data from 120 restaurants across 6 cities with ETA &amp; dietary filtering.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-slate-600">
              {restaurants.length} matching
            </span>
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewMode === "list"
                    ? "bg-orange-600 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode("map")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  viewMode === "map"
                    ? "bg-orange-600 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                Map
              </button>
            </div>
          </div>
        </div>

        <div className="mt-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or cuisine..."
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-orange-500"
            />
          </div>

          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-orange-500"
          >
            <option value="">All cities</option>
            {CITIES.filter(Boolean).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-orange-500"
          >
            <option value="">All cuisines</option>
            {CUISINES.filter(Boolean).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={diet}
            onChange={(e) => setDiet(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-orange-500"
          >
            <option value="">Profile diet</option>
            <option value="veg">Veg</option>
            <option value="jain">Jain</option>
            <option value="eggetarian">Eggetarian</option>
            <option value="nonveg">Non-veg</option>
          </select>

          <input
            type="number"
            min={50}
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Max ₹ / dish"
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-orange-500"
          />

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 lg:col-span-6 cursor-pointer">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="accent-orange-600"
            />
            Show open restaurants only
          </label>
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-orange-600" />
          </div>
        ) : restaurants.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
            No restaurants matched your filters. Try clearing a filter.
          </div>
        ) : viewMode === "map" ? (
          <div className="mt-6">
            <RestaurantMap restaurants={restaurants} />
          </div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {restaurants.map((r) => (
              <Link
                key={r.id}
                href={`/restaurants/${r.id}`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-orange-300 hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[11px] text-slate-400">{r.id}</span>
                      <h2 className="text-lg font-bold text-slate-900 group-hover:text-orange-600">
                        {r.name}
                      </h2>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700">
                      <Star className="h-3.5 w-3.5 fill-emerald-600 text-emerald-600" />
                      {r.rating}
                    </span>
                  </div>

                  <p className="mt-1 text-xs font-medium text-orange-700">{r.cuisine}</p>
                  <p className="mt-2 line-clamp-2 text-xs text-slate-500">{r.description}</p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {r.city}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    ~{r.etaMinutes} min
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold ${
                      r.isOpen
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {r.isOpen ? `From ₹${r.minPriceRupees}` : "Closed"}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
