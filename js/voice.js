// Spoken feedback using the browser's built-in speech synthesis.
// Speaks Thai or English. If the phone has no Thai voice installed, it
// falls back to English speech so the coach is never silent.

import { LANGS, DEFAULT_LANG, normLang, phrase } from './phrases.js?v=20261210a';

const LANG_KEY = 'movewell.voiceLang';

export class Voice {
  constructor() {
    this.enabled = true;
    this.lastSaid = new Map();
    this.lastAny = 0;
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    let saved = null;
    try { saved = localStorage.getItem(LANG_KEY); } catch { /* private mode */ }
    this.lang = normLang(saved ?? DEFAULT_LANG);
    this.voices = [];
    if (this.synth) {
      this.voices = this.synth.getVoices();
      this.synth.addEventListener?.('voiceschanged', () => { this.voices = this.synth.getVoices(); });
    }
  }

  setLang(lang) {
    this.lang = normLang(lang);
    try { localStorage.setItem(LANG_KEY, this.lang); } catch { /* private mode */ }
  }

  // Best installed voice for a language, or null.
  voiceFor(lang) {
    const code = LANGS[lang].speech.toLowerCase();
    const base = code.split('-')[0];
    const norm = (v) => (v.lang || '').toLowerCase().replace('_', '-');
    return this.voices.find((v) => norm(v) === code) ?? this.voices.find((v) => norm(v).startsWith(base)) ?? null;
  }

  // Whether the chosen language can be spoken here. Before the voice list
  // has loaded we can't tell, so assume yes.
  hasVoice(lang = this.lang) {
    return !this.voices.length || !!this.voiceFor(lang);
  }

  // Language actually spoken: the chosen one, or English if it has no voice.
  speakLang() {
    return this.hasVoice(this.lang) ? this.lang : 'en';
  }

  // Text of a phrase in the chosen language, for showing on screen.
  text(key, vars) {
    return phrase(this.lang, key, vars);
  }

  // Call from a button tap: phones only allow speech after a user gesture.
  unlock() {
    if (!this.synth) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    this.synth.speak(u);
    if (!this.voices.length) this.voices = this.synth.getVoices();
  }

  // Speak a phrase by key (see phrases.js) in the chosen language.
  sayKey(key, vars, opts) {
    const lang = this.speakLang();
    return this.say(phrase(lang, key, vars), opts, lang);
  }

  // urgent: interrupt whatever is being said (used for rep counts).
  // repeatGap: don't repeat the same phrase within this many ms.
  say(text, { urgent = false, repeatGap = 6000, gap = 2500 } = {}, lang = this.speakLang()) {
    if (!this.enabled || !this.synth || !text) return false;
    const now = Date.now();
    if (!urgent) {
      if (now - (this.lastSaid.get(text) ?? 0) < repeatGap) return false;
      if (now - this.lastAny < gap || this.synth.speaking) return false;
    } else {
      this.synth.cancel();
    }
    const u = new SpeechSynthesisUtterance(text);
    u.rate = lang === 'th' ? 0.85 : 0.9;
    u.pitch = 1;
    u.lang = LANGS[lang].speech;
    const v = this.voiceFor(lang);
    if (v) u.voice = v;
    this.synth.speak(u);
    this.lastSaid.set(text, now);
    this.lastAny = now;
    return true;
  }

  stop() {
    this.synth?.cancel();
  }
}
