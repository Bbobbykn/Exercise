// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { demoOA, easyTarget, DEMO_OA_EMAIL } from '../js/demo-oa.js';
import { EXERCISES } from '../js/exercises.js';
import { planAdherence } from '../js/care.js';
import { ymd, addDays } from '../js/schedule.js';

const now = new Date(2026, 11, 14, 13, 0);
let n = 0;
const made = demoOA({ practitionerId: 'tim', now, newId: () => `i${n++}`, code: '4321' });

test('every exercise, easy targets, 2 sets of 10 (10 each leg)', () => {
  const { user } = made;
  assert.equal(user.email, DEMO_OA_EMAIL);
  assert.equal(user.program.length, Object.keys(EXERCISES).length);
  for (const it of user.program) {
    const ex = EXERCISES[it.exerciseId];
    assert.equal(it.sets, 2);
    assert.equal(it.reps, ex.side === 'either' ? 20 : 10);
    const t = easyTarget(ex);
    assert.equal(it.target, t);
    assert.ok(ex.direction < 0 ? t > ex.defaultTarget : t < ex.defaultTarget, ex.id);
    assert.ok(t >= ex.targetRange[0] && t <= ex.targetRange[1], ex.id);
  }
});

test('about three months of workouts up to yesterday, none today', () => {
  const days = made.sessions.map((s) => ymd(new Date(s.date)));
  assert.ok(!days.includes(ymd(now)));
  assert.ok(days.includes(ymd(addDays(now, -1))));
  assert.ok(days.sort()[0] <= ymd(addDays(now, -88)));
  const rate = planAdherence(made.user.program, made.sessions, 90, addDays(now, -1));
  assert.ok(rate >= 65 && rate <= 95, `adherence ${rate}`);
});
