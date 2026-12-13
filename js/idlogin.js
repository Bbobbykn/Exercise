// Patient ID logins online. Patients a practitioner added sign in with their
// name (or <name>@gmail.com) and their 4-digit patient ID. When the
// practitioner's patients are online, each such patient also gets a Firebase
// account, so that login works on any phone, not only the one they were
// added on.
//
// pinLogins/{key}: { uid, email, secret }. The key is a hash of a name the
// patient may type and their ID, so the list says nothing about who is in
// it; whoever knows a name and the ID can read the doc and sign in, the same
// as the ID login itself.

import { online, firebase, FIREBASE_CONFIG } from './cloud.js?v=20261213demo2';
import { hashPassword, newSalt } from './accounts.js?v=20261213demo2';

const KEY_SALT = 'movewell-id-login';

// What a patient may type as their username, reduced to a-z0-9 ("Kein",
// "kein somchai@gmail.com" -> "kein", "keinsomchai").
export function typedKey(typed) {
  return String(typed ?? '').trim().toLowerCase().replace(/@gmail\.com$/, '').replace(/[^a-z0-9]/g, '');
}
export function nameKeys(name, username) {
  const words = String(name ?? '').toLowerCase().replace(/\(.*?\)/g, '').split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, '')).filter(Boolean);
  return [...new Set([words.join(''), words[0], typedKey(username)].filter(Boolean))];
}
export const loginKey = (key, code) => hashPassword(`${key}|${String(code).trim()}`, KEY_SALT);

// Signs in online with a name + patient ID. Returns the Firebase user
// credential, or null if there is no such online ID login.
export async function signInWithId(typed, code) {
  if (!online || !/^\d{4}$/.test(String(code).trim())) return null;
  const k = typedKey(typed);
  if (!k) return null;
  const f = await firebase();
  const snap = await f.getDoc(f.doc(f.db, 'pinLogins', await loginKey(k, code)));
  if (!snap.exists()) return null;
  const { email, secret } = snap.data();
  return f.signInWithEmailAndPassword(f.auth, email, secret);
}

function secondApp(f, name) {
  const app2 = f.initializeApp(FIREBASE_CONFIG, `${name}-${Date.now()}`);
  const auth2 = f.getAuth(app2);
  const db2 = f.getFirestore(app2);
  if (FIREBASE_CONFIG.emulators) {
    f.connectAuthEmulator(auth2, 'http://127.0.0.1:9099', { disableWarnings: true });
    f.connectFirestoreEmulator(db2, '127.0.0.1', 8080);
  }
  return { app2, auth2, db2 };
}

// A patient with an ID login signs up with their own username and password
// (giving their name and patient ID): the record moves from the ID login
// account to their new account `newUid`, and the ID login is removed.
// Returns the record id, or null if the name and ID don't match.
export async function handOverIdLogin(name, code, newUid, username, email) {
  const f = await firebase();
  const { app2, auth2, db2 } = secondApp(f, 'handover');
  try {
    const typed = String(name ?? '').trim();
    let cred = null;
    for (const k of new Set([typedKey(typed), typedKey(typed.split(/\s+/)[0])])) {
      if (!k) continue;
      const snap = await f.getDoc(f.doc(db2, 'pinLogins', await loginKey(k, code)));
      if (!snap.exists()) continue;
      cred = await f.signInWithEmailAndPassword(auth2, snap.data().email, snap.data().secret);
      break;
    }
    if (!cred) return null;
    const q = f.query(f.collection(db2, 'patients'), f.where('owner', '==', cred.user.uid), f.limit(1));
    const recs = await f.getDocs(q);
    if (recs.empty) return null;
    const rec = recs.docs[0];
    for (const k of nameKeys(rec.data().name, rec.data().username)) {
      await f.deleteDoc(f.doc(db2, 'pinLogins', await loginKey(k, code))).catch(() => {});
    }
    await f.updateDoc(rec.ref, { owner: newUid, idLogin: false, username, email });
    await cred.user.delete().catch(() => {});
    return rec.id;
  } finally {
    f.deleteApp(app2).catch(() => {});
  }
}

