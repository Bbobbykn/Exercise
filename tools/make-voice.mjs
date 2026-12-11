// Records every spoken coaching line as a small MP3 with a natural male
// neural voice (Microsoft Edge read-aloud voices, via the free `edge-tts`
// tool: pip install edge-tts). Run from the repo root after changing any
// phrase in js/phrases.js:   node tools/make-voice.mjs
// Writes audio/<lang>/<id>.mp3 and audio/manifest.json (text -> file).
// Lines that already have a clip are skipped.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import { spokenLines } from '../js/phrases.js';

export const VOICES = {
  th: { voice: 'th-TH-NiwatNeural', rate: '+10%' },
  en: { voice: 'en-US-AndrewNeural', rate: '+5%' },
};

// Behind a proxy (e.g. a cloud sandbox) edge-tts needs it passed explicitly.
const proxy = process.env.HTTPS_PROXY ? ['--proxy', process.env.HTTPS_PROXY] : [];

// Cut the silence edge-tts leaves before and after each line, so the coach
// answers straight away (needs ffmpeg; skipped if it is not installed).
export function trim(file) {
  const tmp = `${file}.tmp.mp3`;
  const edge = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03';
  try {
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', file, '-af', `${edge},areverse,${edge},areverse`, '-ac', '1', '-b:a', '48k', tmp]);
    execFileSync('mv', [tmp, file]);
  } catch { /* keep the untrimmed clip */ }
}

const manifest = {};
for (const lang of Object.keys(VOICES)) {
  const dir = `audio/${lang}`;
  mkdirSync(dir, { recursive: true });
  manifest[lang] = {};
  const keep = new Set();
  for (const text of spokenLines(lang)) {
    const id = createHash('sha1').update(`${VOICES[lang].voice}|${VOICES[lang].rate}|${text}`).digest('hex').slice(0, 10);
    const file = `${dir}/${id}.mp3`;
    keep.add(`${id}.mp3`);
    manifest[lang][text] = `${lang}/${id}.mp3`;
    if (existsSync(file)) continue;
    for (let tries = 0; ; tries++) {
      try {
        execFileSync('edge-tts', [...proxy, '--voice', VOICES[lang].voice, `--rate=${VOICES[lang].rate}`, '--text', text, '--write-media', file], { stdio: 'ignore' });
        trim(file);
        break;
      } catch (e) {
        if (tries >= 3) throw e;
      }
    }
    process.stdout.write('.');
  }
  for (const f of readdirSync(dir)) if (!keep.has(f)) unlinkSync(`${dir}/${f}`);
}
writeFileSync('audio/manifest.json', JSON.stringify(manifest));
console.log('\nclips:', Object.values(manifest).reduce((s, m) => s + Object.keys(m).length, 0));
