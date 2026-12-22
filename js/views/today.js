// Today: the journey under way, the next prayer, the plan for any day of the trip, and where we sleep.
import { state, placesFor, measureFrom, baseOf, rateOf, toBook, todoKey, bookKey, transferStatus } from '../state.js';
import { esc, label, details, statusTag, ticket, segmented, gmapsDirections, telHref, shortDate, tickList, todoRows } from '../ui.js';
import { fmtDate, nextTransfer, currentStop, toHours, daysBetween, tripDays, isJummah, jummahNote, travellers } from '../trip.js';
import { prayerTimes, sunTimes, fmtHours, nextPrayer, inTime, LABELS } from '../prayer.js';

let day = null;          // the day picked in the plan; null follows the calendar
let drawnGps = '';       // the GPS status this page was drawn with
const nameOf = s => s.local || s.city;

/** "€70 (about PKR 21,000)". */
function money(amount, cur) {
  const shown = cur === 'EUR' ? `€${amount}` : `${cur} ${amount}`, rate = rateOf(cur);
  return rate ? `${shown} (about PKR ${(Math.round(amount * rate / 100) * 100).toLocaleString('en-US')})` : shown;
}

function tripTicket() {
  const { itin, ctx } = state;
  const first = itin.stops[0], last = itin.stops[itin.stops.length - 1];
  const days = daysBetween(first.start, last.end) + 1;
  return `<article class="ticket trip-ticket">
    <div class="tt-main">
      <div class="ticket-head"><span>Honeymoon · ${days} days</span></div>
      <p class="tt-route"><b>${esc(nameOf(first))}</b><i aria-hidden="true">${itin.stops.slice(1, -1).map(() => '<s></s>').join('')}</i><b>${esc(nameOf(last))}</b></p>
      <p class="tt-dates">${esc(shortDate(first.start))} – ${esc(fmtDate(last.end, { day: 'numeric', month: 'short', year: 'numeric' }))}${itin.arrival?.time ? `<span>Lands ${esc(itin.arrival.time)}${itin.arrival.airport ? ` · ${esc(itin.arrival.airport)}` : ''}</span>` : ''}</p>
      <p class="pax"><span class="k">Passengers</span> ${esc(travellers(itin))}</p>
    </div>
    <div class="tt-stub"><b>${ctx.daysToGo}</b><span>${ctx.daysToGo === 1 ? 'day' : 'days'} to go</span></div>
  </article>`;
}

function dueBlock() {
  const { itin, ctx, done } = state;
  const rows = todoRows(itin, ctx.date, todoKey), open = rows.filter(r => !done.has(r.key)).length;
  const left = toBook().filter(b => !done.has(bookKey(b))).length;
  if (!rows.length && !left) return '';
  return `<section class="block">
    ${label('Before you fly', open ? `${open} to do` : 'all done')}
    ${tickList(rows, done, { name: 'todo' })}
    ${left ? `<button type="button" class="row-link" data-goto="trip"><span>Still to book</span><b>${left}</b><span class="go">See all in Trip</span></button>` : ''}
  </section>`;
}

function prayerRow() {
  const { ctx, itin, settings } = state;
  const times = prayerTimes(ctx.date, measureFrom(), ctx.stop.tz, settings), next = nextPrayer(times, ctx.hours);
  const name = next === 'dhuhr' && isJummah(itin, ctx.date) ? 'Jummah' : LABELS[next || 'fajr'];
  const at = fmtHours(times[next || 'fajr']), when = next ? inTime(times[next] - ctx.hours) : 'tomorrow';
  return `<button type="button" id="nextPrayer" class="board board-row" data-goto="prayer" aria-label="Next prayer: ${esc(name)} at ${esc(at)}, ${esc(when)}. Open prayer times.">
    <span class="b-k">Next prayer</span><span class="b-name">${esc(name)}</span><span class="b-time">${esc(at)}</span><span class="b-in">${esc(when)}</span>
  </button>`;
}

// ---------- the plan, day by day ----------
/** The day to show: the one you picked; else the first day of a city you're looking at; else today, or day one before the trip. */
function planDay() {
  const { ctx, itin } = state, s = ctx.stop;
  if (day) return day;
  if (ctx.reason === 'manual' && (ctx.date < s.start || ctx.date > s.end)) return s.start;
  return ctx.phase === 'during' ? ctx.date : itin.stops[0].start;
}

