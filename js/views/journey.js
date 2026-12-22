// Trip: the whole journey in one place: emergency numbers, route, money, what's still to book, every ticket, hotels.
import { state, app, saveSettings, rateOf, toBook, todoKey, bookKey, transferStatus } from '../state.js';
import { esc, label, statusTag, ticket, linkDomains, shortDate, dateRange, routeLine, gmapsDirections, gmapsSearch, telHref, segmented, tickList, todoRows } from '../ui.js';
import { fmtDate, nextTransfer, travellers } from '../trip.js';

const CURRENCY = { EUR: 'Euro', CHF: 'Swiss franc' };
// Converter state for this session only: the currency you picked and the amount you typed.
const conv = { cur: null, amount: 20 };

// ---------- emergency ----------
/** Numbers as big tappable links, each with what it's for. */
const callRows = list => `<ul class="calls">${list.map(n => `<li><a href="${telHref(n.number)}">${esc(n.number)}</a><span>${esc(n.what)}</span></li>`).join('')}</ul>`;
const sourceLink = (url, checked, what = 'Source') => url ? `<a class="src" href="${esc(url)}" target="_blank" rel="noopener">${esc(what)}, checked ${esc(shortDate(checked))}</a>` : '';

function embassyBlock(e) {
  return `<div class="embassy">
    <h3>${esc(e.name)}</h3>
    ${e.address ? `<p class="addr">${esc(e.address)}</p>` : ''}
    ${e.address_note ? `<p class="small muted">${esc(e.address_note)}</p>` : ''}
    ${callRows(e.phones || [])}
    <p class="links">${e.address ? `<a href="${gmapsSearch({ name: e.name, address: e.address })}" target="_blank" rel="noopener">Directions</a>` : ''}
      ${sourceLink(e.source, e.checked)}${e.source_2 ? sourceLink(e.source_2, e.checked, 'Emergency line: source') : ''}</p>
  </div>`;
}

