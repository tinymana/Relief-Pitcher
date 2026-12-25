// The baseball universe: 30 organisations, ~4,500 professionals, prospects, contracts, seasons and history.
// It keeps moving whether or not the player is part of it.
import { Rng, clamp } from '../sim/rng';
import { fullName } from '../sim/names';
import { Game, newLine, PLine } from '../sim/rules';
import { ENV, fastPA } from '../sim/fast';
import { finishBatter, orderLineup, TALENT } from '../sim/gen';
import type { Batter, FastPitcher, Hand } from '../sim/types';
import { affiliate, FRANCHISES, LV, LV_GAMES, LV_START, LvI, LG_ABBR } from './data';

/** Pitcher stat slots */ export const PS = { G: 0, GS: 1, W: 2, L: 3, SV: 4, HLD: 5, BS: 6, OUT: 7, H: 8, R: 9, ER: 10, HR: 11, BB: 12, SO: 13, NP: 14, HBP: 15 } as const;
/** Batter stat slots */ export const BS = { G: 0, AB: 1, H: 2, D: 3, T: 4, HR: 5, R: 6, RBI: 7, BB: 8, SO: 9 } as const;
export interface WP { id: number; n: string; a: number; p: string; t: Hand; num: number; r: number[]; pot: number; o: number; lv: number; sal: number; yrs: number; svc: number; inj: number; s: number[]; cs: number[]; h: number[][]; aw: string[]; dr?: string; rk?: number }
export interface Org { cash: number; w: number[]; l: number[]; rs: number; ra: number; titles: number; mgr: string; pc: string; rot: number[] }
export interface YearLog { year: number; champs: (number | null)[]; awards: { k: string; id: number; n: string; o: number; line: string }[]; lead: { k: string; n: string; o: number; v: number }[] }
export interface Rec { k: string; v: number; n: string; y: number }
export interface World { seed: number; year: number; day: number; orgs: Org[]; ps: WP[]; nextId: number; hist: YearLog[]; recS: Rec[]; recC: Rec[]; hof: { n: string; y: number; line: string; user?: boolean; pct: number }[]; lift: number; sched: number[]; rng: number[]; retired: { n: string; y: number; id: number; aw: string[]; cs: number[]; p: string }[]; stars: number[][] }

const POSB = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
export const isP = (p: WP) => p.p === 'SP' || p.p === 'RP';
export const ovr = (p: WP) => (isP(p) ? p.r[0] * 0.54 + p.r[1] * 0.46 : p.r[0] * 0.38 + p.r[1] * 0.3 + p.r[2] * 0.2 + p.r[4] * 0.12);
export function makeProspect(r: Rng, id: number, age: number, now: number, pot: number, pos?: string): WP {
  const p = pos ?? (r.chance(0.5) ? (r.chance(0.55) ? 'SP' : 'RP') : r.pick(POSB.slice(0, 8))), pit = p === 'SP' || p === 'RP'; const g = (m = 0, s = 5) => clamp(Math.round(now + m + r.gauss(0, s)), 5, 95);
  const rt = pit ? [g(), g(), p === 'SP' ? r.int(58, 90) : r.int(18, 45), Math.round(r.gauss(0, 5))] : [g(), g(p === '1B' || p === 'LF' || p === 'RF' ? 4 : -3, 7), g(), clamp(Math.round(r.gauss(50, 14)), 10, 97), clamp(Math.round(now * 0.6 + 24 + r.gauss(0, 8)), 10, 97)];
  return { id, n: fullName(r), a: age, p, t: r.chance(pit ? 0.28 : 0.1) ? 'L' : 'R', num: r.int(1, 69), r: rt, pot, o: -1, lv: 0, sal: 0, yrs: 6, svc: 0, inj: 0, s: [], cs: [], h: [], aw: [] };
}
export function salaryFor(o: number, svc: number, sp: boolean): number { // thousands
  if (svc < 3) return 780 + Math.round(Math.max(0, o - 58) * 6); const mkt = Math.max(900, Math.pow(Math.max(0, o - 54), 1.95) * 62 * (sp ? 1.12 : 1)); return Math.round(svc < 6 ? Math.max(900, mkt * (0.3 + 0.17 * (svc - 3))) : mkt);
}
export function newWorld(seed: number, year: number): World {
  const r = new Rng('world:' + seed); const w: World = { seed, year, day: 0, orgs: [], ps: [], nextId: 100, hist: [], recS: [], recC: [], hof: [], lift: 0, sched: [], rng: [], retired: [], stars: [[], []] };
  for (let o = 0; o < 30; o++) {
    w.orgs.push({ cash: FRANCHISES[o].mkt, w: [0, 0, 0, 0, 0, 0], l: [0, 0, 0, 0, 0, 0], rs: 0, ra: 0, titles: r.int(0, 6), mgr: fullName(r), pc: fullName(r), rot: [0, 0, 0, 0, 0, 0] }); const edge = r.gauss(0, 1.6);
    for (let lv = 0; lv < 6; lv++) for (let i = 0; i < 25; i++) {
      const pos = i < 5 ? 'SP' : i < 12 ? 'RP' : POSB[(i - 12) % 8]; const age = clamp(Math.round(r.gauss([19, 20.5, 21.7, 23.2, 25.6, 28.2][lv], [1, 1.1, 1.2, 1.5, 2.6, 3.8][lv])), 17, 41); const now = TALENT[LV[lv]] + edge * 0.6 + r.gauss(0, 4.4);
      const p = makeProspect(r, w.nextId++, age, now, 0, pos); p.pot = clamp(ovr(p) + Math.max(0, r.gauss((27 - age) * 1.9, 4.5)), 10, 95); p.o = o; p.lv = lv; if (lv === 5) { p.svc = clamp(age - 24 + r.int(-1, 1), 0, 17); p.yrs = r.int(1, 4); p.sal = salaryFor(ovr(p), p.svc, pos === 'SP'); } w.ps.push(p);
    }
  }
  const old = () => fullName(r); w.recS = [['SO', 341], ['SV', 58], ['W', 26], ['ERA', 1.58]].map(([k, v]) => ({ k: k as string, v: v as number, n: old(), y: year - r.int(6, 50) })); w.recC = [['SO', 4486], ['SV', 612], ['W', 344], ['G', 1187]].map(([k, v]) => ({ k: k as string, v: v as number, n: old(), y: year - r.int(6, 40) }));
  for (let i = 0; i < 12; i++) w.hof.push({ n: old(), y: year - i * 2 - 1, line: r.pick([`${r.int(210, 330)} wins, ${r.int(2400, 4100)} strikeouts`, `${r.int(330, 560)} saves`, `${r.int(2600, 3500)} hits`, `${r.int(420, 640)} home runs`]), pct: r.int(76, 98) });
  newSeason(w, r); w.rng = r.s; return w;
}
export function newSeason(w: World, r: Rng) { w.day = 0; w.sched = r.shuffle(Array.from({ length: 30 }, (_, i) => i)); for (const o of w.orgs) { o.w = [0, 0, 0, 0, 0, 0]; o.l = [0, 0, 0, 0, 0, 0]; o.rs = o.ra = 0; o.rot = [0, 0, 0, 0, 0, 0]; } for (const p of w.ps) { p.s = Array(isP(p) ? 16 : 10).fill(0); p.inj = 0; } w.stars = [[], []]; views.clear(); }

