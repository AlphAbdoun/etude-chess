// Hand-drawn SVG charts: eval graph, line over time, bars. Hover tooltips on all.
import { colorOf } from './classes.mjs';
import { formatScore, CLASSES } from './scoring.mjs';

const NS = 'http://www.w3.org/2000/svg';

export function evalGraph(wrap, { whiteWins, evals, moves, cur, onSelect }) {
  wrap.innerHTML = '<svg class="graph" preserveAspectRatio="none"></svg><div class="graph-tip"></div>';
  const svg = wrap.querySelector('svg');
  const tip = wrap.querySelector('.graph-tip');
  const W = 1000, H = 92;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const n = whiteWins.length - 1;
  const x = (i) => (n ? (i / n) * W : 0);
  const y = (p) => H - (p / 100) * H;
  const pts = whiteWins.map((p, i) => `${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(' ');
  let s = `<rect width="${W}" height="${H}" fill="var(--win-b)"/>`;
  s += `<polygon points="0,${H} ${pts} ${W},${H}" fill="var(--win-w)"/>`;
  s += `<line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="var(--t6)" stroke-width="1" vector-effect="non-scaling-stroke" stroke-dasharray="3 3"/>`;
  s += `<line class="cur" x1="${x(cur)}" x2="${x(cur)}" y1="0" y2="${H}" stroke="var(--line)" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
  s += `<line class="hover" x1="0" x2="0" y1="0" y2="${H}" stroke="var(--text-2)" stroke-width="1" vector-effect="non-scaling-stroke" opacity="0"/>`;
  svg.innerHTML = s;
  // class markers as HTML so they stay round under the stretched viewBox
  for (const m of moves) {
    if (!['blunder', 'mistake', 'miss', 'brilliant', 'great'].includes(m.cls)) continue;
    const dot = document.createElement('i');
    Object.assign(dot.style, {
      position: 'absolute', width: '8px', height: '8px', borderRadius: '50%', background: colorOf(m.cls),
      left: `${(m.ply / n) * 100}%`, top: `${12 + (1 - whiteWins[m.ply] / 100) * H}px`, transform: 'translate(-50%,-50%)',
      boxShadow: '0 0 0 2px var(--ground)', pointerEvents: 'none',
    });
    wrap.append(dot);
  }
  const hover = svg.querySelector('.hover');
  const plyAt = (e) => {
    const r = svg.getBoundingClientRect();
    return Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) / r.width) * n)));
  };
  svg.addEventListener('pointermove', (e) => {
    const i = plyAt(e);
    hover.setAttribute('x1', x(i)); hover.setAttribute('x2', x(i)); hover.setAttribute('opacity', 1);
    const m = moves[i - 1];
    tip.innerHTML = m ? `${Math.ceil(m.ply / 2)}${m.color === 'w' ? '.' : '…'} ${m.san}${CLASSES[m.cls]?.glyph ? ' ' + CLASSES[m.cls].glyph : ''} &nbsp;${formatScore(evals[i])}` : `Start ${formatScore(evals[0])}`;
    tip.style.left = `${(i / n) * 100}%`;
    tip.style.top = '10px';
    tip.classList.add('show');
  });
  svg.addEventListener('pointerleave', () => { hover.setAttribute('opacity', 0); tip.classList.remove('show'); });
  svg.addEventListener('click', (e) => onSelect(plyAt(e)));
  return {
    setCur(i) { const l = svg.querySelector('.cur'); l.setAttribute('x1', x(i)); l.setAttribute('x2', x(i)); },
  };
}

