// Live OpenStreetMap lookups via Overpass. Lower confidence than the curated lists:
// OSM halal tagging is patchy, so results are labelled as such in the UI.
// Public servers are free but sometimes overloaded; try each in turn.
// mail.ru first: in testing (Dec 2026) it answered in ~7 s while the others returned 502s.
const ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const CACHE_HOURS = 24;

async function run(query) {
  let lastErr;
  for (const url of ENDPOINTS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 25000);
      const res = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(query), signal: ctrl.signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      const text = await res.text();
      clearTimeout(timer);
      if (!res.ok) throw new Error('Overpass ' + res.status);
      const json = JSON.parse(text); // busy servers answer 200 with an HTML error page -> throws -> next server
      if (!Array.isArray(json.elements)) throw new Error('Overpass: bad reply');
      return json.elements;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

function toPlace(el) {
  const t = el.tags || {};
  const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
  const addr = [t['addr:street'] && `${t['addr:street']} ${t['addr:housenumber'] || ''}`.trim(), t['addr:city']].filter(Boolean).join(', ');
  return {
    id: `osm-${el.type}-${el.id}`, name: t.name || t['name:en'] || '(unnamed)', lat, lng, address: addr,
    cuisine: t.cuisine?.replace(/;/g, ', '), halalTag: t['diet:halal'], website: t.website || t['contact:website'],
    hours: t.opening_hours, osm: `https://www.openstreetmap.org/${el.type}/${el.id}`, live: true,
  };
}

async function cached(key, query) {
  const hit = JSON.parse(localStorage.getItem(key) || 'null');
  const fresh = hit && (Date.now() - hit.t) < CACHE_HOURS * 3600e3;
  if (fresh) return { items: hit.items, cachedAt: hit.t };
  try {
    const items = (await run(query)).map(toPlace).filter(p => p.lat && p.lng);
    localStorage.setItem(key, JSON.stringify({ t: Date.now(), items }));
    return { items, cachedAt: null };
  } catch (e) {
    if (hit) return { items: hit.items, cachedAt: hit.t, stale: true };
    throw e;
  }
}

const k = (type, pos, r) => `ovp:${type}:${pos.lat.toFixed(3)},${pos.lng.toFixed(3)}:${r}`;

/** Halal-tagged food plus "probably halal, ask" cuisines (kebab, Turkish, Pakistani...). */
export function halalNear(pos, radius = 1500) {
  const a = `(around:${radius},${pos.lat},${pos.lng})`;
  const c = '"cuisine"~"halal|kebab|turkish|pakistani|afghan|lebanese|syrian|moroccan|tunisian|algerian|persian|arab|indian"';
  const q = `[out:json][timeout:30];(
    nwr["diet:halal"~"^(yes|only)$"]${a};
    nwr["amenity"="restaurant"][${c}]${a};
    nwr["amenity"="fast_food"][${c}]${a};
  );out center tags 80;`;
  return cached(k('halal', pos, radius), q).then(r => {
    for (const p of r.items) p.tier = (p.halalTag === 'yes' || p.halalTag === 'only') ? 'tagged' : 'ask';
    return r;
  });
}

export function mosquesNear(pos, radius = 5000) {
  const a = `(around:${radius},${pos.lat},${pos.lng})`;
  const q = `[out:json][timeout:30];nwr["amenity"="place_of_worship"]["religion"="muslim"]${a};out center tags 40;`;
  return cached(k('mosque', pos, radius), q);
}
