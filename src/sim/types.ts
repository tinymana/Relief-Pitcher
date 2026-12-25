import type { PitchId } from './pitches';
export type Hand = 'L' | 'R';
export interface Batter {
  id: number; name: string; num: number; bats: Hand | 'S'; pos: string;
  con: number; pow: number; eye: number; chase: number; react: number; speed: number; field: number; clutch: number;
  /** Rating points gained (+) or lost (-) against left-handed pitching. */
  vsL: number; likes: 'fast' | 'break' | 'off'; hot: number[]; // 3x3, -1..1, row 0 = top, col 0 = first-base side
  height: number; avg?: number; hr?: number; rbi?: number; ops?: number;
}
export interface Arsenal { id: PitchId; r: number }
export interface Pitcher {
  id: number; name: string; num: number; throws: Hand; slot: 'over' | 'threeq' | 'side' | 'sub';
  velo: number; // top fastball, mph
  control: number; stuff: number; stamina: number; composure: number; arsenal: Arsenal[]; height: number;
}
export interface FastPitcher { id: number; name: string; num: number; throws: Hand; stuff: number; control: number; stamina: number; gb: number }
export type Level = 'JV' | 'HS' | 'JC' | 'COL' | 'SUM' | 'R' | 'A' | 'A+' | 'AA' | 'AAA' | 'MLB';
export type Difficulty = 0 | 1 | 2 | 3 | 4 | 5;
export const DIFFS = ['Rookie', 'Amateur', 'Varsity', 'All-Star', 'Professional', 'Legend'] as const;
