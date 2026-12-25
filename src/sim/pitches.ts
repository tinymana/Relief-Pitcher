export type PitchId = 'FF' | 'FT' | 'SI' | 'FC' | 'SL' | 'SW' | 'CU' | 'KC' | 'CH' | 'CC' | 'FS' | 'FO' | 'KN' | 'SC' | 'SV' | 'EP';
export interface PitchDef {
  id: PitchId; name: string; color: string; group: 'fast' | 'break' | 'off';
  /** Fraction of the pitcher's top fastball velocity. */
  velo: number;
  /** Induced vertical break and arm-side run, in inches, for an average version of the pitch. */
  ivb: number; hb: number; spin: number;
  /** Release difficulty multiplier (1 = four-seam). */
  diff: number; stamina: number;
  /** Swing-and-miss, and ground-ball tendencies. */
  whiff: number; gb: number;
  /** Analog release direction in degrees: 0 = straight up, + = toward the pitcher's glove side. */
  gesture: number; learnWeeks: number; blurb: string;
}
const P = (id: PitchId, name: string, color: string, group: PitchDef['group'], velo: number, ivb: number, hb: number, spin: number, diff: number, stamina: number, whiff: number, gb: number, gesture: number, learnWeeks: number, blurb: string): PitchDef =>
  ({ id, name, color, group, velo, ivb, hb, spin, diff, stamina, whiff, gb, gesture, learnWeeks, blurb });
export const PITCHES: Record<PitchId, PitchDef> = {
  FF: P('FF', 'Four-Seam', '#e5484d', 'fast', 1, 16, 7, 2300, 1, 1, 0.0, -0.1, 0, 8, 'Straightest and hardest. Lives at the top of the zone.'),
  FT: P('FT', 'Two-Seam', '#f2704f', 'fast', 0.985, 11, 14, 2200, 1.04, 1, -0.06, 0.12, -18, 10, 'Runs in on same-side hitters.'),
  SI: P('SI', 'Sinker', '#f5933b', 'fast', 0.98, 6, 15, 2150, 1.06, 1, -0.1, 0.32, -30, 12, 'Heavy and low. Trades strikeouts for ground balls.'),
  FC: P('FC', 'Cutter', '#c2654a', 'fast', 0.95, 9, -2.5, 2400, 1.08, 1.02, 0.04, 0.03, 16, 14, 'Late glove-side cut that misses barrels.'),
  SL: P('SL', 'Slider', '#e8c547', 'break', 0.905, 2, -5, 2450, 1.14, 1.08, 0.2, 0.04, 40, 16, 'Fastball look, then it is gone.'),
  SW: P('SW', 'Sweeper', '#d9b33a', 'break', 0.875, 1.5, -15, 2600, 1.2, 1.1, 0.17, -0.06, 62, 18, 'Huge sideways break. Backs up if you miss.'),
  CU: P('CU', 'Curveball', '#3fa7d6', 'break', 0.835, -11, -8, 2600, 1.2, 1.08, 0.12, 0.12, 130, 18, 'Big drop that changes the hitter’s eye level.'),
  KC: P('KC', 'Knuckle Curve', '#2f7fbf', 'break', 0.86, -10, -5, 2500, 1.26, 1.08, 0.18, 0.14, 150, 22, 'Sharper than a curve and harder to land.'),
  CH: P('CH', 'Changeup', '#39b385', 'off', 0.9, 7, 13, 1750, 1.1, 0.95, 0.13, 0.1, 180, 14, 'Fastball arm, no fastball.'),
  CC: P('CC', 'Circle Change', '#2c9a83', 'off', 0.885, 4, 15.5, 1700, 1.16, 0.95, 0.15, 0.18, 205, 18, 'Fades and dies. Best against opposite-side bats.'),
  FS: P('FS', 'Splitter', '#4cc2b4', 'off', 0.915, 2.5, 10, 1450, 1.24, 1.2, 0.24, 0.2, 168, 22, 'Falls off the table. Hard on the arm.'),
  FO: P('FO', 'Forkball', '#5bbcd1', 'off', 0.87, -1.5, 7, 1150, 1.34, 1.25, 0.24, 0.2, 192, 26, 'Tumbles late. Very hard to command.'),
  KN: P('KN', 'Knuckleball', '#b58be0', 'off', 0.75, 4, 0, 150, 1.38, 0.55, 0.14, 0.02, 90, 34, 'Nobody knows where it is going, including you.'),
  SC: P('SC', 'Screwball', '#9d7be0', 'break', 0.85, -3, 15, 2100, 1.38, 1.3, 0.16, 0.12, -120, 28, 'Breaks the wrong way. Punishes the elbow.'),
  SV: P('SV', 'Slurve', '#7f9ae6', 'break', 0.85, -4, -12.5, 2500, 1.16, 1.06, 0.11, 0.06, 95, 14, 'Between a slider and a curve.'),
  EP: P('EP', 'Eephus', '#d58ab8', 'off', 0.6, -2, 0, 1100, 1.12, 0.3, -0.05, -0.1, 270, 6, 'A lob. Funny once a night.'),
};
export const PITCH_IDS = Object.keys(PITCHES) as PitchId[];
