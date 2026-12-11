// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { careFlags, streaks, planAdherence, reportData, nextReminder, reminderIcs, cleanTime, painWord, cleanTextSize, PAIN_HIGH } from '../js/care.js';

const now = new Date(2026, 11, 11, 18, 0);
const at = (daysAgo, h = 9) => new Date(2026, 11, 11 - daysAgo, h, 0).toISOString();
const sess = (o) => ({ exerciseId: 'squat', programItemId: 'a', reps: 8, partials: 2, completed: true, bestAngle: 110, target: 115, ...o });

test('felt unwell comes first, then high pain', () => {
  const s = [sess({ date: at(0), pain: 7 }), sess({ date: at(1), unwell: true, completed: false, unwellReasons: ['dizzy'] })];
  const f = careFlags(s, () => 'Squats', now);
  assert.equal(f[0].kind, 'unwell');
  assert.match(f[0].why, /Felt unwell during Squats yesterday \(dizzy\)/);
  assert.equal(f[1].kind, 'pain');
  assert.match(f[1].why, /Pain 7\/10 after Squats today/);
});

test('rising pain and "too hard" are flagged; old or low pain is not', () => {
  const rising = [sess({ date: at(0), pain: 5 }), sess({ date: at(1), pain: 3 }), sess({ date: at(2), pain: 1 })];
  assert.equal(careFlags(rising, (x) => x, now)[0].kind, 'painRising');
  assert.equal(careFlags([sess({ date: at(0), pain: 2, effort: 'tooHard' })], (x) => x, now)[0].kind, 'effort');
  assert.deepEqual(careFlags([sess({ date: at(9), pain: 9, unwell: true })], (x) => x, now), []);
  assert.deepEqual(careFlags([sess({ date: at(0), pain: PAIN_HIGH - 1 })], (x) => x, now), []);
});

test('streaks count days in a row, today or up to yesterday', () => {
  const s = [0, 1, 2, 5, 6, 7, 8].map((d) => sess({ date: at(d) }));
  assert.deepEqual(streaks(s, now), { current: 3, best: 4 });
  assert.deepEqual(streaks([sess({ date: at(1) })], now), { current: 1, best: 1 });
  assert.deepEqual(streaks([sess({ date: at(2) })], now), { current: 0, best: 1 });
});

test('plan adherence counts planned items finished that day', () => {
  const program = [{ id: 'a', days: [0, 1, 2, 3, 4, 5, 6] }];
  assert.equal(planAdherence(program, [sess({ date: at(0) }), sess({ date: at(3) })], 4, now), 50);
  assert.equal(planAdherence([], [], 7, now), null);
});

test('report data sums the period and tracks angle change', () => {
  const s = [sess({ date: at(0), bestAngle: 100, pain: 2, effort: 'ok' }), sess({ date: at(5), bestAngle: 120, pain: 4 }), sess({ date: at(40), pain: 9 })];
  const r = reportData({ program: [] }, s, 30, now);
  assert.equal(r.workouts, 2);
  assert.equal(r.reps, 16);
  assert.equal(r.quality, 80);
  assert.equal(r.painAvg, 3);
  assert.deepEqual(r.pain.map((p) => p.pain), [4, 2]);
  assert.equal(r.exercises[0].first, 120);
  assert.equal(r.exercises[0].last, 100);
  assert.equal(r.effort.ok, 1);
});

test('reminders: next time and a daily calendar file', () => {
  assert.equal(cleanTime('25:00'), '09:00');
  assert.equal(nextReminder('19:30', now).getDate(), 11);
  assert.equal(nextReminder('08:00', now).getDate(), 12);
  const ics = reminderIcs('08:05', now);
  assert.match(ics, /RRULE:FREQ=DAILY/);
  assert.match(ics, /DTSTART:20261211T080500/);
  assert.match(ics, /BEGIN:VALARM/);
  assert.ok(ics.includes('\r\n'));
});

test('pain words and text sizes', () => {
  assert.equal(painWord(0).en, 'No pain');
  assert.equal(painWord(8).th, 'เจ็บมากที่สุด');
  assert.equal(cleanTextSize('huge'), 'normal');
  assert.equal(cleanTextSize('xl'), 'xl');
});
