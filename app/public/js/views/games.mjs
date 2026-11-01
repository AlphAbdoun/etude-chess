import { h, esc, api, timeControl, fmtDate, toast, icon, side, accuracyOf, HOW } from '../util.mjs';
import { store, sync, refreshGames, refreshState } from '../app.mjs';

const prefs = { time: 'all', result: 'all', color: 'all', q: '', unanalysed: false, sort: 'date', dir: -1, limit: 60 };

export function renderGames(main) {
  const page = h('div', { class: 'page' });
  main.append(page);
  const importPanel = buildImportPanel();

  const draw = () => {
    const all = store.games;
    const { profile, config } = store.state;
    if (!config.username) {
      page.innerHTML = `<div class="empty welcome">
        <h2>Review your chess.com games, free.</h2>
        <p>Enter your chess.com username. Étude downloads your public games, then Stockfish reviews them on this computer. Nothing is uploaded.</p>
        <form class="row" id="welcomeForm">
          <input class="field" id="welcomeUser" placeholder="chess.com username" autocomplete="off" spellcheck="false" aria-label="chess.com username" required>
          <button class="btn" type="submit">${icon('i-sync')}Sync my games</button>
        </form>
        <p class="muted" id="welcomeNote">You can change it later in Settings.</p></div>`;
      const form = page.querySelector('#welcomeForm');
      form.querySelector('input').focus();
      form.onsubmit = async (e) => {
        e.preventDefault();
        const username = form.querySelector('input').value.trim();
        if (!/^[\w-]{3,25}$/.test(username)) { page.querySelector('#welcomeNote').textContent = 'chess.com usernames are 3–25 letters, digits, - or _.'; return; }
        await api.post('/api/config', { username });
        await refreshState();
        draw();
        sync();
      };
      return;
    }
    const sp = store.syncing;
    if (!all.length && sp && (sp.phase === 'start' || sp.phase === 'months')) {
      page.innerHTML = `<div class="empty">
        <h2>Downloading your games…</h2>
        <p>${sp.phase === 'months' ? `Month <b class="num">${sp.done}</b> of <span class="num">${sp.total}</span> from chess.com’s archive.` : 'Asking chess.com for your archive.'} Your games appear as soon as it finishes.</p></div>`;
      return;
    }
    if (!all.length) {
      page.innerHTML = `<div class="empty">
        <h2>No games here yet.</h2>
        <p>Étude pulls every game <b>${esc(config.username)}</b> has played on chess.com, then Stockfish reviews them on this computer. Nothing leaves your machine except the download.</p>
        <button class="btn" type="button" id="firstSync">${icon('i-sync')}Sync games from chess.com</button>
        <p class="muted">Wrong account? <a href="#/settings">Change the username</a>.</p></div>`;
      page.querySelector('#firstSync').onclick = sync;
      return;
    }
    const numberOf = new Map(all.map((g, i) => [g.id, all.length - i]));
    const list = filter(all);
    const w = list.filter((g) => g.result === 'win').length, d = list.filter((g) => g.result === 'draw').length, l = list.length - w - d;
    const ratings = profile?.ratings || {};
    const rating = ['rapid', 'blitz', 'bullet', 'daily'].filter((k) => ratings[k]).map((k) => `<span>${k[0].toUpperCase() + k.slice(1)} <b class="num">${ratings[k]}</b></span>`).join('');
    const unanalysed = list.filter((g) => !g.analysis);

    page.innerHTML = `
      <div class="page-head">
        <h1>${esc(all[0]?.you.username || config.username)}</h1>
        <div class="sub">${rating}</div>
        <div class="end">
          <button class="btn btn-quiet" type="button" id="importToggle" aria-expanded="${!importPanel.hidden}">Import PGN</button>
          <button class="btn btn-quiet" type="button" id="batch" ${unanalysed.length && store.state.engine ? '' : 'disabled'}>${icon('i-bolt')}Analyse ${Math.min(10, unanalysed.length) || ''} newest</button>
        </div>
      </div>
      <div class="toolbar">
        <div class="seg" data-k="time">${seg(['all', 'All'], ['rapid', 'Rapid'], ['blitz', 'Blitz'], ['bullet', 'Bullet'], ['daily', 'Daily'], ['bot', 'Bots'])}</div>
        <div class="seg" data-k="result">${seg(['all', 'Any result'], ['win', 'Won'], ['loss', 'Lost'], ['draw', 'Drawn'])}</div>
        <div class="seg" data-k="color">${seg(['all', 'Both'], ['w', 'White'], ['b', 'Black'])}</div>
        <label class="search">${icon('i-search')}<input class="field" id="q" type="search" placeholder="Opponent or opening" value="${esc(prefs.q)}"></label>
        <label class="check"><input type="checkbox" id="unan" ${prefs.unanalysed ? 'checked' : ''}> Not analysed</label>
        <span class="spacer"></span>
        <span class="muted num">${list.length} games · <span style="color:var(--res-win)">${w}</span> / <span>${d}</span> / <span style="color:var(--res-loss)">${l}</span></span>
      </div>
      ${list.length ? `<div class="table-scroll"><table class="games">
        <thead><tr>
          <th>No.</th>${th('date', 'Date')}<th>Opponent</th><th>Result</th><th>Time</th><th>Opening</th>${th('plies', 'Moves', 'right')}${th('acc', 'Accuracy', 'right', 'chess.com’s figure where it has one; grey italic is Étude’s estimate')}<th>Errors</th>
        </tr></thead>
        <tbody>${list.slice(0, prefs.limit).map((g) => row(g, numberOf.get(g.id))).join('')}</tbody>
      </table></div>
      ${list.length > prefs.limit ? `<div class="more"><button class="btn btn-quiet" id="more" type="button">Show ${Math.min(60, list.length - prefs.limit)} more</button></div>` : ''}`
      : `<div class="empty"><h2>Nothing matches.</h2><p>No games fit these filters. Loosen one of them to see more.</p></div>`}`;

    page.querySelector('.page-head').after(importPanel);
    page.querySelector('#importToggle').onclick = () => {
      importPanel.hidden = !importPanel.hidden;
      page.querySelector('#importToggle').setAttribute('aria-expanded', !importPanel.hidden);
      if (!importPanel.hidden) importPanel.querySelector('textarea').focus();
    };
    page.querySelectorAll('.seg').forEach((s) => s.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      prefs[s.dataset.k] = b.dataset.v; prefs.limit = 60; draw();
    }));
    page.querySelectorAll('.seg').forEach((s) => s.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', prefs[s.dataset.k] === b.dataset.v)));
    const q = page.querySelector('#q');
    q.addEventListener('input', () => { prefs.q = q.value; prefs.limit = 60; const pos = q.selectionStart; draw(); const nq = page.querySelector('#q'); nq.focus(); nq.setSelectionRange(pos, pos); });
    page.querySelector('#unan').onchange = (e) => { prefs.unanalysed = e.target.checked; draw(); };
    page.querySelector('#more')?.addEventListener('click', () => { prefs.limit += 60; draw(); });
    page.querySelectorAll('th button').forEach((b) => b.onclick = () => {
      if (prefs.sort === b.dataset.s) prefs.dir *= -1; else { prefs.sort = b.dataset.s; prefs.dir = -1; }
      draw();
    });
    page.querySelector('#batch').onclick = async () => {
      const ids = unanalysed.slice(0, 10).map((g) => g.id);
      const r = await api.post('/api/analyse', { ids });
      toast(r.ok ? `Queued ${ids.length} game${ids.length === 1 ? '' : 's'} for Stockfish` : r.message);
    };
    page.querySelector('tbody')?.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-id]');
      if (tr && !e.target.closest('a')) location.hash = `#/review/${tr.dataset.id}`;
    });
  };

  draw();
  const off = store.on((type, data) => {
    if (type === 'games' || type === 'analysed' || type === 'queue' || (type === 'sync' && !store.games.length)) draw();
    if (type === 'progress') {
      const cell = page.querySelector(`tr[data-id="${data.id}"] .acc-cell`);
      if (cell) cell.innerHTML = progressCell(data);
    }
  });
  return off;
}

