// The app shell: start-up, GPS, the station-sign header, tabs, settings and updates.
import { state, app, saveSettings, toggleDone } from './state.js';
import * as trip from './trip.js';
import { loadData, checkData } from './data.js';
import { syncBack } from './back.js';
import { distanceKm } from './geo.js';
import { METHODS, ASR } from './prayer.js';
import { esc, label, segmented, routeLine, openSheet, closeSheet, showFull, showPhrase, toast } from './ui.js';
import today from './views/today.js';
import must from './views/must.js';
import near from './views/near.js';
import halal from './views/halal.js';
import prayer from './views/prayer.js';
import journey from './views/journey.js';

/**
 * A tab: render() returns its HTML, bind(root) wires it up. Optional: open() when you switch to it, destroy() before a
 * redraw, onDone(id, on) when a place is ticked, precise: true if it shows distances (GPS then runs at full accuracy).
 * onTick() (each minute) and onPos() (GPS moved) update the page in place and return true, or return false for a redraw.
 */
const VIEWS = { today, must, near, halal, prayer, trip: journey };
// Six labels must fit across a 320px screen in any fallback font, so keep them short.
const TABS = [['today', 'Today'], ['must', 'Sights'], ['near', 'Near'], ['halal', 'Eat'], ['prayer', 'Pray'], ['trip', 'Trip']];
const COUNTRY = { IT: 'Italy', CH: 'Switzerland', FR: 'France' };
const TAXI_PHRASE = {
  IT: 'Per favore, ci porti a questo indirizzo:',
  CH: 'Bitte bringen Sie uns zu dieser Adresse:',
  FR: 'Pouvez-vous nous emmener à cette adresse, s’il vous plaît ?',
};
const $ = sel => document.querySelector(sel);

// ---------- context ----------
function computeContext() {
  const { date, hours } = trip.now(state.sim);
  const { itin, pos, settings } = state;
  const cur = trip.currentStop(itin, date, pos, settings.override, hours);
  const auto = settings.override === 'auto' ? cur : trip.currentStop(itin, date, pos, 'auto', hours);
  state.ctx = {
    date, hours, ...cur, ...trip.tripPhase(itin, date),
    autoStop: auto.stop,
    // "On the way" is only claimed when the city comes from the date: GPS knows better.
    enroute: cur.reason === 'date' ? trip.activeTransfer(itin, date, hours) : null,
    tonight: trip.tonightStop(itin, date),
  };
}

// ---------- GPS ----------
let watch = null, watchPrecise = false;
/** Follows your position while the app is on screen: at full accuracy on tabs with distances, else roughly, to save battery. */
function startGps() {
  if (state.sim?.lat && state.sim?.lng) {
    state.pos = { lat: +state.sim.lat, lng: +state.sim.lng, acc: 10 };
    state.gpsStatus = 'simulated';
    return;
  }
  if (!('geolocation' in navigator)) { state.gpsStatus = 'unavailable'; return; }
  const precise = !!VIEWS[state.tab].precise;
  if (watch !== null && watchPrecise === precise) return;
  stopGps();
  watchPrecise = precise;
  watch = navigator.geolocation.watchPosition(onFix, onNoFix, precise
    ? { enableHighAccuracy: true, maximumAge: 30000, timeout: 30000 }
    : { enableHighAccuracy: false, maximumAge: 300000, timeout: 30000 });
}
function stopGps() { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; }

function onFix({ coords }) {
  const next = { lat: coords.latitude, lng: coords.longitude, acc: coords.accuracy }, was = state.pos;
  const km = was ? distanceKm(was, next) : Infinity;
  // A rough fix that agrees with the precise one we have adds nothing.
  const moved = km > 0.04 && !(was && next.acc > 2 * was.acc && km * 1000 < next.acc);
  const changed = state.gpsStatus !== 'ok';
  state.gpsStatus = 'ok';
  if (moved) state.pos = next;
  if (moved || changed) refresh('onPos');
}
function onNoFix(err) {
  const status = err.code === 1 ? 'denied' : 'unavailable';
  if (status === state.gpsStatus || (status === 'unavailable' && state.pos)) return; // one slow fix is no news
  state.gpsStatus = status;
  refresh('onPos');
}

// ---------- drawing ----------
/** Size the city name so it fills the sign, whatever font the phone has. */
function fitSign() {
  const el = $('#cityName'), box = $('#cityBtn');
  if (!box.clientWidth) return;
  const cs = getComputedStyle(box);
  const avail = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  el.style.fontSize = '100px';
  const w = el.getBoundingClientRect().width;
  if (w) el.style.fontSize = Math.max(28, Math.min(72, Math.floor(100 * avail / w))) + 'px';
}

