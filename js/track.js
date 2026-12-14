// Keeps the movement tracker on the person, not on furniture or other
// shapes. Pure logic (no DOM), so it can be unit tested in Node.
//
// The pose model can return up to two bodies per frame. PersonTracker picks
// the one that is the person exercising (the same body as the last frames,
// or at the start the biggest, most central one) and drops any reading that
// does not look like a real human body: main joints barely seen, a body far
// too small, impossible limb lengths, or a skeleton that suddenly jumps
// somewhere else. A dropped frame counts as "not visible", so it can never
// count a rep.

import { LM } from './exercises.js?v=20261214nohosp';

const MAIN = [11, 12, 23, 24, 25, 26, 27, 28]; // shoulders, hips, knees, ankles

const vis = (p) => p?.visibility ?? 0;
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const seenAt = (lm, i) => vis(lm[i]) >= 0.5;

// Landmark indices (both sides) for body-part names such as 'hip', 'ankle'.
export const partIds = (names) => names.flatMap((n) => [LM.left[n], LM.right[n]]).filter((i) => i != null);

// The model also guesses joints that are off the edge of the picture,
// sometimes with high confidence. Treat those as not seen.
export function inFrame(lm, margin = 0.02) {
  return lm?.map((p) => (p.x < -margin || p.x > 1 + margin || p.y < -margin || p.y > 1 + margin ? { ...p, visibility: 0, offscreen: true } : p));
}

// Centre and size of the body in pixels: the shoulders-to-hips length when
// the shoulders are seen, otherwise the hip-to-knee length.
function torso(lm, w, h) {
  const p = mid(lm[23], lm[24]);
  let len;
  if (seenAt(lm, 11) || seenAt(lm, 12)) {
    const s = seenAt(lm, 11) && seenAt(lm, 12) ? mid(lm[11], lm[12]) : lm[seenAt(lm, 11) ? 11 : 12];
    len = Math.hypot((s.x - p.x) * w, (s.y - p.y) * h);
  } else {
    len = Math.max(...[[23, 25], [24, 26]].map(([a, b]) => (seenAt(lm, a) && seenAt(lm, b) ? Math.hypot((lm[a].x - lm[b].x) * w, (lm[a].y - lm[b].y) * h) : 0)));
  }
  return { x: p.x * w, y: p.y * h, len };
}

// Why a skeleton does not look like a real person, or '' if it does.
// need: landmark indices the exercise uses (default: the main body); only
// those have to be clearly seen, so a close-up of part of the body is fine.
export function implausible(lm, w = 1, h = 1, { need = MAIN } = {}) {
  if (!lm || lm.length < 33) return 'none';
  // The hips anchor every exercise.
  if (!seenAt(lm, 23) && !seenAt(lm, 24)) return 'unclear';
  const mean = need.reduce((s, i) => s + vis(lm[i]), 0) / need.length;
  if (mean < 0.5) return 'unclear';
  const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * w, (lm[a].y - lm[b].y) * h);
  const t = torso(lm, w, h).len;
  if (!t) return 'unclear';
  // A tiny "person" is usually a pattern or object in the background.
  if (t < 0.05 * Math.max(w, h)) return 'small';
  const both = (a, b) => seenAt(lm, a) && seenAt(lm, b);
  if (both(11, 12) && both(23, 24) && (d(11, 12) > 2.2 * t || d(23, 24) > 1.8 * t)) return 'shape';
  for (const [hip, knee, ankle] of [[23, 25, 27], [24, 26, 28]]) {
    if (!both(hip, knee)) continue;
    if (d(hip, knee) > 2.2 * t) return 'shape';
    // Only too long is impossible: a thigh or shin pointing at the camera
    // (marching from the front, knee bends) can look very short.
    if (seenAt(lm, ankle) && d(knee, ankle) > 2.2 * t) return 'shape';
  }
  return '';
}

// When a person is in view but the exercise's body parts are not, which
// way the picture should move: 'frameFeet' (feet or legs cut off at the
// bottom), 'frameTop' (upper body cut off at the top), or null.
export function framingHint(lm, need = MAIN) {
  if (!lm) return null;
  const missing = need.filter((i) => vis(lm[i]) < 0.5 && vis(lm[LM_PAIR[i]] ?? lm[i]) < 0.5);
  if (!missing.length) return null;
  // Missing parts in the top half of the picture: the upper body is cut
  // off (or hidden); in the bottom half: the legs or feet are.
  if (missing.some((i) => lm[i].y <= 0.5)) return 'frameTop';
  return 'frameFeet';
}
// The same point on the other side of the body.
const LM_PAIR = Object.fromEntries(Object.keys(LM.left).flatMap((k) => [[LM.left[k], LM.right[k]], [LM.right[k], LM.left[k]]]));

export class PersonTracker {
  // need: landmark indices the exercise uses (see partIds).
  constructor({ need = MAIN, jumpMs = 600 } = {}) {
    this.need = need;
    this.jumpMs = jumpMs;
    this.last = null; // { x, y, len, at }
    this.jumpSince = null;
  }

  reset() {
    this.last = null;
    this.jumpSince = null;
  }

  // poses: array of landmark lists from the model. Returns the person's
  // landmarks, or null when no believable person is in view.
  pick(poses, w = 1, h = 1, now = Date.now()) {
    const all = (poses ?? []).map((lm) => inFrame(lm));
    this.seen = all[0] ?? null; // for framing hints when nobody passes
    const ok = all.filter((lm) => !implausible(lm, w, h, { need: this.need }));
    if (!ok.length) return null;
    const scored = ok.map((lm) => ({ lm, ...torso(lm, w, h) }));
    let best;
    const fresh = this.last && now - this.last.at < 1500;
    if (fresh) {
      // Follow the same body as before: the closest one.
      const dist = (s) => Math.hypot(s.x - this.last.x, s.y - this.last.y);
      best = scored.reduce((a, b) => (dist(b) < dist(a) ? b : a));
      const moved = dist(best) / Math.max(this.last.len, 1);
      // Nobody moves the length of their own body between two frames: the
      // tracker has jumped to something else. Wait a moment before trusting
      // the new place (they may really have stepped back in).
      if (moved > 1) {
        this.jumpSince ??= now;
        if (now - this.jumpSince < this.jumpMs) return null;
      }
    } else {
      // At the start: the biggest body, nearer the middle if sizes are close.
      const score = (s) => s.len * (1 - 0.5 * Math.min(1, Math.abs(s.x / w - 0.5) * 2));
      best = scored.reduce((a, b) => (score(b) > score(a) ? b : a));
    }
    this.jumpSince = null;
    this.last = { x: best.x, y: best.y, len: best.len, at: now };
    return best.lm;
  }
}