// Paste or drop PGNs: covers games the public API leaves out, like bot games.
function buildImportPanel() {
  const el = h('section', { class: 'import-panel', hidden: true, 'aria-label': 'Import games' });
  el.innerHTML = `
    <h2 class="section">Import games</h2>
    <p class="section-note">chess.com’s public data leaves out games against its computer bots. To add them, open the game on chess.com, use <b>Share → PGN</b> and copy it (or download the .pgn), then paste it here or drop the files on this box. Files holding many games work too, and games already in your list are skipped.</p>
    <textarea class="field pgn-input" rows="6" spellcheck="false" placeholder='[Event "Play vs Computer"]&#10;[White "You"]&#10;[Black "Martin"]&#10;&#10;1. e4 e5 2. Nf3 …'></textarea>
    <div class="row">
      <label class="btn btn-quiet"><input type="file" accept=".pgn,text/plain" multiple hidden>Choose .pgn files</label>
      <button class="btn" type="button" data-import>Import</button>
      <span class="muted" data-note></span>
    </div>`;
  const ta = el.querySelector('textarea'), note = el.querySelector('[data-note]');
  const readFiles = async (files) => {
    const texts = await Promise.all([...files].map((f) => f.text()));
    ta.value = [ta.value.trim(), ...texts.map((t) => t.trim())].filter(Boolean).join('\n\n');
    note.textContent = `${files.length} file${files.length === 1 ? '' : 's'} loaded. Press Import.`;
  };
  el.querySelector('input[type=file]').addEventListener('change', (e) => readFiles(e.target.files));
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drop'); });
  el.addEventListener('dragleave', () => el.classList.remove('drop'));
  el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('drop'); if (e.dataTransfer.files.length) readFiles(e.dataTransfer.files); });
  el.querySelector('[data-import]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true; note.textContent = 'Reading games…';
    try {
      const r = await api.post('/api/import', { pgn: ta.value });
      if (!r.ok) { note.textContent = r.message; return; }
      const parts = [`${r.added} game${r.added === 1 ? '' : 's'} imported`];
      if (r.duplicates) parts.push(`${r.duplicates} already in your list`);
      if (r.failed) parts.push(`${r.failed} couldn’t be read`);
      note.textContent = parts.join(' · ') + '.';
      toast(parts[0]);
      if (r.added) { ta.value = ''; await refreshGames(); }
    } finally { btn.disabled = false; }
  });
  return el;
}

