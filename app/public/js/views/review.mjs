import { Chess } from '../../vendor/chess.js';
import { h, esc, api, timeControl, fmtDate, fmtClock, toast, icon, side, accuracyOf, HOW } from '../util.mjs';
import { Board, parseFen, diagramSVG } from '../board.mjs';
import { evalGraph } from '../charts.mjs';
import { chip, inlineMark, colorOf, ORDER } from '../classes.mjs';
import { CLASSES, BAD, formatScore, winFor, moveAccuracy } from '../scoring.mjs';
import { store } from '../app.mjs';
import { play, soundForSan, soundPrefs, setSound } from '../sound.mjs';

const VALUE = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const START_COUNT = { P: 8, N: 2, B: 2, R: 2, Q: 1, K: 1 };

export function stipulation(color, score) {
  const side = color === 'w' ? 'White' : 'Black';
  if (score?.mate && (score.mate > 0) === (color === 'w')) return `${side} to play and mate in ${Math.abs(score.mate)}`;
  const w = winFor(score || { cp: 0 }, color);
  if (w >= 80) return `${side} to play and win`;
  if (w >= 60) return `${side} to play and keep the edge`;
  if (w >= 40) return `${side} to play and hold the balance`;
  return `${side} to play and limit the damage`;
}

export const solvedKey = (id, ply) => `solved:${id}:${ply}`;
export function isSolved(id, ply) { try { return localStorage.getItem(solvedKey(id, ply)) === '1'; } catch { return false; } }
function markSolved(id, ply) { try { localStorage.setItem(solvedKey(id, ply), '1'); } catch { /* storage unavailable */ } }

