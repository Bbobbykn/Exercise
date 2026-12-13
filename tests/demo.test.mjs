// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoGroup, demoAdherence, DEMO_GROUPS, DEMO_DAYS } from '../js/demo.js';
import { careFlags } from '../js/care.js';
import { EXERCISES } from '../js/exercises.js';

const now = new Date(2026, 11, 13, 18, 0);
let n = 0;
const opts = { practitionerId: 'p1', now, newId: () => `id${n++}`, newCode: (taken) => String(1000 + taken.length) };

test('each group has five made-up patients marked as demo, with plans from real exercises', () => {
  for (const g of [1, 2]) {
    const { users, sessions, appointments } = demoGroup(g, opts);
    assert.equal(users.length, 5);
    assert.equal(new Set(users.map((u) => u.code)).size, 5);
    for (const u of users) {
      assert.equal(u.demo, true);
      assert.equal(u.practitionerId, 'p1');
      assert.ok(u.age >= 60 && u.age <= 90);
      for (const it of u.program) assert.ok(EXERCISES[it.exerciseId], it.exerciseId);
    }
    assert.ok(sessions.every((s) => s.demo && users.some((u) => u.id === s.userId)));
    assert.ok(appointments.every((a) => a.practitionerId === 'p1' && a.date > '2026-12-13'));
  }
  assert.equal(DEMO_GROUPS[1].length + DEMO_GROUPS[2].length, 10);
});

test('history goes back about two months and never into the future', () => {
  const { sessions } = demoGroup(1, opts);
  const first = new Date(sessions[0].date);
  assert.ok((now - first) / 86400000 <= DEMO_DAYS);
  assert.ok((now - first) / 86400000 >= DEMO_DAYS - 3);
  assert.ok(sessions.every((s) => new Date(s.date) <= now));
});

test('a mix of adherence in every group: high, middle and poor', () => {
  for (const g of [1, 2]) {
    const { users, sessions } = demoGroup(g, opts);
    const rates = users.map((u) => demoAdherence(u, sessions, now));
    assert.ok(rates.some((r) => r >= 80), `group ${g}: ${rates}`);
    assert.ok(rates.some((r) => r >= 40 && r < 75), `group ${g}: ${rates}`);
    assert.ok(rates.some((r) => r < 25), `group ${g}: ${rates}`);
  }
});

test('the same day gives the same history', () => {
  const a = demoGroup(2, { ...opts, newId: (() => { let i = 0; return () => `a${i++}`; })() });
  const b = demoGroup(2, { ...opts, newId: (() => { let i = 0; return () => `a${i++}`; })() });
  assert.deepEqual(a, b);
});

test('the practitioner sees flags: rising pain in group 1, felt unwell in group 2', () => {
  const kinds = (g) => {
    const { users, sessions } = demoGroup(g, opts);
    return users.flatMap((u) => careFlags(sessions.filter((s) => s.userId === u.id).reverse(), (x) => x, now).map((f) => f.kind));
  };
  assert.ok(kinds(1).some((k) => k === 'pain' || k === 'painRising'));
  assert.ok(kinds(2).includes('unwell'));
});

test('made-up history for real patients keeps their own workouts and plan ids', async () => {
  const { demoHistory } = await import('../js/demo.js');
  let i = 0;
  const newId = () => `h${i++}`;
  const real = [
    { id: 'kein', name: 'Kein', program: [{ id: 'k1', exerciseId: 'squat', sets: 2, reps: 8, target: 110, days: [1, 3, 5], startDate: '2026-12-11' }] },
    { id: 'pope', name: 'Pope', program: [] },
  ];
  const own = [{ id: 'r1', userId: 'kein', date: new Date(2026, 11, 7, 9).toISOString(), completed: true }];
  const { plans, sessions } = demoHistory(real, { now, newId, sessions: own });
  assert.equal(plans.kein[0].id, 'k1');
  assert.ok(plans.kein[0].startDate < '2026-10-20');
  assert.equal(plans.pope.length, 2);
  assert.ok(sessions.every((s) => s.demo));
  assert.ok(!sessions.some((s) => s.userId === 'kein' && s.date.startsWith('2026-12-07')));
  assert.ok(sessions.filter((s) => s.userId === 'kein').every((s) => s.programItemId === 'k1'));
  assert.ok(sessions.filter((s) => s.userId === 'pope').length > 30);
});
