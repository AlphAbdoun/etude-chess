// Étude local server: serves the UI, syncs chess.com, runs Stockfish.
import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Engine } from './lib/engine.mjs';
import { analyseGame, pvToSan } from './lib/analysis.mjs';
import { syncGames, loadGames, fetchProfile, importPgn, removeImported } from './lib/chesscom.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const PORT = +(process.env.ETUDE_PORT || 4817);
const IDLE_EXIT_MS = 90_000;

const PRESETS = {
  fast: { depth: 12, movetime: 250 },
  standard: { depth: 16, movetime: 900 },
  deep: { depth: 20, movetime: 2500 },
};

await fs.mkdir(path.join(DATA, 'analysis'), { recursive: true });

// ---------- config ----------
const CONFIG_FILE = path.join(DATA, 'config.json');
// No default account: each install asks for its own chess.com username on first launch.
let config = { username: '', preset: 'standard', theme: 'auto', syncedAt: null, profile: null };
try { config = { ...config, ...JSON.parse(await fs.readFile(CONFIG_FILE, 'utf8')) }; } catch { /* first run */ }
const saveConfig = () => fs.writeFile(CONFIG_FILE, JSON.stringify(config, null, 2));

// ---------- engine ----------
function findEngine() {
  const dir = path.join(ROOT, 'engine');
  if (!existsSync(dir)) return null;
  const exe = readdirSync(dir).find((f) => /^stockfish.*\.exe$/i.test(f)) || readdirSync(dir).find((f) => /^stockfish/i.test(f));
  return exe ? path.join(dir, exe) : null;
}
const ENGINE_PATH = findEngine();
const cpus = os.cpus().length;
const engine = ENGINE_PATH ? new Engine(ENGINE_PATH, { Threads: Math.max(1, cpus - 1), Hash: 256 }) : null;
const live = ENGINE_PATH ? new Engine(ENGINE_PATH, { Threads: Math.max(1, Math.floor(cpus / 2)), Hash: 128 }) : null;

// ---------- events (SSE) ----------
const clients = new Set();
function broadcast(type, data) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}

// ---------- games + analysis cache ----------
let games = [];
const gameById = new Map();
async function reloadGames() {
  games = config.username ? await loadGames(DATA, config.username) : [];
  gameById.clear();
  for (const g of games) gameById.set(g.id, g);
}

const analysisIndex = new Map();
const analysisFile = (id) => path.join(DATA, 'analysis', `${id}.json`);
function indexEntry(a, game) {
  const you = game?.color || 'w';
  const yourMoves = a.moves.filter((m) => m.color === you);
  const phaseLoss = { opening: [0, 0], middlegame: [0, 0], endgame: [0, 0] };
  for (const m of yourMoves) { phaseLoss[m.phase][0] += m.loss; phaseLoss[m.phase][1]++; }
  return {
    accuracy: a.accuracy, counts: a.counts, depth: a.depth, keyMoments: a.keyMoments.length,
    yourBad: yourMoves.filter((m) => ['mistake', 'blunder', 'miss'].includes(m.cls)).map((m) => ({
      ply: m.ply, cls: m.cls, phase: m.phase, clock: m.clock, loss: m.loss, san: m.san, color: m.color,
      fen: m.fenBefore, bestUci: m.bestUci, bestSan: m.bestSan, bestScore: m.bestScore,
    })),
    yourMoves: yourMoves.length,
    yourBest: yourMoves.filter((m) => m.cls === 'brilliant' || m.cls === 'great').map((m) => ({
      ply: m.ply, cls: m.cls, san: m.san, color: m.color, from: m.from, to: m.to,
      fen: m.fenBefore, fenAfter: m.fenAfter, bestUci: m.bestUci, bestScore: m.bestScore, evalAfter: m.evalAfter,
    })),
    phaseLoss,
  };
}
async function loadIndex() {
  const files = (await fs.readdir(path.join(DATA, 'analysis'))).filter((f) => f.endsWith('.json'));
  for (const f of files) {
    try {
      const a = JSON.parse(await fs.readFile(path.join(DATA, 'analysis', f), 'utf8'));
      const id = f.slice(0, -5);
      if (a.version === 2) analysisIndex.set(id, indexEntry(a, gameById.get(id)));
    } catch { /* skip corrupt file */ }
  }
}

