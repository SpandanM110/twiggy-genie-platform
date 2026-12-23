"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Star,
  Clock,
  Plus,
  Check,
  Loader2,
  Flame,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import type { CartData } from "./CartPanel";

export interface GenieToolCardData {
  tool: string;
  status: "running" | "ok" | "error";
  args?: Record<string, unknown>;
  data?: unknown;
}

interface SearchRestaurantCard {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  isOpen: boolean;
  etaMinutes: number;
  minPriceRupees: number;
  untrustedDataNotice?: string;
}

interface MenuDishCard {
  id: string;
  name: string;
  priceRupees: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  isAvailable: boolean;
  safeForUser: boolean;
  safetyReasons?: string[];
}

interface PreviewOrderCard {
  confirmationId: string;
  subtotalFormatted: string;
  deliveryFeeFormatted: string;
  totalFormatted: string;
  etaMinutes: number;
  requiresHighValueConfirm: boolean;
  restaurant?: { id: string; name: string; city: string };
}

export function GenieToolCards({
  tools,
  onExploreMenu,
  onCartUpdate,
}: {
  tools: GenieToolCardData[];
  onExploreMenu: (restaurantId: string, name: string) => void;
  onCartUpdate: (cart: CartData) => void;
}) {
  const router = useRouter();
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [dishError, setDishError] = useState<Record<string, string>>({});
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [highValueAck, setHighValueAck] = useState<Record<string, boolean>>({});

  async function quickAddToCart(dishId: string) {
    setAddingId(dishId);
    setDishError((prev) => {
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
      const json = await res.json();
      if (!res.ok) {
        setDishError((prev) => ({
          ...prev,
          [dishId]: json.error || "Could not add dish to cart.",
        }));
        return;
      }
      onCartUpdate(json);
      setAddedId(dishId);
      setTimeout(() => setAddedId(null), 1600);
    } catch {
      setDishError((prev) => ({ ...prev, [dishId]: "Network error adding dish." }));
    } finally {
      setAddingId(null);
    }
  }

  async function quickConfirmOrder(confirmationId: string, requiresHighValue: boolean) {
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      const res = await fetch("/api/orders/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmationId,
          highValueConfirmed: requiresHighValue ? Boolean(highValueAck[confirmationId]) : false,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setConfirmError(json.error || "Order placement failed.");
        return;
      }
      router.push(`/orders/${json.orderId}`);
    } catch {
      setConfirmError("Network error placing order.");
    } finally {
      setConfirmBusy(false);
    }
  }

  const completed = tools.filter((t) => t.status === "ok" && t.data && typeof t.data === "object");
  if (completed.length === 0) return null;

  return (
    <div className="mt-3 space-y-2.5">
      {completed.map((t, idx) => {
        const obj = t.data as Record<string, unknown>;

        // 1. search_restaurants inline clickable cards
        if (t.tool === "search_restaurants" && Array.isArray(obj.restaurants)) {
          const list = (obj.restaurants as SearchRestaurantCard[]).slice(0, 4);
          if (list.length === 0) return null;
          return (
            <div key={`${t.tool}-card-${idx}`} className="grid gap-2 sm:grid-cols-2">
              {list.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-sm"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] text-slate-400">{r.id}</span>
                      <p className="truncate font-bold text-slate-900">{r.name}</p>
                      <p className="text-[11px] text-orange-700">{r.cuisine}</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                      <Star className="h-3 w-3 fill-emerald-600 text-emerald-600" />
                      {r.rating}
                    </span>
                  </div>
                  {r.untrustedDataNotice && (
                    <p className="mt-1 inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800">
                      <ShieldAlert className="h-3 w-3" />
                      Untrusted text stripped
                    </p>
                  )}
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />~{r.etaMinutes}m
                    </span>
                    <span className="font-semibold text-slate-800">From ₹{r.minPriceRupees}</span>
                  </div>
                  <div className="mt-2 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => onExploreMenu(r.id, r.name)}
                      className="flex-1 rounded-lg bg-orange-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-orange-700 cursor-pointer"
                    >
                      Explore Menu
                    </button>
                    <Link
                      href={`/restaurants/${r.id}`}
                      className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50"
                      title="Open full restaurant page"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          );
        }

        // 2. get_menu inline dish rows with direct + Add to Cart
        if (t.tool === "get_menu" && Array.isArray(obj.dishes)) {
          const allDishes = obj.dishes as MenuDishCard[];
          const safeFirst = [
            ...allDishes.filter((d) => d.safeForUser && d.isAvailable),
            ...allDishes.filter((d) => !d.safeForUser || !d.isAvailable),
          ].slice(0, 6);
          const restaurant = obj.restaurant as { id?: string; name?: string; isOpen?: boolean } | undefined;

          return (
            <div
              key={`${t.tool}-card-${idx}`}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
            >
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2 text-[11px]">
                <span className="font-bold text-slate-900">
                  Quick Menu · {restaurant?.name ?? restaurant?.id}
                </span>
                {restaurant?.id && (
                  <Link
                    href={`/restaurants/${restaurant.id}`}
                    className="font-semibold text-orange-600 hover:text-orange-700"
                  >
                    View all {allDishes.length} →
                  </Link>
                )}
              </div>
              <div className="divide-y divide-slate-100">
                {safeFirst.map((d) => (
                  <div key={d.id} className="px-3 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-semibold text-slate-900">{d.name}</span>
                          <span className="font-mono text-[10px] text-slate-400">{d.id}</span>
                          {d.jainFriendly && (
                            <span className="rounded bg-green-100 px-1 py-0.5 text-[9px] font-bold text-green-800">
                              Jain
                            </span>
                          )}
                          {d.spiceLevel >= 2 && (
                            <span className="inline-flex items-center text-[10px] text-orange-600">
                              <Flame className="h-3 w-3" />
                              {d.spiceLevel}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          ₹{d.priceRupees} · {d.vegType}
                          {d.allergens.length > 0 ? ` · allergens: ${d.allergens.join(", ")}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={addingId === d.id || restaurant?.isOpen === false}
                        onClick={() => quickAddToCart(d.id)}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                          d.safeForUser
                            ? "bg-orange-600 text-white hover:bg-orange-700"
                            : "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                        } disabled:opacity-50`}
                      >
                        {addingId === d.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : addedId === d.id ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Plus className="h-3 w-3" />
                        )}
                        {addedId === d.id ? "Added" : "Add"}
                      </button>
                    </div>
                    {dishError[d.id] && (
                      <p className="mt-1 rounded bg-red-50 px-2 py-1 text-[10px] font-medium text-red-700">
                        Blocked: {dishError[d.id]}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        }

        // 3. preview_order inline confirmation card
        if (t.tool === "preview_order" && typeof obj.confirmationId === "string") {
          const prev = obj as unknown as PreviewOrderCard;
          const hvChecked = Boolean(highValueAck[prev.confirmationId]);
          return (
            <div
              key={`${t.tool}-card-${idx}`}
              className="space-y-2 rounded-xl border border-orange-200 bg-orange-50/80 p-3 text-xs"
            >
              <div className="flex items-center gap-1.5 font-bold text-orange-900">
                <ShieldCheck className="h-4 w-4 text-orange-600" />
                Authorize Order Placement
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-700">
                <div>
                  <span className="text-slate-500">Subtotal</span>
                  <p className="font-semibold">{prev.subtotalFormatted}</p>
                </div>
                <div>
                  <span className="text-slate-500">Delivery</span>
                  <p className="font-semibold">{prev.deliveryFeeFormatted}</p>
                </div>
                <div>
                  <span className="text-slate-500">Total</span>
                  <p className="font-bold text-slate-900">{prev.totalFormatted}</p>
                </div>
              </div>
              <p className="text-[11px] text-slate-600">
                ETA ~{prev.etaMinutes} min · ID{" "}
                <code className="rounded bg-white px-1 py-0.5 text-[10px]">
                  {prev.confirmationId.slice(0, 14)}…
                </code>
              </p>

              {prev.requiresHighValueConfirm && (
                <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hvChecked}
                    onChange={(e) =>
                      setHighValueAck((p) => ({ ...p, [prev.confirmationId]: e.target.checked }))
                    }
                    className="mt-0.5 accent-orange-600"
                  />
                  <span>
                    Order exceeds ₹2,000. I explicitly confirm placing this high-value order.
                  </span>
                </label>
              )}

              {confirmError && (
                <p className="rounded bg-red-50 px-2 py-1 text-[11px] text-red-700">{confirmError}</p>
              )}

              <button
                type="button"
                disabled={confirmBusy || (prev.requiresHighValueConfirm && !hvChecked)}
                onClick={() => quickConfirmOrder(prev.confirmationId, prev.requiresHighValueConfirm)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50 cursor-pointer"
              >
                {confirmBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                Confirm &amp; Place Order
              </button>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
