import { describe, expect, it } from 'vitest'; import { Mechanic, RELEASE_AT, WINDOWS } from '../src/input/mechanics'; import { readPad, PAD, padKind, KEYS } from '../src/input/input'; import { execScore } from '../src/sim/pitching';
const mk = (mode: any, o = {}) => new Mechanic({ mode, diff: 2, window: 1, gesture: 0, hand: 'R', assist: 0, ...o }); const run = (m: Mechanic, s: number) => { for (let i = 0; i < Math.round(s * 240); i++) m.update(1 / 240); };
describe('classic arcade', () => {
  it('a tap at the release point is perfect; early and late are signed', () => { const p = mk('classic'); p.press(); run(p, RELEASE_AT); p.press(); expect(p.exec!.timing).toBe(0); const e = mk('classic'); e.press(); run(e, RELEASE_AT - 0.15); e.press(); expect(e.exec!.timing).toBeLessThan(-0.3); const l = mk('classic'); l.press(); run(l, RELEASE_AT + 0.15); l.press(); expect(l.exec!.timing).toBeGreaterThan(0.3); });
  it('throws anyway, badly, if the player never taps', () => { const m = mk('classic'); m.press(); run(m, 3); expect(m.state).toBe('done'); expect(execScore(m.exec!)).toBeLessThan(0.55); });
  it('ignores an accidental double tap at the start', () => { const m = mk('classic'); m.press(); run(m, 0.1); expect(m.press()).toBe(false); expect(m.state).toBe('windup'); });
  it('harder difficulties shrink the window', () => { for (let i = 1; i < WINDOWS.length; i++) expect(WINDOWS[i]).toBeLessThan(WINDOWS[i - 1]); });
});
describe('hold and release', () => {
  it('letting go on the line is perfect; either side is signed', () => { for (const [d, f] of [[0, 0], [-0.15, -1], [0.15, 1]] as const) { const m = mk('classic'); m.press(); run(m, RELEASE_AT + d); expect(m.lift()).toBe(true); expect(Math.sign(m.exec!.timing)).toBe(f); } });
  it('a quick tap keeps winding, then a second tap throws', () => { const m = mk('classic'); m.press(); run(m, 0.1); expect(m.lift()).toBe(false); expect(m.state).toBe('windup'); run(m, RELEASE_AT - 0.1); expect(m.press()).toBe(true); expect(m.exec!.timing).toBe(0); });
  it('holding on too long throws late', () => { const m = mk('classic'); m.press(); run(m, 3); expect(m.state).toBe('done'); expect(m.exec!.timing).toBeGreaterThan(0.9); expect(m.lift()).toBe(false); });
  it('the last moment to let go is on the bar', () => { for (let diff = 0; diff < 6; diff++) { const m = mk('classic', { diff }); expect(m.span).toBeGreaterThan(RELEASE_AT + m.win * m.dead); } });
});
describe('precision meter', () => { it('separates power, accuracy and timing', () => { const m = mk('meter'); m.press(); expect(m.state).toBe('power'); run(m, 0.425); m.press(); expect(m.state).toBe('accuracy'); run(m, 0.05); m.press(); run(m, RELEASE_AT); m.press(); expect(m.exec!.power).toBeCloseTo(0.5, 1); expect(m.exec!.accX).toBeLessThan(-0.7); expect(m.exec!.timing).toBe(0); }); });
describe('advanced analog: touch', () => {
  const pull = (m: Mechanic) => { m.down(0, 0); for (let i = 1; i <= 10; i++) { m.move(0, -0.06 * i); m.update(0.005); } };
  it('pull back starts the windup and a straight flick throws a clean fastball', () => { const m = mk('analog'); pull(m); expect(m.state).toBe('windup'); run(m, RELEASE_AT - m.t - 0.02); for (let i = 1; i <= 5 && m.state === 'windup'; i++) { m.update(0.008); m.move(0, -0.6 + i * 0.2); } expect(m.state).toBe('done'); expect(Math.abs(m.exec!.accX)).toBeLessThan(0.1); expect(Math.abs(m.exec!.timing)).toBeLessThan(0.15); });
  it('each pitch wants its own path', () => { const m = mk('analog', { gesture: 130 }); expect(m.ideal).toBeLessThan(-30); expect(mk('analog', { gesture: 130, hand: 'L' }).ideal).toBeGreaterThan(30); pull(m); run(m, RELEASE_AT - m.t); m.move(0, 0.3); expect(Math.abs(m.exec!.accX)).toBeGreaterThan(0.5); });
  it('letting go before pulling far enough cancels', () => { const m = mk('analog'); m.down(0, 0); m.move(0, -0.1); m.up(); expect(m.state).toBe('idle'); });
  it('works from a controller’s right stick', () => { const m = mk('analog'); m.stick(0, -0.9); expect(m.state).toBe('windup'); run(m, RELEASE_AT - 0.01); m.stick(0, 0); m.stick(0, 0.9); expect(m.state).toBe('done'); });
});
describe('controllers', () => {
  const pad = (b: number[], axes = [0, 0, 0, 0]) => ({ axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: b.includes(i) })) });
  it('fires once per press', () => { const a = readPad(pad([0]), []); expect(a.f.pressed).toEqual(['throw']); expect(readPad(pad([0]), a.now).f.pressed).toEqual([]); });
  it('covers throw, sign, shake, camera and pause', () => { for (const x of ['throw', 'accept', 'shake', 'camera', 'pause', 'next', 'prev']) { expect(Object.values(PAD)).toContain(x); expect(Object.values(KEYS)).toContain(x); } });
  it('applies a dead zone and reads the d-pad', () => { expect(readPad(pad([], [0.1, 0.1, 0, 0]), []).f.ax).toBe(0); expect(readPad(pad([], [0, -1, 0, 0]), []).f.ay).toBeCloseTo(1); expect(readPad(pad([14]), []).f.ax).toBe(-1); });
  it('recognises Xbox and PlayStation pads', () => { expect(padKind('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e)')).toBe('xbox'); expect(padKind('DualSense Wireless Controller (Vendor: 054c)')).toBe('ps'); });
});
