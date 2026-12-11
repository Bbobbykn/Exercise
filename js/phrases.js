// Coaching phrases in each language the voice coach speaks.
// Pure data and lookups with no DOM access, so it can be unit tested in Node.
// Keep phrases short: Bobby found long phrases annoying.
// Spoken lines play from recorded clips in audio/ (see tools/make-voice.mjs);
// re-run that script after changing any phrase.

export const LANGS = {
  th: { label: 'ภาษาไทย', name: 'Thai', speech: 'th-TH' },
  en: { label: 'English', name: 'English', speech: 'en-US' },
};

export const DEFAULT_LANG = 'th';

const EN = {
  squat: {
    ready: 'Good. Now slowly bend your knees.',
    waiting: 'Stand up tall to begin.',
    goal: 'Good depth. Now push back up.',
    holding: 'Hold it there.',
    partial: 'Try to bend a little lower. That one did not count.',
    nohold: 'Hold the bottom for a moment. That one did not count.',
    form: 'Keep your chest up. That one did not count.',
    more: 'Go a little lower.',
    back: 'Now stand up tall.',
    afterRep: null,
  },
  sitToStand: {
    ready: 'Good. Now stand up.',
    waiting: 'Sit down on the chair to begin.',
    goal: null,
    holding: 'Stand tall and hold.',
    partial: 'Stand up all the way. That one did not count.',
    nohold: 'Stand tall for a moment before sitting. That one did not count.',
    form: 'Stay steady. That one did not count.',
    more: 'Stand up a little more.',
    back: 'Sit down a little more.',
    afterRep: 'Now sit down slowly.',
  },
  kneeExtension: {
    ready: 'Good. Now slowly straighten your knee.',
    waiting: 'Sit back on the chair with your feet down to begin.',
    goal: 'Good. Now slowly lower your foot.',
    holding: 'Hold it straight.',
    partial: 'Straighten your knee a little more. That one did not count.',
    nohold: 'Hold your leg straight for a moment. That one did not count.',
    form: 'Sit back and stay steady. That one did not count.',
    more: 'Straighten a little more.',
    back: 'Now lower your foot to the floor.',
    afterRep: null,
  },
  kneeCurl: {
    ready: 'Good. Now slowly bend one knee, heel towards your bottom.',
    waiting: 'Stand tall and hold the chair to begin.',
    goal: 'Good. Now lower your foot slowly.',
    holding: 'Hold it there.',
    partial: 'Bend your knee a little more. That one did not count.',
    nohold: 'Hold the bend for a moment. That one did not count.',
    form: 'Stand up straight. That one did not count.',
    lean: 'Stand up straight.',
    more: 'Bend a little more.',
    back: 'Now put your foot down.',
    afterRep: null,
  },
  hipAbduction: {
    ready: 'Good. Now slowly lift one leg out to the side.',
    waiting: 'Face the phone, stand tall and hold the chair to begin.',
    goal: 'Good. Now bring your leg back slowly.',
    holding: 'Hold it there.',
    partial: 'Lift your leg out a little more. That one did not count.',
    nohold: 'Hold your leg out for a moment. That one did not count.',
    form: 'Keep your body straight. That one did not count.',
    lean: 'Keep your body straight. Do not lean.',
    more: 'Lift a little more.',
    back: 'Now bring your leg back.',
    afterRep: null,
  },
  heelRaise: {
    ready: 'Good. Now slowly rise up onto your toes.',
    waiting: 'Stand tall with your feet flat, holding the chair, to begin.',
    goal: 'Good. Now lower your heels slowly.',
    holding: 'Hold it up there.',
    partial: 'Rise a little higher. That one did not count.',
    nohold: 'Hold on your toes for a moment. That one did not count.',
    form: 'Stand up straight. That one did not count.',
    lean: 'Stand up straight.',
    more: 'Rise a little higher.',
    back: 'Now lower your heels.',
    afterRep: null,
  },
  marching: {
    ready: 'Good. Lift one knee up, then the other.',
    waiting: 'Stand tall next to the chair to begin.',
    goal: 'Good. Now put your foot down slowly.',
    holding: 'Hold it up.',
    partial: 'Lift your knee a little higher. That one did not count.',
    nohold: 'Hold your knee up for a moment. That one did not count.',
    form: 'Stand up straight. That one did not count.',
    lean: 'Stand up straight. Do not lean back.',
    more: 'Lift your knee higher.',
    back: 'Now put your foot down.',
    afterRep: null,
  },
  armRaise: {
    ready: 'Good. Now slowly raise your arms forward and up.',
    waiting: 'Rest your arms by your sides to begin.',
    goal: 'Good. Now lower your arms slowly.',
    holding: 'Hold them up.',
    partial: 'Raise your arms a little higher. That one did not count.',
    nohold: 'Hold your arms up for a moment. That one did not count.',
    form: 'Keep your back straight. That one did not count.',
    lean: 'Keep your back straight. Do not lean back.',
    more: 'Raise a little higher.',
    back: 'Now lower your arms.',
    afterRep: null,
  },
  fast: 'Too fast. Go slowly, that one did not count.',
  deepRep: 'Too deep. Stop at the target. That one did not count.',
  tooDeep: 'That is deep enough. Do not go lower.',
  lean: 'Keep your chest up.',
  notVisible: 'Step back so I can see your whole body.',
  repCount: ({ n }) => `${n}`,
  repOneMore: ({ n }) => `${n}. One more!`,
  repShown: ({ n }) => `Rep ${n}. Well done!`,
  repShownOneMore: ({ n }) => `Rep ${n}. One more!`,
  setDone: ({ n }) => `Set ${n} complete. Take a rest.`,
  getReady: 'Get ready.',
  setLabel: ({ n }) => `Set ${n}.`,
  setStart: ({ n, cue }) => `Set ${n}. ${cue}`,
  finished: 'Great work! You finished your exercise.',
  restBreathe: 'Sit down if you need to. Breathe slowly.',
  unwell: 'Stop now. Sit down and rest.',
  painAsk: 'How do you feel? Tap your pain level.',
  sample: 'Your coach will speak English.',
  subSample: 'Coaching words will show here, like this.',
};