function countryFold(em, code) {
  const c = em.countries[code];
  return `<details class="fold" data-k="sos-${esc(code)}">
    <summary><span class="f-date">${esc(c.name)}</span><span class="f-route">Emergency numbers and the Pakistan embassy</span></summary>
    ${callRows(c.numbers)}
    ${c.notes?.length ? `<ul class="notes">${c.notes.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <p class="links">${sourceLink(c.source, c.checked)}${c.numbers.filter(n => n.source).map(n => sourceLink(n.source, c.checked, `${n.number}: source`)).join('')}</p>
    ${em.embassies?.[code] ? embassyBlock(em.embassies[code]) : ''}
  </details>`;
}

/** 112 first, then each country's numbers and embassy folded away, starting with the one you're in. */
function emergencyBlock() {
  const em = state.help?.emergency, here = state.ctx.stop.country;
  if (!em?.countries) return '';
  const codes = Object.keys(em.countries).sort((a, b) => (b === here) - (a === here));
  return `<section class="block emergency">
    ${label('Emergency')}
    <a class="btn primary wide sos" href="${telHref(em.all.number)}">Call ${esc(em.all.number)}</a>
    <p class="hint">${esc(em.all.note)}</p>
    ${codes.map(k => countryFold(em, k)).join('')}
  </section>`;
}

// ---------- money ----------
const pkr = () => `PKR ${Math.round((conv.amount || 0) * rateOf(conv.cur)).toLocaleString('en-US')}`;
const currencies = () => Object.keys(state.itin.rates_pkr || {}).filter(k => state.itin.rates_pkr[k] > 0);
const rateLine = () => currencies().map(k => `1 ${k} = PKR ${rateOf(k)}`).join(' · ');
const rateFrom = () => currencies().some(k => state.settings.rates[k]) ? 'Your own rate, saved on this phone' : 'From your budget sheet. Tap to type a newer rate';

function moneyBlock() {
  const codes = currencies();
  if (!codes.length) return '';
  if (!codes.includes(conv.cur)) conv.cur = state.ctx.stop.country === 'CH' && codes.includes('CHF') ? 'CHF' : codes[0];
  return `<section class="block money">
    ${label('Money', 'in Pakistani rupees')}
    <div class="conv">
      ${segmented(codes.map(k => [k, CURRENCY[k] || k]), conv.cur, 'cur', 'Currency')}
      <label class="field"><span id="convLabel">Amount in ${esc(conv.cur)}</span>
        <input id="convAmt" type="number" inputmode="decimal" min="0" step="any" value="${esc(conv.amount)}"></label>
      <p class="conv-out" aria-live="polite"><b id="convOut">${pkr()}</b></p>
    </div>
    <details class="fold rates" data-k="rates"><summary><span class="f-date">Rates</span><span class="f-route" id="rateLine">${esc(rateLine())}</span><span class="f-time" id="rateFrom">${esc(rateFrom())}</span></summary>
      <div class="two">${codes.map(k => `<label class="field"><span>1 ${esc(k)} in PKR</span><input data-rate="${esc(k)}" type="number" inputmode="decimal" min="0" step="any" value="${esc(state.settings.rates[k] || '')}" placeholder="${esc(state.itin.rates_pkr[k])}"></label>`).join('')}</div>
      <p class="hint">Leave a box empty to use the sheet's rate. The food budget on Today uses these rates too. Card and cash rates will be a little different.</p>
    </details>
  </section>`;
}

/** The converter updates in place, so the keyboard stays open while you type. */
function bindMoney(root) {
  const $ = id => root.querySelector(id), input = $('#convAmt');
  if (!input) return;
  const num = el => { const v = parseFloat(String(el.value).replace(',', '.')); return Number.isFinite(v) && v > 0 ? v : 0; };
  input.oninput = () => { conv.amount = num(input); $('#convOut').textContent = pkr(); };
  root.querySelectorAll('[data-cur]').forEach(b => b.onclick = () => {
    conv.cur = b.dataset.cur;
    root.querySelectorAll('[data-cur]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $('#convLabel').textContent = `Amount in ${conv.cur}`;
    $('#convOut').textContent = pkr();
  });
  root.querySelectorAll('[data-rate]').forEach(el => el.oninput = () => {
    saveSettings({ rates: { ...state.settings.rates, [el.dataset.rate]: num(el) } }); // 0 means "use the sheet's rate"
    $('#convOut').textContent = pkr(); $('#rateLine').textContent = rateLine(); $('#rateFrom').textContent = rateFrom();
  });
}

// ---------- bookings, tickets, hotels ----------
function todoBlock() {
  const rows = todoRows(state.itin, state.ctx.date, todoKey), open = rows.filter(r => !state.done.has(r.key)).length;
  return rows.length ? label('Before you fly', open ? `${open} to do` : 'all done') + tickList(rows, state.done, { name: 'todo' }) : '';
}

/** Still to book, soonest first. Ticking one here also marks its train as booked. */
function toBookBlock() {
  const { ctx, done } = state;
  const rows = toBook().map(b => ({
    key: bookKey(b), what: b.what, when: shortDate(b.date), cls: b.date < ctx.date ? 'late' : '',
    notes: [
      b.detail && esc(b.detail),
      b.opens && (b.opens > ctx.date ? `<b>On sale from ${esc(shortDate(b.opens))}</b>` : '<b>Should be on sale now</b>'),
      b.book_on && `Book on ${linkDomains(b.book_on)}`,
    ],
  }));
  const left = rows.filter(r => !done.has(r.key)).length;
  return label('Still to book', String(left)) + tickList(rows, done, { name: 'book', doneLabel: 'Booked by you', none: 'Everything is booked.' });
}

const settledRows = list => `<ol class="timetable bookings">${list.map(b => `<li><time>${esc(shortDate(b.date))}</time>
    <span>${esc(b.what)}${b.detail ? `<small>${esc(b.detail)}</small>` : ''}${b.book_on ? `<small>${linkDomains(b.book_on)}</small>` : ''}</span>
    ${statusTag(b.status)}</li>`).join('')}</ol>`;

function ticketFolds() {
  const { itin, ctx } = state;
  const next = nextTransfer(itin, ctx.date, ctx.hours);
  return itin.transfers.map((t, i) => {
    const first = t.legs?.[0], last = t.legs?.[t.legs.length - 1], status = transferStatus(t);
    return `<details class="fold${t.date < ctx.date ? ' past' : ''}" data-k="ticket-${i}"${t === next ? ' open' : ''}>
      <summary><span class="f-date">${esc(fmtDate(t.date))}</span>
        <span class="f-route">${esc(first?.from || t.from)} → ${esc(last?.to || t.to)}</span>
        <span class="f-time">${esc([first?.dep, last?.arr].filter(Boolean).join('–'))}</span>${statusTag(status)}</summary>
      ${ticket(t, { date: ctx.date, hours: ctx.hours, pax: travellers(itin), status })}
    </details>`;
  }).join('');
}

const hotelRows = itin => itin.stops.filter(s => s.hotel && s.hotel.status !== 'day_stop').map(s => {
  const h = s.hotel;
  return `<article class="place">
    <div class="place-head"><div class="place-title"><h3>${esc(h.name)}</h3>
      <p class="meta">${esc(s.local || s.city)}${h.nights ? ' · ' + esc(h.nights) : ''}</p></div>${statusTag(h.status)}</div>
    ${h.address ? `<p class="reason">${esc(h.address)}</p>` : ''}
    <p class="links">
      ${h.lat || h.maps_query ? `<a href="${gmapsDirections(h)}" target="_blank" rel="noopener">Directions</a>` : ''}
      ${h.phone ? `<a href="${telHref(h.phone)}">Call ${esc(h.phone)}</a>` : ''}
    </p>
  </article>`;
}).join('');

export default {
  render() {
    const { itin, ctx } = state;
    const first = itin.stops[0], last = itin.stops[itin.stops.length - 1];
    const settled = (itin.bookings || []).filter(b => b.status !== 'to_book');
    return `<div class="cols"><div>
      ${emergencyBlock()}
      ${label('Route', esc(dateRange(first.start, last.end)))}
      ${routeLine(itin.stops, { here: ctx.phase === 'during' ? ctx.autoStop?.id : null, date: ctx.date })}
      <p class="hint">Tap a city to look at it. The sign at the top always shows which city you're seeing.</p>
      ${moneyBlock()}
      ${ctx.phase === 'before' ? todoBlock() : ''}
      ${toBookBlock()}
    </div><div>
      ${label('Trains and flights', String(itin.transfers.length))}<div class="folds">${ticketFolds()}</div>
      ${label('Hotels')}<div class="list">${hotelRows(itin)}</div>
      ${label('Booked, paid or on the day', String(settled.length))}${settledRows(settled)}
      <p class="hint">Matches the trip sheet as of ${esc(shortDate(itin.updated))}.</p>
    </div></div>`;
  },

  bind(root) {
    root.querySelectorAll('[data-preview]').forEach(b => b.onclick = () => {
      saveSettings({ override: b.dataset.preview });
      app.go('today');
    });
    bindMoney(root);
  },
  // Don't redraw every minute: it would drop the converter's keyboard.
  // A new city or day, or a train leaving or arriving, still redraws the page (see refresh in app.js).
  onTick: () => true,
  onPos: () => true,
};