// ---------- analysis queue ----------
const queue = [];
let running = null;
let cancelled = false;
function enqueue(ids, force, front) {
  for (const id of ids) {
    if (!gameById.has(id)) continue;
    if (!force && analysisIndex.has(id)) continue;
    if (running?.id === id) continue;
    if (queue.includes(id)) { if (!front) continue; queue.splice(queue.indexOf(id), 1); }
    if (front) queue.unshift(id); else queue.push(id);
  }
  broadcast('queue', queueState());
  saveQueue();
  pump();
}
function queueState() { return { running, queued: [...queue] }; }
// The queue is saved so a long backfill resumes after a restart.
const QUEUE_FILE = path.join(DATA, 'queue.json');
function saveQueue() {
  const ids = [...(running ? [running.id] : []), ...queue];
  fs.writeFile(QUEUE_FILE, JSON.stringify({ username: config.username, ids })).catch(() => {});
}
async function pump() {
  if (running || !queue.length || !engine) return;
  const id = queue.shift();
  const game = gameById.get(id);
  running = { id, done: 0, total: 1 };
  cancelled = false;
  broadcast('queue', queueState());
  const settings = PRESETS[config.preset] || PRESETS.standard;
  try {
    const a = await analyseGame(engine, game, settings, (done, total) => {
      running = { id, done, total };
      if (cancelled) throw new Error('cancelled');
      broadcast('progress', running);
    });
    await fs.writeFile(analysisFile(id), JSON.stringify(a));
    analysisIndex.set(id, indexEntry(a, game));
    broadcast('analysed', { id, summary: analysisIndex.get(id) });
  } catch (e) {
    if (e.message !== 'cancelled') broadcast('error', { id, message: String(e.message || e) });
  }
  running = null;
  broadcast('queue', queueState());
  saveQueue();
  pump();
}

// ---------- live analysis ----------
let liveToken = 0;

// ---------- idle shutdown ----------
let lastBeat = Date.now();
setInterval(() => {
  if (Date.now() - lastBeat > IDLE_EXIT_MS && !running && !queue.length && !clients.size) shutdown();
}, 10_000).unref();
function shutdown() {
  engine?.quit(); live?.quit();
  process.exit(0);
}

// ---------- http ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.webm': 'audio/webm', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
async function readBody(req) {
  let s = '';
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
}
function listGame(g) {
  const { pgn, ...rest } = g;
  return { ...rest, analysis: analysisIndex.get(g.id) || null };
}

const routes = {
  'GET /api/state': () => ({
    config: { username: config.username, preset: config.preset, theme: config.theme, syncedAt: config.syncedAt },
    profile: config.profile,
    engine: ENGINE_PATH ? { name: path.basename(ENGINE_PATH), threads: Math.max(1, cpus - 1) } : null,
    presets: PRESETS,
    games: games.length,
    queue: queueState(),
  }),
  'POST /api/config': async (req) => {
    const body = await readBody(req);
    const userChanged = !!body.username && body.username.trim().toLowerCase() !== config.username.toLowerCase();
    if (body.username) config.username = body.username.trim();
    if (body.preset && PRESETS[body.preset]) config.preset = body.preset;
    if (body.theme) config.theme = body.theme;
    if (userChanged) { config.syncedAt = null; config.profile = null; queue.length = 0; await reloadGames(); }
    await saveConfig();
    return { ok: true, userChanged };
  },
  'POST /api/sync': async () => {
    const username = config.username;
    if (!username) return { ok: false, message: 'Set your chess.com username first.' };
    broadcast('sync', { phase: 'start' });
    try {
      config.profile = await fetchProfile(username).catch((e) => { if (e.status === 404) throw e; return config.profile; });
      const r = await syncGames(DATA, username, (done, total) => broadcast('sync', { phase: 'months', done, total }));
      await reloadGames();
      config.syncedAt = Date.now();
      await saveConfig();
      broadcast('sync', { phase: 'done', games: games.length });
      return { ok: true, ...r, games: games.length };
    } catch (e) {
      const message = e.status === 404 ? `No chess.com player called “${username}”.` : `Couldn’t reach chess.com (${e.message}).`;
      broadcast('sync', { phase: 'error', message });
      return { ok: false, message };
    }
  },
  'GET /api/games': () => games.map(listGame),
  'POST /api/import': async (req) => {
    const { pgn = '' } = await readBody(req);
    if (!pgn.trim()) return { ok: false, message: 'Paste a PGN or drop a .pgn file first.' };
    if (!config.username) return { ok: false, message: 'Set your chess.com username first, so Étude knows which side you played.' };
    const r = await importPgn(DATA, config.username, pgn, new Set(games.map((g) => g.url).filter(Boolean)));
    await reloadGames();
    return { ok: true, ...r, games: games.length };
  },
  'POST /api/import/remove': async (req) => {
    const { id } = await readBody(req);
    if (!gameById.get(id)?.imported) return { ok: false, message: 'Only imported games can be removed.' };
    await removeImported(DATA, config.username, id);
    await fs.rm(analysisFile(id), { force: true });
    analysisIndex.delete(id);
    await reloadGames();
    return { ok: true };
  },
  'POST /api/analyse': async (req) => {
    const { ids = [], force = false, front = false } = await readBody(req);
    if (!engine) return { ok: false, message: 'Stockfish isn’t installed in app/engine.' };
    enqueue(ids, force, front);
    return { ok: true, ...queueState() };
  },
  'POST /api/analyse/cancel': async () => {
    queue.length = 0;
    if (running) cancelled = true;
    broadcast('queue', queueState());
    fs.writeFile(QUEUE_FILE, JSON.stringify({ username: config.username, ids: [] })).catch(() => {});
    return { ok: true };
  },
  'POST /api/heartbeat': () => { lastBeat = Date.now(); return { ok: true }; },
  'POST /api/quit': () => { setTimeout(shutdown, 100); return { ok: true }; },
};

