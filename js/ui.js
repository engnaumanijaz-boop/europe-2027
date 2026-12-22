// Shared UI pieces: escaping, tags, place rows, tickets, tick lists, sheets and toasts. Look and rules: DESIGN.md.
import { distanceKm, fmtDistance } from './geo.js';
import { fmtDate, toHours, legNow, daysBetween } from './trip.js';
import { openLayer, dropLayer } from './back.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CAT = { food: 'Food', sight: 'Sight', romantic: 'Romantic', photo: 'Photo', mosque: 'Mosque' };
export const HALAL = {
  fully_halal: 'Fully halal',
  halal_options: 'Halal options',
  safe_backup: 'Veg or seafood: OK for us',
  unverified: 'Halal not verified',
  ask: 'Not confirmed: ask',
};
export const HALAL_RANK = { fully_halal: 0, halal_options: 1, safe_backup: 2, unverified: 3, ask: 4 };
const HALAL_TONE = { fully_halal: 'ok', halal_options: 'ok', safe_backup: 'calm', unverified: 'quiet', ask: 'warn' };

// Bookings, transfers and hotels share one set of statuses. The label carries the meaning.
const STATUS = {
  booked: ['Booked', 'ok'], paid: ['Paid', 'ok'], to_book: ['To book', 'warn'], on_the_day: ['Buy on the day', 'calm'],
  no_booking: ['No booking needed', 'quiet'], day_stop: ['Day stop', 'calm'], placeholder: ['Not booked yet', 'warn'],
};
const MODE = { train: 'Train', flight: 'Flight', bus: 'Bus', boat: 'Boat' };

export const shortDate = d => fmtDate(d, { day: 'numeric', month: 'short' });
/** "27–30 Jan", "30 Jan – 1 Feb" or "30 Jan". */
export function dateRange(a, b) {
  if (a === b) return shortDate(a);
  return a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)}–${shortDate(b)}` : `${shortDate(a)} – ${shortDate(b)}`;
}

/** The trip as a vertical line of stops. Each stop is a button carrying data-<attr>="<stop id>". */
export function routeLine(stops, { here = null, date = '', attr = 'preview', selected } = {}) {
  const hereIdx = stops.findIndex(s => s.id === here);
  return `<ol class="routeline">${stops.map((s, i) => {
    const n = daysBetween(s.start, s.end);
    const when = n ? `${dateRange(s.start, s.end)} · ${n} night${n > 1 ? 's' : ''}` : `${shortDate(s.start)} · day stop`;
    // Past: its last day is behind us, or it's today and we've already moved on to a later stop.
    const past = s.end < date || (s.end === date && hereIdx > i);
    const cls = s.id === here ? 'here' : past ? 'past' : '';
    const hotel = s.hotel && s.hotel.status !== 'day_stop' ? s.hotel.name : '';
    return `<li${cls ? ` class="${cls}"` : ''}><button type="button" data-${attr}="${esc(s.id)}"${selected !== undefined ? ` aria-pressed="${s.id === selected}"` : ''}>
      <span class="rl-name"><b>${esc(s.local || s.city)}</b>${s.local && s.local !== s.city ? `<span>${esc(s.city)}</span>` : ''}</span>
      <span class="rl-when">${esc(when)}${s.id === here ? ' · you are here' : ''}</span>
      ${hotel ? `<span class="rl-hotel">${esc(hotel)}</span>` : ''}
    </button></li>`;
  }).join('')}</ol>`;
}

const tag = (text, tone = '') => `<span class="tag${tone ? ' t-' + tone : ''}">${esc(text)}</span>`;
export function statusTag(status) { const s = STATUS[status]; return s ? tag(s[0], s[1]) : ''; }
function halalTag(p) {
  const s = p.halal?.status;
  if (!s || s === 'not_applicable') return '';
  return tag(HALAL[s] || s, HALAL_TONE[s]);
}

/**
 * A list you can tick off (to-dos, bookings). Ticked rows fold away under `doneLabel`; tap again to bring one back.
 * rows: [{ key, what, when, notes: [html], cls }]. The taps are handled in app.js.
 */
export function tickList(rows, done, { name, doneLabel = 'Done', none = 'All done.' }) {
  const draw = on => rows.filter(r => done.has(r.key) === on).map(r => `<li class="${on ? 'done' : r.cls || ''}"><time>${esc(r.when || '')}</time>
      <span>${esc(r.what)}${on ? '' : (r.notes || []).filter(Boolean).map(n => `<small>${n}</small>`).join('')}</span>
      <button type="button" class="tick" data-check="${esc(r.key)}" aria-pressed="${on}" aria-label="${on ? 'Not done yet' : 'Done'}: ${esc(r.what)}"></button></li>`);
  const open = draw(false), ticked = draw(true);
  return (open.length ? `<ol class="timetable todos">${open.join('')}</ol>` : `<p class="empty">${esc(none)}</p>`) +
    (ticked.length ? `<details class="fold todo-done" data-k="${name}-done"><summary><span class="f-date">${esc(doneLabel)}</span><span class="f-route">${ticked.length} ticked off</span><span class="f-time">Tap a tick to bring one back</span></summary>
        <ol class="timetable todos">${ticked.join('')}</ol></details>` : '');
}

/** The to-dos as rows for tickList, soonest first. */
export function todoRows(itin, date, keyOf) {
  return [...(itin.todo || [])].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).map(t => {
    const late = t.due && t.due < date;
    return {
      key: keyOf(t), what: t.what, notes: [t.note && esc(t.note)],
      when: !t.due ? '' : late ? 'Overdue' : 'By ' + shortDate(t.due),
      cls: late ? 'late' : t.due && daysBetween(date, t.due) <= 14 ? 'soon' : '',
    };
  });
}

/** Section label: small capitals, with an optional note on the right (pass it escaped). */
export function label(text, aside = '') {
  return `<h2 class="label"><span>${esc(text)}</span>${aside ? `<small>${aside}</small>` : ''}</h2>`;
}

/** Label/value rows. Empty values are skipped. */
export function details(rows) {
  const r = rows.filter(([, v]) => v);
  return r.length ? `<dl class="details">${r.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '';
}

