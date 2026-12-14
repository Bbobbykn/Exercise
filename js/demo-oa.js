// "Demo-OA patient" for presentations (Bobby, 2026-12-14): one made-up older
// adult with every exercise on the easy side, 2 sets of 10 (10 each leg for
// one-leg exercises), and about three months of made-up workouts up to
// yesterday. Today is planned but not done yet. Pure, seeded by the day.

import { ALL_DAYS, ymd, addDays } from './schedule.js?v=20261214nohosp';
import { EXERCISES } from './exercises.js?v=20261214nohosp';

export const DEMO_OA_NAME = 'Demo-OA patient';
export const DEMO_OA_EMAIL = 'demo@gmail.com';
export const DEMO_OA_DAYS = 91;

function seeded(seed) {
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
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, f) => a + (b - a) * f;
const round1 = (v) => Math.round(v * 10) / 10;

// Easier than usual: most of the way from the usual target to the easy end.
export function easyTarget(ex) {
  const [lo, hi] = ex.targetRange;
  const end = ex.direction < 0 ? hi : lo;
  return Math.round(ex.defaultTarget + (end - ex.defaultTarget) * 0.6);
}

export function demoOA({ practitionerId, now = new Date(), newId, code }) {
  const rnd = seeded(hash(`demo-oa|${ymd(now)}`));
  const start = addDays(now, -DEMO_OA_DAYS);
  const program = Object.values(EXERCISES).map((ex) => ({
    id: newId(), exerciseId: ex.id, sets: 2, reps: ex.side === 'either' ? 20 : 10, target: easyTarget(ex),
    level: 'gentle', days: [...ALL_DAYS], startDate: ymd(start), endDate: '', custom: null,
  }));
  const user = {
    id: newId(), practitionerId, name: DEMO_OA_NAME, age: 72, phone: '', code,
    notes: 'Knee osteoarthritis, both knees. Easy plan: 2 sets of 10 for every exercise (10 each leg for one-leg exercises).',
    username: DEMO_OA_EMAIL, email: DEMO_OA_EMAIL, program,
  };
  const sessions = [];
  let missed = 0;
  // Yesterday and before; today is planned but not done yet.
  for (let i = 0; i < DEMO_OA_DAYS; i++) {
    const day = addDays(start, i);
    const f = i / (DEMO_OA_DAYS - 1);
    const chance = clamp(lerp(0.7, 0.92, f) - missed * 0.05, 0.1, 0.97);
    let did = false;
    let minute = Math.floor(rnd() * 30);
    for (const item of program) {
      if (rnd() > chance) continue;
      did = true;
      const ex = EXERCISES[item.exerciseId];
      const form = clamp(lerp(0.3, 0.95, f) + (rnd() - 0.5) * 0.2, 0, 1);
      const [lo, hi] = ex.targetRange;
      const span = (hi - lo) * 0.35 * (ex.direction < 0 ? 1 : -1);
      const best = round1(item.target + span * (0.9 - form) + (rnd() - 0.5) * 3);
      const avg = round1(best + (ex.direction < 0 ? 1 : -1) * (2 + rnd() * 4));
      const finished = rnd() < lerp(0.85, 0.98, form);
      const setsCompleted = finished ? item.sets : 1;
      const reps = finished ? item.sets * item.reps : item.reps + Math.floor(rnd() * item.reps);
      const date = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 8, minute, Math.floor(rnd() * 60));
      minute += 3 + Math.floor(rnd() * 4);
      const s = {
        id: newId(), date: date.toISOString(), userId: user.id, exerciseId: ex.id, programItemId: item.id,
        targetSets: item.sets, targetReps: item.reps, target: item.target, setsCompleted, reps,
        partials: Math.round((1 - form) * rnd() * 4), bestAngle: best, avgAngle: avg,
        durationSec: Math.round(reps * (3 + rnd() * 2) + 60), completed: finished,
      };
      if (rnd() < 0.8) {
        s.pain = clamp(Math.round(lerp(3, 1, f) + (rnd() - 0.5) * 2), 0, 10);
        const e = form + (rnd() - 0.5) * 0.4;
        s.effort = e > 0.7 ? 'easy' : e > 0.35 ? 'ok' : 'hard';
      }
      sessions.push(s);
    }
    missed = did ? 0 : missed + 1;
  }
  return { user, sessions };
}
