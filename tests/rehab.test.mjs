// Run with: node --test tests/*.test.mjs
// Checks for the rehab exercises added after squats and sit to stand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, RepCounter, countingRules, customFields, measure, formChecks, LM } from '../js/exercises.js';

const NEW = ['kneeExtension', 'kneeCurl', 'hipAbduction', 'heelRaise', 'marching', 'armRaise'];

// A body standing upright, side on, all points clearly visible.
const body = () => {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.95 }));
  for (const side of ['left', 'right']) {
    const dx = side === 'left' ? -0.03 : 0.03;
    const s = LM[side];
    Object.assign(lm, {
      [s.shoulder]: { x: 0.5 + dx, y: 0.2, visibility: 0.95 },
      [s.elbow]: { x: 0.5 + dx, y: 0.32, visibility: 0.95 },
      [s.wrist]: { x: 0.5 + dx, y: 0.44, visibility: 0.95 },
      [s.hip]: { x: 0.5 + dx, y: 0.5, visibility: 0.95 },
      [s.knee]: { x: 0.5 + dx, y: 0.7, visibility: 0.95 },
      [s.ankle]: { x: 0.5 + dx, y: 0.9, visibility: 0.95 },
      [s.heel]: { x: 0.5 + dx - 0.02, y: 0.92, visibility: 0.95 },
      [s.toe]: { x: 0.5 + dx + 0.08, y: 0.92, visibility: 0.95 },
    });
  }
  return lm;
};
// Moves point `end` around `pivot`, keeping its length, to `deg` from straight down.
const swing = (lm, pivot, end, deg, sign = 1) => {
  const p = lm[pivot], e = lm[end];
  const len = Math.hypot(e.x - p.x, e.y - p.y);
  const r = (deg * Math.PI) / 180;
  lm[end] = { ...e, x: p.x + sign * Math.sin(r) * len, y: p.y + Math.cos(r) * len };
};

test('every exercise is complete and its defaults make sense', () => {
  for (const id of NEW) {
    const ex = EXERCISES[id];
    assert.equal(ex.id, id);
    for (const k of ['name', 'about', 'jointLabel', 'targetLabel', 'targetWord', 'startLabel']) assert.ok(ex[k], `${id}.${k}`);
    assert.equal(ex.setup.length, 3, id);
    const [lo, hi] = ex.targetRange;
    assert.ok(lo <= ex.defaultTarget && ex.defaultTarget <= hi, `${id} target in range`);
    const r = countingRules(ex, {});
    if (ex.direction < 0) assert.ok(r.startAngle > r.moveAngle && r.moveAngle > r.target, id);
    else assert.ok(r.startAngle < r.moveAngle && r.moveAngle < r.target, id);
    // The custom editor's ranges contain the default start and move angles.
    for (const f of customFields(ex).filter((f) => f.unit === '°' && f.key !== 'maxLean')) {
      assert.ok(f.min <= r[f.key] && r[f.key] <= f.max, `${id}.${f.key}`);
    }
  }
});

test('each exercise counts one slow, full rep and rejects a half rep', () => {
  for (const id of NEW) {
    const ex = EXERCISES[id];
    const r = countingRules(ex, {});
    const d = ex.direction;
    const start = r.startAngle - d * 3, goal = r.target + d * 3, mid = (r.moveAngle + r.target) / 2;
    const c = RepCounter.forExercise(ex, r.target);
    [start, mid, goal, goal, goal, goal, mid, start, start].forEach((a, i) => c.update(a, i * 400));
    assert.equal(c.reps, 1, `${id} full rep`);
    const h = RepCounter.forExercise(ex, r.target);
    [start, mid, mid, mid, start].forEach((a, i) => h.update(a, i * 400));
    assert.equal(h.reps, 0, `${id} half rep`);
    assert.equal(h.partials, 1, `${id} half rep is reported`);
  }
});

