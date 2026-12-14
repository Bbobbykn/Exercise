// Camera zoom during an exercise session.
//
// One zoom number z, where 1 = the picture fills the screen (as before).
// Below 1 shows more of what the camera sees (zoom out); above 1 zooms in.
//
// Where the phone lets the browser drive the camera's own zoom (mostly
// Android Chrome) that is used first, so zooming really changes what the
// camera captures. The rest is done by scaling the picture on screen: pose
// detection still runs on the full camera frame, and the skeleton canvas is
// scaled together with the video so joints stay lined up.
//
// Pure apart from the optional storage object, so it can be tested in Node.

export const KEY = 'movewell.zoom';
export const MAX_ZOOM = 3;
// The - button always reaches 0.5x (Bobby's choice, 2026-12-14). Below the
// camera's whole picture this only makes the picture smaller on screen.
export const MIN_ZOOM = 0.5;
const STEP = 1.25;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round2 = (v) => Math.round(v * 100) / 100;

// How much the picture must be scaled to fill (cover) or fit (contain) the screen.
export function fitScales(screenW, screenH, videoW, videoH) {
  if (!screenW || !screenH || !videoW || !videoH) return { cover: 1, contain: 1 };
  const sx = screenW / videoW, sy = screenH / videoH;
  return { cover: Math.max(sx, sy), contain: Math.min(sx, sy) };
}

// hw: the camera's own zoom range { min, max, step } or null.
// Returns the zoom range [min, max] the buttons can reach.
export function zoomRange(scales, hw) {
  const digitalMin = scales.contain / scales.cover; // whole camera picture on screen
  const hwMin = hw ? hw.min : 1;
  return { min: Math.min(1, hwMin * digitalMin), max: MAX_ZOOM };
}

// Zoom levels the - / + buttons step through: 1, then x1.25 each way, ending
// exactly at the range ends so "show everything" is always one of the stops.
export function zoomStops(range) {
  const stops = new Set([1, range.min, range.max]);
  const fit = range.fit > range.min && range.fit < 1 ? range.fit : null; // whole camera picture
  if (fit) stops.add(fit);
  for (let z = 1 / STEP; z > range.min * 1.08; z /= STEP) {
    if (!fit || Math.abs(z / fit - 1) > 0.06) stops.add(round2(z));
  }
  for (let z = STEP; z < range.max / 1.08; z *= STEP) stops.add(round2(z));
  return [...stops].filter((z) => z >= range.min && z <= range.max).sort((a, b) => a - b);
}

export function nextStop(stops, z, dir) {
  if (dir > 0) return stops.find((s) => s > z + 0.005) ?? stops[stops.length - 1];
  return [...stops].reverse().find((s) => s < z - 0.005) ?? stops[0];
}

// The ultra-wide back lens sees about twice as wide as the main camera.
export const WIDE_LENS = 0.5;

// Which lens a zoom level needs. With an ultra-wide lens (back camera on
// iPhone), zoom-out ends at 0.5x like the iPhone camera app: the ultra-wide
// picture filling the screen. It is used for 0.5x and for anything below the
// main camera's whole picture. hwMain: the main camera's own zoom range (or
// null). Returns the lens and the zoom level to use on that lens.
export function pickLens(z, scales, hwMain, hasWide) {
  const mainMin = zoomRange(scales, hwMain).min;
  if (hasWide && (z <= WIDE_LENS + 0.005 || z < mainMin - 0.005)) return { lens: 'wide', z: z / WIDE_LENS };
  return { lens: 'main', z };
}

// Zoom range including the ultra-wide lens when there is one (down to 0.5x).
export function fullRange(scales, hwMain, hasWide) {
  const r = zoomRange(scales, hwMain);
  return hasWide ? { min: WIDE_LENS, max: r.max } : { min: Math.min(r.min, MIN_ZOOM), max: r.max, fit: r.min };
}

// Splits a zoom level into the camera's own zoom and the on-screen scale.
// The camera zoom is used as far as it goes; the screen does the rest.
export function splitZoom(z, hw, scales) {
  let cam = 1;
  if (hw) {
    cam = clamp(z, hw.min, hw.max);
    // Round down to the camera's step so the screen never has to shrink the picture (no black edges).
    if (hw.step > 0) cam = clamp(hw.min + Math.floor((cam - hw.min) / hw.step + 1e-6) * hw.step, hw.min, hw.max);
    cam = Math.round(cam * 1000) / 1000;
  }
  const digitalMin = scales.contain / scales.cover;
  const digital = clamp(z / cam, Math.min(digitalMin, MIN_ZOOM), MAX_ZOOM);
  return { cam, digital, scale: scales.cover * digital };
}

// Where to put the video + skeleton box on screen (centred).
export function viewBox(screenW, screenH, videoW, videoH, scale) {
  const w = videoW * scale, h = videoH * scale;
  return { left: (screenW - w) / 2, top: (screenH - h) / 2, width: w, height: h };
}

export function zoomLabel(z) {
  // Below 1x two decimals, so every zoom-out step shows a different number.
  if (z < 0.995) return `${Math.round(z * 100) / 100}×`;
  return `${z >= 10 ? Math.round(z) : (Math.round(z * 10) / 10).toFixed(1)}×`;
}

// Saved per camera (front / back) on this phone.
export function loadZoom(storage, facing) {
  try {
    const all = JSON.parse(storage?.getItem(KEY) ?? '{}');
    const z = Number(all?.[facing]);
    return Number.isFinite(z) && z > 0 ? z : 1;
  } catch { return 1; }
}

export function saveZoom(storage, facing, z) {
  try {
    const all = JSON.parse(storage?.getItem(KEY) ?? '{}') || {};
    all[facing] = round2(z);
    storage?.setItem(KEY, JSON.stringify(all));
  } catch { /* private mode */ }
}

// The camera's own zoom range, if the browser offers it.
export function cameraZoomCaps(track) {
  try {
    const z = track?.getCapabilities?.().zoom;
    if (z && Number.isFinite(z.min) && Number.isFinite(z.max) && z.max > z.min) return { min: z.min, max: z.max, step: z.step || 0 };
  } catch { /* not supported */ }
  return null;
}
