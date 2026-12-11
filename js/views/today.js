// Today: the journey under way, today's plan, the next prayer, and where we sleep.
import { esc, label, details, statusTag, ticket, gmapsDirections, telHref, shortDate, showFull } from '../ui.js';
import { fmtDate, nextTransfer, stopById, toHours, daysBetween } from '../trip.js';
import { prayerTimes, sunTimes, fmtHours, NAMES, LABELS } from '../prayer.js';
import { distanceKm } from '../geo.js';
import { placesFor } from '../app.js';

const TAXI_PHRASE = {
  IT: 'Per favore, ci porti a questo indirizzo:',
  CH: 'Bitte bringen Sie uns zu dieser Adresse:',
  FR: 'Pouvez-vous nous emmener à cette adresse, s’il vous plaît ?',
};

/** Prayer position: GPS if we're inside this stop, else the hotel or centre. */
export function prayerPos(state) {
  const s = state.ctx.stop;
  const base = s.hotel?.lat ? { lat: s.hotel.lat, lng: s.hotel.lng } : { lat: s.center[0], lng: s.center[1] };
  if (state.pos && distanceKm(state.pos, base) < s.radius_km) return state.pos;
  return base;
}

export function nextPrayer(state) {
  const { date, hours, stop } = state.ctx;
  const t = prayerTimes(date, prayerPos(state), stop.tz, state.settings);
  const name = NAMES.filter(n => n !== 'sunrise').find(n => t[n] > hours);
  return name ? { name, at: t[name], inMin: Math.round((t[name] - hours) * 60), times: t } : { name: 'fajr', tomorrow: true, times: t };
}

const isJummah = state => (state.itin.jummah || []).includes(state.ctx.date);
const pax = itin => (itin.travellers || []).join(' & ');
const dayLabel = d => fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' });

/** "€70 (about PKR 21,000)", using the rates from the itinerary. */
export function money(amount, cur, itin) {
  const shown = cur === 'EUR' ? `€${amount}` : `${cur} ${amount}`;
  const rate = itin.rates_pkr?.[cur];
  return rate ? `${shown} (about PKR ${(Math.round(amount * rate / 100) * 100).toLocaleString('en-US')})` : shown;
}

function tripTicket(state) {
  const { itin, ctx } = state;
  const first = itin.stops[0], last = itin.stops[itin.stops.length - 1];
  const middle = itin.stops.slice(1, -1);
  const days = daysBetween(first.start, last.end) + 1;
  return `<article class="ticket trip-ticket">
    <div class="tt-main">
      <div class="ticket-head"><span>Honeymoon · ${days} days</span></div>
      <p class="tt-route"><b>${esc(first.local || first.city)}</b><i aria-hidden="true">${middle.map(() => '<s></s>').join('')}</i><b>${esc(last.local || last.city)}</b></p>
      <p class="tt-dates">${esc(fmtDate(first.start, { day: 'numeric', month: 'short' }))} – ${esc(fmtDate(last.end, { day: 'numeric', month: 'short', year: 'numeric' }))}${itin.arrival?.time ? `<span>Lands ${esc(itin.arrival.time)}${itin.arrival.airport ? ` · ${esc(itin.arrival.airport)}` : ''}</span>` : ''}</p>
      <p class="pax"><span class="k">Passengers</span> ${esc(pax(itin))}</p>
    </div>
    <div class="tt-stub"><b>${ctx.daysToGo}</b><span>${ctx.daysToGo === 1 ? 'day' : 'days'} to go</span></div>
  </article>`;
}

function dueBlock(state) {
  const { itin, ctx } = state;
  const todos = [...(itin.todo || [])].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const toBook = (itin.bookings || []).filter(b => b.status === 'to_book');
  if (!todos.length && !toBook.length) return '';
  const rows = todos.map(t => {
    const late = t.due && t.due < ctx.date;
    const soon = t.due && !late && daysBetween(ctx.date, t.due) <= 14;
    return `<li class="${late ? 'late' : soon ? 'soon' : ''}"><time>${t.due ? (late ? 'Overdue' : 'By ' + esc(shortDate(t.due))) : ''}</time>
      <span>${esc(t.what)}${t.note ? `<small>${esc(t.note)}</small>` : ''}</span></li>`;
  }).join('');
  return `<section class="block">
    ${label('Before you fly', `${todos.length} to do`)}
    <ol class="timetable">${rows}</ol>
    ${toBook.length ? `<button type="button" class="row-link" data-goto="trip"><span>Still to book</span><b>${toBook.length}</b><span class="go">See all in Trip</span></button>` : ''}
  </section>`;
}

