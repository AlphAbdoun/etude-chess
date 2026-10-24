import { h, esc, fmtDate, icon } from '../util.mjs';
import { diagramSVG } from '../board.mjs';
import { colorOf } from '../classes.mjs';
import { CLASSES } from '../scoring.mjs';
import { store } from '../app.mjs';
import { stipulation, isSolved } from './review.mjs';

const prefs = { show: 'unsolved', kind: 'all', phase: 'all', limit: 48 };

export function renderStudies(main) {
  const page = h('div', { class: 'page' });
  main.append(page);

  const draw = () => {
    const all = store.games;
    const numberOf = new Map(all.map((g, i) => [g.id, all.length - i]));
    const analysed = all.filter((g) => g.analysis);
    const studies = [];
    for (const g of analysed) for (const b of g.analysis.yourBad || []) if (b.fen && b.bestUci) studies.push({ g, b, solved: isSolved(g.id, b.ply) });
    const solvedCount = studies.filter((s) => s.solved).length;
    const list = studies.filter((s) =>
      (prefs.show === 'all' || (prefs.show === 'solved') === s.solved) &&
      (prefs.kind === 'all' || s.b.cls === prefs.kind) &&
      (prefs.phase === 'all' || s.b.phase === prefs.phase))
      .sort((a, b) => b.g.endTime - a.g.endTime || a.b.ply - b.b.ply);

    if (!analysed.length) {
      page.innerHTML = `<div class="page-head"><h1>Studies</h1></div><div class="empty">
        <h2>Your mistakes become your puzzles.</h2>
        <p>Every mistake, blunder and missed chance from your analysed games turns up here as a study to solve: same position, same side to move, find what you missed.</p>
        <a class="btn" href="#/games">${icon('i-bolt')}Analyse some games first</a></div>`;
      return;
    }

    page.innerHTML = `
      <div class="page-head"><h1>Studies</h1>
        <div class="sub"><span><b class="num">${studies.length}</b> positions from ${analysed.length} analysed games</span><span><b class="num">${solvedCount}</b> solved</span></div></div>
      <div class="toolbar">
        <div class="seg" data-k="show">${seg(['unsolved', 'To solve'], ['solved', 'Solved'], ['all', 'All'])}</div>
        <div class="seg" data-k="kind">${seg(['all', 'Every slip'], ['blunder', 'Blunders'], ['mistake', 'Mistakes'], ['miss', 'Misses'])}</div>
        <div class="seg" data-k="phase">${seg(['all', 'Any phase'], ['opening', 'Opening'], ['middlegame', 'Middlegame'], ['endgame', 'Endgame'])}</div>
      </div>
      ${list.length ? `<div class="plates" style="margin-top:24px">${list.slice(0, prefs.limit).map(({ g, b, solved }) => {
        const n = Math.ceil(b.ply / 2) + (b.color === 'w' ? '.' : '…');
        return `<a class="plate ${solved ? 'solved' : ''}" href="#/review/${g.id}?ply=${b.ply}&solve=${b.ply}">
          <span class="diagram">${diagramSVG(b.fen, b.color)}</span>
          <span class="cap"><span class="num">No. ${numberOf.get(g.id)}</span><span>· ${n} ${esc(b.san)}</span><span class="g" style="color:${colorOf(b.cls)}">${CLASSES[b.cls].glyph}</span></span>
          <span class="stip">${stipulation(b.color, b.bestScore)}</span>
          <span class="src">vs ${esc(g.opp.username)} · ${fmtDate(g.endTime, true)}</span></a>`;
      }).join('')}</div>
      ${list.length > prefs.limit ? `<div class="more"><button class="btn btn-quiet" id="more" type="button">Show more</button></div>` : ''}`
      : `<div class="empty"><h2>${prefs.show === 'unsolved' && studies.length ? 'All solved.' : 'Nothing here.'}</h2><p>${prefs.show === 'unsolved' && studies.length ? 'Every study in this filter is done. Analyse more games for fresh ones.' : 'No positions match these filters.'}</p></div>`}`;

    page.querySelectorAll('.seg').forEach((s) => {
      s.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', prefs[s.dataset.k] === b.dataset.v));
      s.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; prefs[s.dataset.k] = b.dataset.v; prefs.limit = 48; draw(); });
    });
    page.querySelector('#more')?.addEventListener('click', () => { prefs.limit += 48; draw(); });
  };
  draw();
  return store.on((t) => { if (t === 'games' || t === 'analysed') draw(); });
}

function seg(...opts) { return opts.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join(''); }
