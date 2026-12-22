// Is a phone inside a site's clock-in area (its geofence)?

// Straight-line distance in metres between two { latitude, longitude } points (haversine formula)
export function distanceM(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return Math.round(6_371_000 * 2 * Math.asin(Math.min(1, Math.sqrt(h))));
}

// A phone says how exact its position is ("within 30 metres"). A rougher one than this proves nothing.
export const MAX_ACCURACY_M = 200;
// GPS is never exact, so a worker at the edge gets the benefit of the doubt, up to this much
const EDGE_M = 50;

export const isInside = (distance, geofence, accuracy) => distance <= geofence + Math.min(accuracy, EDGE_M);
