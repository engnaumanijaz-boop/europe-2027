// Sights: the curated must-see list for the current city (or every place we saved), with ticks.
import { esc, label, placeRow, segmented } from '../ui.js';
import { distanceKm } from '../geo.js';
import { placesFor, saveSettings, toggleDone, render as rerender } from '../app.js';

const CATS = [['all', 'All'], ['sight', 'Sights'], ['food', 'Food'], ['romantic', 'Romantic'], ['photo', 'Photo']];

export default {
  render(state) {
    const stop = state.ctx.stop;
    const { mustCat: cat, mustAll: everything } = state.settings;
    const city = placesFor(stop.id);
    const must = city.filter(p => p.cant_miss);
    const pool = everything ? city : must;
    // Not done before done, must-see before the rest, then nearest: to you if GPS puts you in this city,
    // otherwise to the hotel (the station on a day stop), so the list reads as a walking order from base.
    const here = state.pos && distanceKm(state.pos, { lat: stop.center[0], lng: stop.center[1] }) < stop.radius_km ? state.pos : null;
    const base = stop.hotel?.lat != null ? { lat: stop.hotel.lat, lng: stop.hotel.lng } : null;
    const from = here || base;
    const list = pool.filter(p => cat === 'all' || p.category === cat).sort((a, b) =>
      (state.done.has(a.id) - state.done.has(b.id)) || (!!b.cant_miss - !!a.cant_miss) ||
      (from ? distanceKm(from, a) - distanceKm(from, b) : 0) || (!!b.pick - !!a.pick));
    const order = here ? 'Nearest to you first.' : base ? `Nearest to the ${stop.hotel.status === 'day_stop' ? 'station' : 'hotel'} first.` : '';
    const done = must.filter(p => state.done.has(p.id)).length;

    return `${label(`${everything ? 'All places' : 'Must-see'} in ${stop.local || stop.city}`, `${done} of ${must.length} must-see done`)}
      <div class="segs-bar" aria-hidden="true">${must.map(p => `<i data-seg="${esc(p.id)}"${state.done.has(p.id) ? ' class="on"' : ''}></i>`).join('')}</div>
      ${stop.intro ? `<p class="intro">${esc(stop.intro)}</p>` : ''}
      <div class="controls">
        ${segmented([['must', `Must-see (${must.length})`], ['all', `Everything (${city.length})`]], everything ? 'all' : 'must', 'scope', 'Which places')}
        ${segmented(CATS, cat, 'cat', 'Category')}
      </div>
      ${order ? `<p class="hint">${order}</p>` : ''}
      <div class="list">${list.map(p => placeRow(p, { pos: here, done: state.done, tick: true })).join('') ||
        '<p class="empty">Nothing in this category. Try All.</p>'}</div>`;
  },

  onTick() { return true; }, // nothing here depends on the clock

  bind(root) {
    root.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { saveSettings({ mustCat: b.dataset.cat }); rerender(); });
    root.querySelectorAll('[data-scope]').forEach(b => b.onclick = () => { saveSettings({ mustAll: b.dataset.scope === 'all' }); rerender(); });
    root.querySelectorAll('[data-tick]').forEach(b => b.onclick = e => {
      e.stopPropagation();
      toggleDone(b.dataset.tick);
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', on);
      b.closest('.place').classList.toggle('done', on);
      root.querySelector(`[data-seg="${CSS.escape(b.dataset.tick)}"]`)?.classList.toggle('on', on);
      // Keep "2 of 5 must-see done" in step without rebuilding the list (that would jump the scroll).
      const count = root.querySelector('.label small');
      if (count) count.textContent = `${root.querySelectorAll('.segs-bar i.on').length} of ${root.querySelectorAll('.segs-bar i').length} must-see done`;
      if (on && navigator.vibrate) navigator.vibrate(15);
    });
  },
};
