// node tools/dev/shot.mjs <page> <out.png> <js expression> [w h]
import { chromium } from 'playwright-core';
const [, , page, out, js, w = 1500, h = 1000] = process.argv;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } }); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 900)); }); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto(page); await p.waitForFunction('window.ready', null, { timeout: 60000 }); const r = await p.evaluate(js); if (r !== undefined) console.log(JSON.stringify(r)); await p.screenshot({ path: out }); await b.close();
