// Pray: today's times as a departure board (calculated offline), qibla compass, nearest mosques.
import { state, placesFor, measureFrom } from '../state.js';
import { esc, label, placeRow, phraseBlock, followMe, gmapsNear } from '../ui.js';
import { prayerTimes, nextPrayer, inTime, fmtHours, NAMES, LABELS, METHODS } from '../prayer.js';
import { qiblaBearing, distanceKm } from '../geo.js';
import { mosquesNear } from '../overpass.js';
import { liveSearch } from '../live.js';
import { fmtDate, isJummah, jummahNote } from '../trip.js';

const live = liveSearch({
  id: 'mosqueLiveOut', find: mosquesNear, limit: 20, empty: 'No mosques tagged within 5 km. Try Google Maps.',
  intro: 'Anything tagged as a Muslim place of worship, including small prayer rooms and community centres. Check it is open and suits you before going.',
});
let drawn = null;       // the point the page was drawn from
let stopCompass = null; // set while the compass runs

function boardRows() {
  const { date, hours, stop, phase } = state.ctx;
  const t = prayerTimes(date, measureFrom(), stop.tz, state.settings);
  const during = phase === 'during', next = during && nextPrayer(t, hours), jummah = isJummah(state.itin, date);
  return NAMES.map(n => {
    const cls = [n === 'sunrise' && 'sun', n === next && 'next', during && t[n] < hours && 'past'].filter(Boolean).join(' ');
    return `<li class="${cls}"><span class="b-name">${n === 'dhuhr' && jummah ? 'Jummah' : LABELS[n]}</span><span class="b-in">${n === next ? inTime(t[n] - hours) : ''}</span><time>${fmtHours(t[n])}</time></li>`;
  }).join('');
}

export default {
  precise: true,
  render() {
    const { itin, settings, ctx: { date, stop } } = state;
    const from = drawn = measureFrom(), city = esc(stop.local || stop.city);
    const mosques = placesFor().filter(p => p.category === 'mosque').sort((a, b) => distanceKm(from, a) - distanceKm(from, b));

    return `${isJummah(itin, date) ? `<section class="block notice">${label('Jummah today')}<p>${esc(jummahNote(itin, state.ctx) || 'The khutbah usually starts before the Dhuhr time below. Check the mosque’s own time.')}</p></section>` : ''}
      <section class="board">
        <div class="board-head"><span>Prayer times</span><span>${city} · ${esc(fmtDate(date))}</span></div>
        <ol class="board-list" id="ptimes">${boardRows()}</ol>
      </section>
      <p class="hint">${esc(METHODS[settings.method]?.name)} · Asr ${esc(settings.asr)} · for ${from.you ? 'your location' : esc(from.name)}. Calculated on the phone, so a mosque's timetable can differ by a few minutes. Change the method in Settings.</p>

      ${label('Qibla', from.you ? 'from where you are' : `from ${esc(stop.city)}`)}
      <section class="qibla">
        <p class="qibla-deg"><b>${Math.round(qiblaBearing(from))}°</b><span>from true north</span></p>
        <div class="compass" id="compass" hidden>
          <div class="dial" id="dial"><span class="n">N</span><span class="e">E</span><span class="s">S</span><span class="w">W</span></div>
          <div class="needle" id="needle"></div><div class="hub"></div>
        </div>
        <p id="compassMsg" class="compass-msg" aria-live="polite"></p>
        <button type="button" class="btn primary" id="compassBtn">Start the compass</button>
        <p class="hint">Hold the phone flat, away from metal and magnets. If it looks wrong, move it in a figure of eight to calibrate.</p>
      </section>

      ${label('Mosques', city)}
      <div class="list">${mosques.map(p => placeRow(p, { from })).join('') || '<p class="empty">No saved mosques for this city.</p>'}</div>
      <div class="actions"><a class="btn" href="${gmapsNear('mosque', stop, from.you)}" target="_blank" rel="noopener">Google Maps</a>
        <button type="button" class="btn" id="mosqueLive">OSM, 5 km</button></div>
      ${live.html()}
      ${phraseBlock(state.help, 'prayer', stop.country)}`;
  },

  bind(root) {
    root.querySelector('#compassBtn').onclick = () => startCompass(root, qiblaBearing(measureFrom()));
    root.querySelector('#mosqueLive').onclick = () => live.start(5000);
  },

  onTick() {
    document.getElementById('ptimes').innerHTML = boardRows();
    return true;
  },
  onPos: () => !!stopCompass || followMe(drawn, measureFrom()), // a redraw would stop the compass, so leave it running
  destroy() { stopCompass?.(); },
};

async function startCompass(root, qibla) {
  const msg = root.querySelector('#compassMsg');
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
      const r = await DeviceOrientationEvent.requestPermission(); // iOS: must come from a tap
      if (r !== 'granted') { msg.textContent = 'Compass permission was declined. Use the bearing above.'; return; }
    }
  } catch { msg.textContent = 'Compass permission failed. Use the bearing above.'; return; }
  if (!msg.isConnected) return; // you left the tab while the phone was asking
  stopCompass?.();
  const type = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  let got = false;
  const onTurn = e => {
    let heading = null;
    if (typeof e.webkitCompassHeading === 'number') heading = e.webkitCompassHeading; // iOS
    else if (e.alpha != null && (e.absolute || type === 'deviceorientationabsolute')) heading = 360 - e.alpha; // Android
    if (heading == null) return;
    got = true;
    root.querySelector('#compass').hidden = false;
    root.querySelector('#dial').style.transform = `rotate(${-heading}deg)`;
    root.querySelector('#needle').style.transform = `rotate(${qibla - heading}deg)`;
    const diff = Math.abs(((qibla - heading + 540) % 360) - 180);
    msg.textContent = diff < 5 ? 'Facing the qibla' : `Turn ${((qibla - heading + 360) % 360) < 180 ? 'right' : 'left'} ${Math.round(diff)}°`;
  };
  window.addEventListener(type, onTurn);
  stopCompass = () => { window.removeEventListener(type, onTurn); stopCompass = null; };
  root.querySelector('#compassBtn').hidden = true;
  setTimeout(() => { if (!got) msg.textContent = 'No compass reading from this phone. Use the bearing above with a map.'; }, 3000);
}
