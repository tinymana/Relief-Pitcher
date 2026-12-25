// The player's pitcher: creation, attributes, development, fatigue and health.
import { Rng, clamp } from '../sim/rng';
import { PITCHES, PitchId } from '../sim/pitches';
import type { Hand, Pitcher } from '../sim/types';
import type { Role } from './usergame';

export type AttrK = 'control' | 'stuff' | 'stamina' | 'composure' | 'durability';
export const ATTRS: AttrK[] = ['control', 'stuff', 'stamina', 'composure', 'durability'];
export const ATTR_NAME: Record<AttrK | 'velo', string> = { velo: 'Velocity', control: 'Control', stuff: 'Movement', stamina: 'Stamina', composure: 'Composure', durability: 'Durability' };
export interface HeroPitch { id: PitchId; r: number; pot: number }
export interface HLine { y: number; lv: string; team: string; s: number[] } // season totals, see HS
/** First 16 slots match the league's pitcher stats. */
export const HS = { QS: 16, CG: 17, SHO: 18, IR: 19, IRS: 20, SWG: 21, WHF: 22, FPS: 23, ST: 24, BF: 25, AB: 26, NH: 27, PG: 28 } as const; export const HSN = 29;
export type RelK = 'coach' | 'catcher' | 'team' | 'agent' | 'scouts' | 'manager' | 'rival' | 'fans' | 'media';
export const RELS: RelK[] = ['coach', 'catcher', 'team', 'manager', 'scouts', 'agent', 'fans', 'media', 'rival'];
export interface GameLog { y: number; d: number; opp: string; home: boolean; res: string; dec: string; ip: number; h: number; r: number; er: number; bb: number; so: number; hr: number; np: number; lv: string; role: string; ent: string; post?: string; v: number }
export interface Split { bf: number; ab: number; h: number; hr: number; bb: number; so: number }
export interface PitchStat { n: number; v: number; sw: number; wh: number; st: number; ab: number; h: number; hr: number; top: number }
export interface Contract { yrs: number; aav: number; total: number; kind: 'minor' | 'rookie' | 'arb' | 'fa' | 'ext' | 'school' }
export interface Injury { name: string; days: number; total: number; serious: boolean }
export interface Agent { name: string; style: 'shark' | 'builder' | 'connector'; fee: number }
export interface Hero {
  name: string; home: string; state: string; height: number; weight: number; throws: Hand; num: number; slot: Pitcher['slot']; delivery: 'classic' | 'compact' | 'highkick'; skin: number; hair: number; beard: number; eyeBlack: boolean; glove: string; sleeves: string;
  arch: ArchId; pers: PersId; bg: BgId; age: number; bday: number;
  velo: number; veloPot: number; at: Record<AttrK, number>; pot: Record<AttrK, number>; ars: HeroPitch[]; learn: { id: PitchId; wk: number; need: number } | null; focus: PitchId | null;
  arm: number; conf: number; inj: Injury | null; workload: number; consec: number; rest: number; games: number;
  rel: Record<RelK, number>; gpa: number; role: Role; wantRole: Role | null; plan: Act[];
  contract: Contract | null; earned: number; svc: number; svcDays: number; options: number; agent: Agent | null;
  seasons: HLine[]; post: HLine[]; logs: GameLog[]; vs: { L: Split; R: Split; home: Split; away: Split }; mix: Partial<Record<PitchId, PitchStat>>; awards: string[]; miles: Record<string, string>; rings: number; topV: number; best: { sc: number; t: string }[]; stock: number; dr: string | null;
}
export type ArchId = 'power' | 'control' | 'breaking' | 'ground' | 'knuckle' | 'balanced' | 'sidearm' | 'submarine';
export interface Arch { id: ArchId; name: string; plus: string; minus: string; velo: number; at: Partial<Record<AttrK, number>>; pot: Partial<Record<AttrK, number>>; vp: number; slot?: Pitcher['slot']; pitches: PitchId[]; grow: PitchId[] }
export const ARCHS: Arch[] = [
  { id: 'power', name: 'Power Pitcher', plus: 'Hardest fastball, highest strikeout ceiling', minus: 'Wild early, arm wears faster', velo: 5, vp: 4, at: { stuff: 4, control: -5, durability: -4 }, pot: { stuff: 5, control: -6, durability: -6 }, pitches: ['FF', 'SL'], grow: ['CH', 'FS', 'CU'] },
  { id: 'control', name: 'Control Artist', plus: 'Paints corners, few walks', minus: 'Below-average velocity, gets hit when he misses', velo: -3, vp: -3, at: { control: 9, composure: 3, stuff: -3 }, pot: { control: 13, composure: 4, stuff: -3 }, pitches: ['FF', 'CH', 'CU'], grow: ['FC', 'SI', 'SL'] },
  { id: 'breaking', name: 'Breaking Ball Specialist', plus: 'Wipeout spin, great with two strikes', minus: 'Fastball is hittable, more pitches per batter', velo: -1, vp: -1, at: { stuff: 8, control: -2, stamina: -3 }, pot: { stuff: 9, control: -2 }, pitches: ['FF', 'CU', 'SL'], grow: ['SW', 'KC', 'SV'] },
  { id: 'ground', name: 'Ground Ball Specialist', plus: 'Double plays, few home runs, long outings', minus: 'Low strikeouts, needs his defense', velo: 0, vp: 0, at: { control: 4, stamina: 6, stuff: -4 }, pot: { control: 4, stamina: 6, stuff: -5, durability: 5 }, pitches: ['SI', 'SL'], grow: ['CC', 'FC', 'FS'] },
  { id: 'knuckle', name: 'Knuckleballer', plus: 'Bizarre movement, rubber arm, ages well', minus: 'No velocity, unpredictable command, a hard road', velo: -7, vp: -10, at: { stuff: 6, control: -4, durability: 18, stamina: 14 }, pot: { stuff: 8, control: -3, durability: 20, stamina: 14 }, pitches: ['KN', 'FF'], grow: ['CU', 'EP', 'CH'] },
  { id: 'balanced', name: 'Balanced Pitcher', plus: 'No weaknesses, fits any role', minus: 'No standout tool', velo: 0, vp: 0, at: { composure: 3, control: 1, stuff: 1 }, pot: { control: 1, stuff: 1, composure: 2 }, pitches: ['FF', 'CH', 'SL'], grow: ['CU', 'FC', 'SI'] },
  { id: 'sidearm', name: 'Sidearm Specialist', plus: 'Murder on same-side hitters', minus: 'Opposite-side hitters see it well', velo: -2, vp: -3, at: { stuff: 5, control: 1, stamina: -4 }, pot: { stuff: 4, control: 1, stamina: -5 }, slot: 'side', pitches: ['SI', 'SW'], grow: ['CC', 'FF', 'FC'] },
  { id: 'submarine', name: 'Submarine Pitcher', plus: 'Nobody has seen that angle; heavy sinkers', minus: 'Slowest fastball, big platoon split, bullpen profile', velo: -5, vp: -7, at: { stuff: 7, control: 3, stamina: -8, durability: 6 }, pot: { stuff: 5, control: 3, stamina: -10, durability: 8 }, slot: 'sub', pitches: ['SI', 'SL'], grow: ['CH', 'SW', 'FF'] },
];
export type PersId = 'bulldog' | 'student' | 'easy' | 'leader';
export const PERSONALITIES: { id: PersId; name: string; desc: string }[] = [
  { id: 'bulldog', name: 'Bulldog', desc: 'Confidence climbs fast after success. Media can get under your skin.' }, { id: 'student', name: 'Student of the Game', desc: 'Learns pitches faster and reads hitters better. Slower to win over fans.' },
  { id: 'easy', name: 'Even Keel', desc: 'Bad outings do not linger. Neither does adrenaline.' }, { id: 'leader', name: 'Clubhouse Leader', desc: 'Teammates and managers trust you sooner.' } ];
