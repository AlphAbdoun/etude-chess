export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const api = {
  async get(path) { const r = await fetch(path); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || r.statusText); return r.json(); },
  async post(path, body = {}) { const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return r.json(); },
};

export function timeControl(tc) {
  if (!tc || tc === '-') return 'Untimed';
  if (tc.includes('/')) { const d = +tc.split('/')[1]; return `${Math.round(d / 86400)} day${d >= 172800 ? 's' : ''}`; }
  const [base, inc] = tc.split('+').map(Number);
  const m = base / 60;
  const b = m >= 1 ? (Number.isInteger(m) ? m : m.toFixed(1)) : `${base}s`;
  return inc ? `${b}+${inc}` : `${b} min`;
}

export function fmtClock(sec) {
  if (sec === null || sec === undefined) return '';
  if (sec >= 3600) { const h = Math.floor(sec / 3600); const m = Math.floor((sec % 3600) / 60); return `${h}:${String(m).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`; }
  const m = Math.floor(sec / 60); const s = sec % 60;
  return sec < 20 ? `${m}:${s.toFixed(1).padStart(4, '0')}` : `${m}:${String(Math.floor(s)).padStart(2, '0')}`;
}

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const shortFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
export function fmtDate(epoch, short) {
  const d = new Date(epoch * 1000);
  if (short && d.getFullYear() === new Date().getFullYear()) return shortFmt.format(d);
  return dateFmt.format(d);
}

export function ago(ms) {
  if (!ms) return 'Never synced';
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'Synced just now';
  if (s < 3600) return `Synced ${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `Synced ${Math.floor(s / 3600)} h ago`;
  return `Synced ${Math.floor(s / 86400)} d ago`;
}

let toastTimer;
export function toast(msg, ms = 2600) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

export const side = (color, title) => `<img class="side" src="/pieces/${color}K.svg" alt="${color === 'w' ? 'White' : 'Black'}" title="${title || (color === 'w' ? 'White' : 'Black')}">`;

// Accuracy for one side: chess.com's official figure when it has one, else Étude's estimate.
export function accuracyOf(g, color = g.color) {
  const cc = g.chesscomAccuracies?.[color];
  if (cc !== undefined && cc !== null) return { value: cc, source: 'chess.com' };
  const own = g.analysis?.accuracy?.[color];
  return own !== undefined && own !== null ? { value: own, source: 'etude' } : null;
}

export const icon = (id, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="#${id}"/></svg>`;

export const HOW = {
  checkmated: 'checkmate', resigned: 'resignation', timeout: 'on time', abandoned: 'abandoned',
  agreed: 'agreement', repetition: 'repetition', stalemate: 'stalemate', insufficient: 'insufficient material',
  '50move': '50-move rule', timevsinsufficient: 'time vs. insufficient', win: '', lose: '', kingofthehill: 'king of the hill',
};
