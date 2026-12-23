"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PackageCheck, Loader2, ArrowRight } from "lucide-react";
import { AppShell } from "@/components/AppShell";

interface OrderSummary {
  orderId: string;
  status: string;
  restaurant: { id: string; name: string; city: string };
  totalFormatted: string;
  etaMinutes: number;
  createdAt: string;
}

export default function OrdersPage() {
  const router = useRouter();
  const [user, setUser] = useState<{ name: string; city: string; diet: string; allergens: string[] } | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [pRes, oRes] = await Promise.all([fetch("/api/profile"), fetch("/api/orders")]);
      if (pRes.status === 401) {
        router.push("/login");
        return;
      }
      if (pRes.ok) setUser((await pRes.json()).user);
      if (oRes.ok) setOrders((await oRes.json()).orders ?? []);
      setLoading(false);
    }
    load();
  }, [router]);

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <h1 className="text-2xl font-bold text-slate-900">Your Orders</h1>
        <p className="mt-1 text-sm text-slate-500">
          Status updates are computed deterministically from persisted UTC timestamps.
        </p>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-orange-600" />
          </div>
        ) : orders.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <PackageCheck className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 font-semibold text-slate-700">No orders yet</p>
            <Link
              href="/restaurants"
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"
            >
              Browse restaurants
            </Link>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {orders.map((o) => (
              <Link
                key={o.orderId}
                href={`/orders/${o.orderId}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-orange-300"
              >
                <div>
                  <p className="font-bold text-slate-900">{o.restaurant.name}</p>
                  <p className="text-xs text-slate-500">
                    {o.restaurant.city} · {new Date(o.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      o.status === "CANCELLED"
                        ? "bg-red-100 text-red-700"
                        : o.status === "DELIVERED"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-orange-100 text-orange-700"
                    }`}
                  >
                    {o.status.replace(/_/g, " ")}
                  </span>
                  <span className="font-bold text-slate-900">{o.totalFormatted}</span>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
