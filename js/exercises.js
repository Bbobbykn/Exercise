// Exercise definitions, joint-angle maths and the rep counter.
// Pure logic with no DOM access, so it can be unit tested in Node.

// MediaPipe Pose landmark indices.
export const LM = {
  left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 },
};
// Used to pick the side the camera sees best: the main body points.
const CORE = ['shoulder', 'hip', 'knee', 'ankle'];

// Landmark index of a named point on one side. "otherHip" is the hip on the
// opposite side (used for side leg raises, measured against the pelvis).
export function lmIndex(side, name) {
  if (name.startsWith('other')) {
    const other = side === 'left' ? 'right' : 'left';
    return LM[other][name[5].toLowerCase() + name.slice(6)];
  }
  return LM[side][name];
}

export const EXERCISES = {
  squat: {
    id: 'squat',
    video: 'https://youtu.be/A8_Zwr3SIac', // NUH NHS Trust, Spine School: The Squats
    name: 'Squats',
    // Knee angle: hip - knee - ankle. ~175° standing, smaller as you bend.
    points: ['hip', 'knee', 'ankle'],
    jointLabel: 'Knee angle',
    targetLabel: 'Knee',
    targetWord: 'Knees to',
    about: 'Builds thigh and hip strength for walking, stairs and getting up.',
    direction: -1, // the angle gets smaller toward the goal
    startLabel: 'Standing tall from',
    startRange: [140, 180],
    moveRange: [100, 175],
    startAngle: 165, // standing fully tall
    moveAngle: 145, // clearly started bending
    defaultTarget: 110, // practitioner can set 80-145° (higher = shallower, e.g. after knee surgery)
    targetRange: [80, 145],
    countAt: 'return', // a rep counts once you are back up
    checkTrunk: true,
    safeLimit: 60, // deeper than this is too deep for most older adults
    setup: [
      'Place a sturdy chair or counter next to you for support.',
      'Prop the phone up about 2-3 metres away, sideways on to you.',
      'Make sure your whole body, head to feet, is on screen.',
    ],
    cues: {
      ready: 'Good. Now slowly bend your knees.',
      waiting: 'Stand up tall to begin.',
      goal: 'Good depth. Now push back up.',
      holding: 'Hold it there.',
      partial: 'Try to bend a little lower. That one did not count.',
      nohold: 'Hold the bottom for a moment. That one did not count.',
      form: 'Keep your chest up. That one did not count.',
    },
  },
  sitToStand: {
    id: 'sitToStand',
    video: 'https://youtu.be/xeKgx4BYkDo', // NUH NHS Trust, Spine School: Sit Stands
    name: 'Sit to stand',
    // Hip angle: shoulder - hip - knee. ~90-110° seated, ~170° standing.
    points: ['shoulder', 'hip', 'knee'],
    jointLabel: 'Hip angle',
    targetLabel: 'Hip',
    targetWord: 'Stand to',
    about: 'Practises getting up from a chair safely, a key everyday skill.',
    direction: 1, // the angle gets bigger toward the goal
    startLabel: 'Seated at or below',
    startRange: [80, 135],
    moveRange: [90, 165],
    startAngle: 120, // seated
    moveAngle: 135, // clearly started rising
    defaultTarget: 160, // practitioner can set 140-175°
    targetRange: [140, 175],
    countAt: 'goal', // a rep counts when you are fully standing
    checkTrunk: false,
    setup: [
      'Use a sturdy chair without wheels, pushed against a wall.',
      'Prop the phone up about 2-3 metres away, sideways on to you.',
      'Make sure your whole body and the chair are on screen.',
    ],
    cues: {
      ready: 'Good. Now stand up.',
      waiting: 'Sit down on the chair to begin.',
      goal: null,
      holding: 'Stand tall and hold.',
      partial: 'Stand up all the way. That one did not count.',
      nohold: 'Stand tall for a moment before sitting. That one did not count.',
      form: 'Stay steady. That one did not count.',
    },
  },
  // The exercises below follow the strength and balance exercises used in
  // fall-prevention programmes for older adults (e.g. the Otago Exercise
  // Programme): front and back of the knee, side of the hip, calves, plus
  // marching for balance and arm raises for shoulder movement.
  kneeExtension: {
    id: 'kneeExtension',
    video: 'https://youtu.be/HB0hHrXwImI', // Rotherham NHS FT: Seated knee extension
    name: 'Seated knee extension',
    // Knee angle: hip - knee - ankle. ~90° seated, ~175° with the leg straight.
    points: ['hip', 'knee', 'ankle'],
    need: ['hip', 'knee', 'ankle'],
    side: 'either', // either leg counts
    jointLabel: 'Knee angle',
    targetLabel: 'Knee',
    targetWord: 'Straighten to',
    about: 'Strengthens the front of the thigh to steady the knee for walking and stairs.',
    direction: 1,
    startLabel: 'Knee bent at or below',
    startRange: [70, 135],
    moveRange: [80, 165],
    startAngle: 110, // seated, foot on the floor
    moveAngle: 120,
    defaultTarget: 160, // practitioner can set 115-178° (lower for a stiff knee)
    targetRange: [115, 178],
    countAt: 'return', // counts once the foot is back down
    checkTrunk: false,
    setup: [
      'Sit back in a sturdy chair, feet flat on the floor.',
      'Prop the phone up about 2 metres away, sideways on to you.',
      'Make sure your hips, knees and feet are on screen.',
    ],
    cues: {
      ready: 'Good. Now slowly straighten your knee.',
      waiting: 'Sit back on the chair with your feet down to begin.',
      goal: 'Good. Now slowly lower your foot.',
      holding: 'Hold it straight.',
      partial: 'Straighten your knee a little more. That one did not count.',
      nohold: 'Hold your leg straight for a moment. That one did not count.',
      form: 'Sit back and stay steady. That one did not count.',
    },
  },
  kneeCurl: {
    id: 'kneeCurl',
    video: 'https://youtu.be/BXWQn6HPWt8', // Rotherham NHS FT: Standing knee flexion
    name: 'Standing knee bend',
    // Knee angle: hip - knee - ankle. ~175° standing, smaller as the heel lifts behind.
    points: ['hip', 'knee', 'ankle'],
    side: 'either',
    jointLabel: 'Knee angle',
    targetLabel: 'Knee',
    targetWord: 'Bend knee to',
    about: 'Strengthens the back of the thigh for a steadier step and better knee control.',
    direction: -1,
    startLabel: 'Leg straight from',
    startRange: [140, 180],
    moveRange: [90, 175],
    startAngle: 160,
    moveAngle: 150,
    defaultTarget: 100, // practitioner can set 70-145° (higher = less bend)
    targetRange: [70, 145],
    countAt: 'return',
    checkTrunk: true,
    maxLean: 25,
    setup: [
      'Stand tall holding the back of a sturdy chair or a counter.',
      'Prop the phone up about 2-3 metres away, half turned towards you.',
      'Make sure your whole body, head to feet, is on screen.',
    ],
    cues: {
      ready: 'Good. Now slowly bend one knee, heel towards your bottom.',
      waiting: 'Stand tall and hold the chair to begin.',
      goal: 'Good. Now lower your foot slowly.',
      holding: 'Hold it there.',
      partial: 'Bend your knee a little more. That one did not count.',
      nohold: 'Hold the bend for a moment. That one did not count.',
      form: 'Stand up straight. That one did not count.',
      lean: 'Stand up straight.',
    },
  },
  hipAbduction: {
    id: 'hipAbduction',
    video: 'https://youtu.be/m6lQ1A_CV90', // Rotherham NHS FT: Standing hip abduction
    name: 'Side leg raise',
    // How far the thigh moves out to the side, measured against the pelvis
    // (knee - hip - other hip, minus 90°): ~0° standing, ~25° lifted.
    points: ['knee', 'hip', 'otherHip'],
    offset: -90,
    side: 'either',
    jointLabel: 'Leg-out angle',
    targetLabel: 'Leg out',
    targetWord: 'Leg out to',
    about: 'Strengthens the side hip muscles that keep you steady and help prevent falls.',
    direction: 1,
    startLabel: 'Legs together at or below',
    startRange: [0, 20],
    moveRange: [3, 40],
    startAngle: 12,
    moveAngle: 15,
    defaultTarget: 25, // practitioner can set 15-45°
    targetRange: [15, 45],
    countAt: 'return',
    checkTrunk: true,
    maxLean: 20, // leaning sideways to lift the leg is the usual cheat
    setup: [
      'Stand tall holding the back of a sturdy chair or a counter.',
      'Prop the phone up about 2-3 metres away, facing you.',
      'Make sure your whole body, head to feet, is on screen.',
    ],
    cues: {
      ready: 'Good. Now slowly lift one leg out to the side.',
      waiting: 'Face the phone, stand tall and hold the chair to begin.',
      goal: 'Good. Now bring your leg back slowly.',
      holding: 'Hold it there.',
      partial: 'Lift your leg out a little more. That one did not count.',
      nohold: 'Hold your leg out for a moment. That one did not count.',
      form: 'Keep your body straight. That one did not count.',
      lean: 'Keep your body straight. Do not lean.',
    },
  },
  heelRaise: {
    id: 'heelRaise',
    video: 'https://youtu.be/9AMv4gMGxUk', // Rotherham NHS FT: Heel raise from floor
    name: 'Heel raises',
    // Foot angle: knee - ankle - toe, minus 90°. ~15° flat, bigger on tiptoe.
    points: ['knee', 'ankle', 'toe'],
    need: ['shoulder', 'hip', 'knee', 'ankle', 'toe'],
    offset: -90,
    jointLabel: 'Heel-lift angle',
    targetLabel: 'Heel lift',
    targetWord: 'Heels up to',
    about: 'Strengthens the calves for pushing off when walking and for better balance.',
    direction: 1,
    startLabel: 'Heels down at or below',
    startRange: [0, 35],
    moveRange: [3, 50],
    startAngle: 25,
    moveAngle: 28,
    defaultTarget: 35, // practitioner can set 28-55°
    targetRange: [28, 55],
    countAt: 'return',
    checkTrunk: true,
    maxLean: 25,
    setup: [
      'Stand tall holding the back of a sturdy chair or a counter.',
      'Prop the phone up low, about 2 metres away, sideways on to you.',
      'Make sure your whole body and your feet are on screen.',
    ],
    cues: {
      ready: 'Good. Now slowly rise up onto your toes.',
      waiting: 'Stand tall with your feet flat, holding the chair, to begin.',
      goal: 'Good. Now lower your heels slowly.',
      holding: 'Hold it up there.',
      partial: 'Rise a little higher. That one did not count.',
      nohold: 'Hold on your toes for a moment. That one did not count.',
      form: 'Stand up straight. That one did not count.',
      lean: 'Stand up straight.',
    },
  },
  marching: {
    id: 'marching',
    video: 'https://youtu.be/xom-st-GwW4', // MU Health: Standing March
    name: 'Marching on the spot',
    // Hip angle: shoulder - hip - knee. ~175° standing, smaller as the knee lifts.
    points: ['shoulder', 'hip', 'knee'],
    side: 'either', // each knee lift is one rep
    jointLabel: 'Hip angle',
    targetLabel: 'Hip',
    targetWord: 'Knee up to',
    about: 'Builds hip strength and balance on one leg, for safer walking.',
    direction: -1,
    startLabel: 'Standing tall from',
    startRange: [140, 180],
    moveRange: [100, 175],
    startAngle: 160,
    moveAngle: 155,
    defaultTarget: 130, // practitioner can set 95-155°
    targetRange: [95, 155],
    countAt: 'return',
    checkTrunk: true,
    maxLean: 25,
    setup: [
      'Stand tall next to a sturdy chair or counter, one hand on it.',
      'Prop the phone up about 2-3 metres away, half turned towards you.',
      'Make sure your whole body, head to feet, is on screen.',
    ],
    cues: {
      ready: 'Good. Lift one knee up, then the other.',
      waiting: 'Stand tall next to the chair to begin.',
      goal: 'Good. Now put your foot down slowly.',
      holding: 'Hold it up.',
      partial: 'Lift your knee a little higher. That one did not count.',
      nohold: 'Hold your knee up for a moment. That one did not count.',
      form: 'Stand up straight. That one did not count.',
      lean: 'Stand up straight. Do not lean back.',
    },
  },
  armRaise: {
    id: 'armRaise',
    video: 'https://youtu.be/REeAfDBuVvw', // Rotherham NHS FT: Shoulder flexion
    name: 'Arm raises',
    // Shoulder angle: hip - shoulder - elbow. ~15° arms down, ~170° overhead.
    points: ['hip', 'shoulder', 'elbow'],
    need: ['shoulder', 'hip', 'elbow'], // can be done seated or standing
    jointLabel: 'Shoulder angle',
    targetLabel: 'Arm',
    targetWord: 'Arms up to',
    about: 'Keeps the shoulders moving for reaching up, dressing and daily tasks.',
    direction: 1,
    startLabel: 'Arms down at or below',
    startRange: [0, 70],
    moveRange: [10, 140],
    startAngle: 35,
    moveAngle: 50,
    defaultTarget: 150, // practitioner can set 80-175° (lower for stiff shoulders)
    targetRange: [80, 175],
    countAt: 'return',
    checkTrunk: true,
    maxLean: 20, // leaning back to get the arms higher
    setup: [
      'Sit tall on a sturdy chair, or stand holding nothing.',
      'Prop the phone up about 2 metres away, sideways on to you.',
      'Make sure your head, arms and hips are on screen.',
    ],
    cues: {
      ready: 'Good. Now slowly raise your arms forward and up.',
      waiting: 'Rest your arms by your sides to begin.',
      goal: 'Good. Now lower your arms slowly.',
      holding: 'Hold them up.',
      partial: 'Raise your arms a little higher. That one did not count.',
      nohold: 'Hold your arms up for a moment. That one did not count.',
      form: 'Keep your back straight. That one did not count.',
      lean: 'Keep your back straight. Do not lean back.',
    },
  },
};

