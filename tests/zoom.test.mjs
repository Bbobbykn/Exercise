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
  assert.equal(zoomLabel(0.37), '0.4×');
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
