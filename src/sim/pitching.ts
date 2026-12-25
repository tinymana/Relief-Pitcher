// The pitch engine: execution + attributes decide where the ball goes; physics carries it; the batter answers.
import { Rng, clamp } from './rng';
import { PITCHES, PitchId } from './pitches';
import { aimPitch, flyPitch, HALF_ZONE, IN, MOUND, Park, PitchFlight, Spin } from './physics';
import { batterReact, cellOf, Memory, sideOf, Situation, SwingResult, zoneDist, ZoneBox, zoneOf } from './batter';
import { Play, resolveContact } from './fielding';
import type { Batter, Pitcher } from './types';

/** What the player's hands did. All values are normalised: 0 = perfect, ±1 = badly off. */
export interface Execution { power: number; /** 0..1 effort */ accX: number; accY: number; timing: number; /** + = late */ }
export interface PitchState { fatigue: number; confidence: number; pressure: number }
export interface PitchCall { type: PitchId; x: number; y: number }
export type CallResult = 'ball' | 'called' | 'swinging' | 'foul' | 'hbp' | 'play' | 'foulout';
export interface PitchOutcome { call: PitchCall; mph: number; x: number; y: number; quality: number; result: CallResult; swing: SwingResult; play?: Play; flight?: PitchFlight; rel: [number, number, number]; spin: Spin; cell: number; inZone: boolean; hbreak: number; vbreak: number; read: number; grade: string }

export const SLOT = { over: { y: 1.69, x: 0.40, ivb: 1.12, hb: 0.72 }, threeq: { y: 1.64, x: 0.53, ivb: 1, hb: 1 }, side: { y: 1.26, x: 0.86, ivb: 0.42, hb: 1.42 }, sub: { y: 0.86, x: 0.90, ivb: -0.15, hb: 1.5 } } as const;
export function releasePoint(p: Pitcher): [number, number, number] { const s = SLOT[p.slot], k = p.height / 1.88; return [(p.throws === 'R' ? 1 : -1) * s.x * k, 0.2 + s.y * k, MOUND - 1.3 * k]; }
export const execScore = (e: Execution) => clamp(1 - (Math.abs(e.timing) * 0.5 + Math.hypot(e.accX, e.accY) * 0.42 + (1 - e.power) * 0.18), 0, 1);
export const gradeOf = (q: number) => (q > 0.93 ? 'Perfect' : q > 0.8 ? 'Great' : q > 0.62 ? 'Good' : q > 0.4 ? 'Off' : 'Missed');

/** Execution a computer pitcher (or a simulated appearance) would produce. */
export function autoExec(p: Pitcher, s: PitchState, rng: Rng, skill = 0.6): Execution { const w = 0.36 * (1.3 - skill * 0.6) * (1 + s.pressure * (0.34 - p.composure * 0.0032)); return { power: clamp(rng.gauss(0.95, 0.05), 0.7, 1), accX: rng.gauss(0, w), accY: rng.gauss(0, w), timing: rng.gauss(0, w) }; }

export function commandSpread(p: Pitcher, t: PitchId, s: PitchState): number {
  const r = p.arsenal.find((a) => a.id === t)?.r ?? 30, c0 = p.control * 0.8 + r * 0.2, ctl = c0 < 48 ? 48 + (c0 - 48) * 0.36 : c0; const base = 0.1665 - (ctl - 50) * 0.00125; const nerv = 1 + s.pressure * clamp(0.36 - p.composure * 0.0035, 0, 0.4) + clamp(50 - s.confidence, 0, 50) * 0.003;
  return Math.max(0.06, base) * (0.62 + 0.38 * PITCHES[t].diff) * nerv * (1 + s.fatigue * s.fatigue * 0.5);
}
export interface ThrowCtx { park: Park; wind: [number, number]; wet: number; def: number[]; level: number; on: ({ speed: number } | null)[]; keepPath: boolean }

