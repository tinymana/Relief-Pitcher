// Batter decision model. The hitter reads the pitch, decides, and swings; the result follows from
// where the ball really is, how fast it is, how well he recognised it and what he was expecting.
import { Rng, clamp } from './rng';
import { PITCHES, PitchId } from './pitches';
import { HALF_ZONE } from './physics';
import type { Batter, Hand } from './types';

export interface SeenPitch { t: PitchId; cell: number; mph: number; x: number; y: number }
export class Memory { // what this lineup has learned about the pitcher in this game
  seen: SeenPitch[] = [];
  byBatter = new Map<number, SeenPitch[]>();
  add(b: number, s: SeenPitch) { this.seen.push(s); if (this.seen.length > 40) this.seen.shift(); let a = this.byBatter.get(b); if (!a) this.byBatter.set(b, (a = [])); a.push(s); if (a.length > 14) a.shift(); }
  /** 0..1: how predictable this pitch is. Same pitch, same spot, again and again climbs fast. */
  read(b: number, t: PitchId, cell: number, iq: number): number {
    const mine = this.byBatter.get(b) ?? []; let f = 0, w = 1;
    for (let i = mine.length - 1; i >= 0; i--) { const s = mine[i]; if (s.t === t) f += w * (s.cell === cell ? 0.3 : 0.11); w *= 0.8; }
    const n = this.seen.length; if (n > 5) { let c = 0, cc = 0; for (const s of this.seen) if (s.t === t) { c++; if (s.cell === cell) cc++; } f += Math.max(0, c / n - 0.45) * 0.5 + Math.max(0, cc / n - 0.2) * 0.9; }
    return clamp(f * (0.55 + 0.75 * iq), 0, 1);
  }
  expectMph(b: number, fb: number): number { const m = this.byBatter.get(b) ?? []; if (!m.length) return fb * 0.975; let s = fb * 0.97 * 1.1, w = 1.1, k = 1; for (let i = m.length - 1; i >= 0 && k > 0.1; i--) { s += m[i].mph * k; w += k; k *= 0.55; } return s / w; }
}
export interface ZoneBox { lo: number; hi: number }
export const zoneOf = (h: number): ZoneBox => ({ lo: 0.262 * h - 0.037, hi: 0.545 * h + 0.037 });
export function cellOf(x: number, y: number, z: ZoneBox): number { const c = clamp(Math.floor(((x + HALF_ZONE) / (2 * HALF_ZONE)) * 3), 0, 2), r = clamp(Math.floor(((z.hi - y) / (z.hi - z.lo)) * 3), 0, 2); return r * 3 + c; }
/** Signed distance (m) outside the zone; negative inside. */
export function zoneDist(x: number, y: number, z: ZoneBox): number { const dx = Math.abs(x) - HALF_ZONE, dy = Math.max(z.lo - y, y - z.hi); return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy); }

export interface PitchIn { type: PitchId; mph: number; fb: number; x: number; y: number; move: number; stuff: number; quality: number; throws: Hand }
export interface Situation { balls: number; strikes: number; outs: number; risp: boolean; leverage: number; iq: number; level: number }
export type SwingResult =
  | { k: 'take' } | { k: 'hbp' } | { k: 'miss'; timing: number }
  | { k: 'foul'; timing: number; ev: number; la: number; spray: number }
  | { k: 'play'; timing: number; ev: number; la: number; spray: number };
export const sideOf = (b: Batter, t: Hand): Hand => (b.bats === 'S' ? (t === 'R' ? 'L' : 'R') : b.bats);

