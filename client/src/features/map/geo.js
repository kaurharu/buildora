// Small location helpers for the project map

// Straight-line distance in km between two { lat, lng } points (haversine formula)
export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

export const formatKm = (km) => (km < 1 ? `${Math.round(km * 1000)} m away` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km away`);

export const hasLocation = (p) => p.latitude != null && p.longitude != null;

// Asks the browser for the user's position. The browser shows its own permission prompt.
// exact: use the phone's GPS and a fresh position, which is slower. accuracy is in metres.
export function getMyLocation({ exact = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('This browser cannot share your location.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => reject(new Error(err.code === 1 ? 'Location is turned off for Buildora. You can allow it in your browser settings.' : 'Could not find your location.')),
      exact ? { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 } : { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  });
}

// Finds an Australian address on the map with OpenStreetMap's free search (Nominatim).
// Called only when the user presses "Find address": its usage policy allows about one search per second.
export async function findAddress(text) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=au&q=${encodeURIComponent(text)}`;
  let res;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch {
    throw new Error('Could not reach the map search. Tap the map to place the pin instead.');
  }
  const list = res.ok ? await res.json() : [];
  if (!list.length) throw new Error('Address not found. Tap the map to place the pin instead.');
  return { lat: Number(list[0].lat), lng: Number(list[0].lon) };
}

// Where the map starts when there is nothing to show yet: the middle of Australia
export const AUSTRALIA = { center: [-25.6, 134.4], zoom: 4 };
