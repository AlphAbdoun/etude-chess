// Shared by the server and the browser: win %, accuracy and move classes.

// Lichess win-percentage model. Score is centipawns from the mover's point of view.
export function winPct(score) {
  if (score.mate !== undefined && score.mate !== null) {
    if (score.mate === 0) return score.matedSide ? 0 : 100;
    return score.mate > 0 ? 100 : 0;
  }
  const cp = Math.max(-1000, Math.min(1000, score.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

// Score object from White's POV -> win % for `color` ('w' | 'b').
export function winFor(score, color) {
  if (score.mate !== undefined && score.mate !== null) {
    const m = score.mate;
    const whiteWins = m > 0 || (m === 0 && score.winner === 'w');
    const p = whiteWins ? 100 : 0;
    return color === 'w' ? p : 100 - p;
  }
  const w = winPct({ cp: score.cp });
  return color === 'w' ? w : 100 - w;
}

export function moveAccuracy(winBefore, winAfter) {
  const drop = Math.max(0, winBefore - winAfter);
  const a = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.max(0, Math.min(100, a));
}

// Lichess game accuracy: volatility-weighted mean blended with a harmonic mean.
export function gameAccuracy(whiteWins, moves, color) {
  // whiteWins: win % for White for every position (length = plies + 1)
  const n = whiteWins.length;
  const windowSize = Math.max(2, Math.min(8, Math.floor((n - 1) / 10)));
  const windows = [];
  const first = whiteWins.slice(0, windowSize);
  for (let i = 0; i < Math.min(windowSize, n) - 2; i++) windows.push(first);
  for (let i = 0; i + windowSize <= n; i++) windows.push(whiteWins.slice(i, i + windowSize));
  const weights = windows.map((w) => {
    const mean = w.reduce((s, x) => s + x, 0) / w.length;
    const sd = Math.sqrt(w.reduce((s, x) => s + (x - mean) ** 2, 0) / w.length);
    return Math.max(0.5, Math.min(12, sd));
  });
  let wSum = 0, wTot = 0, hSum = 0, count = 0;
  moves.forEach((m, i) => {
    if (m.color !== color) return;
    const before = color === 'w' ? whiteWins[i] : 100 - whiteWins[i];
    const after = color === 'w' ? whiteWins[i + 1] : 100 - whiteWins[i + 1];
    const acc = moveAccuracy(before, after);
    const weight = weights[i] ?? 1;
    wSum += acc * weight; wTot += weight;
    hSum += 1 / Math.max(acc, 1); count++;
  });
  if (!count) return null;
  const weighted = wSum / wTot;
  const harmonic = count / hSum;
  return Math.round(((weighted + harmonic) / 2) * 10) / 10;
}

export const CLASSES = {
  brilliant:  { label: 'Brilliant',  glyph: '!!', rank: 0 },
  great:      { label: 'Great',      glyph: '!',  rank: 1 },
  best:       { label: 'Best',       glyph: '',   rank: 2 },
  excellent:  { label: 'Excellent',  glyph: '',   rank: 3 },
  good:       { label: 'Good',       glyph: '',   rank: 4 },
  book:       { label: 'Book',       glyph: '',   rank: 5 },
  forced:     { label: 'Forced',     glyph: '',   rank: 6 },
  inaccuracy: { label: 'Inaccuracy', glyph: '?!', rank: 7 },
  miss:       { label: 'Miss',       glyph: '×',  rank: 8 },
  mistake:    { label: 'Mistake',    glyph: '?',  rank: 9 },
  blunder:    { label: 'Blunder',    glyph: '??', rank: 10 },
};

export const BAD = new Set(['inaccuracy', 'miss', 'mistake', 'blunder']);

export function classifyByLoss(loss) {
  if (loss < 2) return 'excellent';
  if (loss < 5) return 'good';
  if (loss < 10) return 'inaccuracy';
  if (loss < 20) return 'mistake';
  return 'blunder';
}

export function formatScore(score, digits = 1) {
  if (!score) return '';
  if (score.mate !== undefined && score.mate !== null) {
    if (score.mate === 0) return score.winner === 'w' ? '1-0' : '0-1';
    return (score.mate > 0 ? '+M' : '−M') + Math.abs(score.mate);
  }
  const v = score.cp / 100;
  if (Math.abs(v) < 0.05) return '0.0';
  return (v > 0 ? '+' : '−') + Math.abs(v).toFixed(digits);
}

// Parses chess.com's ECOUrl ("Caro-Kann-Defense-2.Nf3-d5-3.exd5-cxd5")
// into an opening name and the number of plies chess.com treats as book.
export function parseEcoUrl(url) {
  if (!url) return { name: 'Unknown opening', bookPlies: 0, family: 'Unknown opening' };
  const slug = decodeURIComponent(url.split('/openings/')[1] || '').replace(/\/$/, '');
  const tokens = slug.split('-');
  const firstMove = tokens.findIndex((t) => /^\d+\./.test(t));
  const nameTokens = firstMove >= 0 ? tokens.slice(0, firstMove) : tokens;
  const name = prettyOpening(nameTokens.join(' ').replace(/\s+/g, ' ').trim()) || 'Unknown opening';
  let bookPlies = 0;
  if (firstMove >= 0) {
    let lastNum = 0, blackOnly = false, after = 0;
    for (let i = firstMove; i < tokens.length; i++) {
      const m = tokens[i].match(/^(\d+)\.(\.\.)?/);
      if (m) { lastNum = +m[1]; blackOnly = !!m[2]; after = 0; }
      else if (/^(O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O)/.test(tokens[i])) after++;
    }
    bookPlies = blackOnly ? lastNum * 2 : lastNum * 2 - 1 + (after > 0 ? 1 : 0);
  } else if (name !== 'Unknown opening') {
    // A named line with no move suffix: its first plies are theory.
    bookPlies = 4;
  }
  const fm = name.match(/^.*?\b(Defense|Opening|Game|Gambit|Attack|System)\b/);
  const family = fm ? fm[0] : name;
  return { name, bookPlies, family };
}

function prettyOpening(s) {
  return s
    .replace(/\bCaro Kann\b/g, 'Caro-Kann')
    .replace(/\bRuy Lopez\b/g, 'Ruy López')
    .replace(/\bReti\b/g, 'Réti')
    .replace(/\b(Nimzo|Bogo) (Indian|Larsen)\b/g, '$1-$2')
    .replace(/\b(King|Queen|Bishop|Bird|Owen|Petrov|Alekhine|Larsen|Van Geet)s\b/g, '$1’s');
}
