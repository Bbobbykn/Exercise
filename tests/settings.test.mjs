// Run with: node --test tests/*.test.mjs
// Sound and subtitle settings: None / English / Thai, chosen separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OPTIONS, KEYS, loadSettings, saveSetting } from '../js/settings.js';
import { phrase } from '../js/phrases.js';

const mem = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};

test('three choices each: none, English, Thai', () => {
  assert.deepEqual(OPTIONS, ['off', 'en', 'th']);
});

test('new phones start with Thai sound and Thai subtitles', () => {
  assert.deepEqual(loadSettings(mem()), { sound: 'th', subtitles: 'th' });
  assert.deepEqual(loadSettings(null), { sound: 'th', subtitles: 'th' });
});

test('the old coach language carries over to both settings', () => {
  assert.deepEqual(loadSettings(mem({ [KEYS.legacy]: 'en' })), { sound: 'en', subtitles: 'en' });
});

test('sound and subtitles are saved separately', () => {
  const s = mem({ [KEYS.legacy]: 'en' });
  saveSetting(s, 'sound', 'off');
  saveSetting(s, 'subtitles', 'th');
  assert.deepEqual(loadSettings(s), { sound: 'off', subtitles: 'th' });
  saveSetting(s, 'sound', 'en');
  assert.deepEqual(loadSettings(s), { sound: 'en', subtitles: 'th' });
});

test('bad saved values fall back safely', () => {
  assert.deepEqual(loadSettings(mem({ [KEYS.sound]: 'fr', [KEYS.subtitles]: '' })), { sound: 'th', subtitles: 'th' });
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.deepEqual(loadSettings(broken), { sound: 'th', subtitles: 'th' });
  assert.equal(saveSetting(broken, 'sound', 'en'), 'en');
});

test('a subtitle preview exists in both languages', () => {
  assert.ok(phrase('en', 'subSample'));
  assert.match(phrase('th', 'subSample'), /[฀-๿]/);
});
