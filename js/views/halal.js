// Eat: curated halal, veg and seafood places for the city, plus a live OpenStreetMap search.
import { esc, label, placeRow, liveRow, segmented, phraseBlock, bindPhrases, HALAL, HALAL_RANK } from '../ui.js';
import { distanceKm } from '../geo.js';
import { halalNear } from '../overpass.js';
import { placesFor, saveSettings, render as rerender } from '../app.js';

const SWEETS_TIP = 'Gelato and sweets are usually fine, but skip rum, liqueur and zabaione flavours, and watch for gelatin in pastries and gummies.';

let live = { key: null, status: 'idle', items: [], note: '' };

function searchPoint(state) {
  const stop = state.ctx.stop;
  if (state.pos && distanceKm(state.pos, { lat: stop.center[0], lng: stop.center[1] }) < stop.radius_km) return { pos: state.pos, label: 'you' };
  const h = stop.hotel;
  if (h?.lat) return { pos: { lat: h.lat, lng: h.lng }, label: h.status === 'day_stop' ? 'the station' : 'the hotel' };
  return { pos: { lat: stop.center[0], lng: stop.center[1] }, label: `central ${stop.city}` };
}

export default {
  render(state) {
    const stop = state.ctx.stop;
    const show = state.settings.showUnverified;
    const sp = searchPoint(state);
    const curated = placesFor(stop.id)
      .filter(p => p.halal && HALAL_RANK[p.halal.status] !== undefined)
      .filter(p => show || p.halal.status !== 'unverified')
      .sort((a, b) => (HALAL_RANK[a.halal.status] - HALAL_RANK[b.halal.status]) || (distanceKm(sp.pos, a) - distanceKm(sp.pos, b)));

    let html = `${label(`Eat in ${stop.local || stop.city}`, 'halal, veg and seafood')}
      ${stop.halal_tips ? `<p class="intro">${esc(stop.halal_tips)}</p>` : ''}
      ${phraseBlock(state.help, 'food', stop.country)}
      <div class="controls">${segmented([['hide', 'Confirmed only'], ['show', 'Include not verified']], show ? 'show' : 'hide', 'unv', 'Which places')}</div>`;

    const groups = [...new Set(curated.map(p => p.halal.status))];
    for (const g of groups) {
      const items = curated.filter(p => p.halal.status === g);
      html += `${label(HALAL[g], String(items.length))}<div class="list">${items.map(p =>
        placeRow(p, { pos: sp.label === 'you' ? sp.pos : null, done: state.done, tick: !!p.cant_miss })).join('')}</div>`;
    }
    if (!curated.length) html += `<p class="empty">No saved places to eat in ${esc(stop.city)} yet. Try the live search.</p>`;

    html += `${label('Live search', 'OpenStreetMap')}
      <p class="hint">Lower confidence. Halal tags on OpenStreetMap are patchy, and "ask" places are kebab, Middle-Eastern or South Asian spots that are often, but not always, halal. Ask before you order.</p>
      <div class="actions"><button type="button" class="btn primary" data-live="1500">Search 1.5 km around ${esc(sp.label)}</button><button type="button" class="btn" data-live="3000">3 km</button></div>
      <div id="live">${renderLive(state, sp)}</div>
      ${label('Sweets')}
      <p class="intro">${esc(SWEETS_TIP)}</p>`;
    return html;
  },

  bind(root, state) {
    bindPhrases(root, state.help, state.ctx.stop.country);
    root.querySelectorAll('[data-unv]').forEach(b => b.onclick = () => { saveSettings({ showUnverified: b.dataset.unv === 'show' }); rerender(); });
    root.querySelectorAll('[data-live]').forEach(b => b.onclick = async () => {
      const sp = searchPoint(state);
      live = { key: state.ctx.stop.id, status: 'loading', items: [], note: '' };
      root.querySelector('#live').innerHTML = renderLive(state, sp);
      try {
        const r = await halalNear(sp.pos, +b.dataset.live);
        live = { key: state.ctx.stop.id, status: 'ok', items: r.items,
          note: r.stale ? `Offline: showing results saved ${new Date(r.cachedAt).toLocaleString()}` : r.cachedAt ? 'Saved in the last 24 hours' : '' };
      } catch {
        live = { key: state.ctx.stop.id, status: 'error', items: [], note: navigator.onLine ? 'The OpenStreetMap server is busy. Try again in a minute.' : 'You’re offline. Live search needs internet.' };
      }
      const el = document.querySelector('#live');
      if (el) el.innerHTML = renderLive(state, searchPoint(state));
    });
  },
  onPos() { return true; },
  onTick() { return true; },
};

function renderLive(state, sp) {
  if (live.key !== state.ctx.stop.id || live.status === 'idle') return '';
  if (live.status === 'loading') return '<p class="empty loading">Searching OpenStreetMap. The servers are free, so this can take a minute.</p>';
  if (live.status === 'error') return `<p class="empty warn">${esc(live.note)}</p>`;
  const sorted = [...live.items].sort((a, b) => (a.tier === 'tagged' ? 0 : 1) - (b.tier === 'tagged' ? 0 : 1) || distanceKm(sp.pos, a) - distanceKm(sp.pos, b));
  return (live.note ? `<p class="hint">${esc(live.note)}</p>` : '') +
    (sorted.length ? `<div class="list">${sorted.slice(0, 40).map(p => liveRow(p, sp.pos)).join('')}</div>` : '<p class="empty">Nothing tagged nearby. Try 3 km, or the saved list above.</p>');
}
