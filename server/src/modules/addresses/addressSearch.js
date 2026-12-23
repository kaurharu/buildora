// Address suggestions from Photon, a free search over OpenStreetMap that needs no key.
// The browser never talks to it: only the typed text leaves our server, never who typed it or for which business.
import { env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';

const AUSTRALIA = '112.9,-43.8,153.7,-9.9'; // west, south, east, north
const TIMEOUT_MS = 5000;
const STATES = {
  'new south wales': 'NSW', victoria: 'VIC', queensland: 'QLD', 'western australia': 'WA', 'south australia': 'SA',
  tasmania: 'TAS', 'australian capital territory': 'ACT', 'northern territory': 'NT',
};

// "12 Wattle St", "3/12 Wattle St", "Unit 3, 12a Wattle St" or "Lot 9 Ridge Rd": the part before the street name
const typedNumber = (q) => q.match(/^\s*((?:(?:unit|lot|shop|apartment|apt|flat|level|suite)\s*)?\d+[a-z]?(?:\s*[-/,]\s*\d+[a-z]?)*)[\s,]+(?=[a-z])/i)?.[1].trim() ?? null;

export function toAddress(feature, q) {
  const p = feature?.properties ?? {};
  if (p.countrycode !== 'AU') return null;
  const road = p.street ?? (p.type === 'street' ? p.name : null);
  if (!road) return null;
  // New houses are often missing on the map. Then the street is right, and the number is the one the person typed.
  const typed = typedNumber(q);
  const house = typed && (!p.housenumber || typed.toLowerCase().endsWith(p.housenumber.toLowerCase())) ? typed : p.housenumber ?? null;
  const [longitude, latitude] = feature.geometry?.coordinates ?? [];
  const address = {
    street: [house, road].filter(Boolean).join(' ').slice(0, 200),
    suburb: (p.district ?? p.locality ?? p.city ?? p.county ?? '').slice(0, 80),
    state: STATES[String(p.state ?? '').toLowerCase()] ?? null,
    postcode: /^\d{4}$/.test(p.postcode ?? '') ? p.postcode : null,
    latitude: Number.isFinite(latitude) ? latitude : null,
    longitude: Number.isFinite(longitude) ? longitude : null,
    exact: Boolean(p.housenumber), // the point is the house itself, not somewhere on the street
  };
  return { ...address, label: [address.street, [address.suburb, address.state, address.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ') };
}

// People type the same start again and again, so the last answers are kept for a while
const cache = new Map();
const KEEP = 500;

export async function searchAddresses(typed) {
  const q = typed.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (q.length < 4) return [];
  const key = q.toLowerCase();
  if (cache.has(key)) return cache.get(key);

  const url = new URL(env.addressSearchUrl);
  url.search = new URLSearchParams([['q', q], ['limit', '10'], ['lang', 'en'], ['bbox', AUSTRALIA], ['layer', 'house'], ['layer', 'street']]);
  let body;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json', 'User-Agent': 'address-form/1.0' } });
    if (!res.ok) throw new Error(`status ${res.status}`);
    body = await res.json();
  } catch (err) {
    console.error(`Address search: ${err.message}`);
    throw new AppError(503, 'ADDRESS_SEARCH_DOWN', 'Address suggestions are not available right now. Please type the address.');
  }
  const items = [];
  for (const f of Array.isArray(body?.features) ? body.features : []) {
    const a = toAddress(f, q);
    if (a && !items.some((i) => i.label === a.label)) items.push(a);
  }
  const found = items.slice(0, 6);
  cache.set(key, found);
  if (cache.size > KEEP) cache.delete(cache.keys().next().value);
  return found;
}
