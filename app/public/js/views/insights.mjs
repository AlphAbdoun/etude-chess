import { h, esc, fmtDate, side, accuracyOf } from '../util.mjs';
import { timeLine, bars } from '../charts.mjs';
import { store } from '../app.mjs';

const prefs = { time: null, period: 'all', sort: { w: 'games', b: 'games' } };
const DAY = 86400;

export function renderInsights(main) {
  const page = h('div', { class: 'page' });
  main.append(page);
  let resizeTimer;

  const draw = () => {
    const all = store.games;
    if (!all.length) {
      page.innerHTML = '<div class="page-head"><h1>Insights</h1></div><div class="empty"><h2>No games to learn from yet.</h2><p>Sync your games first. Insights fill in from results straight away and get sharper as Stockfish analyses more games.</p><a class="btn" href="#/games">Go to games</a></div>';
      return;
    }
    const classes = ['rapid', 'blitz', 'bullet', 'daily'].filter((c) => all.some((g) => g.timeClass === c));
    if (!prefs.time || (prefs.time !== 'all' && !classes.includes(prefs.time))) {
      prefs.time = classes.sort((a, b) => all.filter((g) => g.timeClass === b).length - all.filter((g) => g.timeClass === a).length)[0];
    }
    const since = prefs.period === 'all' ? 0 : Date.now() / 1000 - +prefs.period * DAY;
    const games = all.filter((g) => g.endTime >= since && (prefs.time === 'all' || g.timeClass === prefs.time));
    const chrono = [...games].reverse();
    const analysed = games.filter((g) => g.analysis);

    page.innerHTML = `
      <div class="page-head"><h1>Insights</h1>
        <div class="sub"><span><b class="num">${games.length}</b> games</span><span><b class="num">${analysed.length}</b> analysed</span></div></div>
      <div class="toolbar">
        <div class="seg" data-k="time">${seg(...classes.map((c) => [c, c[0].toUpperCase() + c.slice(1)]), ['all', 'All'])}</div>
        <div class="seg" data-k="period">${seg(['30', '30 days'], ['90', '90 days'], ['365', 'Year'], ['all', 'All time'])}</div>
      </div>
      ${games.length ? `<div class="ins-grid" style="margin-top:28px">
        <section class="wide" id="rating"></section>
        <section id="colors"></section>
        <section id="hours"></section>
        <section class="wide" id="openings"></section>
        <section id="acc"></section>
        <section id="phases"></section>
        <section class="wide" id="facts"></section>
      </div>` : '<div class="empty"><h2>No games in this window.</h2><p>Widen the period or pick another time control.</p></div>'}`;

    page.querySelectorAll('.seg').forEach((s) => {
      s.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', prefs[s.dataset.k] === b.dataset.v));
      s.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; prefs[s.dataset.k] = b.dataset.v; draw(); });
    });
    if (!games.length) return;

    // ---- rating ----
    const rs = page.querySelector('#rating');
    if (prefs.time === 'all') {
      rs.innerHTML = `<h2 class="section">Rating</h2><p class="section-note">Pick one time control to see its rating curve. Each has its own rating.</p>`;
    } else {
      const pts = chrono.map((g) => ({ t: g.endTime, v: g.you.rating, label: `<b>${g.you.rating}</b> · ${fmtDate(g.endTime)} · ${g.result} vs ${esc(g.opp.username)}` }));
      const peak = pts.reduce((a, b) => (b.v > a.v ? b : a), pts[0]);
      const delta = pts.at(-1).v - pts[0].v;
      rs.innerHTML = `<h2 class="section">${prefs.time[0].toUpperCase() + prefs.time.slice(1)} rating</h2>
        <p class="section-note"><b class="num" style="color:var(--text)">${pts.at(-1).v}</b> now · peak <span class="num">${peak.v}</span> on ${fmtDate(peak.t)} · <span class="num" style="color:${delta >= 0 ? 'var(--res-win)' : 'var(--res-loss)'}">${delta >= 0 ? '+' : '−'}${Math.abs(delta)}</span> over this period</p><div class="chart-host"></div>`;
      timeLine(rs.querySelector('.chart-host'), pts, { height: 240, marks: [{ t: peak.t, v: peak.v, color: 'var(--c-best)' }] });
    }

    // ---- results by colour ----
    const cs = page.querySelector('#colors');
    const byColor = ['w', 'b'].map((c) => {
      const gs = games.filter((g) => g.color === c);
      const w = gs.filter((g) => g.result === 'win').length, d = gs.filter((g) => g.result === 'draw').length;
      return { c, n: gs.length, w, d, l: gs.length - w - d, score: gs.length ? ((w + d / 2) / gs.length) * 100 : 0 };
    });
    cs.innerHTML = `<h2 class="section">Results by colour</h2><div class="stack">${byColor.map((r) => `
      <div class="row"><span class="k">${side(r.c)}${r.c === 'w' ? 'White' : 'Black'}</span>
        <div><div class="stackbar">${seg3(r)}</div><div class="muted num" style="font-size:12.5px;margin-top:4px">${r.n} games · scored ${r.score.toFixed(0)}%</div></div></div>`).join('')}</div>
      <div class="legend-inline"><span><i style="background:var(--res-win)"></i>Won</span><span><i style="background:var(--res-draw)"></i>Drawn</span><span><i style="background:var(--res-loss)"></i>Lost</span></div>`;

    // ---- time of day ----
    const hs = page.querySelector('#hours');
    const buckets = [[0, 'Night'], [6, 'Morning'], [12, 'Afternoon'], [18, 'Evening']].map(([start, label]) => {
      const gs = games.filter((g) => { const hr = new Date(g.endTime * 1000).getHours(); return hr >= start && hr < start + 6; });
      const w = gs.filter((g) => g.result === 'win').length, d = gs.filter((g) => g.result === 'draw').length;
      const score = gs.length ? ((w + d / 2) / gs.length) * 100 : null;
      return { label, v: gs.length >= 3 ? score : null, n: gs.length, sub: `${label} (${String(start).padStart(2, '0')}–${String(start + 6).padStart(2, '0')}h): ${gs.length} games${score !== null ? `, scored ${score.toFixed(0)}%` : ''}`, color: 'var(--text-2)' };
    });
    const bestB = buckets.filter((b) => b.v !== null).sort((a, b) => b.v - a.v)[0];
    if (bestB) bestB.color = 'var(--c-best)';
    hs.innerHTML = `<h2 class="section">When you play best</h2><p class="section-note">Score by time of day${bestB ? `. Your best window is the <b style="color:var(--text)">${bestB.label.toLowerCase()}</b>` : ''}. Buckets with fewer than 3 games are left out.</p><div class="chart-host"></div>`;
    bars(hs.querySelector('.chart-host'), buckets, { height: 170, max: 100, yFmt: (v) => `${Math.round(v)}%` });

    // ---- openings ----
    const os = page.querySelector('#openings');
    const table = (color) => {
      const map = new Map();
      for (const g of games.filter((x) => x.color === color)) {
        const k = g.family || g.opening;
        if (!map.has(k)) map.set(k, { name: k, games: 0, w: 0, d: 0, l: 0, acc: [], last: null });
        const r = map.get(k);
        r.games++; r[g.result[0]]++;
        const acc = accuracyOf(g, color);
        if (acc) r.acc.push(acc.value);
        if (!r.last) r.last = g;
      }
      const rows = [...map.values()].map((r) => ({ ...r, score: ((r.w + r.d / 2) / r.games) * 100, avgAcc: r.acc.length ? r.acc.reduce((a, b) => a + b, 0) / r.acc.length : null }));
      const key = prefs.sort[color];
      rows.sort((a, b) => ((b[key] ?? -1) - (a[key] ?? -1)) || b.games - a.games);
      return `<div><h2 class="section">${side(color)}As ${color === 'w' ? 'White' : 'Black'}</h2>
        <table class="otable" data-color="${color}"><thead><tr><th>Opening</th>${oth('games', 'Games', color)}<th class="r">W–D–L</th>${oth('score', 'Score', color)}${oth('avgAcc', 'Accuracy', color)}</tr></thead>
        <tbody>${rows.slice(0, 8).map((r) => `<tr><td class="name" title="${esc(r.name)}">${esc(r.name)}</td><td class="r num">${r.games}</td><td class="r num muted">${r.w}–${r.d}–${r.l}</td>
          <td class="r"><span class="scorebar"><span class="num">${r.score.toFixed(0)}%</span><span class="track"><i style="width:${r.score}%;background:${r.score >= 55 ? 'var(--res-win)' : r.score <= 45 ? 'var(--res-loss)' : 'var(--res-draw)'}"></i></span></span></td>
          <td class="r num">${r.avgAcc !== null ? r.avgAcc.toFixed(1) : '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table></div>`;
    };
    os.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(440px,1fr));gap:40px">${table('w')}${table('b')}</div>`;
    os.querySelectorAll('th button').forEach((b) => b.onclick = () => { prefs.sort[b.dataset.c] = b.dataset.s; draw(); });

    // ---- accuracy trend ----
    const as = page.querySelector('#acc');
    const withAcc = chrono.filter((g) => accuracyOf(g));
    const fromChesscom = withAcc.filter((g) => accuracyOf(g).source === 'chess.com').length;
    // Single games swing wildly; the line is a rolling average over the last 10 games.
    const WINDOW = 10;
    const raw = withAcc.map((g) => accuracyOf(g).value);
    const accPts = withAcc.map((g, i) => {
      const a = accuracyOf(g);
      const win = raw.slice(Math.max(0, i - WINDOW + 1), i + 1);
      const v = win.reduce((s, x) => s + x, 0) / win.length;
      return { t: g.endTime, v, label: `<b>${v.toFixed(1)}%</b> 10-game average · this game ${a.value.toFixed(1)}%${a.source === 'etude' ? ' (Étude estimate)' : ''} · ${fmtDate(g.endTime)} vs ${esc(g.opp.username)}` };
    });
    const avg = raw.length ? raw.reduce((s, x) => s + x, 0) / raw.length : null;
    as.innerHTML = `<h2 class="section">Accuracy</h2><p class="section-note">${accPts.length ? `Average <b class="num" style="color:var(--text)">${avg.toFixed(1)}%</b> across ${accPts.length} games: ${fromChesscom} with chess.com’s own figure, ${accPts.length - fromChesscom} estimated by Étude. The line is a 10-game rolling average.` : 'No accuracy yet: chess.com hasn’t reviewed these games and Étude hasn’t analysed them.'}</p><div class="chart-host"></div>`;
    if (accPts.length >= 2) timeLine(as.querySelector('.chart-host'), accPts, { height: 200, yFmt: (v) => `${Math.round(v)}` });

    // ---- phases ----
    const ps = page.querySelector('#phases');
    const phaseStats = ['opening', 'middlegame', 'endgame'].map((ph) => {
      let errs = 0, moves = 0;
      for (const g of analysed) {
        moves += g.analysis.phaseLoss?.[ph]?.[1] || 0;
        errs += (g.analysis.yourBad || []).filter((b) => b.phase === ph).length;
      }
      return { label: ph[0].toUpperCase() + ph.slice(1), v: moves ? (errs / moves) * 100 : null, sub: `${ph}: ${errs} mistakes in ${moves} moves`, color: 'var(--c-mistake)' };
    });
    ps.innerHTML = `<h2 class="section">Where it goes wrong</h2><p class="section-note">Mistakes, blunders and misses per 100 of your moves, by phase.</p><div class="chart-host"></div>`;
    if (analysed.length) bars(ps.querySelector('.chart-host'), phaseStats, { height: 170, yFmt: (v) => v.toFixed(1) });
    else ps.querySelector('.chart-host').innerHTML = '<p class="muted">Needs analysed games.</p>';

    // ---- facts ----
    const fs = page.querySelector('#facts');
    const facts = [];
    const bad = analysed.flatMap((g) => (g.analysis.yourBad || []).map((b) => ({ ...b, g })));
    const blunders = bad.filter((b) => b.cls === 'blunder');
    const lowClock = blunders.filter((b) => {
      const base = parseFloat(String(b.g.timeControl).split('+')[0]);
      return b.clock !== null && base && b.clock < Math.max(15, base * 0.15);
    });
    if (blunders.length >= 3) facts.push([`${Math.round((lowClock.length / blunders.length) * 100)}%`, `of your blunders came with <b>less than 15% of your clock</b> left (${lowClock.length} of ${blunders.length}).`]);
    if (analysed.length) facts.push([(blunders.length / analysed.length).toFixed(1), `blunders per game on average across ${analysed.length} analysed games.`]);
    const rated = games.filter((g) => g.opp.rating && g.you.rating && g.timeClass !== 'bot');
    const higher = rated.filter((g) => g.opp.rating > g.you.rating + 50), lower = rated.filter((g) => g.opp.rating < g.you.rating - 50);
    const sc = (gs) => gs.length ? ((gs.filter((g) => g.result === 'win').length + gs.filter((g) => g.result === 'draw').length / 2) / gs.length) * 100 : null;
    if (higher.length >= 3) facts.push([`${sc(higher).toFixed(0)}%`, `score against <b>stronger opponents</b> (50+ points above you), across ${higher.length} games.`]);
    if (lower.length >= 3) facts.push([`${sc(lower).toFixed(0)}%`, `score against <b>weaker opponents</b> (50+ points below you), across ${lower.length} games.`]);
    const accW = withAcc.filter((g) => g.result === 'win').map((g) => accuracyOf(g).value);
    const accL = withAcc.filter((g) => g.result === 'loss').map((g) => accuracyOf(g).value);
    const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
    if (accW.length >= 2 && accL.length >= 2) facts.push([`${(mean(accW) - mean(accL)).toFixed(1)}`, `points of accuracy separate your wins (<b>${mean(accW).toFixed(1)}%</b>) from your losses (<b>${mean(accL).toFixed(1)}%</b>).`]);
    const timeouts = games.filter((g) => g.result === 'loss' && g.how === 'timeout').length;
    const losses = games.filter((g) => g.result === 'loss').length;
    if (losses >= 5) facts.push([`${Math.round((timeouts / losses) * 100)}%`, `of your losses were <b>on time</b> (${timeouts} of ${losses}).`]);
    fs.innerHTML = `<h2 class="section">Patterns</h2>${facts.length ? `<div class="callouts">${facts.map(([v, t]) => `<div class="callout"><span class="v num">${v}</span><p>${t}</p></div>`).join('')}</div>` : '<p class="muted">Play and analyse a few more games to see patterns.</p>'}`;
  };

  draw();
  const off = store.on((t) => { if (t === 'games' || t === 'analysed') draw(); });
  const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(draw, 150); };
  window.addEventListener('resize', onResize);
  return () => { off(); window.removeEventListener('resize', onResize); };
}

function seg(...opts) { return opts.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join(''); }
function oth(key, label, color) {
  const on = prefs.sort[color] === key;
  return `<th class="r" ${on ? 'aria-sort="descending"' : ''}><button type="button" data-s="${key}" data-c="${color}">${label}${on ? ' ↓' : ''}</button></th>`;
}
function seg3(r) {
  const parts = [['w', 'var(--res-win)'], ['d', 'var(--res-draw)'], ['l', 'var(--res-loss)']];
  return parts.filter(([k]) => r[k]).map(([k, c]) => `<i style="flex:${r[k]};background:${c}" title="${r[k]} ${{ w: 'won', d: 'drawn', l: 'lost' }[k]}">${r[k] / r.n >= 0.08 ? r[k] : ''}</i>`).join('');
}
