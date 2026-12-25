/** Small deterministic RNG (sfc32). State is a plain array so it can be saved. */
export class Rng {
  s: number[];
  constructor(seed: number | string | number[]) {
    if (Array.isArray(seed)) { this.s = seed.slice(); return; }
    const h = typeof seed === 'number' ? seed >>> 0 : hash(seed);
    this.s = [h, h ^ 0x9e3779b9, Math.imul(h, 0x85ebca6b) >>> 0, 1];
    for (let i = 0; i < 12; i++) this.next();
  }
  next(): number {
    const s = this.s; const t = (((s[0] + s[1]) | 0) + s[3]) | 0; s[3] = (s[3] + 1) | 0;
    s[0] = s[1] ^ (s[1] >>> 9); s[1] = (s[2] + (s[2] << 3)) | 0; s[2] = ((s[2] << 21) | (s[2] >>> 11)); s[2] = (s[2] + t) | 0;
    return (t >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return a + Math.floor(this.next() * (b - a + 1)); }
  chance(p: number) { return this.next() < p; }
  gauss(mu = 0, sd = 1) {
    let u = this.next(); if (u < 1e-12) u = 1e-12;
    return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307 * this.next());
  }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]; }
  shuffle<T>(a: T[]): T[] { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  weighted<T>(a: readonly T[], w: (t: T) => number): T {
    let s = 0; for (const x of a) s += Math.max(0, w(x)); let r = this.next() * s;
    for (const x of a) { r -= Math.max(0, w(x)); if (r <= 0) return x; } return a[a.length - 1];
  }
}
export function hash(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