// Run on the practitioner's phone for a patient with an ID login whose record
// is online without an owner. Uses a second Firebase app, so the practitioner
// stays signed in. Returns the patient's new uid.
export async function createIdLogin(u) {
  const f = await firebase();
  const { app2, auth2, db2 } = secondApp(f, `idlogin-${u.id}`);
  try {
    const email = `id-${u.id.toLowerCase()}@patients.movewell.invalid`;
    const secret = newSalt();
    const cred = await f.createUserWithEmailAndPassword(auth2, email, secret);
    const uid = cred.user.uid;
    const rec = f.doc(db2, 'patients', u.id);
    await f.updateDoc(rec, { owner: uid, username: u.username ?? '', email: u.email ?? '' });
    await f.updateDoc(rec, { idLogin: true });
    for (const k of nameKeys(u.name, u.username)) {
      await f.setDoc(f.doc(db2, 'pinLogins', await loginKey(k, u.code)), { uid, email, secret });
    }
    return uid;
  } finally {
    f.deleteApp(app2).catch(() => {});
  }
}

// Demo patients (js/demo.js) get an ordinary online account so they can sign
// in on any phone: <first name>@gmail.com (or the full name if that is taken)
// and the password the practitioner typed on Profile > Demo patients. Run on
// the practitioner's phone once the record is online without an owner; the
// new account claims it the same way a patient signing up with their ID does.
// Returns { uid, email }.
export async function createDemoLogin(u, password) {
  const f = await firebase();
  const { app2, auth2, db2 } = secondApp(f, `demo-${u.id}`);
  try {
    const words = String(u.name ?? '').toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, '')).filter(Boolean);
    const tries = [...new Set([u.email, `${words[0]}@gmail.com`, `${words.join('')}@gmail.com`, `${words.join('')}${u.code}@gmail.com`].filter(Boolean))];
    let cred = null, email = '';
    for (const e of tries) {
      try {
        cred = await f.createUserWithEmailAndPassword(auth2, e, password);
      } catch (err) {
        if (!String(err?.code).includes('email-already-in-use')) throw err;
        // Made by an earlier try that stopped half way: the same password works
        // and the account has no record yet.
        cred = await f.signInWithEmailAndPassword(auth2, e, password).catch(() => null);
        if (cred) {
          const owns = await f.getDocs(f.query(f.collection(db2, 'patients'), f.where('owner', '==', cred.user.uid), f.limit(1)));
          if (!owns.empty) cred = null;
        }
      }
      if (cred) { email = e; break; }
    }
    if (!cred) throw new Error('No free email for demo patient');
    await f.updateDoc(f.doc(db2, 'patients', u.id), { owner: cred.user.uid, username: email, email });
    return { uid: cred.user.uid, email };
  } finally {
    f.deleteApp(app2).catch(() => {});
  }
}

// A patient with an online ID login changes their username or sign-in email
// (fields: { username, email }). Moves their name + ID keys to the new
// username, claims a plain username in usernames/, and saves the record.
// Uses a second Firebase app, so whoever is signed in on this phone stays.
// Returns true, 'taken' if another account has that username, or false if
// the ID login is not online.
export async function renameIdLogin(u, fields) {
  const f = await firebase();
  const { app2, auth2, db2 } = secondApp(f, `rename-${u.id}`);
  try {
    const newUsername = fields.username ?? u.username;
    const oldKeys = nameKeys(u.name, u.username);
    const newKeys = nameKeys(u.name, newUsername);
    let login = null;
    for (const k of oldKeys) {
      const snap = await f.getDoc(f.doc(db2, 'pinLogins', await loginKey(k, u.code)));
      if (snap.exists()) { login = snap.data(); break; }
    }
    if (!login) return false;
    await f.signInWithEmailAndPassword(auth2, login.email, login.secret);
    const plain = (n) => n && !n.includes('@');
    if (plain(newUsername) && newUsername !== u.username) {
      const ref = f.doc(db2, 'usernames', newUsername);
      const snap = await f.getDoc(ref);
      if (snap.exists() && snap.data().uid !== login.uid) return 'taken';
      await f.setDoc(ref, { uid: login.uid, email: login.email });
    }
    if (plain(u.username) && newUsername !== u.username) {
      await f.deleteDoc(f.doc(db2, 'usernames', u.username)).catch(() => {});
    }
    for (const k of newKeys) {
      if (!oldKeys.includes(k)) await f.setDoc(f.doc(db2, 'pinLogins', await loginKey(k, u.code)), login);
    }
    await f.updateDoc(f.doc(db2, 'patients', u.id), fields);
    for (const k of oldKeys) {
      if (!newKeys.includes(k)) await f.deleteDoc(f.doc(db2, 'pinLogins', await loginKey(k, u.code))).catch(() => {});
    }
    return true;
  } finally {
    f.deleteApp(app2).catch(() => {});
  }
}
