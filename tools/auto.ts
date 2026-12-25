// Computer-controlled careers, shared by the tests and the 1,000-career audit.
import { Career } from '../src/career/career'; import { ARCHS, BACKGROUNDS, PERSONALITIES, CreateOpts, Act } from '../src/career/hero'; import { Rng } from '../src/sim/rng'; import { fullName } from '../src/sim/names';
export function randomOpts(r: Rng): CreateOpts { const a = r.pick(ARCHS); return { name: fullName(r), home: 'Cedar Ridge', state: 'Oregon', height: r.int(178, 200), weight: 90, throws: r.chance(0.3) ? 'L' : 'R', num: r.int(1, 60), slot: a.slot ?? (r.chance(0.3) ? 'over' : 'threeq'), delivery: 'classic', skin: 1, hair: 1, beard: 0, eyeBlack: false, glove: '#4a2c1a', sleeves: 'team', arch: a.id, pers: r.pick(PERSONALITIES).id, bg: r.pick(BACKGROUNDS).id, points: { control: 2, stuff: 2, stamina: 2, composure: 2, durability: 2 } }; }
export function runCareer(seed: number): { c: Career; days: number } { const r = new Rng('auto' + seed), c = Career.create(randomOpts(r), seed, 2, true, undefined, true); return { c, days: drive(c, seed) }; }
export function drive(c: Career, seed: number, until: () => boolean = () => false): number {
  const r = new Rng('drive' + seed), h = c.h; let days = 0, stuck = 0, lastDay = -1;
  while (c.s.stage !== 'retired' && !until()) {
    if (++days > 40000) throw new Error('career never ends'); const st = c.day();
    if (st.k === 'event') { const e = c.s.inbox[0]; let i = r.int(0, e.opts.length - 1); if (e.kind === 'sign') i = c.s.stage === 'college' || r.chance((e.data.slot as number) > 300 ? 0.75 : 0.25) ? 0 : Math.min(2, e.opts.length - 1); if (e.kind === 'retireq') i = h.age > 40 ? 1 : 0; if (e.kind === 'minorfa') i = 0; if (e.kind === 'undrafted') i = Math.min(i, e.opts.length - 2 >= 0 ? e.opts.length - 2 : 0); if (e.kind === 'newpitch') i = h.ars.length < 4 ? 0 : 1; c.resolve(i); if (++stuck > 60) throw new Error('event loop ' + e.kind); }
    else if (st.k === 'game') { c.finishGame(true); stuck = 0; }
    if (c.w.day !== lastDay) { lastDay = c.w.day; stuck = 0; if (c.w.day % 28 === 0) { const w = ['command', 'bullpen', 'strength', 'video', 'breaking', 'mental', 'conditioning'] as Act[]; const p: Act[] = [r.pick(w), r.pick(w), r.pick(w), h.arm > 40 ? 'recovery' : c.s.stage !== 'pro' && h.gpa < 2.7 ? 'study' : r.pick(w)]; h.plan = p; if (!h.learn && h.ars.length < 4) { const n = c.learnable()[0]; if (n) c.startLearn(n); } } }
    if (h.gpa < 0 || !Number.isFinite(h.velo) || !Number.isFinite(h.at.control) || h.arm < 0) throw new Error('bad state');
  } return days;
}
