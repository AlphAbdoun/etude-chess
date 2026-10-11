// Pulls a player's games from the chess.com public API and caches them by month.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { Chess } from '../public/vendor/chess.js';
import { parseEcoUrl } from '../public/js/scoring.mjs';

const UA = 'Etude/1.0 (personal game analysis; local app)';

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (res.status === 404) { const e = new Error('not-found'); e.status = 404; throw e; }
  if (!res.ok) throw new Error(`chess.com answered ${res.status}`);
  return res.json();
}

export async function fetchProfile(username) {
  const u = username.toLowerCase();
  const [profile, stats] = await Promise.all([
    getJson(`https://api.chess.com/pub/player/${u}`),
    getJson(`https://api.chess.com/pub/player/${u}/stats`).catch(() => ({})),
  ]);
  const rating = (k) => stats[k]?.last?.rating ?? null;
  return {
    username: profile.username || username,
    name: profile.name || null,
    avatar: profile.avatar || null,
    country: profile.country ? profile.country.split('/').pop() : null,
    joined: profile.joined || null,
    ratings: { rapid: rating('chess_rapid'), blitz: rating('chess_blitz'), bullet: rating('chess_bullet'), daily: rating('chess_daily') },
  };
}

export async function syncGames(dataDir, username, onProgress) {
  const u = username.toLowerCase();
  const dir = path.join(dataDir, 'archives', u);
  await fs.mkdir(dir, { recursive: true });
  const { archives } = await getJson(`https://api.chess.com/pub/player/${u}/games/archives`);
  const now = new Date();
  const recent = new Set([0, 1].map((back) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }));
  let fetched = 0;
  for (let i = 0; i < archives.length; i++) {
    const [y, m] = archives[i].split('/').slice(-2);
    const key = `${y}-${m}`;
    const file = path.join(dir, `${key}.json`);
    let cached = true;
    try { await fs.access(file); } catch { cached = false; }
    if (!cached || recent.has(key)) {
      const data = await getJson(archives[i]);
      await fs.writeFile(file, JSON.stringify(data.games || []));
      fetched++;
    }
    if (onProgress) onProgress(i + 1, archives.length);
  }
  return { months: archives.length, fetched };
}