// How strict counting is, set per exercise by the practitioner.
// holdMs: how long the target position must be held.
// minRepMs: reps faster than this are not counted.
export const STRICTNESS = {
  gentle: { label: 'Gentle', holdMs: 300, minRepMs: 1500 },
  standard: { label: 'Standard', holdMs: 600, minRepMs: 2000 },
  strict: { label: 'Strict', holdMs: 1000, minRepMs: 3000 },
};

// Every counting rule for one plan item. Presets fill in hold and rep time;
// with level 'custom' the practitioner sets each rule (item.custom) and
// anything left blank falls back to the Standard preset and exercise default.
export function customFields(exercise) {
  const down = exercise.direction < 0;
  const [sLo, sHi] = exercise.startRange ?? (down ? [140, 180] : [80, 135]);
  const [mLo, mHi] = exercise.moveRange ?? (down ? [100, 175] : [90, 165]);
  const f = [
    { key: 'holdMs', label: 'Hold at target', unit: 's', min: 0, max: 5, step: 0.1, scale: 1000 },
    { key: 'minRepMs', label: 'Minimum time per rep', unit: 's', min: 0, max: 10, step: 0.5, scale: 1000 },
    { key: 'startAngle', label: exercise.startLabel ?? (down ? 'Start from' : 'Start at or below'), unit: '°', min: sLo, max: sHi, step: 1 },
    { key: 'moveAngle', label: down ? 'Rep starts below' : 'Rep starts above', unit: '°', min: mLo, max: mHi, step: 1 },
  ];
  if (exercise.checkTrunk) f.push({ key: 'maxLean', label: 'Max body lean', unit: '°', min: 10, max: 90, step: 1 });
  if (exercise.safeLimit != null) f.push({ key: 'safeLimit', label: 'Too deep below', unit: '°', min: 30, max: 120, step: 1 });
  return f;
}

