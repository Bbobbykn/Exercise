// Demo patients for showing MoveWell to people: ten made-up older adults,
// each with a plan and about two months of workouts, in two groups of five
// (one group per practitioner account). Every record made here carries
// `demo: true`, so it can be found and removed again (Profile > Demo
// patients, or store.removeDemoPatients).
//
// Pure: no storage, no Date.now(). The workouts are random, but seeded by the
// group and the day, so the same day gives the same history (and tests are
// repeatable).

import { ALL_DAYS, ymd, addDays, isScheduled } from './schedule.js?v=20261213demo2';
import { EXERCISES } from './exercises.js?v=20261213demo2';

export const DEMO_DAYS = 61; // about two months back from today
const MWF = [1, 3, 5];
const TTS = [2, 4, 6];

// adherence: chance of doing a planned exercise on its day, at the start and
// at the end of the two months (people drift up or down).
// form: how close their best angle gets to the target (0 = far, 1 = on it),
// at the start and at the end.
export const DEMO_GROUPS = {
  1: [
    {
      name: 'Somchai Wongsawat', age: 74,
      notes: 'Knee osteoarthritis, both knees. Walks every morning. Very keen.',
      adherence: [0.93, 0.98], form: [0.55, 0.95], pain: [3, 1],
      plan: [['squat', 2, 10, 115, ALL_DAYS], ['sitToStand', 2, 8, 160, ALL_DAYS], ['kneeExtension', 2, 10, 160, MWF]],
    },
    {
      name: 'Malee Srisuk', age: 68,
      notes: 'Right total knee replacement, 10 weeks ago. Range of movement improving.',
      adherence: [0.88, 0.95], form: [0.2, 0.85], pain: [5, 2],
      plan: [['kneeExtension', 3, 10, 150, ALL_DAYS], ['kneeCurl', 2, 10, 115, ALL_DAYS], ['sitToStand', 2, 6, 150, MWF]],
    },
    {
      name: 'Prasert Chaiyaporn', age: 79,
      notes: 'Fall last year, balance not steady. Use a chair to hold on to.',
      adherence: [0.7, 0.5], form: [0.5, 0.65], pain: [1, 1],
      plan: [['marching', 2, 10, 135, ALL_DAYS], ['heelRaise', 2, 10, 32, MWF], ['hipAbduction', 2, 8, 22, TTS]],
    },
    {
      name: 'Wanida Kittisak', age: 71,
      notes: 'Low back pain. Busy looking after grandchildren, often misses sessions.',
      adherence: [0.45, 0.05], form: [0.4, 0.45], pain: [4, 4],
      plan: [['sitToStand', 2, 8, 160, ALL_DAYS], ['armRaise', 2, 10, 150, MWF]],
    },
    {
      name: 'Boonmee Thongdee', age: 83,
      notes: 'Hip fracture (left), surgery 4 months ago. Walks with a frame. Pain has been creeping up this week.',
      adherence: [0.65, 0.6], form: [0.3, 0.55], pain: [3, 3], painRising: true,
      plan: [['sitToStand', 2, 5, 145, ALL_DAYS], ['hipAbduction', 2, 8, 18, MWF], ['marching', 1, 10, 145, TTS]],
    },
  ],
  2: [
    {
      name: 'Sunee Rattanakorn', age: 66,
      notes: 'Frozen shoulder (right). Never misses a day.',
      adherence: [0.97, 0.99], form: [0.25, 0.9], pain: [4, 1],
      plan: [['armRaise', 3, 10, 140, ALL_DAYS], ['squat', 2, 8, 120, MWF]],
    },
    {
      name: 'Anan Phromsiri', age: 77,
      notes: 'Mild Parkinson\'s. Better in the mornings. Some days too stiff to start.',
      adherence: [0.55, 0.45], form: [0.35, 0.5], pain: [2, 2],
      plan: [['marching', 2, 10, 130, ALL_DAYS], ['sitToStand', 2, 6, 155, ALL_DAYS], ['armRaise', 2, 8, 150, MWF]],
    },
    {
      name: 'Ratana Boonyarit', age: 72,
      notes: 'Type 2 diabetes, weak legs. Daughter helps set up the phone.',
      adherence: [0.8, 0.93], form: [0.45, 0.8], pain: [2, 1],
      plan: [['sitToStand', 2, 10, 160, ALL_DAYS], ['heelRaise', 2, 12, 35, ALL_DAYS], ['kneeCurl', 2, 8, 100, TTS]],
    },
    {
      name: 'Chalerm Saetang', age: 81,
      notes: 'Muscle loss, uses a walker. Felt dizzy during exercise recently: check blood pressure.',
      adherence: [0.35, 0.1], form: [0.3, 0.35], pain: [3, 4], unwellDaysAgo: 3,
      plan: [['sitToStand', 2, 5, 145, ALL_DAYS], ['kneeExtension', 2, 8, 140, MWF]],
    },
    {
      name: 'Pranee Jantarasuk', age: 69,
      notes: 'Mild stroke 6 months ago, left side weaker. Works hard but tires quickly.',
      adherence: [0.6, 0.8], form: [0.3, 0.7], pain: [2, 2],
      plan: [['squat', 2, 8, 125, ALL_DAYS], ['armRaise', 2, 8, 120, ALL_DAYS], ['hipAbduction', 2, 8, 20, MWF]],
    },
  ],
};