export type BgId = 'family' | 'smalltown' | 'multisport' | 'travel' | 'late';
export const BACKGROUNDS: { id: BgId; name: string; desc: string }[] = [
  { id: 'family', name: 'Baseball Family', desc: 'Dad coached. Better composure and coach relationships from day one.' }, { id: 'smalltown', name: 'Small-Town Arm', desc: 'Farm strong. More durable, but scouts find you later.' },
  { id: 'multisport', name: 'Multi-Sport Athlete', desc: 'More velocity ceiling and stamina, rawer control.' }, { id: 'travel', name: 'Travel-Ball Circuit', desc: 'Polished and already on lists. Some miles on the arm.' }, { id: 'late', name: 'Late Bloomer', desc: 'Starts behind everyone. Highest ceiling.' } ];

export type Act = 'bullpen' | 'strength' | 'command' | 'breaking' | 'video' | 'recovery' | 'conditioning' | 'mental' | 'coach' | 'study';
export const ACTS: Record<Act, { name: string; desc: string; load: number; school?: boolean }> = {
  bullpen: { name: 'Bullpen session', desc: 'Sharpens every pitch you throw a little.', load: 5 }, strength: { name: 'Strength training', desc: 'Builds velocity.', load: 4 }, command: { name: 'Command drills', desc: 'Builds control.', load: 3 },
  breaking: { name: 'Pitch development', desc: 'Works your focus pitch, or the one you are learning.', load: 5 }, video: { name: 'Video analysis', desc: 'Improves movement and reveals hitter weaknesses.', load: 0 }, recovery: { name: 'Recovery', desc: 'Clears arm fatigue and lowers injury risk.', load: -14 },
  conditioning: { name: 'Conditioning', desc: 'Builds stamina and durability.', load: 3 }, mental: { name: 'Mental preparation', desc: 'Builds composure and steadies confidence.', load: -1 }, coach: { name: 'Meet with coaches', desc: 'Builds trust and speeds up development.', load: 0 }, study: { name: 'Hit the books', desc: 'Keeps you eligible.', load: 0, school: true },
};
export interface CreateOpts { name: string; home: string; state: string; height: number; weight: number; throws: Hand; num: number; slot: Pitcher['slot']; delivery: Hero['delivery']; skin: number; hair: number; beard: number; eyeBlack: boolean; glove: string; sleeves: string; arch: ArchId; pers: PersId; bg: BgId; points: Record<AttrK, number> }
export function createHero(o: CreateOpts, r: Rng): Hero {
  const A = ARCHS.find((a) => a.id === o.arch)!, b = o.bg; const at = {} as Record<AttrK, number>, pot = {} as Record<AttrK, number>; const base: Record<AttrK, number> = { control: 20, stuff: 19, stamina: 30, composure: 24, durability: 46 }; const ceil = r.gauss(49.5, 8.5) + (b === 'late' ? 5 : b === 'travel' ? -2 : 0);
  for (const k of ATTRS) { at[k] = clamp(base[k] + (A.at[k] ?? 0) + (o.points[k] ?? 0) + r.gauss(0, 1.5) + (b === 'late' ? -4 : b === 'travel' ? 3 : 0), 8, 70); pot[k] = clamp(ceil + (A.pot[k] ?? 0) + r.gauss(0, 4) + (k === 'stamina' ? 4 : 0) + (o.points[k] ?? 0) * 0.3, 30, 96); }
  if (b === 'family') at.composure += 6; if (b === 'smalltown') { at.durability += 10; pot.durability += 8; } if (b === 'multisport') { at.stamina += 6; at.control -= 3; } if (b === 'travel') at.durability -= 6;
  const tall = (o.height - 185) * 0.06; const velo = 74.5 + A.velo * 0.6 + tall + r.gauss(0, 1) + (b === 'late' ? -2 : b === 'travel' ? 1.5 : 0); const veloPot = clamp(94.8 + A.vp + (ceil - 54) * 0.24 + tall + r.gauss(0, 1.3) + (b === 'multisport' ? 1.6 : 0), 76, 103.5);
  const ars = A.pitches.slice(0, b === 'travel' ? 3 : 2).map((id, i) => ({ id, r: clamp(27 - i * 5 + r.gauss(0, 2) + (b === 'travel' ? 3 : 0), 10, 50), pot: clamp(ceil + r.gauss(2, 5) + (i === 0 ? 3 : 0), 35, 97) }));
  const S = (): Split => ({ bf: 0, ab: 0, h: 0, hr: 0, bb: 0, so: 0 }); const rel = Object.fromEntries(RELS.map((k) => [k, k === 'rival' ? 30 : k === 'scouts' ? (b === 'travel' ? 30 : b === 'smalltown' ? 8 : 15) : k === 'fans' || k === 'media' ? 20 : k === 'agent' ? 0 : 45])) as Record<RelK, number>; if (b === 'family') rel.coach += 12; if (o.pers === 'leader') { rel.team += 10; rel.manager += 8; }
  return { name: o.name, home: o.home, state: o.state, height: o.height, weight: o.weight, throws: o.throws, num: o.num, slot: o.slot, delivery: o.delivery, skin: o.skin, hair: o.hair, beard: o.beard, eyeBlack: o.eyeBlack, glove: o.glove, sleeves: o.sleeves, arch: o.arch, pers: o.pers, bg: b, age: 14, bday: r.int(1, 300), velo, veloPot, at, pot, ars, learn: null, focus: ars[1]?.id ?? ars[0].id, arm: 0, conf: 55, inj: null, workload: 0, consec: 0, rest: 9, games: 0, rel, gpa: clamp(r.gauss(3, 0.35), 2.2, 4) + (o.pers === 'student' ? 0.3 : 0), role: 'MR', wantRole: null, plan: ['bullpen', 'command', 'strength', 'study'], contract: null, earned: 0, svc: 0, svcDays: 0, options: 3, agent: null, seasons: [], post: [], logs: [], vs: { L: S(), R: S(), home: S(), away: S() }, mix: {}, awards: [], miles: {}, rings: 0, topV: 0, best: [], stock: 10, dr: null };
}
export function heroPitcher(h: Hero): Pitcher { const hurt = h.inj ? 0.95 : 1, dv = h.delivery === 'highkick' ? 0.5 : h.delivery === 'compact' ? -0.4 : 0, dc = h.delivery === 'highkick' ? -1.5 : h.delivery === 'compact' ? 1.5 : 0; return { id: 1, name: h.name, num: h.num, throws: h.throws, slot: h.slot, velo: h.velo * hurt + dv, control: h.at.control + dc, stuff: h.at.stuff, stamina: h.at.stamina, composure: h.at.composure, height: h.height / 100, arsenal: h.ars.map((p) => ({ id: p.id, r: p.r })) }; }
/** Overall on the same absolute scale as everyone else in the universe (63 = average major leaguer). */
export function heroOvr(h: Hero): number {
  // Weights fitted against the pitch engine itself (tools/sim-balance), so the number means what it says on the mound.
  const t = h.ars.map((p) => p.r).sort((a, b) => b - a), a = (t[0] + (t[1] ?? 25) + (t[2] ?? (t[1] ?? 25) - 6)) / 3; const kn = h.ars.some((p) => p.id === 'KN');
  return clamp(63 + 0.52 * (h.velo - 94.7) + 0.25 * (h.at.control - 63) + 0.3 * (h.at.stuff - 63) + 0.31 * (a - 63) + 0.8 * (Math.min(5, h.ars.length) - 4) + (h.slot === 'sub' ? 2.6 : h.slot === 'side' ? 1.8 : 0) + (kn ? 3.8 : 0), 1, 99);
}
export function heroPot(h: Hero): number { const c: Hero = { ...h, velo: Math.max(h.velo, h.veloPot), at: { ...h.at }, ars: h.ars.map((p) => ({ ...p, r: Math.max(p.r, p.pot) })) }; for (const k of ATTRS) c.at[k] = Math.max(h.at[k], h.pot[k]); return heroOvr(c) * 0.95; }
export const grade20 = (x: number) => clamp(Math.round((20 + (x / 100) * 60 + (x - 50) * 0.18) / 5) * 5, 20, 80);
const ageF = (a: number) => (a < 16 ? 0.85 : a < 19 ? 1.05 : a < 23 ? 1.12 : a < 26 ? 1 : a < 29 ? 0.75 : a < 32 ? 0.45 : a < 35 ? 0.22 : 0.1);
export function raise(cur: number, pot: number, amt: number) { return amt <= 0 ? cur + amt : cur + amt * clamp((pot - cur) / 16, 0.02, 1.25); }

