// Sights: the curated must-see list for the current city (or every place we saved), with ticks.
import { state, app, placesFor, saveSettings, measureFrom } from '../state.js';
import { esc, label, placeRow, segmented, followMe } from '../ui.js';
import { distanceKm } from '../geo.js';

const CATS = [['all', 'All'], ['sight', 'Sights'], ['food', 'Food'], ['romantic', 'Romantic'], ['photo', 'Photo']];
let drawn = null; // the point the list was sorted from

export default {
  precise: true,
  render() {
    const stop = state.ctx.stop, { done } = state;
    const { mustCat: cat, mustAll: everything } = state.settings;
    const city = placesFor(), must = city.filter(p => p.cant_miss);
    // Not done before done, must-see before the rest, then nearest: to you if GPS puts you in this city,
    // otherwise to the hotel (the station on a day stop), so the list reads as a walking order from base.
    const from = drawn = measureFrom();
    const list = (everything ? city : must).filter(p => cat === 'all' || p.category === cat).sort((a, b) =>
      (done.has(a.id) - done.has(b.id)) || (!!b.cant_miss - !!a.cant_miss) || distanceKm(from, a) - distanceKm(from, b));

    return `${label(`${everything ? 'All places' : 'Must-see'} in ${stop.local || stop.city}`, `<span id="mustCount">${must.filter(p => done.has(p.id)).length}</span> of ${must.length} must-see done`)}
      <div class="segs-bar" aria-hidden="true">${must.map(p => `<i data-seg="${esc(p.id)}"${done.has(p.id) ? ' class="on"' : ''}></i>`).join('')}</div>
      ${stop.intro ? `<p class="intro">${esc(stop.intro)}</p>` : ''}
      <div class="controls">
        ${segmented([['must', `Must-see (${must.length})`], ['all', `Everything (${city.length})`]], everything ? 'all' : 'must', 'scope', 'Which places')}
        ${segmented(CATS, cat, 'cat', 'Category')}
      </div>
      <p class="hint">Nearest to ${esc(from.name)} first.</p>
      <div class="list">${list.map(p => placeRow(p, { from, done, tick: true })).join('') ||
        '<p class="empty">Nothing in this category. Try All.</p>'}</div>`;
  },

  bind(root) {
    root.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { saveSettings({ mustCat: b.dataset.cat }); app.render(); });
    root.querySelectorAll('[data-scope]').forEach(b => b.onclick = () => { saveSettings({ mustAll: b.dataset.scope === 'all' }); app.render(); });
  },

  /** A place was ticked: keep the count in step without redrawing the list (that would move it under your thumb). */
  onDone(id, on) {
    document.querySelector(`[data-seg="${CSS.escape(id)}"]`)?.classList.toggle('on', on);
    document.getElementById('mustCount').textContent = document.querySelectorAll('.segs-bar i.on').length;
  },
  onTick: () => true, // nothing here depends on the clock
  onPos: () => followMe(drawn, measureFrom()),
};
