// Run with: node --test tests/*.test.mjs
// Patient sign up and sign in with a username and password (accounts kept on this phone).
import './phone-only.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSignup, MSG, cleanUsername, newPatientId, hashPassword, isPatientId } from '../js/accounts.js';
import { store } from '../js/store.js?v=20261212langprofile';
import { signUp, signIn, sendReset, online } from '../js/auth.js?v=20261212langprofile';

const good = { name: 'Somchai K', username: 'Somchai.K', email: 'somchai@gmail.com', password: 'secret1', confirm: 'secret1' };

test('sign-up form checks', () => {
  assert.equal(checkSignup(good), null);
  assert.equal(checkSignup({ ...good, name: ' ' }), MSG.name);
  assert.equal(checkSignup({ ...good, username: 'ab' }), MSG.username);
  assert.equal(checkSignup({ ...good, username: 'has space' }), MSG.username);
  assert.equal(checkSignup({ ...good, email: 'nope' }), MSG.email);
  assert.equal(checkSignup({ ...good, password: '123', confirm: '123' }), MSG.password);
  assert.equal(checkSignup({ ...good, confirm: 'other1' }), MSG.confirm);
  assert.equal(checkSignup({ ...good, patientId: '12a4' }), MSG.patientId);
  assert.equal(cleanUsername('  Mary '), 'mary');
  assert.ok(isPatientId('0042') && !isPatientId('123'));
});

test('patient IDs are 4 digits and never repeat', () => {
  const taken = [];
  for (let i = 0; i < 500; i++) taken.push(newPatientId(taken));
  assert.equal(new Set(taken).size, 500);
  assert.ok(taken.every((c) => /^\d{4}$/.test(c)));
});

test('passwords are stored hashed, not as text', async () => {
  const h = await hashPassword('secret1', 'salt');
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.notEqual(h, await hashPassword('secret1', 'other'));
});

test('without an online service, accounts live on this phone', () => assert.equal(online, false));

test('demo patient signs in with mary@gmail.com / 1111', async () => {
  const r = await signIn('Mary@gmail.com', '1111');
  assert.equal(r.user?.code, '1111');
  assert.equal((await signIn('mary@gmail.com', '1112')).error, MSG.wrong);
  assert.equal((await signIn('mary', 'mary1234')).error, MSG.wrong);
});

test('a patient signs up, gets a patient ID, then signs in', async () => {
  const r = await signUp(good);
  assert.ok(r.user, r.error);
  assert.equal(r.user.username, 'somchai.k');
  assert.equal(r.user.practitionerId, null);
  assert.match(r.user.code, /^\d{4}$/);
  assert.equal(JSON.stringify(r.user).includes('secret1'), false);
  assert.equal((await signUp({ ...good, email: 'x@y.co' })).error, MSG.taken);
  assert.equal((await signUp({ ...good, username: 'other' })).error, MSG.emailTaken);
  assert.equal((await signIn('SOMCHAI.K', 'secret1')).user.id, r.user.id);
});

test('practitioner adds a patient by their ID', async () => {
  const r = await signUp({ ...good, username: 'nid', email: 'nid@gmail.com' });
  assert.equal(store.linkPatient('p-demo', r.user.code).user.practitionerId, 'p-demo');
  assert.match(store.linkPatient('p-demo', r.user.code).error, /already one of your patients/);
  assert.match(store.linkPatient('p-other', r.user.code).error, /another practitioner/);
  assert.match(store.linkPatient('p-demo', '0000').error ?? '', /No patient/);
});

test('signing up with an ID from the practitioner keeps their plan', async () => {
  const made = store.addUser('p-demo', { name: 'Lek' });
  made.program.push(store.newProgramItem('squat', 115));
  const r = await signUp({ ...good, name: 'Lek', username: 'lek', email: 'lek@gmail.com', patientId: made.code });
  assert.equal(r.user.id, made.id);
  assert.equal(r.user.program.length, 1);
  assert.equal(r.user.practitionerId, 'p-demo');
  assert.equal((await signUp({ ...good, username: 'lek2', email: 'l2@gmail.com', patientId: made.code })).error, MSG.idClaimed);
  assert.equal((await signUp({ ...good, username: 'lek3', email: 'l3@gmail.com', patientId: '0001' })).error, MSG.idUnknown);
});

test('practitioner can set a new password', async () => {
  const u = store.userByUsername('lek');
  await store.setPassword(u.id, 'newpass');
  assert.equal((await signIn('lek', 'newpass')).user.id, u.id);
  assert.ok((await signIn('lek', 'secret1')).error);
});

test('forgot password explains reset email is not on yet', async () => {
  assert.match((await sendReset('lek')).error, /practitioner/);
});
