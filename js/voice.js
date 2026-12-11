// Spoken coaching (browser speech synthesis) and on-screen subtitles.
// Sound and subtitles are chosen separately: None, English or Thai each
// (see settings.js). If the phone has no Thai voice installed, Thai sound
// falls back to English speech so the coach is never silent.

import { LANGS, phrase } from './phrases.js?v=20261211i';
import { loadSettings, saveSetting } from './settings.js?v=20261211i';

const storage = typeof localStorage !== 'undefined' ? localStorage : null;

export class Voice {
  constructor() {
    const s = loadSettings(storage);
    this.sound = s.sound;
    this.subtitles = s.subtitles;
    this.lastSaid = new Map();
    this.lastAny = 0;
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    this.voices = [];
    if (this.synth) {
      this.voices = this.synth.getVoices();
      this.synth.addEventListener?.('voiceschanged', () => { this.voices = this.synth.getVoices(); });
    }
  }

  get enabled() { return this.sound !== 'off'; }

  // which: 'sound' | 'subtitles'; value: 'off' | 'en' | 'th'
  set(which, value) {
    this[which] = saveSetting(storage, which, value);
    if (which === 'sound' && value === 'off') this.stop();
  }

  // Best installed voice for a language, or null.
  voiceFor(lang) {
    const code = LANGS[lang].speech.toLowerCase();
    const base = code.split('-')[0];
    const norm = (v) => (v.lang || '').toLowerCase().replace('_', '-');
    return this.voices.find((v) => norm(v) === code) ?? this.voices.find((v) => norm(v).startsWith(base)) ?? null;
  }

  // Whether a language can be spoken here. Before the voice list has
  // loaded we can't tell, so assume yes.
  hasVoice(lang) {
    return !this.voices.length || !!this.voiceFor(lang);
  }

  // Language actually spoken: the chosen one, English if it has no voice,
  // or null when sound is off.
  speakLang() {
    if (!this.enabled) return null;
    return this.hasVoice(this.sound) ? this.sound : 'en';
  }

  // Whether a phrase exists at all (some steps have nothing to say).
  has(key) {
    return phrase('en', key) != null;
  }

  // Subtitle text for a phrase, or null when subtitles are off.
  // vars may be a function of the language, for phrases built from others.
  caption(key, vars) {
    if (this.subtitles === 'off') return null;
    return phrase(this.subtitles, key, typeof vars === 'function' ? vars(this.subtitles) : vars);
  }

  // Call from a button tap: phones only allow speech after a user gesture.
  unlock() {
    if (!this.synth) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    this.synth.speak(u);
    if (!this.voices.length) this.voices = this.synth.getVoices();
  }

  // Speak a phrase by key (see phrases.js) in the chosen sound language.
  sayKey(key, vars, opts) {
    const lang = this.speakLang();
    if (!lang) return false;
    return this.say(phrase(lang, key, typeof vars === 'function' ? vars(lang) : vars), opts, lang);
  }

  // urgent: interrupt whatever is being said (used for rep counts).
  // repeatGap: don't repeat the same phrase within this many ms.
  say(text, { urgent = false, repeatGap = 6000, gap = 2500 } = {}, lang = this.speakLang()) {
    if (!lang || !this.synth || !text) return false;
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
