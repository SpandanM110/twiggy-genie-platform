"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";

const DeliveryRouteMap = dynamic(() => import("@/components/DeliveryRouteMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[280px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
      <Loader2 className="h-6 w-6 animate-spin text-orange-600" />
    </div>
  ),
});

interface TrackedOrder {
  orderId: string;
  status: string;
  progress?: number;
  canCancel: boolean;
  restaurant: { id: string; name: string; city: string; lat?: number; lng?: number };
  deliveryLat?: number;
  deliveryLng?: number;
  items: Array<{ dishId: string; name: string; quantity: number; unitPriceRupees: number }>;
  subtotalRupees: number;
  deliveryFeeRupees: number;
  totalFormatted: string;
  etaMinutes: number;
  remainingMinutes: number;
  deliveryAddress: string;
  createdAt: string;
  timeline: Array<{ stage: string; label: string; active: boolean; completed: boolean }>;
}

export default function OrderTrackingPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [user, setUser] = useState<{ name: string; city: string; diet: string; allergens: string[] } | null>(null);
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadOrder() {
    const [pRes, oRes] = await Promise.all([
      fetch("/api/profile"),
      fetch(`/api/orders/${params.id}`),
    ]);
    if (pRes.status === 401) {
      router.push("/login");
      return;
    }
    if (pRes.ok) setUser((await pRes.json()).user);
    if (oRes.ok) {
      setOrder(await oRes.json());
    } else {
      const err = await oRes.json().catch(() => ({ error: "Order not found" }));
      setError(err.error);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadOrder();
    const timer = setInterval(loadOrder, 15000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  async function handleCancel() {
    if (!order) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${order.orderId}/cancel`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not cancel order");
      setOrder(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Cancel failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <Link
          href="/orders"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to orders
        </Link>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-orange-600" />
          </div>
        ) : !order ? (
          <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
            {error || "Order not found"}
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="font-mono text-xs text-slate-400">
                    Order {order.orderId.slice(0, 8)}…
                  </span>
                  <h1 className="text-2xl font-bold text-slate-900">{order.restaurant.name}</h1>
                  <p className="text-sm text-slate-500">{order.deliveryAddress}</p>
                </div>
                <span
                  className={`rounded-full px-3.5 py-1 text-xs font-bold ${
                    order.status === "CANCELLED"
                      ? "bg-red-100 text-red-700"
                      : order.status === "DELIVERED"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-orange-100 text-orange-700"
                  }`}
                >
                  {order.status.replace(/_/g, " ")}
                </span>
              </div>

              {order.status !== "CANCELLED" && order.status !== "DELIVERED" && (
                <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-orange-700">
                  <Clock className="h-4 w-4" />
                  Estimated arrival in ~{order.remainingMinutes} min
                </p>
              )}

              <div className="mt-6 space-y-3">
                {order.timeline.map((step) => (
                  <div key={step.stage} className="flex items-center gap-3 text-sm">
                    {order.status === "CANCELLED" ? (
                      <XCircle className="h-5 w-5 text-red-300" />
                    ) : step.completed ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <span className="h-5 w-5 rounded-full border-2 border-slate-300" />
                    )}
                    <span
                      className={
                        step.active
                          ? "font-bold text-orange-700"
                          : step.completed
                            ? "font-medium text-slate-900"
                            : "text-slate-400"
                      }
                    >
                      {step.label}
                    </span>
                  </div>
                ))}
              </div>

              {error && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}

              {order.canCancel && (
                <div className="mt-6 border-t border-slate-100 pt-4">
                  <button
                    onClick={handleCancel}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    Cancel Order
                  </button>
                </div>
              )}
            </div>

            {typeof order.restaurant.lat === "number" &&
              typeof order.restaurant.lng === "number" &&
              typeof order.deliveryLat === "number" &&
              typeof order.deliveryLng === "number" && (
                <DeliveryRouteMap
                  restaurantName={order.restaurant.name}
                  restaurantLat={order.restaurant.lat}
                  restaurantLng={order.restaurant.lng}
                  deliveryAddress={order.deliveryAddress}
                  deliveryLat={order.deliveryLat}
                  deliveryLng={order.deliveryLng}
                  status={order.status}
                  progress={order.progress ?? 0}
                />
              )}

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="font-bold text-slate-900">Order Summary</h2>
              <div className="mt-3 divide-y divide-slate-100 text-sm">
                {order.items.map((item) => (
                  <div key={item.dishId} className="flex justify-between py-2">
                    <span>
                      {item.quantity} × {item.name}
                    </span>
                    <span className="font-medium">₹{item.quantity * item.unitPriceRupees}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>₹{order.subtotalRupees}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Delivery Fee</span>
                  <span>₹{order.deliveryFeeRupees}</span>
                </div>
                <div className="flex justify-between pt-1 text-base font-bold text-slate-900">
                  <span>Total</span>
                  <span>{order.totalFormatted}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
