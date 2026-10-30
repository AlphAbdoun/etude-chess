// Board sounds, synthesised with Web Audio: no sample files, works offline.
let ctx = null;
let master = null;

const prefs = { on: true, volume: 0.7, pack: 'recorded' };
try {
  const saved = JSON.parse(localStorage.getItem('etude:sound') || 'null');
  if (saved) Object.assign(prefs, saved);
} catch { /* storage unavailable */ }

export const soundPrefs = () => ({ ...prefs });
export function setSound(next) {
  Object.assign(prefs, next);
  if (master) master.gain.value = prefs.volume;
  try { localStorage.setItem('etude:sound', JSON.stringify(prefs)); } catch { /* storage unavailable */ }
}

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = prefs.volume;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

let noiseBuf = null;
function noise(a) {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate * 0.25, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = a.createBufferSource();
  src.buffer = noiseBuf;
  return src;
}

// A piece set down on a wooden board: a filtered click plus a short body resonance.
function tap(t, { pitch = 1, gain = 1, body = 1 } = {}) {
  const a = ctx;
  const n = noise(a);
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = 1500 * pitch; bp.Q.value = 1.1;
  const ng = a.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.9 * gain, t + 0.002);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
  n.connect(bp).connect(ng).connect(master);
  n.start(t); n.stop(t + 0.06);

  const o = a.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(420 * pitch, t);
  o.frequency.exponentialRampToValueAtTime(190 * pitch, t + 0.07);
  const og = a.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.55 * gain * body, t + 0.003);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
  o.connect(og).connect(master);
  o.start(t); o.stop(t + 0.12);
}

function tone(t, freq, { dur = 0.25, gain = 0.25, type = 'sine' } = {}) {
  const o = ctx.createOscillator();
  o.type = type; o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

const SOUNDS = {
  move: (t) => tap(t),
  capture: (t) => { tap(t, { gain: 1.15, pitch: 0.85, body: 1.6 }); tap(t + 0.022, { gain: 0.7, pitch: 0.7, body: 1.2 }); },
  castle: (t) => { tap(t); tap(t + 0.11, { pitch: 0.9 }); },
  check: (t) => { tap(t, { gain: 1.05 }); tone(t + 0.01, 1318, { dur: 0.18, gain: 0.16, type: 'triangle' }); tone(t + 0.07, 1760, { dur: 0.22, gain: 0.12, type: 'triangle' }); },
  promote: (t) => { tap(t); tone(t + 0.03, 880, { dur: 0.16, gain: 0.14 }); tone(t + 0.12, 1318, { dur: 0.3, gain: 0.14 }); },
  mate: (t) => { tap(t, { gain: 1.2, body: 1.5 }); [523, 659, 784, 1047].forEach((f, i) => tone(t + 0.08 + i * 0.07, f, { dur: 0.9, gain: 0.1 })); },
  solved: (t) => { tone(t, 784, { dur: 0.25, gain: 0.16 }); tone(t + 0.09, 1175, { dur: 0.45, gain: 0.16 }); },
  wrong: (t) => { tone(t, 220, { dur: 0.18, gain: 0.12, type: 'square' }); tone(t + 0.09, 185, { dur: 0.22, gain: 0.1, type: 'square' }); },
};

// Recorded sounds in /sounds; events without a recording fall back to the synth above.
const RECORDED = {
  move: ['move-self.mp3'],
  capture: ['capture.mp3'],
  castle: ['castle.mp3'],
  check: ['move-check.mp3'],
  promote: ['promote.mp3'],
  mate: ['move-check.mp3', 'game-end.webm'],
  end: ['game-end.webm'],
};
const buffers = new Map();
let loading = null;
function loadRecorded() {
  if (loading) return loading;
  const a = audio();
  const files = [...new Set(Object.values(RECORDED).flat())];
  loading = Promise.all(files.map(async (f) => {
    try {
      const res = await fetch(`/sounds/${f}`);
      if (res.ok) buffers.set(f, await a.decodeAudioData(await res.arrayBuffer()));
    } catch { /* that file falls back to the synth */ }
  }));
  return loading;
}

function playBuffer(buf, t) {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(master);
  src.start(t);
  return buf.duration;
}

function playRecorded(name, t) {
  const files = RECORDED[name];
  if (!files || !files.every((f) => buffers.has(f))) return false;
  let at = t;
  for (const f of files) at += playBuffer(buffers.get(f), at) * 0.55;
  return true;
}

export function play(name) {
  if (!prefs.on || (!SOUNDS[name] && !RECORDED[name])) return;
  try {
    const a = audio();
    const t = a.currentTime + 0.005;
    if (prefs.pack !== 'synth') {
      if (!loading) loadRecorded();
      if (playRecorded(name, t)) return;
    }
    (SOUNDS[name] || SOUNDS.mate)(t);
  } catch { /* audio unavailable */ }
}

// Decode the recordings early so the first move already uses them.
export function warmUp() {
  if (prefs.pack === 'synth') return;
  try { loadRecorded(); } catch { /* audio unavailable */ }
}

// The sound a move makes, read from its SAN.
export function soundForSan(san) {
  if (!san) return 'move';
  if (san.includes('#')) return 'mate';
  if (san.includes('+')) return 'check';
  if (san.includes('=')) return 'promote';
  if (san.startsWith('O-O')) return 'castle';
  if (san.includes('x')) return 'capture';
  return 'move';
}