// The target angle for one patient's plan item: the practitioner's own
// setting if there is one, otherwise the exercise default, kept in range.
export function itemTarget(exercise, item = {}) {
  const raw = item?.target;
  const v = Math.round(Number(raw));
  if (raw == null || raw === '' || !Number.isFinite(v)) return exercise.defaultTarget;
  const [lo, hi] = exercise.targetRange;
  return Math.min(hi, Math.max(lo, v));
}

// True when the practitioner set a target different from the usual one.
export const isPersonalTarget = (exercise, item) => itemTarget(exercise, item) !== exercise.defaultTarget;

export function countingRules(exercise, item = {}) {
  const d = exercise.direction;
  const target = itemTarget(exercise, item);
  const preset = STRICTNESS[item.level] ?? STRICTNESS.standard;
  const r = {
    target,
    holdMs: preset.holdMs,
    minRepMs: preset.minRepMs,
    startAngle: exercise.startAngle,
    moveAngle: exercise.moveAngle,
    maxLean: exercise.checkTrunk ? (exercise.maxLean ?? MAX_TRUNK_LEAN) : null,
    safeLimit: exercise.safeLimit ?? null,
  };
  if (item.level === 'custom' && item.custom) {
    for (const f of customFields(exercise)) {
      const v = Number(item.custom[f.key]);
      if (item.custom[f.key] == null || item.custom[f.key] === '' || Number.isNaN(v)) continue;
      const scale = f.scale ?? 1;
      r[f.key] = Math.min(f.max * scale, Math.max(f.min * scale, v));
    }
  }
  // Keep the angles in a sensible order: start, then "moving", then target,
  // then the safe limit (falling for squats, rising for sit-to-stand).
  if (d < 0) {
    r.startAngle = Math.max(r.startAngle, target + 2);
    r.moveAngle = Math.min(Math.max(r.moveAngle, target + 1), r.startAngle - 1);
    if (r.safeLimit != null) r.safeLimit = Math.min(r.safeLimit, target - 1);
  } else {
    r.startAngle = Math.min(r.startAngle, target - 2);
    r.moveAngle = Math.max(Math.min(r.moveAngle, target - 1), r.startAngle + 1);
    if (r.safeLimit != null) r.safeLimit = Math.max(r.safeLimit, target + 1);
  }
  return r;
}