function seg(...opts) { return opts.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join(''); }
function th(key, label, cls = '', title = '') {
  const sorted = prefs.sort === key;
  return `<th class="${cls}" ${title ? `title="${title}"` : ''} ${sorted ? `aria-sort="${prefs.dir < 0 ? 'descending' : 'ascending'}"` : ''}><button type="button" data-s="${key}">${label}${sorted ? (prefs.dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>`;
}

function filter(all) {
  const q = prefs.q.trim().toLowerCase();
  let list = all.filter((g) =>
    (prefs.time === 'all' || g.timeClass === prefs.time) &&
    (prefs.result === 'all' || g.result === prefs.result) &&
    (prefs.color === 'all' || g.color === prefs.color) &&
    (!prefs.unanalysed || !g.analysis) &&
    (!q || g.opp.username.toLowerCase().includes(q) || g.opening.toLowerCase().includes(q)));
  const key = { date: (g) => g.endTime, plies: (g) => g.plies, acc: (g) => accuracyOf(g)?.value ?? -1 }[prefs.sort];
  if (prefs.sort !== 'date' || prefs.dir !== -1) list = [...list].sort((a, b) => (key(a) - key(b)) * prefs.dir);
  return list;
}

function progressCell(p) {
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  return `<span class="row-progress"><i style="--p:${pct}%"></i>${pct}%</span>`;
}

function row(g, no) {
  const a = g.analysis;
  const running = store.queue.running?.id === g.id;
  const queued = store.queue.queued.includes(g.id);
  let accCell = '<span class="pending">—</span>';
  const acc = accuracyOf(g);
  if (acc) accCell = `<span class="acc num ${acc.source === 'etude' ? 'est' : ''}" title="${acc.source === 'etude' ? 'Étude’s estimate: chess.com has no accuracy for this game' : 'chess.com accuracy'}">${acc.value.toFixed(1)}</span>`;
  else if (running) accCell = progressCell(store.queue.running);
  else if (queued) accCell = '<span class="pending">Queued</span>';
  const c = a?.counts?.[g.color] || {};
  const errs = a ? `<span class="errs">${['blunder', 'mistake', 'inaccuracy'].map((k) => c[k] ? `<span style="color:var(--c-${k})">${{ blunder: '??', mistake: '?', inaccuracy: '?!' }[k]}<small>${c[k]}</small></span>` : '').join('') || '<span class="muted" style="font-family:var(--font-ui);font-weight:400">Clean</span>'}</span>` : '';
  const how = HOW[g.how] ?? g.how;
  return `<tr data-id="${g.id}">
    <td class="no num">${no}</td>
    <td class="num">${fmtDate(g.endTime, true)}</td>
    <td><span class="opp">${side(g.color, `You played ${g.color === 'w' ? 'White' : 'Black'}`)}<b>${esc(g.opp.username)}</b><span class="r num">${g.opp.rating ?? ''}</span></span></td>
    <td><span class="result ${g.result}"><span class="mark">${{ win: 'W', loss: 'L', draw: 'D' }[g.result]}</span><span class="how">${esc(how)}</span></span></td>
    <td class="tc">${timeControl(g.timeControl)}</td>
    <td class="opening" title="${esc(g.opening)}">${esc(g.opening)}</td>
    <td class="right num">${Math.ceil(g.plies / 2)}</td>
    <td class="right acc-cell">${accCell}</td>
    <td>${errs}</td>
  </tr>`;
}