// Thai: short and casual, the way a real trainer talks (male voice).
const TH = {
  squat: {
    ready: 'ย่อลงช้าๆ',
    waiting: 'ยืนตรงก่อนครับ',
    goal: 'ดี ขึ้นได้',
    holding: 'ค้างไว้',
    partial: 'ลงอีกนิด อันนี้ไม่นับ',
    nohold: 'ค้างก่อน อันนี้ไม่นับ',
    form: 'อกขึ้น อันนี้ไม่นับ',
    more: 'ลงอีกนิด',
    back: 'ยืนขึ้น',
    afterRep: null,
  },
  sitToStand: {
    ready: 'ลุกขึ้นเลย',
    waiting: 'นั่งก่อนครับ',
    goal: null,
    holding: 'ยืนค้างไว้',
    partial: 'ยืนให้สุด อันนี้ไม่นับ',
    nohold: 'ยืนค้างแป๊บ อันนี้ไม่นับ',
    form: 'ทรงตัวดีๆ อันนี้ไม่นับ',
    more: 'ยืนขึ้นอีก',
    back: 'นั่งลงอีก',
    afterRep: 'นั่งลงช้าๆ',
  },
  kneeExtension: {
    ready: 'เหยียดเข่าช้าๆ',
    waiting: 'นั่งพิง เท้าแตะพื้น',
    goal: 'ดี วางเท้าลง',
    holding: 'เหยียดค้างไว้',
    partial: 'เหยียดอีกนิด อันนี้ไม่นับ',
    nohold: 'ค้างก่อน อันนี้ไม่นับ',
    form: 'นั่งนิ่งๆ อันนี้ไม่นับ',
    more: 'เหยียดอีกนิด',
    back: 'วางเท้าลง',
    afterRep: null,
  },
  kneeCurl: {
    ready: 'งอเข่า ส้นเท้าไปหลัง',
    waiting: 'ยืนตรง จับเก้าอี้',
    goal: 'ดี วางเท้าลง',
    holding: 'ค้างไว้',
    partial: 'งออีกนิด อันนี้ไม่นับ',
    nohold: 'ค้างก่อน อันนี้ไม่นับ',
    form: 'ยืนตรง อันนี้ไม่นับ',
    lean: 'ยืนตรง',
    more: 'งออีกนิด',
    back: 'วางเท้าลง',
    afterRep: null,
  },
  hipAbduction: {
    ready: 'กางขาออกข้าง',
    waiting: 'หันหน้ามา จับเก้าอี้',
    goal: 'ดี หุบขากลับ',
    holding: 'ค้างไว้',
    partial: 'กางอีกนิด อันนี้ไม่นับ',
    nohold: 'ค้างก่อน อันนี้ไม่นับ',
    form: 'ตัวตรง อันนี้ไม่นับ',
    lean: 'ตัวตรง อย่าเอียง',
    more: 'กางอีกนิด',
    back: 'หุบขากลับ',
    afterRep: null,
  },
  heelRaise: {
    ready: 'เขย่งขึ้น',
    waiting: 'ยืนตรง จับเก้าอี้',
    goal: 'ดี ลงช้าๆ',
    holding: 'ค้างไว้',
    partial: 'สูงอีกนิด อันนี้ไม่นับ',
    nohold: 'ค้างก่อน อันนี้ไม่นับ',
    form: 'ยืนตรง อันนี้ไม่นับ',
    lean: 'ยืนตรง',
    more: 'สูงอีกนิด',
    back: 'ส้นเท้าลง',
    afterRep: null,
  },
  marching: {
    ready: 'ยกเข่าสลับกัน',
    waiting: 'ยืนตรงข้างเก้าอี้',
    goal: 'ดี วางเท้าลง',
    holding: 'ค้างไว้',
    partial: 'ยกสูงอีกนิด อันนี้ไม่นับ',
    nohold: 'ค้างก่อน อันนี้ไม่นับ',
    form: 'ยืนตรง อันนี้ไม่นับ',
    lean: 'ยืนตรง อย่าเอนหลัง',
    more: 'เข่าสูงอีก',
    back: 'วางเท้าลง',
    afterRep: null,
  },
  armRaise: {
    ready: 'ยกแขนขึ้นช้าๆ',
    waiting: 'แขนแนบตัวก่อน',
    goal: 'ดี ลดแขนลง',
    holding: 'ค้างไว้',
    partial: 'สูงอีกนิด อันนี้ไม่นับ',
    nohold: 'ค้างก่อน อันนี้ไม่นับ',
    form: 'หลังตรง อันนี้ไม่นับ',
    lean: 'หลังตรง อย่าเอน',
    more: 'สูงอีกนิด',
    back: 'ลดแขนลง',
    afterRep: null,
  },
  fast: 'ช้าหน่อย อันนี้ไม่นับ',
  deepRep: 'ลึกไป อันนี้ไม่นับ',
  tooDeep: 'พอแล้ว ไม่ต้องลงอีก',
  lean: 'อกขึ้น',
  notVisible: 'ถอยหลังอีกหน่อย',
  repCount: ({ n }) => `${n}`,
  repOneMore: ({ n }) => `${n} อีกหนึ่ง`,
  repShown: ({ n }) => `${n} ดีมาก`,
  repShownOneMore: ({ n }) => `${n} อีกหนึ่ง`,
  setDone: ({ n }) => `จบเซต ${n} พักก่อน`,
  getReady: 'เตรียมตัว',
  setLabel: ({ n }) => `เซต ${n}`,
  setStart: ({ n, cue }) => `เซต ${n} ${cue}`,
  finished: 'เยี่ยมครับ เสร็จแล้ว',
  restBreathe: 'นั่งพัก หายใจช้าๆ',
  unwell: 'หยุดก่อน นั่งพักครับ',
  painAsk: 'เจ็บไหมครับ กดบอกหน่อย',
  sample: 'สวัสดีครับ',
  subSample: 'คำแนะนำจะขึ้นตรงนี้',
};

