// Follows one person when several are in the camera picture, so people
// walking or sitting behind the patient are not tracked or counted.
//
// Two detectors are used (js/pose.js). findAll sees up to MAX_PEOPLE but is
// slow and loses people who overlap, so it only runs to choose someone.
// findOne then follows that person; it is shown only the part of the picture
// around them, so it cannot move on to somebody else.
//
// - Start: choose the biggest person near the middle (closest to the phone).
// - Lost: wait for them to come back near the same place before choosing again.
// - tap(): follow the person at that point, if the choice was wrong.
//
// Until the first rep of a set ("settled"), someone clearly bigger can still
// take over: the patient may walk into view after the people behind them.
//
// Distances are measured in torso lengths, so they mean the same whether the
// person is near or far. No camera or DOM here, so it can be tested in Node.
// js/track.js then checks that the person followed looks like a real body
// with the exercise's body parts in view.

export const MAX_PEOPLE = 5;
const SCAN_MS = 300; // how often to look for everyone, when needed
const LOST_MS = 3000; // wait this long for the same person to come back
const LOST_EARLY_MS = 600; // before the first rep: it may not have been the patient
const TAKEOVER_MS = 900; // a bigger person must stay this long to take over
const TAKEOVER_SCORE = 1.3;
const GAP_MS = 250; // after this long unseen, only a full search may find them again
const MARGIN = 0.8; // space kept around the person, in torso lengths
const TIGHT_MARGIN = 0.2; // the same, while findOne locks on to them

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// Where a person's trunk is and how big they look. x is multiplied by the
// picture's aspect ratio so both directions use the same unit.
export function bodyOf(landmarks, aspect = 1) {
  const p = (i) => ({ x: landmarks[i].x * aspect, y: landmarks[i].y });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const shoulders = mid(p(11), p(12)), hips = mid(p(23), p(24));
  const c = mid(shoulders, hips);
  // Shoulder width helps when leaning towards the camera makes the trunk look short.
  const size = Math.max(dist(shoulders, hips), 1.1 * dist(p(11), p(12)), 0.01);
  return { x: c.x, y: c.y, size };
}

// The part of the picture (0-1) around a person, with room to move.
export function areaOf(landmarks, size, aspect = 1, margin = MARGIN) {
  const xs = landmarks.map((p) => p.x), ys = landmarks.map((p) => p.y);
  const my = size * margin, mx = my / aspect;
  const clamp = (v) => Math.min(1, Math.max(0, v));
  return {
    left: clamp(Math.min(...xs) - mx), right: clamp(Math.max(...xs) + mx),
    top: clamp(Math.min(...ys) - my), bottom: clamp(Math.max(...ys) + my),
  };
}

// Bigger and nearer the middle of the picture is better.
export function pickScore(body, aspect = 1) {
  const off = Math.min(1, Math.abs(body.x / aspect - 0.5) * 2);
  return body.size * (1 - 0.75 * off);
}

export class PersonFollower {
  constructor() { this.reset(); }

  reset() {
    this.body = null; // last known place and size of the person followed
    this.area = null; // the part of the picture findOne may look at
    this.fresh = true; // findOne must forget whoever it followed before
    this.seenAt = 0;
    this.scanAt = -Infinity;
    this.settled = false;
    this.byHand = false;
    this.rivalSince = null;
    this.tapAt = null;
  }

  settle() { this.settled = true; }
  unsettle() { this.settled = false; }

  // x, y: 0-1 in the camera picture (not mirrored).
  tap(x, y) { this.tapAt = { x, y }; }