async function handle(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const key = `${req.method} ${url.pathname}`;
  lastBeat = Date.now();

  if (routes[key]) return send(res, 200, await routes[key](req));

  if (key === 'GET /api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(`event: queue\ndata: ${JSON.stringify(queueState())}\n\n`);
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
    req.on('close', () => { clients.delete(res); clearInterval(ping); lastBeat = Date.now(); });
    return;
  }

  const gameMatch = url.pathname.match(/^\/api\/games\/([\w-]+)$/);
  if (req.method === 'GET' && gameMatch) {
    const g = gameById.get(gameMatch[1]);
    if (!g) return send(res, 404, { message: 'Game not found' });
    let analysis = null;
    try { analysis = JSON.parse(await fs.readFile(analysisFile(g.id), 'utf8')); if (analysis.version !== 2) analysis = null; } catch { /* not analysed yet */ }
    const index = games.indexOf(g);
    return send(res, 200, { ...g, number: games.length - index, analysis });
  }

  if (key === 'GET /api/live') {
    if (!live) return send(res, 503, { message: 'No engine' });
    const fen = url.searchParams.get('fen');
    const multipv = Math.min(5, +(url.searchParams.get('multipv') || 3));
    const token = ++liveToken;
    live.stop();
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    let last = 0;
    let closed = false;
    req.on('close', () => { closed = true; if (token === liveToken) live.stop(); });
    const emit = (lines, final) => {
      if (closed) return;
      const out = lines.map((l) => ({ multipv: l.multipv, depth: l.depth, cp: l.cp, mate: l.mate, uci: l.pv.slice(0, 12), san: pvToSan(fen, l.pv, 12) }));
      res.write(`event: ${final ? 'final' : 'info'}\ndata: ${JSON.stringify(out)}\n\n`);
    };
    live.analyse(fen, {
      depth: Math.min(30, +(url.searchParams.get('depth') || 24)), multipv,
      onInfo: (lines) => {
        if (token !== liveToken) return live.stop();
        const now = Date.now();
        if (now - last > 180) { last = now; emit(lines); }
      },
    }).then((r) => { if (token === liveToken) emit(r.lines, true); if (!closed) res.end(); })
      .catch(() => { if (!closed) res.end(); });
    return;
  }

  // static files
  let file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
  if (!file.startsWith(PUBLIC)) return send(res, 403, { message: 'Forbidden' });
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    send(res, 404, { message: 'Not found' });
  }
}

await reloadGames();
await loadIndex();
try {
  const saved = JSON.parse(await fs.readFile(QUEUE_FILE, 'utf8'));
  if (config.username && saved.username?.toLowerCase() === config.username.toLowerCase() && saved.ids?.length) enqueue(saved.ids);
} catch { /* nothing to resume */ }

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => { try { send(res, 500, { message: String(e.message || e) }); } catch { /* socket gone */ } });
});
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') { console.log(`Étude already running on ${PORT}`); process.exit(0); }
  throw e;
});
server.listen(PORT, '127.0.0.1', () => console.log(`Étude running at http://127.0.0.1:${PORT}`));