let bannerHtml = '';
function renderHeader() {
  const { stop, reason, date, phase, enroute, day, total, daysToGo } = state.ctx;
  const name = stop.local || stop.city;
  let top = trip.fmtDate(date);
  if (phase === 'during') top = `Day ${day} of ${total} · ${top}`;
  if (phase === 'before') top = `${daysToGo} ${daysToGo === 1 ? 'day' : 'days'} to go · ${top}`;
  if (enroute) {
    const arr = enroute.legs?.[enroute.legs.length - 1]?.arr;
    top = `On the way${arr ? ` · arrives ${arr}` : ''}`;
  }
  $('#signTop').textContent = top;
  const how = { gps: 'by GPS', date: 'by date', manual: 'your pick' }[reason];
  $('#citySub').textContent = [name !== stop.city ? stop.city : '', COUNTRY[stop.country], how].filter(Boolean).join(' · ');
  if ($('#cityName').textContent !== name) { $('#cityName').textContent = name; fitSign(); }

  const notes = [];
  if (state.sim) {
    const what = [state.sim.date, state.sim.time, state.sim.lat && 'a pretend location'].filter(Boolean).join(', ');
    notes.push(`<span>Test mode: ${esc(what)}</span><button type="button" data-act="sim-off">Turn off</button>`);
  }
  if (reason === 'manual') notes.push(`<span>Showing ${esc(stop.city)} because you picked it</span><button type="button" data-act="auto">Back to automatic</button>`);
  const html = notes.map(n => `<p>${n}</p>`).join('');
  if (html !== bannerHtml) { bannerHtml = html; $('#banner').innerHTML = html; $('#banner').hidden = !html; }
}

let currentView = null;
export function render() {
  if (!state.itin) return; // still loading
  computeContext();
  renderHeader();
  document.querySelectorAll('.tab').forEach(b => b.setAttribute('aria-current', b.dataset.tab === state.tab ? 'page' : 'false'));
  const view = VIEWS[state.tab], root = $('#view');
  // Redrawing the same tab keeps open whatever you had folded out.
  const open = view === currentView ? [...root.querySelectorAll('details[data-k][open]')].map(d => d.dataset.k) : [];
  currentView?.destroy?.();
  currentView = view;
  root.innerHTML = view.render();
  open.forEach(k => { const d = root.querySelector(`details[data-k="${k}"]`); if (d) d.open = true; });
  view.bind?.(root);
}

/** What the tabs depend on besides the minute: the city, the day, and where today's trains have got to. */
function situation() {
  const { ctx, itin } = state;
  const legs = itin.transfers.filter(t => t.date === ctx.date).map(t => { const l = trip.legNow(t, ctx.hours); return l.kind + l.index; });
  return [ctx.stop.id, ctx.date, !!ctx.enroute, itin.transfers.indexOf(trip.nextTransfer(itin, ctx.date, ctx.hours)), ...legs].join();
}
/** The clock ('onTick') or GPS ('onPos') moved: let the tab update in place, or redraw it if the situation changed. */
function refresh(hook) {
  if (!state.ctx) return;
  const before = situation();
  computeContext();
  if (before === situation() && currentView?.[hook]?.()) renderHeader(); else render();
}

export function go(tab) {
  state.tab = VIEWS[tab] ? tab : 'today';
  localStorage.setItem('tab', state.tab);
  VIEWS[state.tab].open?.();
  render();
  window.scrollTo(0, 0);
  startGps();
  syncBack();
}
Object.assign(app, { render, go });

// ---------- updates ----------
/** Switches to other trip data, if every tab can draw it. Otherwise puts the old data back. */
function useData({ itin, places, help }) {
  const old = { itin: state.itin, places: state.places, help: state.help };
  Object.assign(state, { itin, places, help });
  try {
    computeContext(); situation();
    for (const v of Object.values(VIEWS)) v.render();
    return true;
  } catch (e) {
    console.warn('The new trip data does not work, keeping the old', e);
    Object.assign(state, old);
    if (old.itin) computeContext();
    return false;
  }
}

