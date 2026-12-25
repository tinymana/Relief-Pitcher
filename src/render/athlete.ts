// Skinned athletes: one shared mesh + skeleton layout, coloured per player in rest space so
// pinstripes, piping, numbers and faces stay sharp at any distance without texture downloads.
import * as THREE from 'three';

export interface HandFrame { o: number[]; d: number[]; n: number[]; s: number[] }
interface MeshEntry { n: number; tris: number; lo: number[]; hi: number[]; pos: number; nrm: number; reg: number; idx: number; si?: number; sw?: number }
interface PlayerManifest {
  bones: { name: string; parent: number; pos: number[] }[];
  meshes: Record<string, MeshEntry>;
  head: { c: number[]; r: number[]; brow: number; eyes: number[][] };
  waist: number;
  hands: { L: HandFrame; R: HandFrame };
}
export interface Clip { fps: number; n: number; q: Int16Array; r: Float32Array; release?: number; contact?: number; speed?: number; loop?: number }

export interface Look {
  skin: string; hair: string; beard: number; eyeBlack: boolean;
  jersey: string; pants: string; trim: string; accent: string; cap: string; brim: string; under: string;
  shoe: string; belt: string; leather: string; pinstripe: number; number: number; name: string; word: string;
  height: number; bulk: number;
}

export let MAN: PlayerManifest;
export const CLIPS: Record<string, Clip> = {};
const geos: Record<string, THREE.BufferGeometry> = {};
let boneIdx: Record<string, number> = {};
export const NB = 21;

export async function loadAthletes(base: string): Promise<void> {
  const j = async (u: string) => (await fetch(base + u)).json();
  const b = async (u: string) => (await fetch(base + u)).arrayBuffer();
  const [man, bin, an, abin] = await Promise.all([j('player.json'), b('player.bin'), j('anims.json'), b('anims.bin')]);
  MAN = man;
  boneIdx = Object.fromEntries(MAN.bones.map((x, i) => [x.name, i]));
  for (const [k, e] of Object.entries(MAN.meshes)) {
    const g = new THREE.BufferGeometry();
    const q = new Uint16Array(bin, e.pos, e.n * 4), p = new Float32Array(e.n * 3);
    for (let i = 0; i < e.n; i++) for (let a = 0; a < 3; a++) p[i * 3 + a] = e.lo[a] + (q[i * 4 + a] / 65535) * (e.hi[a] - e.lo[a]);
    // Shin guards hug the knee instead of flaring past it in a crouch.
    if (k.startsWith('shin')) { const sg = k === 'shinL' ? 1 : -1; for (let i = 0; i < e.n; i++) { const y = p[i * 3 + 1], c = 0.154 + ((0.575 - y) / 0.476) * 0.05, t = Math.max(0, Math.min(1, (y - 0.4) / 0.2)), x = sg * p[i * 3] - c; p[i * 3] = sg * (c + x * (1 - 0.32 * t)); p[i * 3 + 2] += 0.014 * t; } }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, e.nrm, e.n * 4), 4, true));
    g.setAttribute('region', new THREE.BufferAttribute(new Uint8Array(bin, e.reg, e.n), 1));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, e.idx, e.tris * 3), 1));
    if (e.si !== undefined && e.sw !== undefined) {
      g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bin, e.si, e.n * 4), 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bin, e.sw, e.n * 4), 4, true));
    }
    geos[k] = g;
  }
  for (const [k, c] of Object.entries(an.clips as Record<string, any>)) {
    CLIPS[k] = { ...c, q: new Int16Array(abin, c.q, c.n * NB * 4), r: new Float32Array(abin.slice(c.r, c.r + c.n * 12)) };
  }
}

const numberTexCache = new Map<string, THREE.CanvasTexture>();
function letterTexture(l: Look): THREE.CanvasTexture {
  const key = [l.number, l.name, l.word, l.trim, l.accent].join('|');
  const hit = numberTexCache.get(key); if (hit) return hit;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d')!; x.textAlign = 'center'; x.lineJoin = 'round';
  const put = (t: string, cx: number, cy: number, size: number, max: number, italic = false, lw = 8) => {
    x.font = `${italic ? 'italic ' : ''}800 ${size}px "Saira Extra Condensed", Impact, sans-serif`; x.textBaseline = 'middle';
    x.strokeStyle = l.accent; x.lineWidth = lw; x.strokeText(t, cx, cy, max); x.fillStyle = l.trim; x.fillText(t, cx, cy, max);
  };
  put(l.name.toUpperCase(), 128, 34, 46, 236, false, 0.01); put(String(l.number), 128, 158, 190, 220, false, 12);
  put(l.word, 384, 60, 84, 236, true, 8); put(String(l.number), 448, 176, 104, 110, false, 8);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
  numberTexCache.set(key, t); return t;
}
export function clearLetterCache() { numberTexCache.forEach((t) => t.dispose()); numberTexCache.clear(); }

