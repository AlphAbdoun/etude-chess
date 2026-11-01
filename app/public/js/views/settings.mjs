import { h, esc, api, toast, icon } from '../util.mjs';
import { store, refreshState, refreshGames, applyTheme, sync } from '../app.mjs';
import { play, soundPrefs, setSound } from '../sound.mjs';

export function renderSettings(main) {
  const { config, engine, presets } = store.state;
  const page = h('div', { class: 'page settings' });
  page.innerHTML = `
    <div class="page-head"><h1>Settings</h1></div>
    <form class="setting" id="userForm">
      <div><h3>chess.com account</h3><div class="hint">Games are pulled from this username’s public archive. Switching accounts keeps each account’s analysis on disk.</div></div>
      <div class="row">
        <input class="field" id="username" value="${esc(config.username)}" placeholder="chess.com username" autocomplete="off" spellcheck="false" aria-label="chess.com username" style="width:240px">
        <button class="btn" type="submit">Save and sync</button>
      </div>
    </form>
    <div class="setting">
      <div><h3>Analysis depth</h3><div class="hint">Applies to the next games you analyse. Already-analysed games keep their depth, and you can re-run them.</div></div>
      <div class="radio-list" id="preset">
        ${radio('fast', 'Fast', `Depth ${presets.fast.depth}. About 20 seconds a game. Good for clearing a backlog.`)}
        ${radio('standard', 'Standard', `Depth ${presets.standard.depth}. About a minute a game. Close to chess.com’s Game Review.`)}
        ${radio('deep', 'Deep', `Depth ${presets.deep.depth}. A few minutes a game. For the games that matter.`)}
      </div>
    </div>
    <div class="setting">
      <div><h3>Appearance</h3><div class="hint">Auto follows Windows.</div></div>
      <div class="row"><div class="seg" id="theme"><button type="button" data-v="auto">Auto</button><button type="button" data-v="dark">Dark</button><button type="button" data-v="light">Light</button></div></div>
    </div>
    <div class="setting">
      <div><h3>Sound</h3><div class="hint">Piece moves, captures, checks, castling and solved studies.</div></div>
      <div class="row">
        <div class="seg" id="soundOn"><button type="button" data-v="on">On</button><button type="button" data-v="off">Off</button></div>
        <div class="seg" id="soundPack" aria-label="Sound pack"><button type="button" data-v="recorded">Recorded</button><button type="button" data-v="synth">Synthesised</button></div>
        <label class="volume"><span class="muted">Volume</span><input type="range" id="volume" min="0" max="1" step="0.05" aria-label="Sound volume"></label>
        <button class="btn btn-quiet btn-small" type="button" id="soundTest">Test</button>
      </div>
    </div>
    <div class="setting">
      <div><h3>Engine</h3><div class="hint">Runs on this computer. Nothing is uploaded.</div></div>
      <div>${engine ? `<div><b>${esc(engine.name.replace(/\.exe$/i, ''))}</b> <span class="muted">· ${engine.threads} threads</span></div>` : '<div style="color:var(--c-blunder)">Stockfish wasn’t found in <code>app/engine</code>. Run <code>install.ps1</code> again.</div>'}</div>
    </div>
    <div class="setting">
      <div><h3>Keyboard</h3><div class="hint">In a game review.</div></div>
      <div class="keys">
        <span><span class="kbd">←</span> <span class="kbd">→</span></span><span>Previous and next move (or scroll over the board)</span>
        <span><span class="kbd">Home</span> <span class="kbd">End</span></span><span>Start and end of the game</span>
        <span><span class="kbd">F</span></span><span>Flip the board</span>
        <span><span class="kbd">E</span></span><span>Live engine lines</span>
        <span><span class="kbd">M</span></span><span>Sound on or off</span>
        <span><span class="kbd">Esc</span></span><span>Leave a study or an exploration</span>
        <span><span class="kbd">Right-click</span></span><span>Mark a square red. Right-drag draws an arrow. Hold Shift for green, Ctrl for blue, Alt for the other colour. Left-click clears.</span>
      </div>
    </div>
    <div class="setting">
      <div><h3>Close Étude</h3><div class="hint">The engine stops on its own a minute after the window closes. This stops it now.</div></div>
      <div class="row"><button class="btn btn-quiet" type="button" id="quit">Stop the engine and close</button></div>
    </div>`;
  main.append(page);

  page.querySelectorAll('#preset input').forEach((r) => { r.checked = r.value === config.preset; r.onchange = async () => { await api.post('/api/config', { preset: r.value }); await refreshState(); toast(`Analysis depth: ${r.value}`); }; });
  const themeSeg = page.querySelector('#theme');
  const paintTheme = () => themeSeg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === store.state.config.theme));
  paintTheme();
  themeSeg.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    await api.post('/api/config', { theme: b.dataset.v });
    store.state.config.theme = b.dataset.v;
    applyTheme(b.dataset.v); paintTheme();
  });
  const soundSeg = page.querySelector('#soundOn'), vol = page.querySelector('#volume'), packSeg = page.querySelector('#soundPack');
  const paintSound = () => {
    const p = soundPrefs();
    soundSeg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.v === 'on') === p.on));
    vol.value = p.volume; vol.disabled = !p.on;
    packSeg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === p.pack));
  };
  packSeg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; setSound({ pack: b.dataset.v }); paintSound(); play('capture'); });
  paintSound();
  soundSeg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; setSound({ on: b.dataset.v === 'on' }); paintSound(); if (b.dataset.v === 'on') play('move'); });
  vol.addEventListener('input', () => setSound({ volume: +vol.value }));
  vol.addEventListener('change', () => play('capture'));
  page.querySelector('#soundTest').onclick = () => {
    ['move', 'capture', 'castle', 'check', 'promote', 'mate', 'end'].forEach((n, i) => setTimeout(() => play(n), i * 520));
  };
  page.querySelector('#userForm').onsubmit = async (e) => {
    e.preventDefault();
    const username = page.querySelector('#username').value.trim();
    if (!/^[\w-]{3,25}$/.test(username)) return toast('chess.com usernames are 3–25 letters, digits, - or _.');
    await api.post('/api/config', { username });
    await refreshState();
    await refreshGames();
    location.hash = '#/games';
    sync();
  };
  page.querySelector('#quit').onclick = async () => {
    await api.post('/api/quit').catch(() => {});
    window.close();
    document.body.innerHTML = '<div style="display:grid;place-items:center;height:100vh;font:italic 500 22px var(--font-book);color:var(--text-2)">Étude has stopped. You can close this window.</div>';
  };
  return () => {};
}

function radio(v, title, desc) {
  return `<label><input type="radio" name="preset" value="${v}"><div><b>${title}</b><span>${desc}</span></div></label>`;
}