let checkedAt = 0, checking = null;
/** Looks for newer trip files and a newer app, without holding anything up. Returns what happened, for Settings. */
function checkForUpdates() {
  checkedAt = Date.now();
  checking ??= (async () => {
    navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => { /* offline */ });
    const r = await checkData();
    let result = r.unreached ? 'Couldn’t reach the website. The app uses the copy saved on this phone.' : 'You have the latest trip details.';
    if (r.data && useData(r.data)) {
      await r.keep();
      render();
      result = 'Trip details updated';
      toast(result);
    } else if (r.data) r.problems.push('The new trip file has a mistake that stops the app drawing it.');
    state.dataNote = r.problems.join(' ');
    if (r.problems.length) toast(result = 'A trip file online has a mistake. You’re seeing the last good copy.');
    return result;
  })().finally(() => { checking = null; });
  return checking;
}

/** The version saved on this phone: the name of the offline copy made by sw.js, the only place it's written. */
async function appVersion() {
  try {
    const key = (await caches.keys()).filter(k => k.startsWith('shell-')).pop();
    return key ? `App ${key.slice(6)}, saved on this phone for offline use.` : 'Not saved for offline use yet';
  } catch { return ''; }
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch(e => console.warn('SW failed', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('App updated', { label: 'Reload', fn: () => location.reload() });
  });
  navigator.storage?.persist?.().catch(() => { /* the phone decides */ }); // ask it not to clear our saved copy
}

