/**
 * City centroids for the cities Havyn operates in, mirroring
 * client/src/lib/constants.ts NIGERIAN_CITIES.
 *
 * These exist as a geocoding safety net. A listing whose coordinates fall back
 * to (0, 0) sits in the Gulf of Guinea and is invisible to every proximity
 * search — the listing is live, paid for, and unfindable. Landing on the city
 * centroid is wrong by a few kilometres; landing on the null island is wrong
 * by six hundred.
 */
export const CITY_CENTROIDS: Record<string, { longitude: number; latitude: number }> = {
  lagos: { longitude: 3.3792, latitude: 6.5244 },
  abuja: { longitude: 7.4951, latitude: 9.0579 },
  ibadan: { longitude: 3.947, latitude: 7.3776 },
  abeokuta: { longitude: 3.3515, latitude: 7.1475 },
};

/** Nigeria's bounding box — anything outside it is a geocoding failure. */
const NIGERIA_BOUNDS = { minLng: 2.6, maxLng: 14.7, minLat: 4.2, maxLat: 13.9 };

export function isPlausibleNigerianCoordinate(longitude: number, latitude: number): boolean {
  return (
    Number.isFinite(longitude) &&
    Number.isFinite(latitude) &&
    longitude >= NIGERIA_BOUNDS.minLng &&
    longitude <= NIGERIA_BOUNDS.maxLng &&
    latitude >= NIGERIA_BOUNDS.minLat &&
    latitude <= NIGERIA_BOUNDS.maxLat
  );
}

export function getCityCentroid(city?: string | null) {
  if (!city) return null;
  return CITY_CENTROIDS[city.trim().toLowerCase()] ?? null;
}
