// Browser check: on a phone with an ultra-wide back lens, zooming out switches to it (ending at 0.5x) and back, with one camera on at a time.
// Needs a local server on :8765 (python3 -m http.server 8765), /tmp/zt/fig.y4m and /tmp/zt/lm.json. Run: node tests/camera-wide.browser.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const LM = fs.readFileSync('/tmp/zt/lm.json', 'utf8');
(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/zt/fig.y4m'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['camera'], serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  await ctx.addInitScript(() => { if (!navigator.mediaDevices) return; window.__c = []; window.__s = []; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => { window.__c.push(JSON.stringify(c.video)); const v = { ...c.video }; delete v.deviceId; const s = await g({ ...c, video: v }); window.__s.push(s); return s; };
    navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', label: 'Front Camera', deviceId: 'f' }, { kind: 'videoinput', label: 'Back Camera', deviceId: 'b' }, { kind: 'videoinput', label: 'Back Ultra Wide Camera', deviceId: 'wide1' }]; });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.route('**/js/firebase-config.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const FIREBASE_CONFIG = null;' }));
  await page.route('**/vision_bundle.mjs', (r) => r.fulfill({ contentType: 'text/javascript', body: `const LM=${LM};
    export const FilesetResolver={forVisionTasks:async()=>({})};
    export const PoseLandmarker={createFromOptions:async()=>({detectForVideo:()=>({landmarks:[LM]}),detect:()=>({landmarks:[LM]})})};` }));
  await page.route('**/*', (r) => /localhost/.test(r.request().url()) || r.request().url().includes('vision_bundle') ? r.fallback() : r.abort());
  await page.goto('http://localhost:8765/');
  await page.evaluate(() => sessionStorage.setItem('exerciseApp.v1.who', JSON.stringify({ role: 'user', id: 'u-demo' })));
  await page.reload(); await page.waitForTimeout(3500); await page.mouse.click(10, 10); await page.waitForTimeout(800);
  if (await page.locator('input[type=checkbox]').count()) { await page.locator('input[type=checkbox]').first().check(); await page.locator('button.btn').last().click(); await page.waitForTimeout(1000); }
  await page.locator('[data-start]').first().click(); await page.waitForTimeout(1000); await page.locator('#go').click(); await page.waitForTimeout(2500);
  const live = () => page.evaluate(() => window.__s.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length);
  await page.click('#flip'); await page.waitForTimeout(2500);
  const out = [];
  for (let i = 0; i < 10; i++) { if (await page.isDisabled('#zoomOut')) break; await page.click('#zoomOut'); await page.waitForTimeout(1500); out.push(await page.textContent('#zoomLevel')); }
  console.log('levels', out.join(' '), 'live', await live());
  await page.screenshot({ path: '/tmp/zt/wide-out.png' });
  console.log('gum', await page.evaluate(() => window.__c));
  for (let i = 0; i < 4; i++) { await page.click('#zoomIn'); await page.waitForTimeout(1500); }
  console.log('after zoom in', await page.textContent('#zoomLevel'), 'live', await live(), 'last gum', await page.evaluate(() => window.__c.at(-1)));
  await page.click('#stop'); await page.waitForTimeout(2000);
  console.log('after leaving live', await live());
  await browser.close();
})();