/** Turns "trenitalia.com or italotreno.it" into links. */
export const linkDomains = text => esc(text).replace(/\b((?:[a-z0-9-]+\.)+(?:com|it|ch|fr|va|org|net))\b/gi,
  d => `<a href="https://${d}" target="_blank" rel="noopener">${d}</a>`);

export const gmapsSearch = p => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
  p.live ? `${p.lat},${p.lng}` : p.maps_query || [p.name, p.address].filter(Boolean).join(', '))}`;
/** Google Maps search for a kind of place: around you if you're in this city, else around the stop's hotel or centre. */
export const gmapsNear = (what, stop, you) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
  you ? what : `${what} near ${stop.hotel?.address || stop.city}`)}`;
const gmapsWalk = p => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=walking`;
/** Hotel directions: by name when the pin is approximate (maps_query), else by coordinates. */
export const gmapsDirections = h => `https://www.google.com/maps/dir/?api=1&destination=${h.maps_query ? encodeURIComponent(h.maps_query) : `${h.lat},${h.lng}`}`;
export const telHref = phone => 'tel:' + String(phone).replace(/[^\d+]/g, '');

/** A tappable segmented control. items: [[value, label]] */
export function segmented(items, active, attr, aria = '', cls = '') {
  return `<div class="seg${cls ? ' ' + cls : ''}" role="group"${aria ? ` aria-label="${esc(aria)}"` : ''}>${items.map(([v, l]) =>
    `<button type="button" data-${attr}="${esc(v)}" aria-pressed="${String(v) === String(active)}">${esc(l)}</button>`).join('')}</div>`;
}

// Distances carry their coordinates, so they can be refreshed as you walk without redrawing the list.
const distance = (from, p) => from?.you || from?.show ? `<span class="dist" data-lat="${p.lat}" data-lng="${p.lng}">${esc(fmtDistance(distanceKm(from, p)))}</span>` : '';

/**
 * Call when GPS moves, with the point a list was drawn from and the point now. Refreshes the distances in place.
 * Returns false when the list is worth sorting again: GPS has just found (or lost) this city, or you've walked
 * 250 m and are at the top of the page. Never while you're reading further down.
 */
export function followMe(drawn, now) {
  if (!drawn || drawn.you !== now.you) return false;
  if (!now.you) return true;
  if (distanceKm(drawn, now) > 0.25 && window.scrollY < 200) return false;
  document.querySelectorAll('.dist').forEach(el => { el.textContent = fmtDistance(distanceKm(now, { lat: +el.dataset.lat, lng: +el.dataset.lng })); });
  return true;
}