export const fastCue = 'Too fast. Go slowly, that one did not count.';

export function exerciseName(id) {
  return EXERCISES[id]?.name ?? id;
}

// Angle at b (degrees) formed by a-b-c. Landmarks are normalised 0-1, so
// scale by the frame size to avoid distortion on non-square video.
export function jointAngle(a, b, c, width = 1, height = 1) {
  const abx = (a.x - b.x) * width, aby = (a.y - b.y) * height;
  const cbx = (c.x - b.x) * width, cby = (c.y - b.y) * height;
  const dot = abx * cbx + aby * cby;
  const mag = Math.hypot(abx, aby) * Math.hypot(cbx, cby);
  if (!mag) return NaN;
  const cos = Math.min(1, Math.max(-1, dot / mag));
  return (Math.acos(cos) * 180) / Math.PI;
}

// How far the torso leans from vertical (degrees), 0 = upright.
export function trunkLean(shoulder, hip, width = 1, height = 1) {
  const dx = (shoulder.x - hip.x) * width;
  const dy = (shoulder.y - hip.y) * height;
  return (Math.atan2(Math.abs(dx), -dy) * 180) / Math.PI;
}

// Pick the body side the camera sees best.
export function pickSide(landmarks, names = CORE) {
  const vis = (side) =>
    names.reduce((s, n) => s + (landmarks[lmIndex(side, n)]?.visibility ?? 0), 0);
  return vis('left') >= vis('right') ? 'left' : 'right';
}

