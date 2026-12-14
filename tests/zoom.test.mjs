// Run with: node --test tests/*.test.mjs
// Camera zoom during a session: range, stops, camera vs screen split, saving.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitScales, zoomRange, zoomStops, nextStop, splitZoom, viewBox, zoomLabel, loadZoom, saveZoom, cameraZoomCaps, MAX_ZOOM } from '../js/zoom.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
// Portrait phone screen, landscape 640x480 camera picture.
const S = fitScales(390, 844, 640, 480);

test('fill vs fit scales', () => {
  assert.ok(Math.abs(S.cover - 844 / 480) < 1e-9);
  assert.ok(Math.abs(S.contain - 390 / 640) < 1e-9);
});

test('without camera zoom, zoom out reaches the whole camera picture', () => {
  const r = zoomRange(S, null);
  assert.equal(r.max, MAX_ZOOM);
  assert.ok(r.min < 0.4 && r.min > 0.3, String(r.min));
  const p = splitZoom(r.min, null, S);
  assert.equal(p.cam, 1);
  const box = viewBox(390, 844, 640, 480, p.scale);
  assert.ok(Math.abs(box.width - 390) < 2, 'whole width fits the screen');
});

test('zoom 1 keeps the old full-screen look', () => {
  const p = splitZoom(1, null, S);
  assert.ok(Math.abs(p.scale - S.cover) < 1e-9);
  const box = viewBox(390, 844, 640, 480, p.scale);
  assert.ok(Math.abs(box.height - 844) < 1e-6);
  assert.ok(box.left < 0, 'centred, sides cropped');
});

test('camera zoom is used first, the screen does the rest', () => {
  const hw = { min: 1, max: 8, step: 0.1 };
  assert.deepEqual(splitZoom(2, hw, S).cam, 2);
  assert.ok(Math.abs(splitZoom(2, hw, S).digital - 1) < 1e-9);
  const out = splitZoom(0.5, hw, S);
  assert.equal(out.cam, 1);
  assert.ok(Math.abs(out.digital - 0.5) < 1e-9);
  // A phone whose camera zooms out to 0.5 (wide lens) uses that before shrinking the picture.
  const wide = { min: 0.5, max: 4, step: 0 };
  assert.equal(splitZoom(0.6, wide, S).cam, 0.6);
  assert.ok(zoomRange(S, wide).min < zoomRange(S, null).min);
});

test('camera step rounding never leaves black edges when zoomed in', () => {
  const hw = { min: 1, max: 5, step: 0.1 };
  for (const z of [1, 1.25, 1.56, 1.95, 2.44, 3]) {
    const p = splitZoom(z, hw, S);
    assert.ok(p.cam <= z + 1e-9 && p.digital >= 1 - 1e-9, `${z}: cam ${p.cam} digital ${p.digital}`);
  }
});

test('stops step through 1 and end at both limits', () => {
  const r = zoomRange(S, null);
  const stops = zoomStops(r);
  assert.ok(stops.includes(1));
  assert.equal(stops[0], r.min);
  assert.equal(stops.at(-1), r.max);
  assert.equal(nextStop(stops, 1, 1), 1.25);
  assert.equal(nextStop(stops, 1, -1), 0.8);
  assert.equal(nextStop(stops, r.max, 1), r.max);
  assert.equal(nextStop(stops, r.min, -1), r.min);
  assert.equal(nextStop(stops, 1.1, -1), 1);
});

test('labels', () => {
  assert.equal(zoomLabel(1), '1.0×');
  assert.equal(zoomLabel(0.37), '0.37×');
  assert.equal(zoomLabel(0.8), '0.8×');
  assert.equal(zoomLabel(2.5), '2.5×');
});

test('zoom saved per camera on this phone', () => {
  const s = mem();
  assert.equal(loadZoom(s, 'user'), 1);
  saveZoom(s, 'user', 0.64);
  saveZoom(s, 'environment', 2);
  assert.equal(loadZoom(s, 'user'), 0.64);
  assert.equal(loadZoom(s, 'environment'), 2);
  assert.equal(loadZoom(null, 'user'), 1);
  assert.equal(loadZoom({ getItem: () => 'not json' }, 'user'), 1);
});

test('camera zoom capability read safely', () => {
  assert.equal(cameraZoomCaps(null), null);
  assert.equal(cameraZoomCaps({ getCapabilities: () => ({}) }), null);
  assert.equal(cameraZoomCaps({ getCapabilities: () => ({ zoom: { min: 1, max: 1 } }) }), null);
  assert.deepEqual(cameraZoomCaps({ getCapabilities: () => ({ zoom: { min: 1, max: 10, step: 0.1 } }) }), { min: 1, max: 10, step: 0.1 });
  assert.equal(cameraZoomCaps({ getCapabilities: () => { throw new Error('x'); } }), null);
});

