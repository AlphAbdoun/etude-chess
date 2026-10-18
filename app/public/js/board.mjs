// A light chessboard: SVG pieces, arrows, class badge, click and drag moves.
import { chipInner, colorOf } from './classes.mjs';

const FILES = 'abcdefgh';

// Right-click annotations, as on chess.com / Lichess. Modifiers pick the colour.
const MARK_COLORS = {
  red: 'rgba(235, 97, 80, .8)',
  green: 'rgba(21, 140, 50, .8)',
  blue: 'rgba(40, 110, 220, .8)',
  orange: 'rgba(255, 170, 0, .85)',
};
function markColor(e, isArrow) {
  if (e.shiftKey) return 'green';
  if (e.ctrlKey || e.metaKey) return 'blue';
  if (e.altKey) return isArrow ? 'red' : 'orange';
  return isArrow ? 'orange' : 'red';
}

export function parseFen(fen) {
  const map = new Map();
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += +ch;
      else { map.set(FILES[f] + (8 - r), (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase()); f++; }
    }
  });
  return map;
}

export class Board {
  constructor(el, { onMove } = {}) {
    this.el = el;
    this.onMove = onMove;
    this.orientation = 'w';
    this.state = { fen: '8/8/8/8/8/8/8/8 w - - 0 1' };
    this.selected = null;
    el.classList.add('board');
    el.innerHTML = '<div class="squares"></div><div class="marks"></div><div class="pieces"></div><svg class="arrows" viewBox="0 0 800 800"></svg><svg class="user-arrows" viewBox="0 0 800 800"></svg>';
    this.squaresEl = el.querySelector('.squares');
    this.piecesEl = el.querySelector('.pieces');
    this.arrowsEl = el.querySelector('.arrows');
    this.marksEl = el.querySelector('.marks');
    this.userArrowsEl = el.querySelector('.user-arrows');
    this.marks = new Map();       // square -> colour name
    this.userArrows = new Map();  // "e2e4" -> colour name
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.buildSquares();
    this.bindPointer();
  }

  coords(sq) {
    const f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
    return this.orientation === 'w' ? { col: f, row: 7 - r } : { col: 7 - f, row: r };
  }