export async function loadGames(dataDir, username) {
  const u = username.toLowerCase();
  const dir = path.join(dataDir, 'archives', u);
  let files = [];
  try { files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json')).sort(); } catch { return []; }
  const games = [];
  for (const f of files) {
    const list = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8'));
    for (const g of list) {
      if (g.rules !== 'chess' || !g.pgn) continue;
      games.push(normalise(g, u));
    }
  }
  const seen = new Set(games.map((g) => g.url).filter(Boolean));
  for (const g of await loadImported(dataDir, username)) if (!g.url || !seen.has(g.url)) games.push(g);
  games.sort((a, b) => b.endTime - a.endTime);
  return games;
}

// ---------- imported PGNs (bot games and anything the public API leaves out) ----------
const importFile = (dataDir, username) => path.join(dataDir, 'imported', `${username.toLowerCase()}.json`);

async function loadImported(dataDir, username) {
  try { return JSON.parse(await fs.readFile(importFile(dataDir, username), 'utf8')); } catch { return []; }
}

const isBotEvent = (event) => /\bvs\.? (computer|coach|bot)\b|\bcomputer\b/i.test(event || '');

export function splitPgn(text) {
  return text.replace(/\r\n?/g, '\n').split(/\n\s*\n(?=\s*\[Event )/).map((p) => p.trim()).filter((p) => /\d+\./.test(p));
}

function header(pgn, key) { return (pgn.match(new RegExp(`\\[${key} "([^"]*)"\\]`)) || [])[1]; }

function classFromTc(tc) {
  if (!tc || tc === '-' || tc === '?') return 'daily';
  if (tc.includes('/')) return 'daily';
  const [base, inc = 0] = tc.split('+').map(Number);
  const t = base + 40 * inc;
  return t < 180 ? 'bullet' : t < 600 ? 'blitz' : t < 3600 ? 'rapid' : 'daily';
}

function normaliseImported(pgn, u) {
  const c = new Chess();
  c.loadPgn(pgn); // throws on an unreadable game
  const white = header(pgn, 'White') || 'White', black = header(pgn, 'Black') || 'Black';
  const youWhite = white.toLowerCase() === u || black.toLowerCase() !== u;
  const res = header(pgn, 'Result');
  const result = res === '1/2-1/2' ? 'draw' : (res === '1-0') === youWhite && res !== '*' ? 'win' : 'loss';
  const term = (header(pgn, 'Termination') || '').toLowerCase();
  const how = /checkmate/.test(term) ? 'checkmated' : /resign/.test(term) ? 'resigned' : /time/.test(term) ? 'timeout'
    : /abandon/.test(term) ? 'abandoned' : /agree/.test(term) ? 'agreed' : /repetition/.test(term) ? 'repetition'
    : /stalemate/.test(term) ? 'stalemate' : /insufficient/.test(term) ? 'insufficient' : '';
  const date = (header(pgn, 'UTCDate') || header(pgn, 'EndDate') || header(pgn, 'Date') || '').replace(/\./g, '-');
  const time = header(pgn, 'EndTime') || header(pgn, 'UTCTime') || '12:00:00';
  const endTime = Math.floor((Date.parse(`${date}T${time.replace(/ .*/, '')}Z`) || Date.now()) / 1000);
  const eco = header(pgn, 'ECOUrl');
  const named = header(pgn, 'Opening');
  const { name, family } = eco || !named ? parseEcoUrl(eco) : { name: named, family: named.split(':')[0] };
  const event = header(pgn, 'Event');
  const tc = header(pgn, 'TimeControl');
  const elo = (k) => { const v = parseInt(header(pgn, k), 10); return Number.isFinite(v) ? v : null; };
  const link = header(pgn, 'Link') || null;
  return {
    id: 'imp-' + crypto.createHash('sha1').update(link || c.history().join(' ') + date + white + black).digest('hex').slice(0, 16),
    url: link,
    endTime,
    timeClass: isBotEvent(event) ? 'bot' : classFromTc(tc),
    timeControl: tc || '-',
    rated: false,
    imported: true,
    color: youWhite ? 'w' : 'b',
    you: { username: youWhite ? white : black, rating: elo(youWhite ? 'WhiteElo' : 'BlackElo') },
    opp: { username: youWhite ? black : white, rating: elo(youWhite ? 'BlackElo' : 'WhiteElo') },
    result,
    how,
    opening: name,
    family,
    eco,
    plies: c.history().length,
    chesscomAccuracy: null,
    chesscomAccuracies: null,
    pgn,
  };
}

export async function importPgn(dataDir, username, text, knownUrls) {
  const u = username.toLowerCase();
  const existing = await loadImported(dataDir, username);
  const ids = new Set(existing.map((g) => g.id));
  let added = 0, duplicates = 0, failed = 0;
  for (const pgn of splitPgn(text)) {
    let g;
    try { g = normaliseImported(pgn, u); } catch { failed++; continue; }
    if (ids.has(g.id) || (g.url && knownUrls.has(g.url))) { duplicates++; continue; }
    ids.add(g.id); existing.push(g); added++;
  }
  await fs.mkdir(path.join(dataDir, 'imported'), { recursive: true });
  await fs.writeFile(importFile(dataDir, username), JSON.stringify(existing));
  return { added, duplicates, failed };
}

export async function removeImported(dataDir, username, id) {
  const list = (await loadImported(dataDir, username)).filter((g) => g.id !== id);
  await fs.writeFile(importFile(dataDir, username), JSON.stringify(list));
}

const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

function countPlies(pgn) {
  const body = pgn.replace(/\[[^\]]*\]\s*/g, '').replace(/\{[^}]*\}/g, '').replace(/\d+\.(\.\.)?/g, ' ');
  return body.split(/\s+/).filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).length;
}

function normalise(g, u) {
  const youWhite = g.white.username.toLowerCase() === u;
  const you = youWhite ? g.white : g.black;
  const opp = youWhite ? g.black : g.white;
  const result = you.result === 'win' ? 'win' : DRAWS.has(you.result) ? 'draw' : 'loss';
  const eco = g.eco || (g.pgn.match(/\[ECOUrl "([^"]+)"/) || [])[1];
  const { name, family } = parseEcoUrl(eco);
  const plies = countPlies(g.pgn);
  return {
    id: g.uuid,
    url: g.url,
    endTime: g.end_time,
    timeClass: isBotEvent(header(g.pgn, 'Event')) || /-BOT$/i.test(opp.username) ? 'bot' : g.time_class,
    timeControl: g.time_control,
    rated: g.rated,
    color: youWhite ? 'w' : 'b',
    you: { username: you.username, rating: you.rating },
    opp: { username: opp.username, rating: opp.rating },
    result,
    how: result === 'win' ? opp.result : you.result,
    opening: name,
    family,
    eco,
    plies,
    chesscomAccuracy: g.accuracies ? (youWhite ? g.accuracies.white : g.accuracies.black) : null,
    chesscomAccuracies: g.accuracies ? { w: g.accuracies.white, b: g.accuracies.black } : null,
    pgn: g.pgn,
  };
}
