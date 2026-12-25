// Who goes where on a ball in play. The simulation has already decided the result; this gives all nine
// defenders something sensible to do about it, as timed legs the 3D view performs. Pure, so it is tested.
import { BASES, Play, XZ } from '../sim/fielding';
export interface Leg { t0: number; t1: number; from: XZ; to: XZ; pose: string; /** Moment the glove meets the ball. */ tc?: number; reach?: [number, number, number]; dive?: boolean; /** Came up empty. */ fail?: boolean }
const len = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]); const toward = (a: XZ, b: XZ, m: number): XZ => { const d = len(a, b) || 1; return [a[0] + ((b[0] - a[0]) / d) * m, a[1] + ((b[1] - a[1]) / d) * m]; };
export const TOP = 7.6, DIVE_REACH = 1.2;
const natural = (d: number, v = 5.8) => (d < 0.3 ? 0.25 : d / v + 0.3);

/** Where a ball that came out of the glove rolls to. */
export function bobble(pl: Play): XZ { const d = Math.hypot(pl.at[0], pl.at[2]) || 1, nx = pl.at[0] / d, nz = pl.at[2] / d, s = pl.fielder % 2 ? 1 : -1; return [pl.at[0] + nx * 1.0 + nz * s * 1.4, pl.at[2] + nz * 1.0 - nx * s * 1.4]; }

