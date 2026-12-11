// App bootstrap: state, data loading, GPS, routing, the station-sign header, settings.
import * as trip from './trip.js';
import { distanceKm } from './geo.js';
import { METHODS, ASR } from './prayer.js';
import { esc, label, segmented, routeLine, openSheet, closeSheet, toast } from './ui.js';
import today from './views/today.js';
import must from './views/must.js';
import near from './views/near.js';
import halal from './views/halal.js';
import prayer from './views/prayer.js';
import journey from './views/journey.js';

export const APP_VERSION = '2.1.0';
const VIEWS = { today, must, near, halal, prayer, trip: journey };
// Six labels must fit across a 320px screen in any fallback font, so keep them short.
const TABS = [['today', 'Today'], ['must', 'Sights'], ['near', 'Near'], ['halal', 'Eat'], ['prayer', 'Pray'], ['trip', 'Trip']];
const COUNTRY = { IT: 'Italy', CH: 'Switzerland', FR: 'France' };

const DEFAULT_SETTINGS = {
  override: 'auto', theme: 'dark', method: 'Karachi', asr: 'Hanafi',
  showUnverified: true, nearMinutes: 20, nearCat: 'all', nearMode: 'list', mustCat: 'all', mustAll: false,
};

const savedTab = localStorage.getItem('tab');
export const state = {
  itin: null,
  places: {},            // stopId -> [place]
  help: null,            // data/help.json: emergency numbers, embassies, phrases (optional)
  pos: null,             // {lat, lng, acc}
  gpsStatus: 'waiting',  // waiting | ok | denied | unavailable | simulated
  tab: VIEWS[savedTab] ? savedTab : 'today',
  settings: { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('settings') || '{}') },
  done: new Set(JSON.parse(localStorage.getItem('done') || '[]')),
  sim: null,
  ctx: null,             // {date, hours, stop, reason, phase, autoStop, enroute, tonight, ...}
};

export function saveSettings(patch) {
  Object.assign(state.settings, patch);
  localStorage.setItem('settings', JSON.stringify(state.settings));
}
export function toggleDone(id) {
  state.done.has(id) ? state.done.delete(id) : state.done.add(id);
  localStorage.setItem('done', JSON.stringify([...state.done]));
}
/** Places for a stop, or for the current stop. */
export const placesFor = (stopId = state.ctx.stop.id) => state.places[stopId] || [];

// ---------- data ----------
async function loadJSON(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

async function loadData() {
  state.itin = await loadJSON('data/itinerary.json');
  // Optional: the app still works without it, just without phrases and the emergency section.
  const help = loadJSON('data/help.json').then(h => { state.help = h; }, e => console.warn('Could not load help.json', e));
  const results = await Promise.allSettled(state.itin.stops.map(s => s.places ? loadJSON(s.places) : Promise.resolve({ places: [] })));
  await help;
  results.forEach((r, i) => {
    const s = state.itin.stops[i];
    if (r.status === 'fulfilled') state.places[s.id] = r.value.places || [];
    else { state.places[s.id] = []; console.warn('Could not load places for', s.id, r.reason); }
  });
}

// ---------- context ----------
function computeContext() {
  const { date, hours } = trip.now(state.sim);
  const { itin, pos, settings } = state;
  const cur = trip.currentStop(itin, date, pos, settings.override, hours);
  const auto = settings.override === 'auto' ? cur : trip.currentStop(itin, date, pos, 'auto', hours);
  state.ctx = {
    date, hours, ...cur, ...trip.tripPhase(itin, date), stopPhase: cur.phase,
    autoStop: auto.stop,
    // "On the way" is only claimed when the city comes from the date: GPS knows better.
    enroute: cur.reason === 'date' ? trip.activeTransfer(itin, date, hours) : null,
    tonight: trip.tonightStop(itin, date),
  };
}

// ---------- GPS ----------
function startGps() {
  if (state.sim?.lat && state.sim?.lng) {
    state.pos = { lat: +state.sim.lat, lng: +state.sim.lng, acc: 10 };
    state.gpsStatus = 'simulated';
    return;
  }
  if (!('geolocation' in navigator)) { state.gpsStatus = 'unavailable'; return; }
  navigator.geolocation.watchPosition(p => {
    const np = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
    const moved = !state.pos || distanceKm(state.pos, np) > 0.04;
    state.gpsStatus = 'ok';
    if (moved) { state.pos = np; refresh('pos'); }
  }, err => {
    state.gpsStatus = err.code === 1 ? 'denied' : 'unavailable';
    refresh('pos');
  }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 30000 });
}

// ---------- rendering ----------
const $ = sel => document.querySelector(sel);