function prayerRow(state) {
  const np = nextPrayer(state);
  const name = np.name === 'dhuhr' && isJummah(state) ? 'Jummah' : LABELS[np.name];
  const when = np.tomorrow ? 'tomorrow' : np.inMin < 60 ? `in ${np.inMin} min` : `in ${Math.floor(np.inMin / 60)} h ${np.inMin % 60} min`;
  const at = fmtHours(np.tomorrow ? np.times.fajr : np.at);
  return `<button type="button" class="board board-row" data-goto="prayer" aria-label="Next prayer: ${esc(name)} at ${esc(at)}, ${esc(when)}. Open prayer times.">
    <span class="b-k">Next prayer</span><span class="b-name">${esc(name)}</span><span class="b-time">${esc(at)}</span><span class="b-in">${esc(when)}</span>
  </button>`;
}

function planBlock(state) {
  const { ctx, itin } = state;
  const items = (itin.days?.[ctx.date] || []).map(s => {
    const m = /^(\d{1,2}:\d{2})\s+(.*)$/.exec(s);
    return m ? { time: m[1], text: m[2], h: toHours(m[1]) } : { time: '', text: s, h: null };
  });
  const next = items.findIndex(x => x.h != null && x.h >= ctx.hours - 0.25);
  const budget = itin.food_budget?.days?.[ctx.date];
  const rows = items.map((x, i) => {
    const cls = i === next ? 'next' : x.h != null && x.h < ctx.hours - 0.25 ? 'past' : '';
    return `<li class="${cls}"><time>${esc(x.time)}</time><span>${esc(x.text)}</span></li>`;
  }).join('');
  return `<section class="block">
    ${label("Today's plan", esc(dayLabel(ctx.date)))}
    ${items.length ? `<ol class="timetable${items.some(x => x.time) ? '' : ' untimed'}">${rows}</ol>` : '<p class="empty">Nothing planned: a free day. Try Near.</p>'}
    ${sunLine(state)}
    ${budget ? `<p class="budget"><span class="k">Food budget for two</span> ${esc(money(budget.amount, budget.currency, itin))}${budget.note ? `<small>${esc(budget.note)}</small>` : ''}</p>` : ''}
  </section>`;
}

/** Golden hour and sunset where we are today, for photos. Hidden once the sun has set. */
function sunLine(state) {
  const { ctx } = state;
  const s = sunTimes(ctx.date, prayerPos(state), ctx.stop.tz);
  if (!Number.isFinite(s.sunset) || ctx.hours > s.sunset) return '';
  const where = esc(ctx.stop.local || ctx.stop.city);
  const note = ctx.stop.sun_note || 'Best light for photos. It glows for a few minutes after sunset too.';
  return `<p class="budget sun"><span class="k">Golden hour</span> ${fmtHours(s.goldenEveningStart)} to sunset at ${fmtHours(s.sunset)} in ${where}<small>${esc(note)}</small></p>`;
}

function journeyBlock(state, t) {
  const { itin, ctx } = state;
  const underway = ctx.enroute === t;
  const days = daysBetween(ctx.date, t.date);
  const lab = underway ? 'On the way' : days === 0 ? 'Next journey: today' : 'Next journey';
  const aside = underway || days === 0 ? '' : days === 1 ? 'tomorrow' : `in ${days} days`;
  return `<section class="block">${label(lab, aside)}${ticket(t, { date: ctx.date, hours: ctx.hours, pax: pax(itin) })}</section>`;
}

