// End-to-end check of demo patients online (Profile > Demo patients) against
// the Firebase emulators. Not part of the normal test run. To run:
//   npx firebase emulators:start --only auth,firestore --project demo-movewell
//   python3 -m http.server 8000      (in the repo folder)
//   FIREBASE_SDK_DIR=<node_modules/firebase> node tests/demo.browser.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.env.BASE ?? 'http://localhost:8000/';
const SDK_DIR = process.env.FIREBASE_SDK_DIR;
const CONFIG = `export const FIREBASE_CONFIG = { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-movewell', appId: 'demo', emulators: true };`;

await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-movewell/accounts', { method: 'DELETE' });
await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-movewell/databases/(default)/documents', { method: 'DELETE' });

const browser = await chromium.launch();
const errors = [];
async function phone(name, path = '') {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  await ctx.route('**/js/firebase-config.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: CONFIG }));
  await ctx.route('https://www.gstatic.com/firebasejs/**', (r) => {
    const file = new URL(r.request().url()).pathname.split('/').pop();
    r.fulfill({ contentType: 'text/javascript', body: readFileSync(`${SDK_DIR}/${file}`) });
  });
  await ctx.addInitScript(() => localStorage.setItem('movewell.lang', 'en'));
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + path);
  await page.waitForTimeout(3500);
  return page;
}
const store = (page, fn, arg) => page.evaluate(async ([src, a]) => {
  const { store } = await import('./js/store.js?v=20261214min05e');
  return new Function('store', 'a', `return (${src})(store, a)`)(store, a);
}, [fn.toString(), arg]);
async function until(what, fn, ms = 30000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`Timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 500));
  }
}
const step = (s) => console.log('✓', s);
const agree = async (page) => {
  const box = await page.$('input[type=checkbox]');
  if (box) { await box.check(); await page.click('text=Agree and continue'); await page.waitForTimeout(800); }
};

const A = await phone('A');
await A.click('[data-role=pro]');
await A.click('#toggle');
await A.fill('#name', 'Doctor Tim');
await A.fill('#email', 'tim@clinic.test');
await A.fill('#pin', 'secret1');
const consent = await A.$('input[type=checkbox]');
if (consent) await consent.check();
await A.click('#go');
await A.waitForTimeout(2500);
await agree(A);
await A.click('[data-tab=profile]');
await A.click('#demoOA');
await A.fill('#oaPw', '111111');
await A.click('#oaGo');
const made = await until('Demo-OA patient gets demo@gmail.com online', () => store(A, (s) => {
  const u = s.raw().users.find((x) => x.name === 'Demo-OA patient');
  return u?.authUid && { email: u.username, plan: u.program.length, n: s.raw().sessions.filter((x) => x.userId === u.id).length };
}));
step(`practitioner adds Demo-OA patient: ${made.email}, ${made.plan} exercises, ${made.n} workouts`);
assert.equal(made.email, 'demo@gmail.com');
await A.click('[data-tab=profile]');
assert.equal(await A.$('#demoOA'), null);
step('the Profile row goes away once added');

console.log('  A sync:', await A.evaluate(async () => (await import('./js/sync.js?v=20261214min05e')).syncStatus()));
const B = await phone('B');
await B.click('[data-role=user]');
await B.fill('#un', 'demo@gmail.com');
await B.fill('#pw', '111111');
await B.click('#go');
await B.waitForTimeout(3000);
await agree(B);
const seen = await until('patient phone gets all workouts', () => store(B, (s, n) => {
  const u = s.raw().users.find((x) => x.name === 'Demo-OA patient');
  return u && s.raw().sessions.filter((x) => x.userId === u.id).length === n && u.program.length;
}, made.n), 240000);
step(`demo@gmail.com signs in on another phone and sees ${seen} exercises and all ${made.n} workouts`);
await B.screenshot({ path: '/tmp/oa-patient.png' });
await browser.close();
