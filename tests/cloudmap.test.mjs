import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  patientDoc, practitionerDoc, fingerprints, changedFields, applyPatientDoc, applyPractitionerDoc, applySessionDoc,
} from '../js/cloudmap.js';

const user = () => ({
  id: 'r1', practitionerId: 'proA', name: 'Mary', age: 72, code: '1111', program: [{ id: 'i1', exerciseId: 'squat', video: undefined }],
  username: 'mary', email: 'm@x.com', salt: 's', passHash: 'h', pinLogin: false, authUid: 'pat1',
});

test('patient document leaves sign-in secrets on the phone', () => {
  const d = patientDoc(user(), [{ id: 'a1', userId: 'r1', practitionerId: 'proA', date: '2026-12-20', time: '10:00', place: 'Room 2', note: '' }], 'proA');
  assert.equal(d.salt, undefined);
  assert.equal(d.passHash, undefined);
  assert.equal(d.id, undefined);
  assert.equal(d.practitionerId, undefined);
  assert.equal(d.pro, 'proA');
  assert.equal(d.owner, 'pat1');
  assert.deepEqual(d.appointments, [{ id: 'a1', date: '2026-12-20', time: '10:00', place: 'Room 2', note: '' }]);
  assert.ok(!('video' in d.program[0]), 'undefined values are dropped (Firestore rejects them)');
});

test('practitioner document leaves the PIN on the phone', () => {
  assert.deepEqual(practitionerDoc({ id: 'p', pin: '1234', online: true, name: 'Dr A', clinic: 'C' }), { name: 'Dr A', clinic: 'C' });
});

test('only changed fields are sent, and protected ones are skipped', () => {
  const d = patientDoc(user(), [], 'proA');
  const sent = fingerprints(d);
  assert.deepEqual(changedFields(d, sent), { set: {}, removed: [] });
  const u2 = { ...user(), notes: 'new', pinLogin: true };
  delete u2.age;
  const d2 = patientDoc(u2, [], 'proB');
  const c = changedFields(d2, sent, ['pro']);
  assert.deepEqual(c.set, { notes: 'new' });
  assert.deepEqual(c.removed, ['age']);
});

test('applying an online record keeps local sign-in and practitioner on this phone', () => {
  const db = {
    users: [{ id: 'r1', practitionerId: 'pLocal', name: 'Old', program: [], salt: 's', passHash: 'h', photo: 'x' }],
    practitioners: [{ id: 'pLocal', name: 'Phone pro', pin: '1' }],
    appointments: [{ id: 'old', userId: 'r1' }, { id: 'other', userId: 'r2' }],
    sessions: [],
  };
  const sent = { photo: '"x"', name: '"Old"' };
  const u = applyPatientDoc(db, 'r1', { name: 'New', pro: null, owner: null, program: [{ id: 'i' }], appointments: [{ id: 'a', date: 'd' }] }, sent);
  assert.equal(u.name, 'New');
  assert.equal(u.photo, undefined, 'removed online -> removed here');
  assert.equal(u.practitionerId, 'pLocal', 'phone-only practitioner kept');
  assert.equal(u.passHash, 'h');
  assert.deepEqual(db.appointments.map((a) => a.id).sort(), ['a', 'other']);
  applyPatientDoc(db, 'r1', { name: 'New', pro: 'proA', owner: 'pat1', appointments: [] }, fingerprints({ name: 'New' }));
  assert.equal(u.practitionerId, 'proA');
  assert.equal(u.authUid, 'pat1');
  assert.equal(u.passHash, undefined, 'online account: no local password');
});

test('new records, practitioners and sessions arrive', () => {
  const db = { users: [], practitioners: [], appointments: [], sessions: [] };
  const u = applyPatientDoc(db, 'r5', { name: 'Somchai', code: '5555', pro: 'proA', owner: null }, {});
  assert.equal(db.users.length, 1);
  assert.equal(u.practitionerId, 'proA');
  const p = applyPractitionerDoc(db, 'proA', { name: 'Dr A', pin: 'nope' });
  assert.equal(p.online, true);
  assert.equal(p.pin, undefined);
  assert.equal(applySessionDoc(db, { id: 's1', userId: 'r5' }), true);
  assert.equal(applySessionDoc(db, { id: 's1', userId: 'r5' }), false);
  // The pain check added later on another phone comes in too.
  assert.equal(applySessionDoc(db, { id: 's1', userId: 'r5', pain: 3 }), true);
  assert.equal(db.sessions.find((s) => s.id === 's1').pain, 3);
  assert.equal(applySessionDoc(db, { id: 's1', userId: 'r5', pain: 3 }), false);
});

test('retired demo marks are dropped from patients and removed online on the next push', async () => {
  const { applyPatientDoc, patientDoc, fingerprints, changedFields } = await import('../js/cloudmap.js');
  const db = { users: [], practitioners: [], appointments: [], sessions: [] };
  const data = { name: 'Somchai Wongsawat', code: '1234', program: [], demo: true, demoGroup: 1, pro: 'p1', owner: 'o1' };
  const u = applyPatientDoc(db, 'r1', data);
  assert.equal(u.demo, undefined);
  assert.equal(u.demoGroup, undefined);
  const { removed } = changedFields(patientDoc(u, [], 'p1'), fingerprints(data), ['owner', 'idLogin']);
  assert.deepEqual(removed.sort(), ['demo', 'demoGroup']);
});
