// Prayer: today's times as a departure board (calculated offline), qibla compass, nearest mosques.
import { esc, label, placeRow, liveRow, phraseBlock, bindPhrases } from '../ui.js';
import { prayerTimes, fmtHours, NAMES, LABELS, METHODS } from '../prayer.js';
import { qiblaBearing, distanceKm } from '../geo.js';
import { mosquesNear } from '../overpass.js';
import { fmtDate } from '../trip.js';
import { prayerPos } from './today.js';
import { placesFor } from '../app.js';

let compassHandler = null, compassEvent = null;
let live = { key: null, status: 'idle', items: [], note: '' };

function boardRows(state) {
  const { date, hours, stop, phase } = state.ctx;
  const t = prayerTimes(date, prayerPos(state), stop.tz, state.settings);
  const during = phase === 'during';
  const next = NAMES.filter(n => n !== 'sunrise').find(n => t[n] > hours);
  const jummah = (state.itin.jummah || []).includes(date);
  return NAMES.map(n => {
    const name = n === 'dhuhr' && jummah ? 'Jummah' : LABELS[n];
    const mins = Math.round((t[n] - hours) * 60);
    const isNext = during && n === next;
    const cls = [n === 'sunrise' ? 'sun' : '', isNext ? 'next' : '', during && t[n] < hours ? 'past' : ''].filter(Boolean).join(' ');
    const rem = isNext ? (mins < 60 ? `in ${mins} min` : `in ${Math.floor(mins / 60)} h ${mins % 60}`) : '';
    return `<li class="${cls}"><span class="b-name">${esc(name)}</span><span class="b-in">${esc(rem)}</span><time>${fmtHours(t[n])}</time></li>`;
  }).join('');
}