/** Size the city name so it fills the sign, whatever font the phone has. */
function fitSign() {
  const el = $('#cityName'), box = $('#cityBtn');
  if (!el || !box?.clientWidth) return;
  const cs = getComputedStyle(box);
  const avail = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  el.style.fontSize = '100px';
  const w = el.getBoundingClientRect().width;
  if (w) el.style.fontSize = Math.max(28, Math.min(72, Math.floor(100 * avail / w))) + 'px';
}

function renderHeader() {
  const { stop, reason, date, phase, enroute } = state.ctx;
  $('#cityName').textContent = stop.local || stop.city;
  let top = trip.fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
  if (phase === 'during') top = `Day ${state.ctx.day} of ${state.ctx.total} · ${top}`;
  if (phase === 'before') top = `${state.ctx.daysToGo} days to go · ${top}`;
  if (enroute) {
    const legs = enroute.legs || [];
    const arr = legs[legs.length - 1]?.arr;
    top = `On the way${arr ? ` · arrives ${arr}` : ''}`;
  }
  $('#signTop').textContent = top;
  const how = { gps: 'by GPS', date: 'by date', manual: 'your pick' }[reason];
  $('#citySub').textContent = [stop.local && stop.local !== stop.city ? stop.city : '', COUNTRY[stop.country], how].filter(Boolean).join(' · ');
  fitSign();

  const banner = $('#banner');
  const notes = [];
  if (state.sim) {
    const what = [state.sim.date, state.sim.time, state.sim.lat && 'a pretend location'].filter(Boolean).join(', ');
    notes.push(`<span>Test mode: ${esc(what)}</span><button type="button" data-act="sim-off">Turn off</button>`);
  }
  if (reason === 'manual') notes.push(`<span>Showing ${esc(stop.city)} because you picked it</span><button type="button" data-act="auto">Back to automatic</button>`);
  banner.innerHTML = notes.map(n => `<p>${n}</p>`).join('');
  banner.hidden = !notes.length;
}

function renderTabs() {
  $('#tabbar').innerHTML = TABS.filter(([k]) => VIEWS[k])
    .map(([k, l]) => `<button type="button" class="tab" data-tab="${k}">${esc(l)}</button>`).join('');
}

let currentView = null;
export function render() {
  computeContext();
  renderHeader();
  document.querySelectorAll('.tab').forEach(b => b.setAttribute('aria-current', b.dataset.tab === state.tab ? 'page' : 'false'));
  const view = VIEWS[state.tab] || today;
  currentView?.destroy?.();
  currentView = view;
  const root = $('#view');
  root.innerHTML = view.render(state);
  view.bind?.(root, state);
}

/** Light refresh: lets a view handle GPS/clock updates without a full rebuild. */
function refresh(kind) {
  // Always rebuild for a new city or day, and when one of today's trains leaves, arrives or a change
  // starts, so the tickets' "Change here" marker on Trip doesn't go stale while that page is open.
  const key = () => {
    const c = state.ctx;
    const legs = (state.itin.transfers || []).filter(t => t.date === c.date)
      .map(t => { const l = trip.legNow(t, c.hours); return l.kind + l.index; }).join(',');
    return `${c.stop.id}|${c.date}|${c.enroute ? 1 : 0}|${legs}`;
  };
  const before = state.ctx && key();
  computeContext();
  const after = key();
  if (before === after && kind === 'pos' && currentView?.onPos?.(state)) { renderHeader(); return; }
  if (before === after && kind === 'tick' && currentView?.onTick?.(state)) { renderHeader(); return; }
  render();
}

export function go(tab) {
  state.tab = VIEWS[tab] ? tab : 'today';
  localStorage.setItem('tab', state.tab);
  render();
  window.scrollTo(0, 0);
}

// ---------- sheets ----------
function citySheet() {
  const cur = state.settings.override;
  const { ctx } = state;
  openSheet(`${label('Which city?')}
    <button type="button" class="option" data-city="auto" aria-pressed="${cur === 'auto'}"><b>Automatic</b><span>GPS first, then the date</span></button>
    ${routeLine(state.itin.stops, { here: ctx.phase === 'during' ? ctx.autoStop.id : null, date: ctx.date, attr: 'city', selected: cur })}
    <button type="button" class="btn wide" data-close>Close</button>`, e => {
    const b = e.target.closest('[data-city]');
    if (!b) return;
    saveSettings({ override: b.dataset.city });
    closeSheet(); render();
  });
}

