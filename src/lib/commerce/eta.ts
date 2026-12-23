import { CITY_CENTROIDS } from "@/lib/contracts";

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Haversine distance in kilometers between two lat/lng coordinates.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export interface EtaBreakdown {
  prepMinutes: number;
  travelMinutes: number;
  distanceKm: number;
  etaMinutes: number;
}

/**
 * Documented delivery ETA model:
 *   ETA = prep_minutes + travel_time
 * where travel_time = max(5, ceil((distanceKm / 20 km/h) * 60)) minutes,
 * clamped to a realistic local delivery cap of 60 min travel when user coordinates
 * fall back to city centroid.
 */
export function calculateEta(options: {
  prepMinutes: number;
  restaurantLat: number;
  restaurantLng: number;
  restaurantCity: string;
  userLat?: number | null;
  userLng?: number | null;
}): EtaBreakdown {
  const centroid = CITY_CENTROIDS[options.restaurantCity] ?? {
    lat: options.restaurantLat,
    lng: options.restaurantLng,
  };
  const targetLat = typeof options.userLat === "number" ? options.userLat : centroid.lat;
  const targetLng = typeof options.userLng === "number" ? options.userLng : centroid.lng;

  const rawKm = haversineKm(options.restaurantLat, options.restaurantLng, targetLat, targetLng);
  const distanceKm = Math.round(rawKm * 10) / 10;
  // Assume average urban delivery speed of 20 km/h (~3 min/km) with a 5 min pickup/dropoff buffer
  const travelMinutes = Math.min(60, Math.max(5, Math.ceil((rawKm / 20) * 60) + 3));
  const prepMinutes = Math.max(5, Math.round(options.prepMinutes));

  return {
    prepMinutes,
    travelMinutes,
    distanceKm,
    etaMinutes: prepMinutes + travelMinutes,
  };
}