// Small seeded random number generator (mulberry32).
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
const lerp = (a, b, f) => a + (b - a) * f;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round1 = (v) => Math.round(v * 10) / 10;

// Where a person starts on an exercise: a little short of the target, on the
// "easy" side (for squats a higher knee angle, for raises a smaller one).
function angleFor(ex, target, form, rnd) {
  const gap = ex.direction < 0 ? 30 : ex.defaultTarget < 60 ? -14 : -28;
  const best = target + gap * (0.9 - form) + (rnd() - 0.5) * 6 * (ex.direction < 0 ? -1 : 1);
  return round1(best);
}

// Builds one demo group for practitioner `practitionerId`, with history up
// to `now`. newId() and newCode(takenCodes) make ids and 4-digit patient IDs.
// Returns { users, sessions, appointments } in the store's shapes.
export function demoGroup(group, { practitionerId, now = new Date(), newId, newCode, takenCodes = [] }) {
  const people = DEMO_GROUPS[group];
  if (!people) throw new Error(`No demo group ${group}`);
  const rnd = seeded(hash(`${group}|${ymd(now)}`));
  const start = addDays(now, -(DEMO_DAYS - 1));
  const codes = [...takenCodes];
  const users = [], sessions = [], appointments = [];

  people.forEach((who, pi) => {
    const code = newCode(codes);
    codes.push(code);
    const u = {
      id: newId(), practitionerId, name: who.name, age: who.age, phone: '', notes: who.notes, code,
      demo: true, demoGroup: group,
      program: who.plan.map(([exerciseId, sets, reps, target, days]) => ({
        id: newId(), exerciseId, sets, reps, target, level: 'standard', days: [...days],
        startDate: ymd(start), endDate: '', custom: null,
      })),
    };
    users.push(u);

    // A usual time of day for each person, morning or late afternoon.
    const hour = rnd() < 0.7 ? 7 + Math.floor(rnd() * 3) : 16 + Math.floor(rnd() * 2);
    let missedRun = 0;
    for (let i = 0; i < DEMO_DAYS; i++) {
      const day = addDays(start, i);
      const f = i / (DEMO_DAYS - 1);
      const isToday = i === DEMO_DAYS - 1;
      // Today's workout only if it is already past their usual time.
      if (isToday && now.getHours() < hour + 1) continue;
      // Bad weeks happen: a missed day makes the next one a bit less likely.
      const chance = clamp(lerp(who.adherence[0], who.adherence[1], f) - missedRun * 0.04, 0.02, 0.99);
      const unwellToday = who.unwellDaysAgo != null && i === DEMO_DAYS - 1 - who.unwellDaysAgo;
      let did = false;
      let minute = Math.floor(rnd() * 40);
      for (const [k, item] of u.program.entries()) {
        if (!isScheduled(item, day)) continue;
        if (!unwellToday && rnd() > chance) continue;
        if (unwellToday && k > 0) break;
        did = true;
        const ex = EXERCISES[item.exerciseId];
        const form = clamp(lerp(who.form[0], who.form[1], f) + (rnd() - 0.5) * 0.15, 0, 1);
        const best = angleFor(ex, item.target, form, rnd);
        const avg = round1(best + (ex.direction < 0 ? 1 : -1) * (4 + rnd() * 6));
        const full = item.sets * item.reps;
        // Mostly finished; sometimes stopped early.
        const finished = !unwellToday && rnd() < lerp(0.85, 0.98, form);
        const setsCompleted = unwellToday ? 0 : finished ? item.sets : Math.max(0, item.sets - 1 - Math.floor(rnd() * item.sets));
        const reps = unwellToday ? Math.floor(rnd() * 3) + 1 : finished ? full : setsCompleted * item.reps + Math.floor(rnd() * item.reps);
        const partials = Math.round((1 - form) * rnd() * 4);
        const date = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, Math.floor(rnd() * 60));
        minute += 4 + Math.floor(rnd() * 5);
        const s = {
          id: newId(), date: date.toISOString(), demo: true, userId: u.id, exerciseId: ex.id, programItemId: item.id,
          targetSets: item.sets, targetReps: item.reps, target: item.target,
          setsCompleted, reps, partials, bestAngle: best, avgAngle: avg,
          durationSec: Math.round(reps * (4 + rnd() * 2) + (setsCompleted > 1 ? 45 * (setsCompleted - 1) : 0) + 20),
          completed: finished,
        };
        if (unwellToday) Object.assign(s, { unwell: true, unwellReasons: ['dizzy', 'tired'] });
        else if (rnd() < 0.8) {
          // After-workout check most of the time.
          let pain = lerp(who.pain[0], who.pain[1], f) + (rnd() - 0.5) * 2;
          if (who.painRising && i >= DEMO_DAYS - 7) pain = 3 + (i - (DEMO_DAYS - 7)) * 0.7;
          s.pain = clamp(Math.round(pain), 0, 10);
          const e = form + (rnd() - 0.5) * 0.4 - s.pain * 0.03;
          s.effort = e > 0.75 ? 'easy' : e > 0.4 ? 'ok' : e > 0.15 ? 'hard' : 'tooHard';
        }
        sessions.push(s);
      }
      missedRun = did ? 0 : missedRun + 1;
    }

    // Rising pain: make sure the last three checks go up and end high.
    if (who.painRising) {
      const checked = sessions.filter((s) => s.userId === u.id && s.pain != null).sort((a, b) => b.date.localeCompare(a.date));
      [7, 5, 4].forEach((p, j) => { if (checked[j]) checked[j].pain = p; });
    }

    // A check-up for most people in the next few weeks, at the clinic.
    if (pi !== 3) {
      appointments.push({
        id: newId(), userId: u.id, practitionerId,
        date: ymd(addDays(now, 2 + pi * 4 + Math.floor(rnd() * 3))),
        time: ['09:00', '10:30', '13:30', '15:00'][Math.floor(rnd() * 4)],
        place: 'Physio clinic', note: 'Review progress and adjust the plan',
      });
    }
  });
  sessions.sort((a, b) => a.date.localeCompare(b.date));
  return { users, sessions, appointments };
}

// Share of planned exercises done, per person, for checking the mix.
export function demoAdherence(user, sessions, now = new Date()) {
  const start = addDays(now, -(DEMO_DAYS - 1));
  const done = new Set(sessions.filter((s) => s.userId === user.id && s.completed).map((s) => `${ymd(new Date(s.date))}|${s.programItemId}`));
  let planned = 0, kept = 0;
  for (let i = 0; i < DEMO_DAYS - 1; i++) {
    const d = addDays(start, i);
    for (const it of user.program) if (isScheduled(it, d)) { planned++; if (done.has(`${ymd(d)}|${it.id}`)) kept++; }
  }
  return planned ? Math.round((kept / planned) * 100) : null;
}
