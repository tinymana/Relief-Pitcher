import { describe, expect, it } from 'vitest'; import { Game, newLine, PLine } from '../src/sim/rules'; import type { Move } from '../src/sim/fielding';
const B = (id = 9) => ({ id, name: 'B' + id, speed: 50 }); const out: Move[] = [{ from: 0, to: -1, t: 1 }];
function setup(o = {}) { const g = new Game({ ...o }); const h = newLine(1, 'Home SP', 1), a = newLine(2, 'Away SP', 0); g.enter(h); g.enter(a); return { g, h, a }; }
const K = (g: Game, n = 1) => { for (let i = 0; i < n; i++) g.apply('K', out, B(), { force: true }); }; const BB = (g: Game, id = 9) => g.apply('BB', g.walkMoves(), B(id)); const HR = (g: Game) => { const m: Move[] = [{ from: 0, to: 4, t: 9 }]; g.on.forEach((r, i) => r && m.push({ from: (i + 1) as 1, to: 4, t: 3 })); return g.apply('HR', m, B()); };
const half = (g: Game) => K(g, 3 - g.outs); const to = (g: Game, inn: number, bat: 0 | 1) => { while (!g.over && !(g.inning === inn && g.bat === bat)) half(g); };
describe('innings and outs', () => {
  it('changes sides after three outs', () => { const { g } = setup(); K(g, 3); expect([g.bat, g.outs, g.inning]).toEqual([1, 0, 1]); K(g, 3); expect([g.bat, g.inning]).toEqual([0, 2]); });
  it('forces runners on a walk and only when forced', () => { const { g } = setup(); BB(g); BB(g); BB(g); expect(g.on.every(Boolean)).toBe(true); BB(g); expect(g.score[0]).toBe(1); const x = setup().g; x.apply('2B', [{ from: 0, to: 2, t: 8 }], B()); BB(x); expect(x.on.map(Boolean)).toEqual([true, true, false]); });
  it('does not count a run when the third out is a force', () => { const { g } = setup(); BB(g); BB(g); BB(g); K(g, 2); g.apply('OUT', [{ from: 3, to: 4, t: 2 }, { from: 0, to: -1, t: 4 }], B(), { force: true }); expect(g.score[0]).toBe(0); });
  it('counts a run that beats a tag for the third out', () => { const { g } = setup(); g.apply('3B', [{ from: 0, to: 3, t: 9 }], B()); K(g, 2); g.apply('1B', [{ from: 3, to: 4, t: 2 }, { from: 0, to: 1, t: 4 }], B()); expect(g.score[0]).toBe(1); });
  it('skips the bottom of the ninth when the home side leads', () => { const { g } = setup(); to(g, 1, 1); HR(g); to(g, 9, 0); half(g); expect(g.over).toBe(true); expect(g.inning).toBe(9); });
  it('ends on a walk-off, counting only the runs needed', () => { const { g } = setup(); to(g, 9, 1); BB(g); BB(g); BB(g); const r = g.apply('2B', [{ from: 3, to: 4, t: 2 }, { from: 2, to: 4, t: 5 }, { from: 1, to: 4, t: 8 }, { from: 0, to: 2, t: 8 }], B()); expect(r.walkoff).toBe(true); expect(g.score).toEqual([0, 1]); });
  it('counts every run on a walk-off homer', () => { const { g } = setup(); to(g, 9, 1); BB(g); BB(g); HR(g); expect(g.score).toEqual([0, 3]); expect(g.over).toBe(true); });
  it('plays extra innings, with an unearned runner on second when the rule is on', () => { const { g, h } = setup({ ghost: true }); to(g, 10, 0); expect(g.on[1]).toBeTruthy(); g.apply('1B', [{ from: 2, to: 4, t: 6 }, { from: 0, to: 1, t: 4 }], B()); expect([h.r, h.er]).toEqual([1, 0]); half(g); half(g); expect(g.over).toBe(true); const { g: q } = setup(); to(q, 10, 0); expect(q.on[1]).toBeNull(); });
});
describe('runs and responsibility', () => {
  it('charges inherited runners to the pitcher who allowed them', () => { const { g, h } = setup(); BB(g); BB(g); const r = newLine(3, 'RP', 1); g.enter(r); expect(r.ir).toBe(2); HR(g); expect([h.r, h.er, r.r, r.er, r.irs]).toEqual([2, 2, 1, 1, 2]); });
  it('swaps responsibility on a fielder’s choice', () => { const { g, h } = setup(); BB(g); const r = newLine(3, 'RP', 1); g.enter(r); g.apply('FC', [{ from: 1, to: -1, t: 2 }, { from: 0, to: 1, t: 4 }], B()); g.apply('3B', [{ from: 1, to: 4, t: 7 }, { from: 0, to: 3, t: 10 }], B()); expect([h.r, r.r]).toEqual([1, 0]); });
  it('makes runs unearned after an error should have ended the inning', () => { const { g, h } = setup(); K(g, 2); g.apply('E', [{ from: 0, to: 1, t: 4 }], B()); HR(g); expect([h.r, h.er]).toEqual([2, 0]); });
  it('does not give a reliever the benefit of an earlier error', () => { const { g, h } = setup(); K(g, 2); g.apply('E', [{ from: 0, to: 1, t: 4 }], B()); const r = newLine(3, 'RP', 1); g.enter(r); HR(g); expect([h.r, h.er, r.r, r.er]).toEqual([1, 0, 1, 1]); });
});
describe('decisions', () => {
  const win = (f: (g: Game, r: PLine) => void, enterAt: [number, 0 | 1], lead: number) => { const { g, h } = setup(); to(g, 1, 1); for (let i = 0; i < lead; i++) HR(g); to(g, ...enterAt); const r = newLine(3, 'RP', 1); g.enter(r); f(g, r); return { g, h, r }; };
  it('awards a save with a three-run lead and one inning', () => { const { h, r, g } = win((g) => half(g), [9, 0], 3); expect(g.over).toBe(true); expect([r.sv, h.w, r.hld]).toEqual([1, 1, 0]); });
  it('withholds a save with a four-run lead', () => { expect(win((g) => half(g), [9, 0], 4).r.sv).toBe(0); });
  it('awards a three-inning save whatever the lead', () => { expect(win((g) => to(g, 99, 0), [7, 0], 8).r.sv).toBe(1); });
  it('awards a hold and then a save', () => { const { g } = setup(); to(g, 1, 1); HR(g); to(g, 8, 0); const a = newLine(3, 'SU', 1); g.enter(a); half(g); half(g); const b = newLine(4, 'CL', 1); g.enter(b); half(g); expect([a.hld, a.sv, b.sv, b.hld]).toEqual([1, 0, 1, 0]); });
  it('records a blown save and gives the win back if the club rallies', () => { const { r, g } = win((g) => { HR(g); half(g); HR(g); }, [9, 0], 1); expect(g.over).toBe(true); expect([r.bs, r.sv, r.w]).toEqual([1, 0, 1]); });
  it('gives the loss to the pitcher responsible for the go-ahead run', () => { const { g, h } = setup(); BB(g); const r = newLine(3, 'RP', 1); g.enter(r); g.apply('2B', [{ from: 1, to: 4, t: 8 }, { from: 0, to: 2, t: 8 }], B()); to(g, 99, 0); expect([h.l, r.l]).toEqual([1, 0]); });
  it('needs five innings from a starter to win', () => { const { g, h } = setup(); to(g, 1, 1); HR(g); to(g, 5, 0); const r = newLine(3, 'RP', 1); g.enter(r); to(g, 99, 0); expect([h.w, r.w]).toEqual([0, 1]); });
  it('recognises complete games, shutouts and quality starts', () => { const { g, h } = setup(); to(g, 1, 1); HR(g); to(g, 99, 0); expect([h.cg, h.sho, h.qs, h.outs, h.so, h.w]).toEqual([1, 1, 1, 27, 27, 1]); });
});
