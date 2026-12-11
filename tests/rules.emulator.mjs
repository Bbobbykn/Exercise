// Firestore security rules tests. Needs the Firebase emulator, so it is not
// part of `node --test tests/*.test.mjs`. To run:
//   npm i firebase@12 @firebase/rules-unit-testing firebase-tools
//   npx firebase emulators:exec --only firestore "node --test tests/rules.emulator.mjs"
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, writeBatch } from 'firebase/firestore';

let env;
const RULES = new URL('../firestore.rules', import.meta.url);
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-movewell',
    firestore: { rules: readFileSync(RULES, 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(() => env.cleanup());
beforeEach(() => env.clearFirestore());

const as = (uid) => env.authenticatedContext(uid).firestore();
const seed = (fn) => env.withSecurityRulesDisabled((c) => fn(c.firestore()));

test('practitioner creates a patient and sees only their own patients', async () => {
  const pro = as('proA');
  await assertSucceeds(setDoc(doc(pro, 'patients', 'r1'), { name: 'Mary', pro: 'proA', owner: null, program: [] }));
  await assertSucceeds(setDoc(doc(pro, 'patientIds', '1234'), { rec: 'r1', name: 'Mary' }));
  await assertSucceeds(getDocs(query(collection(pro, 'patients'), where('pro', '==', 'proA'))));
  const other = as('proB');
  await assertFails(getDoc(doc(other, 'patients', 'r1')));
  await assertFails(getDocs(collection(other, 'patients')));
  await assertFails(updateDoc(doc(other, 'patients', 'r1'), { notes: 'x' }));
  // Can't make a record owned by someone else, or take another's patient ID.
  await assertFails(setDoc(doc(pro, 'patients', 'r2'), { name: 'X', pro: 'proA', owner: 'pat1' }));
  await assertFails(setDoc(doc(other, 'patientIds', '1234'), { rec: 'r1', name: 'Mary' }));
});

test('patient claims the record made for their ID, then the practitioner cannot change the owner', async () => {
  await seed((db) => setDoc(doc(db, 'patients', 'r1'), { name: 'Mary', pro: 'proA', owner: null, notes: 'n' }));
  const pat = as('pat1');
  await assertFails(getDoc(doc(pat, 'patients', 'r1')));
  // Claim changes only owner/username/email.
  await assertFails(updateDoc(doc(pat, 'patients', 'r1'), { owner: 'pat1', notes: 'hacked' }));
  await assertSucceeds(updateDoc(doc(pat, 'patients', 'r1'), { owner: 'pat1', username: 'mary', email: 'm@x.com' }));
  await assertSucceeds(getDoc(doc(pat, 'patients', 'r1')));
  // A second person can't claim it.
  await assertFails(updateDoc(doc(as('pat2'), 'patients', 'r1'), { owner: 'pat2' }));
  // Patient can't switch practitioner; practitioner can't change owner.
  await assertFails(updateDoc(doc(pat, 'patients', 'r1'), { pro: 'proB' }));
  await assertFails(updateDoc(doc(as('proA'), 'patients', 'r1'), { owner: 'pat9' }));
  await assertSucceeds(updateDoc(doc(as('proA'), 'patients', 'r1'), { program: [{ exerciseId: 'squat' }] }));
  // Practitioner can unlink but not delete a patient with their own account.
  await assertFails(deleteDoc(doc(as('proA'), 'patients', 'r1')));
  await assertSucceeds(updateDoc(doc(as('proA'), 'patients', 'r1'), { pro: null }));
});

test('practitioner links a patient who has no practitioner, by ID only', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'patients', 'r1'), { name: 'Somchai', pro: null, owner: 'pat1' });
    await setDoc(doc(db, 'patientIds', '5555'), { rec: 'r1', name: 'Somchai' });
  });
  const pro = as('proA');
  await assertSucceeds(getDoc(doc(pro, 'patientIds', '5555')));
  await assertFails(getDoc(doc(pro, 'patients', 'r1')));
  await assertFails(updateDoc(doc(pro, 'patients', 'r1'), { pro: 'proA', notes: 'x' }));
  await assertSucceeds(updateDoc(doc(pro, 'patients', 'r1'), { pro: 'proA' }));
  await assertSucceeds(getDoc(doc(pro, 'patients', 'r1')));
  await assertFails(updateDoc(doc(as('proB'), 'patients', 'r1'), { pro: 'proB' }));
});