test('seated knee extension follows the leg that straightens', () => {
  const lm = body();
  for (const s of ['left', 'right']) swing(lm, LM[s].knee, LM[s].ankle, 0); // shins down
  for (const s of ['left', 'right']) lm[LM[s].knee] = { ...lm[LM[s].knee], x: lm[LM[s].hip].x + 0.2, y: lm[LM[s].hip].y };
  for (const s of ['left', 'right']) lm[LM[s].ankle] = { ...lm[LM[s].ankle], x: lm[LM[s].knee].x, y: lm[LM[s].knee].y + 0.2 };
  const seated = measure(EXERCISES.kneeExtension, lm, 1, 1);
  assert.equal(Math.round(seated.angle), 90);
  // Right leg straightens out in front.
  lm[LM.right.ankle] = { ...lm[LM.right.ankle], x: lm[LM.right.knee].x + 0.2, y: lm[LM.right.knee].y };
  const m = measure(EXERCISES.kneeExtension, lm, 1, 1);
  assert.equal(m.side, 'right');
  assert.equal(Math.round(m.angle), 180);
});

test('side leg raise measures the leg out from the pelvis', () => {
  const lm = body();
  assert.equal(Math.round(measure(EXERCISES.hipAbduction, lm, 1, 1).angle), 0);
  swing(lm, LM.right.hip, LM.right.knee, 30);
  swing(lm, LM.right.hip, LM.right.ankle, 30);
  const m = measure(EXERCISES.hipAbduction, lm, 1, 1);
  assert.equal(m.side, 'right');
  assert.equal(Math.round(m.angle), 30);
  // The raised leg is green at 30° (target 25°), the standing leg green too.
  assert.ok(formChecks(EXERCISES.hipAbduction, lm, 1, 1, 25).filter((c) => c.ids.length === 3).every((c) => c.good));
  // Leaning sideways shows a red body line.
  for (const s of ['left', 'right']) lm[LM[s].shoulder] = { ...lm[LM[s].shoulder], x: lm[LM[s].shoulder].x - 0.15 };
  assert.ok(formChecks(EXERCISES.hipAbduction, lm, 1, 1, 25).some((c) => c.ids.length === 2 && !c.good));
});

test('marching follows whichever knee is lifted', () => {
  const lm = body();
  assert.ok(measure(EXERCISES.marching, lm, 1, 1).angle > 170);
  swing(lm, LM.left.hip, LM.left.knee, 70);
  const m = measure(EXERCISES.marching, lm, 1, 1);
  assert.equal(m.side, 'left');
  assert.equal(Math.round(m.angle), 110);
});

test('arm raises need only the upper body and measure the shoulder', () => {
  const lm = body();
  for (const s of ['left', 'right']) { lm[LM[s].knee].visibility = 0.1; lm[LM[s].ankle].visibility = 0.1; }
  assert.equal(Math.round(measure(EXERCISES.armRaise, lm, 1, 1).angle), 0);
  for (const s of ['left', 'right']) swing(lm, LM[s].shoulder, LM[s].elbow, 150);
  assert.equal(Math.round(measure(EXERCISES.armRaise, lm, 1, 1).angle), 150);
  // Squats still need the whole body.
  assert.equal(measure(EXERCISES.squat, lm, 1, 1), null);
});

test('heel raises read a bigger foot angle on tiptoe', () => {
  const lm = body();
  const flat = measure(EXERCISES.heelRaise, lm, 1, 1).angle;
  for (const s of ['left', 'right']) {
    lm[LM[s].knee] = { ...lm[LM[s].knee], y: lm[LM[s].knee].y - 0.04 };
    lm[LM[s].ankle] = { ...lm[LM[s].ankle], y: lm[LM[s].ankle].y - 0.04 };
  }
  const up = measure(EXERCISES.heelRaise, lm, 1, 1).angle;
  assert.ok(flat < EXERCISES.heelRaise.startAngle, `flat ${flat}`);
  assert.ok(up >= EXERCISES.heelRaise.defaultTarget, `tiptoe ${up}`);
});