// The exercise's angle on one side, or null if any needed point is unclear.
function sideAngle(exercise, landmarks, side, width, height, minVisibility) {
  const need = [...new Set([...(exercise.need ?? CORE), ...exercise.points])];
  if (need.some((n) => { const p = landmarks[lmIndex(side, n)]; return !p || (p.visibility ?? 1) < minVisibility; })) return null;
  const pts = exercise.points.map((n) => landmarks[lmIndex(side, n)]);
  const angle = jointAngle(pts[0], pts[1], pts[2], width, height) + (exercise.offset ?? 0);
  return Number.isNaN(angle) ? null : { angle, pts };
}

// Reads the exercise's joint angle from one frame of landmarks.
// Returns null when the needed joints are not clearly visible.
// By default the shoulder, hip, knee and ankle on the side the camera sees
// best must all be clearly visible, so reps are never counted from a
// half-seen or guessed body. Exercises done with one leg at a time
// (side: 'either') measure both legs and follow the one that is moving.
export function measure(exercise, landmarks, width, height, minVisibility = 0.65) {
  if (!landmarks) return null;
  const either = exercise.side === 'either';
  const sides = either ? ['left', 'right'] : [pickSide(landmarks, exercise.need ?? CORE)];
  let best = null;
  for (const side of sides) {
    const r = sideAngle(exercise, landmarks, side, width, height, either ? 0.5 : minVisibility);
    if (!r) continue;
    const further = exercise.direction < 0 ? r.angle < best?.angle : r.angle > best?.angle;
    if (!best || further) best = { side, ...r };
  }
  if (!best) return null;
  const { side, angle, pts } = best;
  const sh = landmarks[LM[side].shoulder], hip = landmarks[LM[side].hip];
  const lean = (sh?.visibility ?? 1) >= 0.5 ? trunkLean(sh, hip, width, height) : 0;
  return { side, angle, lean, joint: pts[1], index: lmIndex(side, exercise.points[1]), points: pts };
}