test('workouts are visible to the patient and their practitioner only', async () => {
  await seed((db) => setDoc(doc(db, 'patients', 'r1'), { name: 'Mary', pro: 'proA', owner: 'pat1' }));
  await assertSucceeds(setDoc(doc(as('pat1'), 'patients/r1/sessions/s1'), { reps: 8 }));
  await assertSucceeds(getDocs(collection(as('proA'), 'patients/r1/sessions')));
  await assertFails(getDocs(collection(as('proB'), 'patients/r1/sessions')));
  await assertFails(setDoc(doc(as('proB'), 'patients/r1/sessions/s2'), { reps: 1 }));
});

test('own record and patient ID in one batch; practitioner deletes both', async () => {
  const pat = as('pat1');
  const b = writeBatch(pat);
  b.set(doc(pat, 'patients', 'r9'), { name: 'New', owner: 'pat1', pro: null });
  b.set(doc(pat, 'patientIds', '7777'), { rec: 'r9', name: 'New' });
  await assertSucceeds(b.commit());
  await seed((db) => setDoc(doc(db, 'patients', 'r2'), { name: 'P', pro: 'proA', owner: null }));
  await seed((db) => setDoc(doc(db, 'patientIds', '2222'), { rec: 'r2', name: 'P' }));
  const pro = as('proA');
  const d = writeBatch(pro);
  d.delete(doc(pro, 'patientIds', '2222'));
  d.delete(doc(pro, 'patients', 'r2'));
  await assertSucceeds(d.commit());
});

test('usernames, practitioner profiles', async () => {
  const pat = as('pat1');
  await assertSucceeds(setDoc(doc(pat, 'usernames', 'mary.k'), { uid: 'pat1', email: 'm@x.com' }));
  // Its owner can change the email or free the name; nobody else can.
  await assertSucceeds(setDoc(doc(pat, 'usernames', 'mary.k'), { uid: 'pat1', email: 'other@x.com' }));
  await assertFails(setDoc(doc(as('pat2'), 'usernames', 'mary.k'), { uid: 'pat2', email: 'x@x.com' }));
  await assertFails(setDoc(doc(pat, 'usernames', 'mary.k'), { uid: 'pat2', email: 'x@x.com' }));
  await assertFails(deleteDoc(doc(as('pat2'), 'usernames', 'mary.k')));
  await assertFails(setDoc(doc(as('pat2'), 'usernames', 'bob'), { uid: 'pat1', email: 'b@x.com' }));
  await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'usernames', 'mary.k')));
  await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'usernames')));
  await assertSucceeds(setDoc(doc(as('proA'), 'practitioners', 'proA'), { name: 'Dr A' }));
  await assertFails(setDoc(doc(as('proB'), 'practitioners', 'proA'), { name: 'Evil' }));
  await assertSucceeds(getDoc(doc(pat, 'practitioners', 'proA')));
});

test('name + patient ID logins: readable by key, only the account itself writes', async () => {
  const pat = as('pat1');
  await assertSucceeds(setDoc(doc(pat, 'pinLogins', 'k1'), { uid: 'pat1', email: 'id-r1@x.invalid', secret: 's' }));
  await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'pinLogins', 'k1')));
  await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'pinLogins')));
  await assertFails(setDoc(doc(as('evil'), 'pinLogins', 'k1'), { uid: 'evil', email: 'e', secret: 's' }));
  await assertFails(setDoc(doc(as('evil'), 'pinLogins', 'k2'), { uid: 'pat1', email: 'e', secret: 's' }));
  await assertSucceeds(setDoc(doc(pat, 'pinLogins', 'k1'), { uid: 'pat1', email: 'id-r1@x.invalid', secret: 's2' }));
});

test('an ID login account hands its record to the patient\'s own new account', async () => {
  await seed((db) => setDoc(doc(db, 'patients', 'r1'), { name: 'Kein', pro: 'proA', owner: 'idacct', idLogin: true }));
  await assertFails(updateDoc(doc(as('idacct'), 'patients', 'r1'), { owner: 'real', pro: 'proB', idLogin: false }));
  await assertFails(updateDoc(doc(as('proA'), 'patients', 'r1'), { owner: 'real', idLogin: false }));
  await assertSucceeds(updateDoc(doc(as('idacct'), 'patients', 'r1'), { owner: 'real', idLogin: false, username: 'kein.k' }));
  await assertSucceeds(getDoc(doc(as('real'), 'patients', 'r1')));
  await assertFails(updateDoc(doc(as('real'), 'patients', 'r1'), { owner: 'other' }));
});

test('an ID login account removes its own login docs', async () => {
  await seed((db) => setDoc(doc(db, 'pinLogins', 'k9'), { uid: 'idacct', email: 'e', secret: 's' }));
  await assertFails(deleteDoc(doc(as('evil'), 'pinLogins', 'k9')));
  await assertSucceeds(deleteDoc(doc(as('idacct'), 'pinLogins', 'k9')));
});
