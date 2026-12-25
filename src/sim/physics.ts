// World frame (metres): origin at the rear point of home plate, +z toward the mound and centre field,
// +y up, +x toward third base (the pitcher's right when facing home).
import type { Rng } from './rng';
export const IN = 0.0254, FT = 0.3048, MPH = 0.44704, G = 9.81;
export const BASE = 90 * FT, MOUND = 60.5 * FT, PLATE_Z = 0.22;
export const HALF_ZONE = 0.2159 + 0.0366;
const K_DRAG = 0.0060;

export interface PitchFlight { path: Float32Array; dt: number; n: number; t: number; px: number; py: number; plateMph: number }
export interface Spin { ivb: number; hb: number; flutter?: [number, number, number, number] }

function accel(vx: number, vy: number, vz: number, s: Spin, k: number, t: number, wind: number, out: number[]) {
  const v = Math.sqrt(vx * vx + vy * vy + vz * vz), v2 = v * v;
  // Magnus force scaled so an average flight produces the listed break, whatever the speed.
  const L = 16.6, mx = (2 * s.hb * IN) / (L * L), my = (2 * s.ivb * IN) / (L * L);
  out[0] = -k * v * vx + mx * v2; out[1] = -G - k * v * vy + my * v2; out[2] = -k * v * vz + wind * 0.02;
  if (s.flutter) { const f = s.flutter; out[0] += 9 * Math.sin(f[0] + t * f[1]); out[1] += 6 * Math.sin(f[2] + t * f[3]); }
}
/** Integrates a pitch from the hand to the plate. Returns the real flight, never a canned curve. */
export function flyPitch(rel: [number, number, number], vel: [number, number, number], s: Spin, air = 1, wind = 0, keep = true): PitchFlight {
  const dt = keep ? 1 / 240 : 1 / 80, a = [0, 0, 0]; let [x, y, z] = rel, [vx, vy, vz] = vel; const path: number[] = keep ? [x, y, z] : []; let t = 0, n = 1, px = x, py = y, pt = 0, got = false, pv = 0;
  const k = K_DRAG * air;
  for (let i = 0; i < 2400; i++) {
    accel(vx, vy, vz, s, k, t, wind, a); const hx = vx + a[0] * dt * 0.5, hy = vy + a[1] * dt * 0.5, hz = vz + a[2] * dt * 0.5;
    accel(hx, hy, hz, s, k, t + dt / 2, wind, a); const nx = x + hx * dt, nz = z + hz * dt; let ny = y + hy * dt; vx += a[0] * dt; vy += a[1] * dt; vz += a[2] * dt;
    if (!got && nz <= PLATE_Z) { const f = (z - PLATE_Z) / (z - nz); px = x + (nx - x) * f; py = y + (ny - y) * f; pt = t + dt * f; pv = Math.hypot(vx, vy, vz) / MPH; got = true; }
    if (ny < 0.037 && vy < 0) { ny = 0.037; vy *= -0.38; vx *= 0.7; vz *= 0.7; }
    x = nx; y = ny; z = nz; t += dt; if (keep) { path.push(x, y, z); n++; }
    if (got && (!keep || z < -0.75)) break; if (z > 30) break;
  }
  return { path: new Float32Array(path), dt, n, t: pt, px, py, plateMph: pv };
}
/** Finds the release direction that carries a pitch to (tx, ty) at the plate. */
export function aimPitch(rel: [number, number, number], mph: number, s: Spin, tx: number, ty: number, air = 1, wind = 0): [number, number, number] {
  const v = mph * MPH, dz = rel[2] - PLATE_Z; let ax = (tx - rel[0]) / dz, ay = (ty - rel[1]) / dz + 0.03;
  const mk = (): [number, number, number] => { const l = Math.sqrt(ax * ax + ay * ay + 1); return [(v * ax) / l, (v * ay) / l, -v / l]; };
  for (let i = 0; i < 5; i++) { const f = flyPitch(rel, mk(), s, air, wind, false); ax += (tx - f.px) / dz; ay += (ty - f.py) / dz; }
  return mk();
}

export interface Park { name: string; dims: number[]; wall: number[]; foul: number; air: number }
/** Fence distance (m) at a spray angle in degrees, -45 = right-field line, +45 = left-field line. */
export function fence(p: Park, deg: number): number { return interp(p.dims, deg) * FT; }
export function wallH(p: Park, deg: number): number { return interp(p.wall, deg) * FT; }
function interp(d: number[], deg: number) { const f = Math.max(0, Math.min(3.9999, ((deg + 45) / 90) * 4)), i = Math.floor(f), t = f - i, s = t * t * (3 - 2 * t); return d[i] * (1 - s) + d[i + 1] * s; }

