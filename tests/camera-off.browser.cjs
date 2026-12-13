// Browser check: the camera turns off when leaving an exercise, even while it is still starting.
// Needs a local server on :8765 (python3 -m http.server 8765) and /tmp/zt/fig.y4m (any y4m clip). Run: node tests/camera-off.browser.cjs
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/zt/fig.y4m'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'], serviceWorkers: 'block' });
  await ctx.addInitScript(() => { if (!navigator.mediaDevices) return; window.__s = []; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => { await new Promise((r) => setTimeout(r, window.__delay ?? 0)); const s = await g(c); window.__s.push(s); return s; }; });
  const page = await ctx.newPage();
  await page.route('**/js/firebase-config.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export const FIREBASE_CONFIG = null;' }));
  await page.route('**/vision_bundle.mjs', (r) => r.fulfill({ contentType: 'text/javascript', body: `export const FilesetResolver={forVisionTasks:async()=>({})};
    export const PoseLandmarker={createFromOptions:async()=>{await new Promise(r=>setTimeout(r,window.__modelDelay??0));return {detectForVideo:()=>({landmarks:[]}),detect:()=>({landmarks:[]})}}};` }));
  await page.route('**/*', (r) => /localhost/.test(r.request().url()) || r.request().url().includes('vision_bundle') ? r.fallback() : r.abort());
  await page.goto('http://localhost:8765/');
  await page.evaluate(() => sessionStorage.setItem('exerciseApp.v1.who', JSON.stringify({ role: 'user', id: 'u-demo' })));
  await page.reload(); await page.waitForTimeout(3500); await page.mouse.click(10, 10); await page.waitForTimeout(800);
  if (await page.locator('input[type=checkbox]').count()) { await page.locator('input[type=checkbox]').first().check(); await page.locator('button.btn').last().click(); await page.waitForTimeout(1000); }
  const live = () => page.evaluate(() => window.__s.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length);
  const run = async (label, setup, waitBeforeStop) => {
    await page.evaluate(setup);
    await page.locator('[data-start]').first().click(); await page.waitForTimeout(1000); await page.locator('#go').click();
    await page.waitForTimeout(waitBeforeStop);
    await page.click('#stop');
    await page.waitForTimeout(4000);
    console.log(label, 'live tracks after leaving:', await live(), 'home?', await page.locator('[data-start]').count() > 0);
  };
  await run('slow camera, leave while starting', () => { window.__delay = 2500; window.__modelDelay = 0; }, 500);
  await run('slow tracker, leave while loading', () => { window.__delay = 0; window.__modelDelay = 2500; }, 800);
  await run('normal, leave after start', () => { window.__delay = 0; window.__modelDelay = 0; }, 2000);
  await browser.close();
})();
