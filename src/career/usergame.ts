// One game involving the player's team. The bullpen phone, the hook and the decision all come from the live game state.
import { Appearance, AppearCtx, StepResult } from '../sim/appearance';
import { Game, newLine, PAKind, PLine } from '../sim/rules';
import { ENV, fastPA } from '../sim/fast';
import { Rng, clamp } from '../sim/rng';
import type { Batter, Level, Pitcher } from '../sim/types';
import { sideOf } from '../sim/batter';
import { LEVEL01 } from '../sim/gen';
import { Staff, TeamView } from './world';
import { makePark, makeWeather, ParkFull, Weather } from '../sim/parks';

export type Role = 'SP' | 'LR' | 'MR' | 'SU' | 'CL' | 'OP' | 'LS' | 'SW';
export const ROLE_NAME: Record<Role, string> = { SP: 'Starting pitcher', LR: 'Long reliever', MR: 'Middle reliever', SU: 'Setup pitcher', CL: 'Closer', OP: 'Opener', LS: 'Left-handed specialist', SW: 'Swingman' };
export interface UGOpts { away: TeamView; home: TeamView; side: 0 | 1; level: Level; innings: number; hero: Pitcher; role: Role; start: boolean; rest: number; arm: number; conf: number; iq: number; stakes: number; rivalry: boolean; rng: Rng; rot: [number, number]; post: boolean; crowd?: number; trust: number; pitchLimit?: number; title?: string; keepIn?: boolean }
export type After = { k: 'go' } | { k: 'visit'; why: string } | { k: 'half' } | { k: 'pulled'; why: string } | { k: 'over' };
export class UserGame {
  g: Game; staff: [Staff | null, Staff | null] = [null, null]; app: Appearance | null = null; line: PLine | null = null; done = false; park: ParkFull; weather: Weather; crowd: number; visits = 0; lastVisitInning = 0; entry: { inning: number; bat: 0 | 1; outs: number; on: number; score: [number, number] } | null = null; note = ''; pas: { b: Batter; k: PAKind }[] = []; private half = -1; private halves = 0; private tiredCoin: boolean;
  constructor(public o: UGOpts) {
    const r = o.rng; this.tiredCoin = r.chance(0.42); this.park = makePark(o.home.park, o.level); this.weather = makeWeather(r, this.park.style, this.park.roof); this.crowd = Math.round(this.park.cap * clamp(r.gauss(o.post ? 0.96 : 0.62, 0.14) + o.stakes * 0.2, 0.2, 1));
    this.g = new Game({ innings: o.innings, ghost: !o.post && (o.level === 'MLB' || LEVEL01[o.level] > 0.45), winOuts: o.innings === 7 ? 12 : 15, mercy: o.level === 'HS' || o.level === 'JV' ? 10 : o.level === 'COL' || o.level === 'JC' ? 12 : undefined });
    for (const s of [0, 1] as const) { const v = s ? o.home : o.away; if (s === o.side && o.start) continue; this.staff[s] = new Staff(v, s, v.sp[o.rot[s] % v.sp.length], this.g); }
    if (o.start) { this.line = newLine(1, o.hero.name, o.side); this.g.enter(this.line); }
  }
  view(s: 0 | 1) { return s ? this.o.home : this.o.away; }
  get env() { return ENV[this.o.level]; }
  private fastStep() {
    const g = this.g, s = this.staff[g.fld]!, h = g.inning * 2 + g.bat, clean = h !== this.half; const x = s.want(g, this.o.rng, clean); if (x) s.bring(x, g); this.half = h; const lu = this.view(g.bat).lineup; fastPA(g, lu[g.spot[g.bat]], s.cur, this.o.rng, this.env, s.tired); if (g.inning > 22) g.finish();
  }
  /** Runs the game until the manager calls for the player, or it ends without him. */
  advance(): 'enter' | 'over' {
    const g = this.g; while (!g.over) { if (g.fld === this.o.side && !this.done && !this.app) { if (this.o.start || this.wants()) { this.enter(); return 'enter'; } } this.fastStep(); } return 'over';
  }
  private wants(): boolean {
    const { role, rng: r, rest, arm } = this.o, g = this.g, n = g.opts.innings, lead = g.lead, s = this.staff[g.fld]!, clean = g.outs === 0 && !g.on.some(Boolean), late = g.inning >= n, jam = g.on.some(Boolean); if (arm > 46 || (rest <= 1 && this.tiredCoin)) return false; const fresh = arm < 30, idle = rest >= 4;
    const starterIn = s.used.size === 1, wobble = s.tired > 0 || s.line.r >= 4; const lhb = [0, 1, 2].filter((i) => sideOf(this.view(g.bat).lineup[(g.spot[g.bat] + i) % 9], 'L') === 'L').length;
    switch (role) {
      case 'CL': if (late && clean && lead > 0 && lead <= 3) return true; if (late && lead > 0 && g.saveSituation() && r.chance(0.7)) return true; if (late && clean && lead === 0 && this.o.side === 1 && fresh) return r.chance(0.6); if (g.inning === n - 1 && jam && lead > 0 && lead <= 2 && g.outs === 2 && fresh) return r.chance(0.35); return late && clean && idle && fresh && r.chance(0.8);
      case 'SU': if (g.inning === n - 1 && lead >= 0 && lead <= 3 && (clean || jam)) return r.chance(clean ? 0.9 : 0.6); if (g.inning === n - 2 && jam && lead > 0 && lead <= 2) return r.chance(0.3); if (late && lead === 0 && clean) return r.chance(0.4); return g.inning >= n - 1 && clean && idle && fresh && r.chance(0.6);
      case 'MR': if (g.inning >= n - 3 && g.inning <= n - 1 && (wobble || !starterIn) && Math.abs(lead) <= 4) { if (jam && g.outs < 2 && s.line.outs < 18) return r.chance(0.14); return clean && r.chance(g.inning === n - 1 ? 0.22 : 0.5); } return g.inning >= n - 2 && clean && idle && r.chance(0.45);
      case 'LR': if (starterIn && g.inning <= 6 && (s.line.r >= 5 || (s.line.r >= 4 && g.inning < 5))) return r.chance(0.7); if (g.inning > n && clean) return r.chance(0.6); return g.inning >= n - 3 && clean && Math.abs(lead) >= 4 && (rest > 2) && r.chance(0.4);
      case 'LS': return this.o.hero.throws === 'L' && g.inning >= n - 3 && Math.abs(lead) <= 3 && lhb >= 2 && (jam || clean) && r.chance(clean ? 0.42 : 0.3);
      case 'SP': return false; case 'SW': case 'OP': if (starterIn && g.inning <= 5 && s.line.r >= 5) return r.chance(0.55); return role === 'SW' && g.inning >= n - 3 && clean && (idle || Math.abs(lead) >= 3) && r.chance(0.35);
    }
  }
  enter() {
    const g = this.g, o = this.o; this.entry = { inning: g.inning, bat: g.bat, outs: g.outs, on: g.on.filter(Boolean).length, score: [...g.score] }; if (!this.line) { this.line = newLine(1, o.hero.name, o.side); g.enter(this.line); }
    const c: AppearCtx = { park: this.park, weather: this.weather, def: this.view(o.side).def.map((d) => d), level: LEVEL01[o.level], iq: o.iq, crowd: this.crowd, stakes: o.stakes, rivalry: o.rivalry }; this.app = new Appearance(g, o.hero, this.view(o.side ? 0 : 1).lineup, c, o.rng, { fatigue: (o.arm / 100) * 0.62, confidence: o.conf });
  }
  /** What the dugout does after a pitch. */
  after(s: StepResult): After {
    const g = this.g, L = this.line!, a = this.app!; if (s.pa) this.pas.push({ b: s.batter, k: s.pa }); if (g.over || s.applied?.over) return this.leave({ k: 'over' }); if (s.applied?.halfOver) { this.halves++; return { k: 'half' }; } if (!s.pa) return { k: 'go' };
    const f = a.fatigue, role = this.o.role, st = this.o.start && role !== 'OP', lim = this.o.pitchLimit ?? 999, r = this.o.rng; const trust = (this.o.trust - 50) * 0.01, hot = s.pa === 'K' || s.pa === 'OUT' || s.pa === 'DP'; const inn = L.r, early = g.inning < g.opts.innings - 2;
    if (this.o.keepIn) return { k: 'go' }; if (L.np >= lim) return this.leave({ k: 'pulled', why: `That’s the pitch limit at ${L.np}.` }); if (hot && a.conf > 45 && f < 0.9) return { k: 'go' };
    const jam = g.on.filter(Boolean).length; let p = 0, why = '';
    if (st) { if (L.r >= 7) { p = 0.75; why = 'Not your day. Get them next time.'; } else if (f > 0.72 && jam) { p = 0.5 + (f - 0.72) * 2; why = 'You’re out of gas. Good work.'; } else if (L.r >= 5 && jam && early) { p = 0.4; why = 'We need to stop the bleeding.'; } else if (f > 0.55 && jam >= 2 && Math.abs(g.lead) <= 2) { p = 0.35; why = 'I’m going to the pen for this one.'; } }
    else { const big = role === 'LR' || role === 'SW'; if (role === 'LS' && L.bf >= 2 && sideOf(a.batter, 'L') !== 'L') { p = 0.6; why = 'Righty coming up. That’s your night.'; } if (L.r - 0 >= (big ? 5 : 3)) { p = 0.7; why = 'They’re seeing it too well tonight.'; } else if (L.r >= 2 && jam >= 1 && !big) { p = 0.42; why = 'Give me the ball.'; } else if (f > (big ? 0.7 : 0.62)) { p = 0.5; why = 'That’s enough. Arm’s had it.'; } }
    void inn; p *= 1 - trust * 0.8; if (p > 0 && r.chance(clamp(p, 0, 0.97))) return this.leave({ k: 'pulled', why }); if (jam >= 1 && !hot && this.lastVisitInning !== g.inning && this.visits < 3 && (a.conf < 40 || a.leverage > 1) && r.chance(0.5)) { this.visits++; this.lastVisitInning = g.inning; return { k: 'visit', why: f > 0.5 ? 'fatigue' : a.conf < 40 ? 'confidence' : 'plan' }; } return { k: 'go' };
  }
  /** Plays the bottom half for the player's team, then asks whether he goes back out. */
  between(): { runs: number; next: After } {
    const g = this.g, b = this.o.side, s0 = g.score[b]; while (!g.over && g.bat === b) this.fastStep(); const runs = g.score[b] - s0; if (g.over) return { runs, next: this.leave({ k: 'over' }) }; if (this.o.keepIn) return { runs, next: { k: 'go' } };
    const L = this.line!, f = this.app!.fatigue, n = g.opts.innings, lead = g.lead, role = this.o.role, st = this.o.start && role !== 'OP'; let stay = true, why = 'Nice work. Bullpen’s got it from here.';
    if (L.np >= (this.o.pitchLimit ?? 999) - 8) { stay = false; why = `You’re at ${L.np} pitches. That’s the number we agreed on.`; }
    else if (st) { const dealing = L.h === 0 || (L.r === 0 && L.h <= 3); stay = f < (dealing ? 0.86 : L.r <= 2 ? 0.62 : 0.5) && L.r < 6; if (g.inning >= n && lead > 0 && lead <= 3 && !dealing && f > 0.42) stay = false; if (!stay) why = 'Heck of an effort. Shake some hands.'; }
    else if (role === 'OP') stay = L.outs < 5 && L.r < 2; else if (role === 'LR' || role === 'SW') stay = f < 0.5 && L.r < 4; else if (role === 'CL') stay = (lead > 0 && lead <= 3 && f < 0.4 && L.outs < 5) || (g.inning > n && L.outs < 4 && f < 0.35); else stay = L.outs < 3 && f < 0.4 && L.r === 0 && L.outs > 0;
    return { runs, next: stay ? { k: 'go' } : this.leave({ k: 'pulled', why }) };
  }
  private leave(a: After): After { this.done = true; if (!this.g.over) this.finishOut(); return a; }
  private finishOut() { const g = this.g, s = this.o.side, v = this.view(s); const r = this.o.rng; let st = this.staff[s]; const used = st?.used ?? new Set<number>(); const pool = v.rp.filter((p) => !used.has(p.id)); const late = g.inning >= g.opts.innings - 1, pick = (late && g.score[s] > g.score[s ? 0 : 1] ? pool[0] : pool[Math.min(pool.length - 1, r.int(1, 3))]) ?? v.rp[0]; if (!st) { st = this.staff[s] = new Staff(v, s, pick, g); st.used.add(1); used.forEach((u) => st!.used.add(u)); } else { st.used.add(1); st.bring(pick, g); } this.half = g.inning * 2 + g.bat; while (!g.over) this.fastStep(); }
  get won() { return this.g.score[this.o.side] > this.g.score[this.o.side ? 0 : 1]; }
  /** Simulates the rest of the player's outing with the same pitch engine the live game uses. */
  autoPlay(skill = 0.62): void { let n = 0; while (!this.done && n++ < 400) { const s = this.app!.auto(skill); const a = this.after(s); if (a.k === 'half') this.between(); if (a.k === 'visit') this.app!.conf = Math.min(99, this.app!.conf + 4); } if (!this.done) this.leave({ k: 'pulled', why: '' }); }
}
