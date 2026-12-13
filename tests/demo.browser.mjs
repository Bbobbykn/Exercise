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
  const { store } = await import('./js/store.js?v=20261213hist');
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

// Practitioner makes an online account, then adds demo group 1 with a password.
const A = await phone('A', '?demo');
await A.click('[data-role=pro]');
await A.click('#toggle');
await A.fill('#name', 'Doctor Chuchu');
await A.fill('#email', 'chuchu@clinic.test');
await A.fill('#pin', 'secret1');
const consent = await A.$('input[type=checkbox]');
if (consent) await consent.check();
await A.click('#go');
await A.waitForTimeout(2500);
await agree(A);
await A.click('[data-tab=profile]');
await A.click('#demo');
await A.click('[data-add="1"]');
assert.ok(await A.isVisible('text=The password needs at least 6 characters.'));
await A.fill('#demoPw', '111111');
await A.click('[data-add="1"]');
await A.waitForSelector('text=Remove demo patients (5)');
step('practitioner adds group 1 with a password');

const owned = await until('all five demo patients have their own online account', () => store(A, (s) => {
  const us = s.raw().users.filter((u) => u.demo);
  return us.length === 5 && us.every((u) => u.authUid) && us.map((u) => u.username);
}));
console.log('  ', owned.join(', '));
assert.ok(owned.includes('somchai@gmail.com'));
const sent = await store(A, (s) => s.raw().sessions.filter((x) => x.demo).length);
step(`${sent} demo workouts on the practitioner phone`);

// The patient signs in on another phone with first name @gmail.com + password.
const B = await phone('B');
await B.click('[data-role=user]');
await B.fill('#un', 'somchai@gmail.com');
await B.fill('#pw', '111111');
await B.click('#go');
await B.waitForTimeout(3000);
await agree(B);
const seen = await until('patient phone gets their workouts', () => store(B, (s) => {
  const u = s.raw().users.find((x) => x.name === 'Somchai Wongsawat');
  const n = u && s.raw().sessions.filter((x) => x.userId === u.id).length;
  return n > 50 && { n, plan: u.program.length, pro: u.practitionerId };
}));
step(`Somchai signs in on another phone: ${seen.n} workouts, ${seen.plan} exercises in the plan`);

// A second practitioner phone (same account) sees the patients and workouts.
const C = await phone('C');
await C.click('[data-role=pro]');
await C.fill('#name', 'chuchu@clinic.test');
await C.fill('#pin', 'secret1');
await C.click('#go');
await C.waitForTimeout(2000);
await agree(C);
const onC = await until('second practitioner phone gets all demo workouts', () => store(C, (s, n) => {
  const k = s.raw().sessions.filter((x) => x.demo).length;
  return k === n && k;
}, sent), 60000);
step(`same practitioner on a new phone sees 5 demo patients and ${onC} workouts`);

// Made-up history for a real patient of this practitioner.
await store(A, (s) => s.addUser(s.current.id, { name: 'Pope', age: 62 }));
await A.click('#back');
await A.click('#demo');
await A.click('#demoHist');
const hist = await store(A, (s) => s.raw().sessions.filter((x) => x.demo && s.user(x.userId)?.name === 'Pope').length);
assert.ok(hist > 20, `only ${hist} workouts for Pope`);
await until('other phone gets the real patient history', () => store(C, (s, n) => {
  const u = s.raw().users.find((x) => x.name === 'Pope');
  return u && u.program.length === 2 && s.raw().sessions.filter((x) => x.userId === u.id).length === n;
}, hist), 60000);
step(`real patient Pope gets ${hist} made-up workouts and a plan, on both phones`);

// Remove: the practitioner's list no longer has them.
await A.click('#demoOff');
await A.waitForTimeout(3000);
const left = await until('removed on the other phone too', () => store(C, (s) => s.raw().users.filter((u) => u.demo).length === 0 && 'gone'));
step(`remove demo patients: ${left} from both practitioner phones`);

await browser.close();
const bad = errors.filter((e) => !/Download the React DevTools|favicon/.test(e));
if (bad.length) console.log('Console warnings:\n' + bad.join('\n'));