export interface BallPath { p: Float32Array; dt: number; n: number; land: number; wallHit: number; hr: boolean; foul: boolean; dist: number; apex: number }
/** Batted-ball flight: drag, backspin lift, wind, bounces, roll and the outfield wall. spray in degrees (+ = left field). */
export function flyBall(ev: number, la: number, spray: number, h: number, park: Park, wind: [number, number], rng?: Rng, wet = 0): BallPath {
  const dt = 1 / 60, r = Math.PI / 180, v = ev * MPH; let vx = v * Math.cos(la * r) * Math.sin(spray * r), vy = v * Math.sin(la * r), vz = v * Math.cos(la * r) * Math.cos(spray * r);
  let x = 0, y = h, z = 0.5, land = -1, wallHit = -1, hr = false, foul = false, apex = h, dist = 0, roll = false; const out: number[] = [x, y, z];
  const back = Math.max(-0.6, Math.min(1, la / 26)), side = (spray / 45) * 0.35; const kd = 0.0054 * park.air; let bounce = 0;
  for (let i = 1; i < 720; i++) {
    const rx = vx - wind[0] * (y > 3 ? 1 : 0.4), rz = vz - wind[1] * (y > 3 ? 1 : 0.4), s = Math.sqrt(rx * rx + vy * vy + rz * rz);
    if (!roll) {
      const lift = 0.00165 * park.air * s * back, hs = Math.sqrt(rx * rx + rz * rz) || 1; // Magnus lift perpendicular to travel
      vx += (-kd * s * rx - (lift * vy * rx) / hs + 0.0009 * s * side * rz) * dt; vz += (-kd * s * rz - (lift * vy * rz) / hs - 0.0009 * s * side * rx) * dt; vy += (-G - kd * s * vy + lift * hs) * dt;
    } else { const hs = Math.hypot(vx, vz), dec = (2.4 + wet * 1.6 + hs * 0.13) * dt, f = hs > dec ? (hs - dec) / hs : 0; vx *= f; vz *= f; }
    x += vx * dt; y += vy * dt; z += vz * dt; if (y > apex) apex = y;
    const d = Math.hypot(x, z), ang = Math.atan2(x, z) / r;
    if (y <= 0.037 && !roll) {
      if (land < 0) { land = i; dist = d; foul = Math.abs(ang) > 45.0 || z < 0; }
      y = 0.037; bounce++; vy = -vy * (0.42 - wet * 0.12) + (rng && bounce < 4 ? rng.gauss(0, 0.12) : 0); const f = bounce === 1 ? 0.78 : 0.86; vx *= f; vz *= f; if (Math.abs(vy) < 0.7) { roll = true; vy = 0; }
    }
    if (Math.abs(ang) <= 45.0 && wallHit < 0 && !hr) {
      const F = fence(park, ang);
      if (d >= F) {
        if (land < 0 && y > wallH(park, ang)) { hr = true; }
        else if (y > wallH(park, ang)) { out.push(x, y, z); wallHit = i; vx = vy = vz = 0; roll = true; if (land < 0) { land = i; dist = d; } } // over on a bounce: ground-rule double
        else { wallHit = i; const nx = x / d, nz = z / d, vn = vx * nx + vz * nz; vx = (vx - 1.45 * vn * nx) * 0.7; vz = (vz - 1.45 * vn * nz) * 0.7; x = nx * (F - 0.05); z = nz * (F - 0.05); if (land < 0) { land = i; dist = d; } }
      }
    } else if (Math.abs(ang) > 45 && d > 140) { out.push(x, y, z); break; }
    if (hr && land < 0 && d > 150 && y < 5) { land = i; dist = d; out.push(x, y, z); break; }
    out.push(x, y, z); if (roll && vx === 0 && vz === 0) break; if (foul && i > land + 90) break;
  }
  if (land < 0) { land = out.length / 3 - 1; dist = Math.hypot(x, z); foul = Math.abs(Math.atan2(x, z) / r) > 45; }
  return { p: new Float32Array(out), dt, n: out.length / 3, land, wallHit, hr: hr && !foul, foul, dist, apex };
}
