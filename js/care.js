// Wellbeing and safety: the pain/effort check after each workout, "I feel
// unwell" stops, daily reminders, streaks and the numbers for the progress
// report. Pure functions with no DOM access, so they can be unit tested.

import { ymd, addDays, itemsOn } from './schedule.js?v=20261212langprofile';
import { t, tn, lang } from './i18n.js?v=20261212langprofile';

const DAY = 86400000;

// Pain 0-10 (numeric rating scale used in rehab).
export const PAIN_HIGH = 6; // this or more is flagged to the practitioner
export function painWord(n) {
  if (n == null) return { en: '', th: '' };
  if (n === 0) return { en: 'No pain', th: 'ไม่เจ็บ' };
  if (n <= 3) return { en: 'Mild', th: 'เจ็บนิดหน่อย' };
  if (n <= 5) return { en: 'Moderate', th: 'เจ็บปานกลาง' };
  if (n <= 7) return { en: 'Severe', th: 'เจ็บมาก' };
  return { en: 'Very severe', th: 'เจ็บมากที่สุด' };
}

// How hard the workout felt.
export const EFFORT = [
  { id: 'easy', en: 'Easy', th: 'สบาย' },
  { id: 'ok', en: 'Just right', th: 'พอดี' },
  { id: 'hard', en: 'Hard', th: 'หนัก' },
  { id: 'tooHard', en: 'Too hard', th: 'หนักเกินไป' },
];
export const effortLabel = (id) => EFFORT.find((e) => e.id === id)?.[lang === 'th' ? 'th' : 'en'] ?? '';

// What the patient felt when they pressed "Stop, I feel unwell".
export const UNWELL_REASONS = [
  { id: 'dizzy', en: 'Dizzy', th: 'เวียนหัว' },
  { id: 'pain', en: 'Pain', th: 'เจ็บ' },
  { id: 'breath', en: 'Short of breath', th: 'หายใจไม่ทัน' },
  { id: 'chest', en: 'Chest pain', th: 'เจ็บหน้าอก' },
  { id: 'tired', en: 'Very tired', th: 'เหนื่อยมาก' },
  { id: 'other', en: 'Something else', th: 'อื่นๆ' },
];
export const reasonText = (ids = []) => ids.map((id) => { const r = UNWELL_REASONS.find((x) => x.id === id); return r && (lang === 'th' ? r.th : r.en.toLowerCase()); }).filter(Boolean).join(', ');

// Emergency medical number (Thailand).
export const EMERGENCY_NUMBER = '1669';

const dayWord = (iso, now) => {
  const d = Math.round((new Date(ymd(now)) - new Date(ymd(new Date(iso)))) / DAY);
  return d <= 0 ? t('today') : d === 1 ? t('yesterday') : tn(d, '{n} day ago', '{n} days ago');
};

// Safety and wellbeing flags for the practitioner, most urgent first.
// sessions: newest first. nameOf(exerciseId) gives the exercise name.
export function careFlags(sessions, nameOf = (id) => id, now = new Date()) {
  const recent = sessions.filter((s) => now - new Date(s.date) < 7 * DAY);
  const flags = [];
  const unwell = recent.find((s) => s.unwell);
  if (unwell) {
    const why = reasonText(unwell.unwellReasons);
    flags.push({ level: 'urgent', kind: 'unwell', session: unwell, why: t('Felt unwell during {ex} {when}', { ex: t(nameOf(unwell.exerciseId)), when: dayWord(unwell.date, now) }) + (why ? ` (${why})` : '') });
  }
  const checked = recent.filter((s) => s.pain != null);
  const latest = checked[0];
  if (latest && latest.pain >= PAIN_HIGH) {
    flags.push({ level: 'high', kind: 'pain', session: latest, why: t('Pain {n}/10 after {ex} {when}', { n: latest.pain, ex: t(nameOf(latest.exerciseId)), when: dayWord(latest.date, now) }) });
  } else if (checked.length >= 3 && checked.slice(0, 3).every((s, i, a) => i === 0 || a[i - 1].pain > s.pain) && latest.pain >= 4) {
    flags.push({ level: 'high', kind: 'painRising', session: latest, why: t('Pain going up: {list} out of 10', { list: checked.slice(0, 3).reverse().map((s) => s.pain).join(' → ') }) });
  }
  const tooHard = recent.find((s) => s.effort === 'tooHard');
  if (tooHard && tooHard === recent.find((s) => s.effort)) {
    flags.push({ level: 'medium', kind: 'effort', session: tooHard, why: t('Found {ex} too hard {when}', { ex: t(nameOf(tooHard.exerciseId)), when: dayWord(tooHard.date, now) }) });
  }
  return flags;
}