function planHead(d) {
  const { ctx, itin } = state;
  const away = daysBetween(ctx.date, d);
  const title = away === 0 ? "Today's plan" : away === 1 ? "Tomorrow's plan" : `Plan for ${fmtDate(d)}`;
  const cities = itin.stops.filter(s => s.start <= d && d <= s.end).map(nameOf).join(' → ');
  return label(title, esc(away === 0 || away === 1 ? `${fmtDate(d)} · ${cities}` : cities));
}

function planBody(d) {
  const { ctx, itin } = state;
  const today = d === ctx.date;
  const items = (itin.days?.[d] || []).map(s => {
    const m = /^(\d{1,2}:\d{2})\s+(.*)$/.exec(s);
    return m ? { time: m[1], text: m[2], h: toHours(m[1]) } : { time: '', text: s, h: null };
  });
  const next = today ? items.findIndex(x => x.h != null && x.h >= ctx.hours - 0.25) : -1;
  const budget = itin.food_budget?.days?.[d];
  return (items.length ? `<ol class="timetable${items.some(x => x.time) ? '' : ' untimed'}">${items.map((x, i) =>
    `<li class="${i === next ? 'next' : today && x.h != null && x.h < ctx.hours - 0.25 ? 'past' : ''}"><time>${esc(x.time)}</time><span>${esc(x.text)}</span></li>`).join('')}</ol>`
    : '<p class="empty">Nothing planned: a free day. Try Near.</p>') + sunLine(d) +
    (budget ? `<p class="budget"><span class="k">Food budget for two</span> ${esc(money(budget.amount, budget.currency))}${budget.note ? `<small>${esc(budget.note)}</small>` : ''}</p>` : '');
}

/** Golden hour and sunset where we are that day, for photos. Hidden once today's sun has set. */
function sunLine(d) {
  const { ctx, itin } = state;
  const today = d === ctx.date;
  const stop = today ? ctx.stop : currentStop(itin, d, null, 'auto', 16.5).stop; // where the itinerary puts us in late afternoon
  const { golden, sunset } = sunTimes(d, today ? measureFrom(stop) : baseOf(stop), stop.tz);
  if (!Number.isFinite(sunset) || (today && ctx.hours > sunset)) return '';
  const note = stop.sun_note || 'Best light for photos. It glows for a few minutes after sunset too.';
  return `<p class="budget sun"><span class="k">Golden hour</span> ${fmtHours(golden)} to sunset at ${fmtHours(sunset)} in ${esc(nameOf(stop))}<small>${esc(note)}</small></p>`;
}

function planBlock() {
  const { itin, ctx } = state, d = planDay();
  const days = tripDays(itin).map(x => [x, x === ctx.date ? 'Today' : fmtDate(x, { weekday: 'short', day: 'numeric' })]);
  return `<section class="block" id="plan"><div id="planHead">${planHead(d)}</div>
    ${segmented(days, d, 'day', 'Which day', 'days')}
    <div id="planBody">${planBody(d)}</div></section>`;
}

