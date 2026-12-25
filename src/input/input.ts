// Keyboard, mouse/touch buttons and gamepads (Xbox and PlayStation layouts) mapped to one set of actions.
export type Action = 'throw' | 'accept' | 'shake' | 'next' | 'prev' | 'camera' | 'pause' | 'replay' | 'back' | `pitch${number}`;
export interface PadFrame { ax: number; ay: number; rx: number; ry: number; pressed: Action[] }
export const KEYS: Record<string, Action> = { Space: 'throw', Enter: 'throw', KeyF: 'accept', KeyG: 'shake', KeyE: 'next', KeyQ: 'prev', KeyC: 'camera', Escape: 'pause', KeyP: 'pause', KeyR: 'replay', Backspace: 'back', Digit1: 'pitch0', Digit2: 'pitch1', Digit3: 'pitch2', Digit4: 'pitch3', Digit5: 'pitch4', Digit6: 'pitch5', Digit7: 'pitch6' };
/** Standard mapping: 0 A/✕, 1 B/○, 2 X/□, 3 Y/△, 4-5 bumpers, 6-7 triggers, 8 view/share, 9 menu/options, 12-15 d-pad. */
export const PAD: Record<number, Action> = { 0: 'throw', 1: 'back', 2: 'accept', 3: 'shake', 4: 'prev', 5: 'next', 7: 'throw', 8: 'camera', 9: 'pause', 11: 'replay' };
export const padKind = (id: string): 'ps' | 'xbox' | 'pad' => (/xbox|045e|xinput/i.test(id) ? 'xbox' : /054c|dualshock|dualsense|playstation|^wireless controller/i.test(id) ? 'ps' : 'pad');
export const padLabel = (k: 'ps' | 'xbox' | 'pad', a: 'throw' | 'accept' | 'shake') => ({ ps: { throw: '✕', accept: '□', shake: '△' }, xbox: { throw: 'A', accept: 'X', shake: 'Y' }, pad: { throw: '1', accept: '3', shake: '4' } })[k][a];
const dz = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);
/** Turns raw gamepad state into actions; edge-triggered using the previous frame. */
export function readPad(gp: { axes: readonly number[]; buttons: readonly { pressed: boolean }[] }, prev: boolean[]): { f: PadFrame; now: boolean[] } {
  const now = gp.buttons.map((b) => b.pressed), pressed: Action[] = []; for (const [i, a] of Object.entries(PAD)) if (now[+i] && !prev[+i]) pressed.push(a); let ax = dz(gp.axes[0] ?? 0), ay = -dz(gp.axes[1] ?? 0); if (now[14]) ax = -1; if (now[15]) ax = 1; if (now[12]) ay = 1; if (now[13]) ay = -1; return { f: { ax, ay, rx: dz(gp.axes[2] ?? 0), ry: -dz(gp.axes[3] ?? 0), pressed }, now };
}
export class Input {
  private down = new Set<string>(); private prev: boolean[] = []; padId = ''; private on: ((a: Action) => void) | null = null; /** The throw key or button came up. */ onLift: (() => void) | null = null; enabled = true;
  constructor() {
    addEventListener('keydown', (e) => { if (!this.on || !this.enabled) return; const t = e.target as HTMLElement; if (t && /INPUT|SELECT|TEXTAREA/.test(t.tagName)) return; if (/^(Arrow|Key[WASD]$)/.test(e.code)) { this.down.add(e.code); e.preventDefault(); } if (e.repeat) return; const a = KEYS[e.code]; if (a) { e.preventDefault(); this.on(a); } });
    addEventListener('keyup', (e) => { this.down.delete(e.code); if (KEYS[e.code] === 'throw') this.onLift?.(); }); addEventListener('blur', () => { this.down.clear(); this.onLift?.(); }); addEventListener('gamepadconnected', (e) => { this.padId = (e as GamepadEvent).gamepad.id; }); addEventListener('gamepaddisconnected', () => { this.padId = ''; });
  }
  listen(f: ((a: Action) => void) | null, lift: (() => void) | null = null) { this.on = f; this.onLift = lift; this.down.clear(); }
  poll(): PadFrame { const f: PadFrame = { ax: 0, ay: 0, rx: 0, ry: 0, pressed: [] }; const k = (c: string) => this.down.has(c); if (k('ArrowLeft') || k('KeyA')) f.ax--; if (k('ArrowRight') || k('KeyD')) f.ax++; if (k('ArrowUp') || k('KeyW')) f.ay++; if (k('ArrowDown') || k('KeyS')) f.ay--; const gp = navigator.getGamepads?.().find((g) => g); if (gp) { const { f: p, now } = readPad(gp, this.prev); const up = [0, 7].some((i) => this.prev[i] && !now[i]); this.prev = now; if (up && this.enabled) this.onLift?.(); if (this.on && this.enabled) p.pressed.forEach((a) => this.on!(a)); f.ax += p.ax; f.ay += p.ay; f.rx = p.rx; f.ry = p.ry; f.pressed = p.pressed; } return f; }
  rumble(strong: number, ms: number) { const gp = navigator.getGamepads?.().find((g) => g) as any; gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.6 }).catch(() => {}); if (!gp) navigator.vibrate?.(ms * strong); }
}
