// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { PHRASES, LANGS, DEFAULT_LANG, phrase, normLang } from '../js/phrases.js';
import { EXERCISES } from '../js/exercises.js';

const keys = (o, pre = '') => Object.entries(o).flatMap(([k, v]) =>
  v && typeof v === 'object' ? keys(v, `${pre}${k}.`) : [`${pre}${k}`]);

test('Thai has every English phrase, with the same shape', () => {
  assert.deepEqual(keys(PHRASES.th).sort(), keys(PHRASES.en).sort());
  for (const k of keys(PHRASES.en)) {
    const en = phrase('en', k, { n: 3, cue: 'x' }), th = phrase('th', k, { n: 3, cue: 'x' });
    assert.equal(en === null, th === null, k);
    if (th) assert.match(th, /[฀-๿]|^\d+$/, `${k} should be Thai`);
  }
});

test('English cues match the exercise definitions', () => {
  for (const ex of Object.values(EXERCISES)) {
    for (const [k, v] of Object.entries(ex.cues)) assert.equal(phrase('en', `${ex.id}.${k}`), v, `${ex.id}.${k}`);
  }
});

test('phrases fill in rep and set numbers', () => {
  assert.equal(phrase('th', 'repShown', { n: 4 }), 'ครั้งที่ 4 เก่งมาก');
  assert.equal(phrase('en', 'setDone', { n: 2 }), 'Set 2 complete. Take a rest.');
  assert.equal(phrase('th', 'sitToStand.back'), 'นั่งลงอีกนิด');
});

test('Thai is the default and unknown languages fall back to it', () => {
  assert.equal(DEFAULT_LANG, 'th');
  assert.equal(normLang('fr'), 'th');
  assert.equal(LANGS.th.speech, 'th-TH');
  assert.equal(phrase('th', 'nope.missing'), null);
});
