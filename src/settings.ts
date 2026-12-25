import type { MechId } from './input/mechanics'; import * as db from './save/db';
export interface Settings { mech: MechId; diff: number; window: number; assist: number; speed: number; vib: boolean; shake: boolean; text: number; cb: boolean; quality: 'auto' | 'low' | 'medium' | 'high'; cam: string; cine: boolean; zone: boolean; trail: boolean; hot: boolean; captions: boolean; tts: boolean; vol: number; music: number; injuries: boolean; replay: boolean; fast: boolean; taught: boolean }
export const DEF: Settings = { mech: 'classic', diff: 2, window: 1, assist: 0.3, speed: 1, vib: true, shake: true, text: 1, cb: false, quality: 'auto', cam: 'broadcast', cine: true, zone: true, trail: true, hot: true, captions: true, tts: false, vol: 0.8, music: 0.6, injuries: true, replay: true, fast: false, taught: false };
export const S: Settings = { ...DEF };
export async function loadSettings() { try { Object.assign(S, DEF, (await db.get<Partial<Settings>>('kv', 'settings')) ?? {}); } catch { /* private mode: defaults */ } apply(); }
export function apply() { const r = document.documentElement; r.style.setProperty('--fs', String(S.text)); r.classList.toggle('cb', S.cb); }
export function saveSettings() { apply(); db.put('kv', 'settings', { ...S }).catch(() => {}); }
export const quality = (): 'low' | 'medium' | 'high' => (S.quality !== 'auto' ? S.quality : matchMedia('(pointer:coarse)').matches ? 'medium' : 'high');
