// Turns a real batted-ball path into baseball: who can get there, whether the throw beats the runner.
import { Rng, clamp } from './rng';
import { BASE, BallPath, MOUND, Park, fence, flyBall } from './physics';
export const POS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'] as const;
export type XZ = [number, number];
const D = BASE / Math.SQRT2;
export const BASES: XZ[] = [[0, 0], [-D, D], [0, 2 * D], [D, D], [0, 0]]; // home, first, second, third, home
export function positions(park: Park, dpDepth: boolean, side: 'L' | 'R'): XZ[] {
  const s = side === 'R' ? 1 : -1, of = (deg: number, f: number): XZ => { const r = fence(park, deg) * f, a = (deg * Math.PI) / 180; return [r * Math.sin(a), r * Math.cos(a)]; };
  const k = dpDepth ? 0.92 : 1; return [[0, MOUND - 1.6], [0, -1.3], [-19.2 + s * 0.4, 25.5 * k], [-9.6 + s * 1.8, 43.5 * k], [19 + s * 0.6, 26 * k], [10.6 + s * 1.8, 43.8 * k], of(27 + s * 2, 0.79), of(s * 2, 0.775), of(-27 + s * 2, 0.79)];
}
export interface RunnerIn { speed: number }
export interface Move { from: 0 | 1 | 2 | 3; to: 1 | 2 | 3 | 4 | -1; t: number }
export interface Throw { from: XZ; to: XZ; t0: number; t1: number; by: number; toPos: number }
export type PlayKind = 'HR' | '1B' | '2B' | '3B' | 'GO' | 'FO' | 'LO' | 'PO' | 'DP' | 'FC' | 'E' | 'SF' | 'FOUL' | 'FOULOUT' | 'GRD';
/** A real attempt that did not come up with the ball. */
export interface Try { by: number; t: number; at: [number, number, number]; dive: boolean }
export interface Play {
  kind: PlayKind; moves: Move[]; fielder: number; tField: number; at: [number, number, number]; throws: Throw[]; path: BallPath; pos: XZ[]; ev: number; la: number; spray: number; force: boolean; dist: number; dive: boolean; dur: number; tries: Try[]; /** Got a glove on it and lost it. */ boot: boolean;
}
export interface FieldCtx { park: Park; wind: [number, number]; wet: number; outs: number; on: (RunnerIn | null)[]; batSpeed: number; side: 'L' | 'R'; def: number[]; level: number }
/** Average legs and first step, tuned so grounders, liners and flies fall in as often as they do in real ball. */
export const RANGE = { of: 5.62, inf: 5.4, ofr: 0.93, infr: 0.47 };
const run1 = (s: number, side: string) => 4.78 - s * 0.0078 - (side === 'L' ? 0.09 : 0);
const seg = (s: number) => 3.98 - s * 0.0072; // one base at speed
const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function resolveContact(ev: number, la: number, spray: number, h: number, c: FieldCtx, rng: Rng): Play {
  const path = flyBall(ev, la, spray, h, c.park, c.wind, rng, c.wet), pos = positions(c.park, !!c.on[0] && c.outs < 2, c.side), p = path.p; const throws: Throw[] = [];
  const base = { path, pos, ev, la, spray, throws, dist: path.dist, dive: false, force: false, tries: [] as Try[], boot: false }; const arm = 31 + c.level * 7.5; // m/s
  if (path.hr) { const m: Move[] = [{ from: 0, to: 4, t: 21 }]; c.on.forEach((r, i) => r && m.push({ from: (i + 1) as 1, to: 4, t: 7 * (3 - i) })); return { ...base, kind: 'HR', moves: m, fielder: spray > 15 ? 6 : spray < -15 ? 8 : 7, tField: path.land * path.dt, at: [0, 0, 0], dur: 7 }; }
  // --- who gets it. Every fielder's first chance on his feet and first chance laying out are worked out,
  // then the play goes to the right man: nobody dives for a ball he, or the man behind him, can simply field.
  let who = -1, ti = 0, dive = false, air = false; const hard = clamp((ev - 88) / 25, 0, 1), tries: Try[] = [];
  const spd = pos.map((_, i) => ((i > 5 ? RANGE.of : i < 2 ? 5.0 : RANGE.inf) + c.def[i] * 0.014) * (0.925 + 0.07 * c.level)), react = pos.map((_, i) => (i === 0 ? 0.62 : i === 1 ? 0.55 : i > 5 ? RANGE.ofr : RANGE.infr) - c.def[i] * 0.0014);
  const cover = (f: number, t: number) => { const u = Math.max(0, t - react[f]); return spd[f] * (u - 0.3 * (1 - Math.exp(-u / 0.3))); };
  const margin = pos.map(() => clamp(rng.gauss(0, 0.25), -0.6, 0.6)), SA = pos.map(() => -1), SB = pos.map(() => -1), SG = pos.map(() => -1), DA = pos.map(() => -1), DG = pos.map(() => -1);
  for (let i = 3; i < path.n; i++) {
    const t = i * path.dt, x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], inAir = i < path.land; if (y > 2.6) continue;
    if (path.foul && (!inAir || Math.hypot(x, z) > 110 || Math.abs(x) - Math.max(0, z) > c.park.foul * 1.35)) { if (!inAir) break; continue; } if (path.wallHit > 0 && i > path.wallHit && y > 1.5) continue;
    for (let f = 0; f < 9; f++) { const need = Math.hypot(pos[f][0] - x, pos[f][1] - z) - 1.05 - margin[f] - cover(f, t); if (need <= 0) { if (inAir) { if (SA[f] < 0) SA[f] = i; if (y >= 1.45) SB[f] = i; } if (SG[f] < 0) SG[f] = i; } else if (need < 1.45 && y < 1.2 && t > react[f] + 0.2) { if (inAir) { if (DA[f] < 0) DA[f] = i; } else if (DG[f] < 0) DG[f] = i; } }
  }
  const miss = pos.map(() => false), best = (A: number[]) => { let b = -1, bs = 1e9; A.forEach((i, f) => { if (i < 0 || miss[f]) return; const sc = i * path.dt - (f === 7 ? 0.65 : f > 5 ? 0.5 : f < 2 ? -0.8 : 0); if (sc < bs) { bs = sc; b = f; } }); return b; };
  const attempt = (f: number, i: number, dv: boolean, pc: number) => { if (rng.chance(pc)) { who = f; ti = i; dive = dv; return true; } miss[f] = true; tries.push({ by: f, t: i * path.dt, at: [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], dive: dv }); return false; };
  const quick = (t: number, f: number, lim: number, k: number) => (f < 6 && t < lim ? hard * k : 0);
  { const f = best(SA); if (f >= 0) { const i = la > 18 && SB[f] > 0 ? SB[f] : SA[f], t = i * path.dt; air = attempt(f, i, false, 0.996 - quick(t, f, 0.75, 0.42)); } else { const d = best(DA); if (d >= 0 && (d > 5 || DA[d] * path.dt < 2.5)) air = attempt(d, DA[d], true, 0.27 + c.def[d] * 0.003); } }
  if (who < 0 && !path.foul) {
    const ev2: { i: number; f: number; d: boolean }[] = []; for (let f = 0; f < 9; f++) { if (SG[f] >= 0) ev2.push({ i: Math.max(SG[f], miss[f] ? path.land + 45 : 0), f, d: false }); if (f < 6 && f > 1 && DG[f] >= 0 && (SG[f] < 0 || SG[f] > DG[f] + 40)) ev2.push({ i: DG[f], f, d: true }); }
    ev2.sort((m, n) => m.i - n.i); for (const e of ev2) { if (miss[e.f] && (e.f < 6 || e.i >= path.n)) continue; const t = e.i * path.dt; if (attempt(e.f, Math.min(path.n - 1, e.i), e.d, e.d ? 0.32 + c.def[e.f] * 0.0035 : 0.992 - quick(t, e.f, 1.1, e.f === 0 ? 0.6 : 0.26))) break; }
  }
  if (path.foul) {
    if (who >= 0 && air) return { ...base, kind: 'FOULOUT', moves: [{ from: 0, to: -1, t: ti * path.dt }], fielder: who, tField: ti * path.dt, at: [p[ti * 3], p[ti * 3 + 1], p[ti * 3 + 2]], dur: ti * path.dt + 0.8 };
    return { ...base, kind: 'FOUL', moves: [], fielder: -1, tField: 0, at: [0, 0, 0], dur: Math.min(2.6, path.land * path.dt + 0.4) };
  }
  let chase = false; if (who < 0) { chase = true; ti = path.n - 1; let b = 1e9; for (let f = 6; f < 9; f++) { const d = dist(pos[f], [p[ti * 3], p[ti * 3 + 2]]); if (d < b) { b = d; who = f; } } }
  let tf = ti * path.dt; const at: [number, number, number] = [p[ti * 3], p[ti * 3 + 1], p[ti * 3 + 2]], here: XZ = [at[0], at[2]]; if (chase) tf = Math.max(tf, react[who] + (dist(pos[who], here) - 1.0) / spd[who]);
  const moves: Move[] = [], on = c.on; const errP = clamp(0.078 - c.level * 0.060 - (c.def[who] - 40 - c.level * 25) * 0.0006, 0.006, 0.12);
  const thr = (to: XZ, t0: number, by: number, toPos: number, from: XZ = here) => { const d = dist(from, to), t1 = t0 + d / arm + (d > 72 ? 0.65 : 0); throws.push({ from, to, t0, t1, by, toPos }); return t1; };
  const wrap = (kind: PlayKind, extra: Partial<Play> = {}): Play => ({ ...base, kind, moves, fielder: who, tField: tf, at, dive, tries, dur: Math.max(tf + 0.9, ...throws.map((t) => t.t1 + 0.5), ...moves.map((m) => Math.min(m.t, tf + 5))), ...extra });

  if (air) {
    if (rng.chance(errP * 0.22)) { // dropped
      moves.push({ from: 0, to: who > 5 ? 2 : 1, t: tf + 1.5 }); on.forEach((r, i) => r && moves.push({ from: (i + 1) as 1, to: Math.min(4, i + 1 + (who > 5 ? 2 : 1)) as 4, t: tf + 2 })); return wrap('E', { boot: true });
    }
    moves.push({ from: 0, to: -1, t: tf }); const deep = who > 5; let sf = false;
    if (deep && c.outs < 2) {
      const tr = tf + 0.75; const d3 = dist(here, BASES[4]) / arm + (dist(here, BASES[4]) > 72 ? 0.65 : 0);
      if (on[2] && 3.62 - on[2]!.speed * 0.006 + 0.12 < 0.75 + d3 + rng.gauss(0, 0.13)) { moves.push({ from: 3, to: 4, t: tf + 3.4 }); sf = true; thr(BASES[4], tr, who, 1); }
      if (on[1] && (!on[2] || sf) && 3.75 - on[1]!.speed * 0.006 < 0.62 + dist(here, BASES[3]) / arm + rng.gauss(0, 0.12)) { moves.push({ from: 2, to: 3, t: tf + 3.5 }); if (!sf) thr(BASES[3], tr, who, 4); }
      if (!throws.length) thr([here[0] * 0.55, here[1] * 0.55], tr, who, here[0] > 0 ? 5 : 3);
    }
    const lined = la < 20 && path.apex < 6, pop = who < 6 && la > 45; return wrap(sf ? 'SF' : lined ? 'LO' : pop ? 'PO' : 'FO');
  }
  // --- ball on the ground
  const transfer = (who > 5 ? 0.78 : 0.86 - c.level * 0.16) + (dive ? 0.75 : 0) - c.def[who] * 0.0012; const boot = rng.chance(who > 5 ? errP * 0.18 : errP);
  const t1 = run1(c.batSpeed, c.side); const lead = c.outs === 2 ? 0.55 : 0.2;
  if (who < 6 && !boot) {
    const tr = tf + transfer; const toFirst = tr + (who === 2 && dist(here, BASES[1]) < 9 ? dist(here, BASES[1]) / 6 - 0.35 : dist(here, BASES[1]) / arm); const f1 = !!on[0], f2 = f1 && !!on[1], f3 = f2 && !!on[2];
    // force at second and maybe two
    if (f1 && c.outs < 2) {
      const to2 = tr + dist(here, BASES[2]) / arm + (dist(here, BASES[2]) < 5 ? 0.35 : 0), r2 = seg(on[0]!.speed) - 0.25;
      if (f3 && dist(here, BASES[4]) < 26 && tr + dist(here, BASES[4]) / arm < seg(on[2]!.speed) - 0.4) { // cut the run off at the plate
        thr(BASES[4], tr, who, 1); moves.push({ from: 3, to: -1, t: tr + 0.6 }); const back = tr + dist(here, BASES[4]) / arm + 0.95 + BASE / arm; if (back < t1 && rng.chance(0.6)) { throws.push({ from: BASES[4], to: BASES[1], t0: back - BASE / arm, t1: back, by: 1, toPos: who === 2 ? 0 : 2 }); moves.push({ from: 0, to: -1, t: back }, { from: 1, to: 2, t: 3.6 }, { from: 2, to: 3, t: 3.6 }); return wrap('DP', { force: true }); }
        moves.push({ from: 0, to: 1, t: t1 }, { from: 1, to: 2, t: 3.6 }, { from: 2, to: 3, t: 3.6 }); return wrap('FC', { force: true });
      }
      if (to2 < r2) {
        const cov = who === 3 ? 5 : who === 5 ? 3 : here[0] > 0 ? 3 : 5; thr(BASES[2], tr, who, cov); moves.push({ from: 1, to: -1, t: to2 }); const pivot = to2 + 0.82 - c.level * 0.16 + rng.gauss(0, 0.09), tt = pivot + BASE / (arm * 0.97); if (on[2]) moves.push({ from: 3, to: 4, t: 3.6 }); if (on[1]) moves.push({ from: 2, to: 3, t: 3.7 });
        if (tt < t1) { throws.push({ from: BASES[2], to: BASES[1], t0: pivot, t1: tt, by: cov, toPos: who === 2 ? 0 : 2 }); moves.push({ from: 0, to: -1, t: tt }); return wrap('DP', { force: true }); }
        moves.push({ from: 0, to: 1, t: t1 }); return wrap('FC', { force: true });
      }
    }
    if (toFirst < t1 + rng.gauss(0, 0.06)) {
      if (who === 2 && dist(here, BASES[1]) < 9) throws.push({ from: here, to: BASES[1], t0: tr, t1: toFirst, by: who, toPos: who }); else thr(BASES[1], tr, who, who === 2 ? 0 : 2);
      moves.push({ from: 0, to: -1, t: toFirst });
      const right = here[0] < 0; if (c.outs < 2) { if (on[2] && (f3 || (la < 5 && who !== 0 && rng.chance(who === 3 || who === 5 ? 0.62 : 0.25)))) moves.push({ from: 3, to: 4, t: 3.6 }); const open3 = !on[2] || moves.some((m) => m.from === 3); if (on[1] && open3 && (f2 || right || rng.chance(0.25))) moves.push({ from: 2, to: 3, t: 3.7 }); if (on[0]) moves.push({ from: 1, to: 2, t: 3.7 }); }
      return wrap('GO', { force: true });
    }
    thr(BASES[1], tr, who, who === 2 ? 0 : 2); moves.push({ from: 0, to: 1, t: t1 }); let free = true; for (let i = 0; i < 3 && free; i++) { if (on[i]) moves.push({ from: (i + 1) as 1, to: (i + 2) as 2, t: 3.8 }); else free = false; } return wrap('1B');
  }
  if (boot && who < 6) { moves.push({ from: 0, to: 1, t: t1 }); on.forEach((r, i) => r && (i === 0 || on[i - 1] || rng.chance(0.4)) && moves.push({ from: (i + 1) as 1, to: (i + 2) as 2, t: 3.8 })); fixBlocks(moves, on); return wrap('E', { boot: true }); }
  // --- base hit: compare legs with the throw
  const tr = tf + transfer + (boot ? 1.6 : 0); const tb = (b: number) => { const d = dist(here, BASES[b]); return tr + d / arm + (d > 72 ? 0.65 : 0); };
  if (path.wallHit > 0 && path.n - 1 === path.wallHit + 1) { moves.push({ from: 0, to: 2, t: 8 }); on.forEach((r, i) => r && moves.push({ from: (i + 1) as 1, to: Math.min(4, i + 3) as 4, t: 7 })); return wrap('GRD'); }
  const s1 = seg(c.batSpeed); let got = 1; if (t1 + s1 + 0.12 < tb(2) + rng.gauss(0, 0.14)) { got = 2; if (t1 + 2 * s1 + 0.3 < tb(3) + rng.gauss(0, 0.1)) got = 3; }
  const kind = got as 1 | 2 | 3; let tgt = got; let ahead = 5;
  for (let i = 2; i >= 0; i--) {
    const r = on[i]; if (!r) continue; const min = Math.min(4, Math.max(i + 1 + 1, i + 1)); const must = Math.min(4, i + 1 + got); let to = Math.min(4, Math.max(i + 2, must)); const sp = seg(r.speed) - 0.12;
    while (to < 4 && to + 1 < ahead + (ahead > 4 ? 1 : 0) && (to + 1 - (i + 1)) * sp - lead < tb(to + 1) + rng.gauss(0, 0.16) - 0.1) to++;
    if (to < min) to = min; ahead = to; const tt = (to - i - 1) * sp - lead; const cut = to < 4 || i === 2 ? 1 : tb(4) - tt;
    if (to > i + 2 && to === 4 && cut < 0.0 && rng.chance(0.75)) { moves.push({ from: (i + 1) as 1, to: -1, t: tb(4) }); tgt = 4; } else moves.push({ from: (i + 1) as 1, to: to as 4, t: Math.max(3, tt) });
    if (to === 4 && tb(4) - tt < 0.9) tgt = 4;
  }
  moves.push({ from: 0, to: got as 1, t: t1 + (got - 1) * s1 }); const bt = Math.min(4, tgt === 4 ? 4 : got + (got < 3 && !on[0] ? 0 : 1)); thr(BASES[bt], tr, who, bt === 4 ? 1 : bt === 3 ? 4 : bt === 2 ? (here[0] > 0 ? 3 : 5) : 2);
  return wrap(kind === 1 ? '1B' : kind === 2 ? '2B' : '3B');
}
function fixBlocks(m: Move[], on: (RunnerIn | null)[]) { for (let i = 1; i <= 2; i++) { const a = m.find((x) => x.from === i); if (a && a.to === i + 1 && on[i] && !m.some((x) => x.from === i + 1)) m.push({ from: (i + 1) as 2, to: (i + 2) as 3, t: 3.8 }); } }
