// Sound and subtitle choices for the exercise coach, saved on the phone.
// sound:     'off' | 'en' | 'th'  (spoken coaching)
// subtitles: 'off' | 'en' | 'th'  (coaching text shown on screen)
// Pure apart from the optional storage object, so it can be tested in Node.

export const OPTIONS = ['off', 'en', 'th'];

export const OPTION_LABELS = {
  off: { title: 'None', sub: 'ไม่มี' },
  en: { title: 'English', sub: 'อังกฤษ' },
  th: { title: 'ภาษาไทย', sub: 'Thai' },
};

export const KEYS = { sound: 'movewell.sound', subtitles: 'movewell.subtitles', legacy: 'movewell.voiceLang' };

export const norm = (v, fallback = 'th') => (OPTIONS.includes(v) ? v : fallback);

// Reads both settings. Phones that used the older single "Coach language"
// switch keep that language for both sound and subtitles.
export function loadSettings(storage) {
  const get = (k) => { try { return storage?.getItem(k) ?? null; } catch { return null; } };
  const legacy = get(KEYS.legacy);
  const base = legacy === 'en' || legacy === 'th' ? legacy : 'th';
  return { sound: norm(get(KEYS.sound), base), subtitles: norm(get(KEYS.subtitles), base) };
}

export function saveSetting(storage, which, value) {
  const v = norm(value);
  try { storage?.setItem(KEYS[which], v); } catch { /* private mode */ }
  return v;
}
