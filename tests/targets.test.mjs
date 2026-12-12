// Run with: node --test tests/*.test.mjs
// Per-patient target angles: a practitioner can make an exercise easier (or
// harder) for one patient, e.g. a shallower squat after knee surgery.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, RepCounter, countingRules, itemTarget, isPersonalTarget, formChecks, LM } from '../js/exercises.js';
import { patientDoc, fingerprints, changedFields, applyPatientDoc } from '../js/cloudmap.js';

const ALL = Object.keys(EXERCISES);

test('a plan item without its own target uses the exercise default', () => {
  for (const id of ALL) {
    const ex = EXERCISES[id];
    for (const item of [{}, { target: undefined }, { target: null }, { target: '' }, { target: 'abc' }, undefined]) {
      assert.equal(itemTarget(ex, item), ex.defaultTarget, `${id} ${JSON.stringify(item)}`);
    }
    assert.equal(isPersonalTarget(ex, {}), false);
  }
});

test("the patient's own target is used, rounded and kept in range", () => {
  const sq = EXERCISES.squat;
  assert.equal(itemTarget(sq, { target: 130 }), 130);
  assert.equal(itemTarget(sq, { target: '128.6' }), 129);
  assert.equal(itemTarget(sq, { target: 10 }), sq.targetRange[0]);
  assert.equal(itemTarget(sq, { target: 999 }), sq.targetRange[1]);
  assert.equal(isPersonalTarget(sq, { target: 130 }), true);
  assert.equal(isPersonalTarget(sq, { target: sq.defaultTarget }), false);
  assert.equal(countingRules(sq, { target: 130 }).target, 130);
});

test('every exercise can be made easier, and the rules stay in order at both ends of the range', () => {
  for (const id of ALL) {
    const ex = EXERCISES[id];
    const [lo, hi] = ex.targetRange;
    assert.ok(lo < ex.defaultTarget && ex.defaultTarget < hi, `${id}: room to go easier and harder`);
    for (const target of [lo, hi]) {
      const r = countingRules(ex, { target });
      if (ex.direction < 0) assert.ok(r.startAngle > r.moveAngle && r.moveAngle > r.target, `${id} @${target}`);
      else assert.ok(r.startAngle < r.moveAngle && r.moveAngle < r.target, `${id} @${target}`);
      if (r.safeLimit != null) assert.ok(ex.direction < 0 ? r.safeLimit < r.target : r.safeLimit > r.target, `${id} safe @${target}`);
    }
  }
  // A shallow squat for someone after knee surgery goes well above the usual 110°.
  assert.ok(EXERCISES.squat.targetRange[1] >= 140);
  // A stiff knee can still do knee extensions to well short of straight.
  assert.ok(EXERCISES.kneeExtension.targetRange[0] <= 120);
});

// Feeds a slow rep that turns at `turn` degrees.
const rep = (ex, target, turn) => {
  const r = countingRules(ex, { target });
  const d = ex.direction;
  const start = r.startAngle - d * 3, mid = (r.moveAngle + turn) / 2;
  const c = RepCounter.forExercise(ex, target);
  [start, mid, mid, turn, turn, turn, turn, mid, start, start].forEach((a, i) => c.update(a, i * 700));
  return c;
};

test("reps count at the patient's target, not the usual one", () => {
  for (const id of ALL) {
    const ex = EXERCISES[id];
    const d = ex.direction;
    const [lo, hi] = ex.targetRange;
    const easier = d < 0 ? hi : lo; // less movement than usual
    const turn = easier + d * 2; // just past the easier target, short of the usual one
    assert.ok(d < 0 ? turn > ex.defaultTarget : turn < ex.defaultTarget, id);
    assert.equal(rep(ex, ex.defaultTarget, turn).reps, 0, `${id}: not enough for the usual target`);
    assert.equal(rep(ex, easier, turn).reps, 1, `${id}: counts with the easier target`);
  }
});

test("joints turn green at the patient's target", () => {
  // Standing side on; the right heel lifts behind for a standing knee bend.
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));
  for (const side of ['left', 'right']) {
    const s = LM[side];
    Object.assign(lm, {
      [s.shoulder]: { x: 0.5, y: 0.2, visibility: 0.95 },
      [s.hip]: { x: 0.5, y: 0.5, visibility: 0.95 },
      [s.knee]: { x: 0.5, y: 0.7, visibility: 0.95 },
      [s.ankle]: { x: 0.5, y: 0.9, visibility: 0.95 },
    });
  }
  // Bend the right knee to 130° (ankle swung 50° behind).
  const k = lm[LM.right.knee];
  const r = (50 * Math.PI) / 180;
  lm[LM.right.ankle] = { x: k.x - Math.sin(r) * 0.2, y: k.y + Math.cos(r) * 0.2, visibility: 0.95 };
  const ex = EXERCISES.kneeCurl;
  const rightLeg = (target) => formChecks(ex, lm, 1, 1, target, countingRules(ex, { target }))
    .find((c) => c.ids.length === 3 && c.ids[1] === LM.right.knee);
  assert.equal(rightLeg(ex.defaultTarget).good, false, 'red: short of the usual 100°');
  assert.equal(rightLeg(135).good, true, 'green: past this patient\'s 135°');
});

test("the patient's target syncs online and back with the plan", () => {
  const u = { id: 'r1', practitionerId: 'p', name: 'Mary', program: [{ id: 'i1', exerciseId: 'squat', sets: 2, reps: 8, target: 110 }] };
  const sent = fingerprints(patientDoc(u, [], 'p'));
  u.program[0].target = 135;
  const doc = patientDoc(u, [], 'p');
  const { set } = changedFields(doc, sent);
  assert.deepEqual(Object.keys(set), ['program']);
  assert.equal(set.program[0].target, 135);

  // Another phone (the patient's) picks it up.
  const db = { users: [], practitioners: [], appointments: [], sessions: [] };
  const here = applyPatientDoc(db, 'r1', { ...doc, pro: 'p', owner: null });
  assert.equal(itemTarget(EXERCISES.squat, here.program[0]), 135);
});