  // findAll(): landmarks of everyone seen. findOne(area, fresh): landmarks of
  // the one person in that part of the picture, or null; fresh: start again
  // instead of continuing with the person found last time.
  // Returns the landmarks of the person followed (null if not in view), and
  // changed: true when someone new is followed, so that a rep in progress
  // does not carry over.
  update({ findAll, findOne }, aspect, now) {
    const scan = () => {
      this.scanAt = now;
      return findAll().map((landmarks) => ({ landmarks, ...bodyOf(landmarks, aspect) }));
    };
    const due = now - this.scanAt >= SCAN_MS;

    if (this.tapAt) {
      const all = scan();
      const hit = this.personAt(all, { x: this.tapAt.x * aspect, y: this.tapAt.y });
      this.tapAt = null;
      if (hit) {
        const same = this.body && this.nearest(all, this.body, 1) === hit;
        this.byHand = true;
        return this.follow(hit, aspect, now, !same, true);
      }
    }

    if (!this.body) return due ? this.choose(scan(), aspect, now) : { landmarks: null, changed: false };

    // A person cannot move further than this since they were last seen.
    const gone = now - this.seenAt;
    const landmarks = gone < GAP_MS ? findOne(this.area, this.fresh) : null;
    const seen = landmarks && { landmarks, ...bodyOf(landmarks, aspect) };
    if (seen && this.nearest([seen], this.body, 0.15 + 3 * (gone / 1000))) {
      if (!this.settled && !this.byHand && due) {
        const rival = this.rival(scan(), seen, aspect, now);
        if (rival) return this.follow(rival, aspect, now, true, true);
      }
      return this.follow(seen, aspect, now, false);
    }

    // Not where they were: look for them in the whole picture.
    if (!due) return { landmarks: null, changed: false };
    const all = scan();
    const hit = this.nearest(all, this.body, Math.min(0.65, 0.4 + gone / 2000));
    const rival = this.settled || this.byHand ? null : this.rival(all, hit ?? this.body, aspect, now);
    if (rival) return this.follow(rival, aspect, now, true, true);
    if (hit) return this.follow(hit, aspect, now, false, true);
    if (gone < (this.settled || this.byHand ? LOST_MS : LOST_EARLY_MS)) return { landmarks: null, changed: false };
    this.body = null;
    this.byHand = false;
    return this.choose(all, aspect, now);
  }

  choose(all, aspect, now) {
    let best = null;
    for (const p of all) if (!best || pickScore(p, aspect) > pickScore(best, aspect)) best = p;
    return best ? this.follow(best, aspect, now, true, true) : { landmarks: null, changed: false };
  }

  personAt(all, at) {
    let best = null, bestD = Infinity;
    for (const p of all) {
      const dx = Math.abs(at.x - p.x), dy = Math.abs(at.y - p.y);
      if (dx > p.size * 0.9 || dy > p.size * 2.2) continue; // outside their body
      const d = Math.hypot(dx, dy / 2.4) / p.size;
      if (d < bestD) { best = p; bestD = d; }
    }
    return best;
  }

  // The person closest to a known place and of about the same size, within
  // reach (in torso lengths).
  nearest(all, body, reach) {
    let best = null, bestCost = Infinity;
    for (const p of all) {
      const ratio = p.size / body.size;
      const d = Math.hypot(p.x - body.x, p.y - body.y) / body.size;
      if (d > reach || ratio < 0.55 || ratio > 1.8) continue;
      const cost = d + Math.abs(Math.log(ratio));
      if (cost < bestCost) { best = p; bestCost = cost; }
    }
    return best;
  }

  // Someone clearly bigger than the person followed, who stays in view.
  rival(all, current, aspect, now) {
    const limit = pickScore(current, aspect) * TAKEOVER_SCORE;
    let best = null;
    for (const p of all) {
      const s = pickScore(p, aspect);
      const isCurrent = Math.hypot(p.x - current.x, p.y - current.y) < current.size * 0.35;
      if (!isCurrent && s > limit && (!best || s > pickScore(best, aspect))) best = p;
    }
    if (!best) return (this.rivalSince = null);
    this.rivalSince ??= now;
    return now - this.rivalSince >= TAKEOVER_MS ? best : null;
  }

  // fresh: found by the full search, so findOne has to lock on to them.
  follow(p, aspect, now, changed, fresh = false) {
    // Size is averaged so bending forward for a moment doesn't change it much.
    const size = changed || !this.body ? p.size : this.body.size * 0.9 + p.size * 0.1;
    this.body = { x: p.x, y: p.y, size };
    this.area = areaOf(p.landmarks, size, aspect, fresh ? TIGHT_MARGIN : MARGIN);
    this.fresh = fresh;
    this.seenAt = now;
    if (changed) this.rivalSince = null;
    return { landmarks: p.landmarks, changed };
  }
}