// Single-series line over time with point hover. points: [{t, v, label}]
export function timeLine(wrap, points, { height = 220, color = 'var(--text)', yFmt = (v) => v, band, marks = [] } = {}) {
  wrap.classList.add('chart-wrap');
  wrap.innerHTML = '';
  if (!points.length) { wrap.innerHTML = '<p class="muted">Not enough games yet.</p>'; return; }
  const W = Math.max(320, wrap.clientWidth || 600), H = height, pad = { l: 44, r: 16, t: 14, b: 26 };
  const t0 = points[0].t, t1 = points.at(-1).t || t0 + 1;
  const vs = points.map((p) => p.v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (band) { lo = Math.min(lo, band[0]); hi = Math.max(hi, band[1]); }
  const span = hi - lo || 10; lo -= span * 0.08; hi += span * 0.08;
  const X = (t) => pad.l + ((t - t0) / (t1 - t0 || 1)) * (W - pad.l - pad.r);
  const Y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'chart'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H);
  let s = '<g class="grid">';
  const ticks = niceTicks(lo, hi, 4);
  for (const v of ticks) s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${pad.l - 8}" y="${Y(v) + 4}" text-anchor="end">${yFmt(v)}</text>`;
  s += '</g>';
  const months = monthTicks(t0, t1, Math.floor((W - pad.l) / 90));
  for (const m of months) s += `<text x="${X(m.t)}" y="${H - 6}" text-anchor="middle">${m.label}</text>`;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join('');
  s += `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  for (const mk of marks) s += `<circle cx="${X(mk.t)}" cy="${Y(mk.v)}" r="4.5" fill="${mk.color}" stroke="var(--ground)" stroke-width="2"/>`;
  const last = points.at(-1);
  s += `<circle cx="${X(last.t)}" cy="${Y(last.v)}" r="4.5" fill="${color}" stroke="var(--ground)" stroke-width="2"/>`;
  s += `<text class="lbl-strong" x="${Math.min(X(last.t), W - pad.r)}" y="${Y(last.v) - 10}" text-anchor="end">${yFmt(last.v)}</text>`;
  s += `<line class="xh" y1="${pad.t}" y2="${H - pad.b}" stroke="var(--text-3)" stroke-dasharray="2 3" opacity="0"/><circle class="xd" r="5" fill="${color}" stroke="var(--ground)" stroke-width="2" opacity="0"/>`;
  svg.innerHTML = s;
  wrap.append(svg);
  const tip = document.createElement('div'); tip.className = 'chart-tip'; wrap.append(tip);
  const xh = svg.querySelector('.xh'), xd = svg.querySelector('.xd');
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = points[0], bd = Infinity;
    for (const p of points) { const dd = Math.abs(X(p.t) - px); if (dd < bd) { bd = dd; best = p; } }
    const cx = X(best.t), cy = Y(best.v);
    xh.setAttribute('x1', cx); xh.setAttribute('x2', cx); xh.setAttribute('opacity', 1);
    xd.setAttribute('cx', cx); xd.setAttribute('cy', cy); xd.setAttribute('opacity', 1);
    tip.innerHTML = best.label;
    tip.style.left = `${(cx / W) * 100}%`; tip.style.top = `${(cy / H) * 100}%`;
    tip.classList.add('show');
  });
  svg.addEventListener('pointerleave', () => { xh.setAttribute('opacity', 0); xd.setAttribute('opacity', 0); tip.classList.remove('show'); });
}

// Vertical bars with direct labels. bars: [{label, v, sub, color}]
export function bars(wrap, items, { height = 180, yFmt = (v) => v, max } = {}) {
  wrap.classList.add('chart-wrap');
  wrap.innerHTML = '';
  const W = Math.max(280, wrap.clientWidth || 400), H = height, pad = { l: 8, r: 8, t: 22, b: 26 };
  const top = max ?? Math.max(1, ...items.map((b) => b.v));
  const bw = (W - pad.l - pad.r) / items.length;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'chart'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H);
  let s = `<line x1="${pad.l}" x2="${W - pad.r}" y1="${H - pad.b}" y2="${H - pad.b}" stroke="var(--rule)"/>`;
  items.forEach((b, i) => {
    const h = b.v === null ? 0 : ((b.v / top) * (H - pad.t - pad.b));
    const x = pad.l + i * bw + bw * 0.18, w = bw * 0.64;
    const y = H - pad.b - h;
    if (b.v !== null && h >= 4) s += `<path d="M${x},${H - pad.b} V${y + 4} q0,-4 4,-4 h${w - 8} q4,0 4,4 V${H - pad.b} z" fill="${b.color || 'var(--text-2)'}" data-i="${i}"/>`;
    else if (b.v !== null && h > 0) s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${b.color || 'var(--text-2)'}" data-i="${i}"/>`;
    if (b.v !== null && items.length <= 12) s += `<text class="lbl-strong" x="${x + w / 2}" y="${y - 6}" text-anchor="middle">${yFmt(b.v)}</text>`;
    s += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${b.label}</text>`;
    s += `<rect x="${pad.l + i * bw}" y="${pad.t}" width="${bw}" height="${H - pad.t}" fill="transparent" data-i="${i}"/>`;
  });
  svg.innerHTML = s;
  wrap.append(svg);
  const tip = document.createElement('div'); tip.className = 'chart-tip'; wrap.append(tip);
  svg.addEventListener('pointermove', (e) => {
    const i = e.target.dataset?.i;
    if (i === undefined) { tip.classList.remove('show'); return; }
    const b = items[i];
    tip.innerHTML = b.sub || `${b.label}: ${yFmt(b.v)}`;
    tip.style.left = `${((pad.l + (+i + 0.5) * bw) / W) * 100}%`;
    tip.style.top = `${(((H - pad.b) - (b.v / top) * (H - pad.t - pad.b)) / H) * 100}%`;
    tip.classList.add('show');
  });
  svg.addEventListener('pointerleave', () => tip.classList.remove('show'));
}

function niceTicks(lo, hi, count) {
  const step0 = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) || step0;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

const mFmt = new Intl.DateTimeFormat('en-GB', { month: 'short' });
const myFmt = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit' });
function monthTicks(t0, t1, maxTicks) {
  const out = [];
  const d = new Date(t0 * 1000); d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() + 1);
  const all = [];
  while (d.getTime() / 1000 <= t1) { all.push(new Date(d)); d.setMonth(d.getMonth() + 1); }
  const every = Math.max(1, Math.ceil(all.length / Math.max(1, maxTicks)));
  all.forEach((m, i) => { if (i % every === 0) out.push({ t: m.getTime() / 1000, label: (m.getMonth() === 0 || i === 0 ? myFmt : mFmt).format(m) }); });
  return out;
}
