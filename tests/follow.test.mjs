import test from 'node:test';
import assert from 'node:assert/strict';
import { PersonFollower as PersonTracker, bodyOf } from '../js/follow.js';

const ASPECT = 4 / 3;
const FRAME = 33;

// A front-facing person: cx, cy = middle of the trunk, size = trunk length.
function person(cx, cy, size, name) {
  const lm = Array.from({ length: 33 }, () => ({ x: cx, y: cy, visibility: 1 }));
  const w = (size * 0.35) / ASPECT;
  lm[11] = { x: cx + w, y: cy - size / 2 };
  lm[12] = { x: cx - w, y: cy - size / 2 };
  lm[23] = { x: cx + w * 0.7, y: cy + size / 2 };
  lm[24] = { x: cx - w * 0.7, y: cy + size / 2 };
  lm[27] = { x: cx + w * 0.7, y: cy + size * 1.6 };
  lm[28] = { x: cx - w * 0.7, y: cy + size * 1.6 };
  lm.who = name;
  return lm;
}
const patient = (dx = 0, dy = 0) => person(0.5 + dx, 0.5 + dy, 0.28, 'patient');
const behind = (x = 0.85) => person(x, 0.42, 0.13, 'behind');

// Pretend detectors. findOne returns the first person listed whose trunk is
// in the area it may see.
function runner() {
  const tr = new PersonTracker();
  let now = 1000;
  const calls = { all: 0, one: 0 };
  const step = (people) => {
    now += FRAME;
    return tr.update({
      findAll: () => { calls.all++; return people; },
      findOne: (a) => {
        calls.one++;
        return people.find((p) => { const b = bodyOf(p); return b.x > a.left && b.x < a.right && b.y > a.top && b.y < a.bottom; }) ?? null;
      },
    }, ASPECT, now);
  };
  const run = (people, ms) => { let r; for (let t = 0; t < ms; t += FRAME) r = step(people); return r; };
  return { tr, step, run, calls };
}
const who = (r) => r.landmarks?.who ?? null;

test('starts with the biggest person near the middle, whatever the order', () => {
  assert.equal(who(runner().step([behind(), patient()])), 'patient');
  assert.equal(who(runner().step([patient(), behind()])), 'patient');
});

test('nobody in view', () => {
  assert.deepEqual(runner().step([]), { landmarks: null, changed: false });
});

test('keeps the patient through squats while people walk behind', () => {
  const { tr, step, calls } = runner();
  step([patient()]);
  tr.settle();
  for (let i = 0; i < 300; i++) {
    const down = 0.18 * Math.abs(Math.sin(i / 30));
    const r = step([patient(0, down), behind((i % 100) / 100), behind(1 - (i % 80) / 80)]);
    assert.equal(who(r), 'patient', `frame ${i}`);
    assert.equal(r.changed, false);
  }
  assert.equal(calls.all, 1, 'the slow search runs only to choose');
});

test('never reports someone behind as the patient, even if the detector slips', () => {
  const { tr, step } = runner();
  step([patient()]);
  tr.settle();
  for (let i = 0; i < 60; i++) {
    const r = step([behind(0.55), patient()]); // findOne sees the wrong one first
    assert.notEqual(who(r), 'behind');
  }
});

test('waits for the patient when they are lost for a moment', () => {
  const { tr, step, run } = runner();
  step([patient(), behind(0.55)]);
  tr.settle();
  assert.equal(who(run([behind(0.55)], 2000)), null);
  const back = run([patient(0.05), behind(0.55)], 400);
  assert.equal(who(back), 'patient');
  assert.equal(back.changed, false);
});

test('chooses again when the patient stays away', () => {
  const { tr, step, run } = runner();
  step([patient()]);
  tr.settle();
  assert.equal(who(run([behind()], 3600)), 'behind');
});

test('before the first rep, a patient who walks in last takes over', () => {
  const { step, run } = runner();
  assert.equal(who(step([behind()])), 'behind');
  assert.equal(who(run([behind(), patient()], 500)), 'behind');
  assert.equal(who(run([behind(), patient()], 1200)), 'patient');
});

test('before the first rep, losing a person behind does not block the patient', () => {
  const { step, run } = runner();
  step([behind()]);
  assert.equal(who(run([patient()], 1000)), 'patient');
});

test('after the first rep, a bigger person does not take over', () => {
  const { tr, step, run } = runner();
  step([patient()]);
  tr.settle();
  assert.equal(who(run([patient(), person(0.9, 0.5, 0.5, 'big')], 5000)), 'patient');
});

test('tapping a person follows them and keeps them', () => {
  const { tr, step, run } = runner();
  step([patient(), behind()]);
  tr.tap(0.85, 0.45);
  const r = step([patient(), behind()]);
  assert.equal(who(r), 'behind');
  assert.equal(r.changed, true);
  assert.equal(who(run([behind(), patient()], 5000)), 'behind');
});

test('tapping empty space or the person already followed changes nothing', () => {
  const { tr, step } = runner();
  step([patient(), behind()]);
  for (const [x, y] of [[0.05, 0.9], [0.5, 0.5]]) {
    tr.tap(x, y);
    const r = step([patient(), behind()]);
    assert.equal(who(r), 'patient');
    assert.equal(r.changed, false);
  }
});
