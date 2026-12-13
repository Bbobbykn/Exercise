// Run with: node --test tests/*.test.mjs
// Keeping the tracker on the person exercising (js/track.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { implausible, PersonTracker, partIds, framingHint, inFrame } from '../js/track.js';
import { EXERCISES, measure, makeTrack } from '../js/exercises.js';
import { LM } from '../js/exercises.js';

const fx = JSON.parse(readFileSync(new URL('./fixtures/poses.json', import.meta.url)));
const hipX = (lm) => (lm[23].x + lm[24].x) / 2;

// A standing body facing the camera, centred at cx, `size` tall (0-1).
const body = (cx = 0.5, size = 0.8, v = 0.95) => {
  const lm = Array.from({ length: 33 }, () => ({ x: cx, y: 0.5, visibility: v }));
  const top = 0.5 - size / 2, at = (f) => top + f * size;
  for (const side of ['left', 'right']) {
    const dx = (side === 'left' ? 1 : -1) * size * 0.1, s = LM[side];
    Object.assign(lm, {
      [s.shoulder]: { x: cx + dx, y: at(0.18), visibility: v },
      [s.elbow]: { x: cx + dx * 1.3, y: at(0.35), visibility: v },
      [s.wrist]: { x: cx + dx * 1.3, y: at(0.5), visibility: v },
      [s.hip]: { x: cx + dx * 0.7, y: at(0.5), visibility: v },
      [s.knee]: { x: cx + dx * 0.7, y: at(0.75), visibility: v },
      [s.ankle]: { x: cx + dx * 0.7, y: at(0.98), visibility: v },
    });
  }
  return lm;
};

test('a clear standing body is a person', () => {
  assert.equal(implausible(body(), 640, 480), '');
  for (const lm of fx.twoPeople) assert.equal(implausible(lm, fx.w, fx.h), '');
});

test('a knee lifted straight at the camera (thigh looks very short) is still a person', () => {
  assert.equal(implausible(fx.kneeUpFront, fx.w, fx.h), '');
});

test('blurry shapes, tiny figures and impossible bodies are not people', () => {
  assert.equal(implausible(fx.blurredScene, fx.blurW, fx.blurH), 'unclear');
  assert.equal(implausible(body(0.5, 0.8, 0.3), 640, 480), 'unclear');
  assert.equal(implausible(body(0.5, 0.08), 640, 480), 'small');
  const odd = body();
  odd[LM.left.ankle] = { ...odd[LM.left.ankle], y: 3 }; // shin far longer than the body
  assert.equal(implausible(odd, 640, 480), 'shape');
});

test('only the body parts an exercise uses have to be clear', () => {
  const lm = body();
  for (const i of [25, 26, 27, 28]) lm[i].visibility = 0.05; // legs hidden
  assert.equal(implausible(lm, 640, 480), 'unclear');
  assert.equal(implausible(lm, 640, 480, { need: partIds(['shoulder', 'hip', 'elbow']) }), '');
  const legs = body();
  for (const i of [11, 12, 13, 14]) legs[i].visibility = 0.05; // upper body off the top
  assert.equal(implausible(legs, 640, 480, { need: partIds(['hip', 'ankle']) }), '');
});

test('heel raise works on a close-up from the chest down (real frame)', () => {
  const need = partIds(EXERCISES.heelRaise.need);
  assert.equal(implausible(fx.chestDownHeelRaise, fx.chestW, fx.chestH, { need }), '');
  const track = makeTrack();
  track.now = 0;
  assert.ok(measure(EXERCISES.heelRaise, fx.chestDownHeelRaise, fx.chestW, fx.chestH, 0.65, track));
});

test('joints guessed off the edge of the picture do not count as seen', () => {
  // Legs-only close-up: the model only finds something at very low
  // confidence, and puts the hips far above the picture.
  const lm = inFrame(fx.legsOnlyLowConfidence);
  assert.ok([23, 24].every((i) => lm[i].visibility === 0));
  assert.equal(new PersonTracker().pick([fx.legsOnlyLowConfidence], fx.legsW, fx.legsH, 0), null);
});

test('says which way to move the phone when part of the body is cut off', () => {
  const need = partIds(['hip', 'knee', 'ankle']);
  const feet = body();
  for (const i of [27, 28]) feet[i] = { ...feet[i], y: 1.1 };
  assert.equal(framingHint(inFrame(feet), need), 'frameFeet');
  const top = body();
  for (const i of [23, 24]) top[i] = { ...top[i], y: -0.1 };
  assert.equal(framingHint(inFrame(top), need), 'frameTop');
  assert.equal(framingHint(body(), need), null);
});

test('with a helper in view it follows the person in the middle, not the helper', () => {
  // On these real frames the model on its own (one body) followed the helper.
  assert.ok(Math.abs(fx.singlePoseFrame0Hip - 0.68) < 0.03);
  const tr = new PersonTracker();
  const pick = tr.pick(fx.twoPeople, fx.w, fx.h, 0);
  assert.ok(Math.abs(hipX(pick) - 0.51) < 0.03, `picked ${hipX(pick)}`);
  // The model lists the two bodies the other way round next frame: still the same person.
  const again = tr.pick([...fx.twoPeople].reverse(), fx.w, fx.h, 100);
  assert.ok(Math.abs(hipX(again) - 0.51) < 0.03);
});

test('a sudden jump to somewhere else is ignored for a moment', () => {
  const tr = new PersonTracker({ jumpMs: 600 });
  assert.ok(tr.pick([body(0.3, 0.5)], 640, 480, 0));
  assert.ok(tr.pick([body(0.31, 0.5)], 640, 480, 100)); // normal movement
  assert.equal(tr.pick([body(0.8, 0.5)], 640, 480, 200), null); // jumped across the room
  assert.equal(tr.pick([body(0.8, 0.5)], 640, 480, 500), null);
  assert.ok(tr.pick([body(0.8, 0.5)], 640, 480, 900)); // still there: they really moved
});

test('nothing believable in view gives no body at all', () => {
  const tr = new PersonTracker();
  assert.equal(tr.pick([], 640, 480, 0), null);
  assert.equal(tr.pick([fx.blurredScene], fx.blurW, fx.blurH, 100), null);
});
