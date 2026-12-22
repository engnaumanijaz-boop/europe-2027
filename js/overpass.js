// Live OpenStreetMap lookups via Overpass. Lower confidence than the curated lists:
// OSM halal tagging is patchy, so results are labelled as such in the UI.
// The public servers are free but often overloaded, so the next one joins in when one fails or is slow,
// and they all get a second try: a busy one often answers a few seconds later.
const ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const NEXT_AFTER = 6000, PAUSE = 3000, GIVE_UP = 30000; // ms
const TRIES = ENDPOINTS.length * 2;
const FRESH_HOURS = 24, KEEP = 12;        // saved searches: reuse for a day, keep the newest dozen for offline use

async function ask(url, query, signal) {
  const res = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(query), signal,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  if (!res.ok) throw new Error('Overpass ' + res.status);
  const json = await res.json(); // busy servers answer 200 with an HTML error page -> throws -> next server
  if (!Array.isArray(json.elements)) throw new Error('Overpass: bad reply');
  // A server that ran out of time also answers 200, with an empty list and a remark.
  if (!json.elements.length && /error/i.test(json.remark || '')) throw new Error('Overpass: ' + json.remark);
  return json.elements;
}

/** Asks the servers in turn. The first good answer wins and the others are cancelled. */
function run(query) {
  return new Promise((resolve, reject) => {
    const all = new AbortController();
    let next = 0, failed = 0, timer, settled = false;
    const finish = (how, value) => {
      if (settled) return;
      settled = true; clearTimeout(timer); clearTimeout(limit); all.abort(); how(value);
    };
    const askNext = () => {
      clearTimeout(timer);
      if (settled || next === TRIES) return;
      ask(ENDPOINTS[next++ % ENDPOINTS.length], query, all.signal).then(items => finish(resolve, items), e => {
        if (++failed === TRIES) { finish(reject, e); return; }
        clearTimeout(timer);
        timer = setTimeout(askNext, next % ENDPOINTS.length ? 0 : PAUSE);
      });
      timer = setTimeout(askNext, NEXT_AFTER);
    };
    const limit = setTimeout(() => finish(reject, new Error('Overpass: no answer in time')), GIVE_UP);
    askNext();
  });
}

function toPlace(el) {
  const t = el.tags || {};
  const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
  const address = [t['addr:street'] && `${t['addr:street']} ${t['addr:housenumber'] || ''}`.trim(), t['addr:city']].filter(Boolean).join(', ');
  return {
    name: t.name || t['name:en'] || '(unnamed)', lat, lng, address, live: true,
    cuisine: t.cuisine?.replace(/;/g, ', '), hours: t.opening_hours, halalTag: t['diet:halal'],
  };
}

// ---------- saved searches ----------
const PREFIX = 'ovp:';
function savedSearches() {
  const list = [];
  for (const key of Object.keys(localStorage).filter(k => k.startsWith(PREFIX))) {
    try { list.push({ key, ...JSON.parse(localStorage.getItem(key)) }); } catch { localStorage.removeItem(key); }
  }
  return list.sort((a, b) => b.t - a.t);
}
function remember(key, items) {
  savedSearches().slice(KEEP - 1).forEach(s => localStorage.removeItem(s.key));
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), items })); } catch { /* phone storage full: the results still show */ }
}

/** kind: 'halal' or 'mosque'. point: already rounded. Falls back to a saved search from within about 1 km when offline. */
async function search(kind, point, radius, query) {
  const key = `${PREFIX}${kind}:${point.lat},${point.lng}:${radius}`;
  const saved = savedSearches();
  const same = saved.find(s => s.key === key);
  if (same && Date.now() - same.t < FRESH_HOURS * 3600e3) return { items: same.items, savedAt: same.t };
  try {
    const items = (await run(query)).map(toPlace).filter(p => p.lat && p.lng);
    remember(key, items);
    return { items };
  } catch (e) {
    const near = same || saved.find(s => {
      const [, k, at] = s.key.split(':'), [lat, lng] = (at || '').split(',').map(Number);
      return k === kind && Math.abs(lat - point.lat) < 0.009 && Math.abs(lng - point.lng) < 0.013;
    });
    if (near) return { items: near.items, savedAt: near.t, stale: true };
    throw e;
  }
}

// About 100 m: precise enough for a 1.5 km search, and the servers don't learn exactly where you are.
const rounded = p => ({ lat: +p.lat.toFixed(3), lng: +p.lng.toFixed(3) });

/** Halal-tagged food plus "probably halal, ask" cuisines (kebab, Turkish, Pakistani...). */
export async function halalNear(pos, radius = 1500) {
  const p = rounded(pos), a = `(around:${radius},${p.lat},${p.lng})`;
  const c = '"cuisine"~"halal|kebab|turkish|pakistani|afghan|lebanese|syrian|moroccan|tunisian|algerian|persian|arab|indian"';
  const r = await search('halal', p, radius, `[out:json][timeout:25];(
    nwr["diet:halal"~"^(yes|only)$"]${a};
    nwr["amenity"="restaurant"][${c}]${a};
    nwr["amenity"="fast_food"][${c}]${a};
  );out center tags 80;`);
  for (const x of r.items) x.tier = x.halalTag === 'yes' || x.halalTag === 'only' ? 'tagged' : 'ask';
  return r;
}

export async function mosquesNear(pos, radius = 5000) {
  const p = rounded(pos);
  return search('mosque', p, radius,
    `[out:json][timeout:25];nwr["amenity"="place_of_worship"]["religion"="muslim"](around:${radius},${p.lat},${p.lng});out center tags 40;`);
}