function settingsSheet() {
  const s = state.settings, sim = state.sim || {};
  const sel = (key, obj, labelFn) => `<select data-set="${key}">${Object.keys(obj).map(k => `<option value="${k}" ${s[key] === k ? 'selected' : ''}>${esc(labelFn(k))}</option>`).join('')}</select>`;
  openSheet(`${label('Settings')}
    <div class="field"><span>Theme</span>${segmented([['dark', 'Dark'], ['light', 'Light'], ['auto', 'Follow phone']], s.theme, 'settheme', 'Theme')}</div>
    <label class="field"><span>Prayer calculation</span>${sel('method', METHODS, k => METHODS[k].name)}</label>
    <label class="field"><span>Asr</span>${sel('asr', ASR, k => k === 'Hanafi' ? 'Hanafi (later Asr)' : 'Standard (Shafi‘i, Maliki, Hanbali)')}</label>

    ${label('Test the trip', 'pretend a date and place')}
    <p class="hint">For trying the app before you fly. Leave it empty to use the real clock and GPS.</p>
    <div class="two"><label class="field"><span>Date</span><input type="date" id="simDate" value="${esc(sim.date || '')}" min="2027-01-20" max="2027-02-15"></label>
      <label class="field"><span>Time</span><input type="time" id="simTime" value="${esc(sim.time || '')}"></label></div>
    <div class="field"><span>Put us in</span><div class="seg wrap">${state.itin.stops.map(st => `<button type="button" data-simstop="${st.id}">${esc(st.local || st.city)}</button>`).join('')}</div></div>
    <div class="two"><label class="field"><span>Latitude</span><input id="simLat" inputmode="decimal" value="${esc(sim.lat || '')}"></label>
      <label class="field"><span>Longitude</span><input id="simLng" inputmode="decimal" value="${esc(sim.lng || '')}"></label></div>
    <div class="actions"><button type="button" class="btn primary" data-act="sim-save">Start the test</button><button type="button" class="btn" data-act="sim-off">Clear</button></div>

    ${label('Data')}
    <p class="hint">Itinerary updated ${esc(state.itin.updated || '?')} · app ${APP_VERSION}</p>
    <div class="actions"><button type="button" class="btn" data-act="reset-done">Clear all ticks</button></div>
    <button type="button" class="btn wide" data-close>Done</button>`, e => {
    const th = e.target.closest('[data-settheme]');
    if (th) {
      saveSettings({ theme: th.dataset.settheme });
      document.querySelectorAll('#sheet [data-settheme]').forEach(b => b.setAttribute('aria-pressed', b === th));
      applyTheme(); render();
    }
    const st = e.target.closest('[data-simstop]');
    if (st) {
      const stop = trip.stopById(state.itin, st.dataset.simstop);
      const p = stop.hotel?.lat ? [stop.hotel.lat, stop.hotel.lng] : stop.center;
      document.getElementById('simLat').value = p[0]; document.getElementById('simLng').value = p[1];
      if (!document.getElementById('simDate').value) document.getElementById('simDate').value = stop.start;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'sim-save') {
      const v = id => document.getElementById(id).value.trim();
      const next = { date: v('simDate'), time: v('simTime'), lat: v('simLat'), lng: v('simLng') };
      Object.keys(next).forEach(k => !next[k] && delete next[k]);
      if (Object.keys(next).length) localStorage.setItem('sim', JSON.stringify(next)); else localStorage.removeItem('sim');
      location.replace(location.pathname);
    }
    if (act === 'reset-done' && confirm('Untick every place? This can’t be undone.')) {
      state.done.clear(); localStorage.setItem('done', '[]'); closeSheet(); render(); toast('All ticks cleared');
    }
  });
  document.querySelectorAll('#sheet [data-set]').forEach(el => el.onchange = () => {
    saveSettings({ [el.dataset.set]: el.value });
    render();
  });
}

function applyTheme() { document.documentElement.dataset.theme = state.settings.theme; }

// ---------- global events ----------
function wire() {
  $('#tabbar').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); });
  $('#cityBtn').onclick = citySheet;
  $('#settingsBtn').onclick = settingsSheet;
  document.addEventListener('click', e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'sim-off') { localStorage.removeItem('sim'); location.replace(location.pathname); }
    if (act === 'auto') { saveSettings({ override: 'auto' }); render(); }
    const g = e.target.closest('[data-goto]');
    if (g) go(g.dataset.goto);
  });
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(fitSign, 100); });
  document.fonts?.ready.then(fitSign);
  setInterval(() => refresh('tick'), 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh('tick'); });
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch(e => console.warn('SW failed', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('App updated', { label: 'Reload', fn: () => location.reload() });
  });
}

async function boot() {
  applyTheme();
  renderTabs();
  state.sim = trip.readSimulation();
  if (location.search) history.replaceState(null, '', location.pathname);
  try {
    await loadData();
  } catch (e) {
    $('#view').innerHTML = `<section class="block notice"><h2 class="label"><span>Couldn't load the trip data</span></h2><p>${esc(e.message)}</p><p class="hint">If you're offline, open the app once with internet so it can save everything.</p></section>`;
    return;
  }
  startGps();
  wire();
  render();
  registerSW();
}

boot();
