// Plate-appearance model used for games the player is not pitching in. Same rules engine, coarser dice.
import type { Game, PAKind, Applied } from './rules';
import type { Move } from './fielding';
import type { Batter, FastPitcher } from './types';
import { Rng, clamp } from './rng';
export interface Env { k: number; bb: number; hr: number; hit: number; err: number }
export const ENV: Record<string, Env> = { MLB: { k: 1, bb: 1, hr: 1, hit: 1, err: 1 }, AAA: { k: 1, bb: 1.08, hr: 1, hit: 1.03, err: 1.2 }, AA: { k: 1.03, bb: 1.1, hr: 0.9, hit: 1.01, err: 1.4 }, 'A+': { k: 1.05, bb: 1.12, hr: 0.82, hit: 1.01, err: 1.6 }, A: { k: 1.05, bb: 1.15, hr: 0.72, hit: 1.02, err: 1.8 }, R: { k: 1.05, bb: 1.22, hr: 0.6, hit: 1.04, err: 2.2 }, COL: { k: 0.95, bb: 1.12, hr: 0.8, hit: 1.06, err: 2 }, JC: { k: 0.93, bb: 1.2, hr: 0.6, hit: 1.06, err: 2.4 }, SUM: { k: 1, bb: 1.1, hr: 0.5, hit: 0.98, err: 2 }, HS: { k: 0.92, bb: 1.2, hr: 0.3, hit: 1.02, err: 3.2 }, JV: { k: 0.9, bb: 1.4, hr: 0.18, hit: 1.02, err: 3.8 } };
export function fastPA(g: Game, b: Batter, p: FastPitcher, r: Rng, e: Env, tired = 0): Applied {
  const same = (b.bats === 'S' ? (p.throws === 'R' ? 'L' : 'R') : b.bats) === p.throws ? 1 : -1; const st = p.stuff + same * 2 - tired * 9, ct = p.control - tired * 8;
  const pk = clamp(0.222 * e.k * Math.exp((st - b.con) * 0.017 + (50 - b.eye) * 0.002), 0.04, 0.5), pb = clamp(0.083 * e.bb * Math.exp((b.eye - ct) * 0.0185), 0.015, 0.24), ph = 0.011, phr = clamp(0.031 * e.hr * Math.exp((b.pow - st) * 0.026 - p.gb * 0.4), 0.0015, 0.12);
  let x = r.next(); const L = g.pitcher; const np = 3.88 + (x < pk ? 0.9 : x < pk + pb ? 1.7 : 0) + r.gauss(0, 0.8); L.np += Math.max(1, Math.round(np)); L.st += Math.max(1, Math.round(np * 0.64)); if (r.chance(0.61)) L.fps++;
  L.swings += Math.round(np * 0.47); L.whiffs += r.chance(0.5) ? Math.round(np * 0.12 * Math.exp((st - 60) * 0.012) * 2) : 0;
  if (x < pk) return g.apply('K', [{ from: 0, to: -1, t: 1 }], b, { force: true }); x -= pk; if (x < pb) return g.apply('BB', g.walkMoves(), b); x -= pb; if (x < ph) return g.apply('HBP', g.walkMoves(), b); x -= ph;
  const on = g.on, all = (n: number): Move[] => { const m: Move[] = []; for (let i = 2; i >= 0; i--) if (on[i]) m.push({ from: (i + 1) as 1, to: Math.min(4, i + 1 + n) as 4, t: 3 }); return m; };
  if (x < phr) return g.apply('HR', [...all(4), { from: 0, to: 4, t: 9 }], b);
  if (r.chance(0.0175 * e.err)) { const m = all(1); m.push({ from: 0, to: 1, t: 4 }); return g.apply('E', m, b); }
  const babip = clamp(0.291 * e.hit * (1 + (b.con - st) * 0.0042 + (b.speed - 50) * 0.0008), 0.2, 0.42);
  if (r.chance(babip)) {
    const d = 0.215 + (b.pow - 60) * 0.0018 + (b.speed - 50) * 0.001, y = r.next(); if (y < 0.022 * (b.speed / 55)) return g.apply('3B', [...all(3), { from: 0, to: 3, t: 11 }], b);
    if (y < d) { const m: Move[] = []; if (on[2]) m.push({ from: 3, to: 4, t: 3 }); if (on[1]) m.push({ from: 2, to: 4, t: 6 }); if (on[0]) m.push({ from: 1, to: r.chance(0.42) ? 4 : 3, t: 8 }); m.push({ from: 0, to: 2, t: 8 }); return g.apply('2B', m, b); }
    const m: Move[] = []; let third = false; if (on[2]) m.push({ from: 3, to: 4, t: 3 }); if (on[1]) { const h = r.chance(0.6 + g.outs * 0.1); m.push({ from: 2, to: h ? 4 : 3, t: 6 }); third = !h; } if (on[0]) m.push({ from: 1, to: !third && r.chance(0.29) ? 3 : 2, t: 6 }); m.push({ from: 0, to: 1, t: 4 }); return g.apply('1B', m, b);
  }
  const gb = r.chance(0.47 + p.gb); const o = g.outs;
  if (gb) {
    if (on[0] && o < 2) { if (r.chance(0.42 - (b.speed - 50) * 0.002)) { const m: Move[] = [{ from: 1, to: -1, t: 2 }, { from: 0, to: -1, t: 4 }]; if (on[1]) m.push({ from: 2, to: 3, t: 4 }); if (on[2]) m.push({ from: 3, to: 4, t: 3 }); return g.apply('DP', m, b, { force: true }); } if (r.chance(0.6)) { const m: Move[] = [{ from: 1, to: -1, t: 2 }, { from: 0, to: 1, t: 4 }]; if (on[1]) m.push({ from: 2, to: 3, t: 4 }); if (on[2]) m.push({ from: 3, to: 4, t: 3 }); return g.apply('FC', m, b, { force: true }); } }
    const m: Move[] = [{ from: 0, to: -1, t: 4 }]; if (o < 2) { const run = !!on[2] && r.chance(0.5); if (run) m.push({ from: 3, to: 4, t: 3 }); if (on[1] && (!on[2] || run) && r.chance(0.6)) m.push({ from: 2, to: 3, t: 4 }); if (on[0] && !(on[1] && !m.some((k) => k.from === 2))) m.push({ from: 1, to: 2, t: 4 }); } return g.apply('OUT', m, b, { force: true });
  }
  if (on[2] && o < 2 && r.chance(0.44)) return g.apply('SF', [{ from: 0, to: -1, t: 4 }, { from: 3, to: 4, t: 7 }], b);
  return g.apply('OUT', [{ from: 0, to: -1, t: 4 }], b, { force: true });
}
export const PK: Record<string, PAKind> = {};
