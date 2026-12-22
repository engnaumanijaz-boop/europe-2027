// Near: curated places within a 10/20/30-minute walk, as a list or a map.
import { state, app, saveSettings, baseOf } from '../state.js';
import { esc, label, placeRow, segmented, gmapsSearch, followMe, CAT } from '../ui.js';
import { distanceKm, kmForWalkMinutes } from '../geo.js';

const BANDS = [['10', '10 min'], ['20', '20 min'], ['30', '30 min']];
const CATS = [['all', 'Everything'], ['food', 'Food'], ['sight', 'Sights'], ['romantic', 'Romantic']];
// Map colours come from the stylesheet, so the map follows the palette.
const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

let map = null, youMarker = null;
let drawn = null; // the point the page was drawn from; null while there's no GPS fix
// Measure from where you are, or from the hotel (the station on a day stop). Not saved on purpose:
// every time the app opens, Near starts from your own position again.
let from = 'me';

const hasBase = () => state.ctx.stop.hotel?.lat != null;
/** The point distances are measured from, or null while there's no GPS fix. */
function origin() {
  if (from === 'base' && hasBase()) return baseOf(state.ctx.stop);
  return state.pos && { ...state.pos, you: true, name: 'you' };
}

function nearby(o) {
  const { nearMinutes, nearCat } = state.settings, maxKm = kmForWalkMinutes(nearMinutes);
  return Object.values(state.places).flat()
    .filter(p => p.category !== 'mosque')
    .filter(p => nearCat === 'all' || p.category === nearCat || (nearCat === 'sight' && p.category === 'photo'))
    .map(p => ({ p, km: distanceKm(o, p) }))
    .filter(x => x.km <= maxKm)
    .sort((a, b) => a.km - b.km)
    .map(x => x.p);
}

export default {
  precise: true,
  render() {
    const s = state.settings, o = drawn = origin(), base = hasBase() ? baseOf(state.ctx.stop).name : '';
    const head = `${label(o && !o.you ? `Near ${o.name}` : 'Near you now', `about ${s.nearMinutes} min on foot`)}
      ${o && !o.you ? `<p class="intro">${esc(state.ctx.stop.hotel.name)}</p>` : ''}
      <div class="controls">
        ${base ? segmented([['me', 'Where I am'], ['base', base[0].toUpperCase() + base.slice(1)]], from, 'from', 'Measure from') : ''}
        ${segmented(BANDS, s.nearMinutes, 'band', 'Walking time')}
        ${segmented(CATS, s.nearCat, 'ncat', 'Category')}
        ${segmented([['list', 'List'], ['map', 'Map']], s.nearMode, 'mode', 'View')}
      </div>`;

    if (!o) {
      const msg = {
        denied: 'Location is off for this app. On iPhone: Settings → Privacy & Security → Location Services → Safari Websites → While Using.',
        unavailable: 'No GPS fix right now. Try again outdoors.',
      }[state.gpsStatus] || 'Finding your location…';
      return head + `<p class="empty">${esc(msg)}</p>` +
        (base ? `<button type="button" class="btn wide" data-from="base">Show what's near ${esc(base)} instead</button>` : '');
    }

    const items = nearby(o);
    if (s.nearMode === 'map') {
      return head + `<div id="map" class="map"></div>
        <p class="hint">${items.length} saved places within ${s.nearMinutes} min. Yellow dots are food. Map © OpenStreetMap contributors; tiles you've seen stay saved for offline use.</p>`;
    }
    return head + (items.length
      ? `<p class="hint">${items.length} saved places, by straight-line distance${o.you ? '' : ` from ${o.name}`}.</p><div class="list">` +
        items.map(p => placeRow(p, { from: { ...o, show: true }, done: state.done, tick: !!p.cant_miss })).join('') + '</div>'
      : `<p class="empty">Nothing saved within ${s.nearMinutes} min${o.you ? '' : ` of ${o.name}`}. Try a longer walk${base && o.you ? `, or measure from ${base}` : ''}, or use the live search in Eat.</p>`);
  },

  bind(root) {
    const pick = (attr, patch) => root.querySelectorAll(`[data-${attr}]`).forEach(b => b.onclick = () => { patch(b.dataset[attr]); app.render(); });
    pick('from', v => { from = v; });
    pick('band', v => saveSettings({ nearMinutes: +v }));
    pick('ncat', v => saveSettings({ nearCat: v }));
    pick('mode', v => saveSettings({ nearMode: v }));
    const el = root.querySelector('#map');
    if (el) loadLeaflet().then(L => { if (el.isConnected) buildMap(L, el); }, () => {
      if (el.isConnected) el.outerHTML = '<p class="empty warn">The map couldn\'t load. The list still works.</p>';
    });
  },

  onPos() {
    const o = origin();
    if (!o || !drawn) return false; // the first fix, or a message about GPS
    if (state.settings.nearMode === 'map') {
      if (o.you) youMarker?.setLatLng([o.lat, o.lng]);
      return true;
    }
    return followMe(drawn, o);
  },
  onTick: () => true,
  destroy() { map?.remove(); map = youMarker = null; },
};

let leaflet = null;
/** The map library is big, so it only loads when you open the map. It's saved on the phone, so this works offline too. */
function loadLeaflet() {
  leaflet ??= Promise.all([
    new Promise((ok, fail) => {
      const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'vendor/leaflet.css', onload: ok, onerror: fail });
      document.head.insertBefore(css, document.querySelector('link[href$="css/app.css"]')); // before app.css, which restyles it
    }),
    new Promise((ok, fail) => document.head.append(Object.assign(document.createElement('script'), { src: 'vendor/leaflet.js', onload: ok, onerror: fail }))),
  ]).then(() => window.L, e => { leaflet = null; throw e; });
  return leaflet;
}

function buildMap(L, el) {
  const o = origin();
  const signal = cssVar('--signal') || '#ffcc00', sign = cssVar('--sign') || '#1f3c88', ink = '#111111';
  map = L.map(el, { zoomControl: false }).setView([o.lat, o.lng], 15);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, crossOrigin: true,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  L.circle([o.lat, o.lng], { radius: kmForWalkMinutes(state.settings.nearMinutes) * 1000, color: sign, weight: 2, dashArray: '6 6', fillOpacity: 0.04 }).addTo(map);
  youMarker = L.circleMarker([o.lat, o.lng], { radius: 9, color: '#ffffff', weight: 3, fillColor: sign, fillOpacity: 1 })
    .addTo(map).bindPopup(o.you ? 'You are here' : esc(state.ctx.stop.hotel.name));
  const items = nearby(o);
  for (const p of items) {
    const food = p.category === 'food';
    L.circleMarker([p.lat, p.lng], { radius: 8, color: food ? ink : sign, weight: 2, fillColor: food ? signal : '#ffffff', fillOpacity: 1 })
      .addTo(map)
      .bindPopup(`<b>${esc(p.name)}</b><br>${esc(CAT[p.category] || '')}${p.reason ? '<br>' + esc(p.reason) : ''}<br><a href="${gmapsSearch(p)}" target="_blank" rel="noopener">Open in Google Maps</a>`);
  }
  if (items.length) map.fitBounds(L.latLngBounds([[o.lat, o.lng], ...items.map(p => [p.lat, p.lng])]).pad(0.15), { maxZoom: 16 });
}