export default {
  render(state) {
    const { date, stop } = state.ctx;
    const pos = prayerPos(state);
    const q = Math.round(qiblaBearing(pos));
    const jummah = (state.itin.jummah || []).includes(date);
    const usingGps = state.pos && pos === state.pos;
    const where = usingGps ? 'your location' : stop.hotel?.lat ? (stop.hotel.status === 'day_stop' ? 'the station' : 'the hotel') : 'the city centre';
    const mosques = placesFor(stop.id).filter(p => p.category === 'mosque')
      .sort((a, b) => distanceKm(pos, a) - distanceKm(pos, b));

    return `${jummah ? `<section class="block notice">${label('Jummah today')}<p>${esc(state.itin.jummah_notes?.[date] || 'The khutbah usually starts before the Dhuhr time below. Check the mosque’s own time.')}</p></section>` : ''}
      <section class="board">
        <div class="board-head"><span>Prayer times</span><span>${esc(stop.local || stop.city)} · ${esc(fmtDate(date))}</span></div>
        <ol class="board-list" id="ptimes">${boardRows(state)}</ol>
      </section>
      <p class="hint">${esc(METHODS[state.settings.method]?.name)} · Asr ${esc(state.settings.asr)} · for ${esc(where)}. Calculated on the phone, so a mosque's timetable can differ by a few minutes. Change the method in Settings.</p>

      ${label('Qibla', usingGps ? 'from where you are' : `from ${esc(stop.city)}`)}
      <section class="qibla">
        <p class="qibla-deg"><b>${q}°</b><span>from true north</span></p>
        <div class="compass" id="compass" hidden>
          <div class="dial" id="dial"><span class="n">N</span><span class="e">E</span><span class="s">S</span><span class="w">W</span></div>
          <div class="needle" id="needle"></div><div class="hub"></div>
        </div>
        <p id="compassMsg" class="compass-msg" aria-live="polite"></p>
        <button type="button" class="btn primary" id="compassBtn">Start the compass</button>
        <p class="hint">Hold the phone flat, away from metal and magnets. If it looks wrong, move it in a figure of eight to calibrate.</p>
      </section>

      ${label('Mosques', esc(stop.local || stop.city))}
      <div class="list">${mosques.map(p => placeRow(p, { pos: usingGps ? pos : null })).join('') || '<p class="empty">No saved mosques for this city.</p>'}</div>
      <div class="actions"><button type="button" class="btn" id="mosqueLive">Find mosques near ${usingGps ? 'me' : esc(where)} (live)</button></div>
      <div id="mosqueLiveOut">${renderLive(state, pos)}</div>
      ${phraseBlock(state.help, 'prayer', stop.country)}`;
  },

  bind(root, state) {
    bindPhrases(root, state.help, state.ctx.stop.country);
    const pos = prayerPos(state);
    const q = qiblaBearing(pos);
    root.querySelector('#compassBtn').onclick = async () => {
      const msg = root.querySelector('#compassMsg');
      try {
        if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
          const r = await DeviceOrientationEvent.requestPermission(); // iOS: must come from a tap
          if (r !== 'granted') { msg.textContent = 'Compass permission was declined. Use the bearing above.'; return; }
        }
      } catch { msg.textContent = 'Compass permission failed. Use the bearing above.'; return; }
      stopCompass();
      compassEvent = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
      let got = false;
      compassHandler = e => {
        let heading = null;
        if (typeof e.webkitCompassHeading === 'number') heading = e.webkitCompassHeading; // iOS
        else if (e.alpha != null && (e.absolute || compassEvent === 'deviceorientationabsolute')) heading = 360 - e.alpha; // Android
        if (heading == null) return;
        got = true;
        root.querySelector('#compass').hidden = false;
        root.querySelector('#dial').style.transform = `rotate(${-heading}deg)`;
        root.querySelector('#needle').style.transform = `rotate(${q - heading}deg)`;
        const diff = Math.abs(((q - heading + 540) % 360) - 180);
        msg.textContent = diff < 5 ? 'Facing the qibla' : `Turn ${((q - heading + 360) % 360) < 180 ? 'right' : 'left'} ${Math.round(diff)}°`;
      };
      window.addEventListener(compassEvent, compassHandler);
      root.querySelector('#compassBtn').hidden = true;
      setTimeout(() => { if (!got) msg.textContent = 'No compass reading from this phone. Use the bearing above with a map.'; }, 3000);
    };

    root.querySelector('#mosqueLive').onclick = async () => {
      const out = root.querySelector('#mosqueLiveOut');
      live = { key: state.ctx.stop.id, status: 'loading', items: [], note: '' };
      out.innerHTML = renderLive(state, pos);
      try {
        const r = await mosquesNear(pos, 5000);
        live = { key: state.ctx.stop.id, status: 'ok', items: r.items, note: r.stale ? 'Offline: showing saved results' : '' };
      } catch {
        live = { key: state.ctx.stop.id, status: 'error', items: [], note: navigator.onLine ? 'The OpenStreetMap server is busy. Try again in a minute.' : 'You’re offline. Live search needs internet.' };
      }
      const el = document.querySelector('#mosqueLiveOut');
      if (el) el.innerHTML = renderLive(state, pos);
    };
  },

  onTick(state) {
    const ol = document.getElementById('ptimes');
    if (ol) ol.innerHTML = boardRows(state);
    return true;
  },
  onPos() { return true; },
  destroy() { stopCompass(); },
};

function stopCompass() {
  if (compassHandler) window.removeEventListener(compassEvent, compassHandler);
  compassHandler = null;
}

function renderLive(state, pos) {
  if (live.key !== state.ctx.stop.id || live.status === 'idle') return '';
  if (live.status === 'loading') return '<p class="empty loading">Searching OpenStreetMap. The servers are free, so this can take a minute.</p>';
  if (live.status === 'error') return `<p class="empty warn">${esc(live.note)}</p>`;
  const items = [...live.items].sort((a, b) => distanceKm(pos, a) - distanceKm(pos, b));
  return (live.note ? `<p class="hint">${esc(live.note)}</p>` : '') +
    (items.length ? '<p class="hint">Anything tagged as a Muslim place of worship, including small prayer rooms and community centres. Check it is open and suits you before going.</p>' +
      `<div class="list">${items.slice(0, 20).map(p => liveRow(p, pos)).join('')}</div>` : '<p class="empty">No mosques tagged within 5 km.</p>');
}
