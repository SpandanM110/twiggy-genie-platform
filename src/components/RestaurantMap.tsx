"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";

export interface MapRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  isOpen: boolean;
  lat: number;
  lng: number;
  etaMinutes: number;
  minPriceRupees: number;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createPinIcon(isOpen: boolean) {
  const color = isOpen ? "#ea580c" : "#64748b";
  const ring = isOpen ? "rgba(234,88,12,0.28)" : "rgba(100,116,139,0.22)";
  return L.divIcon({
    className: "",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
    html: `<div style="
      width:24px;height:24px;border-radius:9999px;
      background:${color};border:3px solid #ffffff;
      box-shadow:0 0 0 4px ${ring}, 0 4px 10px rgba(15,23,42,0.28);
      display:flex;align-items:center;justify-content:center;
      color:#fff;font-size:10px;font-weight:700;
    ">${isOpen ? "●" : "×"}</div>`,
  });
}

export default function RestaurantMap({ restaurants }: { restaurants: MapRestaurant[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [20.5937, 78.9629],
      zoom: 5,
      scrollWheelZoom: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 18,
    }).addTo(map);

    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const valid = restaurants.filter(
      (r) => typeof r.lat === "number" && typeof r.lng === "number" && !Number.isNaN(r.lat) && !Number.isNaN(r.lng),
    );

    if (valid.length === 0) return;

    const bounds: L.LatLngExpression[] = [];
    for (const r of valid) {
      bounds.push([r.lat, r.lng]);
      const marker = L.marker([r.lat, r.lng], { icon: createPinIcon(r.isOpen) });
      const statusBadge = r.isOpen
        ? `<span style="background:#dcfce7;color:#166534;padding:2px 7px;border-radius:9999px;font-size:10px;font-weight:700;">Open</span>`
        : `<span style="background:#f1f5f9;color:#475569;padding:2px 7px;border-radius:9999px;font-size:10px;font-weight:700;">Closed</span>`;

      marker.bindPopup(`
        <div style="min-width:190px;font-family:ui-sans-serif,system-ui,sans-serif;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span style="font-family:monospace;font-size:10px;color:#64748b;">${escapeHtml(r.id)}</span>
            ${statusBadge}
          </div>
          <div style="font-size:14px;font-weight:700;color:#0f172a;margin-top:3px;">${escapeHtml(r.name)}</div>
          <div style="font-size:11px;color:#c2410c;font-weight:600;margin-top:1px;">${escapeHtml(r.cuisine)} · ${escapeHtml(r.city)}</div>
          <div style="display:flex;gap:10px;font-size:11px;color:#475569;margin-top:6px;">
            <span>⭐ ${r.rating}</span>
            <span>~${r.etaMinutes} min</span>
            <span>From ₹${r.minPriceRupees}</span>
          </div>
          <a href="/restaurants/${encodeURIComponent(r.id)}" style="
            display:block;text-align:center;margin-top:9px;padding:6px 10px;
            background:#ea580c;color:#fff;border-radius:8px;font-size:12px;
            font-weight:600;text-decoration:none;
          ">View Menu →</a>
        </div>
      `);
      marker.addTo(layer);
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], 13, { animate: true });
    } else {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 13 });
    }
  }, [restaurants]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-xs text-slate-600">
        <span className="font-semibold text-slate-900">
          Interactive Restaurant Map (OpenStreetMap)
        </span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-600" />
            Open
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
            Closed
          </span>
        </div>
      </div>
      <div ref={containerRef} className="h-[520px] w-full" />
    </div>
  );
}
