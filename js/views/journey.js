// Trip: the whole journey in one place: route, emergency numbers, money, what's still to book, every ticket, hotels.
import { esc, label, statusTag, ticket, linkDomains, shortDate, dateRange, routeLine, gmapsDirections, gmapsSearch, telHref, segmented } from '../ui.js';
import { fmtDate, nextTransfer } from '../trip.js';
import { saveSettings, go } from '../app.js';

const pax = itin => (itin.travellers || []).join(' & ');
const CURRENCY = { EUR: 'Euro', CHF: 'Swiss franc' };
// Converter state for this session only: the currency you picked and the amount you typed.
let conv = { cur: null, amount: 20 };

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

function countryBlock(em, code) {
  const c = em.countries[code];
  if (!c) return '';
  return `${callRows(c.numbers)}
    ${c.notes?.length ? `<ul class="notes">${c.notes.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <p class="links">${sourceLink(c.source, c.checked)}${c.numbers.filter(n => n.source).map(n => sourceLink(n.source, c.checked, `${n.number}: source`)).join('')}</p>
    ${em.embassies?.[code] ? embassyBlock(em.embassies[code]) : ''}`;
}

/** 112 first, then this country's numbers and embassy; the other countries folded underneath. */
function emergencyBlock(state) {
  const em = state.help?.emergency;
  if (!em?.countries) return '';
  const here = em.countries[state.ctx.stop.country] ? state.ctx.stop.country : Object.keys(em.countries)[0];
  const others = Object.keys(em.countries).filter(k => k !== here);
  return `<section class="block emergency">
    ${label('Emergency', esc(em.countries[here].name))}
    <a class="btn primary wide sos" href="${telHref(em.all.number)}">Call ${esc(em.all.number)}</a>
    <p class="hint">${esc(em.all.note)}</p>
    ${countryBlock(em, here)}
    ${others.length ? `<details class="fold">
      <summary><span class="f-date">Also on this trip</span><span class="f-route">${others.map(k => esc(em.countries[k].name)).join(' and ')}</span></summary>
      ${others.map(k => `<h3 class="country">${esc(em.countries[k].name)}</h3>${countryBlock(em, k)}`).join('')}
    </details>` : ''}
  </section>`;
}

const pkr = (amount, rate) => `PKR ${Math.round(amount * rate).toLocaleString('en-US')}`;

function moneyBlock(state) {
  const rates = state.itin.rates_pkr || {};
  const codes = Object.keys(rates).filter(k => rates[k] > 0);
  if (!codes.length) return '';
  if (!codes.includes(conv.cur)) conv.cur = state.ctx.stop.country === 'CH' && rates.CHF ? 'CHF' : codes[0];
  return `<section class="block money">
    ${label('Money', 'in Pakistani rupees')}
    <div class="conv">
      ${segmented(codes.map(k => [k, CURRENCY[k] || k]), conv.cur, 'cur', 'Currency')}
      <label class="field"><span id="convLabel">Amount in ${esc(conv.cur)}</span>
        <input id="convAmt" type="number" inputmode="decimal" min="0" step="any" value="${esc(conv.amount)}"></label>
      <p class="conv-out" aria-live="polite"><b id="convOut">${pkr(conv.amount || 0, rates[conv.cur])}</b></p>
    </div>
    <p class="hint">${codes.map(k => `1 ${esc(k)} = PKR ${esc(rates[k])}`).join(' · ')}, the rates in your budget sheet. Card and cash rates will be a little different. To change them, edit rates_pkr in data/itinerary.json.</p>
  </section>`;
}

function bookingRows(list) {
  if (!list.length) return '<p class="empty">Nothing here.</p>';
  return `<ol class="timetable bookings">${list.map(b => `<li><time>${esc(shortDate(b.date))}</time>
    <span>${esc(b.what)}${b.detail ? `<small>${esc(b.detail)}</small>` : ''}${b.book_on ? `<small>${b.status === 'to_book' ? 'Book on ' : ''}${linkDomains(b.book_on)}</small>` : ''}</span>
    ${statusTag(b.status)}</li>`).join('')}</ol>`;
}

function todoRows(itin, date) {
  const todos = [...(itin.todo || [])].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  return `<ol class="timetable">${todos.map(t => {
    const late = t.due && t.due < date;
    return `<li class="${late ? 'late' : ''}"><time>${t.due ? (late ? 'Overdue' : 'By ' + esc(shortDate(t.due))) : ''}</time>
      <span>${esc(t.what)}${t.note ? `<small>${esc(t.note)}</small>` : ''}</span></li>`;
  }).join('')}</ol>`;
}

function ticketFolds(state) {
  const { itin, ctx } = state;
  const next = nextTransfer(itin, ctx.date, ctx.hours);
  return itin.transfers.map(t => {
    const legs = t.legs || [];
    const first = legs[0], last = legs[legs.length - 1];
    const times = [first?.dep, last?.arr].filter(Boolean).join('–');
    return `<details class="fold${t.date < ctx.date ? ' past' : ''}"${t === next ? ' open' : ''}>
      <summary><span class="f-date">${esc(fmtDate(t.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</span>
        <span class="f-route">${esc(first?.from || t.from)} → ${esc(last?.to || t.to)}</span>
        <span class="f-time">${esc(times)}</span>${statusTag(t.status)}</summary>
      ${ticket(t, { date: ctx.date, hours: ctx.hours, pax: pax(itin) })}
    </details>`;
  }).join('');
}

function hotelRows(itin) {
  return itin.stops.filter(s => s.hotel && s.hotel.status !== 'day_stop').map(s => {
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
}

export default {
  render(state) {
    const { itin, ctx } = state;
    const first = itin.stops[0], last = itin.stops[itin.stops.length - 1];
    const toBook = (itin.bookings || []).filter(b => b.status === 'to_book');
    const settled = (itin.bookings || []).filter(b => b.status !== 'to_book');
    return `${label('Route', esc(dateRange(first.start, last.end)))}
      ${routeLine(itin.stops, { here: ctx.phase === 'during' ? ctx.autoStop?.id : null, date: ctx.date })}
      <p class="hint">Tap a city to look at it. The sign at the top always shows which city you're seeing.</p>
      ${emergencyBlock(state)}
      ${moneyBlock(state)}
      ${ctx.phase === 'before' && itin.todo?.length ? label('Before you fly', String(itin.todo.length)) + todoRows(itin, ctx.date) : ''}
      ${label('Still to book', String(toBook.length))}${bookingRows(toBook)}
      ${label('Trains and flights', String(itin.transfers.length))}<div class="folds">${ticketFolds(state)}</div>
      ${label('Hotels')}<div class="list">${hotelRows(itin)}</div>
      ${label('Booked, paid or on the day', String(settled.length))}${bookingRows(settled)}
      <p class="hint">Copied from the trip sheet on ${esc(shortDate(itin.updated))}. To change anything here, edit data/itinerary.json.</p>`;
  },

  bind(root, state) {
    root.querySelectorAll('[data-preview]').forEach(b => b.onclick = () => {
      saveSettings({ override: b.dataset.preview });
      go('today');
    });
    // Converter: update in place, so the keyboard stays open while you type.
    const rates = state.itin.rates_pkr || {};
    const input = root.querySelector('#convAmt'), out = root.querySelector('#convOut');
    if (!input) return;
    const update = () => {
      const v = parseFloat(String(input.value).replace(',', '.'));
      conv.amount = Number.isFinite(v) && v >= 0 ? v : 0;
      out.textContent = pkr(conv.amount, rates[conv.cur]);
    };
    input.oninput = update;
    root.querySelectorAll('[data-cur]').forEach(b => b.onclick = () => {
      conv.cur = b.dataset.cur;
      root.querySelectorAll('[data-cur]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      root.querySelector('#convLabel').textContent = `Amount in ${conv.cur}`;
      update();
    });
  },
  // Don't rebuild every minute: it would close open folds and drop the converter's keyboard.
  // Changes of city, date or en-route state still rebuild the page (see refresh in app.js).
  onTick() { return true; },
  onPos() { return true; },
};