// ---- schedule: three-game series on a circle-method round robin ------------------------------
export function gameNo(lv: number, day: number): number { const d = day - LV_START[lv]; if (d < 0) return -1; if (d % 10 === 9) return -1; const n = Math.floor(d / 10) * 9 + (d % 10); return n < LV_GAMES[lv] ? n : -1; }
export const lastDay = (lv: number) => { let d = LV_START[lv]; while (gameNo(lv, d) !== LV_GAMES[lv] - 1) d++; return d; };
export function pairs(w: World, lv: number, day: number): [number, number][] { // [away, home]
  const n = gameNo(lv, day); if (n < 0) return []; const s = (Math.floor(n / 3) + lv * 5) % 29, a = w.sched, out: [number, number][] = [];
  for (let i = 0; i < 15; i++) { const x = i === 0 ? 29 : (s + i) % 29, y = (s + 29 - i) % 29; const A = a[x], B = a[y]; out.push((Math.floor(n / 3) + i + lv) % 2 ? [A, B] : [B, A]); } return out;
}
export function opponent(w: World, lv: number, day: number, o: number): { opp: number; home: boolean } | null { for (const [a, h] of pairs(w, lv, day)) { if (a === o) return { opp: h, home: false }; if (h === o) return { opp: a, home: true }; } return null; }