import { findWideLens, cameraSize, isMobileDevice } from '../js/pose.js';
import { pickLens, fullRange, WIDE_LENS } from '../js/zoom.js';

test('computers ask for the full 16:9 webcam picture, phones for 4:3', () => {
  assert.deepEqual(cameraSize(false), { width: { ideal: 1280 }, height: { ideal: 720 } });
  assert.deepEqual(cameraSize(true), { width: { ideal: 640 }, height: { ideal: 480 } });
  assert.equal(isMobileDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131', maxTouchPoints: 0 }), false);
  assert.equal(isMobileDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari', maxTouchPoints: 5 }), true); // iPad
  assert.equal(isMobileDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' }), true);
  assert.equal(isMobileDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' }), true);
});

test('finds the ultra-wide back lens by name', () => {
  const cams = (...labels) => labels.map((label, i) => ({ kind: 'videoinput', label, deviceId: `d${i}` }));
  assert.equal(findWideLens(cams('Front Camera', 'Back Camera', 'Back Ultra Wide Camera', 'Back Dual Wide Camera')), 'd2');
  assert.equal(findWideLens(cams('Front Camera', 'Back Camera', 'Back Dual Wide Camera')), null);
  assert.equal(findWideLens(cams('กล้องด้านหน้า', 'กล้องด้านหลัง', 'กล้องอัลตร้าไวด์ด้านหลัง')), 'd2'); // Thai iPhone
  assert.equal(findWideLens(cams('กล้องด้านหลัง', 'กล้องอัลตราไวด์ด้านหลัง')), 'd1');
  assert.equal(findWideLens(cams('camera2 0, facing back', 'camera2 1, facing front')), null);
  assert.equal(findWideLens(cams('FaceTime HD Camera')), null);
  assert.equal(findWideLens([]), null);
  assert.equal(findWideLens(undefined), null);
});

test('the ultra-wide lens is only used past the main camera whole picture', () => {
  const main = zoomRange(S, null);
  assert.equal(pickLens(1, S, null, true).lens, 'main');
  assert.equal(pickLens(0.64, S, null, true).lens, 'main');
  const w = pickLens(main.min * 0.8, S, null, true);
  assert.equal(w.lens, 'wide');
  assert.ok(Math.abs(w.z - main.min * 0.8 / WIDE_LENS) < 1e-9);
  assert.equal(pickLens(main.min * 0.8, S, null, false).lens, 'main');
  assert.equal(fullRange(S, null, false).min, main.min);
});

test('iPhone back camera with ultra-wide: zoom out ends at 0.5x on the ultra-wide lens', () => {
  // Real iPhone in portrait: 480x640 picture on a 390x844 screen.
  const P = fitScales(390, 844, 480, 640);
  const r = fullRange(P, null, true);
  assert.equal(r.min, 0.5);
  const stops = zoomStops(r);
  assert.equal(stops[0], 0.5);
  assert.ok(stops.includes(1) && stops.includes(0.8));
  const w = pickLens(0.5, P, null, true);
  assert.equal(w.lens, 'wide');
  assert.equal(w.z, 1, 'ultra-wide picture fills the screen');
  assert.equal(zoomLabel(0.5), '0.5×');
  assert.equal(pickLens(0.8, P, null, true).lens, 'main');
  assert.equal(pickLens(1, P, null, true).lens, 'main');
  // Never below 0.5 with the ultra-wide lens.
  assert.equal(nextStop(stops, 0.5, -1), 0.5);
});

test('- always reaches 0.5x, also where the camera has no wider lens (Mac, iPhone as webcam)', () => {
  // MacBook: 16:9 webcam on a 16:10 screen, whole picture at 0.9x.
  const M = fitScales(1440, 900, 1280, 720);
  const r = fullRange(M, null, false);
  assert.equal(r.min, 0.5);
  assert.ok(Math.abs(r.fit - 0.9) < 1e-9);
  const stops = zoomStops(r);
  assert.equal(stops[0], 0.5);
  assert.ok(stops.includes(0.9), 'whole picture is a stop');
  assert.equal(nextStop(stops, 1, -1), 0.9);
  const p = splitZoom(0.5, null, M);
  const box = viewBox(1440, 900, 1280, 720, p.scale);
  assert.ok(Math.abs(box.width - 1440 * 0.5 / 0.9) < 1e-6, 'picture smaller than the screen');
});