function hotelBlock(stop, lab) {
  const h = stop.hotel;
  if (!h) return '';
  return `<section class="block stay">
    ${label(lab, esc(stop.local || stop.city))}
    <div class="stay-head"><h3>${esc(h.name)}</h3>${statusTag(h.status)}</div>
    ${h.address ? `<p class="addr">${esc(h.address)}</p>` : '<p class="muted">Address not set yet: add it in data/itinerary.json.</p>'}
    ${h.pin_note ? `<p class="small muted">${esc(h.pin_note)}</p>` : ''}
    ${details([['Nights', h.nights], ['Check-in', h.checkin], ['Check-out', h.checkout], ['Phone', h.phone]])}
    ${h.notes?.length ? `<ul class="notes">${h.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    <div class="actions">
      ${h.address ? `<button type="button" class="btn primary" data-taxi="${esc(stop.id)}">Show the taxi driver</button>` : ''}
      ${h.lat || h.maps_query ? `<a class="btn" href="${gmapsDirections(h)}" target="_blank" rel="noopener">Directions</a>` : ''}
      ${h.phone ? `<a class="btn" href="${telHref(h.phone)}">Call</a>` : ''}
    </div>
  </section>`;
}

/** Shown stop's hotel; on a GPS detour (dinner in Interlaken), tonight's hotel instead. */
function stayBlocks(state) {
  const { ctx } = state;
  const shown = ctx.stop;
  const inDates = shown.start <= ctx.date && ctx.date <= shown.end;
  if (ctx.phase === 'during' && ctx.reason === 'gps' && !inDates) return ctx.tonight ? hotelBlock(ctx.tonight, 'Tonight') : '';
  const own = hotelBlock(shown, shown.hotel?.status === 'day_stop' ? 'Day stop' : 'Staying at');
  const tonight = ctx.phase === 'during' && ctx.reason !== 'manual' && ctx.tonight && ctx.tonight.id !== shown.id ? hotelBlock(ctx.tonight, 'Tonight') : '';
  return own + tonight;
}

function mustRow(state) {
  const stop = state.ctx.stop;
  const must = placesFor(stop.id).filter(p => p.cant_miss);
  if (!must.length) return '';
  const done = must.filter(p => state.done.has(p.id)).length;
  return `<button type="button" class="row-link progress" data-goto="must">
    <span>Must-see in ${esc(stop.local || stop.city)}</span><b>${done} / ${must.length}</b>
    <span class="segs" aria-hidden="true">${must.map(p => `<i${state.done.has(p.id) ? ' class="on"' : ''}></i>`).join('')}</span>
  </button>`;
}

export default {
  render(state) {
    const { ctx, itin } = state;
    const stop = ctx.stop;
    const out = [];

    if (ctx.phase === 'after') {
      const all = Object.values(state.places).flat().filter(p => p.cant_miss);
      const done = all.filter(p => state.done.has(p.id)).length;
      return `<section class="block"><p class="display">Welcome home</p><p>You ticked off ${done} of ${all.length} must-see places.</p></section>`;
    }

    const t = nextTransfer(itin, ctx.date, ctx.hours);
    const journeyToday = t && (t.date === ctx.date || ctx.enroute === t);

    if (ctx.phase === 'before') {
      out.push(tripTicket(state), dueBlock(state));
      out.push(`<p class="hint">Until ${esc(shortDate(itin.stops[0].start))} the app shows ${esc(stop.city)}. Tap the sign at the top to look at another city.</p>`);
    }

    if (ctx.phase === 'during') {
      if (journeyToday) out.push(journeyBlock(state, t));
      if (isJummah(state)) {
        out.push(`<section class="block notice">${label('Jummah today')}<p>${esc(itin.jummah_notes?.[ctx.date] || 'Find the nearest mosque in the Prayer tab.')}</p>
          <button type="button" class="btn" data-goto="prayer">Prayer times and mosques</button></section>`);
      }
      out.push(prayerRow(state), planBlock(state));
    }

    out.push(stayBlocks(state));
    if (t && !(ctx.phase === 'during' && journeyToday)) out.push(journeyBlock(state, t));
    out.push(mustRow(state));
    if (state.gpsStatus === 'denied') out.push('<p class="hint">Location is off, so the city follows the date. Turn location on for this app to get Near and the automatic city.</p>');
    return out.join('');
  },

  bind(root, state) {
    root.querySelectorAll('[data-taxi]').forEach(b => b.onclick = () => taxiMode(stopById(state.itin, b.dataset.taxi)));
  },

  onTick() { return false; },
  onPos() { return true; }, // nothing on this screen depends on exact position
};

function taxiMode(stop) {
  const h = stop.hotel;
  showFull(`<p class="ask">${esc(TAXI_PHRASE[stop.country] || 'Please take us to:')}</p>
    <p class="hname">${esc(h.name)}</p>
    <p class="addr">${esc(h.address_local || h.address)}</p>
    ${h.phone ? `<p class="phone">${esc(h.phone)}</p>` : ''}`);
}
