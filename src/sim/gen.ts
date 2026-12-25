import { Rng, clamp } from './rng';
import { fullName } from './names';
import type { Batter, FastPitcher, Level, Pitcher } from './types';
/** Average talent by level on one absolute 0-99 scale. */
export const TALENT: Record<Level, number> = { JV: 17, HS: 25, JC: 34, COL: 41, SUM: 43, R: 39, A: 44, 'A+': 48, AA: 53, AAA: 57.5, MLB: 63 };
export const LEVEL01: Record<Level, number> = { JV: 0, HS: 0.12, JC: 0.4, COL: 0.55, SUM: 0.55, R: 0.5, A: 0.62, 'A+': 0.7, AA: 0.8, AAA: 0.9, MLB: 1 };
const POSN = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
export function genBatter(r: Rng, avg: number, pos: string, id: number, sd = 7): Batter {
  const t = avg + r.gauss(0, sd * 0.6), g = (m = 0, s = sd) => clamp(Math.round(t + m + r.gauss(0, s)), 5, 99); const powPos = pos === '1B' || pos === 'DH' || pos === 'LF' || pos === 'RF' ? 4 : pos === 'SS' || pos === '2B' || pos === 'CF' ? -4 : 0;
  return finishBatter(r, { id, name: fullName(r), num: r.int(1, 59), pos, con: g(), pow: g(powPos, sd * 1.25), eye: g(), speed: clamp(Math.round(50 - powPos * 2.5 + r.gauss(0, 13)), 10, 99), field: clamp(Math.round(avg * 0.6 + 22 + r.gauss(0, 9)), 10, 99) });
}
type Core = Pick<Batter, 'id' | 'name' | 'num' | 'pos' | 'con' | 'pow' | 'eye' | 'speed' | 'field'>;
export function finishBatter(r: Rng, c: Core): Batter {
  const hot: number[] = []; for (let i = 0; i < 9; i++) hot.push(clamp(r.gauss([-.15, 0, -.1, .1, .55, .1, -.2, .05, -.15][i], 0.38), -1, 1));
  const x = r.next(); return { ...c, bats: x < 0.09 ? 'S' : x < 0.4 ? 'L' : 'R', chase: clamp(Math.round(100 - c.eye + r.gauss(0, 10)), 5, 95), react: clamp(Math.round(c.con * 0.6 + 24 + r.gauss(0, 9)), 5, 99), clutch: clamp(Math.round(r.gauss(50, 15)), 5, 95), vsL: Math.round(r.gauss(0, 3.4)) + (x >= 0.4 ? 2 : -3), likes: r.weighted(['fast', 'break', 'off'] as const, (k) => (k === 'fast' ? 5 : 2)), hot, height: clamp(r.gauss(1.85, 0.05), 1.7, 2.02) };
}
export function genLineup(seed: string, avg: number, idBase: number): Batter[] {
  const r = new Rng('lu:' + seed), a = POSN.map((p, i) => genBatter(r, avg, p, idBase + i)); return orderLineup(a);
}
export function orderLineup(a: Batter[]): Batter[] {
  const s = a.slice().sort((x, y) => y.con + y.pow + y.eye - (x.con + x.pow + x.eye)); const top = s.slice(0, 5).sort((x, y) => y.eye + y.speed - (x.eye + x.speed)); const o = [top[0], s.find((b) => b !== top[0])!]; const rest = s.filter((b) => !o.includes(b));
  const pow = rest.slice(0, 3).sort((x, y) => y.pow - x.pow); return [o[0], o[1], ...[pow[1], pow[0], pow[2]], ...rest.slice(3)];
}
export function genFastPitcher(r: Rng, avg: number, id: number, sta: number): FastPitcher { return { id, name: fullName(r), num: r.int(10, 69), throws: r.chance(0.28) ? 'L' : 'R', stuff: clamp(avg + r.gauss(0, 6), 5, 99), control: clamp(avg + r.gauss(0, 6), 5, 99), stamina: sta, gb: r.gauss(0, 0.05) }; }
export function samplePitcher(avg: number, r: Rng, id = 1): Pitcher { return { id, name: fullName(r), num: r.int(10, 69), throws: r.chance(0.28) ? 'L' : 'R', slot: 'threeq', velo: 72 + avg * 0.36, control: avg, stuff: avg, stamina: avg, composure: avg, height: 1.9, arsenal: [{ id: 'FF', r: avg + 3 }, { id: 'SL', r: avg }, { id: 'CH', r: avg - 4 }, { id: 'CU', r: avg - 4 }] }; }