  buildSquares() {
    this.squaresEl.innerHTML = '';
    this.sqEls = new Map();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const f = this.orientation === 'w' ? col : 7 - col;
        const r = this.orientation === 'w' ? 7 - row : row;
        const sq = FILES[f] + (r + 1);
        const el = document.createElement('div');
        el.className = 'sq' + ((f + r) % 2 === 0 ? ' d' : '');
        el.dataset.sq = sq;
        if (col === 0) el.insertAdjacentHTML('beforeend', `<span class="coord rank">${r + 1}</span>`);
        if (row === 7) el.insertAdjacentHTML('beforeend', `<span class="coord file">${FILES[f]}</span>`);
        this.squaresEl.append(el);
        this.sqEls.set(sq, el);
      }
    }
  }

  setOrientation(color) {
    if (color === this.orientation) return;
    this.orientation = color;
    this.buildSquares();
    this.render({ ...this.state, animate: null });
    this.drawMarks();
  }

  // state: { fen, lastMove, hl, badge:{sq, cls}, arrows:[{from,to,color}], check, dests:Map, animate:{from,to} }
  render(state) {
    const prev = this.state;
    this.state = state;
    if (prev.fen !== state.fen) { this.marks.clear(); this.userArrows.clear(); }
    this.drawMarks();
    this.selected = null;
    // highlights
    for (const [sq, el] of this.sqEls) {
      el.querySelectorAll('.hl,.dot,.ring').forEach((n) => n.remove());
      el.classList.remove('check', 'sel');
    }
    if (state.lastMove) {
      for (const sq of [state.lastMove.from, state.lastMove.to]) {
        const hl = document.createElement('i');
        hl.className = 'hl';
        if (state.hl) hl.style.setProperty('--hl', state.hl);
        this.sqEls.get(sq)?.prepend(hl);
      }
    }
    if (state.check) this.sqEls.get(state.check)?.classList.add('check');
    this.el.classList.toggle('interactive', !!state.dests);

    // pieces
    const map = parseFen(state.fen);
    this.piecesEl.innerHTML = '';
    this.pieceEls = new Map();
    const anim = state.animate && prev.fen !== state.fen ? state.animate : null;
    for (const [sq, p] of map) {
      const el = document.createElement('div');
      el.className = 'piece';
      el.style.backgroundImage = `url(/pieces/${p}.svg)`;
      const target = this.coords(sq);
      if (anim && sq === anim.to) {
        const from = this.coords(anim.from);
        el.style.transform = `translate(${from.col * 100}%, ${from.row * 100}%)`;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          el.classList.add('anim');
          el.style.transform = `translate(${target.col * 100}%, ${target.row * 100}%)`;
        }));
      } else {
        el.style.transform = `translate(${target.col * 100}%, ${target.row * 100}%)`;
      }
      this.piecesEl.append(el);
      this.pieceEls.set(sq, el);
    }

    // badge
    this.el.querySelector('.badge')?.remove();
    if (state.badge) {
      const { col, row } = this.coords(state.badge.sq);
      const b = document.createElement('div');
      b.className = 'badge';
      b.style.left = `${(col + 1) * 12.5}%`;
      b.style.top = `${row * 12.5}%`;
      b.style.background = colorOf(state.badge.cls);
      b.innerHTML = chipInner(state.badge.cls);
      this.el.append(b);
    }
    this.drawArrows(state.arrows || []);
  }

  drawArrows(arrows) {
    let svg = '';
    for (const a of arrows) {
      const p1 = this.coords(a.from), p2 = this.coords(a.to);
      const x1 = p1.col * 100 + 50, y1 = p1.row * 100 + 50, x2 = p2.col * 100 + 50, y2 = p2.row * 100 + 50;
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
      const ux = dx / len, uy = dy / len;
      const w = a.width || 15, head = 38, hw = 28;
      const sx = x1 + ux * 22, sy = y1 + uy * 22;
      const ex = x2 - ux * 8, ey = y2 - uy * 8;
      const bx = ex - ux * head, by = ey - uy * head;
      const nx = -uy, ny = ux;
      const pts = [
        [sx + nx * w / 2, sy + ny * w / 2], [bx + nx * w / 2, by + ny * w / 2], [bx + nx * hw, by + ny * hw],
        [ex, ey], [bx - nx * hw, by - ny * hw], [bx - nx * w / 2, by - ny * w / 2], [sx - nx * w / 2, sy - ny * w / 2],
      ].map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
      svg += `<polygon points="${pts}" fill="${a.color || 'var(--line)'}" opacity="${a.opacity ?? 0.85}" stroke-linejoin="round"/>`;
    }
    this.arrowsEl.innerHTML = svg;
  }

  clearMarks() {
    if (!this.marks.size && !this.userArrows.size) return;
    this.marks.clear(); this.userArrows.clear(); this.drawMarks();
  }

  drawMarks(preview) {
    this.marksEl.innerHTML = [...this.marks].map(([sq, c]) => {
      const { col, row } = this.coords(sq);
      return `<i style="left:${col * 12.5}%;top:${row * 12.5}%;background:${MARK_COLORS[c]}"></i>`;
    }).join('');
    const arrows = [...this.userArrows].map(([k, c]) => ({ from: k.slice(0, 2), to: k.slice(2, 4), color: c }));
    if (preview) arrows.push(preview);
    this.userArrowsEl.innerHTML = arrows.map((a) => this.arrowPath(a.from, a.to, MARK_COLORS[a.color])).join('');
  }

  // Stroked arrow; knight jumps bend into an L like chess.com's.
  arrowPath(from, to, color) {
    const p1 = this.coords(from), p2 = this.coords(to);
    const c = (p) => [p.col * 100 + 50, p.row * 100 + 50];
    const [x1, y1] = c(p1), [x2, y2] = c(p2);
    const dc = Math.abs(p2.col - p1.col), dr = Math.abs(p2.row - p1.row);
    const pts = [[x1, y1]];
    if ((dc === 1 && dr === 2) || (dc === 2 && dr === 1)) pts.push(dr === 2 ? [x1, y2] : [x2, y1]);
    pts.push([x2, y2]);
    const [ax, ay] = pts[pts.length - 2];
    const len = Math.hypot(x2 - ax, y2 - ay), ux = (x2 - ax) / len, uy = (y2 - ay) / len;
    const head = 34, hw = 26, tip = [x2 - ux * 6, y2 - uy * 6];
    const base = [tip[0] - ux * head, tip[1] - uy * head];
    const line = [...pts.slice(0, -1), base];
    if (pts.length === 2) { const [sx, sy] = pts[0]; line[0] = [sx + ux * 18, sy + uy * 18]; }
    const nx = -uy, ny = ux;
    const d = 'M' + line.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' L');
    const tri = [[base[0] + nx * hw, base[1] + ny * hw], tip, [base[0] - nx * hw, base[1] - ny * hw]].map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
    return `<g fill="${color}" stroke="${color}"><path d="${d}" fill="none" stroke-width="16" stroke-linejoin="miter"/><polygon points="${tri}" stroke="none"/></g>`;
  }

  squareAt(x, y) {
    const r = this.el.getBoundingClientRect();
    const col = Math.floor(((x - r.left) / r.width) * 8), row = Math.floor(((y - r.top) / r.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    const f = this.orientation === 'w' ? col : 7 - col;
    const rank = this.orientation === 'w' ? 8 - row : row + 1;
    return FILES[f] + rank;
  }

  select(sq) {
    for (const el of this.sqEls.values()) { el.classList.remove('sel'); el.querySelectorAll('.dot,.ring,.sel-hl').forEach((n) => n.remove()); }
    this.selected = sq;
    if (!sq) return;
    const el = this.sqEls.get(sq);
    el.classList.add('sel');
    const hl = document.createElement('i'); hl.className = 'hl sel-hl'; hl.style.setProperty('--hl', 'rgba(242, 201, 76, .55)'); el.prepend(hl);
    const occupied = parseFen(this.state.fen);
    for (const to of this.state.dests.get(sq) || []) {
      const d = document.createElement('i');
      d.className = occupied.has(to) ? 'ring' : 'dot';
      this.sqEls.get(to).append(d);
    }
  }

  bindPointer() {
    let drag = null;
    let draw = null;
    this.el.addEventListener('pointerdown', (e) => {
      if (e.button === 2) {
        const sq = this.squareAt(e.clientX, e.clientY);
        if (sq) { draw = { from: sq }; try { this.el.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } }
        return;
      }
      if (e.button === 0) this.clearMarks();
      if (!this.state.dests || e.button !== 0) return;
      const sq = this.squareAt(e.clientX, e.clientY);
      if (!sq) return;
      if (this.selected && sq !== this.selected && (this.state.dests.get(this.selected) || []).includes(sq)) {
        const from = this.selected; this.select(null); this.onMove?.(from, sq); return;
      }
      if (this.state.dests.has(sq)) {
        this.select(sq);
        const pieceEl = this.pieceEls.get(sq);
        const r = this.el.getBoundingClientRect();
        drag = { from: sq, el: pieceEl, r, moved: false, x: e.clientX, y: e.clientY };
        try { this.el.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      } else this.select(null);
    });
    this.el.addEventListener('pointermove', (e) => {
      if (draw) {
        const to = this.squareAt(e.clientX, e.clientY);
        this.drawMarks(to && to !== draw.from ? { from: draw.from, to, color: markColor(e, true) } : null);
        return;
      }
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      drag.moved = true;
      const s = drag.r.width / 8;
      drag.el.classList.add('drag');
      drag.el.style.transform = `translate(${e.clientX - drag.r.left - s / 2}px, ${e.clientY - drag.r.top - s / 2}px)`;
    });
    const end = (e) => {
      if (draw) {
        const from = draw.from; draw = null;
        const to = this.squareAt(e.clientX, e.clientY);
        if (e.type === 'pointerup' && to) {
          if (to === from) {
            const c = markColor(e, false);
            if (this.marks.get(from) === c) this.marks.delete(from); else this.marks.set(from, c);
          } else {
            const k = from + to, c = markColor(e, true);
            if (this.userArrows.get(k) === c) this.userArrows.delete(k); else this.userArrows.set(k, c);
          }
        }
        this.drawMarks();
        return;
      }
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.moved) return;
      const to = this.squareAt(e.clientX, e.clientY);
      d.el.classList.remove('drag');
      if (to && to !== d.from && (this.state.dests.get(d.from) || []).includes(to)) {
        const t = this.coords(to);
        d.el.style.transform = `translate(${t.col * 100}%, ${t.row * 100}%)`;
        this.select(null);
        this.onMove?.(d.from, to, true);
      } else {
        const c = this.coords(d.from);
        d.el.style.transform = `translate(${c.col * 100}%, ${c.row * 100}%)`;
      }
    };
    this.el.addEventListener('pointerup', end);
    this.el.addEventListener('pointercancel', end);
  }
}

// Static diagram in the printed-journal style: hatched dark squares, framed.
export function diagramSVG(fen, orientation = 'w', mark) {
  const map = parseFen(fen);
  let s = `<svg viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagram">`;
  s += `<defs><pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#efebe1"/><line x1="0" y1="0" x2="0" y2="5" stroke="#1a1d24" stroke-width="1.6"/></pattern></defs>`;
  s += `<rect width="400" height="400" fill="#efebe1"/>`;
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    if ((row + col) % 2 === 1) s += `<rect x="${col * 50}" y="${row * 50}" width="50" height="50" fill="url(#hatch)"/>`;
  }
  if (mark) {
    for (const sq of mark) {
      const f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
      const col = orientation === 'w' ? f : 7 - f, row = orientation === 'w' ? 7 - r : r;
      s += `<rect x="${col * 50 + 2}" y="${row * 50 + 2}" width="46" height="46" fill="none" stroke="#1a1d24" stroke-width="3" stroke-dasharray="6 4"/>`;
    }
  }
  for (const [sq, p] of map) {
    const f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
    const col = orientation === 'w' ? f : 7 - f, row = orientation === 'w' ? 7 - r : r;
    s += `<rect x="${col * 50 + 4}" y="${row * 50 + 4}" width="42" height="42" fill="#efebe1"/>`;
    s += `<image href="/pieces/${p}.svg" x="${col * 50}" y="${row * 50}" width="50" height="50"/>`;
  }
  s += `<rect x="1" y="1" width="398" height="398" fill="none" stroke="#1a1d24" stroke-width="2"/></svg>`;
  return s;
}