export function batterReact(b: Batter, p: PitchIn, s: Situation, mem: Memory, rng: Rng): SwingResult {
  const def = PITCHES[p.type], z = zoneOf(b.height), side = sideOf(b, p.throws), sx = side === 'R' ? 1 : -1; const d = zoneDist(p.x, p.y, z);
  if (p.x * sx > 0.5 && p.x * sx < 0.88 && p.y > 0.12 && p.y < 1.75 && rng.chance(0.17 + 0.12 * s.level)) return { k: 'hbp' };
  const cell = cellOf(p.x, p.y, z), read = mem.read(b.id, p.type, cell, s.iq), plat = p.throws === 'L' ? b.vsL : -b.vsL * 0.4;
  const same = side === p.throws; const cl = (b.clutch - 50) * 0.05 * s.leverage;
  const con = b.con + plat + cl, pow = b.pow + plat * 0.7, eye = b.eye + cl * 0.5;
  const stuff = p.stuff + (p.quality - 0.62) * 22 + (same && def.group === 'break' ? 4 : 0) - (!same && def.group === 'break' ? 2 : 0) + (!same && def.group === 'off' ? 3 : 0);
  // --- recognition
  const recog = clamp(0.5 + (eye * 0.55 + b.react * 0.45 - stuff) * 0.0046 + read * 0.3 - def.whiff * 0.35 + (s.iq - 0.5) * 0.14, 0.05, 1);
  const sig = 0.045 + 0.125 * (1 - recog) + (p.type === 'KN' ? 0.05 : 0); const pd = d + rng.gauss(0, sig) - (def.group !== 'fast' && p.y < z.lo ? 0.05 * (1 - recog) : 0);
  // --- decision
  const hot = b.hot[cell], inz = 1 / (1 + Math.exp((pd - 0.022) / 0.05));
  let sw = 0.09 + 0.75 * inz + 0.045 * hot * inz + (b.chase - 50) * 0.0035 * (1 - inz) + (d < 0 ? read * 0.12 : -read * 0.06);
  if (s.strikes === 2) sw += 0.165 * inz + 0.115 * (pd < 0.12 ? 1 : 0.2); else if (s.balls === 3 && s.strikes === 0) sw *= 0.13; else if (s.balls > s.strikes + 1) sw *= 0.86; else if (s.balls === 0 && s.strikes === 0) sw *= 0.7; else if (s.strikes > s.balls) sw += 0.04;
  if (pd < 0.17) sw += (1 - s.level) * 0.085; if (d > 0.3) sw *= 0.3; if (d > 0.5) sw = 0; if (def.group === b.likes) sw += 0.03 * inz;
  if (!rng.chance(clamp(sw, 0, 0.98))) return { k: 'take' };
  // --- timing: difference between the speed he was geared for and what arrived
  const geared = mem.expectMph(b.id, p.fb) * (1 - 0.6 * read) + p.mph * 0.6 * read; const skill = con * 0.6 + b.react * 0.4;
  const surprise = (p.mph - geared) * (0.021 + 0.0085 * (1 - recog)); // + = ball faster than expected (late)
  const heat = clamp((p.mph / def.velo - (74 + b.react * 0.27)) * (def.group === 'fast' ? 0.019 : 0.008), -0.05, 0.3);
  const timing = surprise + Math.max(0, heat) * 0.9 + rng.gauss(0, 0.215 * (1.32 - skill * 0.0053)); // + late, - early
  // --- barrel placement
  const reach = Math.max(0, d) * 1.75 + Math.max(0, -p.x * sx - 0.16) * 0.25; const breakErr = (p.move * 0.0125 + def.whiff * 0.36) * (1.12 - recog) * (1 - 0.55 * read);
  const place = Math.abs(rng.gauss(0, 0.232 * (1.42 - skill * 0.0066))) + breakErr + reach + 0.085 - clamp(-d, 0, 0.21) * 0.95 + Math.min(0, heat) - hot * 0.028 + (stuff - 60) * 0.0021 - (s.strikes === 2 ? 0.035 : 0);
  const missR = 0.474 + (con - 60) * 0.0021, m = Math.sqrt(place * place + timing * timing * 0.62);
  const vert = rng.gauss(0, 1); // under (+) or over (-) the ball
  if (m > missR) return { k: 'miss', timing };
  const q = 1 - Math.max(0, m) / missR; // 0 = nicked, 1 = flush
  const spray0 = -timing * 62 + 9 + rng.gauss(0, 13); const sprayW = spray0 * sx; // + is pull side; left field is +x for a right-handed bat
  if (Math.abs(timing) > 0.40 || (q < 0.40 && rng.chance(0.80 - q * 0.9)) || rng.chance(0.35)) {
    const spr = Math.abs(sprayW) < 46 ? (rng.chance(0.5) ? 1 : -1) * rng.range(47, 88) : clamp(sprayW, -88, 88); return { k: 'foul', timing, ev: 45 + 55 * q, la: 8 + vert * 34, spray: spr };
  }
  const pop = 0.5 + 0.5 * q, ev = clamp((72 + pow * 0.29 + p.mph * 0.055) * (0.58 + 0.50 * Math.pow(pop, 0.95)) + hot * 2.4 + rng.gauss(0, 5.5) - (stuff - 60) * 0.06, 28, 121);
  const high = (p.y - (z.lo + z.hi) / 2) / (z.hi - z.lo); const la = 15.5 + high * 17 - def.gb * 24 + (pow - 60) * 0.10 + vert * (12 + 21 * (1 - q)) + (q < 0.3 ? rng.gauss(0, 9) : 0);
  return { k: 'play', timing, ev, la: clamp(la, -70, 82), spray: clamp(sprayW, -44.5, 44.5) };
}
