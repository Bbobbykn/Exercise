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

const MAIN = [11, 12, 23, 24, 25, 26, 27, 28]; // shoulders, hips, knees, ankles
const UPPER = [11, 12, 23, 24]; // shoulders and hips

const vis = (p) => p?.visibility ?? 0;
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// Centre and height of the shoulders-and-hips box, in pixels.
function torso(lm, w, h) {
  const s = mid(lm[11], lm[12]), p = mid(lm[23], lm[24]);
  const len = Math.hypot((s.x - p.x) * w, (s.y - p.y) * h);
  return { x: p.x * w, y: p.y * h, len };
}

// Why a skeleton does not look like a real person, or '' if it does.
// upperOnly: exercises that only need the upper body (arm raises), where
// legs may be off screen or hidden by a table.
export function implausible(lm, w = 1, h = 1, { upperOnly = false } = {}) {
  if (!lm || lm.length < 33) return 'none';
  if (UPPER.some((i) => vis(lm[i]) < 0.5)) return 'unclear';
  const pts = upperOnly ? UPPER : MAIN;
  const mean = pts.reduce((s, i) => s + vis(lm[i]), 0) / pts.length;
  if (mean < (upperOnly ? 0.6 : 0.5)) return 'unclear';
  const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * w, (lm[a].y - lm[b].y) * h);
  const t = torso(lm, w, h).len;
  // Shoulders to hips should be a fair part of the picture: a tiny
  // "person" is usually a pattern or object in the background.
  if (t < 0.05 * Math.max(w, h)) return 'small';
  const shoulders = d(11, 12), hips = d(23, 24);
  if (shoulders > 2.2 * t || hips > 1.8 * t) return 'shape';
  for (const [hip, knee, ankle] of [[23, 25, 27], [24, 26, 28]]) {
    if (vis(lm[hip]) < 0.5 || vis(lm[knee]) < 0.5) continue;
    const thigh = d(hip, knee);
    if (thigh > 2.2 * t) return 'shape';
    if (vis(lm[ankle]) < 0.5) continue;
    // Only too long is impossible: a thigh or shin pointing at the camera
    // (marching from the front, knee bends) can look very short.
    if (d(knee, ankle) > 2.2 * t) return 'shape';
  }
  return '';
}

export class PersonTracker {
  constructor({ upperOnly = false, jumpMs = 600 } = {}) {
    this.upperOnly = upperOnly;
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
    const ok = (poses ?? []).filter((lm) => !implausible(lm, w, h, { upperOnly: this.upperOnly }));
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