export async function renderReview(main, id, params = {}) {
  let game;
  try { game = await api.get(`/api/games/${id}`); } catch {
    main.innerHTML = '<div class="page"><div class="empty"><h2>That game isn’t in your library.</h2><p>It may belong to another username. <a href="#/games">Back to your games</a>.</p></div></div>';
    return () => {};
  }

  // ----- parse the game -----
  const chess = new Chess();
  chess.loadPgn(game.pgn);
  const history = chess.history({ verbose: true });
  const fens = [history[0]?.before || chess.fen(), ...history.map((m) => m.after)];
  const clocks = [...game.pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)].map((m) => +m[1] * 3600 + +m[2] * 60 + +m[3]);
  const baseClock = parseFloat(String(game.timeControl).split('+')[0]) || null;
  const N = history.length;

  const S = {
    ply: params.ply !== undefined ? Math.min(N, +params.ply) : 0,
    orientation: game.color,
    tab: 'summary',
    mode: 'game',      // game | explore | solve
    variation: null,   // { basePly, moves: [{san, from, to, fen}], idx }
    solve: null,
    playing: null,
    liveOn: false,
  };
  let A = game.analysis;

  // ----- layout -----
  main.innerHTML = `
  <div class="review">
    <div class="stage">
      <div class="player" id="pTop"></div>
      <div class="evalbar" id="evalbar"><div class="fill"></div><span class="lbl"></span></div>
      <div class="board-wrap"><div id="board"></div></div>
      <div class="player" id="pBottom"></div>
      <div class="controls">
        <div class="group">
          <button class="icon-btn" data-act="first" title="Start (Home)" aria-label="Start">${icon('i-first')}</button>
          <button class="icon-btn" data-act="prev" title="Previous (←)" aria-label="Previous move">${icon('i-prev')}</button>
          <button class="icon-btn" data-act="play" title="Autoplay" aria-label="Autoplay">${icon('i-play')}</button>
          <button class="icon-btn" data-act="next" title="Next (→)" aria-label="Next move">${icon('i-next')}</button>
          <button class="icon-btn" data-act="last" title="End (End)" aria-label="End">${icon('i-last')}</button>
        </div>
        <div class="group">
          <button class="icon-btn" data-act="live" title="Live engine lines (E)" aria-label="Live engine" aria-pressed="false">${icon('i-eye')}</button>
          <button class="icon-btn" data-act="flip" title="Flip board (F)" aria-label="Flip board">${icon('i-flip')}</button>
        </div>
      </div>
    </div>
    <aside class="panel">
      <div class="gamehead" id="head"></div>
      <div class="graph-wrap" id="graph"></div>
      <div id="verdict"></div>
      <div style="display:grid;grid-template-rows:auto 1fr;min-height:0">
        <div class="ptabs" role="tablist">
          <button role="tab" data-tab="summary">Summary</button>
          <button role="tab" data-tab="moves">Moves</button>
        </div>
        <div class="ptab-body" id="tabBody"></div>
      </div>
    </aside>
  </div>`;
  const $ = (s) => main.querySelector(s);
  const board = new Board($('#board'), { onMove: userMove });
  board.setOrientation(S.orientation);
  let graph = null;

  // ----- header -----
  function paintHead() {
    const w = game.color === 'w' ? game.you : game.opp, b = game.color === 'w' ? game.opp : game.you;
    const score = game.result === 'draw' ? '½–½' : (game.result === 'win') === (game.color === 'w') ? '1–0' : '0–1';
    const how = HOW[game.how] ?? game.how;
    $('#head').innerHTML = `
      <div class="vs"><span>${esc(w.username)} <span class="elo num">${w.rating ?? ''}</span></span><span class="muted">–</span><span>${esc(b.username)} <span class="elo num">${b.rating ?? ''}</span></span><span class="score num">${score}</span></div>
      <div class="meta"><span>No. ${game.number}</span><span>${(game.timeClass === 'bot' ? 'vs bot' : game.timeClass[0].toUpperCase() + game.timeClass.slice(1))} · ${timeControl(game.timeControl)}</span><span>${fmtDate(game.endTime)}</span>${how ? `<span>by ${esc(how)}</span>` : ''}<span title="${esc(game.opening)}">${esc(game.opening)}</span>${game.url ? `<a href="${game.url}" target="_blank" rel="noreferrer">chess.com ${icon('i-ext')}</a>` : ''}${game.imported ? '<button class="linkish" data-act="remove" type="button">Remove imported game</button>' : ''}</div>`;
  }

  // ----- position helpers -----
  function current() {
    if (S.mode === 'solve') return { fen: S.solve.fen, last: S.solve.last || null };
    if (S.mode === 'explore' && S.variation) {
      const v = S.variation;
      if (v.idx < 0) return { fen: fens[v.basePly], last: v.basePly ? history[v.basePly - 1] : null };
      return { fen: v.moves[v.idx].fen, last: v.moves[v.idx] };
    }
    return { fen: fens[S.ply], last: S.ply ? history[S.ply - 1] : null };
  }

  function dests(fen) {
    const c = new Chess(fen);
    const map = new Map();
    for (const m of c.moves({ verbose: true })) { if (!map.has(m.from)) map.set(m.from, []); map.get(m.from).push(m.to); }
    return map;
  }
  function checkSquare(fen) {
    const c = new Chess(fen);
    if (!c.inCheck()) return null;
    const turn = c.turn();
    for (const [sq, p] of parseFen(fen)) if (p === turn + 'K') return sq;
    return null;
  }

  // ----- board paint -----
  function paintBoard(animate) {
    const { fen, last } = current();
    const am = S.mode === 'game' && A && S.ply ? A.moves[S.ply - 1] : null;
    const arrows = [];
    if (am && am.bestUci && am.bestUci !== am.uci && !['book', 'forced', 'best'].includes(am.cls)) {
      arrows.push({ from: am.bestUci.slice(0, 2), to: am.bestUci.slice(2, 4), color: 'var(--line)', opacity: 0.8 });
    }
    if (S.liveBest && (S.mode !== 'game' || S.liveOn)) arrows.push({ from: S.liveBest.slice(0, 2), to: S.liveBest.slice(2, 4), color: 'var(--line)', opacity: 0.7 });
    if (S.mode === 'solve' && S.solve.reveal) arrows.push({ from: S.solve.bestUci.slice(0, 2), to: S.solve.bestUci.slice(2, 4), color: 'var(--c-best)', opacity: 0.85 });
    board.render({
      fen,
      lastMove: last ? { from: last.from, to: last.to } : null,
      hl: am && BAD.has(am.cls) ? `color-mix(in srgb, ${colorOf(am.cls)} 45%, transparent)` : null,
      badge: am ? { sq: am.to, cls: am.cls } : (S.mode === 'solve' && S.solve.badge ? S.solve.badge : null),
      arrows,
      check: checkSquare(fen),
      dests: S.mode === 'solve' && S.solve.done ? null : dests(fen),
      animate: animate && last ? { from: last.from, to: last.to } : null,
    });
    paintPlayers(fen);
    paintEvalBar();
  }

  function paintPlayers(fen) {
    const counts = { w: {}, b: {} };
    for (const p of parseFen(fen).values()) counts[p[0]][p[1]] = (counts[p[0]][p[1]] || 0) + 1;
    const captured = (by) => { // pieces `by` has taken from the other side
      const other = by === 'w' ? 'b' : 'w';
      let html = '', pts = 0;
      for (const t of ['Q', 'R', 'B', 'N', 'P']) {
        const n = Math.max(0, START_COUNT[t] - (counts[other][t] || 0));
        for (let i = 0; i < n; i++) html += `<img src="/pieces/${other}${t}.svg" alt="">`;
        pts += n * VALUE[t];
      }
      return { html, pts };
    };
    const cw = captured('w'), cb = captured('b');
    const ply = S.mode === 'game' ? S.ply : (S.mode === 'explore' ? S.variation.basePly : S.solve.ply - 1);
    const clockAt = (color) => {
      for (let i = ply - 1; i >= 0; i--) if (history[i].color === color) return clocks[i];
      return baseClock;
    };
    const turn = fen.split(' ')[1];
    const strip = (color) => {
      const p = color === game.color ? game.you : game.opp;
      const cap = color === 'w' ? cw : cb, other = color === 'w' ? cb : cw;
      const diff = cap.pts - other.pts;
      const clk = clockAt(color);
      const low = clk !== null && baseClock && clk < Math.max(10, baseClock * 0.1);
      return `${side(color)}<span class="name">${esc(p.username)}</span><span class="rating num">${p.rating ?? ''}</span>
        <span class="material">${cap.html}${diff > 0 ? `<span>+${diff}</span>` : ''}</span>
        ${clk !== null && clk !== undefined ? `<span class="clock num ${low ? 'low' : ''} ${turn === color && S.mode === 'game' ? 'active' : ''}">${fmtClock(clk)}</span>` : ''}`;
    };
    const bottom = S.orientation, top = bottom === 'w' ? 'b' : 'w';
    $('#pTop').innerHTML = strip(top);
    $('#pBottom').innerHTML = strip(bottom);
  }

  function evalNow() {
    if (S.mode === 'game' && A) return A.evals[S.ply];
    if (S.liveScore) return S.liveScore;
    if (A && S.mode === 'explore' && S.variation.idx < 0) return A.evals[S.variation.basePly];
    return null;
  }
  function paintEvalBar() {
    const el = $('#evalbar');
    const score = evalNow();
    el.classList.toggle('flipped', S.orientation === 'b');
    const fill = el.querySelector('.fill'), lbl = el.querySelector('.lbl');
    if (!score) { fill.style.height = '50%'; lbl.textContent = ''; return; }
    const w = winFor(score, 'w');
    fill.style.height = `${w}%`;
    const txt = formatScore(score).replace('+', '').replace('−', '');
    lbl.textContent = txt.replace('M', 'M');
    const whiteAhead = w >= 50;
    const atBottom = (whiteAhead && S.orientation === 'w') || (!whiteAhead && S.orientation === 'b');
    lbl.className = 'lbl ' + (atBottom ? 'bottom' : 'top');
    lbl.style.color = whiteAhead ? '#1a1d24' : '#e9e6dd';
  }

  // ----- graph -----
  function paintGraph() {
    const wrap = $('#graph');
    if (!A) { wrap.innerHTML = ''; graph = null; return; }
    graph = evalGraph(wrap, { whiteWins: A.whiteWins, evals: A.evals, moves: A.moves, cur: S.ply, onSelect: (i) => { exitModes(); go(i); } });
  }

  // ----- verdict -----
  function paintVerdict() {
    const el = $('#verdict');
    el.className = 'verdict';
    if (S.mode === 'solve') return paintSolve(el);
    let html = '';
    if (S.mode === 'explore') {
      const v = S.variation;
      html += `<div class="banner">${icon('i-eye')}<span>Exploring from move ${Math.ceil((v.basePly + 1) / 2)}${v.moves.length ? ` · ${v.moves.map((m) => m.san).join(' ')}` : ''}</span><button class="btn btn-quiet btn-small" data-act="back" type="button">${icon('i-back')}Back to game</button></div>`;
      html += liveBlock();
      el.innerHTML = html;
      return;
    }
    if (!A) {
      const running = store.queue.running?.id === game.id;
      const queued = store.queue.queued.includes(game.id);
      if (running || queued) {
        const p = running ? store.queue.running : { done: 0, total: 1 };
        el.classList.add('analysing');
        html += `<div class="line1">Stockfish is reviewing this game…<span class="depth num">${running ? `${p.done} / ${p.total} positions` : 'queued'}</span></div>
          <div class="line2">You can step through the moves meanwhile. Live lines are below.</div>
          <div class="progress"><i style="width:${Math.round((p.done / p.total) * 100)}%"></i></div>`;
      } else {
        html += `<div class="line1">This game hasn’t been analysed yet.</div><div class="line2">A full review takes about a minute on this computer.</div>
          <div class="actions"><button class="btn" data-act="analyse" type="button" ${store.state.engine ? '' : 'disabled'}>${icon('i-bolt')}Analyse with Stockfish</button></div>`;
      }
      if (S.liveOn || running || queued) html += liveBlock();
      el.innerHTML = html;
      return;
    }
    if (S.ply === 0) {
      html += `<div class="line1">${esc(A.opening)}<span class="ev num">${formatScore(A.evals[0])}</span></div>
        <div class="line2">${N} plies, analysed at depth ${A.depth}. Use ← → or click the graph to step through.</div>
        <div class="actions"><button class="btn" data-act="start" type="button">Start review</button>${A.keyMoments.length ? `<button class="btn btn-quiet" data-act="worst" type="button">Jump to the worst moment</button>` : ''}</div>`;
    } else {
      const m = A.moves[S.ply - 1];
      const n = Math.ceil(m.ply / 2) + (m.color === 'w' ? '.' : '…');
      const label = CLASSES[m.cls].label.toLowerCase();
      const article = /^[aeiou]/.test(label) ? 'an' : 'a';
      const sentence = {
        best: 'is the best move', brilliant: 'is brilliant', great: 'is a great move', excellent: 'is excellent', good: 'is good',
        book: 'is book', forced: 'is forced', miss: 'is a miss',
      }[m.cls] || `is ${article} ${label}`;
      html += `<div class="line1">${chip(m.cls)}<span><b>${n} ${esc(m.san)}</b> ${sentence}</span><span class="ev num">${formatScore(m.evalAfter)}</span></div>`;
      if (m.cls === 'book') html += `<div class="line2">A known move in the ${esc(A.opening)}.</div>`;
      else if (m.cls === 'forced') html += `<div class="line2">The only legal move.</div>`;
      else if (m.bestSan && m.bestUci !== m.uci) {
        const lost = m.loss >= 1 ? ` It gave away ${Math.round(m.loss)}% winning chances.` : '';
        const prefix = m.cls === 'miss' ? 'Your opponent had just slipped. ' : '';
        html += `<div class="line2">${prefix}Best was <b>${esc(m.bestSan)}</b> (${formatScore(m.bestScore)}).${lost}</div>`;
        html += pvLine(m.bestLine, m.fenBefore, m.bestScore);
      } else if (m.cls === 'brilliant') html += `<div class="line2">A sound sacrifice: the engine’s top choice, giving up material.</div>`;
      else if (m.cls === 'great') html += `<div class="line2">The only move that keeps the position. Everything else lost ground.</div>`;
      else html += `<div class="line2">The engine’s first choice.</div>`;
      const yours = m.color === game.color;
      if (BAD.has(m.cls) && m.bestUci) html += `<div class="actions"><button class="btn" data-act="retry" type="button">${icon('i-retry')}${yours ? 'Retry this position' : 'Find the punishment'}</button></div>`;
      if (S.liveOn) html += liveBlock();
    }
    el.innerHTML = html;
  }

  function pvLine(san, fen, score) {
    if (!san?.length) return '';
    let n = +fen.split(' ')[5], white = fen.split(' ')[1] === 'w';
    let s = `<div class="pv"><span class="ev">${formatScore(score)}</span>`;
    san.forEach((mv, i) => {
      if (white) s += `<span class="mn">${n}.</span> `; else if (i === 0) s += `<span class="mn">${n}…</span> `;
      s += `<span class="m" data-pv="${i}">${esc(mv)}</span> `;
      if (!white) n++;
      white = !white;
    });
    return s + '</div>';
  }

  function liveBlock() {
    const lines = S.liveLines || [];
    let s = `<div style="margin-top:10px"><div class="line2" style="display:flex;margin:0 0 4px"><span>Live engine</span><span class="depth num" id="liveDepth">${lines[0] ? `depth ${lines[0].depth}` : 'thinking…'}</span></div><div id="liveLines">`;
    s += lines.map((l) => `<div class="liveline"><span class="ev num">${formatScore(l.mate !== undefined ? { mate: l.mate } : { cp: l.cp })}</span><span class="moves">${esc(l.san.slice(0, 10).join(' '))}</span></div>`).join('');
    return s + '</div></div>';
  }

  // ----- solve -----
  function paintSolve(el) {
    const sv = S.solve;
    const n = Math.ceil(sv.ply / 2) + (sv.color === 'w' ? '.' : '…');
    el.innerHTML = `<div class="solve">
      <div class="banner">${icon('i-retry')}<span>Study from game No. ${game.number}</span><button class="btn btn-quiet btn-small" data-act="back" type="button">${icon('i-back')}Back to game</button></div>
      <p class="stip-big">${stipulation(sv.color, sv.bestScore)}</p>
      <div class="from">In the game: ${n} ${esc(sv.playedSan)}<span style="color:${colorOf(sv.cls)};font-weight:700;font-family:var(--font-book)"> ${CLASSES[sv.cls].glyph}</span></div>
      <div class="feedback ${sv.fbClass || ''}">${sv.feedback || 'Make your move on the board.'}</div>
      <div class="actions">
        ${sv.done || sv.tries ? `<button class="btn btn-quiet" data-act="solve-reset" type="button">${icon('i-retry')}Try again</button>` : ''}
        ${!sv.done ? `<button class="btn btn-quiet" data-act="solve-reveal" type="button">Show solution</button>` : ''}
      </div>
      ${sv.done ? pvLine(sv.bestLine, sv.fenStart, sv.bestScore) : ''}
    </div>`;
  }

  function startSolve(ply) {
    const m = A.moves[ply - 1];
    stopLive();
    S.mode = 'solve';
    S.solve = { ply, color: m.color, fen: m.fenBefore, fenStart: m.fenBefore, bestUci: m.bestUci, bestSan: m.bestSan, bestLine: m.bestLine, bestScore: m.bestScore, playedSan: m.san, cls: m.cls, tries: 0, done: false };
    board.setOrientation(m.color);
    S.orientation = m.color;
    paintAll(false);
  }

  async function checkSolve(from, to) {
    const sv = S.solve;
    const c = new Chess(sv.fenStart);
    const mv = c.move({ from, to, promotion: 'q' });
    const uci = from + to + (mv.promotion || '');
    sv.fen = c.fen(); sv.last = mv; sv.tries++;
    play(soundForSan(mv.san));
    if (uci === sv.bestUci) return solved(mv, 'best');
    sv.feedback = 'Checking with Stockfish…'; sv.fbClass = '';
    paintAll(true);
    const res = await liveOnce(c.fen(), 14);
    const after = res ? (res.mate !== undefined ? { mate: res.mate } : { cp: res.cp }) : null;
    const loss = after ? Math.max(0, winFor(sv.bestScore, sv.color) - winFor(after, sv.color)) : 100;
    if (c.isCheckmate() || loss < 3) return solved(mv, 'excellent');
    sv.done = false;
    sv.badge = { sq: to, cls: loss >= 20 ? 'blunder' : loss >= 10 ? 'mistake' : 'inaccuracy' };
    sv.feedback = `Not this one: ${mv.san} gives away ${Math.round(loss)}% (${formatScore(after)}). Try again.`;
    sv.fbClass = 'no';
    play('wrong');
    paintAll(false);
  }
  function solved(mv, cls) {
    const sv = S.solve;
    sv.done = true; sv.badge = { sq: mv.to, cls };
    sv.feedback = cls === 'best' ? `Solved. ${mv.san} is the move.` : `Solved. ${mv.san} works too (the engine slightly prefers ${sv.bestSan}).`;
    sv.fbClass = 'ok';
    markSolved(game.id, sv.ply);
    setTimeout(() => play('solved'), 160);
    paintAll(false);
    paintTab();
  }

  // ----- live engine -----
  let es = null;
  function startLive(fen) {
    stopLive();
    S.liveLines = []; S.liveBest = null; S.liveScore = null;
    es = new EventSource(`/api/live?fen=${encodeURIComponent(fen)}&multipv=3`);
    const onData = (e) => {
      const lines = JSON.parse(e.data);
      S.liveLines = lines;
      if (lines[0]) { S.liveBest = lines[0].uci[0]; S.liveScore = lines[0].mate !== undefined ? { mate: lines[0].mate } : { cp: lines[0].cp }; }
      const box = $('#liveLines');
      if (box) {
        box.innerHTML = lines.map((l) => `<div class="liveline"><span class="ev num">${formatScore(l.mate !== undefined ? { mate: l.mate } : { cp: l.cp })}</span><span class="moves">${esc(l.san.slice(0, 10).join(' '))}</span></div>`).join('');
        $('#liveDepth').textContent = lines[0] ? `depth ${lines[0].depth}` : '';
      }
      paintBoardArrowsOnly();
      paintEvalBar();
    };
    es.addEventListener('info', onData);
    es.addEventListener('final', (e) => { onData(e); stopLive(true); });
    es.onerror = () => stopLive(true);
  }
  function stopLive(keep) { if (es) { es.close(); es = null; } if (!keep) { S.liveLines = []; S.liveBest = null; S.liveScore = null; } }
  function liveOnce(fen, depth) {
    return new Promise((resolve) => {
      const src = new EventSource(`/api/live?fen=${encodeURIComponent(fen)}&multipv=1&depth=${depth}`);
      let last = null;
      src.addEventListener('info', (e) => { last = JSON.parse(e.data)[0] || last; });
      src.addEventListener('final', (e) => { src.close(); resolve(JSON.parse(e.data)[0] || last); });
      src.onerror = () => { src.close(); resolve(last); };
    });
  }
  function paintBoardArrowsOnly() {
    const arrows = [];
    const am = S.mode === 'game' && A && S.ply ? A.moves[S.ply - 1] : null;
    if (am && am.bestUci && am.bestUci !== am.uci && !['book', 'forced', 'best'].includes(am.cls)) arrows.push({ from: am.bestUci.slice(0, 2), to: am.bestUci.slice(2, 4), opacity: 0.8 });
    if (S.liveBest) arrows.push({ from: S.liveBest.slice(0, 2), to: S.liveBest.slice(2, 4), opacity: 0.55 });
    board.drawArrows(arrows);
  }
  function wantLive() { return S.mode === 'explore' || (S.mode === 'game' && (S.liveOn || (!A && (store.queue.running?.id === game.id || store.queue.queued.includes(game.id))))); }

  // ----- tabs -----
  function paintTab() {
    main.querySelectorAll('.ptabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === S.tab));
    const body = $('#tabBody');
    if (S.tab === 'moves') {
      let s = '<div class="moves">';
      for (let i = 0; i < N; i += 2) {
        s += `<span class="n num">${i / 2 + 1}.</span>`;
        for (const j of [i, i + 1]) {
          if (j >= N) { s += '<span></span>'; continue; }
          const m = A?.moves[j];
          const cur = S.mode === 'game' && S.ply === j + 1;
          s += `<button class="mv ${cur ? 'cur' : ''}" data-ply="${j + 1}" type="button">${esc(history[j].san)}${m ? inlineMark(m.cls) : ''}${clocks[j] !== undefined ? `<span class="clk num">${fmtClock(clocks[j])}</span>` : ''}</button>`;
        }
      }
      body.innerHTML = s + '</div>';
      body.querySelector('.mv.cur')?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (!A) {
      body.innerHTML = '<p class="muted" style="padding-top:8px">The summary appears once Stockfish has been through the game.</p>';
      return;
    }
    const you = game.color, opp = you === 'w' ? 'b' : 'w';
    const accBlock = (color) => {
      const p = color === game.color ? game.you : game.opp;
      const acc = accuracyOf({ ...game, analysis: A }, color);
      const own = A.accuracy[color];
      const ref = acc?.source === 'chess.com'
        ? `chess.com · Étude estimate ${own?.toFixed(1) ?? '—'}`
        : 'Étude estimate · no chess.com review';
      return `<div><div class="who">${side(color)}${esc(p.username)}${color === game.color ? ' <span class="muted">(you)</span>' : ''}</div>
        <div class="big num">${acc ? acc.value.toFixed(1) : '—'}<small>%</small></div>
        <div class="ref">${ref}</div></div>`;
    };
    const rows = ORDER.map((cls) => {
      const a = A.counts.w[cls] || 0, b = A.counts.b[cls] || 0;
      if (!a && !b && ['brilliant', 'great', 'miss'].includes(cls)) return '';
      return `<tr><td class="c num ${a ? '' : 'zero'}" style="${a && BAD.has(cls) ? `color:${colorOf(cls)}` : ''}">${a}</td><td><span class="lab">${chip(cls, 'chip')}${CLASSES[cls].label}</span></td><td class="c num ${b ? '' : 'zero'}" style="${b && BAD.has(cls) ? `color:${colorOf(cls)}` : ''}">${b}</td></tr>`;
    }).join('');
    const phases = ['opening', 'middlegame', 'endgame'].map((ph) => {
      const ms = A.moves.filter((m) => m.color === you && m.phase === ph);
      if (!ms.length) return '';
      const acc = ms.reduce((s, m) => s + moveAccuracy(m.winBefore, m.winAfter), 0) / ms.length;
      const col = acc >= 85 ? 'var(--c-best)' : acc >= 70 ? 'var(--c-good)' : acc >= 55 ? 'var(--c-inaccuracy)' : 'var(--c-mistake)';
      return `<div class="phase-row"><span>${ph[0].toUpperCase() + ph.slice(1)}</span><span class="bar"><i style="width:${acc}%;background:${col}"></i></span><span class="v num">${acc.toFixed(0)}%</span></div>`;
    }).join('');
    const plates = A.keyMoments.map((ply, k) => {
      const m = A.moves[ply - 1];
      const n = Math.ceil(ply / 2) + (m.color === 'w' ? '.' : '…');
      return `<button class="plate ${isSolved(game.id, ply) ? 'solved' : ''}" data-solve="${ply}" type="button" title="Solve this position">
        <span class="diagram">${diagramSVG(m.fenBefore, m.color)}</span>
        <span class="cap">${k + 1}. <span>${n} ${esc(m.san)}</span><span class="g" style="color:${colorOf(m.cls)}">${CLASSES[m.cls].glyph}</span></span>
        <span class="stip">${stipulation(m.color, m.bestScore).replace(/^(White|Black) to play/, (x) => x)}</span></button>`;
    }).join('');
    body.innerHTML = `
      <div class="acc-pair">${accBlock('w')}${accBlock('b')}</div>
      ${A.keyMoments.length ? `<h2 class="section">Key positions</h2><p class="section-note">The turning points, set as studies. Click one to solve it.</p><div class="plates strip" style="margin-bottom:22px">${plates}</div>` : ''}
      <table class="ctable"><tr class="head"><td class="c">${game.color === 'w' ? 'You' : 'White'}</td><td></td><td class="c">${game.color === 'b' ? 'You' : 'Black'}</td></tr>${rows}</table>
      ${phases ? `<h2 class="section" style="margin-top:22px">Your accuracy by phase</h2>${phases}` : ''}`;
  }

  // ----- navigation -----
  function go(ply, animate) {
    const prev = S.ply;
    S.ply = Math.max(0, Math.min(N, ply));
    paintAll(animate);
    if (S.ply !== prev && S.ply > 0) {
      const san = history[S.ply - 1].san;
      play(soundForSan(san));
      if (S.ply === N && !san.includes('#')) setTimeout(() => play('end'), 220);
    }
  }
  function step(d) {
    if (S.mode === 'explore') {
      const v = S.variation;
      const prev = v.idx;
      v.idx = Math.max(-1, Math.min(v.moves.length - 1, v.idx + d));
      paintAll(d > 0);
      if (v.idx !== prev && v.idx >= 0) play(soundForSan(v.moves[v.idx].san));
      return;
    }
    if (S.mode === 'solve') return;
    go(S.ply + d, d === 1);
  }
  function exitModes() {
    if (S.mode === 'game') return;
    if (S.mode === 'solve') { S.ply = S.solve.ply; S.orientation = game.color; board.setOrientation(game.color); }
    else if (S.mode === 'explore') S.ply = S.variation.basePly;
    S.mode = 'game'; S.variation = null; S.solve = null;
    stopLive();
  }

  function userMove(from, to, dropped) {
    const { fen } = current();
    const c = new Chess(fen);
    let mv;
    try { mv = c.move({ from, to, promotion: 'q' }); } catch { return paintBoard(false); }
    if (S.mode === 'solve') return checkSolve(from, to);
    if (S.mode === 'game') {
      const next = history[S.ply];
      if (next && next.from === from && next.to === to) return go(S.ply + 1, !dropped);
      S.mode = 'explore';
      S.variation = { basePly: S.ply, moves: [], idx: -1 };
    }
    const v = S.variation;
    v.moves = v.moves.slice(0, v.idx + 1);
    v.moves.push({ san: mv.san, from: mv.from, to: mv.to, fen: c.fen() });
    v.idx = v.moves.length - 1;
    paintAll(!dropped);
    play(soundForSan(mv.san));
  }

  function paintAll(animate) {
    paintBoard(animate);
    paintVerdict();
    if (graph) graph.setCur(S.mode === 'game' ? S.ply : S.mode === 'explore' ? S.variation.basePly : S.solve.ply - 1);
    if (S.tab === 'moves') paintTab();
    const live = wantLive();
    if (live) startLive(current().fen); else stopLive();
    main.querySelector('[data-act="live"]').setAttribute('aria-pressed', S.liveOn);
    window.history.replaceState(null, '', `#/review/${game.id}?ply=${S.ply}`);
  }

  // ----- events -----
  main.querySelector('.review').addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act],[data-ply],[data-tab],[data-solve],[data-pv]');
    if (!t) return;
    if (t.dataset.ply) { exitModes(); return go(+t.dataset.ply); }
    if (t.dataset.tab) { S.tab = t.dataset.tab; return paintTab(); }
    if (t.dataset.solve) return startSolve(+t.dataset.solve);
    if (t.dataset.pv !== undefined) {
      // play the engine line out on the board as an exploration
      const m = S.mode === 'solve' ? null : A?.moves[S.ply - 1];
      const line = m ? m.bestLine : S.solve?.bestLine;
      const fen0 = m ? m.fenBefore : S.solve?.fenStart;
      if (!line) return;
      const base = m ? S.ply - 1 : S.solve.ply - 1;
      exitModes();
      const c = new Chess(fen0);
      const moves = [];
      for (const san of line.slice(0, +t.dataset.pv + 1)) { const mv = c.move(san); moves.push({ san: mv.san, from: mv.from, to: mv.to, fen: c.fen() }); }
      S.mode = 'explore'; S.variation = { basePly: base, moves, idx: moves.length - 1 };
      return paintAll(true);
    }
    switch (t.dataset.act) {
      case 'first': exitModes(); return go(0);
      case 'last': exitModes(); return go(N);
      case 'prev': return step(-1);
      case 'next': return step(1);
      case 'play': return togglePlay();
      case 'flip': S.orientation = S.orientation === 'w' ? 'b' : 'w'; board.setOrientation(S.orientation); return paintBoard(false);
      case 'live': S.liveOn = !S.liveOn; return paintAll(false);
      case 'back': exitModes(); return paintAll(false);
      case 'start': S.tab = 'moves'; paintTab(); return go(1, true);
      case 'worst': {
        const worst = [...A.moves].filter((m) => m.color === game.color).sort((a, b) => b.loss - a.loss)[0] || A.moves[A.keyMoments[0] - 1];
        S.tab = 'moves'; paintTab(); return go(worst.ply);
      }
      case 'retry': return startSolve(S.ply);
      case 'solve-reset': S.solve.fen = S.solve.fenStart; S.solve.last = null; S.solve.badge = null; S.solve.done = false; S.solve.reveal = false; S.solve.feedback = ''; S.solve.fbClass = ''; return paintAll(false);
      case 'solve-reveal': {
        const sv = S.solve;
        const c = new Chess(sv.fenStart);
        const mv = c.move({ from: sv.bestUci.slice(0, 2), to: sv.bestUci.slice(2, 4), promotion: sv.bestUci[4] });
        sv.fen = c.fen(); sv.last = mv; sv.done = true; sv.reveal = true; sv.badge = { sq: mv.to, cls: 'best' };
        sv.feedback = `The solution is ${mv.san}.`; sv.fbClass = '';
        play(soundForSan(mv.san));
        return paintAll(true);
      }
      case 'remove': {
        if (!confirm('Remove this imported game and its analysis from Étude?')) return;
        const r = await api.post('/api/import/remove', { id: game.id });
        if (!r.ok) return toast(r.message);
        toast('Imported game removed');
        store.games = store.games.filter((g) => g.id !== game.id);
        store.lastReview = null;
        location.hash = '#/games';
        return;
      }
      case 'analyse': {
        const r = await api.post('/api/analyse', { ids: [game.id], front: true });
        if (!r.ok) toast(r.message);
        return;
      }
    }
  });

  function togglePlay() {
    const btn = main.querySelector('[data-act="play"]');
    if (S.playing) { clearInterval(S.playing); S.playing = null; btn.innerHTML = icon('i-play'); return; }
    exitModes();
    if (S.ply >= N) go(0);
    btn.innerHTML = icon('i-pause');
    S.playing = setInterval(() => { if (S.ply >= N) return togglePlay(); go(S.ply + 1, true); }, 1100);
  }

  const onKey = (e) => {
    if (e.target.closest?.('input,textarea,select')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'Home') { exitModes(); go(0); }
    else if (e.key === 'End') { exitModes(); go(N); }
    else if (e.key === 'f') main.querySelector('[data-act="flip"]').click();
    else if (e.key === 'e') main.querySelector('[data-act="live"]').click();
    else if (e.key === 'm') { const on = !soundPrefs().on; setSound({ on }); toast(on ? 'Sound on' : 'Sound off'); }
    else if (e.key === 'Escape' && S.mode !== 'game') { exitModes(); paintAll(false); }
  };
  document.addEventListener('keydown', onKey);
  const onWheel = (e) => { if (e.target.closest('.board')) { e.preventDefault(); step(e.deltaY > 0 ? 1 : -1); } };
  main.querySelector('.review').addEventListener('wheel', onWheel, { passive: false });

  const off = store.on(async (type, data) => {
    if (data?.id !== game.id && type !== 'queue') return;
    if (type === 'analysed') {
      game = await api.get(`/api/games/${game.id}`);
      A = game.analysis;
      paintGraph(); paintAll(false); paintTab();
      toast('Review ready');
    } else if (type === 'progress' || type === 'queue') {
      if (!A && S.mode === 'game') {
        const bar = main.querySelector('.verdict .progress i');
        const dep = main.querySelector('.verdict .line1 .depth');
        if (bar && type === 'progress') { bar.style.width = `${Math.round((data.done / data.total) * 100)}%`; dep.textContent = `${data.done} / ${data.total} positions`; }
        else if (type === 'queue') paintVerdict();
      }
    }
  });

  // ----- first paint -----
  paintHead();
  paintGraph();
  paintAll(false);
  paintTab();
  if (params.solve && A) startSolve(+params.solve);
  if (!A && store.state.engine && !store.queue.queued.includes(game.id) && store.queue.running?.id !== game.id) {
    api.post('/api/analyse', { ids: [game.id], front: true });
  }

  return () => {
    stopLive();
    if (S.playing) clearInterval(S.playing);
    document.removeEventListener('keydown', onKey);
    off();
  };
}
