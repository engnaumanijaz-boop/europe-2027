// The phone's back button (and the back swipe): closes what's open on top, then returns to Today, then leaves the app.
// Each open sheet or full-screen card, and being on another tab than Today, is one step in the browser history.
import { state, app } from './state.js';

const layers = []; // how to close each thing that's open on top of the page, newest last
let steps = history.state?.steps || 0, ours = false, closing = false;
history.scrollRestoration = 'manual';

const wanted = () => layers.length + (state.tab === 'today' ? 0 : 1);

/** Makes the history match the screen. Call after switching tab, or after opening or closing something. */
export function syncBack() {
  if (ours || closing) return;
  while (steps < wanted()) history.pushState({ steps: ++steps }, '');
  if (steps > wanted()) { ours = true; history.go(wanted() - steps); } // closed with a button: drop its step too
}

export function openLayer(close) { layers.push(close); syncBack(); }
export function dropLayer(close) {
  const i = layers.indexOf(close);
  if (i >= 0) layers.splice(i, 1);
  syncBack();
}

window.addEventListener('popstate', e => {
  steps = e.state?.steps || 0;
  if (ours) { ours = false; syncBack(); return; }
  closing = true;
  while (wanted() > steps) { if (layers.length) layers.pop()(); else app.go('today'); }
  closing = false;
});
