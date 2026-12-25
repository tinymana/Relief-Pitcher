// The three pitching control systems, as pure state machines so they can be tested without a screen.
import type { Execution } from '../sim/pitching';
import { clamp } from '../sim/rng';
export type MechId = 'classic' | 'meter' | 'analog';
export const MECHS: Record<MechId, { name: string; desc: string }> = {
  classic: { name: 'Hold and Release', desc: 'Hold to wind up. Let go when the marker hits the white line.' },
  meter: { name: 'Precision Meter', desc: 'Set power, set accuracy, then hit the release.' },
  analog: { name: 'Advanced Analog', desc: 'Pull back to start the windup, then flick along the pitch’s path at release.' },
};
/** Seconds of forgiveness either side of a perfect release, by difficulty. */
export const WINDOWS = [0.32, 0.265, 0.22, 0.185, 0.158, 0.135];
export const RELEASE_AT = 1.25;
export type MState = 'idle' | 'power' | 'accuracy' | 'windup' | 'done';
export interface MechOpts { mode: MechId; diff: number; window: number; gesture: number; hand: 'L' | 'R'; assist: number }
export class Mechanic {
  state: MState = 'idle'; t = 0; power = 1; acc = 0; exec: Execution | null = null; held = false; timingRaw = 0; pull = 0; private p0: [number, number] | null = null; private hist: [number, number, number][] = []; private clock = 0;
  constructor(public o: MechOpts) {}
  get win() { return WINDOWS[this.o.diff] * this.o.window; }
  /** Moving value of the active meter: power 0..1, accuracy -1..1. */
  get value() { if (this.state === 'power') { const c = (this.t / 0.85) % 2; return c < 1 ? c : 2 - c; } if (this.state === 'accuracy') return Math.sin(this.t * (3.4 + this.o.diff * 0.35) - Math.PI / 2); return 0; }
  get progress() { return this.state === 'windup' ? this.t / RELEASE_AT : this.state === 'done' ? 1 : 0; }
  /** Fraction of the release window that counts as perfect, after assist. */
  get dead() { return 0.13 + this.o.assist * 0.12; }
  /** Where the timing bar ends: just past the last moment to let go. */
  get span() { return RELEASE_AT + Math.max(0.24, this.win * 1.15); }
  /** The thumb, key or trigger came up. A quick tap keeps winding, so tapping twice works too. */
  lift(): boolean { if (!this.held) return false; this.held = false; if (this.state !== 'windup' || this.o.mode !== 'classic' || this.t < RELEASE_AT * 0.42) return false; return this.press(); }
  /** Counts time since the last frame, so a release lands when it happened and not on the next screen refresh. */
  nudge(s: number) { if (this.state === 'windup') this.t += clamp(s, 0, 0.05); }
  private wind() { this.state = 'windup'; this.t = 0; }
  /** Main button. Returns true when it changed something. */
  press(): boolean {
    switch (this.state) {
      case 'idle': if (this.o.mode === 'meter') { this.state = 'power'; this.t = 0; } else { this.held = this.o.mode === 'classic'; this.wind(); } return true;
      case 'power': this.power = clamp(this.value, 0.35, 1); this.state = 'accuracy'; this.t = 0; return true;
      case 'accuracy': this.acc = this.value; this.wind(); return true;
      case 'windup': if (this.o.mode === 'analog') return false; if (this.t < RELEASE_AT * 0.42) return false; this.finish(this.t - RELEASE_AT, this.o.mode === 'meter' ? this.acc : 0, 0, this.o.mode === 'meter' ? this.power : 1); return true;
      default: return false;
    }
  }
  private finish(dt: number, ax: number, ay: number, power: number) { const w = this.win; let e = dt / w; this.timingRaw = dt; const dead = this.dead; e = Math.abs(e) < dead ? 0 : (Math.abs(e) - dead) / (1 - dead) * Math.sign(e); const k = 1 - this.o.assist * 0.35; const z = (v: number, d: number) => (Math.abs(v) < d ? 0 : v - Math.sign(v) * d); this.exec = { power: clamp(power, 0, 1), accX: clamp(z(ax, 0.07) * k, -1.3, 1.3), accY: clamp(z(ay, 0.07) * k, -1.3, 1.3), timing: clamp(e * k, -1.35, 1.35) }; this.state = 'done'; }
  update(dt: number) { this.clock += dt; if (this.state === 'idle' || this.state === 'done') return; this.t += dt; if (this.state === 'power' && this.t > 5.1) { this.power = 0.6; this.state = 'accuracy'; this.t = 0; } if (this.state === 'accuracy' && this.t > 5) { this.acc = 0.8; this.wind(); } if (this.state === 'windup' && this.t > this.span) this.finish(this.win * 1.35, this.o.mode === 'meter' ? this.acc : 0.4, 0, this.o.mode === 'meter' ? this.power : 0.75); }
  // ---- gesture input, normalised so 1 = a comfortable thumb stroke; +y is up the screen ----------
  down(x: number, y: number) { if (this.o.mode !== 'analog') return; this.p0 = [x, y]; this.hist = [[x, y, this.clock]]; }
  move(x: number, y: number) {
    if (this.o.mode !== 'analog' || !this.p0) return; this.hist.push([x, y, this.clock]); if (this.hist.length > 24) this.hist.shift(); const dy = y - this.p0[1]; if (this.state === 'idle') { this.pull = clamp(-dy / 0.55, 0, 1); if (dy < -0.4) this.wind(); return; }
    if (this.state === 'windup') { const low = this.hist.reduce((a, b) => (b[1] < a[1] ? b : a)); const dx = x - low[0], up = y - low[1]; if (Math.hypot(dx, up) > 0.55 && this.t > RELEASE_AT * 0.45) this.flick(low, [x, y, this.clock]); }
  }
  up() { if (this.o.mode !== 'analog') return; if (this.state === 'idle') { this.pull = 0; this.p0 = null; return; } if (this.state === 'windup' && this.hist.length > 1 && this.t > RELEASE_AT * 0.45) { const low = this.hist.reduce((a, b) => (b[1] < a[1] ? b : a)); this.flick(low, this.hist[this.hist.length - 1]); } }
  /** Ideal flick direction for the selected pitch, degrees clockwise from up on screen. */
  get ideal() { const g = this.o.gesture > 180 ? this.o.gesture - 360 : this.o.gesture; const a = clamp(g, -170, 170) * 0.38; return this.o.hand === 'R' ? -a : a; }
  private flick(a: [number, number, number], b: [number, number, number]) { const ang = (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI; let d = ang - this.ideal; if (d > 180) d -= 360; if (d < -180) d += 360; const sp = Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(0.016, b[2] - a[2]); this.finish(this.t - RELEASE_AT, d / 38, 0, clamp(0.62 + sp * 0.09, 0.6, 1)); }
  /** Right stick on a gamepad: x right, y up, each -1..1. */
  stick(x: number, y: number) { if (this.o.mode !== 'analog') return; if (!this.p0 && y < -0.35) this.down(0, 0); if (this.p0) this.move(x * 0.75, y * 0.75); if (this.p0 && this.state === 'idle' && y > -0.1) { this.p0 = null; this.pull = 0; } }
}
