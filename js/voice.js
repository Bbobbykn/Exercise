// Spoken coaching and on-screen subtitles.
// Sound and subtitles are chosen separately: None, English or Thai each
// (see settings.js). The coach plays recorded clips of a natural male voice
// (audio/, made by tools/make-voice.mjs). If a clip is missing or audio
// fails, it falls back to the phone's own speech; if the phone has no Thai
// voice either, Thai sound falls back to English speech.

import { LANGS, phrase } from './phrases.js?v=20261214nohosp';
import { loadSettings, saveSetting } from './settings.js?v=20261214nohosp';
import { audioContext } from './fx.js?v=20261214nohosp';

const AUDIO_BASE = new URL('../audio/', import.meta.url);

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
    this.manifest = null; // { lang: { text: file } } once loaded
    this.buffers = new Map(); // file -> AudioBuffer (or a pending Promise)
    this.source = null; // clip playing now
    this.queue = [];
    this.gen = 0; // bumped whenever speech is stopped
    this.busy = false; // a line is loading or playing
    this.correcting = false; // the line playing is a form correction
    this.lineStarted = 0;
    this.loadManifest();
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

  // Whether a language can be spoken here: recorded clips, or a phone
  // voice. Before the voice list has loaded we can't tell, so assume yes.
  hasVoice(lang) {
    return !!this.manifest?.[lang] || !this.voices.length || !!this.voiceFor(lang);
  }

  async loadManifest() {
    if (typeof fetch === 'undefined') return;
    try {
      const res = await fetch(new URL('manifest.json?v=20261214nohosp', AUDIO_BASE));
      if (res.ok) this.manifest = await res.json();
    } catch { /* offline: phone speech only */ }
  }

  clipFor(lang, text) {
    return this.manifest?.[lang]?.[text] ?? null;
  }

  // Fetch and decode one clip (cached). Resolves to an AudioBuffer or null.
  loadClip(file) {
    if (!this.buffers.has(file)) {
      const ctx = audioContext();
      const p = !ctx ? Promise.resolve(null) : fetch(new URL(file, AUDIO_BASE))
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
        .then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)))
        .then((buf) => { this.buffers.set(file, buf); return buf; })
        .catch(() => { this.buffers.delete(file); return null; });
      this.buffers.set(file, p);
    }
    return Promise.resolve(this.buffers.get(file));
  }

  // Load every clip for the chosen sound language in the background, so
  // cues play instantly during the exercise.
  async preload() {
    if (!this.manifest) await this.loadManifest();
    const lang = this.speakLang();
    const files = Object.values(this.manifest?.[lang] ?? {});
    for (let i = 0; i < files.length; i += 8) await Promise.all(files.slice(i, i + 8).map((f) => this.loadClip(f)));
  }

  get speaking() {
    return this.busy || !!this.queue.length || !!this.synth?.speaking;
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
    audioContext();
  }

  // Speak a phrase by key (see phrases.js) in the chosen sound language.
  sayKey(key, vars, opts) {
    const lang = this.speakLang();
    if (!lang) return false;
    const v = typeof vars === 'function' ? vars(lang) : vars;
    // Set starts are spoken as two clips: "Set 2." then the start cue.
    if (key === 'setStart') return this.say([phrase(lang, 'setLabel', v), v.cue], opts, lang);
    return this.say(phrase(lang, key, v), opts, lang);
  }

  // text: a line, or a list of lines spoken one after another.
  // urgent: interrupt whatever is being said (used for rep counts), except
  //   a form correction: that finishes its sentence and this plays next.
  // correction: a form correction ("bend your knees a bit more"); nothing
  //   cuts it off part way.
  // repeatGap: don't repeat the same phrase within this many ms.
  say(text, { urgent = false, correction = false, repeatGap = 6000, gap = 2500 } = {}, lang = this.speakLang()) {
    const lines = (Array.isArray(text) ? text : [text]).filter(Boolean);
    if (!lang || !lines.length) return false;
    const key = lines.join(' ');
    const now = Date.now();
    const items = lines.map((line) => ({ line, lang, correction }));
    // A correction can't be cut off: an urgent line waits for it to end
    // (replacing anything else that was waiting). Give up waiting if the
    // phone never reports the end of the line.
    if (urgent && this.busy && this.correcting && now - this.lineStarted < 10000) {
      this.lastSaid.set(key, now);
      this.lastAny = now;
      this.queue = items;
      return true;
    }
    if (!urgent) {
      if (now - (this.lastSaid.get(key) ?? 0) < repeatGap) return false;
      if (now - this.lastAny < gap || this.speaking) return false;
    } else {
      this.stop();
    }
    this.lastSaid.set(key, now);
    this.lastAny = now;
    this.queue = items;
    this.next();
    return true;
  }

  // Speak the next queued line: its recorded clip if there is one,
  // otherwise the phone's speech.
  async next() {
    const item = this.queue.shift();
    this.busy = !!item;
    this.correcting = !!item?.correction;
    this.lineStarted = Date.now();
    if (!item) return;
    const gen = this.gen;
    const file = this.clipFor(item.lang, item.line);
    const buf = file ? await this.loadClip(file) : null;
    if (gen !== this.gen) return; // stopped or replaced while loading
    const ctx = buf && audioContext();
    if (ctx) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.onended = () => { if (this.source === src) { this.source = null; this.next(); } };
      this.source = src;
      src.start();
      return;
    }
    this.speakNative(item.line, item.lang);
  }

  speakNative(text, lang) {
    if (!this.synth) return this.next();
    // No phone voice for this language: skip the line rather than garble it.
    if (this.voices.length && !this.voiceFor(lang)) return this.next();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1;
    u.pitch = 1;
    u.lang = LANGS[lang].speech;
    const v = this.voiceFor(lang);
    if (v) u.voice = v;
    const gen = this.gen;
    u.onend = u.onerror = () => { if (gen === this.gen) this.next(); };
    this.synth.speak(u);
  }

  stop() {
    this.gen++;
    this.busy = false;
    this.correcting = false;
    this.queue = [];
    const src = this.source;
    this.source = null;
    try { src?.stop(); } catch { /* already stopped */ }
    this.synth?.cancel();
  }
}
