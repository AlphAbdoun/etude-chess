import { h, esc, api, fmtDate, toast, icon } from '../util.mjs';
import { diagramSVG } from '../board.mjs';
import { colorOf } from '../classes.mjs';
import { CLASSES, formatScore } from '../scoring.mjs';
import { store } from '../app.mjs';

const prefs = { kind: 'brilliant', limit: 48, scan: readScan(), pool: 'recent' };

// How many games to scan is the user's number, remembered between sessions.
function readScan() { try { return Math.max(1, parseInt(localStorage.getItem('brilliancies:scan'), 10) || 50); } catch { return 50; } }
function saveScan(n) { try { localStorage.setItem('brilliancies:scan', String(n)); } catch { /* storage unavailable */ } }
const SECONDS_PER_GAME = { fast: 20, standard: 60, deep: 180 };

function duration(sec) {
  if (sec < 90) return 'about a minute';
  if (sec < 3600) return `about ${Math.round(sec / 60)} minutes`;
  const hrs = sec / 3600;
  return `about ${hrs < 10 ? hrs.toFixed(1).replace(/\.0$/, '') : Math.round(hrs)} hours`;
}

export function renderBrilliancies(main) {
  const page = h('div', { class: 'page' });
  main.append(page);

  const draw = () => {
    const all = store.games;
    const numberOf = new Map(all.map((g, i) => [g.id, all.length - i]));
    const analysed = all.filter((g) => g.analysis);
    const moves = [];
    for (const g of analysed) for (const m of g.analysis.yourBest || []) moves.push({ g, m });
    const brilliant = moves.filter((x) => x.m.cls === 'brilliant').length;
    const great = moves.length - brilliant;
    const list = moves.filter((x) => prefs.kind === 'both' || x.m.cls === prefs.kind)
      .sort((a, b) => b.g.endTime - a.g.endTime || a.m.ply - b.m.ply);

    const queued = new Set([...(store.queue.running ? [store.queue.running.id] : []), ...store.queue.queued]);
    const unscanned = all.filter((g) => !g.analysis && !queued.has(g.id));
    const reviewedLeft = unscanned.filter((g) => g.chesscomAccuracies);
    // the scan pool: newest first, optionally only games chess.com has reviewed
    const remaining = prefs.pool === 'reviewed' ? reviewedLeft : unscanned;
    const pending = all.filter((g) => !g.analysis && queued.has(g.id)).length;
    const preset = store.state.config.preset;
    const scanCount = () => Math.min(prefs.scan, remaining.length);
    const etaText = () => {
      const n = scanCount();
      return `${duration(n * SECONDS_PER_GAME[preset])} at ${preset[0].toUpperCase() + preset.slice(1)} depth${preset !== 'fast' ? ` (${duration(n * SECONDS_PER_GAME.fast)} at <a href="#/settings">Fast</a>)` : ''}. You can close the window; it keeps going and resumes after a restart.`;
    };
    const focused = document.activeElement?.id === 'scanCount';

    let coverage;
    if (!unscanned.length && !pending) coverage = `<p class="section-note">All ${all.length} games are analysed. This is every brilliant move you’ve played on chess.com.</p>`;
    else coverage = `<div class="coverage">
        <div><b class="num">${analysed.length}</b> of <span class="num">${all.length}</span> games analysed${pending ? ` · <span class="num">${pending}</span> in the queue` : ''}. Brilliant moves in the other games aren’t found yet.</div>
        ${unscanned.length ? `<div class="row">
          <div class="seg" id="scanPool" aria-label="Which games to scan"><button type="button" data-v="recent">Most recent</button><button type="button" data-v="reviewed">Reviewed on chess.com <span class="num">(${reviewedLeft.length})</span></button></div>
        </div>
        ${remaining.length ? `<div class="row">
          <label class="scan">Scan the
            <input class="field num" id="scanCount" type="number" inputmode="numeric" min="1" max="${remaining.length}" step="1" value="${scanCount()}" aria-label="How many games to scan">
            ${prefs.pool === 'reviewed' ? 'most recent chess.com-reviewed games' : 'most recent unanalysed games'}</label>
          <button class="btn btn-quiet btn-small" type="button" id="scanAll">All ${remaining.length}</button>
          <button class="btn" type="button" id="backfill" ${store.state.engine ? '' : 'disabled'}>${icon('i-bolt')}<span id="scanLabel">Analyse ${scanCount()}</span></button>
          <span class="muted" id="scanEta">${etaText()}</span>
        </div>` : '<div class="muted">Every game chess.com reviewed is already analysed or queued.</div>'}` : ''}
      </div>`;

    page.innerHTML = `
      <div class="page-head"><h1>Brilliancies</h1>
        <div class="sub"><span><b class="num">${brilliant}</b> brilliant</span><span><b class="num">${great}</b> great</span></div></div>
      ${coverage}
      <div class="toolbar">
        <div class="seg" id="kindSeg" data-k="kind"><button type="button" data-v="brilliant">Brilliant !!</button><button type="button" data-v="great">Great !</button><button type="button" data-v="both">Both</button></div>
      </div>
      ${list.length ? `<div class="plates" style="margin-top:24px">${list.slice(0, prefs.limit).map(({ g, m }) => {
        const n = Math.ceil(m.ply / 2) + (m.color === 'w' ? '.' : '…');
        return `<div class="plate"><a class="plate-main" href="#/review/${g.id}?ply=${m.ply}">
          <span class="diagram">${diagramSVG(m.fenAfter, m.color, [m.from, m.to])}</span>
          <span class="cap"><span class="num">No. ${numberOf.get(g.id)}</span><span>· ${n} ${esc(m.san)}</span><span class="g" style="color:${colorOf(m.cls)}">${CLASSES[m.cls].glyph}</span></span>
          <span class="stip">${m.cls === 'brilliant' ? 'A sound sacrifice' : 'The only move that held'}, ${formatScore(m.evalAfter)} after it</span></a>
          <span class="src">vs ${esc(g.opp.username)} · ${fmtDate(g.endTime)} · <a href="#/review/${g.id}?ply=${m.ply}&solve=${m.ply}">Replay as a study</a></span></div>`;
      }).join('')}</div>
      ${list.length > prefs.limit ? `<div class="more"><button class="btn btn-quiet" id="more" type="button">Show more</button></div>` : ''}`
      : `<div class="empty"><h2>${analysed.length ? 'None in these games yet.' : 'No games analysed yet.'}</h2><p>${prefs.kind === 'brilliant' ? 'Brilliant moves are rare: a sound sacrifice that’s also the best move.' : 'Great moves are the only moves that kept the position.'} ${unscanned.length ? 'Analysing the rest of your games will find them.' : ''}</p></div>`}`;

    page.querySelector('#kindSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', prefs.kind === b.dataset.v));
    page.querySelector('#kindSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; prefs.kind = b.dataset.v; prefs.limit = 48; draw(); });
    const poolSeg = page.querySelector('#scanPool');
    poolSeg?.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', prefs.pool === b.dataset.v));
    poolSeg?.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; prefs.pool = b.dataset.v; draw(); });
    const input = page.querySelector('#scanCount');
    const setScan = (n) => {
      prefs.scan = Math.max(1, Math.min(remaining.length, n || 1));
      saveScan(prefs.scan);
      page.querySelector('#scanLabel').textContent = `Analyse ${scanCount()}`;
      page.querySelector('#scanEta').innerHTML = etaText();
    };
    if (input) {
      input.addEventListener('input', () => { const n = parseInt(input.value, 10); if (n > 0) setScan(n); });
      input.addEventListener('change', () => { setScan(parseInt(input.value, 10)); input.value = scanCount(); });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') page.querySelector('#backfill').click(); });
      if (focused) { input.focus(); input.select(); }
    }
    page.querySelector('#scanAll')?.addEventListener('click', () => { setScan(remaining.length); input.value = scanCount(); });
    page.querySelector('#more')?.addEventListener('click', () => { prefs.limit += 48; draw(); });
    page.querySelector('#backfill')?.addEventListener('click', async () => {
      // newest first: the most recent unanalysed games
      const ids = remaining.slice(0, scanCount()).map((g) => g.id);
      const r = await api.post('/api/analyse', { ids });
      toast(r.ok ? `Queued ${ids.length} games for Stockfish` : r.message);
    });
  };

  draw();
  return store.on((t) => { if (t === 'games' || t === 'analysed' || t === 'queue') draw(); });
}