export function planPlay(pl: Play, home: XZ[], wall?: XZ): (Leg[] | undefined)[] {
  const legs: (Leg[] | undefined)[] = home.map(() => undefined), at: XZ = [pl.at[0], pl.at[2]], F = pl.fielder, hr = pl.kind === 'HR', ground = !hr && pl.path.land * pl.path.dt < pl.tField - 0.02; const add = (i: number, l: Omit<Leg, 'from'> & { from?: XZ }) => { const p = legs[i]; const from = l.from ?? (p ? p[p.length - 1].to : home[i]); (legs[i] ??= []).push({ ...l, from }); };
  if (pl.kind === 'FOUL') return legs; const react = (i: number) => (i === 0 ? 0.4 : i === 1 ? 0.3 : 0.24);
  // --- the man who makes the play
  if (hr) { if (wall) add(F, { t0: 0.3, t1: 0.3 + natural(len(home[F], wall), 5.6), to: wall, pose: 'stand' }); }
  else if (F >= 0) {
    const d0 = len(home[F], at), t0 = Math.min(react(F), pl.tField * 0.6); if (pl.dive) add(F, { t0, t1: pl.tField, to: toward(at, home[F], Math.min(d0, DIVE_REACH)), pose: 'dive', tc: pl.tField, reach: pl.at, dive: true });
    else {
      const y = pl.at[1], poseN = y > 1.62 ? 'high' : y < 0.55 ? 'low' : 'chest'; const rush = d0 / Math.max(0.1, pl.tField - t0) > 4.4; const to = rush ? toward(at, home[F], 0.38) : toward(at, [0, 0], ground ? -0.45 : -0.2); const d = len(home[F], to);
      add(F, { t0, t1: Math.max(t0 + 0.05, Math.min(pl.tField - 0.03, t0 + natural(d, 5.0))), to, pose: poseN, tc: pl.tField, reach: pl.at });
    }
  }
  if (pl.boot && F >= 0) { const e = bobble(pl); add(F, { t0: pl.tField + 0.35, t1: pl.tField + 1.25, to: toward(e, at, 0.4), pose: 'low', tc: pl.tField + 1.5, reach: [e[0], 0.05, e[1]] }); }
  // --- honest attempts that did not come up with it, and infielders the ball gets past
  for (const t of pl.tries) { if (t.by === F || legs[t.by]) continue; const a: XZ = [t.at[0], t.at[2]], d = len(home[t.by], a); add(t.by, { t0: react(t.by), t1: Math.max(react(t.by) + 0.1, t.t), to: toward(a, home[t.by], Math.min(d, t.dive ? DIVE_REACH : 0.5)), pose: t.dive ? 'dive' : 'low', tc: t.t, reach: t.at, dive: t.dive, fail: true }); }
  if (F > 5 && !hr) for (let i = 2; i < 6; i++) {
    if (legs[i]) continue; const p = pl.path; let bg = 99, bk = 0; for (let k = 6; k < p.n; k += 2) { if (p.p[k * 3 + 1] > 2.4) continue; const t = k * p.dt; if (t > 2.4) break; const g = len(home[i], [p.p[k * 3], p.p[k * 3 + 2]]) - Math.max(0, t - 0.42) * 5.2; if (g < bg) { bg = g; bk = k; } }
    if (bg > 4.5 || bk < 7) continue; const b: XZ = [p.p[bk * 3], p.p[bk * 3 + 2]], t = bk * p.dt, y = p.p[bk * 3 + 1], reach = Math.min(Math.max(0, len(home[i], b) - DIVE_REACH), Math.max(0, t - 0.42) * 5.2); const lay = bg < 2.7 && y < 1.1 && t > 0.6; const to = toward(home[i], b, reach);
    add(i, { t0: react(i), t1: Math.max(0.5, t), to, pose: lay ? 'dive' : 'ready', ...(lay ? { tc: t, reach: [b[0], y, b[1]] as [number, number, number], dive: true, fail: true } : {}) });
  }
  // --- everyone a throw is going to must be standing there when it arrives
  for (const t of pl.throws) {
    const r = t.toPos; if (r === t.by) { add(r, { t0: t.t0, t1: t.t1, to: toward(t.to, t.from, 0.2), pose: 'stand' }); continue; }
    const spot = toward(t.to, t.from, 0.35), prev = legs[r]?.[legs[r]!.length - 1]; if (prev && prev.fail) { legs[r] = undefined; } const from = legs[r] ? prev!.to : home[r], t0 = legs[r] ? prev!.t1 + 0.1 : react(r); const reach: [number, number, number] = [toward(spot, t.from, 0.5)[0], 1.25, toward(spot, t.from, 0.5)[1]];
    add(r, { from, t0, t1: Math.max(t0 + 0.1, Math.min(t.t1 - 0.05, t0 + natural(len(from, spot)))), to: spot, pose: t.to === BASES[1] && r === 2 ? 'stretch' : 'chest', tc: t.t1, reach });
  }
  // --- the rest cover a bag, back somebody up, or get to a spot to watch
  const bag = (i: number, b: number) => { if (legs[i]) return false; const to = toward(BASES[b], at, 0.4); add(i, { t0: 0.3, t1: 0.3 + natural(len(home[i], to), 5.2), to, pose: 'ready' }); return true; };
  if (!hr) {
    if (F !== 2) bag(2, 1); else bag(0, 1); const mid = at[0] > 0 ? 3 : 5, other = mid === 3 ? 5 : 3; if (![3, 5].some((i) => legs[i] && len(legs[i]![legs[i]!.length - 1].to, BASES[2]) < 2)) { if (!bag(mid, 2)) bag(other, 2); }
    bag(4, 3); if (F > 5) { const cut = legs[other] ? -1 : other; if (cut > 0) { const c: XZ = [at[0] * 0.62, at[1] * 0.62]; add(cut, { t0: 0.35, t1: 0.35 + natural(len(home[cut], c), 5.2), to: c, pose: 'ready' }); } if (!legs[0]) { const c: XZ = [at[0] > 0 ? 3 : -3, -5.5]; add(0, { t0: 0.6, t1: 0.6 + natural(len(home[0], c), 4.6), to: c, pose: 'ready' }); } }
    for (let i = 6; i < 9; i++) if (!legs[i]) { const behind = toward(at, [0, 0], -7), d = len(home[i], behind); const to = toward(home[i], behind, Math.min(d, F > 5 ? d * 0.5 : d * 0.3, 22)); add(i, { t0: 0.35, t1: 0.35 + natural(len(home[i], to), 5.2), to, pose: 'ready' }); }
  }
  for (const i of [3, 5]) if (!hr && !legs[i]) { const to = toward(home[i], at, Math.min(4.5, len(home[i], at) * 0.3)); add(i, { t0: 0.3, t1: 0.3 + natural(len(home[i], to), 4.6), to, pose: 'ready' }); }
  if (!legs[1]) add(1, { t0: 0.25, t1: 0.8, to: [0.1, 0.5], pose: 'stand' });
  // a man who misses gets back on his feet and finds a bag if his is empty
  for (let i = 2; i < 6; i++) { const L = legs[i]; if (L && L.length === 1 && L[0].fail) { const b = i === 2 ? 1 : i === 4 ? 3 : 2; const c = BASES[b]; if (!legs.some((q, j) => j !== i && q && len(q[q.length - 1].to, c) < 2)) add(i, { t0: L[0].t1 + (L[0].dive ? 1.1 : 0.4), t1: L[0].t1 + 1.1 + natural(len(L[0].to, c), 5), to: c, pose: 'ready' }); } }
  return legs;
}