/** A curated place as a list row. from: a point from measureFrom(); distances show when it's you. */
export function placeRow(p, { from, done, tick = false } = {}) {
  const isDone = !!done?.has(p.id);
  const meta = [esc(CAT[p.category] || p.category), esc(p.price), distance(from, p)].filter(Boolean).join(' · ');
  const halal = halalTag(p);
  return `<article class="place${isDone ? ' done' : ''}">
    <div class="place-head">
      ${tick ? `<button type="button" class="tick" data-tick="${esc(p.id)}" aria-pressed="${isDone}" aria-label="Been here: ${esc(p.name)}"></button>` : ''}
      <div class="place-title">
        <h3>${esc(p.name)}</h3>
        <p class="meta">${p.pick ? '<span class="pick">Our pick</span>' : ''}${meta}</p>
      </div>
    </div>
    ${halal ? `<p class="halal-line">${halal}</p>` : ''}
    ${p.reason ? `<p class="reason">${esc(p.reason)}</p>` : ''}
    ${details([['Cost', p.cost], ['Best time', p.best_time], ['Heads-up', p.opening], ['Halal', p.halal?.note]])}
    <p class="links">
      <a href="${gmapsSearch(p)}" target="_blank" rel="noopener">Map</a>
      <a href="${gmapsWalk(p)}" target="_blank" rel="noopener">Walk there</a>
      ${p.source ? `<a class="src" href="${esc(p.source)}" target="_blank" rel="noopener">Source${p.last_verified ? ', checked ' + esc(shortDate(p.last_verified)) : ''}</a>` : ''}
    </p>
  </article>`;
}

/** A live OpenStreetMap result as a list row, always with its distance. */
export function liveRow(p, from) {
  const tier = p.tier === 'tagged' ? tag('Tagged halal on OSM', 'ok') : p.tier === 'ask' ? tag(HALAL.ask, 'warn') : '';
  const meta = ['Live, OpenStreetMap', esc(p.cuisine), distance({ ...from, show: true }, p)].filter(Boolean).join(' · ');
  return `<article class="place live">
    <div class="place-head"><div class="place-title"><h3>${esc(p.name)}</h3><p class="meta">${meta}</p></div></div>
    ${tier ? `<p class="halal-line">${tier}</p>` : ''}
    ${details([['Address', p.address], ['Hours (OSM)', p.hours]])}
    <p class="links">
      <a href="${gmapsSearch(p)}" target="_blank" rel="noopener">Map</a>
      <a href="${gmapsWalk(p)}" target="_blank" rel="noopener">Walk there</a>
    </p>
  </article>`;
}

/**
 * A transfer as a ticket: stations with times, the train for each leg, changes, status,
 * and where to book. On the day it marks where you are on the journey.
 */
export function ticket(t, { date, hours, pax = '', status = t.status } = {}) {
  const legs = t.legs?.length ? t.legs : [{ dep: t.time || '', from: t.from, arr: '', to: t.to }];
  let live = t.date === date ? legNow(t, hours) : null;
  // A leg with no departure time (the flight in) can't be placed: don't claim "on board".
  if (live?.kind === 'onboard' && toHours(legs[live.index].dep) == null) live = null;
  const stations = [{ name: legs[0].from, dep: legs[0].dep }];
  legs.forEach((l, i) => stations.push({ name: l.to, arr: l.arr, dep: legs[i + 1]?.dep || '' }));

  let route = '';
  stations.forEach((s, i) => {
    const middle = i > 0 && i < stations.length - 1;
    const wait = middle ? Math.round((toHours(s.dep) - toHours(s.arr)) * 60) : 0;
    const here = live && ((live.kind === 'before' && i === 0) || (live.kind === 'change' && live.index === i) ||
      (live.kind === 'arrived' && i === stations.length - 1));
    const note = here ? (live.kind === 'change' ? 'Change here' : live.kind === 'before' ? 'Leaves from here' : 'Arrived') : (middle && wait > 0 ? `Change · ${wait} min` : '');
    route += `<li class="stn${here ? ' now' : ''}"><span class="t">${[s.arr, s.dep].filter(Boolean).map(esc).join('<br>')}</span>
      <span class="n"><b>${esc(s.name)}</b>${note ? `<small>${esc(note)}</small>` : ''}</span></li>`;
    if (i < legs.length) {
      const on = live?.kind === 'onboard' && live.index === i;
      route += `<li class="run${on ? ' now' : ''}"><span class="t"></span><span class="n">${esc(legs[i].train || MODE[t.mode] || '')}${on ? ' · on board' : ''}</span></li>`;
    }
  });

  const when = t.date === date ? 'Today' : fmtDate(t.date, { weekday: 'short', day: 'numeric', month: 'short' });
  return `<article class="ticket">
    <div class="ticket-head"><span>${esc(MODE[t.mode] || 'Transfer')} · ${esc(when)}</span>${statusTag(status)}</div>
    ${t.title ? `<h3 class="ticket-title">${esc(t.title)}</h3>` : ''}
    <ol class="route">${route}</ol>
    <div class="perf" aria-hidden="true"></div>
    <div class="ticket-foot">
      ${t.alt ? `<p><span class="k">Alternative</span> ${esc(t.alt)}</p>` : ''}
      ${t.book_on ? `<p><span class="k">${status === 'booked' || status === 'paid' ? 'Booked on' : 'Book on'}</span> ${linkDomains(t.book_on)}</p>` : ''}
      ${t.note ? `<p class="note">${esc(t.note)}</p>` : ''}
      ${pax ? `<p class="pax"><span class="k">Passengers</span> ${esc(pax)}</p>` : ''}
    </div>
  </article>`;
}

