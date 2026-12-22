// Shared by every screen: the trip data, your position, settings and ticks, and where distances are measured from.
import { distanceKm } from './geo.js';

const DEFAULT_SETTINGS = {
  override: 'auto', theme: 'dark', method: 'Karachi', asr: 'Hanafi', rates: {},
  showUnverified: true, nearMinutes: 20, nearCat: 'all', nearMode: 'list', mustCat: 'all', mustAll: false,
};

/** Reads something saved on this phone. A damaged entry falls back instead of stopping the app. */
function saved(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

export const state = {
  itin: null,
  places: {},            // stopId -> [place]
  help: null,            // data/help.json: emergency numbers, embassies, phrases (optional)
  dataNote: '',          // a problem with the files online, shown in Settings
  pos: null,             // {lat, lng, acc}
  gpsStatus: 'waiting',  // waiting | ok | denied | unavailable | simulated
  tab: localStorage.getItem('tab') || 'today',
  settings: { ...DEFAULT_SETTINGS, ...saved('settings', {}) },
  done: new Set(saved('done', [])),
  sim: null,
  ctx: null,             // {date, hours, stop, reason, phase, autoStop, enroute, tonight, ...}
};

/** Filled in by app.js, so the tabs can redraw or switch without importing it back. */
export const app = { render() {}, go() {} };

export function saveSettings(patch) {
  Object.assign(state.settings, patch);
  localStorage.setItem('settings', JSON.stringify(state.settings));
}

/** Ticks or unticks something (a place id, or a key from todoKey/bookKey). Returns whether it's now ticked. */
export function toggleDone(key) {
  const on = !state.done.has(key);
  if (on) state.done.add(key); else state.done.delete(key);
  localStorage.setItem('done', JSON.stringify([...state.done]));
  return on;
}
// Give items an "id" in itinerary.json, so a tick survives rewording.
export const todoKey = t => 'todo:' + (t.id || t.what);
export const bookKey = b => 'book:' + (b.id || b.what);

/** Bookings still to make: marked to_book in the file and not ticked on this phone. */
export const toBook = () => (state.itin.bookings || []).filter(b => b.status === 'to_book');
/** A train or flight counts as booked once its booking is ticked. */
export const transferStatus = t => t.status === 'to_book' && t.booking && state.done.has(bookKey({ id: t.booking })) ? 'booked' : t.status;

export const placesFor = (stopId = state.ctx.stop.id) => state.places[stopId] || [];

/** Rupees for one euro or franc: your own rate if you typed one on the Trip tab, else the one in the trip sheet. */
export const rateOf = cur => state.settings.rates[cur] || state.itin.rates_pkr?.[cur];

const centreOf = s => ({ lat: s.center[0], lng: s.center[1] });

/** A stop's own fixed point: its hotel, the station on a day stop, or the city centre. */
export function baseOf(stop) {
  const h = stop.hotel;
  if (h?.lat == null) return { ...centreOf(stop), you: false, name: 'the city centre' };
  return { lat: h.lat, lng: h.lng, you: false, name: h.status === 'day_stop' ? 'the station' : 'the hotel' };
}

/** Where to measure from: you, if GPS puts you in this city, otherwise its hotel or station. */
export function measureFrom(stop = state.ctx.stop) {
  const p = state.pos;
  return p && distanceKm(p, centreOf(stop)) <= stop.radius_km ? { lat: p.lat, lng: p.lng, you: true, name: 'you' } : baseOf(stop);
}
