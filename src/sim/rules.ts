// Baseball scoring: outs, bases, runs, earned runs, inherited runners and pitching decisions.
import type { Move } from './fielding';
export interface PLine {
  id: number; name: string; side: 0 | 1; gs: number; outs: number; bf: number; h: number; r: number; er: number; hr: number; bb: number; so: number; hbp: number; wp: number;
  np: number; st: number; ir: number; irs: number; swings: number; whiffs: number; fps: number; w: number; l: number; sv: number; hld: number; bs: number; cg: number; sho: number; qs: number;
  svSit: boolean; leadIn: number; entInn: number; /** defensive misplays already on the board when he entered */ ph0: number; ph0Inn: number; lost: boolean; doubles: number; triples: number; ab: number;
}
export const newLine = (id: number, name: string, side: 0 | 1): PLine => ({ id, name, side, gs: 0, outs: 0, bf: 0, h: 0, r: 0, er: 0, hr: 0, bb: 0, so: 0, hbp: 0, wp: 0, np: 0, st: 0, ir: 0, irs: 0, swings: 0, whiffs: 0, fps: 0, w: 0, l: 0, sv: 0, hld: 0, bs: 0, cg: 0, sho: 0, qs: 0, svSit: false, leadIn: 0, entInn: 1, ph0: 0, ph0Inn: 0, lost: false, doubles: 0, triples: 0, ab: 0 });
export interface Runner { id: number; name: string; speed: number; resp: PLine; unearned: boolean }
export interface BLine { ab: number; h: number; d: number; t: number; hr: number; r: number; rbi: number; bb: number; so: number }
export const newBLine = (): BLine => ({ ab: 0, h: 0, d: 0, t: 0, hr: 0, r: 0, rbi: 0, bb: 0, so: 0 });
export interface GameOpts { innings: number; ghost: boolean; /** outs a starter needs for a win */ winOuts: number; mercy?: number }
export type PAKind = 'K' | 'BB' | 'HBP' | '1B' | '2B' | '3B' | 'HR' | 'OUT' | 'DP' | 'FC' | 'E' | 'SF' | 'SH';
export interface Applied { runs: number; outs: number; over: boolean; halfOver: boolean; walkoff: boolean }

/** Side 0 = visitors, side 1 = home. `bat` is the side at the plate. */
export class Game {
  inning = 1; bat: 0 | 1 = 0; outs = 0; on: (Runner | null)[] = [null, null, null]; score: [number, number] = [0, 0]; line: [number[], number[]] = [[0], []]; hits: [number, number] = [0, 0]; errs: [number, number] = [0, 0];
  pit: [PLine[], PLine[]] = [[], []]; bats = new Map<number, BLine>(); spot: [number, number] = [0, 0]; over = false; phantom = 0;
  winP: PLine | null = null; loseP: PLine | null = null; opts: GameOpts;
  constructor(o: Partial<GameOpts> = {}) { this.opts = { innings: 9, ghost: false, winOuts: 15, ...o }; }
  get fld(): 0 | 1 { return this.bat === 0 ? 1 : 0; }
  get pitcher(): PLine { const a = this.pit[this.fld]; return a[a.length - 1]; }
  get lead(): number { return this.score[this.fld] - this.score[this.bat]; }
  bl(id: number) { let b = this.bats.get(id); if (!b) this.bats.set(id, (b = newBLine())); return b; }

  /** True when a pitcher entering now for the fielding side would be in a save situation. */
  saveSituation(side: 0 | 1 = this.fld): boolean {
    const lead = this.score[side] - this.score[side ? 0 : 1]; if (lead <= 0 || this.inning < Math.max(5, this.opts.innings - 3)) return false;
    const onb = side === this.fld ? this.on.filter(Boolean).length : 0; return lead <= 3 || lead <= onb + 2;
  }
  enter(line: PLine) {
    const a = this.pit[line.side]; if (!a.length) line.gs = 1; else { const p = a[a.length - 1]; this.closeOut(p); }
    line.leadIn = this.score[line.side] - this.score[line.side ? 0 : 1]; line.svSit = a.length > 0 && this.saveSituation(line.side); line.entInn = this.inning; if (line.side === this.fld) { line.ir = this.on.filter(Boolean).length; line.ph0 = this.phantom; line.ph0Inn = this.inning; }
    a.push(line);
  }
  private closeOut(p: PLine) { if (p.svSit && !p.bs && p.outs > 0 && this.score[p.side] > this.score[p.side ? 0 : 1]) p.hld = 1; }

