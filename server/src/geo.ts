import type { LatLng } from './types.js';

const R = 6371e3;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversine(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Turn an exact distance into a coarse label, so a listener can't walk around
 * and triangulate where the broadcaster is sitting. The exact location never
 * leaves the server.
 */
export function distanceBucket(m: number): string {
  if (m <= 100) return 'within 100 m';
  if (m <= 250) return 'within 250 m';
  if (m <= 500) return 'within 500 m';
  if (m <= 1000) return 'within 1 km';
  return `within ${Math.ceil(m / 1000)} km`;
}