// ---------- sheets ----------
function citySheet() {
  const cur = state.settings.override, { ctx } = state;
  openSheet(`${label('Which city?')}
    <button type="button" class="option" data-city="auto" aria-pressed="${cur === 'auto'}"><b>Automatic</b><span>GPS first, then the date</span></button>
    ${routeLine(state.itin.stops, { here: ctx.phase === 'during' ? ctx.autoStop.id : null, date: ctx.date, attr: 'city', selected: cur })}
    <button type="button" class="btn wide" data-close>Close</button>`, e => {
    const b = e.target.closest('[data-city]');
    if (!b) return;
    saveSettings({ override: b.dataset.city });
    VIEWS[state.tab].open?.();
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

    ${label('Updates')}
    <p class="hint" id="updateMsg">Trip details from ${esc(trip.fmtDate(state.itin.updated, { day: 'numeric', month: 'short' }))}. <span id="appVersion"></span></p>
    ${state.dataNote ? `<p class="empty warn">${esc(state.dataNote)}</p>` : ''}
    <div class="actions"><button type="button" class="btn" data-act="check">Check for updates</button><button type="button" class="btn" data-act="reset-done">Clear all ticks</button></div>

    <details class="fold test"><summary><span class="f-date">Test the trip</span><span class="f-route">Pretend it's another day or place</span></summary>
      <p class="hint">For trying the app before you fly. Leave it empty to use the real clock and GPS.</p>
      <div class="two"><label class="field"><span>Date</span><input type="date" id="simDate" value="${esc(sim.date || '')}" min="2027-01-20" max="2027-02-15"></label>
        <label class="field"><span>Time</span><input type="time" id="simTime" value="${esc(sim.time || '')}"></label></div>
      <div class="field"><span>Put us in</span><div class="seg wrap">${state.itin.stops.map(st => `<button type="button" data-simstop="${st.id}">${esc(st.local || st.city)}</button>`).join('')}</div></div>
      <div class="two"><label class="field"><span>Latitude</span><input id="simLat" inputmode="decimal" value="${esc(sim.lat || '')}"></label>
        <label class="field"><span>Longitude</span><input id="simLng" inputmode="decimal" value="${esc(sim.lng || '')}"></label></div>
      <div class="actions"><button type="button" class="btn primary" data-act="sim-save">Start the test</button><button type="button" class="btn" data-act="sim-off">Clear</button></div>
    </details>
    <button type="button" class="btn wide" data-close>Done</button>`, e => {
    const val = id => $(id).value.trim();
    const th = e.target.closest('[data-settheme]');
    if (th) {
      saveSettings({ theme: th.dataset.settheme });
      document.querySelectorAll('#sheet [data-settheme]').forEach(b => b.setAttribute('aria-pressed', b === th));
      applyTheme(); render();
    }
    const st = e.target.closest('[data-simstop]');
    if (st) {
      const stop = trip.stopById(state.itin, st.dataset.simstop);
      [$('#simLat').value, $('#simLng').value] = stop.hotel?.lat ? [stop.hotel.lat, stop.hotel.lng] : stop.center;
      if (!val('#simDate')) $('#simDate').value = stop.start;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'check') {
      $('#updateMsg').textContent = 'Checking…';
      checkForUpdates().then(msg => { if ($('#updateMsg')) $('#updateMsg').textContent = msg; });
    }
    if (act === 'sim-save') {
      const next = { date: val('#simDate'), time: val('#simTime'), lat: val('#simLat'), lng: val('#simLng') };
      Object.keys(next).forEach(k => !next[k] && delete next[k]);
      if (Object.keys(next).length) localStorage.setItem('sim', JSON.stringify(next)); else localStorage.removeItem('sim');
      location.replace(location.pathname);
    }
    if (act === 'reset-done' && confirm('Untick everything: places, to-dos and bookings? This can’t be undone.')) {
      state.done.clear(); localStorage.setItem('done', '[]'); closeSheet(); render(); toast('All ticks cleared');
    }
  });
  document.querySelectorAll('#sheet [data-set]').forEach(el => el.onchange = () => { saveSettings({ [el.dataset.set]: el.value }); render(); });
  appVersion().then(v => { if ($('#appVersion')) $('#appVersion').textContent = v; });
}

function applyTheme() { document.documentElement.dataset.theme = state.settings.theme; }

function taxiCard(stopId) {
  const stop = trip.stopById(state.itin, stopId), h = stop.hotel;
  showFull(`<p class="ask">${esc(TAXI_PHRASE[stop.country] || 'Please take us to:')}</p>
    <p class="hname">${esc(h.name)}</p>
    <p class="addr">${esc(h.address_local || h.address)}</p>
    ${h.phone ? `<p class="phone">${esc(h.phone)}</p>` : ''}`);
}

// ---------- taps and other events ----------
/** Buttons that work the same on every tab, by their data- attribute. */
const TAPS = {
  tab: go, goto: go,
  taxi: taxiCard,
  phrase: id => showPhrase(state.help, id, state.ctx.stop.country),
  tick(id, b) { // a place: struck through where it stands
    const on = toggleDone(id);
    b.setAttribute('aria-pressed', on);
    b.closest('.place').classList.toggle('done', on);
    if (on) navigator.vibrate?.(15);
    currentView.onDone?.(id, on);
  },
  check(key) { // a to-do or a booking: moves to the ticked ones (saved on this phone only)
    if (toggleDone(key)) navigator.vibrate?.(15);
    render();
  },
  act(what) {
    if (what === 'sim-off') { localStorage.removeItem('sim'); location.replace(location.pathname); }
    if (what === 'auto') { saveSettings({ override: 'auto' }); go(state.tab); }
    if (what === 'retry') location.reload();
  },
};

function wire() {
  $('#cityBtn').onclick = () => { if (state.itin) citySheet(); };
  $('#settingsBtn').onclick = () => { if (state.itin) settingsSheet(); };
  document.addEventListener('click', e => {
    for (const [name, fn] of Object.entries(TAPS)) {
      const b = e.target.closest(`[data-${name}]`);
      if (b) return fn(b.dataset[name], b);
    }
  });
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(fitSign, 100); });
  document.fonts?.ready.then(fitSign);
  setInterval(() => { if (!document.hidden) refresh('onTick'); }, 60000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopGps(); return; }
    refresh('onTick');
    startGps();
    if (Date.now() - checkedAt > 10 * 60000) checkForUpdates(); // the app can stay open for days, so look again
  });
  window.addEventListener('online', checkForUpdates);
}

async function boot() {
  applyTheme();
  if (!VIEWS[state.tab]) state.tab = 'today';
  $('#tabbar').innerHTML = TABS.map(([k, l]) => `<button type="button" class="tab" data-tab="${k}">${esc(l)}</button>`).join('');
  state.sim = trip.readSimulation();
  if (location.search) history.replaceState(history.state, '', location.pathname);
  wire();
  let fromSaved;
  try {
    const data = await loadData();
    fromSaved = data.fromSaved;
    Object.assign(state, { itin: data.itin, places: data.places, help: data.help });
    startGps();
    render();
  } catch (e) {
    console.error(e);
    $('#view').innerHTML = `<section class="block notice">${label('Couldn’t load the trip')}<p>${esc(e.message)}</p>
      <p class="hint">The app needs internet the first time you open it. After that it works offline.</p>
      <button type="button" class="btn primary wide" data-act="retry">Try again</button></section>`;
    state.itin = null;
  }
  syncBack();
  registerSW();
  if (fromSaved) checkForUpdates(); else checkedAt = Date.now();
}

boot();
