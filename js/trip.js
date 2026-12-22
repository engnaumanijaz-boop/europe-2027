// Works out "where are we and what day is it" from the itinerary, GPS and the clock.
import { distanceKm } from './geo.js';

const TRIP_TZ = 'Europe/Paris'; // every stop is on Central European Time

/** Simulation (for testing before the trip): ?date=2027-01-30&time=14:00&lat=..&lng=.. */
export function readSimulation() {
  const q = new URLSearchParams(location.search);
  if (q.has('sim') && q.get('sim') === 'off') localStorage.removeItem('sim');
  if (q.has('date') || q.has('lat') || q.has('time')) {
    // A URL describes a whole scenario: start fresh rather than mixing with an older simulation.
    const sim = {};
    for (const k of ['date', 'time', 'lat', 'lng']) if (q.has(k)) sim[k] = q.get(k);
    localStorage.setItem('sim', JSON.stringify(sim));
  }
  return JSON.parse(localStorage.getItem('sim') || 'null');
}

function localParts(date = new Date(), tz = TRIP_TZ) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(date).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hours: +p.hour + p.minute / 60 };
}

/** Current trip date (YYYY-MM-DD) and local hour, honouring simulation. */
export function now(sim) {
  const real = localParts();
  let { date, hours } = real;
  if (sim?.date) date = sim.date;
  if (sim?.time) { const [h, m] = sim.time.split(':').map(Number); hours = h + (m || 0) / 60; }
  return { date, hours };
}

const addDays = (dateStr, n) => {
  const d = new Date(dateStr + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000);

export function fmtDate(dateStr, opts = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Date(dateStr + 'T12:00:00Z').toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' });
}

/**
 * Decide the current stop.
 * Order: manual override -> GPS (inside a stop's radius) -> date.
 * On a day with several stops (e.g. 30 Jan Rome -> Florence -> Venice) the date rule
 * picks the first stop that *starts* that day; GPS takes over once you're there.
 */
export function currentStop(itin, date, pos, overrideId, hours = 12) {
  const stops = itin.stops;
  if (overrideId && overrideId !== 'auto') {
    const s = stops.find(s => s.id === overrideId);
    if (s) return { stop: s, reason: 'manual' };
  }
  if (pos) {
    let best = null;
    for (const s of stops) {
      const km = distanceKm(pos, { lat: s.center[0], lng: s.center[1] });
      if (km <= s.radius_km && (!best || km < best.km)) best = { stop: s, km };
    }
    if (best) return { stop: best.stop, reason: 'gps' };
  }
  const first = stops[0], last = stops[stops.length - 1];
  if (date > last.end) return { stop: last, reason: 'date' };
  // Travel days: we move on after the day's transfer. If a transfer has a time ("17:30"), switch then;
  // otherwise assume the morning train for a normal move, and 17:00 for leaving a day stop (Florence).
  let stop = stops.find(s => s.start <= date && date <= s.end); // the stop we woke up in
  for (const t of (itin.transfers || []).filter(t => t.date === date)) {
    if (!stop || t.from !== stop.id) continue;
    const next = stops.find(s => s.id === t.to);
    const dayStop = stop.start === stop.end;
    const at = t.time ? (+t.time.slice(0, 2) + +t.time.slice(3, 5) / 60) : (dayStop ? 17 : 0);
    if (next && hours >= at) stop = next;
  }
  return { stop: stop || first, reason: 'date' }; // before the trip: the first stop
}

export function tripPhase(itin, date) {
  const start = itin.stops[0].start, end = itin.stops[itin.stops.length - 1].end;
  if (date < start) return { phase: 'before', daysToGo: daysBetween(date, start) };
  if (date > end) return { phase: 'after' };
  return { phase: 'during', day: daysBetween(start, date) + 1, total: daysBetween(start, end) + 1 };
}

/** "08:09" -> 8.15 hours. Anything else -> null. */
export const toHours = s => (typeof s === 'string' && /^\d{1,2}:\d{2}$/.test(s)) ? +s.split(':')[0] + +s.split(':')[1] / 60 : null;

/** When a journey is over: its last leg's arrival, or half an hour after it leaves. */
function transferEnd(t) {
  const legs = t.legs || [];
  const arr = toHours(legs[legs.length - 1]?.arr), dep = toHours(t.time);
  if (arr != null && (dep == null || arr >= dep)) return arr;
  return dep != null ? dep + 0.5 : 24;
}

/** Next transfer on/after today. A journey stays "next" until its last leg arrives. */
export function nextTransfer(itin, date, hours) {
  return (itin.transfers || []).find(t => t.date > date || (t.date === date && hours < transferEnd(t)));
}

/** The journey under way right now (left, not yet arrived), if any. */
export function activeTransfer(itin, date, hours) {
  return (itin.transfers || []).find(t => {
    const dep = toHours(t.time);
    return t.date === date && dep != null && hours >= dep && hours < transferEnd(t);
  }) || null;
}

/** Where a journey stands: waiting for the first train, on board, changing, or arrived. */
export function legNow(t, hours) {
  const legs = t.legs || [];
  for (let i = 0; i < legs.length; i++) {
    const dep = toHours(legs[i].dep), arr = toHours(legs[i].arr);
    if (dep != null && hours < dep) return { kind: i ? 'change' : 'before', index: i, leg: legs[i] };
    if (arr == null || hours < arr) return { kind: 'onboard', index: i, leg: legs[i] }; // no arrival time: still travelling
  }
  return { kind: 'arrived', index: legs.length - 1, leg: legs[legs.length - 1] };
}

/** Where we sleep tonight: the stop whose nights include this date (none on the last day). */
export const tonightStop = (itin, date) => itin.stops.find(s => s.start <= date && date < s.end) || null;

export const stopById = (itin, id) => itin.stops.find(s => s.id === id);

/** Every date of the trip, first to last. */
export function tripDays(itin) {
  const first = itin.stops[0].start, n = daysBetween(first, itin.stops[itin.stops.length - 1].end);
  return Array.from({ length: n + 1 }, (_, i) => addDays(first, i));
}

export const isJummah = (itin, date) => (itin.jummah || []).includes(date);
/** The day's note about Friday prayer, unless you're looking at a city we won't be in that day. */
export const jummahNote = (itin, { date, reason, stop: s }) =>
  reason === 'manual' && (date < s.start || date > s.end) ? '' : itin.jummah_notes?.[date] || '';
export const travellers = itin => (itin.travellers || []).join(' & ');