// Days in a row with a finished workout. The current streak still counts
// if today has no workout yet but yesterday did.
export function streaks(sessions, now = new Date()) {
  const days = new Set(sessions.filter((s) => s.completed).map((s) => ymd(new Date(s.date))));
  let current = 0;
  let d = days.has(ymd(now)) ? new Date(now) : addDays(now, -1);
  while (days.has(ymd(d))) { current++; d = addDays(d, -1); }
  let best = 0, run = 0, prev = null;
  for (const day of [...days].sort()) {
    run = prev && ymd(addDays(new Date(prev + 'T00:00'), 1)) === day ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }
  return { current, best };
}

// Share of planned exercises finished on the day they were planned, over the
// `days` days ending today. null when nothing was planned.
export function planAdherence(program, sessions, days, now = new Date()) {
  const done = new Set(sessions.filter((s) => s.completed).map((s) => `${ymd(new Date(s.date))}|${s.programItemId}`));
  let planned = 0, kept = 0;
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(now, -i);
    for (const it of itemsOn(program, d)) {
      planned++;
      if (done.has(`${ymd(d)}|${it.id}`)) kept++;
    }
  }
  return planned ? Math.round((kept / planned) * 100) : null;
}

// Everything the one-page progress report shows, for the last `days` days.
export function reportData(user, allSessions, days = 30, now = new Date()) {
  const from = addDays(now, -(days - 1));
  const sessions = allSessions.filter((s) => new Date(s.date) >= from).sort((a, b) => a.date.localeCompare(b.date));
  const reps = sessions.reduce((n, s) => n + s.reps, 0);
  const partials = sessions.reduce((n, s) => n + s.partials, 0);
  const byEx = new Map();
  for (const s of sessions) {
    const e = byEx.get(s.exerciseId) ?? { exerciseId: s.exerciseId, sessions: 0, completed: 0, reps: 0, partials: 0, angles: [], target: s.target };
    e.sessions++;
    if (s.completed) e.completed++;
    e.reps += s.reps;
    e.partials += s.partials;
    if (s.bestAngle != null) e.angles.push(s.bestAngle);
    e.target = s.target ?? e.target;
    byEx.set(s.exerciseId, e);
  }
  const exercises = [...byEx.values()].map((e) => ({
    ...e,
    first: e.angles.length ? Math.round(e.angles[0]) : null,
    last: e.angles.length ? Math.round(e.angles[e.angles.length - 1]) : null,
    avg: e.angles.length ? Math.round(e.angles.reduce((a, b) => a + b, 0) / e.angles.length) : null,
  }));
  const pain = sessions.filter((s) => s.pain != null).map((s) => ({ date: s.date, pain: s.pain, exerciseId: s.exerciseId }));
  const effort = Object.fromEntries(EFFORT.map((e) => [e.id, sessions.filter((s) => s.effort === e.id).length]));
  return {
    from: ymd(from),
    to: ymd(now),
    days,
    workouts: sessions.filter((s) => s.completed).length,
    stopped: sessions.filter((s) => !s.completed).length,
    activeDays: new Set(sessions.map((s) => ymd(new Date(s.date)))).size,
    reps,
    quality: reps + partials ? Math.round((reps / (reps + partials)) * 100) : null,
    plan: planAdherence(user.program ?? [], allSessions, days, now),
    streak: streaks(allSessions, now),
    exercises,
    pain,
    painAvg: pain.length ? Math.round((pain.reduce((n, p) => n + p.pain, 0) / pain.length) * 10) / 10 : null,
    effort,
    unwell: sessions.filter((s) => s.unwell),
  };
}

// ---------- daily reminders ----------

export const DEFAULT_REMINDER = '09:00';
export const cleanTime = (t) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(t ?? '') ? t : DEFAULT_REMINDER);

// The next moment the reminder should go off, after `now`.
export function nextReminder(time, now = new Date()) {
  const [h, m] = cleanTime(time).split(':').map(Number);
  let at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
  if (at <= now) at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, h, m);
  return at;
}

// A calendar file with a daily event and alarm, so the phone's own calendar
// reminds them even when MoveWell is closed (works on iPhone and Android).
export function reminderIcs(time, now = new Date()) {
  const [h, m] = cleanTime(time).split(':');
  const start = `${ymd(now).replace(/-/g, '')}T${h}${m}00`;
  const stamp = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MoveWell//Reminder//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:movewell-daily-${h}${m}@movewell.app`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${start}`,
    'DURATION:PT15M',
    'RRULE:FREQ=DAILY',
    'SUMMARY:MoveWell exercises · ออกกำลังกาย',
    'DESCRIPTION:Time for your exercises. Open MoveWell. · ถึงเวลาออกกำลังกายแล้ว เปิดแอป MoveWell',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:MoveWell exercises · ออกกำลังกาย', 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

// ---------- text size ----------

export const TEXT_SIZES = [
  { id: 'normal', en: 'Normal', th: 'ปกติ', scale: 1 },
  { id: 'large', en: 'Large', th: 'ใหญ่', scale: 1.12 },
  { id: 'xl', en: 'Extra large', th: 'ใหญ่มาก', scale: 1.25 },
];
export const cleanTextSize = (v) => (TEXT_SIZES.some((t) => t.id === v) ? v : 'normal');
