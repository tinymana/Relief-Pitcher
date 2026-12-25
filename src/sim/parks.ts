import { hash, Rng } from './rng';
import type { Park } from './physics';
import type { Level } from './types';
export type ParkStyle = 'hs' | 'college' | 'minor' | 'major';
export interface ParkFull extends Park { style: ParkStyle; seed: number; roof: boolean; skyline: number; cap: number; tiers: number }
/** dims run right-field line, right-centre, centre, left-centre, left-field line (feet). */
export function makePark(name: string, level: Level): ParkFull {
  const r = new Rng('park:' + name), style: ParkStyle = level === 'HS' || level === 'JV' ? 'hs' : level === 'COL' || level === 'JC' || level === 'SUM' ? 'college' : level === 'MLB' ? 'major' : 'minor';
  const b = { hs: [312, 350, 378, 352, 315], college: [326, 368, 398, 370, 328], minor: [326, 372, 401, 374, 328], major: [329, 376, 403, 378, 331] }[style], v = { hs: 9, college: 8, minor: 11, major: 14 }[style];
  const dims = b.map((d) => Math.round(d + r.gauss(0, v))); const wall = dims.map((d, i) => (style === 'hs' ? 6 : 8) + (style === 'major' && d < b[i] - 10 ? Math.min(24, (b[i] - 10 - d) * 1.3 + 6) : 0));
  const cap = { hs: r.int(150, 600), college: r.int(1800, 9000), minor: r.int(3500, 12000), major: r.int(34000, 50000) }[style];
  return { name, dims, wall, foul: r.range(11, 17), air: style === 'major' && r.chance(0.07) ? 0.86 : r.range(0.97, 1.03), style, seed: hash(name), roof: style === 'major' && r.chance(0.25), skyline: style === 'major' ? r.range(0.4, 1) : style === 'minor' ? r.range(0, 0.25) : 0, cap, tiers: style === 'major' ? 3 : style === 'hs' ? 0 : 1 };
}
export type Sky = 'day' | 'sunset' | 'night' | 'cloudy' | 'rain';
export interface Weather { sky: Sky; tempF: number; wind: [number, number]; mph: number; wet: number; label: string }
export function makeWeather(r: Rng, style: ParkStyle, roof = false): Weather {
  const sky = r.weighted<Sky>(['day', 'sunset', 'night', 'cloudy', 'rain'], (s) => (style === 'hs' ? { day: 5, sunset: 2.5, night: 0.4, cloudy: 2, rain: 0.4 } : { day: 2, sunset: 2.6, night: 4.5, cloudy: 1.1, rain: 0.5 })[s]);
  const mph = roof ? 0 : Math.max(0, r.gauss(6, 4.2)), a = r.range(0, 6.28); const wind: [number, number] = [Math.cos(a) * mph * 0.447, Math.sin(a) * mph * 0.447]; const tempF = Math.round(r.gauss(style === 'hs' ? 66 : 73, 9));
  const dir = Math.abs(wind[1]) > Math.abs(wind[0]) ? (wind[1] > 0 ? 'out to center' : 'in from center') : wind[0] > 0 ? 'toward left' : 'toward right'; return { sky, tempF, wind, mph, wet: sky === 'rain' ? 0.6 : 0, label: roof ? 'Roof closed' : mph < 1.5 ? 'Calm' : `${Math.round(mph)} mph ${dir}` };
}
