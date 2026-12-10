// Coaching phrases in each language the voice coach speaks.
// Pure data and lookups with no DOM access, so it can be unit tested in Node.
// Keep phrases short and polite: the people listening are older adults.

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
  setStart: ({ n, cue }) => `Set ${n}. ${cue}`,
  finished: 'Great work! You finished your exercise.',
  sample: 'Your coach will speak English.',
};

const TH = {
  squat: {
    ready: 'ดีมาก ค่อยๆ ย่อเข่าลง',
    waiting: 'ยืนตัวตรงเพื่อเริ่ม',
    goal: 'ดีมาก ค่อยๆ ยืนขึ้น',
    holding: 'ค้างไว้',
    partial: 'ย่อลงอีกนิด ครั้งนี้ไม่นับ',
    nohold: 'ค้างไว้สักครู่ ครั้งนี้ไม่นับ',
    form: 'ยืดอกขึ้น ครั้งนี้ไม่นับ',
    more: 'ย่อลงอีกนิด',
    back: 'ยืนขึ้นให้ตรง',
    afterRep: null,
  },
  sitToStand: {
    ready: 'ดีมาก ลุกขึ้นยืน',
    waiting: 'นั่งลงบนเก้าอี้เพื่อเริ่ม',
    goal: null,
    holding: 'ยืนตรง ค้างไว้',
    partial: 'ยืนขึ้นให้สุด ครั้งนี้ไม่นับ',
    nohold: 'ยืนตรงสักครู่ก่อนนั่ง ครั้งนี้ไม่นับ',
    form: 'ทรงตัวให้มั่นคง ครั้งนี้ไม่นับ',
    more: 'ยืนขึ้นอีกนิด',
    back: 'นั่งลงอีกนิด',
    afterRep: 'ค่อยๆ นั่งลง',
  },
  fast: 'ช้าลงหน่อย ครั้งนี้ไม่นับ',
  deepRep: 'ลึกเกินไป หยุดที่เป้าหมาย ครั้งนี้ไม่นับ',
  tooDeep: 'ลึกพอแล้ว ไม่ต้องย่อลงอีก',
  lean: 'ยืดอกขึ้น',
  notVisible: 'ถอยหลังอีกนิด ให้เห็นทั้งตัว',
  repCount: ({ n }) => `${n}`,
  repOneMore: ({ n }) => `${n} อีกครั้งเดียว`,
  repShown: ({ n }) => `ครั้งที่ ${n} เก่งมาก`,
  repShownOneMore: ({ n }) => `ครั้งที่ ${n} อีกครั้งเดียว`,
  setDone: ({ n }) => `จบเซตที่ ${n} พักก่อน`,
  getReady: 'เตรียมตัว',
  setStart: ({ n, cue }) => `เซตที่ ${n} ${cue}`,
  finished: 'เก่งมาก ออกกำลังกายครบแล้ว',
  sample: 'ผู้ช่วยจะพูดภาษาไทย',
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