const PAL_N = 16;
export function makeMaterial(look: Look, skinned: boolean, batGloves?: string, clip: [number, number] = [-9, 9]): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  const C = (h: string) => new THREE.Color(h);
  const pal = Array.from({ length: PAL_N }, () => C('#888'));
  pal[0] = C(look.skin); pal[1] = C(look.jersey); pal[2] = C(look.pants); pal[3] = C(look.belt); pal[4] = C(look.shoe); pal[5] = C('#d9d9d6');
  pal[6] = C(look.cap); pal[7] = C(look.brim); pal[8] = C(look.hair); pal[9] = C(look.under); pal[10] = C('#e9e6df'); pal[11] = C(look.leather);
  pal[12] = C(look.cap); pal[13] = C('#20242b'); pal[14] = C(look.cap);
  const H = MAN.head, u: Record<string, THREE.IUniform> = {
    uPal: { value: pal }, uTrim: { value: C(look.trim) }, uAccent: { value: C(look.accent) }, uPin: { value: look.pinstripe },
    uTex: { value: skinned ? letterTexture(look) : null }, uBeard: { value: look.beard }, uEB: { value: look.eyeBlack ? 1 : 0 },
    uHead: { value: new THREE.Vector4(H.c[0], H.c[1], H.c[2], H.brow) }, uEye: { value: new THREE.Vector3(...H.eyes[0]) },
    uGl: { value: batGloves ? C(batGloves) : C(look.skin) }, uDirt: { value: 0 }, uGs: { value: 0 }, uHat: { value: 0 }, uClip: { value: new THREE.Vector2(...clip) },
    uHand: { value: new THREE.Vector3(...MAN.hands.L.o) }, uHandD: { value: new THREE.Vector3(...MAN.hands.L.d) },
  };
  m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute float region; varying float vReg; varying vec3 vRest; varying float vArm; uniform float uHat; uniform vec4 uHead;`)
      // Hair and scalp are pulled in under whatever is worn, so they never show through it.
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vReg = region; vRest = position; vArm = 0.;
#ifdef USE_SKINNING
for (int i = 0; i < 4; i++) { float b = skinIndex[i]; if ((b > 5.5 && b < 8.5) || (b > 13.5 && b < 16.5)) vArm += skinWeight[i]; }
if (uHat > 0. && (region < .5 || abs(region - 8.) < .5)) { float lo = mix(1.783, 1.822, smoothstep(.02, .11, position.z)); float k = uHat * smoothstep(lo, lo + .010, position.y); transformed.x *= 1. - .075 * k; transformed.z = mix(transformed.z, uHead.z, .075 * k); transformed.y -= k * .16 * (position.y - lo); }
#endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying float vReg; varying vec3 vRest; varying float vArm; uniform vec2 uClip;
uniform vec3 uPal[${PAL_N}]; uniform vec3 uTrim, uAccent, uEye, uGl, uHand, uHandD; uniform float uPin, uBeard, uEB, uDirt, uGs; uniform vec4 uHead; uniform sampler2D uTex;
// One pixel, in metres on the body. Taken once per fragment: per-line derivatives tear wherever a coordinate wraps.
float gPx = .001; vec3 gDx = vec3(0.), gDy = vec3(0.);
float lnf(float d, float w, float f){ return 1. - smoothstep(max(w - f, 0.), w + f, abs(d)); }
float ln(float d, float w){ return lnf(d, w, gPx); }
float stripe(float s, float per, float w){ float d = (fract(s / per + .5) - .5) * per; return mix(lnf(d, w, gPx) * min(1., w * 2.4 / gPx), 2. * w / per, smoothstep(per * .22, per * .5, gPx)); }
vec4 ink(sampler2D t, vec2 uv, vec2 k){ return textureGrad(t, uv, gDx.xy * k, gDy.xy * k); }
float fold(vec3 p){ return sin(p.x*31.+p.y*17.+2.*sin(p.y*13.+p.z*9.))*.5 + sin(p.y*41.-p.x*23.+p.z*29.+1.7*sin(p.x*19.))*.32 + sin(p.z*53.+p.y*37.)*.18; }
float hash3(vec3 p){ return fract(sin(dot(p, vec3(12.99,78.23,37.72)))*43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
gDx = dFdx(vRest); gDy = dFdy(vRest); gPx = clamp(.75 * max(length(gDx), length(gDy)), .00005, .05);
if (vRest.y < uClip.x || vRest.y > uClip.y) discard;
int rg = int(vReg + .5); vec3 col = uPal[rg]; vec3 P = vRest; float cloth = 0.; float rough = .82;
if (rg == 0) { rough = .58;
  vec3 h = P - uHead.xyz; float ax = abs(P.x);
  if (P.y > uHead.y - .2) {
    float jaw = smoothstep(-.075, -.105, h.y + .25*max(0., .03 - h.z)) ; float cheek = smoothstep(-.02, -.06, h.y) * smoothstep(.055, .0, h.z) * smoothstep(-.03,.0,h.z);
    float lipD = length(vec2(P.x*.55, (P.y - (uEye.y - .073))*1.9)); float lip = smoothstep(.017, .011, lipD) * step(.05, h.z);
    float mus = smoothstep(.030,.024,ax) * smoothstep(.012,.007,abs(P.y-(uEye.y-.057))) * step(.05,h.z);
    float b = max(max(jaw * step(-.03, h.z), cheek), mus) * (1. - lip) * smoothstep(-.165,-.14,h.y);
    col = mix(col, mix(col, uPal[8], .85), clamp(b, 0., 1.) * uBeard * (.75 + .25*hash3(floor(P*900.))));
    col = mix(col, col * vec3(.80, .55, .52), lip * .75);
    vec2 bw = vec2(ax - uEye.x, P.y - (uEye.y + .021 - 1.6*(ax-uEye.x)*(ax-uEye.x)*5.)); float br = smoothstep(.026, .021, abs(bw.x)) * smoothstep(.0058, .0032, abs(bw.y)) * step(.03, h.z);
    col = mix(col, uPal[8] * .8, br * .9);
    float so = smoothstep(.030,.008,length(vec2(ax-uEye.x, (P.y-uEye.y)*1.4))) * step(.03,h.z); col *= 1. - .22*so;
    float eb = smoothstep(.021,.018,abs(ax-uEye.x-.004)) * smoothstep(.0085,.006,abs(P.y-(uEye.y-.027)+ (ax-uEye.x)*.12)) * step(.03,h.z); col = mix(col, vec3(.02), eb * uEB);
    col *= mix(1., .72, smoothstep(-.10,-.16,h.y));
  }
  vec3 q = vec3(abs(P.x), P.yz) - uHand; float al = dot(q, uHandD); if (P.y < 1.35 && al > -.045) { col = uGl; if (uGs * P.x > 0.) { col = uPal[11] * .7; } }
  if (P.y < 1.35 && al < -.055 && al > -.12) { col = mix(col, uPal[9], ${batGloves ? '1.' : '0.'}); }
} else if (rg == 1) { cloth = 1.; rough = .9;
  float ax = abs(P.x); bool torso = vArm < .5; float sd;
  if (torso) { float a = mix(.162, .206, smoothstep(1.32, 1.43, P.y)), z = P.z - .03; float flatS = asin(clamp(P.x / a, -.99, .99)), side = sign(P.x) * atan(ax / a, abs(z) / .125); sd = mix(flatS, side, smoothstep(.72, .92, ax / a) * (1. - smoothstep(1.44, 1.52, P.y))) * .19; }
  else sd = atan(P.z - .02, (ax - .206) * .757 + (P.y - 1.523) * .653) * (.040 * 11. / 6.28319);
  col = mix(col, uTrim, stripe(sd, .040, .0011) * uPin); col *= 1. - .22 * lnf(vArm - .5, .010, .012);
  float al = ((ax-.206)*.182 + (1.523 - P.y)*.211)/.2787; if (!torso) { col = mix(col, uTrim, ln(al - .212, .0065)); col = mix(col, uAccent, ln(al - .199, .0028)); }
  if (P.z > 0. && torso) { col = mix(col, uTrim, ln(ax - .0165, .0028) * (1.-uPin)); float by = fract(P.y/.092)*.092 - .046; float bt = length(vec2(P.x, by)); col = mix(col, vec3(.86), smoothstep(.0062,.0050,bt)); col *= 1. - .25*ln(P.x - .012, .0012);
    vec2 w = vec2((P.x + .175)/.35, (P.y - 1.29)/.125); if (w.x>0.&&w.x<1.&&w.y>0.&&w.y<1.) { vec4 t = ink(uTex, vec2(.5+w.x*.5, .53+w.y*.47), vec2(1.43, 3.76)); col = mix(col, t.rgb, t.a); }
    vec2 n = vec2((P.x + -.045)/.11, (P.y - 1.155)/.115); if (n.x>0.&&n.x<1.&&n.y>0.&&n.y<1.) { vec4 t = ink(uTex, vec2(.77+n.x*.21, .06+n.y*.48), vec2(1.91, 4.17)); col = mix(col, t.rgb, t.a); } }
  if (P.z < .02 && torso) { vec2 w = vec2((.155 - P.x)/.31, (P.y - 1.165)/.33); if (w.x>0.&&w.x<1.&&w.y>0.&&w.y<1.) { vec4 t = ink(uTex, vec2(w.x*.5, w.y), vec2(1.61, 3.03)); col = mix(col, t.rgb, t.a); } }
  float nz = P.z - .037, rim = 1.6605 - nz*nz*(nz < 0. ? 4.3 : 8.7); if (ax < .098) col = mix(col, uTrim, smoothstep(-.0125 - gPx, -.0125 + gPx, P.y - rim));
} else if (rg == 2) { cloth = 1.; rough = .9;
  float ax = abs(P.x) - mix(.204,.112,clamp((P.y-.1)/.94,0.,1.)); float ang = atan(ax, P.z - .01); float rr = mix(.055,.095,clamp((P.y-.2)/.7,0.,1.)); col = mix(col, uTrim, stripe(ang * rr, rr * 6.28319 / 14., .0011)*uPin);
  if (uPin < .5) col = mix(col, uTrim, ln((ang - 1.57) * rr, .11 * rr)); 
  col = mix(col, uPal[3], step(${MAN.waist.toFixed(4)} - .026, P.y) * step(P.y, ${MAN.waist.toFixed(4)} + .02) * 0.);
  float dn = smoothstep(.1,.7, fold(P*.6+3.)+ .35*hash3(floor(P*300.)) ) * smoothstep(.95,.5,P.y); col = mix(col, vec3(.36,.20,.12), dn * uDirt);
} else if (rg == 3) { rough = .45; if (P.z > .05 && abs(P.x) < .021) { col = vec3(.62,.60,.55); rough=.3; } }
else if (rg == 4) { rough = .5; col = mix(col, uAccent, ln(P.y - .062 - .25*(P.z), .006)*.9); }
else if (rg == 6) { cloth=.3; float a = atan(P.x, P.z - uHead.z); float sd = (fract(a/1.0472 + .5) - .5) * 1.0472; col *= 1. - .35*ln(sd * .085, .001); vec2 e = abs(vec2(P.x, P.y - uHead.w - .046)); if (P.z > uHead.z) { float r = e.x + e.y; float g = smoothstep(.034,.0315,r)*smoothstep(.021,.0235,r) + smoothstep(.013,.0105,r); col = mix(col, uAccent, g); } }
else if (rg == 7) { col *= .95; }
else if (rg == 8) { rough=.7; float fade = smoothstep(1.688, 1.716, P.y + .004*hash3(floor(P*700.))); col = mix(mix(uPal[0], uPal[8], .3) * .85, max(col, vec3(.018,.014,.012)), fade); col *= 1. + fade * (.3*sin(P.x*420.+sin(P.y*60.)*3.)*sin(P.y*160.+P.z*230.) - .15); }
else if (rg == 10) { rough=.15; vec2 e = vec2(abs(P.x)-uEye.x, P.y-uEye.y); float r=length(e); col = mix(col, vec3(.16,.09,.05), smoothstep(.0062,.0056,r)); col = mix(col, vec3(.01), smoothstep(.0030,.0024,r)); }
else if (rg == 11) { rough=.62; cloth=.5; col *= .85+.2*hash3(floor(P*500.)); }
else if (rg == 12) { rough=.22; } else if (rg == 13) { rough=.35; } else if (rg == 14) { rough=.6; col = mix(col, uTrim, .5*ln((fract(P.y/.062)-.5)*.062,.0025)); }
diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
cloth *= 1. - smoothstep(.002, .007, gPx); if (cloth > 0.) { float e = .004; float f0 = fold(vRest); vec3 g = vec3(fold(vRest+vec3(e,0.,0.))-f0, fold(vRest+vec3(0.,e,0.))-f0, fold(vRest+vec3(0.,0.,e))-f0)/e; normal = normalize(normal - (viewMatrix*vec4(g,0.)).xyz * .0055 * cloth); }`);
  };
  m.customProgramCacheKey = () => 'athlete' + (batGloves ? 'g' : '');
  return m;
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _m = new THREE.Matrix4();
export class Pose {
  q = new Float32Array(NB * 4); r = new Float32Array(3);
  constructor() { for (let i = 0; i < NB; i++) this.q[i * 4 + 3] = 1; }
  copy(p: Pose) { this.q.set(p.q); this.r.set(p.r); return this; }
  lerp(b: Pose, t: number) {
    const q = this.q, o = b.q;
    for (let i = 0; i < NB * 4; i += 4) {
      const s = q[i] * o[i] + q[i + 1] * o[i + 1] + q[i + 2] * o[i + 2] + q[i + 3] * o[i + 3] < 0 ? -1 : 1; let l = 0;
      for (let k = 0; k < 4; k++) { q[i + k] = q[i + k] * (1 - t) + s * o[i + k] * t; l += q[i + k] ** 2; }
      l = 1 / Math.sqrt(l); for (let k = 0; k < 4; k++) q[i + k] *= l;
    }
    for (let k = 0; k < 3; k++) this.r[k] += (b.r[k] - this.r[k]) * t;
    return this;
  }
  mirror() {
    const q = this.q.slice(), S = SWAP;
    for (let i = 0; i < NB; i++) { const j = S[i] * 4; this.q[i * 4] = q[j]; this.q[i * 4 + 1] = -q[j + 1]; this.q[i * 4 + 2] = -q[j + 2]; this.q[i * 4 + 3] = q[j + 3]; }
    this.r[0] *= -1; return this;
  }
}
const SWAP = [0, 1, 2, 3, 4, 13, 14, 15, 16, 17, 18, 19, 20, 5, 6, 7, 8, 9, 10, 11, 12];
export function sample(c: Clip, frame: number, out: Pose) {
  if (c.loop) frame = ((frame % c.n) + c.n) % c.n; else frame = Math.max(0, Math.min(c.n - 1.001, frame));
  const a = Math.floor(frame), b = c.loop ? (a + 1) % c.n : a + 1, t = frame - a, W = NB * 4;
  for (let i = 0; i < W; i += 4) {
    let l = 0, s = 0; for (let k = 0; k < 4; k++) s += c.q[a * W + i + k] * c.q[b * W + i + k]; s = s < 0 ? -1 : 1;
    for (let k = 0; k < 4; k++) { const v = c.q[a * W + i + k] * (1 - t) + s * c.q[b * W + i + k] * t; out.q[i + k] = v; l += v * v; }
    l = 1 / Math.sqrt(l); for (let k = 0; k < 4; k++) out.q[i + k] *= l;
  }
  for (let k = 0; k < 3; k++) out.r[k] = c.r[a * 3 + k] * (1 - t) + c.r[b * 3 + k] * t;
  return out;
}

