// Drives a pitcher's appearance pitch by pitch. The live game and simulated appearances both use this.
import { Game, PAKind, Applied } from './rules';
import { Memory } from './batter';
import { autoExec, catcherCall, Execution, PitchCall, PitchOutcome, PitchState, throwPitch, ThrowCtx } from './pitching';
import { Rng, clamp } from './rng';
import type { Batter, Pitcher } from './types';
import { PITCHES } from './pitches';
import type { ParkFull, Weather } from './parks';
import type { Move } from './fielding';

export interface AppearCtx { park: ParkFull; weather: Weather; def: number[]; level: number; iq: number; crowd: number; stakes: number; rivalry: boolean }
export interface StepResult { out: PitchOutcome; pa: PAKind | null; applied: Applied | null; wild: boolean; steal: { from: number; ok: boolean } | null; moves: Move[]; batter: Batter; balls: number; strikes: number; onBefore: Game['on'] }
export class Appearance {
  mem = new Memory(); balls = 0; strikes = 0; np = 0; usage: Record<string, number> = {}; maxV = 0; fatigue0: number; conf: number; streak = 0; log: PitchOutcome[] = [];
  constructor(public g: Game, public p: Pitcher, public lineup: Batter[], public c: AppearCtx, public rng: Rng, o: { fatigue?: number; confidence?: number; memory?: Memory } = {}) { this.fatigue0 = o.fatigue ?? 0; this.conf = o.confidence ?? 55; if (o.memory) this.mem = o.memory; }
  get batter(): Batter { return this.lineup[this.g.spot[this.g.bat]]; }
  onDeck(n = 1): Batter { return this.lineup[(this.g.spot[this.g.bat] + n) % 9]; }
  /** 0 fresh, 1 empty. Stamina sets how many pitches the arm holds. */
  get fatigue(): number { const cap = 18 + this.p.stamina * 1.12; return clamp(this.fatigue0 + Math.pow(this.np / cap, 1.6) * 0.62, 0, 1.25); }
  get leverage(): number {
    const g = this.g, d = Math.abs(g.lead), n = g.opts.innings, late = clamp((g.inning - 1) / (n - 1), 0, 1.25), r = (g.on[0] ? 0.6 : 0) + (g.on[1] ? 1 : 0) + (g.on[2] ? 1.2 : 0);
    return clamp((0.25 + late * 0.75) * Math.exp(-Math.max(0, d - 1 - r * 0.35) * 0.5) * (0.55 + r * 0.42 + g.outs * 0.05), 0, 2.2);
  }
  get pressure(): number { return clamp(this.leverage * 0.42 + this.c.stakes * 0.3 + Math.log10(1 + this.c.crowd / 400) * 0.09 + (this.c.rivalry ? 0.08 : 0), 0, 1.3); }
  state(): PitchState { return { fatigue: this.fatigue, confidence: this.conf, pressure: this.pressure }; }
  suggest() { return catcherCall(this.p, this.batter, this.balls, this.strikes, this.mem, this.rng, 0.7); }
  throwCtx(keepPath: boolean): ThrowCtx { return { park: this.c.park, wind: this.c.weather.wind, wet: this.c.weather.wet, def: this.c.def, level: this.c.level, on: this.g.on, keepPath }; }
  auto(skill = 0.6): StepResult { const call = this.suggest(); return this.pitch(call, autoExec(this.p, this.state(), this.rng, skill), false); }
  pitch(call: PitchCall, e: Execution, keepPath = true): StepResult {
    const g = this.g, L = g.pitcher, b = this.batter, first = this.balls === 0 && this.strikes === 0, onBefore = g.on.slice(); const risp = !!(g.on[1] || g.on[2]);
    const o = throwPitch(this.p, b, call, e, this.state(), { balls: this.balls, strikes: this.strikes, outs: g.outs, risp, leverage: this.leverage, iq: this.c.iq, level: this.c.level }, this.mem, this.throwCtx(keepPath), this.rng);
    this.np += 1 * (0.6 + 0.4 * PITCHES[call.type].stamina); L.np++; this.usage[call.type] = (this.usage[call.type] ?? 0) + 1; if (o.mph > this.maxV) this.maxV = o.mph; this.log.push(o);
    if (o.result !== 'ball' && o.result !== 'hbp') { L.st++; if (first) L.fps++; } if (o.swing.k === 'miss' || o.swing.k === 'foul' || o.swing.k === 'play') L.swings++; if (o.swing.k === 'miss') L.whiffs++;
    let pa: PAKind | null = null, applied: Applied | null = null, moves: Move[] = [], wild = false, steal: StepResult['steal'] = null;
    switch (o.result) {
      case 'ball': if (++this.balls === 4) { pa = 'BB'; moves = g.walkMoves(); } break;
      case 'called': case 'swinging': if (++this.strikes === 3) { pa = 'K'; moves = [{ from: 0, to: -1, t: 0.5 }]; } break;
      case 'foul': if (this.strikes < 2) this.strikes++; break;
      case 'hbp': pa = 'HBP'; moves = g.walkMoves(); break;
      case 'foulout': pa = 'OUT'; moves = o.play!.moves; break;
      case 'play': { const k = o.play!.kind; moves = o.play!.moves; pa = k === 'HR' || k === '1B' || k === '2B' || k === '3B' ? k : k === 'GRD' ? '2B' : k === 'DP' ? 'DP' : k === 'FC' ? 'FC' : k === 'E' ? 'E' : k === 'SF' ? 'SF' : 'OUT'; }
    }
    if (pa) { applied = g.apply(pa, moves, b, { force: pa === 'K' || (pa === 'OUT' && o.play?.kind !== 'GO') || !!o.play?.force }); this.balls = this.strikes = 0; this.feel(pa, applied.runs); }
    else if (g.on.some(Boolean) && (o.result === 'ball' || o.result === 'swinging')) {
      const bury = Math.max(0, 0.16 - o.y) * 1.5 + Math.max(0, Math.abs(o.x) - 0.75) * 1.5 + Math.max(0, o.y - 1.9);
      if (this.rng.chance(clamp(bury * (0.75 - this.c.def[1] * 0.005), 0, 0.6))) { wild = true; moves = this.adv(1); applied = g.apply('OUT', moves, b, { noBatter: true, wp: true }); if (applied.runs) this.conf -= 4; }
      else if (g.on[0] && !g.on[1] && g.outs < 3 && this.rng.chance(0.0006 * Math.max(0, g.on[0].speed - 42))) { const ok = this.rng.chance(clamp(0.72 + (g.on[0].speed - 65) * 0.006 - (this.c.def[1] - 50) * 0.004 - (o.mph - 88) * 0.006, 0.3, 0.93)); steal = { from: 1, ok }; moves = [{ from: 1, to: ok ? 2 : -1, t: 3.4 }]; applied = g.apply('OUT', moves, b, { noBatter: true, steal: true }); if (applied.halfOver) this.balls = this.strikes = 0; }
    }
    if (applied?.halfOver) this.balls = this.strikes = 0;
    return { out: o, pa, applied, wild, steal, moves, batter: b, balls: this.balls, strikes: this.strikes, onBefore };
  }
  private adv(n: number): Move[] { const m: Move[] = []; for (let i = 2; i >= 0; i--) if (this.g.on[i]) m.push({ from: (i + 1) as 1, to: Math.min(4, i + 1 + n) as 4, t: 3 }); return m; }
  private feel(k: PAKind, runs: number) { const c = this.p.composure / 100, up = { K: 4, OUT: 1.6, DP: 6, FC: 1.5, SF: -1, SH: 0, E: -0.5, BB: -3.2, HBP: -3, '1B': -2.2, '2B': -4, '3B': -5, HR: -9 }[k]; this.conf = clamp(this.conf + (up > 0 ? up : up * (1.25 - c * 0.7)) - runs * 1.4 * (1.2 - c * 0.6), 5, 99); }
}
