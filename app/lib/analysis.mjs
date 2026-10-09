// Runs Stockfish over every position of a game and classifies each move.
import { Chess } from '../public/vendor/chess.js';
import { winFor, gameAccuracy, classifyByLoss, parseEcoUrl, BAD } from '../public/js/scoring.mjs';

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function parseGame(pgn) {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const headers = chess.getHeaders ? chess.getHeaders() : chess.header();
  const moves = chess.history({ verbose: true });
  const clocks = [...pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)].map((m) => +m[1] * 3600 + +m[2] * 60 + +m[3]);
  const start = headers.FEN || new Chess().fen();
  return { headers, moves, clocks, start };
}

function uciToSan(fen, uci) {
  try {
    const c = new Chess(fen);
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return m ? m.san : uci;
  } catch { return uci; }
}

export function pvToSan(fen, pv, max = 8) {
  const out = [];
  try {
    const c = new Chess(fen);
    for (const uci of pv.slice(0, max)) {
      const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (!m) break;
      out.push(m.san);
    }
  } catch { /* partial line is fine */ }
  return out;
}

function terminalScore(fen) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { mate: 0, winner: c.turn() === 'w' ? 'b' : 'w' };
  if (c.isDraw() || c.isStalemate()) return { cp: 0 };
  return null;
}

function scoreOf(line) {
  if (!line) return { cp: 0 };
  return line.mate !== undefined ? { mate: line.mate } : { cp: line.cp };
}

// Centipawns given up versus the best line. Mate scores are equivalent when the
// winner still mates as fast, or the loser still holds out as long.
function cpLoss(best, after, color) {
  if (best.mate !== undefined || after.mate !== undefined) {
    if (best.mate === undefined || after.mate === undefined || Math.sign(best.mate) !== Math.sign(after.mate)) return Infinity;
    const moverWins = (best.mate > 0) === (color === 'w');
    return (moverWins ? Math.abs(after.mate) <= Math.abs(best.mate) : Math.abs(after.mate) >= Math.abs(best.mate)) ? 0 : Infinity;
  }
  const sign = color === 'w' ? 1 : -1;
  return Math.max(0, (best.cp - after.cp) * sign);
}

function nonPawnMaterial(fen) {
  let total = 0;
  for (const ch of fen.split(' ')[0]) {
    const p = ch.toLowerCase();
    if ('nbrq'.includes(p)) total += VALUE[p];
  }
  return total;
}

// A best-or-near-best move that leaves the moved piece en prise for less.
function isSacrifice(move) {
  if (move.piece === 'p' || move.piece === 'k' || move.promotion) return false;
  const after = new Chess(move.after);
  const them = move.color === 'w' ? 'b' : 'w';
  const attackers = after.attackers(move.to, them);
  if (!attackers.length) return false;
  const captured = move.captured ? VALUE[move.captured] : 0;
  const given = VALUE[move.piece] - captured;
  if (given < 2) return false;
  const defenders = after.attackers(move.to, move.color);
  const cheapest = Math.min(...attackers.map((sq) => VALUE[after.get(sq).type] || 9));
  return !defenders.length || cheapest < VALUE[move.piece];
}

export async function analyseGame(engine, game, settings, onProgress) {
  const { moves, clocks, start, headers } = parseGame(game.pgn);
  const fens = [start, ...moves.map((m) => m.after)];
  const evals = [];
  for (let i = 0; i < fens.length; i++) {
    const term = terminalScore(fens[i]);
    if (term) {
      evals.push({ score: term, best: null, lines: [], depth: 0 });
    } else {
      const res = await engine.analyse(fens[i], { depth: settings.depth, movetime: settings.movetime, multipv: 2 });
      evals.push({
        score: scoreOf(res.lines[0]),
        best: res.lines[0]?.pv[0] || res.bestmove,
        second: res.lines[1] ? scoreOf(res.lines[1]) : null,
        pv: res.lines[0]?.pv.slice(0, 10) || [],
        depth: res.lines[0]?.depth || 0,
      });
    }
    if (onProgress) onProgress(i + 1, fens.length);
  }

  const { bookPlies, name: opening } = parseEcoUrl(headers.ECOUrl || game.eco);
  const whiteWins = evals.map((e) => winFor(e.score, 'w'));
  const out = [];
  moves.forEach((m, i) => {
    const before = evals[i], after = evals[i + 1];
    const wb = winFor(before.score, m.color);
    const wa = winFor(after.score, m.color);
    const loss = Math.max(0, wb - wa);
    const uci = m.from + m.to + (m.promotion || '');
    const legal = new Chess(m.before).moves().length;
    const isBest = before.best === uci;
    let cls;
    if (legal === 1) cls = 'forced';
    else if (i < bookPlies && loss < 5) cls = 'book';
    else if (isBest || m.san.endsWith('#') || (loss < 0.5 && cpLoss(before.score, after.score, m.color) <= 10)) cls = 'best';
    else cls = classifyByLoss(loss);

    if ((cls === 'best' || cls === 'excellent') && wa >= 50 && wb < 97 && isSacrifice(m)) cls = 'brilliant';
    else if (cls === 'best' && before.second) {
      const ws = winFor(before.second, m.color);
      const prev = moves[i - 1];
      const recapture = prev && prev.captured && prev.to === m.to;
      if (wb - ws >= 20 && wb < 97 && wa > 35 && !recapture) cls = 'great';
    }
    // Opponent just handed over a chance and it slipped away.
    const prevCls = out[i - 1]?.cls;
    if ((cls === 'inaccuracy' || cls === 'mistake') && (prevCls === 'mistake' || prevCls === 'blunder') && wb >= 60) cls = 'miss';

    const np = nonPawnMaterial(m.before);
    const phase = i < 20 && np > 40 ? 'opening' : np <= 20 ? 'endgame' : 'middlegame';
    out.push({
      ply: i + 1, color: m.color, san: m.san, uci, from: m.from, to: m.to,
      fenBefore: m.before, fenAfter: m.after,
      cls, loss: Math.round(loss * 10) / 10, winBefore: Math.round(wb * 10) / 10, winAfter: Math.round(wa * 10) / 10,
      evalAfter: after.score,
      bestUci: before.best, bestSan: before.best ? uciToSan(m.before, before.best) : null,
      bestLine: pvToSan(m.before, before.pv || []),
      bestScore: before.score,
      clock: clocks[i] ?? null,
      phase,
    });
  });

  const summary = { w: {}, b: {} };
  for (const m of out) summary[m.color][m.cls] = (summary[m.color][m.cls] || 0) + 1;
  return {
    version: 2,
    depth: settings.depth,
    analysedAt: Date.now(),
    opening,
    startEval: evals[0].score,
    whiteWins: whiteWins.map((x) => Math.round(x * 10) / 10),
    evals: evals.map((e) => e.score),
    moves: out,
    accuracy: { w: gameAccuracy(whiteWins, out, 'w'), b: gameAccuracy(whiteWins, out, 'b') },
    counts: summary,
    keyMoments: keyMoments(out),
  };
}

function keyMoments(moves) {
  return moves
    .filter((m) => BAD.has(m.cls) && m.loss >= 10)
    .sort((a, b) => b.loss - a.loss)
    .slice(0, 6)
    .sort((a, b) => a.ply - b.ply)
    .map((m) => m.ply);
}