  apply(kind: PAKind, moves: Move[], batter: { id: number; name: string; speed: number }, o: { force?: boolean; noBatter?: boolean; wp?: boolean; steal?: boolean } = {}): Applied {
    const P = this.pitcher, B = this.bl(batter.id), before = this.outs, on = this.on.slice(), next: (Runner | null)[] = [null, null, null]; const played = !o.noBatter;
    const errorPlay = kind === 'E'; const br: Runner = { id: batter.id, name: batter.name, speed: batter.speed, resp: P, unearned: errorPlay };
    if (played) {
      P.bf++; if (kind === 'K') { P.so++; B.so++; } if (kind === 'BB') { P.bb++; B.bb++; } if (kind === 'HBP') P.hbp++;
      if (kind !== 'BB' && kind !== 'HBP' && kind !== 'SF' && kind !== 'SH') { B.ab++; P.ab++; }
      const hb = kind === '1B' ? 1 : kind === '2B' ? 2 : kind === '3B' ? 3 : kind === 'HR' ? 4 : 0;
      if (hb) { P.h++; B.h++; this.hits[this.bat]++; if (hb === 2) { B.d++; P.doubles++; } if (hb === 3) { B.t++; P.triples++; } if (hb === 4) { B.hr++; P.hr++; } } if (errorPlay) this.errs[this.fld]++;
    }
    const outsMade = moves.filter((m) => m.to === -1).sort((a, b) => a.t - b.t); let newOuts = Math.min(3 - before, outsMade.length); const third = before + outsMade.length >= 3; const last = outsMade[newOuts - 1];
    // Fielder's choice: the batter takes the retired runner's place on the previous pitcher's account.
    if ((kind === 'FC' || kind === 'OUT') && outsMade.length && outsMade[0].from > 0) { const gone = on[outsMade[0].from - 1]; if (gone && moves.some((m) => m.from === 0 && m.to > 0)) { br.resp = gone.resp; if (gone.unearned) br.unearned = true; } }
    const forced = third && (o.force || (last && last.from === 0)); let runs = 0; const scorers: { r: Runner; t: number; from: number }[] = [];
    const moved = new Set<number>();
    for (const m of moves) { moved.add(m.from); const r = m.from === 0 ? br : on[m.from - 1]; if (!r) continue; if (m.to === 4) { if (!third || (!forced && last && m.t < last.t)) scorers.push({ r, t: m.t, from: m.from }); } else if (m.to > 0 && !third) next[m.to - 1] = r; }
    if (!third) for (let i = 0; i < 3; i++) if (on[i] && !moved.has(i + 1)) next[i] = on[i];
    scorers.sort((a, b) => b.from - a.from);
    const need = this.bat === 1 && this.inning >= this.opts.innings ? this.score[0] - this.score[1] + 1 : 99; let walkoff = false;
    for (const s of scorers) {
      if (kind !== 'HR' && runs >= need) break; // the game ends when the winning run touches the plate
      runs++; this.score[this.bat]++; const L = this.line[this.bat]; L[this.inning - 1] = (L[this.inning - 1] ?? 0) + 1; this.bl(s.r.id).r++;
      const q = s.r.resp; q.r++; const ph = this.phantom - (q.ph0Inn === this.inning ? q.ph0 : 0); const un = s.r.unearned || errorPlay && s.from !== 0 && before + ph + 1 >= 3 || before + ph >= 3; if (!un) q.er++;
      if (q !== P) P.irs++;
      if (played && !errorPlay && kind !== 'DP') B.rbi++;
      // decisions follow the lead
      const df = this.score[this.bat] - this.score[this.fld]; if (df === 1) { const a = this.pit[this.bat]; this.winP = a[a.length - 1] ?? null; this.loseP = q; } else if (df === 0) { this.winP = null; this.loseP = null; if (P.svSit && !P.bs) P.bs = 1; for (const x of this.pit[this.fld]) x.lost = true; }
      if (df === 1 && P.svSit && !P.bs) P.bs = 1;
    }
    if (this.bat === 1 && this.inning >= this.opts.innings && this.score[1] > this.score[0]) walkoff = true;
    if (errorPlay) this.phantom++;
    if (o.wp) P.wp++;
    this.outs += newOuts; P.outs += newOuts; this.on = next; if (played) this.spot[this.bat] = (this.spot[this.bat] + 1) % 9;
    const res: Applied = { runs, outs: newOuts, over: false, halfOver: false, walkoff };
    if (walkoff) { this.finish(); res.over = res.halfOver = true; } else if (this.outs >= 3) { res.halfOver = true; this.endHalf(); res.over = this.over; }
    return res;
  }
  walkMoves(): Move[] { const m: Move[] = [{ from: 0, to: 1, t: 4 }]; if (this.on[0]) { m.push({ from: 1, to: 2, t: 4 }); if (this.on[1]) { m.push({ from: 2, to: 3, t: 4 }); if (this.on[2]) m.push({ from: 3, to: 4, t: 4 }); } } return m; }
  endHalf() {
    const n = this.opts.innings; this.outs = 0; this.phantom = 0; const last = this.pitcher;
    if (this.bat === 0) { if (this.inning >= n && this.score[1] > this.score[0]) return this.finish(); this.bat = 1; this.line[1][this.inning - 1] ??= 0; }
    else { if ((this.inning >= n && this.score[0] !== this.score[1]) || (this.opts.mercy && this.inning >= n - 2 && Math.abs(this.score[0] - this.score[1]) >= this.opts.mercy)) return this.finish(); this.bat = 0; this.inning++; this.line[0][this.inning - 1] ??= 0; }
    this.on = [null, null, null]; for (const s of this.pit) for (const p of s) { p.ph0 = 0; p.ph0Inn = 0; }
    if (this.opts.ghost && this.inning > n) { const P = this.pitcher ?? last; this.on[1] = { id: -1, name: 'Runner', speed: 55, resp: P, unearned: true }; }
  }
  finish() {
    if (this.over) return; this.over = true; const W: 0 | 1 = this.score[0] > this.score[1] ? 0 : 1, L: 0 | 1 = W ? 0 : 1; const wp = this.pit[W], lp = this.pit[L];
    let w = this.winP && this.winP.side === W ? this.winP : wp[wp.length - 1]; const st = wp[0];
    if (w === st && st.outs < this.opts.winOuts && wp.length > 1) { const r = wp.slice(1); w = r.reduce((a, b) => (b.outs * 2 - b.er * 4 - (b.bs ? 3 : 0) > a.outs * 2 - a.er * 4 - (a.bs ? 3 : 0) ? b : a), r[0]); }
    if (w) w.w = 1; const l = this.loseP && this.loseP.side === L ? this.loseP : lp[lp.length - 1]; if (l) l.l = 1;
    const fin = wp[wp.length - 1]; if (fin && fin !== w && wp.length > 1 && !fin.bs && fin.outs > 0) { if ((fin.svSit && (fin.leadIn > 3 || fin.outs >= 3 || fin.ir > 0 || true) && (fin.leadIn <= 3 ? fin.outs >= 3 || fin.leadIn <= fin.ir + 2 : true)) || (fin.outs >= 9 && fin.leadIn > 0)) fin.sv = 1; }
    if (w && w.hld) w.hld = 0; const fl = lp[lp.length - 1]; void fl;
    for (const s of [0, 1] as const) { const a = this.pit[s]; if (a.length === 1) { a[0].cg = 1; if (this.score[s ? 0 : 1] === 0) a[0].sho = 1; } if (a[0] && a[0].outs >= 18 && a[0].er <= 3) a[0].qs = 1; }
  }
}
export const ip = (outs: number) => `${Math.floor(outs / 3)}.${outs % 3}`;
export const era = (er: number, outs: number, inn = 9) => (outs ? (er * inn * 3) / outs : er ? Infinity : 0);
