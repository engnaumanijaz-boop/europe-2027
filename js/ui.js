// Shared UI pieces: escaping, tags, place rows, tickets, sheets and toasts. Look and rules: DESIGN.md.
import { distanceKm, fmtDistance } from './geo.js';
import { fmtDate, toHours, legNow, daysBetween } from './trip.js';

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
export const STATUS = {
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

export function tag(text, tone = '') { return `<span class="tag${tone ? ' t-' + tone : ''}">${esc(text)}</span>`; }
export function statusTag(status) { const s = STATUS[status]; return s ? tag(s[0], s[1]) : ''; }
export function halalTag(p) {
  const s = p.halal?.status;
  if (!s || s === 'not_applicable') return '';
  return tag(HALAL[s] || s, HALAL_TONE[s]);
}

/** Where a to-do's tick is saved. Give an item an "id" in itinerary.json so the tick survives rewording. */
export const todoKey = t => 'todo:' + (t.id || t.what);

/** "Before you fly": open items with a tick; ticked items fold away under "Done" (tap again to undo). */
export function todoList(itin, date, done) {
  const all = [...(itin.todo || [])].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const open = all.filter(t => !done.has(todoKey(t))), closed = all.filter(t => done.has(todoKey(t)));
  const row = (t, isDone) => {
    const late = !isDone && t.due && t.due < date;
    const soon = !isDone && t.due && !late && daysBetween(date, t.due) <= 14;
    const when = t.due ? (isDone ? shortDate(t.due) : late ? 'Overdue' : 'By ' + shortDate(t.due)) : '';
    return `<li class="${[late && 'late', soon && 'soon', isDone && 'done'].filter(Boolean).join(' ')}"><time>${esc(when)}</time>
      <span>${esc(t.what)}${t.note && !isDone ? `<small>${esc(t.note)}</small>` : ''}</span>
      <button type="button" class="tick" data-todo="${esc(todoKey(t))}" aria-pressed="${isDone}" aria-label="${isDone ? 'Not done yet' : 'Done'}: ${esc(t.what)}"></button></li>`;
  };
  return {
    open: open.length,
    html: `${open.length ? `<ol class="timetable todos">${open.map(t => row(t, false)).join('')}</ol>` : '<p class="empty">All done.</p>'}
      ${closed.length ? `<details class="fold todo-done"><summary><span class="f-date">Done</span><span class="f-route">${closed.length} ticked off</span><span class="f-time">Tap a tick to bring one back</span></summary>
        <ol class="timetable todos">${closed.map(t => row(t, true)).join('')}</ol></details>` : ''}`,
  };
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
export const gmapsWalk = p => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=walking`;
/** Hotel directions: by name when the pin is approximate (maps_query), else by coordinates. */
export const gmapsDirections = h => `https://www.google.com/maps/dir/?api=1&destination=${h.maps_query ? encodeURIComponent(h.maps_query) : `${h.lat},${h.lng}`}`;
export const telHref = phone => 'tel:' + String(phone).replace(/[^\d+]/g, '');

/** A tappable segmented control. items: [[value, label]] */
export function segmented(items, active, attr, aria = '') {
  return `<div class="seg" role="group"${aria ? ` aria-label="${esc(aria)}"` : ''}>${items.map(([v, l]) =>
    `<button type="button" data-${attr}="${esc(v)}" aria-pressed="${String(v) === String(active)}">${esc(l)}</button>`).join('')}</div>`;
}

/** A curated place as a list row. opts: { pos, done:Set, tick } */
export function placeRow(p, { pos, done, tick = false } = {}) {
  const isDone = !!done?.has(p.id);
  const meta = [CAT[p.category] || p.category, p.price, pos ? fmtDistance(distanceKm(pos, p)) : ''].filter(Boolean).map(esc).join(' · ');
  const halal = halalTag(p);
  return `<article class="place${isDone ? ' done' : ''}" data-id="${esc(p.id)}">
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

/** A live OpenStreetMap result as a list row. */
export function liveRow(p, pos) {
  const tier = p.tier === 'tagged' ? tag('Tagged halal on OSM', 'ok') : p.tier === 'ask' ? tag(HALAL.ask, 'warn') : '';
  const meta = ['Live, OpenStreetMap', p.cuisine, pos ? fmtDistance(distanceKm(pos, p)) : ''].filter(Boolean).map(esc).join(' · ');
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
export function ticket(t, { date, hours, pax = '' } = {}) {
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
    <div class="ticket-head"><span>${esc(MODE[t.mode] || 'Transfer')} · ${esc(when)}</span>${statusTag(t.status)}</div>
    ${t.title ? `<h3 class="ticket-title">${esc(t.title)}</h3>` : ''}
    <ol class="route">${route}</ol>
    <div class="perf" aria-hidden="true"></div>
    <div class="ticket-foot">
      ${t.alt ? `<p><span class="k">Alternative</span> ${esc(t.alt)}</p>` : ''}
      ${t.book_on ? `<p><span class="k">${t.status === 'booked' || t.status === 'paid' ? 'Booked on' : 'Book on'}</span> ${linkDomains(t.book_on)}</p>` : ''}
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
}
export function closeSheet() { const el = sheetEl(); el.hidden = true; el.innerHTML = ''; }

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
  btn.onclick = () => { closed = true; lock?.release?.(); el.remove(); };
  btn.focus();
  try { lock = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
  if (closed) lock?.release?.();
}

/** The phrases of one group (food, prayer) in the stop's language, folded away until needed. */
export function phraseBlock(help, group, country, { open = false } = {}) {
  const lang = help?.languages?.[country];
  const list = (help?.phrases?.[group] || []).map((p, i) => ({ p, i })).filter(({ p }) => lang && p[lang.code]);
  if (!list.length) return '';
  return `<details class="fold phrasebook"${open ? ' open' : ''}>
    <summary><span class="f-date">Phrases</span><span class="f-route">Say it in ${esc(lang.name)}</span><span class="f-time">Tap one to show it full screen</span></summary>
    <ul class="phrases">${list.map(({ p, i }) => `<li><button type="button" data-phrase="${esc(group)}:${i}">
      <b lang="${esc(lang.code)}">${esc(p[lang.code])}</b><span>${esc(p.en)}</span></button></li>`).join('')}</ul>
  </details>`;
}

/** Wires the buttons from phraseBlock: tap shows the phrase big, in the local language. */
export function bindPhrases(root, help, country) {
  const lang = help?.languages?.[country];
  root.querySelectorAll('[data-phrase]').forEach(b => b.onclick = () => {
    const [group, i] = b.dataset.phrase.split(':');
    const p = help.phrases[group]?.[+i];
    if (!p || !lang) return;
    showFull(`<p class="ask">${esc(lang.name)}</p><p class="say" lang="${esc(lang.code)}">${esc(p[lang.code])}</p><p class="en">${esc(p.en)}</p>`);
  });
}

let toastTimer;
export function toast(msg, action) {
  const el = document.getElementById('toast');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  el.hidden = false;
  if (action) el.querySelector('button').onclick = () => { el.hidden = true; action.fn(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, action ? 15000 : 3500);
}
