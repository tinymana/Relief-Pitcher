import * as THREE from 'three';
import '@fontsource/saira-extra-condensed/800.css';
import { loadAthletes, Athlete, CLIPS, sample, Look, STANDS, pose } from '../../src/render/athlete';
const look: Look = { skin: '#c68f6b', hair: '#241810', beard: .5, eyeBlack: false, jersey: '#e8e8e6', pants: '#e4e4e0', trim: '#14233f', accent: '#c4202b', cap: '#14233f', brim: '#c4202b', under: '#16233c', shoe: '#17181c', belt: '#17181c', leather: '#4a2c1a', pinstripe: 0, number: 47, name: 'Calloway', word: 'Relief', height: 1.88, bulk: 1 };
const W = 1500, H = 1000, r = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); r.toneMapping = THREE.ACESFilmicToneMapping; r.setScissorTest(true);
const sc = new THREE.Scene(); sc.background = new THREE.Color('#5a6b7c'); sc.add(new THREE.HemisphereLight('#cfe0ff', '#5a4a38', 1.4)); const sun = new THREE.DirectionalLight('#fff1dd', 3); sun.position.set(3, 5, 4); sc.add(sun);
const g = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: '#8a5a3a' })); g.rotation.x = -Math.PI / 2; sc.add(g);
(window as any).go = async (spec: { clip?: string; st?: string; f: number; mirror?: boolean; yaw: number; dist: number; ty: number; h?: number; gear?: any[]; pin?: number; lod?: any; bat?: boolean }[], cols: number) => {
  await document.fonts.load('800 40px "Saira Extra Condensed"'); await loadAthletes('/public/assets/models/'); r.setViewport(0, 0, W, H); const rows = Math.ceil(spec.length / cols), w = W / cols, h = H / rows;
  for (let i = 0; i < spec.length; i++) { const s = spec[i]; const a = new Athlete({ ...look, pinstripe: s.pin ?? 0 }, s.lod ?? 0, s.bat ? '#a01c24' : undefined); a.wear(...(s.gear ?? ['cap', 'gloveL'])); if (s.bat) a.wear('bat'); sc.add(a.root);
    if (s.st) a.apply(pose(a, STANDS[s.st])); if (s.clip) { sample(CLIPS[s.clip], s.f, a.pose); if (s.mirror) a.pose.mirror(); a.apply(); } if (s.bat) { a.root.updateMatrixWorld(true); a.holdBat('R'); }
    const c = new THREE.PerspectiveCamera(26, w / h, .1, 100), y = s.yaw * Math.PI / 180, p = a.bones[0].getWorldPosition(new THREE.Vector3()); c.position.set(p.x + Math.sin(y) * s.dist, s.ty + (s.h ?? .3), p.z + Math.cos(y) * s.dist); c.lookAt(p.x, s.ty, p.z);
    const X = (i % cols) * w, Y = H - (Math.floor(i / cols) + 1) * h; r.setViewport(X, Y, w, h); r.setScissor(X, Y, w, h); r.render(sc, c); sc.remove(a.root); }
  return true; };
(window as any).ready = true;
