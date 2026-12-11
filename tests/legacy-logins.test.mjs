// Run with: node --test tests/*.test.mjs
// Patients made before username sign-in get <name>@gmail.com / <patient ID>.
import './phone-only.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyUsername } from '../js/accounts.js';

const KEY = 'exerciseApp.v1';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

// Data saved by an older version of the app: code-only patients, the old demo login.
mem.set(KEY, JSON.stringify({
  practitioners: [{ id: 'p1', name: 'Dr A', pin: '1234' }],
  users: [
    { id: 'u-demo', practitionerId: 'p1', name: 'Mary (demo)', code: '1111', username: 'mary', salt: 'demo-salt', passHash: 'x', program: [] },
    { id: 'a', practitionerId: 'p1', name: 'Bobby', code: '2222', program: [] },
    { id: 'b', practitionerId: 'p1', name: 'Bobby', code: '3333', program: [] },
    { id: 'c', practitionerId: 'p1', name: 'สมชาย', code: '4444', program: [] },
    { id: 'd', practitionerId: 'p1', name: 'Ann Lee', code: '5555', username: 'annlee', passHash: 'h', salt: 's', program: [] },
  ],
  sessions: [],
}));
const { store } = await import('../js/store.js?v=20261212langprofile');
const { signIn } = await import('../js/auth.js?legacy');

test('username rule', () => {
  assert.equal(legacyUsername('Bobby', '1111'), 'bobby@gmail.com');
  assert.equal(legacyUsername('Somchai K.', '1234'), 'somchaik@gmail.com');
  assert.equal(legacyUsername('Bobby', '2222', new Set(['bobby@gmail.com'])), 'bobby2222@gmail.com');
  assert.equal(legacyUsername('สมชาย', '4444'), 'patient4444@gmail.com');
});

test('old patients get name@gmail.com and their ID as password', async () => {
  assert.equal(store.user('u-demo').username, 'mary@gmail.com');
  assert.equal(store.user('a').username, 'bobby@gmail.com');
  assert.equal(store.user('b').username, 'bobby3333@gmail.com');
  assert.equal(store.user('c').username, 'patient4444@gmail.com');
  assert.equal(store.user('d').username, 'annlee'); // chose their own already
  assert.equal((await signIn('bobby@gmail.com', '2222')).user.id, 'a');
  assert.equal((await signIn('Mary@gmail.com', '1111')).user.id, 'u-demo');
  assert.ok((await signIn('bobby@gmail.com', '3333')).error);
  assert.ok((await signIn('mary', 'mary1234')).error);
});

test('patients the practitioner adds later get the same login', async () => {
  const u = store.addUser('p1', { name: 'Kein' });
  assert.equal(u.username, 'kein@gmail.com');
  assert.equal((await signIn('kein@gmail.com', u.code)).user.id, u.id);
  const u2 = store.addUser('p1', { name: 'Kein' });
  assert.equal(u2.username, `kein${u2.code}@gmail.com`);
});

test('a new password replaces the ID password', async () => {
  await store.setPassword('a', 'newpass1');
  assert.ok((await signIn('bobby@gmail.com', '2222')).error);
  assert.equal((await signIn('bobby@gmail.com', 'newpass1')).user.id, 'a');
});

test('sign-in forgives capitals, spaces and surnames for ID logins', async () => {
  const u = store.addUser('p1', { name: 'Keinna Somchai ' });
  assert.equal(u.username, 'keinnasomchai@gmail.com');
  for (const typed of ['keinna@gmail.com', ' Keinna ', 'KEINNA SOMCHAI@gmail.com', 'keinnasomchai@gmail.com']) {
    assert.equal((await signIn(typed, ` ${u.code} `)).user?.id, u.id, typed);
  }
  assert.ok((await signIn('keinna@gmail.com', '0000')).error);
  assert.ok((await signIn('bobby@gmail.com', u.code)).error);
});
