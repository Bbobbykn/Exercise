// Run with: node --test tests/*.test.mjs
// Checks for the rehab exercises added after squats and sit to stand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, RepCounter, countingRules, customFields, measure, formChecks, LM, makeTrack, itemTarget } from '../js/exercises.js';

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

test('side leg raise measures the angle between the legs', () => {
  const lm = body();
  assert.equal(Math.round(measure(EXERCISES.hipAbduction, lm, 1, 1).angle), 0);
  swing(lm, LM.right.hip, LM.right.knee, 22);
  swing(lm, LM.right.hip, LM.right.ankle, 22);
  const m = measure(EXERCISES.hipAbduction, lm, 1, 1);
  assert.equal(m.side, 'right');
  assert.equal(Math.round(m.angle), 22);
  // The raised leg is green at 22° (target 20°), the standing leg green too.
  assert.ok(formChecks(EXERCISES.hipAbduction, lm, 1, 1, 20).filter((c) => c.ids.length === 3).every((c) => c.good));
  // Leaning sideways shows a red body line.
  for (const s of ['left', 'right']) lm[LM[s].shoulder] = { ...lm[LM[s].shoulder], x: lm[LM[s].shoulder].x - 0.15 };
  assert.ok(formChecks(EXERCISES.hipAbduction, lm, 1, 1, 20).some((c) => c.ids.length === 2 && !c.good));
});

test('side leg raise: feet a normal width apart still counts as legs together', () => {
  const lm = body();
  for (const s of ['left', 'right']) lm[LM[s].ankle] = { ...lm[LM[s].ankle], x: lm[LM[s].ankle].x + (s === 'left' ? -0.03 : 0.03) };
  assert.ok(measure(EXERCISES.hipAbduction, lm, 1, 1).angle < EXERCISES.hipAbduction.startAngle);
});

test('marching follows whichever knee is lifted', () => {
  const lm = body();
  assert.ok(measure(EXERCISES.marching, lm, 1, 1).angle > 170);
  // Knee lifted 70° forward, shin hanging down: seen from the side...
  const lift = (lm, sideways) => {
    const hip = lm[LM.left.hip], r = (70 * Math.PI) / 180;
    lm[LM.left.knee] = { ...lm[LM.left.knee], x: hip.x + (sideways ? Math.sin(r) * 0.2 : 0), y: hip.y + Math.cos(r) * 0.2 };
    lm[LM.left.ankle] = { ...lm[LM.left.ankle], x: lm[LM.left.knee].x, y: lm[LM.left.knee].y + 0.2 };
  };
  lift(lm, true);
  const m = measure(EXERCISES.marching, lm, 1, 1);
  assert.equal(m.side, 'left');
  assert.ok(Math.abs(m.angle - 110) <= 3, `side ${m.angle}`);
  // ...and from the front, where the knee comes towards the camera.
  const front = body();
  lift(front, false);
  assert.ok(Math.abs(measure(EXERCISES.marching, front, 1, 1).angle - 110) <= 3);
});

test('sit to stand reads seated and standing from the front as well as the side', () => {
  const lm = body();
  assert.ok(measure(EXERCISES.sitToStand, lm, 1, 1).angle > 175);
  // Seated, facing the phone: the thigh points at the camera and looks
  // short, the knee is about level with the hip, shins hang down.
  for (const s of ['left', 'right']) {
    lm[LM[s].hip] = { ...lm[LM[s].hip], y: 0.62 };
    lm[LM[s].knee] = { ...lm[LM[s].knee], y: 0.64 };
    lm[LM[s].ankle] = { ...lm[LM[s].ankle], y: 0.84 };
  }
  assert.ok(measure(EXERCISES.sitToStand, lm, 1, 1).angle <= EXERCISES.sitToStand.startAngle);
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

test('heel raises read how far the body rises, without needing the toes', () => {
  const ex = EXERCISES.heelRaise;
  const track = makeTrack();
  const read = (dy, t, toes = 0.95) => {
    const lm = body();
    for (const s of ['left', 'right']) {
      lm[LM[s].toe].visibility = toes;
      lm[LM[s].heel].visibility = toes;
      for (const n of ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle']) lm[LM[s][n]] = { ...lm[LM[s][n]], y: lm[LM[s][n]].y - dy };
    }
    track.now = t;
    return measure(ex, lm, 1, 1, 0.65, track)?.angle;
  };
  // Leg (hip to ankle) is 0.4 long, so ~0.064 is the ankle-to-ball length.
  const flat = read(0, 0);
  assert.ok(Math.abs(flat) < 1, `flat ${flat}`);
  // A 3 cm heel lift raises the body ~2.3 cm, ~0.011 of a 0.4 (85 cm) leg.
  const up = read(0.011, 100, 0.1); // toes not seen at all: still measured
  assert.ok(up >= ex.defaultTarget - 1 && up < 15, `3 cm lift ${up}`);
  // Holding it up for 3 seconds barely changes the reading.
  let held = up;
  for (let t = 200; t <= 3100; t += 100) held = read(0.011, t);
  assert.ok(held > up - 1.5, `held ${held}`);
  // Back down reads about 0 again.
  assert.ok(Math.abs(read(0, 3200)) < 1);
  // Without a track there is no heels-down level yet, so no reading.
  assert.equal(measure(ex, body(), 1, 1), null);
});

test('a small wobble at the target does not restart the hold', () => {
  const ex = EXERCISES.heelRaise;
  const r = countingRules(ex, {});
  const c = RepCounter.forExercise(ex, r.target);
  [0, 7, 11, 9.5, 10.5, 9, 11, 7, 2, 1].forEach((a, i) => c.update(a, i * 300));
  assert.equal(c.reps, 1);
});

test('heel raise targets saved on the old foot-angle scale fall back to the usual target', () => {
  const ex = EXERCISES.heelRaise;
  assert.equal(itemTarget(ex, { target: 35 }), ex.defaultTarget);
  assert.equal(itemTarget(ex, { target: 15 }), 15);
});
