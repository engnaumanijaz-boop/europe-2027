// A live OpenStreetMap search with its results list, shared by Eat (halal food) and Pray (mosques).
import { state, measureFrom } from './state.js';
import { esc, liveRow } from './ui.js';
import { distanceKm } from './geo.js';

/** opts: id of the results box, find(pos, radius), intro and empty texts, limit, tier(item) to sort before distance. */
export function liveSearch({ id, find, intro = '', empty, limit, tier = () => 0 }) {
  let run = { stop: null, status: 'idle', items: [], note: '' };

  function results() {
    if (run.stop !== state.ctx.stop.id || run.status === 'idle') return '';
    if (run.status === 'loading') return '<p class="empty loading">Searching OpenStreetMap. The servers are free, so this can take half a minute.</p>';
    if (run.status === 'error') return `<p class="empty warn">${esc(run.note)}</p>`;
    const from = measureFrom();
    const sorted = [...run.items].sort((a, b) => tier(a) - tier(b) || distanceKm(from, a) - distanceKm(from, b));
    return (run.note ? `<p class="hint">${esc(run.note)}</p>` : '') + (sorted.length
      ? (intro ? `<p class="hint">${esc(intro)}</p>` : '') + `<div class="list">${sorted.slice(0, limit).map(p => liveRow(p, from)).join('')}</div>`
      : `<p class="empty">${esc(empty)}</p>`);
  }

  return {
    html: () => `<div id="${id}">${results()}</div>`,
    async start(radius) {
      const mine = run = { stop: state.ctx.stop.id, status: 'loading', items: [], note: '' };
      const show = () => { const el = document.getElementById(id); if (el) el.innerHTML = results(); };
      show();
      try {
        const r = await find(measureFrom(), radius);
        const when = r.savedAt && new Date(r.savedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        Object.assign(mine, { status: 'ok', items: r.items, note: r.stale ? `No answer online, so this is a search saved on ${when}.` : when ? `Saved on ${when}.` : '' });
      } catch {
        Object.assign(mine, { status: 'error', note: navigator.onLine ? 'The OpenStreetMap servers are busy. Try Google Maps, or try again in a minute.' : 'You’re offline. Live search needs internet.' });
      }
      if (run === mine) show(); // a newer search has taken over otherwise
    },
  };
}
