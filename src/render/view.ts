// The live 3D game: players, ball, cameras and replays. It performs what the simulation decided and
// never decides anything itself.
import * as THREE from 'three';
import { Athlete, CLIPS, Look, Pose, pose, sample, STANDS, V3 } from './athlete';
import { MOUND_H, Quality, Stadium } from './stadium';
import { HALF_ZONE, MOUND } from '../sim/physics';
import { BASES, POS, positions, Move, XZ } from '../sim/fielding'; import { Leg, bobble, planPlay } from './plan';
import type { StepResult } from '../sim/appearance';
import type { Batter, Hand, Pitcher } from '../sim/types';
import type { ParkFull, Weather } from '../sim/parks';
import type { TeamView } from '../career/world';
import { zoneOf } from '../sim/batter';
import { hash } from '../sim/rng';

export type CamName = 'broadcast' | 'behind' | 'catcher' | 'side' | 'bullpen';
export const CAM_LABEL: Record<CamName, string> = { broadcast: 'Center field', behind: 'Behind the mound', catcher: 'Catcher', side: 'Side', bullpen: 'High' };
const SKINS = ['#f0c6a4', '#dba57f', '#c68a62', '#a06a45', '#7a4a2e', '#543322']; const HAIRS = ['#1a120d', '#33211a', '#5a3a22', '#8a6236', '#2a2a2c', '#b08a4e'];
export interface HeroLook { skin: number; hair: number; beard: number; eyeBlack: boolean; glove: string; sleeves: string; weight: number; delivery?: 'classic' | 'compact' | 'highkick' }
const SW: [number, number, number, number][] = [[0, .12, .93, -.34], [45, .12, .93, -.34], [60, .2, .86, -.47], [68, .05, .74, -.67], [72, -.38, .3, -.87], [75, -.8, -.02, -.6], [78, -1, -.12, .06], [82, -.6, -.02, .8], [87, .3, .22, .93], [94, .92, .36, .1], [104, .72, .34, -.6], [120, .35, .1, -.93], [178, .2, -.3, -.93]];
const batDir = (f: number, out: THREE.Vector3) => { let i = 0; while (i < SW.length - 2 && f > SW[i + 1][0]) i++; const a = SW[i], b = SW[i + 1], t = Math.max(0, Math.min(1, (f - a[0]) / (b[0] - a[0]))); return out.set(a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t).normalize(); };
export const SWING_CONTACT = 78; const smooth = (t: number) => t * t * (3 - 2 * t); const cl = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

interface Actor { a: Athlete; home: THREE.Vector3; yaw: number; hand: Hand; cur: Pose; from: Pose; blend: number; mode: string; t: number; legs?: Leg[]; taken?: boolean; base: Pose; phase: number; }
interface Run { ac: Actor; pts: THREE.Vector3[]; t0: number; t1: number; out: boolean; slide: boolean }
export interface Anim { step: StepResult; t: number; released: boolean; crossed: boolean; done: boolean; dur: number; playT: number }