/** One week of work. Slots are spent on activities; everything also drifts with age and use. */
export function trainWeek(h: Hero, plan: Act[], r: Rng, weeks = 1): string[] {
  const out: string[] = [], n = (k: Act) => plan.filter((x) => x === k).length, F = ageF(h.age) * weeks * (0.8 + h.rel.coach * 0.002) * (h.inj ? 0.25 : 1), over = clamp((h.arm - 55) / 45, 0, 1), eff = F * (1 - over * 0.8);
  const g = (k: AttrK, m: number) => { h.at[k] = clamp(raise(h.at[k], h.pot[k], m * eff * r.range(0.75, 1.25)), 5, 99); };
  g('control', 0.018 + 0.1 * n('command') + 0.012 * n('bullpen') + 0.01 * n('coach')); g('stuff', 0.018 + 0.045 * n('video') + 0.045 * n('bullpen') + 0.035 * n('breaking')); g('stamina', 0.03 + 0.12 * n('conditioning')); g('durability', 0.01 + 0.07 * n('conditioning') + 0.04 * n('strength') + 0.03 * n('recovery')); g('composure', 0.035 + 0.13 * n('mental'));
  const vg = clamp((h.veloPot - h.velo) / 9, 0.02, 1.3), natural = h.age < 18 ? 0.04 : h.age < 22 ? 0.019 : h.age < 26 ? 0.007 : 0; h.velo = clamp(h.velo + (natural + 0.026 * n('strength') * (1 - over)) * vg * weeks * (h.inj ? 0.2 : 1), 60, 104.5);
  for (const p of h.ars) p.r = clamp(raise(p.r, p.pot, eff * (0.035 + 0.05 * n('bullpen') + (p.id === h.focus && !h.learn ? 0.13 * n('breaking') : 0)) / Math.sqrt(PITCHES[p.id].diff)), 5, 99);
  if (h.learn) { h.learn.wk += (n('breaking') * 1 + n('bullpen') * 0.35 + 0.05) * weeks * (h.pers === 'student' ? 1.25 : 1) * (1 - over * 0.6) * (h.inj ? 0.2 : 1); if (h.learn.wk >= h.learn.need) { const ceil = (h.pot.stuff + h.pot.control) / 2; h.ars.push({ id: h.learn.id, r: clamp(h.at.stuff * 0.55 + 6, 14, 55), pot: clamp(ceil + r.gauss(0, 7), 30, 95) }); out.push(`Your ${PITCHES[h.learn.id].name.toLowerCase()} is game-ready. It joins your repertoire.`); h.focus = h.learn.id; h.learn = null; } }
  const load = plan.reduce((s, a) => s + ACTS[a].load, 0); h.arm = clamp(h.arm + load, 0, 100); h.conf += (55 - h.conf) * 0.05 * (1 + n('mental')) + n('mental') * 0.8; h.rel.coach = clamp(h.rel.coach + n('coach') * 0.9 - 0.12, 0, 100); if (h.age < 23) h.gpa = clamp(h.gpa + (n('study') * 0.035 - 0.024) * weeks + r.gauss(0, 0.012), 0.8, 4);
  if (h.age > 31) { const d = (h.age - 31) * 0.0036 * weeks * (h.arch === 'knuckle' ? 0.35 : 1) * (1.3 - h.at.durability * 0.005); h.velo -= d * 1.15; h.veloPot = Math.min(h.veloPot, h.velo + 1); h.at.stuff -= d * 1.7; h.at.stamina -= d * 2.4; h.at.durability -= d * 2; if (h.age > 36) h.at.control -= d; for (const p of h.ars) p.r -= d * 0.8; for (const k of ATTRS) { h.at[k] = Math.max(8, h.at[k]); h.pot[k] = Math.min(h.pot[k], h.at[k] + 4); } }
  return out;
}
export function recoverDay(h: Hero) { h.arm = Math.max(0, h.arm - (8.5 + h.at.durability * 0.075) * (h.age > 33 ? 0.88 : 1)); if (h.inj && --h.inj.days <= 0) h.inj = null; }
export const INJ: { name: string; d: [number, number]; w: number; serious: boolean; velo: number }[] = [
  { name: 'Blister on the throwing hand', d: [6, 14], w: 5, serious: false, velo: 0 }, { name: 'Shoulder inflammation', d: [12, 30], w: 5, serious: false, velo: 0 }, { name: 'Oblique strain', d: [20, 42], w: 4, serious: false, velo: 0 }, { name: 'Forearm tightness', d: [15, 35], w: 4, serious: false, velo: 0.1 },
  { name: 'Hamstring strain', d: [12, 28], w: 3, serious: false, velo: 0 }, { name: 'Rotator cuff strain', d: [60, 110], w: 2, serious: true, velo: 0.6 }, { name: 'Torn elbow ligament', d: [330, 430], w: 1.4, serious: true, velo: 0.7 } ];
export function rollInjury(h: Hero, np: number, r: Rng): Injury | null {
  const hard = h.ars.some((p) => p.id === 'SC' || p.id === 'FS' || p.id === 'FO') ? 1.2 : 1, risk = 0.0026 * (np / 22) ** 0.6 * (1 + (h.arm / 42) ** 2.4) * (1.75 - h.at.durability * 0.011) * hard * (h.age > 34 ? 1.35 : 1) * (1 + Math.max(0, h.workload - 2600) / 2600); if (!r.chance(risk)) return null;
  const x = r.weighted(INJ, (i) => i.w * (i.serious ? 0.6 + h.arm / 60 : 1)), d = r.int(x.d[0], x.d[1]); h.velo -= x.velo; h.veloPot -= x.velo * 0.6; if (x.serious) { h.pot.durability -= 4; h.at.durability = Math.max(10, h.at.durability - 5); } return { name: x.name, days: d, total: d, serious: x.serious };
}
