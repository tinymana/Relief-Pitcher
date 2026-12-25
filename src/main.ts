import '@fontsource/saira-extra-condensed/600.css'; import '@fontsource/saira-extra-condensed/800.css'; import '@fontsource/barlow/400.css'; import '@fontsource/barlow/500.css'; import '@fontsource/barlow/600.css'; import './ui/style.css';
import { loadSettings } from './settings'; import { title } from './ui/app'; import * as A from './audio/audio';
addEventListener('pointerdown', () => A.unlock(), { passive: true }); addEventListener('keydown', () => A.unlock());
document.addEventListener('gesturestart', (e) => e.preventDefault()); document.addEventListener('visibilitychange', () => { if (document.hidden) A.crowdLevel(0, 0); });
loadSettings().then(() => title()); if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js').catch(() => {}); navigator.storage?.persist?.().catch?.(() => {}); (window as any).ready = true;
