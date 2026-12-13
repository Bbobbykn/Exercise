// Coaching phrases in each language the voice coach speaks.
// Pure data and lookups with no DOM access, so it can be unit tested in Node.
// Thai lines are complete, natural sentences (Bobby, 2026-12-13).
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
  frameFeet: 'Tilt the phone down or step back so I can see your legs and feet. You can also tap − to zoom out.',
  frameTop: 'Tilt the phone up or step back so I can see your hips and body. You can also tap − to zoom out.',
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

// Thai: friendly male trainer, in complete, natural sentences (Bobby, 2026-12-13:
// the earlier 1-4 word lines were too brief).
const TH = {
  squat: {
    ready: 'ดีครับ ทีนี้ค่อยๆ ย่อเข่าลง',
    waiting: 'ยืนตัวตรงก่อน แล้วค่อยเริ่มนะครับ',
    goal: 'ลงได้ดีแล้ว ทีนี้ดันตัวยืนขึ้นครับ',
    holding: 'ค้างท่านี้ไว้ก่อนครับ',
    partial: 'ลองย่อลงให้ต่ำกว่านี้อีกนิด ครั้งนี้ยังไม่นับนะครับ',
    nohold: 'ค้างไว้ที่ด้านล่างสักครู่ ครั้งนี้ยังไม่นับนะครับ',
    form: 'ยืดอกขึ้น ครั้งนี้ยังไม่นับนะครับ',
    more: 'ย่อลงอีกนิดครับ',
    back: 'ทีนี้ยืนขึ้นให้ตัวตรงครับ',
    afterRep: null,
  },
  sitToStand: {
    ready: 'ดีครับ ทีนี้ลุกขึ้นยืนได้เลย',
    waiting: 'นั่งลงบนเก้าอี้ก่อน แล้วค่อยเริ่มนะครับ',
    goal: null,
    holding: 'ยืนตัวตรงแล้วค้างไว้ครับ',
    partial: 'ลุกขึ้นให้สุดตัว ครั้งนี้ยังไม่นับนะครับ',
    nohold: 'ยืนตรงค้างไว้สักครู่ก่อนนั่ง ครั้งนี้ยังไม่นับนะครับ',
    form: 'ทรงตัวให้มั่นคง ครั้งนี้ยังไม่นับนะครับ',
    more: 'ลุกขึ้นอีกนิดครับ',
    back: 'นั่งลงอีกนิดครับ',
    afterRep: 'ทีนี้ค่อยๆ นั่งลงครับ',
  },
  kneeExtension: {
    ready: 'ดีครับ ทีนี้ค่อยๆ เหยียดเข่าให้ตรง',
    waiting: 'นั่งพิงเก้าอี้ วางเท้าแตะพื้นก่อนนะครับ',
    goal: 'ดีครับ ทีนี้ค่อยๆ วางเท้าลง',
    holding: 'เหยียดขาค้างไว้ครับ',
    partial: 'เหยียดเข่าให้ตรงอีกนิด ครั้งนี้ยังไม่นับนะครับ',
    nohold: 'เหยียดขาค้างไว้สักครู่ ครั้งนี้ยังไม่นับนะครับ',
    form: 'นั่งพิงให้นิ่ง ครั้งนี้ยังไม่นับนะครับ',
    more: 'เหยียดเข่าอีกนิดครับ',
    back: 'ทีนี้วางเท้าลงบนพื้นครับ',
    afterRep: null,
  },
  kneeCurl: {
    ready: 'ดีครับ ทีนี้ค่อยๆ งอเข่า ยกส้นเท้าไปทางก้น',
    waiting: 'ยืนตัวตรง มือจับเก้าอี้ก่อนนะครับ',
    goal: 'ดีครับ ทีนี้ค่อยๆ วางเท้าลง',
    holding: 'ค้างท่านี้ไว้ก่อนครับ',
    partial: 'งอเข่าเพิ่มอีกนิด ครั้งนี้ยังไม่นับนะครับ',
    nohold: 'งอเข่าค้างไว้สักครู่ ครั้งนี้ยังไม่นับนะครับ',
    form: 'ยืนให้ตัวตรง ครั้งนี้ยังไม่นับนะครับ',
    lean: 'ยืนให้ตัวตรงครับ',
    more: 'งอเข่าอีกนิดครับ',
    back: 'ทีนี้วางเท้าลงครับ',
    afterRep: null,
  },
  hipAbduction: {
    ready: 'ดีครับ ทีนี้ค่อยๆ กางขาออกไปด้านข้าง',
    waiting: 'หันหน้าเข้าหากล้อง ยืนตรง มือจับเก้าอี้ก่อนนะครับ',
    goal: 'ดีครับ ทีนี้ค่อยๆ หุบขากลับมา',
    holding: 'ค้างท่านี้ไว้ก่อนครับ',
    partial: 'กางขาออกอีกนิด ครั้งนี้ยังไม่นับนะครับ',
    nohold: 'กางขาค้างไว้สักครู่ ครั้งนี้ยังไม่นับนะครับ',
    form: 'รักษาลำตัวให้ตรง ครั้งนี้ยังไม่นับนะครับ',
    lean: 'ลำตัวตรงไว้ อย่าเอียงตัวนะครับ',
    more: 'กางขาออกอีกนิดครับ',
    back: 'ทีนี้หุบขากลับมาครับ',
    afterRep: null,
  },
  heelRaise: {
    ready: 'ดีครับ ทีนี้ค่อยๆ เขย่งปลายเท้าขึ้น',
    waiting: 'ยืนตรง วางเท้าราบกับพื้น มือจับเก้าอี้ก่อนนะครับ',
    goal: 'ดีครับ ทีนี้ค่อยๆ ลดส้นเท้าลง',
    holding: 'เขย่งค้างไว้ครับ',
    partial: 'เขย่งให้สูงขึ้นอีกนิด ครั้งนี้ยังไม่นับนะครับ',
    nohold: 'เขย่งค้างไว้สักครู่ ครั้งนี้ยังไม่นับนะครับ',
    form: 'ยืนให้ตัวตรง ครั้งนี้ยังไม่นับนะครับ',
    lean: 'ยืนให้ตัวตรงครับ',
    more: 'เขย่งให้สูงขึ้นอีกนิดครับ',
    back: 'ทีนี้ลดส้นเท้าลงครับ',
    afterRep: null,
  },
  marching: {
    ready: 'ดีครับ ยกเข่าขึ้นทีละข้าง สลับซ้ายขวา',
    waiting: 'ยืนตัวตรงข้างเก้าอี้ก่อนนะครับ',
    goal: 'ดีครับ ทีนี้ค่อยๆ วางเท้าลง',
    holding: 'ยกเข่าค้างไว้ครับ',
    partial: 'ยกเข่าให้สูงขึ้นอีกนิด ครั้งนี้ยังไม่นับนะครับ',
    nohold: 'ยกเข่าค้างไว้สักครู่ ครั้งนี้ยังไม่นับนะครับ',
    form: 'ยืนให้ตัวตรง ครั้งนี้ยังไม่นับนะครับ',
    lean: 'ยืนให้ตัวตรง อย่าเอนไปข้างหลังนะครับ',
    more: 'ยกเข่าให้สูงขึ้นอีกครับ',
    back: 'ทีนี้วางเท้าลงครับ',
    afterRep: null,
  },
  armRaise: {
    ready: 'ดีครับ ทีนี้ค่อยๆ ยกแขนไปข้างหน้าแล้วขึ้นด้านบน',
    waiting: 'ปล่อยแขนไว้ข้างลำตัวก่อนนะครับ',
    goal: 'ดีครับ ทีนี้ค่อยๆ ลดแขนลง',
    holding: 'ยกแขนค้างไว้ครับ',
    partial: 'ยกแขนให้สูงขึ้นอีกนิด ครั้งนี้ยังไม่นับนะครับ',
    nohold: 'ยกแขนค้างไว้สักครู่ ครั้งนี้ยังไม่นับนะครับ',
    form: 'รักษาหลังให้ตรง ครั้งนี้ยังไม่นับนะครับ',
    lean: 'หลังตรงไว้ อย่าเอนไปข้างหลังนะครับ',
    more: 'ยกแขนให้สูงขึ้นอีกนิดครับ',
    back: 'ทีนี้ลดแขนลงครับ',
    afterRep: null,
  },
  fast: 'เร็วไปนิด ค่อยๆ ทำช้าๆ ครั้งนี้ยังไม่นับนะครับ',
  deepRep: 'ลงลึกเกินไป หยุดแค่ที่เป้าหมายพอ ครั้งนี้ยังไม่นับนะครับ',
  tooDeep: 'แค่นี้พอแล้ว ไม่ต้องลงต่ำกว่านี้ครับ',
  lean: 'ยืดอกขึ้นครับ',
  notVisible: 'ถอยออกไปอีกนิด ให้กล้องเห็นทั้งตัว',
  frameFeet: 'ก้มมือถือลงอีกนิด หรือถอยออกไป ให้กล้องเห็นขาและเท้า หรือกด − เพื่อซูมออก',
  frameTop: 'เงยมือถือขึ้นอีกนิด หรือถอยออกไป ให้กล้องเห็นสะโพกและลำตัว หรือกด − เพื่อซูมออก',
  repCount: ({ n }) => `${n}`,
  repOneMore: ({ n }) => `${n} อีกครั้งเดียวครับ`,
  repShown: ({ n }) => `ครั้งที่ ${n} ดีมากครับ`,
  repShownOneMore: ({ n }) => `ครั้งที่ ${n} อีกครั้งเดียวครับ`,
  setDone: ({ n }) => `จบเซตที่ ${n} แล้ว พักสักครู่นะครับ`,
  getReady: 'เตรียมตัวให้พร้อมครับ',
  setLabel: ({ n }) => `เซตที่ ${n}`,
  setStart: ({ n, cue }) => `เซตที่ ${n} ${cue}`,
  finished: 'เยี่ยมมากครับ วันนี้ออกกำลังกายครบแล้ว',
  restBreathe: 'ถ้าเหนื่อยให้นั่งพักก่อน หายใจเข้าออกช้าๆ นะครับ',
  unwell: 'หยุดก่อนนะครับ นั่งลงพักให้สบาย',
  painAsk: 'ตอนนี้รู้สึกอย่างไรบ้างครับ กดเลือกระดับความเจ็บได้เลย',
  sample: 'สวัสดีครับ โค้ชจะพูดภาษาไทยให้ฟังนะครับ',
  subSample: 'คำแนะนำจะแสดงตรงนี้ แบบนี้ครับ',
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
// are not listed whole. notVisible ("step back") and the framing hints are shown on screen only. Numbers cover the plan limits (50 reps, 10 sets).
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
  walk(table, ['subSample', 'setStart', 'notVisible', 'frameFeet', 'frameTop']);
  for (let n = 1; n <= MAX_REPS; n++) ['repCount', 'repOneMore'].forEach((k) => out.add(phrase(lang, k, { n })));
  for (let n = 1; n <= MAX_SETS; n++) ['setDone', 'setLabel'].forEach((k) => out.add(phrase(lang, k, { n })));
  return [...out];
}
