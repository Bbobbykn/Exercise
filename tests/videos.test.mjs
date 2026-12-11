// Run with: node --test tests/*.test.mjs
// Every exercise ships with a default instruction video that the app can embed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES } from '../js/exercises.js';
import { parseVideo } from '../js/video.js';

test('each exercise has its own embeddable default video', () => {
  const seen = new Set();
  for (const ex of Object.values(EXERCISES)) {
    const v = parseVideo(ex.video);
    assert.equal(v?.kind, 'iframe', `${ex.id} needs a YouTube or Vimeo default video`);
    assert.ok(!seen.has(v.src), `${ex.id} repeats another exercise's video`);
    seen.add(v.src);
  }
});