export const PHRASES = { en: EN, th: TH };

export function normLang(lang) {
  return PHRASES[lang] ? lang : DEFAULT_LANG;
}

// phrase('th', 'squat.ready') or phrase('en', 'setDone', { n: 2 }).
// Falls back to English if a phrase is missing; null means "say nothing".
export function phrase(lang, key, vars = {}) {
  const get = (table) => key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), table);
  let p = get(PHRASES[normLang(lang)]);
  if (p === undefined) p = get(EN);
  if (typeof p === 'function') return p(vars);
  return p ?? null;
}

// Every line the coach can speak in a language, for recording clips.
// Set starts are spoken as two clips ("Set 2." + the start cue), so they
// are not listed whole. Numbers cover the plan limits (50 reps, 10 sets).
export const MAX_REPS = 50, MAX_SETS = 10;
export function spokenLines(lang) {
  const out = new Set();
  const walk = (o, skip) => {
    for (const [k, v] of Object.entries(o)) {
      if (skip.includes(k)) continue;
      if (typeof v === 'string') out.add(v);
      else if (v && typeof v === 'object') walk(v, []);
    }
  };
  const table = PHRASES[normLang(lang)];
  walk(table, ['subSample', 'setStart']);
  for (let n = 1; n <= MAX_REPS; n++) ['repCount', 'repOneMore'].forEach((k) => out.add(phrase(lang, k, { n })));
  for (let n = 1; n <= MAX_SETS; n++) ['setDone', 'setLabel'].forEach((k) => out.add(phrase(lang, k, { n })));
  return [...out];
}
