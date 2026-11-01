import { $, $$, api, ago, toast } from './util.mjs';
import { renderGames } from './views/games.mjs';
import { renderReview } from './views/review.mjs';
import { renderStudies } from './views/studies.mjs';
import { renderBrilliancies } from './views/brilliancies.mjs';
import { renderInsights } from './views/insights.mjs';
import { renderSettings } from './views/settings.mjs';
import { warmUp } from './sound.mjs';

// Audio may only start after a user gesture; decode the sound files on the first one.
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, warmUp, { once: true, capture: true });

// ---------- shared store ----------
export const store = {
  state: null,
  games: [],
  queue: { running: null, queued: [] },
  lastReview: null,
  listeners: new Set(),
  emit(type, data) { for (const fn of this.listeners) fn(type, data); },
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
};

export async function refreshState() {
  store.state = await api.get('/api/state');
  store.queue = store.state.queue;
  paintChrome();
}
export async function refreshGames() {
  store.games = await api.get('/api/games');
  if (store.state) paintChrome();
  store.emit('games');
}

// ---------- theme ----------
const media = matchMedia('(prefers-color-scheme: light)');
export function applyTheme(pref = store.state?.config.theme || 'auto') {
  const resolved = pref === 'auto' ? (media.matches ? 'light' : 'dark') : pref;
  document.documentElement.dataset.theme = resolved;
}
media.addEventListener('change', () => applyTheme());

// ---------- chrome ----------
function paintChrome() {
  const { config, profile } = store.state;
  $('#userName').textContent = store.games[0]?.you.username || config.username || 'Set username';
  const av = $('#avatar');
  if (profile?.avatar) { av.style.backgroundImage = `url(${profile.avatar})`; av.textContent = ''; }
  else { av.style.backgroundImage = ''; av.textContent = (config.username[0] || '?').toUpperCase(); }
  $('#syncBtn').hidden = !config.username;
  $('#syncNote').textContent = ago(config.syncedAt);
  paintQueue();
}

function paintQueue() {
  const el = $('#queueStatus');
  const { running, queued } = store.queue;
  if (!running) { el.hidden = true; return; }
  el.hidden = false;
  const pct = running.total ? Math.round((running.done / running.total) * 100) : 0;
  const left = queued.length;
  el.innerHTML = `<span>Analysing${left ? ` · ${left} more queued` : ''}</span><span class="meter"><i style="width:${pct}%"></i></span><button class="btn btn-quiet btn-small" id="cancelQueue" type="button">Stop</button>`;
  $('#cancelQueue').onclick = () => api.post('/api/analyse/cancel');
}

export async function sync() {
  const btn = $('#syncBtn');
  if (btn.disabled) return;
  btn.disabled = true; btn.classList.add('spinning');
  $('#syncNote').textContent = 'Syncing…';
  try {
    const r = await api.post('/api/sync');
    if (!r.ok) { toast(r.message, 4500); }
    else toast(r.fetched ? `${r.games} games · ${r.fetched} month${r.fetched === 1 ? '' : 's'} updated` : `${r.games} games, all up to date`);
    await refreshState();
    await refreshGames();
  } finally {
    btn.disabled = false; btn.classList.remove('spinning');
    $('#syncNote').textContent = ago(store.state?.config.syncedAt);
  }
}
$('#syncBtn').addEventListener('click', sync);
setInterval(() => { if (store.state) $('#syncNote').textContent = ago(store.state.config.syncedAt); }, 30_000);

// ---------- server events ----------
function connectEvents() {
  const es = new EventSource('/api/events');
  es.addEventListener('sync', (e) => { store.syncing = JSON.parse(e.data); store.emit('sync', store.syncing); });
  es.addEventListener('queue', (e) => { store.queue = JSON.parse(e.data); paintQueue(); store.emit('queue', store.queue); });
  es.addEventListener('progress', (e) => {
    const p = JSON.parse(e.data);
    store.queue = { ...store.queue, running: p };
    paintQueue();
    store.emit('progress', p);
  });
  es.addEventListener('analysed', (e) => {
    const { id, summary } = JSON.parse(e.data);
    const g = store.games.find((x) => x.id === id);
    if (g) g.analysis = summary;
    store.emit('analysed', { id, summary });
  });
  es.addEventListener('error', (e) => { if (e.data) toast(`Analysis failed: ${JSON.parse(e.data).message}`, 4000); });
}

// keep the server alive while the window is open
setInterval(() => api.post('/api/heartbeat').catch(() => {}), 15_000);

// ---------- router ----------
let cleanup = null;
async function route() {
  const hash = location.hash || '#/games';
  const [, view, arg] = hash.split('?')[0].split('/');
  if (cleanup) { cleanup(); cleanup = null; }
  const main = $('#view');
  main.innerHTML = '';
  main.scrollTop = 0;
  const tab = view === 'review' ? 'review' : view;
  $$('.tabs a').forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const reviewTab = $('.tabs a[data-tab="review"]');
  reviewTab.href = store.lastReview ? `#/review/${store.lastReview}` : '#/review';
  document.body.dataset.view = view;
  if (view === 'review') {
    const id = arg || store.lastReview || store.games[0]?.id;
    if (!id) { location.hash = '#/games'; return; }
    store.lastReview = id;
    reviewTab.href = `#/review/${id}`;
    cleanup = await renderReview(main, id, arg2(hash));
  } else if (view === 'studies') cleanup = renderStudies(main);
  else if (view === 'brilliancies') cleanup = renderBrilliancies(main);
  else if (view === 'insights') cleanup = renderInsights(main);
  else if (view === 'settings') cleanup = renderSettings(main);
  else cleanup = renderGames(main);
}
function arg2(hash) { const q = hash.split('?')[1]; return Object.fromEntries(new URLSearchParams(q || '')); }
window.addEventListener('hashchange', route);

// ---------- boot ----------
(async function boot() {
  try {
    await refreshState();
  } catch {
    $('#view').innerHTML = '<div class="page"><div class="empty"><h2>Étude’s engine room isn’t answering.</h2><p>Close this window and open Étude again from the desktop icon.</p></div></div>';
    return;
  }
  applyTheme();
  connectEvents();
  await refreshGames();
  route();
  const stale = Date.now() - (store.state.config.syncedAt || 0) > 30 * 60 * 1000;
  if (stale && store.state.config.username) sync();
})();
