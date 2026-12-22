// Eat: curated halal, veg and seafood places for the city, plus live searches.
import { state, app, placesFor, saveSettings, measureFrom } from '../state.js';
import { esc, label, placeRow, segmented, phraseBlock, followMe, gmapsNear, HALAL, HALAL_RANK } from '../ui.js';
import { distanceKm } from '../geo.js';
import { halalNear } from '../overpass.js';
import { liveSearch } from '../live.js';

const SWEETS_TIP = 'Gelato and sweets are usually fine, but skip rum, liqueur and zabaione flavours, and watch for gelatin in pastries and gummies.';
const live = liveSearch({
  id: 'live', find: halalNear, limit: 40, tier: p => p.tier === 'tagged' ? 0 : 1,
  empty: 'Nothing tagged nearby. Try 3 km, Google Maps, or the saved list above.',
});
let drawn = null; // the point the list was sorted from

export default {
  precise: true,
  render() {
    const stop = state.ctx.stop, show = state.settings.showUnverified, from = drawn = measureFrom();
    const rank = p => HALAL_RANK[p.halal?.status];
    const curated = placesFor().filter(p => rank(p) !== undefined && (show || p.halal.status !== 'unverified'))
      .sort((a, b) => rank(a) - rank(b) || distanceKm(from, a) - distanceKm(from, b));
    const groups = [...new Set(curated.map(p => p.halal.status))].map(g => {
      const items = curated.filter(p => p.halal.status === g);
      return `${label(HALAL[g], String(items.length))}<div class="list">${items.map(p => placeRow(p, { from, done: state.done, tick: !!p.cant_miss })).join('')}</div>`;
    }).join('');

    return `${label(`Eat in ${stop.local || stop.city}`, 'halal, veg and seafood')}
      ${stop.halal_tips ? `<p class="intro">${esc(stop.halal_tips)}</p>` : ''}
      ${phraseBlock(state.help, 'food', stop.country)}
      <div class="controls">${segmented([['hide', 'Confirmed only'], ['show', 'Include not verified']], show ? 'show' : 'hide', 'unv', 'Which places')}</div>
      ${groups || `<p class="empty">No saved places to eat in ${esc(stop.city)} yet. Try a live search.</p>`}
      ${label('Live search', `around ${esc(from.name)}`)}
      <p class="hint">Not checked by us, so ask before you order. OpenStreetMap's halal tags are patchy: its "ask" places are kebab, Middle-Eastern or South Asian spots that are often, but not always, halal.</p>
      <div class="actions"><a class="btn primary" href="${gmapsNear('halal food', stop, from.you)}" target="_blank" rel="noopener">Search in Google Maps</a>
        <button type="button" class="btn" data-live="1500">OSM, 1.5 km</button><button type="button" class="btn" data-live="3000">OSM, 3 km</button></div>
      ${live.html()}
      ${label('Sweets')}
      <p class="intro">${esc(SWEETS_TIP)}</p>`;
  },

  bind(root) {
    root.querySelectorAll('[data-unv]').forEach(b => b.onclick = () => { saveSettings({ showUnverified: b.dataset.unv === 'show' }); app.render(); });
    root.querySelectorAll('[data-live]').forEach(b => b.onclick = () => live.start(+b.dataset.live));
  },
  onPos: () => followMe(drawn, measureFrom()),
  onTick: () => true,
};
