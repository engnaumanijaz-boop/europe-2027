// The trip files. The app opens from the copy saved on the phone, then looks for newer files in the background.
// A new file only replaces the saved one once it parses and has the right shape, so a typo can't break the app.
const ITIN = 'data/itinerary.json', HELP = 'data/help.json';
const files = new Map(); // path -> { text, data }, the files in use now

const openStore = () => caches.open('data');

/** Parses one file, or throws with a message that says which file is wrong. */
function parse(path, text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error(`${path} has a mistake: ${e.message}`); }
  const ok = path === ITIN ? data?.stops?.length && data.stops.every(s => s.id && s.start && s.end && s.tz && s.center?.length === 2)
    : path === HELP ? data && typeof data === 'object'
    : Array.isArray(data?.places);
  if (!ok) throw new Error(`${path} is missing something the app needs`);
  return { text, data };
}

async function fromPhone(path) {
  try {
    const hit = await (await openStore()).match(path);
    return hit ? parse(path, await hit.text()) : null;
  } catch { return null; } // nothing saved, or a damaged copy: get it from the web instead
}

async function fromWeb(path) {
  const res = await fetch(path, { cache: 'no-cache', signal: AbortSignal.timeout?.(30000) });
  const text = await res.text();
  if (!res.ok || text.trimStart()[0] === '<') throw Object.assign(new Error(`${path}: the server answered ${res.status}`), { offline: true });
  return parse(path, text);
}

const placeFiles = itin => itin.stops.map(s => s.places).filter(Boolean);

function bundle(get) {
  const itin = get(ITIN).data;
  return {
    itin, help: get(HELP)?.data || null,
    places: Object.fromEntries(itin.stops.map(s => [s.id, get(s.places)?.data.places || []])),
  };
}

async function save(changed) {
  try {
    const store = await openStore();
    await Promise.all([...changed].map(([path, f]) => store.put(path, new Response(f.text, { headers: { 'Content-Type': 'application/json' } }))));
  } catch (e) { console.warn('Could not save the trip files on this phone', e); }
}

/** The trip data to start with: the saved copy if there is one, else from the web (the first time you open the app). */
export async function loadData() {
  const get = async path => await fromPhone(path) || await fromWeb(path);
  let saved = await fromPhone(ITIN);
  const fromSaved = !!saved;
  files.set(ITIN, saved || await fromWeb(ITIN));
  // With the itinerary in hand, one missing city or help.json must not hold up the rest: check() tries them again.
  const read = fromSaved ? fromPhone : get;
  await Promise.all([...placeFiles(files.get(ITIN).data), HELP].map(async path => {
    try { const f = await read(path); if (f) files.set(path, f); } catch (e) { console.warn(e.message); }
  }));
  if (!fromSaved) await save(files);
  return { ...bundle(p => files.get(p)), fromSaved };
}

/**
 * Looks online for newer files. Returns { problems, unreached, data, keep }: `data` only when something changed,
 * `unreached` when a file couldn't be fetched, so we can't say everything is up to date.
 * Call keep() once the new data has been drawn without trouble; until then the saved copy stays as it was.
 */
export async function checkData() {
  const changed = new Map(), problems = [];
  let unreached = false;
  const look = async path => {
    try {
      const f = await fromWeb(path);
      if (f.text !== files.get(path)?.text) changed.set(path, f);
    } catch (e) { if (e.message.startsWith(path) && !e.offline) problems.push(e.message); else unreached = true; }
  };
  await look(ITIN);
  await Promise.all([...placeFiles((changed.get(ITIN) || files.get(ITIN)).data), HELP].map(look));
  if (!changed.size) return { problems, unreached };
  return {
    problems, unreached, data: bundle(p => changed.get(p) || files.get(p)),
    async keep() { changed.forEach((f, p) => files.set(p, f)); await save(changed); },
  };
}
