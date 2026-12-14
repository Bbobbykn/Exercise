// Run with: node --test tests/*.test.mjs
// The coach's voice: a form correction always finishes its sentence.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
const { Voice } = await import('../js/voice.js');

// A phone voice that speaks one line at a time until told it has ended.
const fakeVoice = () => {
  const v = new Voice();
  v.sound = 'en';
  v.manifest = {};
  const synth = {
    said: [],
    now: null,
    get speaking() { return !!this.now; },
    speak(u) { this.said.push(u.text); this.now = u; },
    cancel() { const u = this.now; this.now = null; u?.onend?.(); },
    end() { const u = this.now; this.now = null; u?.onend?.(); },
  };
  v.synth = synth;
  v.voices = [];
  return { v, synth };
};

const tick = () => new Promise((r) => setTimeout(r, 0));

test('an urgent line waits for a correction to finish', async () => {
  const { v, synth } = fakeVoice();
  assert.equal(v.say('Bend your knees a bit more.', { correction: true }), true);
  await tick();
  assert.equal(v.say('Three.', { urgent: true }), true);
  await tick();
  assert.deepEqual(synth.said, ['Bend your knees a bit more.']); // not cut off
  synth.end();
  await tick();
  assert.deepEqual(synth.said, ['Bend your knees a bit more.', 'Three.']);
});

test('an urgent line still interrupts a line that is not a correction', async () => {
  const { v, synth } = fakeVoice();
  v.say('Breathe out.');
  await tick();
  v.say('Three.', { urgent: true });
  await tick();
  assert.deepEqual(synth.said, ['Breathe out.', 'Three.']);
  assert.equal(synth.now.text, 'Three.');
});

test('a correction is not started while another line is playing', async () => {
  const { v, synth } = fakeVoice();
  v.say('Bend your knees a bit more.', { correction: true });
  await tick();
  assert.equal(v.say('Keep your back straight.', { correction: true }), false);
  await tick();
  assert.deepEqual(synth.said, ['Bend your knees a bit more.']);
});

test('the end of a cancelled line does not skip the next one', async () => {
  const { v, synth } = fakeVoice();
  v.say(['Set 2.', 'Stand tall.'], { urgent: true });
  await tick();
  v.say(['Set 3.', 'Stand tall.'], { urgent: true });
  await tick();
  assert.equal(synth.now.text, 'Set 3.');
});
