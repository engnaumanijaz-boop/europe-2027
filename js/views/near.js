// Near: curated places within a 10/20/30-minute walk, as a list or a map.
import { esc, label, placeRow, segmented, gmapsSearch, CAT } from '../ui.js';
import { distanceKm, kmForWalkMinutes } from '../geo.js';
import { saveSettings, toggleDone, render as rerender } from '../app.js';

const BANDS = [['10', '10 min'], ['20', '20 min'], ['30', '30 min']];
const CATS = [['all', 'Everything'], ['food', 'Food'], ['sight', 'Sights'], ['romantic', 'Romantic']];
// Map colours come from the stylesheet, so the map follows the palette.
const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

let map = null, youMarker = null;
// Measure from where you are, or from the hotel (the station on a day stop). Not saved on purpose:
// every time the app opens, Near starts from your own position again.
let from = 'me';

/** The point distances are measured from, or null while there's no GPS fix. */
function origin(state) {
  const h = state.ctx?.stop?.hotel;
  if (from === 'base' && h?.lat != null) return { lat: h.lat, lng: h.lng, base: true };
  return state.pos || null;
}
const baseWord = state => state.ctx?.stop?.hotel?.status === 'day_stop' ? 'station' : 'hotel';

function nearby(state, o) {
  const { nearMinutes, nearCat } = state.settings;
  const maxKm = kmForWalkMinutes(nearMinutes);
  return Object.values(state.places).flat()
    .filter(p => p.category !== 'mosque')
    .filter(p => nearCat === 'all' || p.category === nearCat || (nearCat === 'sight' && p.category === 'photo'))
    .map(p => ({ p, km: distanceKm(o, p) }))
    .filter(x => x.km <= maxKm)
    .sort((a, b) => a.km - b.km);
}

export default {
  render(state) {
    const s = state.settings, o = origin(state), word = baseWord(state);
    const hasBase = state.ctx?.stop?.hotel?.lat != null;
    const head = `${label(o?.base ? `Near the ${word}` : 'Near you now', `about ${s.nearMinutes} min on foot`)}
      ${o?.base ? `<p class="intro">${esc(state.ctx.stop.hotel.name)}</p>` : ''}
      <div class="controls">
        ${hasBase ? segmented([['me', 'Where I am'], ['base', `The ${word}`]], from, 'from', 'Measure from') : ''}
        ${segmented(BANDS, String(s.nearMinutes), 'band', 'Walking time')}
        ${segmented(CATS, s.nearCat, 'ncat', 'Category')}
        ${segmented([['list', 'List'], ['map', 'Map']], s.nearMode, 'mode', 'View')}
      </div>`;

    if (!o) {
      const msg = {
        waiting: 'Finding your location…',
        denied: 'Location is off for this app. On iPhone: Settings → Privacy & Security → Location Services → Safari Websites → While Using.',
        unavailable: 'No GPS fix right now. Try again outdoors.',
      }[state.gpsStatus] || 'Finding your location…';
      return head + `<p class="empty">${esc(msg)}</p>` +
        (hasBase ? `<button type="button" class="btn wide" data-from="base">Show what's near the ${word} instead</button>` : '');
    }

    const items = nearby(state, o);
    if (s.nearMode === 'map') {
      return head + `<div id="map" class="map"></div>
        <p class="hint">${items.length} saved places within ${s.nearMinutes} min. Yellow dots are food. Map © OpenStreetMap contributors; tiles you've seen stay saved for offline use.</p>`;
    }
    return head + (items.length
      ? `<p class="hint">${items.length} saved places, by straight-line distance${o.base ? ` from the ${word}` : ''}.</p><div class="list">` +
        items.map(({ p }) => placeRow(p, { pos: o, done: state.done, tick: !!p.cant_miss })).join('') + '</div>'
      : `<p class="empty">Nothing saved within ${s.nearMinutes} min${o.base ? ` of the ${word}` : ''}. Try a longer walk${hasBase && !o.base ? `, or measure from the ${word}` : ''}, or use the live search in Eat.</p>`);
  },

  bind(root, state) {
    root.querySelectorAll('[data-from]').forEach(b => b.onclick = () => { from = b.dataset.from; rerender(); });
    root.querySelectorAll('[data-band]').forEach(b => b.onclick = () => { saveSettings({ nearMinutes: +b.dataset.band }); rerender(); });
    root.querySelectorAll('[data-ncat]').forEach(b => b.onclick = () => { saveSettings({ nearCat: b.dataset.ncat }); rerender(); });
    root.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { saveSettings({ nearMode: b.dataset.mode }); rerender(); });
    root.querySelectorAll('[data-tick]').forEach(b => b.onclick = () => {
      toggleDone(b.dataset.tick);
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', on); b.closest('.place').classList.toggle('done', on);
    });
    const el = root.querySelector('#map');
    if (el && window.L) buildMap(el, state);
  },

  onPos(state) {
    if (from === 'base' && origin(state)?.base) return true; // measuring from the hotel: your position changes nothing
    if (state.settings.nearMode === 'map' && map && state.pos) {
      youMarker?.setLatLng([state.pos.lat, state.pos.lng]);
      return true;
    }
    return false;
  },
  onTick() { return true; },
  destroy() { map?.remove(); map = null; youMarker = null; },
};

function buildMap(el, state) {
  const L = window.L, o = origin(state);
  const signal = cssVar('--signal') || '#ffcc00', sign = cssVar('--sign') || '#1f3c88', ink = '#111111';
  map = L.map(el, { zoomControl: false }).setView([o.lat, o.lng], 15);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, crossOrigin: true,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  const radiusM = kmForWalkMinutes(state.settings.nearMinutes) * 1000;
  L.circle([o.lat, o.lng], { radius: radiusM, color: sign, weight: 2, dashArray: '6 6', fillOpacity: 0.04 }).addTo(map);
  youMarker = L.circleMarker([o.lat, o.lng], { radius: 9, color: '#ffffff', weight: 3, fillColor: sign, fillOpacity: 1 })
    .addTo(map).bindPopup(o.base ? esc(state.ctx.stop.hotel.name) : 'You are here');
  const items = nearby(state, o);
  for (const { p } of items) {
    const food = p.category === 'food';
    L.circleMarker([p.lat, p.lng], { radius: 8, color: food ? ink : sign, weight: 2, fillColor: food ? signal : '#ffffff', fillOpacity: 1 })
      .addTo(map)
      .bindPopup(`<b>${esc(p.name)}</b><br>${esc(CAT[p.category] || '')}${p.reason ? '<br>' + esc(p.reason) : ''}<br><a href="${gmapsSearch(p)}" target="_blank" rel="noopener">Open in Google Maps</a>`);
  }
  if (items.length) map.fitBounds(L.latLngBounds([[o.lat, o.lng], ...items.map(({ p }) => [p.lat, p.lng])]).pad(0.15), { maxZoom: 16 });
}
