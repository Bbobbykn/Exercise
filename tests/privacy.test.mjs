// Run with: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { hasConsent, consentRecord, withdrawnRecord, PRIVACY_VERSION, notice, summary, requestMailto, COMPANY } from '../js/privacy.js';
import { setLang } from '../js/i18n.js';

test('consent counts only for this version and until withdrawn', () => {
  assert.equal(hasConsent({}), false);
  assert.equal(hasConsent(null), false);
  const c = consentRecord(new Date('2026-12-12T05:00:00Z'));
  assert.deepEqual(c, { v: PRIVACY_VERSION, at: '2026-12-12T05:00:00.000Z', lang: c.lang });
  assert.equal(hasConsent({ consent: c }), true);
  assert.equal(hasConsent({ consent: { ...c, v: PRIVACY_VERSION - 1 } }), false);
  const w = withdrawnRecord(c, new Date('2026-12-13T00:00:00Z'));
  assert.equal(w.at, c.at);
  assert.equal(hasConsent({ consent: w }), false);
});

test('the notice has the same sections in English and Thai', () => {
  setLang('en', null);
  const en = notice(), enSum = summary();
  setLang('th', null);
  const th = notice(), thSum = summary();
  assert.equal(en.length, th.length);
  en.forEach(([, ps], i) => assert.equal(ps.length, th[i][1].length, `section ${i}`));
  assert.equal(enSum.length, thSum.length);
  setLang('en', null);
  assert.ok(en.flatMap(([, ps]) => ps).join(' ').includes(COMPANY.mail));
});

test('privacy request email goes to KKB', () => {
  assert.ok(requestMailto('Mary').startsWith(`mailto:${COMPANY.mail}?subject=`));
  assert.ok(decodeURIComponent(requestMailto('Mary')).includes('Name: Mary'));
});
