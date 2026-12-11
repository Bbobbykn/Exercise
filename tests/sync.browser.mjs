// End-to-end check of online sync with three "phones" (browser contexts)
// against the Firebase emulators. Not part of the normal test run. To run:
//   npx firebase emulators:start --only auth,firestore --project demo-movewell
//   python3 -m http.server 8000      (in the repo folder)
//   FIREBASE_SDK_DIR=<node_modules/firebase> node tests/sync.browser.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = process.env.BASE ?? 'http://localhost:8000/';
const SDK_DIR = process.env.FIREBASE_SDK_DIR;
const CONFIG = `export const FIREBASE_CONFIG = { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-movewell', appId: 'demo', emulators: true };`;

// Start from empty emulators.
await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-movewell/accounts', { method: 'DELETE' });
await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-movewell/databases/(default)/documents', { method: 'DELETE' });

const browser = await chromium.launch();
const errors = [];
async function phone(name) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  await ctx.route('**/js/firebase-config.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: CONFIG }));
  await ctx.route('https://www.gstatic.com/firebasejs/**', (r) => {
    const file = new URL(r.request().url()).pathname.split('/').pop();
    r.fulfill({ contentType: 'text/javascript', body: readFileSync(`${SDK_DIR}/${file}`) });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(BASE);
  await page.waitForTimeout(3500); // launch screen
  page.ctx = ctx;
  return page;
}
const store = (page, fn, arg) => page.evaluate(async ([src, a]) => {
  const { store } = await import('./js/store.js?v=20261212langprofile');
  return new Function('store', 'a', `return (${src})(store, a)`)(store, a);
}, [fn.toString(), arg]);
async function until(what, fn, ms = 15000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`Timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 300));
  }
}
const step = (s) => console.log('✓', s);

// Phone A: practitioner who used the app on this phone before (name + PIN).
const A = await phone('A');
await A.click('[data-role=pro]');
await A.click('#toggle'); // create
await A.fill('#name', 'Dr Nok');
await A.fill('#email', 'nok@clinic.test');
await A.fill('#pin', 'secret1');
// Before going online, make a phone-only account with a patient and history.
await store(A, (s) => {
  const p = s.addPractitioner('Old Nok', '4321');
  s.addUser(p.id, { name: 'Kein Test', age: 75 }); // gets a name + patient ID login
  const u = s.addUser(p.id, { name: 'Somchai', age: 70, notes: 'Bad knee' });
  u.program.push(s.newProgramItem('squat', 110));
  s.updateUser(u.id, { program: u.program });
  s.addSession({ userId: u.id, exerciseId: 'squat', reps: 6, completed: true });
  s.addAppointment({ userId: u.id, practitionerId: p.id, date: '2030-01-05', time: '09:00', place: 'Room 1', note: 'Check' });
});
await A.click('#go');
await A.waitForSelector('text=Bring your patients online');
step('online sign-up offers to move patients from this phone');
await A.click('[data-pick="Old Nok"]');
await A.fill('#pin', '4321');
await A.click('button[type=submit]');
await A.waitForSelector('text=Somchai');
const code = await store(A, (s) => s.raw().users.find((u) => u.name === 'Somchai').code);
step(`patients moved (Somchai, patient ID ${code})`);

// Phone B: the same practitioner on a new phone.
const B = await phone('B');
await B.click('[data-role=pro]');
await B.fill('#name', 'nok@clinic.test');
await B.fill('#pin', 'secret1');
await B.click('#go');
await B.waitForSelector('text=Somchai', { timeout: 15000 });
const onB = await until('history on phone B', () => store(B, (s) => {
  const u = s.raw().users.find((x) => x.name === 'Somchai');
  return u && s.sessionsOf(u.id).length === 1 && s.appointmentsOf(u.id).length === 1 && u.program.length === 1 && u;
}));
assert.equal(onB.notes, 'Bad knee');
step('second phone shows the patient, plan, check-up and workout history');

// Phone C: Somchai signs up on his own phone with the patient ID.
const C = await phone('C');
await C.click('[data-role=user]');
await C.click('#signup');
await C.fill('#name', 'Somchai');
await C.fill('#un', 'somchai.k');
await C.fill('#em', 'somchai@mail.test');
await C.fill('#pw', 'secret2');
await C.fill('#pw2', 'secret2');
await C.fill('#pid', code);
await C.click('#go');
await C.waitForSelector('text=You are linked to Dr Nok', { timeout: 15000 });
step('patient signs up with the ID and is linked to the practitioner');
await C.click('#go');
await C.waitForSelector('.tabbar');
const plan = await store(C, (s) => s.raw().users.find((u) => u.username === 'somchai.k')?.program.length);
assert.equal(plan, 1);
step('patient sees the plan');

// Practitioner changes the plan on phone B -> patient phone C.
await store(B, (s) => {
  const u = s.raw().users.find((x) => x.name === 'Somchai');
  s.updateUser(u.id, { program: [...u.program, s.newProgramItem('sitToStand', 160)] });
});
await until('new plan on phone C', () => store(C, (s) => s.raw().users.find((u) => u.username === 'somchai.k')?.program.length === 2));
step('plan change on one phone reaches the patient');

// Patient works out offline -> practitioner sees it once back online.
await C.ctx.setOffline(true);
await store(C, (s) => {
  const u = s.raw().users.find((x) => x.username === 'somchai.k');
  s.addSession({ userId: u.id, exerciseId: 'sitToStand', reps: 10, completed: true });
});
await C.waitForTimeout(1500);
await C.ctx.setOffline(false);
await until('offline workout on phone A', () => store(A, (s) => {
  const u = s.raw().users.find((x) => x.name === 'Somchai');
  return s.sessionsOf(u.id).length === 2;
}), 30000);
step('workout done offline arrives after reconnecting');

// Pain/effort check added after the workout reaches the practitioner too.
await store(C, (s) => {
  const u = s.raw().users.find((x) => x.username === 'somchai.k');
  const w = s.sessionsOf(u.id).find((x) => x.exerciseId === 'sitToStand');
  s.updateSession(w.id, { pain: 7, effort: 'tooHard' });
});
await until('pain check on phone A', () => store(A, (s) => {
  const u = s.raw().users.find((x) => x.name === 'Somchai');
  const w = s.sessionsOf(u.id).find((x) => x.exerciseId === 'sitToStand');
  return w?.pain === 7 && w.effort === 'tooHard';
}), 20000);
step('pain and effort check added after a workout reaches the practitioner');
assert.ok(await A.isVisible('text=Somchai'));

// Patient signs in on another new phone with username + password.
const D = await phone('D');
await D.click('[data-role=user]');
await D.fill('#un', 'somchai.k');
await D.fill('#pw', 'secret2');
await D.click('#go');
await D.waitForSelector('.tabbar', { timeout: 15000 });
await until('history on phone D', () => store(D, (s) => {
  const u = s.raw().users.find((x) => x.username === 'somchai.k');
  return u && s.sessionsOf(u.id).length === 2;
}));
step('patient signs in on a new phone and has their history');

// Another practitioner can't add a patient who already has one.
const E = await phone('E');
await E.click('[data-role=pro]');
await E.click('#toggle');
await E.fill('#name', 'Dr Other');
await E.fill('#email', 'other@clinic.test');
await E.fill('#pin', 'secret3');
await E.click('#go');
await E.waitForSelector('.tabbar');
await E.click('[data-tab=add]');
await E.fill('#linkId', code);
await E.click('#linkGo');
await E.waitForSelector('text=already with another practitioner');
const leaked = await store(E, (s) => s.raw().users.some((u) => u.name === 'Somchai'));
assert.equal(leaked, false);
step('another practitioner cannot add or see the patient');

// Demo accounts still work on this phone only.
await E.click('[data-tab=profile]');
await E.click('#out');
await E.click('[data-role=pro]');
await E.fill('#name', 'Demo Practitioner');
await E.fill('#pin', '1234');
await E.click('#go');
await E.waitForSelector('text=Mary');
step('demo practitioner (name + PIN) still works with online accounts on');

// A patient the practitioner added (name + patient ID login) signs in on a
// phone that has never seen them.
const keinCode = await store(A, (s) => s.raw().users.find((u) => u.name === 'Kein Test').code);
await until('ID login made online', () => store(A, (s) => Boolean(s.raw().users.find((u) => u.name === 'Kein Test').authUid)));
const G = await phone('G');
await G.click('[data-role=user]');
await G.fill('#un', 'Kein');
await G.fill('#pw', keinCode);
await G.click('#go');
await G.waitForSelector('.tabbar', { timeout: 15000 });
assert.equal(await store(G, (s) => s.raw().users.find((u) => u.name === 'Kein Test')?.practitionerId === s.raw().practitioners.find((p) => p.name === 'Dr Nok')?.id), true);
step('name + patient ID login works on a new phone');
await G.click('[data-tab=profile]');
await G.click('#out');
await G.click('[data-role=user]');
await G.fill('#un', 'kein test@gmail.com');
await G.fill('#pw', '0000');
await G.click('#go');
await G.waitForSelector('#err:not(:empty)');
step('wrong patient ID is refused');

// A patient account kept on one phone moves online at sign-in, and the
// practitioner then adds them by patient ID.
const F = await phone('F');
const fCode = await store(F, async (s) => (await s.createAccount({ name: 'Malee', username: 'malee', email: 'malee@mail.test', password: 'secret4' })).user.code);
await F.click('[data-role=user]');
await F.fill('#un', 'malee');
await F.fill('#pw', 'secret4');
await F.click('#go');
await F.waitForSelector('text=Use MoveWell on any phone');
await F.click('#go');
await F.waitForSelector('.tabbar', { timeout: 15000 });
step('patient account on one phone moves online at sign-in');
await A.click('[data-tab=add]');
await A.fill('#linkId', fCode);
await A.click('#linkGo');
await A.waitForSelector('text=Username malee', { timeout: 15000 });
await until('practitioner on patient phone F', () => store(F, (s) => s.raw().users.find((u) => u.name === 'Malee')?.practitionerId === s.raw().practitioners.find((p) => p.name === 'Dr Nok')?.id));
step('practitioner adds the patient by ID; patient phone shows the practitioner');
// The patient's open screen redraws when the practitioner changes the plan.
await F.click('[data-tab=home]');
await store(A, (s) => {
  const u = s.raw().users.find((x) => x.name === 'Malee');
  s.updateUser(u.id, { program: [s.newProgramItem('marching', 130)] });
});
await F.waitForSelector('text=Marching', { timeout: 15000 });
step('patient home screen updates by itself when the plan changes');

// Patients change the email they sign in with.
// 1. Name + patient ID login (Kein, on phone G): the new email works on any phone.
await G.fill('#un', 'Kein');
await G.fill('#pw', keinCode);
await G.click('#go');
await G.waitForSelector('.tabbar', { timeout: 15000 });
await G.click('[data-tab=profile]');
await G.click('#changeEmail');
await G.fill('#em', 'kein.real@mail.test');
await G.fill('#pw', keinCode);
await G.click('#go');
await G.waitForSelector('text=kein.real@mail.test', { timeout: 15000 });
await until('new username on practitioner phone A', () => store(A, (s) => s.raw().users.find((u) => u.name === 'Kein Test')?.username === 'kein.real@mail.test'));
const H = await phone('H');
await H.click('[data-role=user]');
await H.fill('#un', 'kein.real@mail.test');
await H.fill('#pw', keinCode);
await H.click('#go');
await H.waitForSelector('.tabbar', { timeout: 15000 });
step('ID-login patient changes their sign-in email; it works on a new phone and the practitioner sees it');

// 2. Own online account (Somchai, phone D): confirmed by a link sent to the new email.
await D.click('[data-tab=profile]');
await D.click('#changeEmail');
await D.fill('#em', 'somchai.new@mail.test');
await D.fill('#pw', 'wrongpass');
await D.click('#go');
await D.waitForSelector('#err:not(:empty)');
await D.fill('#pw', 'secret2');
await D.click('#go');
await D.waitForSelector('text=somchai.new@mail.test', { timeout: 15000 }); // changed at once, back on Profile
const I = await phone('I');
await I.click('[data-role=user]');
await I.fill('#un', 'somchai.new@mail.test');
await I.fill('#pw', 'secret2');
await I.click('#go');
await I.waitForSelector('.tabbar', { timeout: 15000 });
assert.equal(await store(I, (s) => s.raw().users.find((u) => u.name === 'Somchai')?.email), 'somchai.new@mail.test');
await until('new email on practitioner phone A', () => store(A, (s) => s.raw().users.find((u) => u.name === 'Somchai')?.email === 'somchai.new@mail.test'));
step('online patient changes their email at once; signs in with it and the practitioner sees it');

// 3. Account on this phone only.
const J = await phone('J');
const local = await J.evaluate(async () => {
  globalThis.MOVEWELL_PHONE_ONLY = true;
  const { store } = await import('./js/store.js?v=20261212langprofile');
  const { changeSignInEmail } = await import('./js/auth.js?v=20261212langprofile');
  const u = (await store.createAccount({ name: 'Ploy', username: 'ploy', email: 'ploy@mail.test', password: 'secret5' })).user;
  const bad = await changeSignInEmail(u.id, 'ploy.new@mail.test', 'nope12');
  const ok = await changeSignInEmail(u.id, 'ploy.new@mail.test', 'secret5');
  return { bad: Boolean(bad.error), ok: ok.user?.email, again: Boolean(await store.checkPassword('ploy', 'secret5')) };
});
assert.deepEqual(local, { bad: true, ok: 'ploy.new@mail.test', again: true });
step('phone-only patient changes their sign-in email');

// Patients set up or change their username.
await D.click('#changeUn');
await D.fill('#un', 'somchai2');
await D.click('#go');
await D.waitForSelector('text=somchai2', { timeout: 15000 });
await G.click('#changeUn');
await G.fill('#un', 'somchai2');
await G.click('#go');
await G.waitForSelector('#err:not(:empty)');
await G.fill('#un', 'keinr');
await G.click('#go');
await G.waitForSelector('text=keinr', { timeout: 15000 });
const K = await phone('K');
await K.click('[data-role=user]');
await K.fill('#un', 'somchai2');
await K.fill('#pw', 'secret2');
await K.click('#go');
await K.waitForSelector('.tabbar', { timeout: 15000 });
await K.click('[data-tab=profile]');
await K.click('#out');
await K.click('[data-role=user]');
await K.fill('#un', 'keinr');
await K.fill('#pw', keinCode);
await K.click('#go');
await K.waitForSelector('.tabbar', { timeout: 15000 });
await until('new usernames on practitioner phone A', () => store(A, (s) => {
  const r = s.raw().users;
  return r.find((u) => u.name === 'Somchai')?.username === 'somchai2' && r.find((u) => u.name === 'Kein Test')?.username === 'keinr';
}));
step('patients change their username (taken ones refused); new usernames sign in on a new phone');

const real = errors.filter((e) => !/Service Worker registration blocked|ERR_INTERNET_DISCONNECTED|transport errored/.test(e));
console.log(real.length ? 'Console warnings:\n' + real.join('\n') : 'No console errors');
await browser.close();
