"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CartPanel, type CartData } from "@/components/CartPanel";

export default function CartPage() {
  const router = useRouter();
  const [user, setUser] = useState<{ name: string; city: string; diet: string; allergens: string[] } | null>(null);
  const [cart, setCart] = useState<CartData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [pRes, cRes] = await Promise.all([fetch("/api/profile"), fetch("/api/cart")]);
      if (pRes.status === 401) {
        router.push("/login");
        return;
      }
      if (pRes.ok) setUser((await pRes.json()).user);
      if (cRes.ok) setCart(await cRes.json());
      setLoading(false);
    }
    load();
  }, [router]);

  return (
    <AppShell user={user}>
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <h1 className="mb-4 text-2xl font-bold text-slate-900">Your Cart &amp; Checkout</h1>
        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-orange-600" />
          </div>
        ) : (
          <CartPanel cart={cart} onCartChange={setCart} />
        )}
      </div>
    </AppShell>
  );
}