// Exponential smoothing to calm jittery pose estimates.
export class Smoother {
  constructor(alpha = 0.4) {
    this.alpha = alpha;
    this.value = null;
  }
  next(v) {
    this.value = this.value == null ? v : this.alpha * v + (1 - this.alpha) * this.value;
    return this.value;
  }
  reset() {
    this.value = null;
  }
}

// State machine: waiting -> start -> moving -> goal -> start ...
// A rep only counts when the person
//   - starts from the proper start position (standing tall / seated),
//   - reaches the target angle and holds it for holdMs,
//   - keeps good form the whole way (formOk passed in each frame),
//   - takes at least minRepMs (no bouncing or rushing),
//   - stays in view (interrupt() cancels a rep in progress).
// Anything else is a partial rep with a reason:
// 'shallow' | 'nohold' | 'form' | 'fast'.
export class RepCounter {
  constructor({ direction, startAngle, moveAngle, goalAngle, countAt, holdMs = 0, minRepMs = 0 }) {
    Object.assign(this, { direction, startAngle, moveAngle, goalAngle, countAt, holdMs, minRepMs });
    this.state = 'waiting';
    this.reps = 0;
    this.partials = 0;
    this.extreme = null;
    this.repStart = 0;
    this.goalSince = null;
    this.touchedGoal = false;
    this.badForm = false;
  }

  static forExercise(exercise, target, level = 'standard', custom = null) {
    const r = countingRules(exercise, { target, level, custom });
    return new RepCounter({
      direction: exercise.direction,
      startAngle: r.startAngle,
      moveAngle: r.moveAngle,
      goalAngle: r.target,
      countAt: exercise.countAt,
      holdMs: r.holdMs,
      minRepMs: r.minRepMs,
    });
  }

  // The person left the frame or tracking was lost: drop any rep in
  // progress and wait for them to get back into the start position.
  interrupt() {
    if (this.state === 'moving' || this.state === 'goal') this.state = 'waiting';
  }