export class GameView {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(20, 1, 0.1, 1600); stadium: Stadium | null = null; ball: THREE.Mesh; private shadowBlob: THREE.Mesh; private trail: THREE.Line; private trailPts: THREE.Vector3[] = [];
  pitcher!: Actor; catcher!: Actor; ump!: Actor; fielders: Actor[] = []; batter!: Actor; runners: (Actor | null)[] = [null, null, null]; private tmp = new Pose(); private poses: Record<string, Pose> = {}; private ps!: Pitcher; private bat!: Batter; batSide: Hand = 'R'; private looks!: { d: TeamView; o: TeamView };
  private cn: CamName = 'broadcast'; get camName() { return this.cn; } set camName(c: CamName) { this.cn = c; this.camCut = true; } windup = -1; windT = 0; releaseAt = 1.25; speed = 1; anim: Anim | null = null; ballPos = V3(0, 0, 0); private ballVis = 'hand' as 'hand' | 'air' | 'none'; private camPos = V3(0, 5, 60); private camLook = V3(0, 1, 0); private camFov = 12; private camCut = true; private runs: Run[] = []; cheer = 0.1; showTrail = true; shake = 0; shakeOn = true; cinematic = true; private time = 0; target = V3(0, 0.8, 0); private glove = V3(0.05, 0.62, -0.7); replay: { t: number; step: StepResult; dur: number } | null = null; private puffs: { m: THREE.Mesh; v: THREE.Vector3; l: number }[] = []; private puffGeo = new THREE.IcosahedronGeometry(0.05, 0); onEvent: (e: string, d?: any) => void = () => {}; private intro = 0; private react = '';
  constructor(canvas: HTMLCanvasElement, public q: Quality) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.shadowMap.enabled = q.shadow > 0; this.r.shadowMap.type = THREE.PCFShadowMap;
    const tex = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d')!; x.fillStyle = '#f4f1e8'; x.fillRect(0, 0, 128, 64); x.strokeStyle = '#b3202a'; x.lineWidth = 3; for (const o of [0, 64]) { x.beginPath(); for (let i = 0; i <= 64; i++) x.lineTo(o + i, 32 + Math.sin((i / 64) * 6.283) * 18); x.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.0366, 16, 12), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: '#fff', emissiveIntensity: 0.14, emissiveMap: tex })); this.ball.castShadow = true; this.scene.add(this.ball);
    this.shadowBlob = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false })); this.shadowBlob.rotation.x = -Math.PI / 2; this.scene.add(this.shadowBlob);
    this.trail = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(180 * 3), 3)), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 })); this.trail.frustumCulled = false; this.scene.add(this.trail);
  }
  resize(w: number, h: number) { this.r.setPixelRatio(Math.min(devicePixelRatio, this.q.px)); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.camCut = true; }
  get portrait() { return this.cam.aspect < 0.8; }

  private look(id: number, v: TeamView, home: boolean, num: number, name: string, h = 1.86): Look { const k = hash('look' + id), dark = lum(v.c1) < 0.35; return { skin: SKINS[k % 6], hair: HAIRS[(k >>> 4) % 5], beard: [0, 0.25, 0.55, 0.85][(k >>> 8) % 4], eyeBlack: (k >>> 11) % 4 === 0, jersey: home ? '#ecebe6' : '#a9adb3', pants: home ? '#e9e8e3' : '#a4a8ae', trim: dark ? v.c1 : '#1a2233', accent: v.c2, cap: v.c1, brim: (hash(v.name) & 1) ? v.c2 : v.c1, under: v.c1, shoe: '#17181c', belt: '#17181c', leather: ['#4a2c1a', '#6b3d1e', '#2a1b14', '#7d5128'][(k >>> 13) % 4], pinstripe: home && hash(v.name) % 3 === 0 ? 0.85 : 0, number: num, name: name.split(' ').slice(-1)[0], word: v.name, height: h, bulk: 0.96 + ((k >>> 16) % 9) * 0.012 }; }
  private actor(a: Athlete, x: number, z: number, yaw: number, hand: Hand, base: Pose, y = 0): Actor { a.root.position.set(x, y, z); a.root.rotation.y = yaw; this.scene.add(a.root); a.apply(base); return { a, home: V3(x, y, z), yaw, hand, cur: new Pose().copy(base), from: new Pose().copy(base), blend: 1, mode: 'idle', t: Math.random() * 3, base, phase: Math.random() * 6 }; }
  private P(n: string, hand: Hand): Pose { return this.poses[n + hand]; }

  setup(park: ParkFull, w: Weather, def: TeamView, off: TeamView, homeIsDef: boolean, p: Pitcher, hero: HeroLook | null, att: number) {
    this.clear(); const home = homeIsDef ? def : off; const base = import.meta.env.BASE_URL; void base; this.stadium = new Stadium(park, w, [home.c1, home.c2], this.q, att, home.name); this.scene.add(this.stadium.root); const m = this.stadium.mood; this.scene.fog = new THREE.Fog(m.fog, w.sky === 'rain' ? 60 : 130, w.sky === 'rain' ? 420 : 950); this.r.toneMappingExposure = m.exp; this.looks = { d: def, o: off }; this.ps = p; this.deliv = hero?.delivery ?? 'classic';
    const env = new THREE.Scene(); env.background = new THREE.Color(m.mid).multiplyScalar(0.8); const pm = new THREE.PMREMGenerator(this.r); this.scene.environment = pm.fromScene(env).texture; this.scene.environmentIntensity = 0.5; pm.dispose();
    const pl = this.look(p.id, def, homeIsDef, p.num, p.name, p.height); if (hero) Object.assign(pl, { skin: SKINS[hero.skin], hair: HAIRS[hero.hair], beard: hero.beard, eyeBlack: hero.eyeBlack, leather: hero.glove, under: hero.sleeves === 'team' ? pl.under : hero.sleeves, bulk: 0.94 + (hero.weight - 75) * 0.0022 }); const pa = new Athlete(pl, 0).wear('cap', p.throws === 'R' ? 'gloveL' : 'gloveR');
    if (!this.poses.catchR) for (const [k, s] of Object.entries(STANDS)) { const x = pose(pa, s); this.poses[k + 'R'] = x; this.poses[k + 'L'] = new Pose().copy(x).mirror(); }
    const idle = sample(CLIPS.pitch, 0, new Pose()); if (p.throws === 'L') idle.mirror(); this.pitcher = this.actor(pa, 0, MOUND - 0.12, Math.PI, p.throws, idle, MOUND_H);
    const nm = (i: number) => def.lineup.find((b) => b.pos === POS[i]) ?? def.lineup[i % 9]; const c = nm(1); this.catcher = this.actor(new Athlete(this.look(c.id, def, homeIsDef, c.num, c.name, 1.83), 0).wear('mask', 'mittL', 'chestpad', 'shinL', 'shinR'), 0, -1.35, 0, 'R', this.P('catch', 'R'));
    const ul = this.look(99, def, true, 0, '', 1.84); Object.assign(ul, { jersey: '#20262e', pants: '#4c5158', cap: '#11151a', brim: '#11151a', under: '#20262e', word: '', number: '', trim: '#20262e', accent: '#20262e', pinstripe: 0, bulk: 1.08 }); this.ump = this.actor(new Athlete(ul, 1).wear('mask'), 0.34, -2.35, 0, 'R', this.P('ump', 'R'));
    const pos = positions(park, false, 'R'); for (let i = 2; i < 9; i++) { const b = nm(i), lh = i === 2 && b.id % 3 === 0; const x = pos[i]; this.fielders.push(this.actor(new Athlete(this.look(b.id, def, homeIsDef, b.num, b.name, b.height), i < 6 ? 1 : 2).wear('cap', lh ? 'gloveR' : 'gloveL'), x[0], x[1], Math.atan2(-x[0], -x[1]), lh ? 'L' : 'R', this.P('ready', lh ? 'L' : 'R'))); }
    this.camCut = true; this.home = homeIsDef;
  }
  private home = true;
  setBatter(b: Batter, side: Hand) {
    if (this.bat === b && this.batSide === side && this.batter) { this.resetBatter(); return; } if (this.batter) this.drop(this.batter); this.bat = b; this.batSide = side; const l = this.look(b.id, this.looks.o, !this.home, b.num, b.name, b.height); const a = new Athlete(l, 0, (hash('bg' + b.id) & 1) ? this.looks.o.c2 : '#e8e6e0').wear(side === 'R' ? 'helmetL' : 'helmetR', 'bat'); this.batter = this.actor(a, side === 'R' ? 1.0 : -1.0, -0.1, 0, side, this.swingPose(10, side)); this.resetBatter();
  }
  private swingPose(f: number, s: Hand): Pose { const p = sample(CLIPS.swing, f, new Pose()); return s === 'L' ? p.mirror() : p; }
  private resetBatter() { const b = this.batter; b.mode = 'stance'; b.a.root.position.copy(b.home); b.a.root.rotation.y = 0; b.a.root.visible = true; if (b.a.bat) b.a.bat.visible = true; b.blend = 1; }
  setRunners(on: ({ id: number; name: string; speed: number } | null)[]) {
    for (let i = 0; i < 3; i++) { const r = this.runners[i], w = on[i]; if (r) { this.drop(r); this.runners[i] = null; } if (w) { const l = this.look(w.id, this.looks.o, !this.home, Math.abs(w.id) % 60, w.name); const n = BASES[i + 2] ?? BASES[0], b = BASES[i + 1], d = V3(n[0] - b[0], 0, n[1] - b[1]).normalize(); const x = b[0] + d.x * 3.1, z = b[1] + d.z * 3.1; this.runners[i] = this.actor(new Athlete(l, i === 1 ? 1 : 2).wear('helmetL'), x, z, Math.atan2(-x, 12 - z), 'R', this.P('lead', 'R')); } }
  }
  private drop(x: Actor) { this.scene.remove(x.a.root); x.a.dispose(); }
  clear() { if (this.stadium) { this.scene.remove(this.stadium.root); this.stadium.dispose(); this.stadium = null; } [this.pitcher, this.catcher, this.ump, this.batter, ...this.fielders, ...this.runners].forEach((x) => x && this.drop(x)); this.fielders = []; this.runners = [null, null, null]; (this as any).batter = undefined; (this as any).bat = undefined; this.anim = null; this.replay = null; this.windup = -1; this.runs = []; }

  // ---- play control ---------------------------------------------------------------------------
  startWindup(secs = 1.25) { this.windup = 0; this.releaseAt = secs; this.trailPts = []; this.react = ''; }
  /** 0..1 progress to the release point; can pass 1 if the player is late. */
  get windProgress() { return this.windup < 0 ? 0 : this.windup / this.releaseAt; }
  playStep(step: StepResult) { const o = step.out, play = o.play; const pl = play && o.result !== 'foul' ? play.dur : play ? 1.7 : 0; this.anim = { step, t: 0, released: false, crossed: false, done: false, dur: (o.flight?.t ?? 0.45) + (play ? pl + 0.35 : 0.75), playT: -1 }; this.runs = []; this.clearLegs(); }
  private clearLegs() { for (const f of [this.pitcher, this.catcher, ...this.fielders]) if (f) { f.legs = undefined; f.taken = false; } }
  private who(i: number): Actor { return i === 0 ? this.pitcher : i === 1 ? this.catcher : this.fielders[i - 2]; }
  startReplay(step: StepResult) { if (!step.out.flight) return; this.replay = { t: -0.35, step, dur: 0.5 + step.out.flight.t * 3.4 + (step.out.play ? 1.6 : 0.6) }; this.camCut = true; }
  stopReplay() { this.replay = null; this.camCut = true; }
  resetField(on: GameOn, dp: boolean, side: Hand) { this.clearLegs(); this.anim = null; this.windup = -1; this.runs = []; this.ballVis = 'hand'; const pos = positions(this.stadium!.park, dp, side); this.fielders.forEach((f, i) => { const x = pos[i + 2]; f.home.set(x[0], 0, x[1]); f.a.root.position.copy(f.home); f.yaw = Math.atan2(-x[0], -x[1]); f.a.root.rotation.y = f.yaw; f.mode = 'idle'; f.base = this.P('ready', f.hand); f.blend = 1; }); this.pitcher.a.root.position.copy(this.pitcher.home); this.pitcher.a.root.rotation.y = Math.PI; this.pitcher.mode = 'idle'; this.catcher.mode = 'idle'; this.catcher.a.root.position.copy(this.catcher.home); this.catcher.a.root.rotation.y = 0; this.ump.mode = 'idle'; this.setRunners(on); this.trailPts = []; this.camCut = true; }
  celebrate(good: boolean) { this.react = good ? 'fist' : 'slump'; this.pitcher.mode = 'react'; this.pitcher.from.copy(this.pitcher.cur); this.pitcher.blend = 0; }
  establish(sec: number) { this.intro = this.cinematic ? sec : 0; this.camCut = true; }
  get introing() { return this.intro > 0; } skipIntro() { this.intro = 0; this.camCut = true; }

  /** Screen-space rectangle of the strike zone and helpers for the 2D overlay. */
  project(x: number, y: number, z = 0.43): [number, number] { const v = V3(x, y, z).project(this.cam); const e = this.r.domElement; return [(v.x * 0.5 + 0.5) * e.clientWidth, (-v.y * 0.5 + 0.5) * e.clientHeight]; }
  unproject(sx: number, sy: number, z = 0.43): [number, number] { const e = this.r.domElement, v = V3((sx / e.clientWidth) * 2 - 1, -(sy / e.clientHeight) * 2 + 1, 0.5).unproject(this.cam), d = v.sub(this.cam.position), t = (z - this.cam.position.z) / d.z; return [this.cam.position.x + d.x * t, this.cam.position.y + d.y * t]; }

  private bezier(a: THREE.Vector3, b: THREE.Vector3, t: number, h: number, out: THREE.Vector3) { return out.lerpVectors(a, b, t).add(V3(0, 4 * h * t * (1 - t), 0)); }
  private puff(p: THREE.Vector3, n: number, c = '#b07a52', s = 1) { for (let i = 0; i < n; i++) { const m = new THREE.Mesh(this.puffGeo, new THREE.MeshStandardMaterial({ color: c, transparent: true, opacity: 0.7, roughness: 1 })); m.position.copy(p); this.scene.add(m); this.puffs.push({ m, v: V3((Math.random() - 0.5) * 2 * s, Math.random() * 1.8 * s, (Math.random() - 0.5) * 2 * s), l: 0.6 }); } }

  // ---- frame ------------------------------------------------------------------------------------
  update(dtReal: number) {
    if (!this.stadium) return; dtReal = Math.max(0, dtReal); const dt = Math.min(0.05, dtReal) * this.speed; this.time += dt; if (this.intro > 0) this.intro -= dtReal; this.stadium.tick(dt, this.cheer);
    if (this.replay) { this.replay.t += dt * 0.32; this.runReplay(); if (this.replay && this.replay.t * 3 > this.replay.dur) { this.stopReplay(); this.onEvent('replayEnd'); } }
    else { if (this.windup >= 0) this.windup += dt; const up = this.anim && this.anim.playT >= 0; if (this.pitcher.legs && up && this.anim!.playT >= this.pitcher.legs[0].t0) this.animField(this.pitcher, dt); else this.animPitcher(dt); this.animBatter(dt); if (this.catcher.legs && up && this.anim!.playT >= this.catcher.legs[0].t0) this.animField(this.catcher, dt); else this.animCatcher(dt); this.animUmp(dt); if (this.anim) this.runAnim(dt); this.fielders.forEach((f) => this.animField(f, dt)); this.runners.forEach((r) => r && !this.runs.some((x) => x.ac === r) && this.idle(r, dt)); this.runs.forEach((x) => this.animRun(x, dt)); }
    this.placeBall(); for (const p of this.puffs) { p.l -= dt; p.v.y -= 4 * dt; p.m.position.addScaledVector(p.v, dt); p.m.scale.multiplyScalar(1 + dt * 3); (p.m.material as THREE.MeshStandardMaterial).opacity = Math.max(0, p.l); if (p.l <= 0) { this.scene.remove(p.m); (p.m.material as THREE.Material).dispose(); } } this.puffs = this.puffs.filter((p) => p.l > 0); this.camera(dtReal);
  }
  render() { this.r.render(this.scene, this.cam); }
  private idle(x: Actor, dt: number) { x.t += dt; const s = Math.sin(x.t * 1.6 + x.phase) * 0.006; this.tmp.copy(x.base); this.tmp.r[1] += s; this.tmp.r[0] += Math.sin(x.t * 0.8 + x.phase) * 0.012; this.mix(x, this.tmp, dt); }
  private mix(x: Actor, p: Pose, dt: number, sp = 5) { if (x.blend < 1) { x.blend = Math.min(1, x.blend + dt * sp); const k = smooth(x.blend); x.cur.copy(x.from).lerp(p, k); } else x.cur.copy(p); x.a.apply(x.cur); }
  private go(x: Actor, mode: string) { if (x.mode === mode) return; x.mode = mode; x.from.copy(x.cur); x.blend = 0; x.t = 0; }

  private slotTilt(k: number) { // sidearm and submarine deliveries tilt the trunk and drop the arm around release
    const s = this.ps.slot; if (s === 'threeq' || k <= 0) return; const sg = this.ps.throws === 'R' ? -1 : 1, amt = s === 'over' ? -0.14 : s === 'side' ? 0.56 : 0.95; const b = this.pitcher.a; const q = new THREE.Quaternion(); const rot = (n: string, x: number, z: number) => { q.setFromEuler(new THREE.Euler(x, 0, z)); b.bone(n).quaternion.premultiply(q); };
    rot('spine', s === 'sub' ? 0.28 * k : 0.08 * k, -sg * amt * 0.45 * k); rot('chest', s === 'sub' ? 0.18 * k : 0, -sg * amt * 0.35 * k); rot('uarm' + this.ps.throws, 0, -sg * amt * 0.55 * k); rot('neck', 0, sg * amt * 0.5 * k); if (s === 'sub') b.bones[0].position.y -= 0.12 * k;
  }
  private animPitcher(dt: number) {
    const x = this.pitcher, L = this.ps.throws === 'L'; if (x.mode === 'react') { x.t += dt; this.mix(x, this.P(this.react, x.hand), dt, 3); x.a.root.position.y = MOUND_H * 0.6; return; }
    if (this.windup < 0) { x.t += dt; sample(CLIPS.pitch, 6 + Math.sin(x.t * 1.1) * 5, this.tmp); if (L) this.tmp.mirror(); this.mix(x, this.tmp, dt, 4); x.a.root.position.copy(x.home); return; }
    const k = this.windup / this.releaseAt; let f = k < 1 ? 46 + (191 - 46) * (k < 0.55 ? k * 0.92 : 0.506 + (k - 0.55) * 1.0978) : 191 + (this.windup - this.releaseAt) * 120; f = Math.min(f, 326); if (x.mode !== 'pitch') { x.mode = 'pitch'; x.from.copy(x.cur); x.blend = 0; } sample(CLIPS.pitch, f, this.tmp); const r0 = CLIPS.pitch.r; this.tmp.r[2] -= r0[2 + 0] * 0; if (L) this.tmp.mirror(); this.mix(x, this.tmp, dt, 7); const st = this.tmp.r[2]; x.a.root.position.y = MOUND_H * (1 - cl((st - 0.35) / 1.5) * 0.5); this.kick(f); this.slotTilt(f < 130 ? 0 : f < 180 ? smooth((f - 130) / 50) : f < 215 ? 1 : cl(1 - (f - 215) / 60));
  }
  private deliv = 'classic';
  /** High kick lifts the lead knee; the compact delivery keeps it down. */
  private kick(f: number) { if (this.deliv === 'classic') return; const k = f < 60 || f > 150 ? 0 : Math.sin(((f - 60) / 90) * Math.PI) ** 2; if (!k) return; const s = this.ps.throws === 'R' ? 'L' : 'R', q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.deliv === 'highkick' ? -0.42 * k : 0.5 * k, 0, 0)); this.pitcher.a.bone('thigh' + s).quaternion.premultiply(q); if (this.deliv === 'compact') this.pitcher.a.bone('shin' + s).quaternion.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35 * k, 0, 0))); }
  private animBatter(dt: number) {
    const x = this.batter; if (!x) return; const A = this.anim, side = this.batSide; x.t += dt; if (x.mode === 'run' || x.mode === 'gone') return; let f = 24 + Math.sin(x.t * 1.7) * 9; let aimY = 1.1; const o = A?.step.out;
    if (this.windup > 0 && this.windProgress > 0.6) { const load = cl((this.windProgress - 0.6) / 0.5); f = f * (1 - load) + 52 * load; }
    if (A && o && o.flight) { const swings = o.swing.k === 'miss' || o.swing.k === 'foul' || o.swing.k === 'play'; const late = o.swing.k === 'miss' ? cl(o.swing.timing, -0.5, 0.5) * 0.09 : 0; const tc = o.flight.t - 0.018 + late; const lead = 0.2; if (swings && A.t > tc - lead) { f = A.t < tc ? 52 + (SWING_CONTACT - 52) * Math.pow((A.t - tc + lead) / lead, 1.25) : SWING_CONTACT + (A.t - tc) * 118; f = Math.min(f, 172); aimY = o.y; } else if (!swings && A.t > tc - 0.25) { f = 52 + 6 * cl((A.t - tc + 0.25) * 4) - 20 * cl((A.t - tc - 0.3) * 1.5); } }
    sample(CLIPS.swing, f, this.tmp); const dip = cl((1.05 - aimY) * 0.35, -0.06, 0.2) * cl((f - 60) / 14) * cl(1 - (f - 95) / 25); this.tmp.r[1] -= dip; if (side === 'L') this.tmp.mirror(); this.mix(x, this.tmp, dt, 6); if (dip > 0.02) { /* knees absorb the drop */ x.a.root.updateMatrixWorld(true); for (const s of ['L', 'R'] as const) { const ft = x.a.bone('foot' + s).getWorldPosition(V3(0, 0, 0)); ft.y += dip * 0.95; x.a.root.worldToLocal(ft); x.a.ik('leg', s, ft, V3(side === 'R' ? -0.8 : 0.8, 0, 0.4)); } }
    this.gripBat(x, f, aimY, side);
  }
  private gripBat(x: Actor, f: number, aimY: number, side: Hand) { const a = x.a, top = side, bot: Hand = side === 'R' ? 'L' : 'R', d = batDir(f, V3(0, 0, 0)); if (f > 66 && f < 92) { const k = cl(1 - Math.abs(f - SWING_CONTACT) / 14); d.y += (aimY - 1.12) * 0.95 * k; d.normalize(); } if (side === 'L') d.x *= -1; a.root.updateMatrixWorld(true); const h = a.palm(top, V3(0, 0, 0), 0.075, 0.03); a.root.worldToLocal(h); const b = a.bat!; b.quaternion.setFromUnitVectors(V3(0, 0, 1), d); b.position.copy(h).addScaledVector(d, -0.18); if (f < 112) { const t = b.position.clone().addScaledVector(d, 0.085); const pm = a.palm(bot, V3(0, 0, 0), 0.075, 0.03), hb = a.bone('hand' + bot).getWorldPosition(V3(0, 0, 0)); const off = hb.sub(pm); a.root.worldToLocal(pm.set(0, 0, 0).add(a.root.position)); t.add(off.multiplyScalar(1 / a.root.scale.y)); a.ik('arm', bot, t, V3(side === 'R' ? -0.3 : 0.3, -1, 0)); } }
  /** Where the ball crosses the front of the zone, in the world. */
  private animCatcher(dt: number) {
    const x = this.catcher; x.t += dt; if (x.mode === 'up') { this.mix(x, this.P('stand', 'R'), dt, 4); return; } this.tmp.copy(this.P('catch', 'R')); const A = this.anim, o = A?.step.out; const goal = V3(cl(this.target.x, -0.55, 0.55), cl(this.target.y - 0.05, 0.28, 1.35), -0.62); if (o && A!.t > o.flight!.t * 0.3) { const k = smooth(cl((A!.t / o.flight!.t - 0.3) / 0.65)); goal.lerp(V3(cl(o.x, -1, 1), cl(o.y - 0.05, 0.12, 1.9), -0.62), k); } this.glove.lerp(goal, 1 - Math.exp(-dt * 14));
    this.tmp.r[0] += this.glove.x * 0.45; this.tmp.r[1] += cl(this.glove.y - 0.9, 0, 0.7) * 0.55; this.mix(x, this.tmp, dt, 5); const g = this.glove.clone(); x.a.root.updateMatrixWorld(true); for (const s of ['L', 'R'] as const) { const sg = s === 'L' ? 1 : -1; x.a.ik('leg', s, V3(sg * 0.27, 0.134, 0.05), V3(sg * 0.75, 0.25, 0.7).normalize()); } const local = x.a.root.worldToLocal(g); local.z -= 0.11; local.y -= 0.06; x.a.root.updateMatrixWorld(true); x.a.ik('arm', 'L', local, V3(0.9, -0.4, 0)); x.a.aimHand('L', V3(0, local.y < 0.35 ? -0.7 : 0.75, 0.6), V3(0, 0, 1));
  }
  private animUmp(dt: number) { const x = this.ump; x.a.root.visible = this.cn !== 'catcher' && !this.replay; x.t += dt; const m = x.mode === 'strike' ? this.P('punch', 'R') : x.mode === 'safe' ? this.P('safe', 'R') : this.P('ump', 'R'); if (x.mode !== 'idle' && x.t > 1.3) this.go(x, 'idle'); this.tmp.copy(m); if (x.mode === 'idle') this.tmp.r[1] += Math.sin(x.t) * 0.006; this.mix(x, this.tmp, dt, 6); }
  private clipLoop(x: Actor, name: 'run' | 'jog' | 'walk', v: number, dt: number) { const c = CLIPS[name]; x.t += dt * (v / c.speed!); sample(c, x.t * c.fps, this.tmp); if (x.hand === 'L') this.tmp.mirror(); this.tmp.r[0] *= 0.5; this.tmp.r[2] = 0; this.mix(x, this.tmp, dt, 6); }
  /** Performs the current leg of a defender's plan: run, set up, reach or lay out, throw. */
  private animField(x: Actor, dt: number) {
    const L = x.legs, T = this.anim?.playT ?? -1, R = x.a.root;
    if (!L || T < 0 || T < L[0].t0) { if (T > 0.15) R.rotation.y = turn(R.rotation.y, Math.atan2(this.ballPos.x - R.position.x, this.ballPos.z - R.position.z), dt * 5); this.idle(x, dt); return; }
    if (!x.taken) { x.taken = true; const c = x.cur, off = V3(c.r[0], 0, c.r[2]).multiply(R.scale).applyAxisAngle(V3(0, 1, 0), R.rotation.y); if (x === this.pitcher || x === this.catcher) { R.position.add(off).setY(0); c.r[0] = c.r[2] = 0; L[0].from = [R.position.x, R.position.z]; x.from.copy(c); x.blend = 0; } x.mode = 'take'; x.t = 0; }
    let i = 0; while (i < L.length - 1 && T >= L[i + 1].t0) i++; const p = L[i], id = x === this.pitcher ? 0 : x === this.catcher ? 1 : this.fielders.indexOf(x) + 2, th = this.anim!.step.out.play!.throws.find((t) => t.by === id && t.toPos !== id && T < t.t0 + 0.7);
    const dx = p.to[0] - p.from[0], dz = p.to[1] - p.from[1], d = Math.hypot(dx, dz), secs = Math.max(0.1, p.t1 - p.t0), k = cl((T - p.t0) / secs), e = k < 0.18 ? (k * k) / 0.3276 : (k - 0.09) / 0.91, v = Math.min(8.4, d / secs), tc = p.tc ?? 1e9; let slide = p.dive && T > p.t1 ? 0.55 * (1 - Math.exp(-(T - p.t1) * 5)) : 0; if (d < 0.1) slide = 0;
    R.position.set(p.from[0] + dx * Math.min(1, e) + (slide * dx) / (d || 1), 0, p.from[1] + dz * Math.min(1, e) + (slide * dz) / (d || 1)); if (x === this.pitcher) R.position.y = MOUND_H * cl(1 - (Math.hypot(R.position.x, R.position.z - MOUND) - 0.5) / 2.2);
    const face = (tx: number, tz: number, sp: number) => { R.rotation.y = turn(R.rotation.y, Math.atan2(tx - R.position.x, tz - R.position.z), dt * sp); }; const run = d > 0.6 && k < 1;
    if (p.dive) { const lay = cl((T - (tc - 0.34)) / 0.3), up = p.fail ? 1.0 : 0.5; if (lay <= 0 && run) { face(p.to[0], p.to[1], 12); if (x.mode !== 'run') this.go(x, 'run'); this.clipLoop(x, 'run', Math.max(3, v), dt); return; }
      if (p.reach && T < tc) face(p.reach[0], p.reach[2], 16); if (T < tc + up) { if (x.mode !== 'dive') this.go(x, 'dive'); this.mix(x, this.P('dive', x.hand), dt, 3.4); R.position.y += 0.3 * Math.sin(Math.PI * cl(lay * 0.9)) * (T < tc + 0.05 ? 1 : 0); if (p.reach) this.reach(x, p.reach, lay * cl(1 - (T - tc) * 4)); return; }
      if (!th || T < th.t0 - 0.42) { if (x.mode !== 'getup') this.go(x, 'getup'); this.mix(x, this.P(p.fail ? 'ready' : 'low', x.hand), dt, 2.6); if (!p.fail) face(0, 20, 4); return; } }
    if (th && T > th.t0 - 0.45 && T > tc - 0.02) { face(th.to[0], th.to[1], 15); if (x.mode !== 'throw') this.go(x, 'throw'); sample(CLIPS.throw, 30 + (T - th.t0) * 66, this.tmp); if (x.hand === 'L') this.tmp.mirror(); this.tmp.r[0] = 0; this.tmp.r[2] *= 0.35; this.mix(x, this.tmp, dt, 9); return; }
    const near = p.reach ? cl(1 - (tc - T) / 0.32) : 0;
    if (run) { face(p.to[0], p.to[1], 12); const name = v > 4 ? 'run' : 'jog'; if (near > 0) this.mix2(x, this.P(p.pose, x.hand), near * 0.75, v, dt); else { if (x.mode !== 'run') this.go(x, 'run'); this.clipLoop(x, name, Math.max(1.8, v), dt); } }
    else { const B = this.ballPos; if (tc < 1e8 && T < tc + 0.15) face(p.reach![1] > 1.6 ? B.x * 0.4 : B.x, p.reach![1] > 1.6 ? B.z * 0.4 : B.z, 9); else face(B.x, B.z, 6); const wait = tc < 1e8 && T < tc - 0.55 ? 'ready' : T > tc + 0.5 ? 'stand' : p.pose; if (x.mode !== wait) this.go(x, wait); this.tmp.copy(this.P(wait, x.hand)); this.tmp.r[1] += Math.sin(x.t * 2 + x.phase) * 0.005; x.t += dt; this.mix(x, this.tmp, dt, 5); }
    if (p.reach && near > 0) this.reach(x, p.reach, near * cl(1 - (T - tc - 0.08) * 5));
  }
  /** Stretches the glove to a point in the world. */
  private reach(x: Actor, at: [number, number, number], w: number) { if (w <= 0.01) return; const g: Hand = x.hand === 'R' ? 'L' : 'R'; x.a.root.updateMatrixWorld(true); const pm = x.a.palm(g, V3(0, 0, 0)), wr = x.a.bone('hand' + g).getWorldPosition(V3(0, 0, 0)); const t = V3(at[0], Math.max(0.08, at[1]), at[2]).add(wr.sub(pm)); x.a.root.worldToLocal(t); x.a.ik('arm', g, t, V3(g === 'L' ? 0.8 : -0.8, -0.6, -0.1).normalize(), smooth(cl(w))); }
  private mix2(x: Actor, to: Pose, k: number, v: number, dt: number) { const c = CLIPS[v > 4.2 ? 'run' : 'jog']; x.t += dt * (v / c.speed!); sample(c, x.t * c.fps, this.tmp); if (x.hand === 'L') this.tmp.mirror(); this.tmp.r[2] = 0; this.tmp.lerp(to, smooth(k)); this.mix(x, this.tmp, dt, 8); }
  private animRun(x: Run, dt: number) { const T = this.anim?.playT ?? 99, k = cl((T - x.t0) / (x.t1 - x.t0)); const n = x.pts.length - 1, s = k * n, i = Math.min(n - 1, Math.floor(s)), f = s - i; const a = x.pts[i], b = x.pts[i + 1]; const R = x.ac.a.root; R.position.lerpVectors(a, b, f); if (k > 0 && k < 1) { R.rotation.y = turn(R.rotation.y, Math.atan2(b.x - a.x, b.z - a.z), dt * 10); const v = (a.distanceTo(b) * n) / (x.t1 - x.t0); if (x.ac.mode !== 'run') this.go(x.ac, 'run'); this.clipLoop(x.ac, v > 4.4 ? 'run' : 'jog', v, dt); } else if (k >= 1) { if (x.ac.mode !== 'set') this.go(x.ac, 'set'); this.mix(x.ac, this.P(x.out ? 'slump' : 'stand', 'R'), dt, 4); } else this.idle(x.ac, dt); }

  private beginPlay() {
    const A = this.anim!, st = A.step, pl = st.out.play!; A.playT = 0; if (st.out.result === 'foul') return; const xz = (a: Actor): XZ => [a.a.root.position.x, a.a.root.position.z]; const hs = pl.kind === 'HR' ? hrSpot(pl, this.stadium!.park) : undefined;
    const plan = planPlay(pl, Array.from({ length: 9 }, (_, i) => xz(this.who(i))), hs && [hs[0], hs[2]]); plan.forEach((l, i) => { const w = this.who(i); w.legs = l; w.taken = false; });
    this.startRuns(pl.moves, 0.15); if (this.batter.a.bat) window.setTimeout(() => { if (this.batter.mode === 'run' && this.batter.a.bat) this.batter.a.bat.visible = false; }, 500 / this.speed);
  }
  private startRuns(mv: Move[], t0: number) { const mk = (ac: Actor, from: number, to: number, t: number, out: boolean) => { const pts = [ac.a.root.position.clone()]; for (let b = from + 1; b <= to; b++) { const q = BASES[Math.min(4, b)]; pts.push(V3(q[0], 0, q[1])); } if (pts.length < 2) return; { const n = pts.length, e = pts[n - 1], dir = e.clone().sub(pts[n - 2]).setY(0).normalize(), side = V3(dir.z, 0, -dir.x); /* side is to the runner's left: outside the diamond is his right */ if (from === 0 && to === 1) { const L = e.distanceTo(pts[0]); e.addScaledVector(dir, 3.2).addScaledVector(side, -0.95); t *= (L + 3.2) / L; } else if (out) e.addScaledVector(dir, -2.4).addScaledVector(side, 1.3); else if (to < 4) e.addScaledVector(dir, -0.35).addScaledVector(side, -0.3); } this.runs.push({ ac, pts, t0, t1: Math.max(t0 + 0.8, t), out, slide: false }); }; for (const m of mv) { const out = m.to === -1; if (m.from === 0) { const kind = this.anim?.step.out.play?.kind; if (kind === 'FOULOUT') continue; this.batter.mode = 'run'; this.batter.from.copy(this.batter.cur); mk(this.batter, 0, out ? 1 : m.to, out ? 4.6 : m.to === 4 ? 24 : m.t + 0.25, out); this.runs[this.runs.length - 1].t0 = 0.55; } else { const r = this.runners[m.from - 1]; if (r) mk(r, m.from, out ? m.from + 1 : m.to, out ? m.t + 0.2 : m.t, out); } } }

  private runAnim(dt: number) {
    const A = this.anim!, o = A.step.out, fl = o.flight!; if (A.done) return; A.t += dt; this.ballVis = 'air'; if (!A.released) { A.released = true; this.onEvent('release', o); }
    if (A.playT >= 0) A.playT += dt; const contact = o.play !== undefined;
    if (!A.crossed && A.t >= fl.t) { A.crossed = true; if (contact) { this.onEvent('contact', o); if (this.shakeOn) this.shake = o.swing.k === 'play' ? cl((o.play!.ev - 70) / 60) * 0.05 : 0.01; this.beginPlay(); A.playT = A.t - fl.t; } else { if (o.result === 'swinging') this.onEvent('whiff', o); } }
    if (!contact && A.crossed && !(A as any).caught && A.t > fl.t + 0.028) { (A as any).caught = true; this.onEvent('catch', o); if (o.result === 'called' || o.result === 'swinging') window.setTimeout(() => { if (o.result === 'called' || A.step.pa === 'K') this.go(this.ump, 'strike'); }, 260); if (A.step.steal || A.step.wild) { A.playT = 0; this.startRuns(A.step.moves, 0); A.dur += 2.2; } }
    if (contact && A.playT >= 0) this.playSounds(A); if (A.t > A.dur) { A.done = true; this.onEvent('stepDone', A.step); }
  }
  private marks = new Set<string>();
  private playSounds(A: Anim) { const pl = A.step.out.play!; if (A.playT < 0.05) this.marks.clear(); const once = (k: string, f: () => void) => { if (!this.marks.has(k)) { this.marks.add(k); f(); } }; if (pl.kind !== 'HR' && pl.fielder >= 0 && A.playT > pl.tField) once('field', () => { this.onEvent('field', pl); if (pl.dive) this.puff(V3(...pl.at), 6); }); pl.throws.forEach((t, i) => { if (A.playT > t.t1) once('t' + i, () => this.onEvent('mitt', t)); }); if (pl.path.wallHit > 0 && A.playT > pl.path.wallHit * pl.path.dt) once('wall', () => this.onEvent('wall')); if (pl.kind === 'HR' && A.playT > 1.2) once('hr', () => this.onEvent('hr')); }
  private placeBall() {
    const B = this.ballPos, A = this.anim; let vis = true; if (this.replay) { this.shadow(); return; }
    if (A && this.ballVis === 'air') { const o = A.step.out, fl = o.flight!; if (A.playT >= 0 && o.play && A.crossed) { const pl = o.play, T = A.playT; const p = pl.path.p; if (pl.kind !== 'HR' && pl.kind !== 'FOUL' && T > pl.tField) this.heldBall(pl, T, B); else { const i = Math.min(pl.path.n - 1.001, T / pl.path.dt), a = Math.floor(i), k = i - a; B.set(p[a * 3] + (p[a * 3 + 3] - p[a * 3]) * k, p[a * 3 + 1] + (p[a * 3 + 4] - p[a * 3 + 1]) * k, p[a * 3 + 2] + (p[a * 3 + 5] - p[a * 3 + 2]) * k); } }
      else { this.flightPos(fl, A.t, B); const caught = !o.play && A.t > fl.t + 0.03; if (caught) { this.catcher.a.palm('L', B, 0.1, 0.05); if (A.step.wild && A.playT > 0) B.set(cl(o.x * 3, -3, 3), 0.04, -2.6 - A.playT * 2.4); } else if (A.t < 0.045) { const h = this.pitcher.a.palm(this.ps.throws, V3(0, 0, 0)); B.lerpVectors(h, B, cl(A.t / 0.045)); } if (!caught && A.t < fl.t + 0.03) this.trailPts.push(B.clone()); } }
    else if (this.pitcher) { this.pitcher.a.palm(this.ps.throws, B); vis = this.windup >= 0; }
    this.ball.position.copy(B); this.ball.visible = vis; this.ball.rotation.x += 0.5; this.ball.rotation.y += 0.2; const d = this.cam.position.distanceTo(B); const scr = Math.max(1, (d * Math.tan((this.cam.fov * Math.PI) / 360) * 0.0042) / 0.0366); this.ball.scale.setScalar(Math.min(scr, 2.4)); this.shadow(); this.drawTrail(); if (A && A.playT > 0.2) this.trail.visible = false;
  }
  /** The ball once a defender has it: in the glove, in the throwing hand, in the air between two men, or on the ground after a bobble. */
  private heldBall(pl: NonNullable<StepResult['out']['play']>, T: number, B: THREE.Vector3) {
    const glove = (i: number, out: THREE.Vector3) => { const w = this.who(i); return w.a.palm(w.hand === 'R' ? 'L' : 'R', out); }, u = T - pl.tField;
    if (pl.boot && u < 1.5) { const e = bobble(pl), r = 1 - Math.exp(-u * 3); B.set(pl.at[0] + (e[0] - pl.at[0]) * r, 0.04 + Math.max(pl.at[1], 0.45) * Math.exp(-u * 3.2) * Math.abs(Math.cos(u * 6.5)), pl.at[2] + (e[1] - pl.at[2]) * r); return; }
    const th = pl.throws.filter((t) => t.toPos !== t.by), cur = th.filter((t) => T >= t.t0).pop() as (typeof th)[0] & { p0?: THREE.Vector3 } | undefined;
    if (cur) { if (T >= cur.t1) { const nx = th[th.indexOf(cur) + 1]; if (nx && nx.t0 - T < 0.26) { const w = this.who(nx.by); w.a.palm(w.hand, B); } else glove(cur.toPos, B); return; } const w = this.who(cur.by); cur.p0 ??= w.a.palm(w.hand, V3(0, 0, 0)); const k = cl((T - cur.t0) / (cur.t1 - cur.t0)), d = Math.hypot(cur.to[0] - cur.from[0], cur.to[1] - cur.from[1]), end = V3(cur.to[0], 1.25, cur.to[1]); if (k > 0.55) end.lerp(glove(cur.toPos, V3(0, 0, 0)), smooth((k - 0.55) / 0.45)); this.bezier(cur.p0, end, k, d * 0.012 + d * d * 0.0004, B); return; }
    const nx = th[0]; if (nx && nx.by === pl.fielder && nx.t0 - T < 0.3) { const w = this.who(pl.fielder), g = glove(pl.fielder, V3(0, 0, 0)); w.a.palm(w.hand, B); B.lerpVectors(g, B.clone(), smooth(cl(1 - (nx.t0 - T - 0.15) / 0.15))); } else glove(pl.fielder, B);
  }
  private shadow() { this.shadowBlob.position.set(this.ballPos.x, 0.03, this.ballPos.z); this.shadowBlob.visible = this.ball.visible && this.ballPos.y > 0.2; this.shadowBlob.scale.setScalar(this.ball.scale.x); }
  private flightPos(fl: { path: Float32Array; dt: number; n: number }, t: number, out: THREE.Vector3) { const i = Math.min(fl.n - 1.001, Math.max(0, t / fl.dt)), a = Math.floor(i), k = i - a, p = fl.path; return out.set(p[a * 3] + (p[a * 3 + 3] - p[a * 3]) * k, p[a * 3 + 1] + (p[a * 3 + 4] - p[a * 3 + 1]) * k, p[a * 3 + 2] + (p[a * 3 + 5] - p[a * 3 + 2]) * k); }
  private drawTrail() { const a = this.trail.geometry.attributes.position as THREE.BufferAttribute, n = Math.min(180, this.trailPts.length); for (let i = 0; i < n; i++) { const p = this.trailPts[i]; a.setXYZ(i, p.x, p.y, p.z); } a.needsUpdate = true; this.trail.geometry.setDrawRange(0, n); this.trail.visible = this.showTrail && n > 1; }
  private runReplay() {
    const R = this.replay!, o = R.step.out, fl = o.flight!; this.windup = this.releaseAt + R.t; const s = this.anim; this.anim = { step: R.step, t: Math.max(-1, R.t), released: true, crossed: R.t > fl.t, done: true, dur: 9, playT: -1 }; this.pitcher.mode = 'pitch'; this.pitcher.blend = 1; this.animPitcher(0); this.batter.mode = 'stance'; this.batter.a.root.position.copy(this.batter.home); this.batter.a.root.rotation.y = 0; if (this.batter.a.bat) this.batter.a.bat.visible = true; this.batter.blend = 1; this.animBatter(0); this.animCatcher(0.05); this.anim = s; this.ball.visible = true;
    if (R.t < 0) this.pitcher.a.palm(this.ps.throws, this.ballPos); else if (o.play && R.t > fl.t) { const p = o.play.path.p, i = Math.min(o.play.path.n - 2, Math.floor((R.t - fl.t) / o.play.path.dt)); this.ballPos.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); } else if (R.t > fl.t + 0.03) this.catcher.a.palm('L', this.ballPos, 0.1, 0.05); else { this.flightPos(fl, R.t, this.ballPos); this.trailPts.push(this.ballPos.clone()); } this.ball.position.copy(this.ballPos); this.ball.scale.setScalar(1.25); this.drawTrail();
  }

  // ---- cameras ------------------------------------------------------------------------------------
  private shot(): { p: THREE.Vector3; l: THREE.Vector3; f: number; k: number } {
    const pt = this.portrait, A = this.anim, rs = this.ps?.throws === 'R' ? 1 : -1; if (this.intro > 0) { const a = 2.4 + this.time * 0.06; return { p: V3(Math.sin(a) * 58, 30, Math.cos(a) * 58 + 26), l: V3(0, 3, 24), f: pt ? 62 : 46, k: 99 }; }
    if (this.replay) { const t = this.replay.t, fl = this.replay.step.out.flight!; if (t < 0.02) return { p: V3(rs * -4.2, 1.9, MOUND - 5.2), l: V3(0, 1.35, MOUND - 1), f: pt ? 46 : 30, k: 99 }; void fl; return { p: V3(-0.55, 1.62, -3.4), l: V3(0.05, 1.05, 6), f: pt ? 46 : 30, k: 99 }; }
    if (A && A.playT > 0.12 && A.step.out.play && A.step.out.play.kind !== 'FOUL') {
      const b = this.ballPos, pl = A.step.out.play, T = A.playT; if (pl.kind === 'HR' || pl.fielder < 0) { const far = pl.dist; return { p: V3(b.x * 0.18, 11, -15), l: V3(b.x * 0.86, Math.max(0.6, b.y * 0.85), b.z * 0.9 + 1.5), f: (pt ? 1.3 : 1) * cl(34 - far * 0.13, 15, 34), k: 5 }; }
      // Keep the ball and the man about to touch it in one frame, moving in as they come together.
      const th = pl.throws.find((t) => t.toPos !== t.by && T < t.t1 + 0.35 && T > t.t0 - 0.32), who = this.who(th ? th.toPos : pl.fielder).a.root.position, m = V3(who.x, 1.1, who.z), deep = Math.hypot(m.x, m.z), back = V3(-m.x, 0, -m.z).normalize().multiplyScalar(Math.min(deep + 14, 17 + deep * 0.2)); if (deep < 6) back.set(0, 0, -15);
      let eye = m.clone().add(back).setY(3.4 + deep * 0.045); if (b.clone().sub(eye).dot(m.clone().sub(eye)) < 0 || b.distanceTo(eye) < 5) eye = V3(b.x * 0.18, 7.5, -15); const u = m.clone().sub(eye), w = b.clone().sub(eye), eu = Math.atan2(u.y, Math.hypot(u.x, u.z)), ew = Math.atan2(w.y, Math.hypot(w.x, w.z)), ay = Math.abs(eu - ew); let ax = Math.abs(Math.atan2(u.x, u.z) - Math.atan2(w.x, w.z)); if (ax > Math.PI) ax = Math.PI * 2 - ax; const deg = 180 / Math.PI;
      const f = cl(Math.max(ay * deg * 1.5, (ax * deg * 1.5) / this.cam.aspect), pt ? 27 : 19, pt ? 74 : 52), fr = f / deg, hr = Math.atan2(w.x, w.z), hm = Math.atan2(u.x, u.z); let dh = hr - hm; if (dh > Math.PI) dh -= Math.PI * 2; if (dh < -Math.PI) dh += Math.PI * 2;
      // When both cannot fit, the man stays in the picture and the ball drops into it.
      const el = eu + cl((ew - eu) * 0.45, -fr * 0.36, fr * 0.36), hd = hm + cl(dh * 0.45, -fr * this.cam.aspect * 0.34, fr * this.cam.aspect * 0.34); return { p: eye, l: eye.clone().add(V3(Math.sin(hd) * Math.cos(el), Math.sin(el), Math.cos(hd) * Math.cos(el)).multiplyScalar(20)), f, k: th ? 8 : 5 };
    }
    if (A && (A.step.wild || A.step.steal) && A.playT > 0) return { p: V3(0, 8, -16), l: V3(0, 0.5, 16), f: pt ? 62 : 40, k: 4 };
    if (this.pitcher?.mode === 'react') { const h = this.pitcher.a.root.position; return { p: V3(-2.6, 1.55, h.z - 4.6), l: V3(0.1, 1.45, h.z), f: pt ? 34 : 24, k: 99 }; }
    const zy = this.bat ? (zoneOf(this.bat.height).lo + zoneOf(this.bat.height).hi) / 2 : 0.8;
    switch (this.camName) {
      case 'broadcast': return pt ? { p: V3(rs * 3.9, 8, 62), l: V3(rs * -0.36, zy - 0.94, 0), f: 6.5, k: 8 } : { p: V3(rs * 4.6, 8, 62), l: V3(rs * -0.75, zy - 0.98, 0), f: 5.3, k: 8 };
      case 'behind': return pt ? { p: V3(rs * 0.82, 3.0, MOUND + 7.2), l: V3(rs * -0.5, zy - 1.5, 0), f: 25, k: 8 } : { p: V3(rs * 0.95, 2.75, MOUND + 6.8), l: V3(rs * -0.6, zy - 0.75, 0), f: 17, k: 8 };
      case 'catcher': return { p: V3(0, 1.62, -2.5), l: V3(0, 1.0, MOUND), f: pt ? 52 : 36, k: 8 };
      case 'side': return { p: V3(-15, 1.9, 9), l: V3(0, 1.2, 9), f: pt ? 100 : 62, k: 8 };
      case 'bullpen': return { p: V3(rs * 0.5, 7.5, MOUND + 11), l: V3(0, zy - 1.6, 0), f: pt ? 25 : 17, k: 8 };
    }
  }
  private camera(dt: number) {
    const s = this.shot(); const cut = this.camCut || s.k > 50; const key = s.k; if (cut) { this.camPos.copy(s.p); this.camLook.copy(s.l); this.camFov = s.f; this.camCut = false; } else { const same = this.camPos.distanceTo(s.p) < 30; if (!same) { this.camPos.copy(s.p); this.camLook.copy(s.l); this.camFov = s.f; } else { const k = 1 - Math.exp(-dt * key); this.camPos.lerp(s.p, k); this.camLook.lerp(s.l, k); this.camFov += (s.f - this.camFov) * k; } }
    this.cam.position.copy(this.camPos); if (this.shake > 0.0005) { this.shake *= Math.exp(-dt * 7); this.cam.position.x += (Math.random() - 0.5) * this.shake; this.cam.position.y += (Math.random() - 0.5) * this.shake; } this.cam.fov = this.camFov; this.cam.lookAt(this.camLook); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }
  get pitchView() { return !this.replay && this.intro <= 0 && !(this.anim && this.anim.playT > 0.12); }
}
type GameOn = ({ id: number; name: string; speed: number } | null)[];
function hrSpot(pl: { spray: number }, park: ParkFull): [number, number, number] { const a = (pl.spray * Math.PI) / 180, i = Math.round(((pl.spray + 45) / 90) * 4), r = park.dims[Math.max(0, Math.min(4, i))] * 0.3048 - 1.6; return [Math.sin(a) * r, 0, Math.cos(a) * r]; }
function turn(a: number, b: number, k: number) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * Math.min(1, k); }
function lum(h: string) { const c = new THREE.Color(h); return c.r * 0.3 + c.g * 0.59 + c.b * 0.11; }
export { HALF_ZONE, SKINS, HAIRS };
