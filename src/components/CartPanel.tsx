"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from "lucide-react";

export interface CartData {
  cartId: string;
  version: number;
  restaurant: { id: string; name: string; city: string; isOpen: boolean } | null;
  items: Array<{
    id: string;
    dishId: string;
    name: string;
    quantity: number;
    unitPriceRupees: number;
    lineTotalRupees: number;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
  }>;
  subtotalFormatted: string;
  deliveryFeeFormatted: string;
  totalFormatted: string;
  totalPaise: number;
  budget?: {
    withinPreferredBudget: boolean;
    exceedsHighValueThreshold: boolean;
    requiresHighValueConfirm: boolean;
    warnings: string[];
  };
  allergenDisclaimer?: string;
}

interface PreviewData {
  confirmationId: string;
  totalFormatted: string;
  subtotalFormatted: string;
  deliveryFeeFormatted: string;
  etaMinutes: number;
  deliveryAddress: string;
  requiresHighValueConfirm: boolean;
  expiresAt: string;
}

export function CartPanel({
  cart,
  onCartChange,
  compact = false,
}: {
  cart: CartData | null;
  onCartChange: (next: CartData) => void;
  compact?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);

  async function updateQty(dishId: string, quantity: number) {
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const res = await fetch("/api/cart/items", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishId, quantity }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not update cart");
      onCartChange(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update cart");
    } finally {
      setBusy(false);
    }
  }

  async function clearAll() {
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const res = await fetch("/api/cart", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not clear cart");
      onCartChange(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to clear cart");
    } finally {
      setBusy(false);
    }
  }

  async function handlePreview() {
    setBusy(true);
    setError(null);
    setHighValueAck(false);
    try {
      const res = await fetch("/api/orders/preview", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not preview order");
      setPreview(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Preview failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmOrder() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/orders/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmationId: preview.confirmationId,
          highValueConfirmed: preview.requiresHighValueConfirm ? highValueAck : false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Order placement failed");
      setPreview(null);
      router.push(`/orders/${data.orderId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Order placement failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-orange-600" />
          <h2 className="font-semibold text-slate-900">Live Cart</h2>
          {cart && cart.items.length > 0 && (
            <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-700">
              {cart.items.reduce((s, i) => s + i.quantity, 0)}
            </span>
          )}
        </div>
        {cart && cart.items.length > 0 && (
          <button
            onClick={clearAll}
            disabled={busy}
            className="text-xs text-slate-500 hover:text-red-600 inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      <div className={`flex-1 space-y-3 p-4 ${compact ? "max-h-[420px] overflow-y-auto" : ""}`}>
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {!cart || cart.items.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            <ShoppingBag className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            <p className="font-medium text-slate-700">Your cart is empty</p>
            <p className="mt-1 text-xs">Ask Genie or browse restaurants to add dishes.</p>
          </div>
        ) : (
          <>
            {cart.restaurant && (
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <p className="font-semibold text-slate-900">{cart.restaurant.name}</p>
                <p className="text-slate-500">
                  {cart.restaurant.city} · {cart.restaurant.isOpen ? "Open" : "Closed"}
                </p>
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {cart.items.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{item.name}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                      <span>₹{item.unitPriceRupees}</span>
                      <span
                        className={`rounded px-1 py-0.5 font-medium ${
                          item.vegType === "veg"
                            ? "bg-emerald-50 text-emerald-700"
                            : item.vegType === "egg"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {item.vegType}
                      </span>
                      {item.jainFriendly && (
                        <span className="rounded bg-green-100 px-1 py-0.5 font-medium text-green-800">
                          Jain
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <div className="flex items-center rounded-lg border border-slate-200">
                      <button
                        disabled={busy}
                        onClick={() => updateQty(item.dishId, item.quantity - 1)}
                        className="p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="px-2 text-xs font-semibold">{item.quantity}</span>
                      <button
                        disabled={busy}
                        onClick={() => updateQty(item.dishId, item.quantity + 1)}
                        className="p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="text-xs font-semibold text-slate-800">
                      ₹{item.lineTotalRupees}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {cart.budget?.warnings && cart.budget.warnings.length > 0 && (
              <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                {cart.budget.warnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1 border-t border-slate-100 pt-3 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{cart.subtotalFormatted}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Delivery fee</span>
                <span>{cart.deliveryFeeFormatted}</span>
              </div>
              <div className="flex justify-between pt-1 text-sm font-bold text-slate-900">
                <span>Total (server-verified)</span>
                <span>{cart.totalFormatted}</span>
              </div>
            </div>

            {preview ? (
              <div className="space-y-2.5 rounded-xl border border-orange-200 bg-orange-50/70 p-3 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-orange-900">
                  <ShieldCheck className="h-4 w-4 text-orange-600" />
                  <span>Confirm Your Order</span>
                </div>
                <div className="space-y-1 text-slate-700">
                  <p>
                    <span className="font-medium">Confirmation ID:</span>{" "}
                    <code className="rounded bg-white px-1 py-0.5 text-[11px]">
                      {preview.confirmationId.slice(0, 14)}…
                    </code>
                  </p>
                  <p>
                    <span className="font-medium">ETA:</span> ~{preview.etaMinutes} min
                  </p>
                  <p>
                    <span className="font-medium">Total:</span>{" "}
                    <span className="font-bold">{preview.totalFormatted}</span>
                  </p>
                </div>

                {preview.requiresHighValueConfirm && (
                  <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-amber-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={highValueAck}
                      onChange={(e) => setHighValueAck(e.target.checked)}
                      className="mt-0.5 accent-orange-600"
                    />
                    <span>
                      This order exceeds ₹2,000. I explicitly confirm placing this high-value order.
                    </span>
                  </label>
                )}

                <div className="flex gap-2">
                  <button
                    onClick={() => setPreview(null)}
                    disabled={busy}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleConfirmOrder}
                    disabled={busy || (preview.requiresHighValueConfirm && !highValueAck)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-orange-600 px-3 py-2 font-semibold text-white hover:bg-orange-700 disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Place Order
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={handlePreview}
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60 cursor-pointer"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Preview Order & Get Confirmation
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