// ---- team views -------------------------------------------------------------------------------
export interface TeamView { key: string; org: number; name: string; city: string; abbr: string; c1: string; c2: string; park: string; lineup: Batter[]; sp: FastPitcher[]; rp: FastPitcher[]; def: number[]; str: number }
const views = new Map<string, TeamView>(); const batCache = new Map<number, Batter>();
export function clearViews() { views.clear(); batCache.clear(); }
export function toBatter(p: WP): Batter {
  let b = batCache.get(p.id); if (!b) { b = finishBatter(new Rng('b' + p.id), { id: p.id, name: p.n, num: p.num, pos: p.p, con: 0, pow: 0, eye: 0, speed: 0, field: 0 }); batCache.set(p.id, b); }
  b.con = p.r[0]; b.pow = p.r[1]; b.eye = p.r[2]; b.speed = p.r[3]; b.field = p.r[4]; b.chase = clamp(100 - b.eye, 5, 95); b.react = clamp(Math.round(b.con * 0.6 + 24 + ((p.id * 7) % 17) - 8), 5, 99); const s = p.s; b.avg = s[1] ? s[2] / s[1] : undefined; b.hr = s[5]; b.rbi = s[7]; b.ops = s[1] ? (s[2] + s[8]) / (s[1] + s[8]) + (s[2] + s[3] + 2 * s[4] + 3 * s[5]) / s[1] : undefined; return b;
}
export const toFast = (p: WP): FastPitcher => ({ id: p.id, name: p.n, num: p.num, throws: p.t, stuff: p.r[0], control: p.r[1], stamina: p.r[2], gb: p.r[3] / 100 });
export function roster(w: World, o: number, lv: number): WP[] { return w.ps.filter((p) => p.o === o && p.lv === lv); }
export function invalidate(o?: number) { if (o === undefined) views.clear(); else for (let l = 0; l < 6; l++) views.delete(o + ':' + l); }
let rosterIdx: { w: World | null; n: number; m: Map<string, WP[]> } = { w: null, n: 0, m: new Map() };
function rosterFast(w: World, o: number, lv: number): WP[] { if (rosterIdx.w !== w || views.size === 0) { rosterIdx = { w, n: 0, m: new Map() }; for (const p of w.ps) { const k = p.o + ':' + p.lv; let a = rosterIdx.m.get(k); if (!a) rosterIdx.m.set(k, (a = [])); a.push(p); } } return rosterIdx.m.get(o + ':' + lv) ?? []; }
export function view(w: World, o: number, lv: number): TeamView {
  const key = o + ':' + lv; const hit = views.get(key); if (hit) return hit; const all = rosterFast(w, o, lv).filter((p) => p.o === o && p.lv === lv), ok = all.filter((p) => p.inj <= 0);
  const f = affiliate(o, lv), F = FRANCHISES[o]; const bats = ok.filter((p) => !isP(p) && p.id !== 1).sort((a, b) => ovr(b) - ovr(a)); const used = new Set<number>(), nine: WP[] = []; const slotDef: Record<string, number> = {};
  for (const pos of ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B']) { const x = bats.find((b) => !used.has(b.id) && b.p === pos) ?? bats.find((b) => !used.has(b.id)); if (x) { used.add(x.id); nine.push(x); slotDef[pos] = x.p === pos ? x.r[4] : x.r[4] - 14; } } const dh = bats.find((b) => !used.has(b.id)); if (dh) nine.push(dh);
  const r = new Rng('fill' + key + w.year); while (nine.length < 9) { const x = makeProspect(r, 90000 + o * 100 + lv * 10 + nine.length, 25, TALENT[LV[lv]] - 5, 50, 'DH'); x.r[4] ??= 40; x.s = Array(10).fill(0); nine.push(x); }
  const sp = ok.filter((p) => p.p === 'SP' && p.id !== 1).sort((a, b) => ovr(b) - ovr(a)), rp = ok.filter((p) => p.p === 'RP' && p.id !== 1).sort((a, b) => ovr(b) - ovr(a)); while (sp.length < 5 && rp.length > 4) sp.push(rp.pop()!); while (rp.length < 5 && sp.length > 5) rp.push(sp.pop()!); while (sp.length < 5) { const x = makeProspect(r, 91000 + o * 100 + lv * 10 + sp.length, 25, TALENT[LV[lv]] - 5, 50, 'SP'); x.s = Array(16).fill(0); sp.push(x); } while (rp.length < 4) { const x = makeProspect(r, 92000 + o * 100 + lv * 10 + rp.length, 25, TALENT[LV[lv]] - 5, 50, 'RP'); x.s = Array(16).fill(0); rp.push(x); }
  const lu = orderLineup(nine.map(toBatter)); const d = (p: string) => slotDef[p] ?? 50; const v: TeamView = { key, org: o, name: f.name, city: f.city, abbr: f.abbr, c1: F.c1, c2: F.c2, park: f.park, lineup: lu, sp: sp.slice(0, 5).map(toFast), rp: rp.slice(0, 8).map(toFast), def: [50, d('C'), d('1B'), d('2B'), d('3B'), d('SS'), d('LF'), d('CF'), d('RF')], str: 0 };
  v.str = lu.reduce((s, b) => s + b.con * 0.4 + b.pow * 0.35 + b.eye * 0.25, 0) / 9 * 0.5 + v.sp.reduce((s, p) => s + (p.stuff + p.control) / 2, 0) / 5 * 0.32 + v.rp.slice(0, 5).reduce((s, p) => s + (p.stuff + p.control) / 2, 0) / 5 * 0.18; views.set(key, v); return v;
}

// ---- a computer-managed game ------------------------------------------------------------------
export class Staff { cur: FastPitcher; idx = 0; line: PLine; used = new Set<number>(); constructor(public v: TeamView, public side: 0 | 1, start: FastPitcher, g: Game) { this.cur = start; this.line = newLine(start.id, start.name, side); this.used.add(start.id); g.enter(this.line); }
  get tired() { return Math.max(0, this.line.np - (16 + this.cur.stamina * 0.95)) / 28; }
  /** Bullpen call at the start of a half inning or after a batter. Returns the reliever wanted, or null. */
  want(g: Game, r: Rng, clean: boolean): FastPitcher | null {
    const starter = this.used.size === 1, n = g.opts.innings, lead = g.score[this.side] - g.score[this.side ? 0 : 1], late = g.inning >= n; let need = false;
    if (starter) need = this.tired > 0.02 || (this.line.r >= 6 && g.inning < n - 1) || (this.line.r >= 4 && this.line.np > 78) || (clean && this.line.np > 88 && g.inning >= n - 2); else need = (clean && this.line.outs >= 3) || this.line.outs >= 6 || this.line.r >= 4 || (this.tired > 0.05);
    const cl = this.v.rp[0]; if (clean && late && lead > 0 && lead <= 3 && cl && !this.used.has(cl.id)) return cl; if (!need) return null; const c = this.v.rp.filter((p) => !this.used.has(p.id)); if (!c.length) return null;
    if (late && lead > 0 && lead <= 3) return c[0]; const close = Math.abs(lead) <= 2 || (lead > 0 && lead <= 3); const pool = c.filter((p) => p !== cl); if (!pool.length) return c[0]; return close && g.inning >= n - 2 ? pool[0] : pool[Math.min(pool.length - 1, r.int(1, Math.max(1, pool.length - 1)))];
  }
  bring(p: FastPitcher, g: Game) { this.cur = p; this.used.add(p.id); this.line = newLine(p.id, p.name, this.side); g.enter(this.line); }
}
export function simGame(w: World, away: TeamView, home: TeamView, lv: number, r: Rng, rot: [number, number], post = false): Game {
  const g = new Game({ ghost: !post }); const st: [Staff, Staff] = [new Staff(away, 0, away.sp[rot[0] % 5], g), new Staff(home, 1, home.sp[rot[1] % 5], g)]; const e = ENV[LV[lv]]; let half = -1;
  while (!g.over) { const s = st[g.fld], h = g.inning * 2 + g.bat, clean = h !== half; if (clean || s.line.np > 70 || s.used.size > 1) { const x = s.want(g, r, clean); if (x) s.bring(x, g); } half = h; const lu = g.bat === 0 ? away.lineup : home.lineup; fastPA(g, lu[g.spot[g.bat]], s.cur, r, e, s.tired); if (g.inning > 25) g.finish(); }
  void w; return g;
}
export function record(w: World, g: Game, sides: [TeamView, TeamView], idx: Map<number, WP>) {
  for (const s of [0, 1] as const) for (const L of g.pit[s]) { const p = idx.get(L.id); if (!p) continue; const a = p.s; a[0]++; a[1] += L.gs; a[2] += L.w; a[3] += L.l; a[4] += L.sv; a[5] += L.hld; a[6] += L.bs; a[7] += L.outs; a[8] += L.h; a[9] += L.r; a[10] += L.er; a[11] += L.hr; a[12] += L.bb; a[13] += L.so; a[14] += L.np; a[15] += L.hbp; }
  for (const v of sides) for (const b of v.lineup) { const l = g.bats.get(b.id), p = idx.get(b.id); if (!l || !p) continue; const a = p.s; a[0]++; a[1] += l.ab; a[2] += l.h; a[3] += l.d; a[4] += l.t; a[5] += l.hr; a[6] += l.r; a[7] += l.rbi; a[8] += l.bb; a[9] += l.so; }
}
let idxCache: { w: World | null; n: number; last: number; m: Map<number, WP> } = { w: null, n: 0, last: 0, m: new Map() };
export function byId(w: World): Map<number, WP> { if (idxCache.w !== w || idxCache.n !== w.ps.length || idxCache.last !== w.nextId) idxCache = { w, n: w.ps.length, last: w.nextId, m: new Map(w.ps.map((p) => [p.id, p])) }; return idxCache.m; }
export const resetIdx = () => { idxCache.w = null; };
/** One day for one level. `skip` is the org whose game the career mode is playing itself. */
export function simDay(w: World, lv: number, r: Rng, detail: boolean, skip = -1) {
  const idx = byId(w); for (const [a, h] of pairs(w, lv, w.day)) {
    if (a === skip || h === skip) continue; const A = w.orgs[a], H = w.orgs[h];
    if (detail) { const va = view(w, a, lv), vh = view(w, h, lv); const g = simGame(w, va, vh, lv, r, [A.rot[lv]++, H.rot[lv]++]); record(w, g, [va, vh], idx); settle(w, a, h, lv, g.score); }
    else { const d = view(w, h, lv).str - view(w, a, lv).str + 0.8; const hw = r.chance(1 / (1 + Math.exp(-d * 0.115))); const x = r.int(2, 9), y = r.int(0, x - 1); settle(w, a, h, lv, hw ? [y, x] : [x, y]); }
  }
}
export function settle(w: World, a: number, h: number, lv: number, sc: [number, number]) { const A = w.orgs[a], H = w.orgs[h]; if (sc[0] > sc[1]) { A.w[lv]++; H.l[lv]++; } else { H.w[lv]++; A.l[lv]++; } if (lv === 5) { A.rs += sc[0]; A.ra += sc[1]; H.rs += sc[1]; H.ra += sc[0]; } }
export function injuries(w: World, r: Rng) { for (const p of w.ps) { if (p.inj > 0) { p.inj--; if (p.inj === 0) views.delete(p.o + ':' + p.lv); } else if (p.lv === 5 && p.id !== 1 && r.chance(isP(p) ? 0.0011 : 0.0007)) { p.inj = r.int(10, 80); views.delete(p.o + ':' + p.lv); } } }
export const pct = (o: Org, lv: number) => (o.w[lv] + o.l[lv] ? o.w[lv] / (o.w[lv] + o.l[lv]) : 0);
export function standings(w: World, lg: number, div: number, lv: number): number[] { return FRANCHISES.map((f, i) => ({ f, i })).filter((x) => (lv < 5 ? x.f.lg === lg : x.f.lg === lg && x.f.div === div)).map((x) => x.i).sort((a, b) => pct(w.orgs[b], lv) - pct(w.orgs[a], lv) || w.orgs[b].rs - w.orgs[b].ra - w.orgs[a].rs + w.orgs[a].ra); }
/** Six playoff seeds: three division winners, then three wild cards. */
export function seeds(w: World, lg: number): number[] { const win = [0, 1, 2].map((d) => standings(w, lg, d, 5)[0]).sort((a, b) => pct(w.orgs[b], 5) - pct(w.orgs[a], 5)); const rest = FRANCHISES.map((_, i) => i).filter((i) => FRANCHISES[i].lg === lg && !win.includes(i)).sort((a, b) => pct(w.orgs[b], 5) - pct(w.orgs[a], 5)); return [...win, ...rest.slice(0, 3)]; }

// ---- numbers ----------------------------------------------------------------------------------
export const fipOf = (s: number[]) => (s[7] ? (13 * s[11] + 3 * (s[12] + s[15]) - 2 * s[13]) / (s[7] / 3) + 3.15 : 0);
export const eraOf = (s: number[], inn = 9) => (s[7] ? (s[10] * inn * 3) / s[7] : 0);
export const warP = (s: number[]) => { if (!s[7]) return 0; const ip = s[7] / 3, start = s[1] / Math.max(1, s[0]); const lev = start > 0.5 ? 1 : 1 + (s[4] * 0.9 + s[5] * 0.45) / Math.max(1, s[0]) * 0.85; return (((start > 0.5 ? 5.15 : 4.75) - (fipOf(s) * 0.65 + eraOf(s) * 0.35)) * ip) / 9 / 9.6 * lev; };
export const warB = (s: number[], fld = 50) => { const pa = s[1] + s[8]; if (!pa) return 0; const woba = (0.7 * s[8] + 0.89 * (s[2] - s[3] - s[4] - s[5]) + 1.27 * s[3] + 1.62 * s[4] + 2.1 * s[5]) / pa; return (((woba - 0.318) / 1.2) * pa) / 9.6 + (pa / 650) * 2 + ((fld - 60) / 100) * (pa / 650) * 2; };
export function pLine(s: number[]): string { return s[4] >= 12 ? `${s[4]} SV, ${eraOf(s).toFixed(2)} ERA, ${s[13]} K` : `${s[2]}-${s[3]}, ${eraOf(s).toFixed(2)} ERA, ${s[13]} K`; }
export const bLine = (s: number[]) => `.${String(Math.round((s[2] / Math.max(1, s[1])) * 1000)).padStart(3, '0')}, ${s[5]} HR, ${s[7]} RBI`;
export function leaders(w: World, k: 'ERA' | 'SO' | 'SV' | 'W' | 'WAR' | 'AVG' | 'HR' | 'RBI', lv = 5, n = 10, lg = -1): { p: WP; v: number }[] {
  const g = Math.max(1, w.orgs[0].w[lv] + w.orgs[0].l[lv]); const out: { p: WP; v: number }[] = []; for (const p of w.ps) { if (p.lv !== lv || p.o < 0 || !p.s[0] || (lg >= 0 && FRANCHISES[p.o].lg !== lg)) continue; const P = isP(p); if (P === (k === 'AVG' || k === 'HR' || k === 'RBI')) continue; if (k === 'ERA' && p.s[7] < g * 2.4) continue; if (k === 'AVG' && p.s[1] < g * 2.6) continue; out.push({ p, v: k === 'ERA' ? eraOf(p.s) : k === 'SO' ? p.s[13] : k === 'SV' ? p.s[4] : k === 'W' ? p.s[2] : k === 'WAR' ? warP(p.s) : k === 'AVG' ? p.s[2] / p.s[1] : k === 'HR' ? p.s[5] : p.s[7] }); }
  return out.sort((a, b) => (k === 'ERA' ? a.v - b.v : b.v - a.v)).slice(0, n);
}
export function pickStars(w: World) { for (const lg of [0, 1]) { const mine = w.ps.filter((p) => p.lv === 5 && p.o >= 0 && FRANCHISES[p.o].lg === lg && p.s[0]); const sp = mine.filter((p) => isP(p) && p.s[1] > 5).sort((a, b) => warP(b.s) - warP(a.s)).slice(0, 8), rp = mine.filter((p) => isP(p) && p.s[1] <= 5).sort((a, b) => warP(b.s) + b.s[4] * 0.03 - warP(a.s) - a.s[4] * 0.03).slice(0, 5), b = mine.filter((p) => !isP(p)).sort((x, y) => warB(y.s, y.r[4]) - warB(x.s, x.r[4])).slice(0, 18); const l = [...sp, ...rp, ...b]; l.forEach((p) => p.aw.push(`${w.year} All-Star`)); w.stars[lg] = l.map((p) => p.id); } }
export function seasonAwards(w: World, champs: (number | null)[]): YearLog {
  const y: YearLog = { year: w.year, champs, awards: [], lead: [] }; const give = (k: string, p: WP | undefined, line: string) => { if (!p) return; p.aw.push(`${w.year} ${k}`); y.awards.push({ k, id: p.id, n: p.n, o: p.o, line }); };
  for (const lg of [0, 1]) { const m = w.ps.filter((p) => p.lv === 5 && p.o >= 0 && FRANCHISES[p.o].lg === lg && p.s[0]), L = LG_ABBR[lg]; const P = m.filter((p) => isP(p) && p.s[7] > 90 * 3).sort((a, b) => warP(b.s) + (b.s[2] - eraOf(b.s)) * 0.12 - warP(a.s) - (a.s[2] - eraOf(a.s)) * 0.12), R = m.filter((p) => isP(p) && p.s[1] < 8 && p.s[0] > 30).sort((a, b) => warP(b.s) + b.s[4] * 0.035 - eraOf(b.s) * 0.2 - warP(a.s) - a.s[4] * 0.035 + eraOf(a.s) * 0.2), B = m.filter((p) => !isP(p)).sort((a, b) => warB(b.s, b.r[4]) - warB(a.s, a.r[4])), N = m.filter((p) => p.svc === 0 && p.h.length === 0).sort((a, b) => (isP(b) ? warP(b.s) : warB(b.s, b.r[4])) - (isP(a) ? warP(a.s) : warB(a.s, a.r[4]))); give(`${L} Pitcher of the Year`, P[0], P[0] && pLine(P[0].s)); give(`${L} Reliever of the Year`, R[0], R[0] && pLine(R[0].s)); give(`${L} MVP`, B[0], B[0] && bLine(B[0].s)); give(`${L} Rookie of the Year`, N[0], N[0] && (isP(N[0]) ? pLine(N[0].s) : bLine(N[0].s))); }
  for (const k of ['ERA', 'SO', 'SV', 'W', 'AVG', 'HR'] as const) { const l = leaders(w, k, 5, 1)[0]; if (l) y.lead.push({ k, n: l.p.n, o: l.p.o, v: l.v }); } w.hist.push(y); if (w.hist.length > 60) w.hist.shift(); return y;
}
export function checkRecords(w: World): Rec[] {
  const broke: Rec[] = []; const t = (a: Rec[], k: string, v: number, n: string, low = false) => { const x = a.find((z) => z.k === k)!; if (low ? v < x.v : v > x.v) { const nr = { k, v, n, y: w.year }; a[a.indexOf(x)] = nr; broke.push(nr); } };
  for (const p of w.ps) if (p.lv === 5 && isP(p) && p.s[0]) { t(w.recS, 'SO', p.s[13], p.n); t(w.recS, 'SV', p.s[4], p.n); t(w.recS, 'W', p.s[2], p.n); if (p.s[7] >= 486) t(w.recS, 'ERA', eraOf(p.s), p.n, true); const c = (i: number) => (p.cs[i] ?? 0) + p.s[i]; t(w.recC, 'SO', c(13), p.n); t(w.recC, 'SV', c(4), p.n); t(w.recC, 'W', c(2), p.n); t(w.recC, 'G', c(0), p.n); } return broke;
}

// ---- the offseason: ageing, retirements, free agency, trades, the draft --------------------------
export interface OffNews { t: string; k: 'trade' | 'sign' | 'retire' | 'draft' }
export function rollover(w: World, r: Rng, userOrg = -1): OffNews[] {
  const news: OffNews[] = []; const mean = (() => { let s = 0, n = 0; for (const p of w.ps) if (p.lv === 5 && p.o >= 0) { s += ovr(p); n++; } return s / n; })(); const lift = clamp((w.lift ?? 0) * 0.9 + (TALENT.MLB - mean) * 0.55, -26, 12);
  const keep: WP[] = []; for (const p of w.ps) {
    if (p.id === 1) { keep.push(p); continue; } if (p.lv === 5 && p.s[0]) { p.h.push([w.year, p.o, ...p.s]); if (!p.cs.length) p.cs = p.s.slice(); else p.s.forEach((v, i) => (p.cs[i] += v)); p.svc++; } if (p.h.length > 12) p.h.shift();
    p.a++; const o = ovr(p), gap = p.pot - o, pit = isP(p); let d = p.a <= 27 ? gap * (p.a < 22 ? 0.23 : 0.3) + r.gauss(0, 1.9) : p.a <= 31 ? r.gauss(-0.1, 1.6) : r.gauss(-1.1 - (p.a - 32) * 0.33, 1.7); if (r.chance(0.04)) p.pot = clamp(p.pot + r.gauss(0, 7), 10, 95); d = clamp(d, -7, 9);
    const n = pit ? 2 : 3; for (let i = 0; i < n; i++) p.r[i] = clamp(Math.round((p.r[i] + d + r.gauss(0, 1.2)) * 10) / 10, 5, 97); if (!pit) p.r[3] = clamp(p.r[3] - (p.a > 29 ? r.range(0, 2.4) : 0), 8, 97); else if (p.a > 33) p.r[2] -= 1;
    const now = ovr(p); const wash = p.lv < 5 && ((p.a > 24 + p.lv * 1.1 && p.pot < TALENT[LV[Math.min(5, p.lv + 1)]] - 2) || p.a > 31), done = p.a >= 42 || (p.a > 33 && now < 57 && r.chance(0.55)) || (p.a > 29 && now < 53 && r.chance(0.5)) || (wash && r.chance(0.62));
    if (done) { if (p.svc >= 8 || p.aw.length > 1) { w.retired.push({ n: p.n, y: w.year, id: p.id, aw: p.aw, cs: p.cs, p: p.p }); if (p.svc >= 11) news.push({ k: 'retire', t: `${p.n} retires after ${p.svc} big-league seasons.` }); } continue; }
    if (p.lv === 5 || p.svc > 0) { p.yrs--; } keep.push(p);
  }
  w.ps = keep; // Hall of Fame ballot for players five years gone
  for (const x of w.retired.filter((x) => x.y === w.year - 5)) { const s = x.cs, P = x.p === 'SP' || x.p === 'RP'; const sc = P ? s[2] * 0.22 + s[13] * 0.011 + s[4] * 0.12 + x.aw.length * 2.2 : (s[2] ?? 0) * 0.017 + s[5] * 0.065 + x.aw.length * 2.2; const pc = clamp(Math.round(sc * 0.95 + r.gauss(0, 6)), 0, 99); if (pc >= 75) w.hof.push({ n: x.n, y: w.year, line: P ? (s[4] > 200 ? `${s[4]} saves` : `${s[2]} wins, ${s[13]} strikeouts`) : `${s[2]} hits, ${s[5]} home runs`, pct: pc }); } w.retired = w.retired.filter((x) => x.y > w.year - 6);
  // money
  w.orgs.forEach((o, i) => { o.cash = clamp(o.cash * 0.7 + (FRANCHISES[i].mkt + (pct(o, 5) - 0.5) * 120) * 0.3, 20, 120); });
  // free agency
  const fa = w.ps.filter((p) => p.id !== 1 && p.svc >= 6 && p.yrs <= 0 && p.lv === 5).sort((a, b) => ovr(b) - ovr(a)); for (const p of fa) { const from = p.o, val = salaryFor(ovr(p), p.svc, p.p === 'SP'); const cand = Array.from({ length: 5 }, () => r.int(0, 29)); if (r.chance(0.35)) cand.push(from); const to = cand.sort((a, b) => w.orgs[b].cash + (b === from ? 14 : 0) + r.gauss(0, 20) - w.orgs[a].cash - (a === from ? 14 : 0))[0]; p.o = to; p.sal = Math.round(val * r.range(0.85, 1.2)); p.yrs = clamp(Math.round(r.gauss((36 - p.a) * 0.55, 1)), 1, 9); if (p.sal > 15000) news.push({ k: 'sign', t: `${p.n} (${p.p}) ${to === from ? 're-signs with' : 'signs with'} ${FRANCHISES[to].city}: ${p.yrs} yr, $${((p.sal * p.yrs) / 1000).toFixed(0)}M.` }); }
  for (const p of w.ps) if (p.id !== 1 && p.lv === 5 && p.svc < 6) { p.sal = salaryFor(ovr(p), p.svc, p.p === 'SP'); p.yrs = Math.max(1, 6 - p.svc); }
  for (let k = 0; k < 14; k++) { const a = r.int(0, 29), b = r.int(0, 29); if (a === b) continue; const x = r.pick(w.ps.filter((p) => p.o === a && p.lv === 5 && p.id !== 1)), c = w.ps.filter((p) => p.o === b && p.lv >= 3 && p.id !== 1 && Math.abs(p.pot + ovr(p) - x.pot - ovr(x)) < 14); if (!c.length) continue; const y = r.pick(c); x.o = b; y.o = a; news.push({ k: 'trade', t: `${FRANCHISES[a].city} sends ${x.n} (${x.p}) to ${FRANCHISES[b].city} for ${y.n} (${y.p}).` }); }
  void userOrg; w.lift = lift; return news;
}
export interface Prospect { p: WP; grade: number; school: string; rank: number }
export function draftClass(w: World, r: Rng): Prospect[] {
  const lift = w.lift; const out: Prospect[] = []; for (let i = 0; i < 640; i++) { const col = r.chance(0.6), q = Math.pow(r.next(), 2.1); const pot = clamp(38 + lift + q * 33 + r.gauss(0, 4), 25, 95), now = clamp((col ? 41 : 32) + (pot - 50) * 0.32 + r.gauss(0, 3), 15, 70); const p = makeProspect(r, w.nextId++, col ? r.int(20, 22) : r.int(18, 19), now, pot); out.push({ p, grade: pot * 0.7 + now * 0.42 + r.gauss(0, 4.2), school: col ? 'College' : 'High school', rank: 0 }); } out.sort((a, b) => b.grade - a.grade); out.forEach((x, i) => (x.rank = i + 1)); return out;
}
export const draftOrder = (w: World) => FRANCHISES.map((_, i) => i).sort((a, b) => pct(w.orgs[a], 5) - pct(w.orgs[b], 5));
export function runDraft(w: World, cls: Prospect[], order: number[]) { cls.slice(0, 600).forEach((x, i) => { const p = x.p; p.o = order[i % 30]; p.lv = p.a >= 20 ? 1 : 0; p.dr = `${w.year} R${Math.floor(i / 30) + 1} #${i + 1}`; p.s = Array(isP(p) ? 16 : 10).fill(0); w.ps.push(p); }); }
/** Fills every roster from the best available players in each organisation. */
export function assignLevels(w: World, r: Rng) {
  const by: WP[][] = Array.from({ length: 60 }, () => []); for (const p of w.ps) if (p.id !== 1 && p.o >= 0) by[p.o * 2 + (isP(p) ? 1 : 0)].push(p); const drop = new Set<number>();
  for (let o = 0; o < 30; o++) for (const pit of [true, false]) {
    const all = by[o * 2 + (pit ? 1 : 0)]; for (const p of all) p.rk = ovr(p) + (p.svc > 3 && p.sal > 6000 ? 4 : 0) + r.gauss(0, 0.8); const cap = 13; const take = (pool: WP[], n: number) => pool.sort((a, b) => b.rk! - a.rk!).slice(0, n); let left = all;
    for (let lv = 5; lv >= 0; lv--) { const elig = left.filter((p) => (lv === 5 ? p.a >= 20 : lv === 4 ? p.a >= 20 : lv === 3 ? p.a >= 19 : true) && (lv > 1 || p.a < 27)); let got: WP[]; if (pit) { const sp = take(elig.filter((p) => p.p === 'SP'), 5); got = [...sp, ...take(elig.filter((p) => !sp.includes(p)), cap - sp.length)]; got.forEach((p) => { if (!sp.includes(p) && p.p === 'SP' && lv === 5) { p.p = 'RP'; p.r[2] = Math.min(p.r[2], 45); } }); } else { got = []; for (const pos of POSB.slice(0, 8)) { const x = take(elig.filter((p) => p.p === pos && !got.includes(p)), 1); got.push(...x); } got.push(...take(elig.filter((p) => !got.includes(p)), cap - got.length)); } const g = new Set(got); got.forEach((p) => (p.lv = lv)); left = left.filter((p) => !g.has(p)); }
    for (const p of left) drop.add(p.id);
  }
  if (drop.size) w.ps = w.ps.filter((p) => !drop.has(p.id)); const cnt = new Map<number, [number, number]>(); for (const p of w.ps) { const k = p.o * 10 + p.lv; let c = cnt.get(k); if (!c) cnt.set(k, (c = [0, 0])); c[isP(p) ? 0 : 1]++; }
  // top up thin systems with international signings
  for (let o = 0; o < 30; o++) for (let lv = 0; lv < 6; lv++) { const [np, nb] = cnt.get(o * 10 + lv) ?? [0, 0]; for (let k = np; k < 12; k++) add(w, r, o, lv, k < 5 ? 'SP' : 'RP'); for (let k = nb; k < 12; k++) add(w, r, o, lv, POSB[k % 8]); } invalidate(); resetIdx();
}
function add(w: World, r: Rng, o: number, lv: number, pos: string) { const p = makeProspect(r, w.nextId++, Math.round(clamp(18 + lv * 1.4 + r.gauss(0, 1), 17, 30)), TALENT[LV[lv]] - 3 + r.gauss(0, 2), 0, pos); p.pot = clamp(ovr(p) + Math.max(0, r.gauss(7, 5)), 20, 92); p.o = o; p.lv = lv; p.sal = lv === 5 ? 780 : 0; p.s = Array(isP(p) ? 16 : 10).fill(0); w.ps.push(p); }
export type { LvI };
