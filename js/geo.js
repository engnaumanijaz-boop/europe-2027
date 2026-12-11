// Distance, walking time and bearings. No network needed.
const R = 6371; // km
const rad = d => d * Math.PI / 180;

export function distanceKm(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Straight-line distance x 1.3 for street detours, at 4.8 km/h.
export const WALK_FACTOR = 1.3, WALK_KMH = 4.8;
export function walkMinutes(km) { return Math.round(km * WALK_FACTOR / WALK_KMH * 60); }
export function kmForWalkMinutes(min) { return min / 60 * WALK_KMH / WALK_FACTOR; }

export function fmtDistance(km) {
  const min = walkMinutes(km);
  const d = km < 1 ? `${Math.round(km * 1000 / 10) * 10} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`;
  if (km < 0.05) return 'Right here';
  return min <= 60 ? `${d} · ${Math.max(1, min)} min walk` : d;
}

export function bearing(from, to) {
  const φ1 = rad(from.lat), φ2 = rad(to.lat), Δλ = rad(to.lng - from.lng);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

export const KAABA = { lat: 21.422487, lng: 39.826206 };
export const qiblaBearing = pos => bearing(pos, KAABA);