  update(a, now = Date.now(), formOk = true) {
    const d = this.direction;
    const atStart = d < 0 ? a >= this.startAngle : a <= this.startAngle;
    const left = d < 0 ? a < this.moveAngle : a > this.moveAngle;
    const atGoal = d < 0 ? a <= this.goalAngle : a >= this.goalAngle;
    const events = [];

    if (this.state === 'waiting') {
      if (atStart) {
        this.state = 'start';
        events.push({ type: 'ready' });
      }
      return events;
    }
    if (this.state === 'start' && (left || atGoal)) {
      this.state = 'moving';
      this.repStart = now;
      this.extreme = a;
      this.goalSince = null;
      this.touchedGoal = false;
      this.badForm = false;
    }
    if (this.state === 'moving' || this.state === 'goal') {
      this.extreme = d < 0 ? Math.min(this.extreme, a) : Math.max(this.extreme, a);
      if (!formOk) this.badForm = true;
    }
    if (this.state === 'moving') {
      if (atGoal) {
        if (this.goalSince == null) {
          this.goalSince = now;
          this.touchedGoal = true;
          if (this.holdMs > 0) events.push({ type: 'holding' });
        }
        if (now - this.goalSince >= this.holdMs) {
          this.state = 'goal';
          events.push({ type: 'goal' });
          if (this.countAt === 'goal') events.push(this.#finish(now));
        }
      } else {
        this.goalSince = null;
        if (atStart) {
          this.state = 'start';
          events.push(this.#partial(this.touchedGoal ? 'nohold' : 'shallow'));
        }
      }
    } else if (this.state === 'goal' && atStart) {
      this.state = 'start';
      events.push({ type: 'returned' });
      if (this.countAt === 'return') events.push(this.#finish(now));
    }
    return events;
  }

  #partial(reason) {
    this.partials++;
    return { type: 'partial', reason, extreme: this.extreme };
  }

  #finish(now) {
    const duration = now - this.repStart;
    if (this.badForm) return this.#partial('form');
    // Counting on reaching the goal only times the way up, so allow half.
    const minMs = this.countAt === 'goal' ? this.minRepMs / 2 : this.minRepMs;
    if (duration < minMs) return this.#partial('fast');
    this.reps++;
    return { type: 'rep', count: this.reps, extreme: this.extreme, duration };
  }
}

// Green/red colouring for the camera view. A counted joint is "good" when it
// is in a proper position: the start position (standing tall / seated) or at
// the practitioner's target. In between, or past the safe limit, it is red.
// Exercises with checkTrunk also check the body is not leaning too far.
export const MAX_TRUNK_LEAN = 50;

export function formChecks(exercise, landmarks, width, height, target, rules = countingRules(exercise, { target }), minVisibility = 0.5) {
  if (!landmarks) return [];
  const goal = rules.target;
  const d = exercise.direction;
  const checks = [];
  for (const side of ['left', 'right']) {
    const idx = LM[side];
    const ids = exercise.points.map((p) => lmIndex(side, p));
    const pts = ids.map((i) => landmarks[i]);
    if (pts.some((p) => !p || (p.visibility ?? 1) < minVisibility)) continue;
    const a = jointAngle(pts[0], pts[1], pts[2], width, height) + (exercise.offset ?? 0);
    if (Number.isNaN(a)) continue;
    const atStart = d < 0 ? a >= rules.startAngle : a <= rules.startAngle;
    const atGoal = d < 0 ? a <= goal : a >= goal;
    const tooFar = rules.safeLimit != null && (d < 0 ? a < rules.safeLimit : a > rules.safeLimit);
    checks.push({ ids, good: (atStart || atGoal) && !tooFar });

    if (exercise.checkTrunk) {
      const sh = landmarks[idx.shoulder], hip = landmarks[idx.hip];
      if ((sh.visibility ?? 1) >= minVisibility) {
        checks.push({ ids: [idx.shoulder, idx.hip], good: trunkLean(sh, hip, width, height) <= (rules.maxLean ?? MAX_TRUNK_LEAN) });
      }
    }
  }
  return checks;
}