/** Shows another day without redrawing the page. */
function pickDay(root, d) {
  day = d;
  root.querySelectorAll('[data-day]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.day === d)));
  root.querySelector('#planHead').innerHTML = planHead(d);
  root.querySelector('#planBody').innerHTML = planBody(d);
}

function journeyBlock(t) {
  const { itin, ctx } = state;
  const underway = ctx.enroute === t, days = daysBetween(ctx.date, t.date);
  const lab = underway ? 'On the way' : days === 0 ? 'Next journey: today' : 'Next journey';
  const aside = underway || days === 0 ? '' : days === 1 ? 'tomorrow' : `in ${days} days`;
  return `<section class="block">${label(lab, aside)}${ticket(t, { date: ctx.date, hours: ctx.hours, pax: travellers(itin), status: transferStatus(t) })}</section>`;
}

function hotelBlock(stop, lab) {
  const h = stop.hotel;
  if (!h) return '';
  return `<section class="block stay">
    ${label(lab, esc(nameOf(stop)))}
    <div class="stay-head"><h3>${esc(h.name)}</h3>${statusTag(h.status)}</div>
    ${h.address ? `<p class="addr">${esc(h.address)}</p>` : '<p class="muted">No address saved yet.</p>'}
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
function stayBlocks() {
  const { ctx } = state, shown = ctx.stop;
  const inDates = shown.start <= ctx.date && ctx.date <= shown.end;
  if (ctx.phase === 'during' && ctx.reason === 'gps' && !inDates) return ctx.tonight ? hotelBlock(ctx.tonight, 'Tonight') : '';
  const own = hotelBlock(shown, shown.hotel?.status === 'day_stop' ? 'Day stop' : 'Staying at');
  const tonight = ctx.phase === 'during' && ctx.reason !== 'manual' && ctx.tonight && ctx.tonight.id !== shown.id ? hotelBlock(ctx.tonight, 'Tonight') : '';
  return own + tonight;
}

function mustRow() {
  const { ctx, done } = state;
  const must = placesFor().filter(p => p.cant_miss);
  if (!must.length) return '';
  return `<button type="button" class="row-link progress" data-goto="must">
    <span>Must-see in ${esc(nameOf(ctx.stop))}</span><b>${must.filter(p => done.has(p.id)).length} / ${must.length}</b>
    <span class="segs" aria-hidden="true">${must.map(p => `<i${done.has(p.id) ? ' class="on"' : ''}></i>`).join('')}</span>
  </button>`;
}

export default {
  render() {
    const { ctx, itin, done } = state;
    drawnGps = state.gpsStatus;
    if (ctx.phase === 'after') {
      const all = Object.values(state.places).flat().filter(p => p.cant_miss);
      return `<section class="block"><p class="display">Welcome home</p><p>You ticked off ${all.filter(p => done.has(p.id)).length} of ${all.length} must-see places.</p></section>`;
    }

    const before = ctx.phase === 'before';
    const t = nextTransfer(itin, ctx.date, ctx.hours);
    const journeyToday = !before && t && (t.date === ctx.date || ctx.enroute === t);
    const now = [];
    if (before) {
      now.push(tripTicket(), dueBlock());
    } else {
      if (journeyToday) now.push(journeyBlock(t));
      if (isJummah(itin, ctx.date)) {
        now.push(`<section class="block notice">${label('Jummah today')}<p>${esc(jummahNote(itin, ctx) || 'Find the nearest mosque in the Pray tab.')}</p>
          <button type="button" class="btn" data-goto="prayer">Prayer times and mosques</button></section>`);
      }
      now.push(prayerRow());
    }
    now.push(planBlock());

    const later = [];
    if (before) later.push(`<p class="hint">Until ${esc(shortDate(itin.stops[0].start))} the app shows ${esc(ctx.stop.city)}. Tap the sign at the top to look at another city.</p>`);
    later.push(stayBlocks());
    if (t && !journeyToday) later.push(journeyBlock(t));
    later.push(mustRow());
    if (state.gpsStatus === 'denied') later.push('<p class="hint">Location is off, so the city follows the date. Turn location on for this app to get Near and the automatic city.</p>');
    return `<div class="cols"><div>${now.join('')}</div><div>${later.join('')}</div></div>`;
  },

  bind(root) {
    const strip = root.querySelector('.days'), on = strip?.querySelector('[aria-pressed="true"]');
    if (!on) return;
    strip.onclick = e => { const b = e.target.closest('[data-day]'); if (b) pickDay(root, b.dataset.day); };
    strip.scrollLeft = on.getBoundingClientRect().left - strip.getBoundingClientRect().left - 12;
  },

  open() { day = null; }, // coming to this tab starts on today again

  /** Each minute: only the parts that follow the clock. Trains leaving or arriving redraw the page (see refresh in app.js). */
  onTick() {
    const row = document.getElementById('nextPrayer'), body = document.getElementById('planBody');
    if (row) row.outerHTML = prayerRow();
    if (body && planDay() === state.ctx.date) body.innerHTML = planBody(state.ctx.date);
    return true;
  },
  onPos: () => state.gpsStatus === drawnGps,
};