const sheetEl = () => document.getElementById('sheet');
export function openSheet(html, onClick) {
  const el = sheetEl();
  el.innerHTML = `<div class="panel" role="dialog" aria-modal="true">${html}</div>`;
  el.hidden = false;
  el.onclick = e => {
    if (e.target === el || e.target.closest('[data-close]')) return closeSheet();
    onClick?.(e);
  };
  openLayer(closeSheet);
}
export function closeSheet() { const el = sheetEl(); el.hidden = true; el.innerHTML = ''; dropLayer(closeSheet); }

/** Full-screen card to hold up to someone (taxi driver, waiter): big text, screen kept awake. */
export async function showFull(html) {
  const el = document.createElement('div');
  el.className = 'taxi';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `${html}<button type="button" class="btn">Close</button>`;
  document.body.appendChild(el);
  const btn = el.querySelector('button.btn');
  // Close must work straight away, even if the phone is slow to grant (or never grants) the wake lock.
  let lock = null, closed = false;
  const close = () => { closed = true; lock?.release?.(); el.remove(); dropLayer(close); };
  btn.onclick = close;
  btn.focus();
  openLayer(close);
  try { lock = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
  if (closed) lock?.release?.();
}

/** The phrases of one group (food, prayer) in the stop's language, folded away until needed. */
export function phraseBlock(help, group, country) {
  const lang = help?.languages?.[country];
  const list = (help?.phrases?.[group] || []).map((p, i) => ({ p, i })).filter(({ p }) => lang && p[lang.code]);
  if (!list.length) return '';
  return `<details class="fold phrasebook" data-k="phrases">
    <summary><span class="f-date">Phrases</span><span class="f-route">Say it in ${esc(lang.name)}</span><span class="f-time">Tap one to show it full screen</span></summary>
    <ul class="phrases">${list.map(({ p, i }) => `<li><button type="button" data-phrase="${esc(group)}:${i}">
      <b lang="${esc(lang.code)}">${esc(p[lang.code])}</b><span>${esc(p.en)}</span></button></li>`).join('')}</ul>
  </details>`;
}

/** Shows one phrase big, in the local language. id: "food:0", from a phraseBlock button. */
export function showPhrase(help, id, country) {
  const lang = help?.languages?.[country], [group, i] = id.split(':');
  const p = help?.phrases?.[group]?.[+i];
  if (p && lang) showFull(`<p class="ask">${esc(lang.name)}</p><p class="say" lang="${esc(lang.code)}">${esc(p[lang.code])}</p><p class="en">${esc(p.en)}</p>`);
}

let toastTimer;
export function toast(msg, action) {
  const el = document.getElementById('toast');
  if (!action && !el.hidden && el.querySelector('button')) return; // don't cover a button you may want to press
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  el.hidden = false;
  if (action) el.querySelector('button').onclick = () => { el.hidden = true; action.fn(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, action ? 15000 : 3500);
}
