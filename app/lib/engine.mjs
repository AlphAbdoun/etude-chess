// Thin UCI wrapper around a native Stockfish process.
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';

export class Engine extends EventEmitter {
  constructor(path, options = {}) {
    super();
    this.path = path;
    this.options = options;
    this.proc = null;
    this.buffer = '';
    this.listeners_ = new Set();
    this.chain = Promise.resolve();
    this.current = null; // active search state
  }

  async start() {
    if (this.proc) return;
    this.proc = spawn(this.path, [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    this.proc.on('exit', () => { this.proc = null; this.emit('exit'); });
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let i;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, i).trim();
        this.buffer = this.buffer.slice(i + 1);
        if (line) for (const fn of [...this.listeners_]) fn(line);
      }
    });
    this.send('uci');
    await this.waitFor((l) => l === 'uciok');
    for (const [name, value] of Object.entries(this.options)) this.send(`setoption name ${name} value ${value}`);
    await this.ready();
  }

  send(cmd) { if (this.proc) this.proc.stdin.write(cmd + '\n'); }

  waitFor(pred) {
    return new Promise((resolve) => {
      const fn = (line) => { if (pred(line)) { this.listeners_.delete(fn); resolve(line); } };
      this.listeners_.add(fn);
    });
  }

  async ready() { this.send('isready'); await this.waitFor((l) => l === 'readyok'); }

  setOption(name, value) {
    this.options[name] = value;
    return this.enqueue(async () => { this.send(`setoption name ${name} value ${value}`); await this.ready(); });
  }

  enqueue(task) {
    const run = this.chain.then(task, task);
    this.chain = run.catch(() => {});
    return run;
  }

  // Analyse one position. Scores are converted to White's point of view.
  analyse(fen, { depth = 16, movetime, multipv = 1, onInfo } = {}) {
    return this.enqueue(async () => {
      await this.start();
      const whiteToMove = fen.split(' ')[1] === 'w';
      const lines = new Map();
      this.send(`setoption name MultiPV value ${multipv}`);
      this.send(`position fen ${fen}`);
      const done = new Promise((resolve) => {
        const fn = (line) => {
          if (line.startsWith('info ') && line.includes(' pv ')) {
            const info = parseInfo(line, whiteToMove);
            if (info) {
              lines.set(info.multipv, info);
              if (onInfo) onInfo([...lines.values()].sort((a, b) => a.multipv - b.multipv));
            }
          } else if (line.startsWith('bestmove')) {
            this.listeners_.delete(fn);
            resolve(line.split(' ')[1]);
          }
        };
        this.listeners_.add(fn);
      });
      this.current = { stop: () => this.send('stop') };
      this.send(`go depth ${depth}${movetime ? ` movetime ${movetime}` : ''}`);
      const bestmove = await done;
      this.current = null;
      return { bestmove, lines: [...lines.values()].sort((a, b) => a.multipv - b.multipv) };
    });
  }

  stop() { if (this.current) this.current.stop(); }

  quit() { if (this.proc) { this.send('quit'); this.proc = null; } }
}

function parseInfo(line, whiteToMove) {
  const t = line.split(' ');
  const out = { multipv: 1, depth: 0, pv: [] };
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'depth': out.depth = +t[++i]; break;
      case 'multipv': out.multipv = +t[++i]; break;
      case 'nodes': out.nodes = +t[++i]; break;
      case 'nps': out.nps = +t[++i]; break;
      case 'score': {
        const kind = t[++i]; const v = +t[++i];
        const sign = whiteToMove ? 1 : -1;
        if (kind === 'cp') out.cp = v * sign; else out.mate = v * sign;
        if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') return null;
        break;
      }
      case 'pv': out.pv = t.slice(i + 1); i = t.length; break;
    }
  }
  if (out.cp === undefined && out.mate === undefined) return null;
  return out;
}
