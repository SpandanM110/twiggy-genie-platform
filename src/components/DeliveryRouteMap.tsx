"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";

interface DeliveryRouteMapProps {
  restaurantName: string;
  restaurantLat: number;
  restaurantLng: number;
  deliveryAddress: string;
  deliveryLat: number;
  deliveryLng: number;
  status: string;
  progress: number;
}

function makeBadgeIcon(emoji: string, bg: string, border = "#fff") {
  return L.divIcon({
    className: "",
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -17],
    html: `<div style="
      width:34px;height:34px;border-radius:9999px;
      background:${bg};border:3px solid ${border};
      box-shadow:0 4px 12px rgba(15,23,42,0.3);
      display:flex;align-items:center;justify-content:center;
      font-size:15px;
    ">${emoji}</div>`,
  });
}

/**
 * Deterministic simulated delivery progress along the straight/curved route
 * driven by the exact same timestamp-based order status model.
 */
export default function DeliveryRouteMap({
  restaurantName,
  restaurantLat,
  restaurantLng,
  deliveryAddress,
  deliveryLat,
  deliveryLng,
  status,
  progress,
}: DeliveryRouteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [(restaurantLat + deliveryLat) / 2, (restaurantLng + deliveryLng) / 2],
      zoom: 12,
      scrollWheelZoom: false,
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
  }, [restaurantLat, restaurantLng, deliveryLat, deliveryLng]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    // Gentle arc midpoint for visually clear delivery route polyline
    const midLat = (restaurantLat + deliveryLat) / 2 + (deliveryLng - restaurantLng) * 0.08;
    const midLng = (restaurantLng + deliveryLng) / 2 - (deliveryLat - restaurantLat) * 0.08;
    const curvePoints: [number, number][] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const lat =
        (1 - t) * (1 - t) * restaurantLat +
        2 * (1 - t) * t * midLat +
        t * t * deliveryLat;
      const lng =
        (1 - t) * (1 - t) * restaurantLng +
        2 * (1 - t) * t * midLng +
        t * t * deliveryLng;
      curvePoints.push([lat, lng]);
    }

    // Full route dashed polyline
    L.polyline(curvePoints, {
      color: status === "CANCELLED" ? "#94a3b8" : "#cbd5e1",
      weight: 4,
      dashArray: "7 7",
    }).addTo(layer);

    // Traveled route solid orange polyline
    const riderFraction =
      status === "DELIVERED"
        ? 1
        : status === "CANCELLED"
          ? 0
          : status === "PLACED"
            ? 0.05
            : status === "ACCEPTED"
              ? 0.12
              : status === "PREPARING"
                ? 0.25
                : Math.min(0.95, Math.max(0.35, progress));

    const splitIdx = Math.max(1, Math.round(riderFraction * (curvePoints.length - 1)));
    const traveledPoints = curvePoints.slice(0, splitIdx + 1);
    if (status !== "CANCELLED") {
      L.polyline(traveledPoints, {
        color: "#ea580c",
        weight: 5,
      }).addTo(layer);
    }

    // Restaurant marker
    L.marker([restaurantLat, restaurantLng], {
      icon: makeBadgeIcon("🍳", "#0f172a"),
    })
      .bindPopup(`<strong>${restaurantName}</strong><br/><span style="font-size:11px;color:#475569;">Pickup Location</span>`)
      .addTo(layer);

    // Delivery address marker
    L.marker([deliveryLat, deliveryLng], {
      icon: makeBadgeIcon("🏠", "#16a34a"),
    })
      .bindPopup(`<strong>Delivery Address</strong><br/><span style="font-size:11px;color:#475569;">${deliveryAddress}</span>`)
      .addTo(layer);

    // Live simulated rider marker
    if (status !== "CANCELLED") {
      const riderPos = curvePoints[splitIdx];
      L.marker(riderPos, {
        icon: makeBadgeIcon("🛵", "#ea580c"),
        zIndexOffset: 500,
      })
        .bindPopup(
          `<strong>${status === "DELIVERED" ? "Delivered!" : "Delivery Partner"}</strong><br/><span style="font-size:11px;color:#475569;">Stage: ${status.replace(/_/g, " ")} (${Math.round(riderFraction * 100)}%)</span>`,
        )
        .addTo(layer);
    }

    map.fitBounds(L.latLngBounds(curvePoints), { padding: [44, 44], maxZoom: 14 });
  }, [restaurantName, restaurantLat, restaurantLng, deliveryAddress, deliveryLat, deliveryLng, status, progress]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-slate-900">
            Live Delivery Route Map (Timestamp-Simulated)
          </span>
          {status !== "CANCELLED" && (
            <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-700">
              {status === "DELIVERED" ? "100%" : `${Math.round(Math.max(0.05, progress) * 100)}%`}
            </span>
          )}
        </div>
        <span className="text-slate-500">
          🍳 Pickup · 🛵 Rider · 🏠 Drop-off
        </span>
      </div>
      <div ref={containerRef} className="h-[280px] w-full" />
    </div>
  );
}