export type Gear = 'cap' | 'helmetL' | 'helmetR' | 'mask' | 'gloveL' | 'gloveR' | 'mittL' | 'mittR' | 'shinL' | 'shinR' | 'chestpad' | 'bat';
const GEAR_BONE: Record<Gear, string> = { cap: 'head', helmetL: 'head', helmetR: 'head', mask: 'head', gloveL: 'handL', gloveR: 'handR', mittL: 'handL', mittR: 'handR', shinL: 'shinL', shinR: 'shinR', chestpad: 'chest', bat: 'handR' };

export class Athlete {
  root = new THREE.Group(); bones: THREE.Bone[] = []; mesh: THREE.SkinnedMesh; pose = new Pose(); gear: Partial<Record<Gear, THREE.Mesh>> = {}; bat?: THREE.Mesh;
  private mat: THREE.MeshStandardMaterial;
  constructor(public look: Look, public lod: 0 | 1 | 2, batGloves?: string) {
    MAN.bones.forEach((b, i) => {
      const bn = new THREE.Bone(); bn.name = b.name; const p = b.parent < 0 ? null : MAN.bones[b.parent].pos;
      bn.position.set(b.pos[0] - (p ? p[0] : 0), b.pos[1] - (p ? p[1] : 0), b.pos[2] - (p ? p[2] : 0)); this.bones[i] = bn; if (b.parent >= 0) this.bones[b.parent].add(bn);
    });
    this.mat = makeMaterial(look, true, batGloves);
    this.mesh = new THREE.SkinnedMesh(geos['body' + lod], this.mat); this.mesh.add(this.bones[0]); this.root.add(this.mesh);
    const inv = MAN.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.pos[0], -b.pos[1], -b.pos[2]));
    this.mesh.bind(new THREE.Skeleton(this.bones, inv), new THREE.Matrix4()); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = lod === 0;
    const k = look.height / 1.86; this.root.scale.set(k * look.bulk, k, k * look.bulk);
  }
  bone(n: string) { return this.bones[boneIdx[n]]; }
  wear(...gs: Gear[]) {
    for (const g of gs) {
      const m = new THREE.Mesh(geos[g], makeMaterial(this.look, false, undefined, g.startsWith('shin') ? [0.128, 0.612] : undefined)); m.castShadow = true; m.frustumCulled = false;
      const b = MAN.bones[boneIdx[GEAR_BONE[g]]].pos;
      if (g === 'bat') { this.bat = m; this.root.add(m); (m.material as THREE.MeshStandardMaterial).userData.u.uPal.value[11] = new THREE.Color('#b98a55'); }
      else { m.position.set(-b[0], -b[1], -b[2]); this.bone(GEAR_BONE[g]).add(m); }
      this.gear[g] = m; if (/^(cap|helmet|mask)/.test(g)) this.mat.userData.u.uHat.value = 1; if (/^(glove|mitt)/.test(g)) this.mat.userData.u.uGs.value = g.endsWith('L') ? 1 : -1;
    }
    return this;
  }
  setDirt(d: number) { this.mat.userData.u.uDirt.value = d; }
  apply(p: Pose = this.pose) {
    for (let i = 0; i < NB; i++) this.bones[i].quaternion.set(p.q[i * 4], p.q[i * 4 + 1], p.q[i * 4 + 2], p.q[i * 4 + 3]);
    this.bones[0].position.set(p.r[0], p.r[1], p.r[2]);
  }
  /** World position of a hand's palm. */
  palm(s: 'L' | 'R', out: THREE.Vector3, reach = 0.095, up = 0.035) {
    const h = MAN.hands[s]; out.set(h.d[0] * reach + h.n[0] * up, h.d[1] * reach + h.n[1] * up, h.d[2] * reach + h.n[2] * up); const b = this.bone('hand' + s); b.updateWorldMatrix(true, false); return b.localToWorld(out);
  }
  /** Two-bone IK in root space. Limb: 'arm' | 'leg'. pole is a direction the elbow/knee bends toward. */
  ik(limb: 'arm' | 'leg', s: 'L' | 'R', target: THREE.Vector3, pole: THREE.Vector3, w = 1) {
    const [a, b, c] = limb === 'arm' ? ['uarm' + s, 'farm' + s, 'hand' + s] : ['thigh' + s, 'shin' + s, 'foot' + s];
    const A = this.bone(a), B = this.bone(b), C = this.bone(c); this.root.updateMatrixWorld(true);
    const qa0 = A.quaternion.clone(), qb0 = B.quaternion.clone();
    const inv = _m.copy(this.root.matrixWorld).invert().clone(); const pa = A.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    const la = B.position.length(), lb = C.position.length(); const t = _v.copy(target).sub(pa); let d = t.length(); const mx = (la + lb) * 0.998; if (d > mx) { t.multiplyScalar(mx / d); d = mx; }
    const dir = t.clone().normalize(), ca = Math.max(-1, Math.min(1, (la * la + d * d - lb * lb) / (2 * la * d))); const side = _v2.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    const elbow = dir.clone().multiplyScalar(la * ca).addScaledVector(side, la * Math.sqrt(1 - ca * ca)); const end = t.clone().sub(elbow);
    const rootQ = this.root.getWorldQuaternion(new THREE.Quaternion()).invert(); const parQ = rootQ.clone().multiply(A.parent!.getWorldQuaternion(new THREE.Quaternion()));
    // hinge axis keeps the forearm/shin twist natural
    const restA = B.position.clone().normalize(), restB = C.position.clone().normalize();
    const hinge = new THREE.Vector3().crossVectors(elbow, end).normalize(); const restH = limb === 'leg' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3().crossVectors(restA, restB).normalize();
    const basis = (x: THREE.Vector3, h: THREE.Vector3) => { const X = x.clone().normalize(), Y = h.clone().addScaledVector(X, -h.dot(X)).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y))); };
    if (hinge.lengthSq() < 0.5) hinge.set(1, 0, 0);
    const GA = basis(elbow, hinge).multiply(basis(restA, restH).invert()), GB = basis(end, hinge).multiply(basis(restB, restH).invert());
    A.quaternion.copy(parQ.invert().multiply(GA)); B.quaternion.copy(GA.clone().invert().multiply(GB));
    if (w < 1) { A.quaternion.copy(qa0.slerp(A.quaternion, w)); B.quaternion.copy(qb0.slerp(B.quaternion, w)); }
  }
  /** Orient a bone so that its global (root space) rotation equals q. */
  setGlobal(n: string, q: THREE.Quaternion) { const b = this.bone(n); b.parent!.updateWorldMatrix(true, false); _q.copy(this.root.getWorldQuaternion(_q2)).invert(); const p = _q.multiply(b.parent!.getWorldQuaternion(_q2)); b.quaternion.copy(p.invert().multiply(q)); }
  /** Point the hand: fingers along d, palm facing n (root space). */
  aimHand(s: 'L' | 'R', d: THREE.Vector3, n: THREE.Vector3) {
    const h = MAN.hands[s]; const f = (D: THREE.Vector3, N: THREE.Vector3) => { const X = D.clone().normalize(), Y = N.clone().addScaledVector(X, -N.dot(X)).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y))); };
    this.setGlobal('hand' + s, f(d, n).multiply(f(new THREE.Vector3(...(h.d as [number, number, number])), new THREE.Vector3(...(h.n as [number, number, number]))).invert()));
  }
  /** Bat through both palms: knob at the bottom hand, barrel past the top hand. */
  holdBat(top: 'L' | 'R') {
    if (!this.bat) return; const bot = top === 'R' ? 'L' : 'R'; const a = this.palm(bot, _v2), b = this.palm(top, _v3); this.root.worldToLocal(a); this.root.worldToLocal(b);
    const d = b.clone().sub(a); if (d.lengthSq() < 1e-5) d.set(0, 1, 0); d.normalize(); this.bat.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d); this.bat.position.copy(a).addScaledVector(d, -0.09);
  }
  dispose() { this.mat.dispose(); Object.values(this.gear).forEach((g) => (g!.material as THREE.Material).dispose()); this.mesh.skeleton.dispose(); }
}