export function throwPitch(p: Pitcher, b: Batter, call: PitchCall, e: Execution, st: PitchState, sit: Situation, mem: Memory, c: ThrowCtx, rng: Rng): PitchOutcome {
  const def = PITCHES[call.type], ar = p.arsenal.find((a) => a.id === call.type)?.r ?? 35, slot = SLOT[p.slot], arm = p.throws === 'R' ? 1 : -1, q = execScore(e), sd = commandSpread(p, call.type, st);
  // --- execution moves the ball in a way the player can read: late = low and glove side, early = high and arm side
  const forgive = 1.0 - p.control * 0.0022; const x = call.x + arm * (-e.timing * 0.13) * forgive + e.accX * 0.19 * forgive + rng.gauss(0, sd * (0.72 + 0.5 * (1 - q))), y = call.y - e.timing * 0.17 * forgive + e.accY * 0.19 * forgive + rng.gauss(0, sd * (0.72 + 0.5 * (1 - q)));
  const mph = p.velo * def.velo * (0.925 + 0.075 * e.power) * (1 - 0.055 * st.fatigue * st.fatigue) - (1 - q) * 0.8 + rng.gauss(0, 0.55) + clamp(st.confidence - 50, -30, 40) * 0.008;
  const mv = (0.58 + 0.42 * (ar * 0.55 + p.stuff * 0.45) / 60) * (0.86 + 0.18 * q) * (1 - 0.1 * st.fatigue); const s: Spin = { ivb: (def.ivb > 0 ? def.ivb * slot.ivb : def.ivb * (p.slot === 'sub' ? 0.5 : 1)) * (def.group === 'fast' ? 0.72 + 0.28 * mv : mv), hb: arm * def.hb * (def.hb > 0 ? slot.hb : p.slot === 'over' ? 0.8 : p.slot === 'threeq' ? 1 : 1.18) * mv };
  let kx = 0, ky = 0; if (call.type === 'KN') { s.flutter = [rng.range(0, 6.28), rng.range(5, 13), rng.range(0, 6.28), rng.range(5, 12)]; kx = rng.gauss(0, 0.09); ky = rng.gauss(0, 0.09); }
  const px = x + kx, py = Math.max(-0.1, y + ky), rel = releasePoint(p); let flight: PitchFlight | undefined, fx = px, fy = py; const air = c.park.air;
  if (c.keepPath) { flight = flyPitch(rel, aimPitch(rel, mph, s, px, py, air, c.wind[1]), s, air, c.wind[1]); fx = flight.px; fy = flight.py; }
  const z = zoneOf(b.height), hbi = Math.abs(s.hb), vbi = def.group === 'fast' ? Math.abs(s.ivb - 9) : Math.max(0, 14 - s.ivb), move = Math.min(24, Math.hypot(hbi * 0.75, vbi) * 0.75) - 7;
  const eff = p.stuff * 0.5 + ar * 0.5 - st.fatigue * 12 + (st.confidence - 50) * 0.05 + (p.slot === 'side' || p.slot === 'sub' ? (sideOf(b, p.throws) === p.throws ? 5 : -5.5) : 0); const cell = cellOf(fx, fy, z), read = mem.read(b.id, call.type, cell, sit.iq);
  const swing = batterReact(b, { type: call.type, mph, fb: p.velo, x: fx, y: fy, move, stuff: eff, quality: q, throws: p.throws }, sit, mem, rng); mem.add(b.id, { t: call.type, cell, mph, x: fx, y: fy });
  const inZone = zoneDist(fx, fy, z) <= 0; let result: CallResult, play: Play | undefined;
  if (swing.k === 'take') result = inZone ? 'called' : 'ball'; else if (swing.k === 'hbp') result = 'hbp'; else if (swing.k === 'miss') result = 'swinging';
  else { play = resolveContact(swing.ev, swing.la, swing.spray, clamp(fy, 0.25, 1.4), { park: c.park, wind: c.wind, wet: c.wet, outs: sit.outs, on: c.on, batSpeed: b.speed, side: sideOf(b, p.throws), def: c.def, level: c.level }, rng); result = play.kind === 'FOUL' ? 'foul' : play.kind === 'FOULOUT' ? 'foulout' : 'play'; }
  return { call, mph, x: fx, y: fy, quality: q, result, swing, play, flight, rel, spin: s, cell, inZone, hbreak: s.hb, vbreak: s.ivb, read, grade: gradeOf(q) };
}
export { HALF_ZONE, IN };

/** Catcher's suggestion: sequencing built from the count, the scouting report and what he has already seen. */
export function catcherCall(p: Pitcher, b: Batter, balls: number, strikes: number, mem: Memory, rng: Rng, iq = 0.6): PitchCall & { why: string } {
  const z: ZoneBox = zoneOf(b.height), side = sideOf(b, p.throws), sx = side === 'R' ? 1 : -1, w = HALF_ZONE, H = z.hi - z.lo; const behind = balls > strikes && !(balls === 1 && strikes === 0), ahead = strikes === 2 && balls < 3; const tight = clamp(0.5 + p.control * 0.0036, 0.5, 0.82); const mine = mem.byBatter.get(b.id) ?? [], last = mine[mine.length - 1];
  let best: (PitchCall & { why: string }) | null = null, bs = -1e9;
  for (const a of p.arsenal) {
    const d = PITCHES[a.id]; for (let cell = 0; cell < 9; cell++) {
      const col = cell % 3, row = (cell / 3) | 0; let x = (col - 1) * w * tight, y = (z.hi + z.lo) / 2 + (1 - row) * (H / 3) * (tight + 0.22); let s = a.r * 0.5 - b.hot[cell] * 16 - mem.read(b.id, a.id, cell, 1) * 34 + rng.gauss(0, 7 * (1.4 - iq));
      if (row === 1 && col === 1) s -= 15; if (d.id === 'EP') s -= 24;
      if (d.group === 'fast' && d.ivb > 13 && row === 0) s += 6; if (d.gb > 0.1 && row === 2) s += 8; if (d.group === 'break' && row === 0) s -= 14; if (d.group === 'off' && row < 2) s -= 12; if (d.group === b.likes) s -= 7;
      if (side !== p.throws && d.group === 'off') s += 6; if (side === p.throws && d.group === 'break') s += 7; if (last && last.t !== a.id) s += 4; if (last && Math.abs(last.mph - p.velo * d.velo) > 7) s += 5;
      if (behind) { s += d.group === 'fast' ? 10 : 0; s -= d.diff * 14; s += p.control * 0; } else s += d.whiff * (ahead ? 60 : 16);
      let why = ''; if (ahead) { const e = (0.05 + 0.05 * iq); if (row === 2) y -= e + H / 6 - 0.02; if (row === 0 && d.group === 'fast') y += e + H / 7; if (col !== 1) x *= 1.32; why = d.whiff > 0.1 ? 'Put him away. Make him chase.' : 'Climb the ladder.'; }
      else if (behind) { x *= 0.6; y = y * 0.8 + (z.lo + z.hi) / 2 * 0.2; why = 'We need a strike here.'; } else why = b.hot[cell] < -0.25 ? 'He can’t handle it there.' : d.gb > 0.1 && row === 2 ? 'Keep it down. Get the ground ball.' : last && last.t !== a.id ? 'Change speeds on him.' : x * sx > 0.05 ? 'Come inside on him.' : 'Work the edge.';
      if (s > bs) { bs = s; best = { type: a.id, x, y, why }; }
    }
  }
  return best!;
}