export const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export function capture(a: Athlete, out = new Pose()): Pose { a.bones.forEach((b, i) => { out.q[i * 4] = b.quaternion.x; out.q[i * 4 + 1] = b.quaternion.y; out.q[i * 4 + 2] = b.quaternion.z; out.q[i * 4 + 3] = b.quaternion.w; }); out.r[0] = a.bones[0].position.x; out.r[1] = a.bones[0].position.y; out.r[2] = a.bones[0].position.z; return out; }
export interface Stand { hip: [number, number, number]; lean: number; bend?: number; head?: number; twist?: number; fL: [number, number, number, number]; fR: [number, number, number, number]; hL?: [number, number, number]; hR?: [number, number, number]; eL?: [number, number, number]; eR?: [number, number, number]; kL?: [number, number, number]; kR?: [number, number, number]; dL?: [number[], number[]]; dR?: [number[], number[]]; heel?: number }
/** Builds a natural pose from hips, feet and hands using IK, in root space. Feet: x, y, z, yaw. */
export function pose(a: Athlete, s: Stand): Pose {
  const s0 = a.root.scale.clone(), p0 = a.root.position.clone(), q0 = a.root.quaternion.clone(); a.root.scale.set(1, 1, 1); a.root.position.set(0, 0, 0); a.root.quaternion.identity();
  a.bones.forEach((b) => b.quaternion.identity()); a.bones[0].position.set(...s.hip); const e = (n: string, x: number, y = 0, z = 0) => a.bone(n).quaternion.setFromEuler(new THREE.Euler(x, y, z)); const bd = s.bend ?? 0.25;
  e('hips', s.lean * 0.55, (s.twist ?? 0) * 0.3); e('spine', s.lean * 0.2 + bd * 0.5, (s.twist ?? 0) * 0.35); e('chest', s.lean * 0.25 + bd * 0.5, (s.twist ?? 0) * 0.35); e('neck', -(s.lean + bd) * 0.45 + (s.head ?? 0) * 0.5, -(s.twist ?? 0) * 0.5); e('head', -(s.lean + bd) * 0.45 + (s.head ?? 0) * 0.5, -(s.twist ?? 0) * 0.5); a.root.updateMatrixWorld(true);
  for (const k of ['L', 'R'] as const) { const f = k === 'L' ? s.fL : s.fR, h = k === 'L' ? s.hL : s.hR, sg = k === 'L' ? 1 : -1, kn = (k === 'L' ? s.kL : s.kR) ?? [sg * 0.5, 0.1, 1], el = (k === 'L' ? s.eL : s.eR) ?? [sg * 0.7, -0.6, -0.4], d = k === 'L' ? s.dL : s.dR; const hl = s.heel ?? 0; const ank = V3(f[0], f[1] + 0.099 + hl, f[2]); a.ik('leg', k, ank, V3(...(kn as [number, number, number])).normalize()); a.root.updateMatrixWorld(true); a.setGlobal('foot' + k, new THREE.Quaternion().setFromEuler(new THREE.Euler(hl * 5, f[3], 0, 'YXZ'))); a.setGlobal('toe' + k, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, f[3], 0)));
    if (h) { a.ik('arm', k, V3(...h), V3(...(el as [number, number, number])).normalize()); a.root.updateMatrixWorld(true); if (d) a.aimHand(k, V3(d[0][0], d[0][1], d[0][2]), V3(d[1][0], d[1][1], d[1][2])); } }
  const out = capture(a); a.root.scale.copy(s0); a.root.position.copy(p0); a.root.quaternion.copy(q0); return out;
}
/** Stock poses, right-handed throwers. */
export const STANDS: Record<string, Stand> = {
  catch: { hip: [0, 0.43, -0.12], lean: 0.42, bend: 0.3, head: -0.1, fL: [0.27, 0, 0.05, 0.55], fR: [-0.27, 0, 0.05, -0.55], kL: [0.75, 0.25, 0.7], kR: [-0.75, 0.25, 0.7], hL: [0.05, 0.62, 0.62], eL: [0.8, -0.5, 0], dL: [[0, 0.75, 0.55], [0, -0.1, 1]], hR: [-0.3, 0.42, -0.02], eR: [-0.8, -0.2, -0.5], dR: [[0.3, -0.6, 0.5], [0.6, 0, 0.5]], heel: 0.035 },
  ump: { hip: [0, 0.78, -0.1], lean: 0.62, bend: 0.25, head: 0.0, fL: [0.34, 0, 0.12, 0.3], fR: [-0.32, 0, -0.12, -0.35], hL: [0.3, 0.72, 0.25], hR: [-0.3, 0.72, 0.2], eL: [1, 0, -0.3], eR: [-1, 0, -0.3], dL: [[0, -0.8, 0.4], [-0.5, 0, -0.8]], dR: [[0, -0.8, 0.4], [0.5, 0, -0.8]] },
  ready: { hip: [0, 0.82, -0.08], lean: 0.6, bend: 0.3, head: 0.05, fL: [0.38, 0, 0.04, 0.35], fR: [-0.38, 0, -0.02, -0.35], hL: [0.24, 0.62, 0.42], hR: [-0.24, 0.62, 0.4], eL: [0.9, 0, -0.4], eR: [-0.9, 0, -0.4], dL: [[0, -0.6, 0.7], [0, 0.5, 0.8]], dR: [[0, -0.6, 0.7], [0, 0.5, 0.8]] },
  lead: { hip: [0, 0.85, -0.05], lean: 0.5, bend: 0.25, fL: [0.42, 0, 0, 0.2], fR: [-0.42, 0, 0, -0.2], hL: [0.42, 0.72, 0.3], hR: [-0.42, 0.72, 0.3], eL: [0.9, -0.2, -0.5], eR: [-0.9, -0.2, -0.5] },
  low: { hip: [0, 0.55, -0.1], lean: 0.85, bend: 0.5, head: 0.2, fL: [0.4, 0, 0.12, 0.3], fR: [-0.36, 0, -0.05, -0.4], hL: [0.05, 0.16, 0.55], hR: [-0.1, 0.24, 0.5], eL: [0.9, 0, -0.3], eR: [-0.9, 0, -0.3], dL: [[0, -0.7, 0.6], [0, 0.6, 0.8]], dR: [[0.3, -0.6, 0.6], [0.5, -0.5, 0.2]] },
  dive: { hip: [0, 0.2, 0], lean: 1.42, bend: 0.04, head: -0.75, fL: [0.17, -0.12, -0.78, 0.1], fR: [-0.13, -0.02, -0.7, -0.1], kL: [0.5, -0.4, 0.3], kR: [-0.7, -0.2, 0.4], hL: [0.12, 0.2, 1.22], hR: [-0.3, 0.1, 0.95], eL: [0.9, -0.2, 0], eR: [-0.9, 0.2, 0], dL: [[0, 0.1, 1], [0, 0.9, 0.3]], dR: [[-0.1, -0.1, 1], [0, -1, 0]], heel: 0.24 },
  high: { hip: [0, 0.97, 0], lean: -0.05, bend: -0.05, head: -0.45, fL: [0.17, 0, 0.1, 0.15], fR: [-0.18, 0, -0.1, -0.2], hL: [0.2, 1.93, 0.22], hR: [-0.02, 1.84, 0.22], eL: [0.9, 0, 0.4], eR: [-0.9, 0, 0.4], dL: [[0, 1, 0.1], [0, 0, 1]], dR: [[0.3, 0.9, 0.1], [0.3, 0, 1]] },
  chest: { hip: [0, 0.96, 0], lean: 0.05, bend: 0.1, fL: [0.17, 0, 0.12, 0.15], fR: [-0.18, 0, -0.1, -0.2], hL: [0.12, 1.32, 0.5], hR: [-0.06, 1.28, 0.44], eL: [0.8, -0.8, 0], eR: [-0.8, -0.8, 0], dL: [[0.1, 0.9, 0.2], [0, 0, 1]], dR: [[0.3, 0.8, 0.3], [0.5, 0, 0.8]] },
  stretch: { hip: [0, 0.72, 0.15], lean: 0.45, bend: 0.2, head: -0.2, fL: [0.1, 0, 0.85, 0.1], fR: [-0.1, 0.02, -0.42, -0.9], kR: [-0.3, -0.2, 0.8], hL: [0.16, 1.2, 0.95], hR: [-0.4, 0.95, 0.05], eL: [0.6, -0.8, 0], dL: [[0, 0.5, 0.8], [0, -0.2, 1]] },
  punch: { hip: [0, 0.95, 0], lean: 0.05, bend: 0.0, twist: -0.4, fL: [0.24, 0, 0.12, 0.2], fR: [-0.24, 0, -0.1, -0.4], hL: [0.3, 1.02, 0.18], eL: [1, -0.4, -0.3], hR: [-0.36, 1.72, 0.28], eR: [-0.9, -0.5, -0.1], dR: [[0, 1, 0.1], [1, 0, 0]] },
  safe: { hip: [0, 0.86, 0], lean: 0.35, bend: 0.1, fL: [0.34, 0, 0.05, 0.3], fR: [-0.34, 0, -0.05, -0.3], hL: [0.78, 1.18, 0.25], hR: [-0.78, 1.18, 0.25], eL: [0, -1, 0], eR: [0, -1, 0] },
  fist: { hip: [0, 0.93, 0], lean: -0.06, bend: -0.12, head: -0.3, fL: [0.22, 0, 0.1, 0.2], fR: [-0.24, 0, -0.1, -0.35], hL: [0.42, 1.0, 0.2], hR: [-0.3, 1.98, 0.18], eL: [0.9, -0.5, -0.3], eR: [-1, 0, 0.3], dR: [[0, 1, 0], [0, 0, 1]] },
  slump: { hip: [0, 0.97, 0], lean: 0.12, bend: 0.32, head: 0.55, fL: [0.16, 0, 0.06, 0.2], fR: [-0.16, 0, -0.06, -0.2], hL: [0.24, 0.98, 0.1], hR: [-0.24, 0.98, 0.1], eL: [1, 0, -0.5], eR: [-1, 0, -0.5] },
  stand: { hip: [0, 1.0, 0], lean: 0.02, bend: 0.06, fL: [0.15, 0, 0.05, 0.2], fR: [-0.15, 0, -0.03, -0.2], hL: [0.3, 0.93, 0.1], hR: [-0.3, 0.93, 0.08], eL: [0.8, 0, -0.8], eR: [-0.8, 0, -0.8] },
};
