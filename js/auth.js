// Patient sign up, sign in and "forgot password".
//
// Two modes:
// - On this phone only (default): accounts are kept in the phone's storage
//   with salted password hashes. Password-reset email is not possible.
// - Online (when js/firebase-config.js has a config): Firebase Authentication
//   keeps the accounts and sends the password-reset email. Firestore holds
//   usernames -> email, patient ID -> account, and the patient's name.

import { FIREBASE_CONFIG } from './firebase-config.js?v=20261210d';
import { store } from './store.js?v=20261210d';
import { MSG, cleanUsername, cleanEmail, newPatientId } from './accounts.js?v=20261210d';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.0/';
export const online = Boolean(FIREBASE_CONFIG?.apiKey);

let fb = null;
async function firebase() {
  if (fb) return fb;
  const [appMod, authMod, fsMod] = await Promise.all([
    import(SDK + 'firebase-app.js'),
    import(SDK + 'firebase-auth.js'),
    import(SDK + 'firebase-firestore.js'),
  ]);
  const app = appMod.initializeApp(FIREBASE_CONFIG);
  const auth = authMod.getAuth(app);
  auth.useDeviceLanguage(); // reset emails in the phone's language (Thai or English)
  fb = { auth, db: fsMod.getFirestore(app), ...authMod, ...fsMod };
  return fb;
}

const GENERIC = 'Something went wrong. Please try again. · เกิดข้อผิดพลาด กรุณาลองใหม่';
function fbError(err) {
  const c = String(err?.code ?? '');
  if (c.includes('email-already-in-use')) return MSG.emailTaken;
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return MSG.wrong;
  if (c.includes('too-many-requests')) return 'Too many tries. Please wait a few minutes. · ลองหลายครั้งเกินไป กรุณารอสักครู่';
  if (c.includes('weak-password')) return MSG.password;
  if (c.includes('invalid-email')) return MSG.email;
  if (c.includes('network') || c.includes('unavailable') || err instanceof TypeError) return MSG.offline;
  return GENERIC;
}

// Username or email -> the account's email, from the online username list.
async function emailFor(f, who) {
  if (who.includes('@')) return cleanEmail(who);
  const snap = await f.getDoc(f.doc(f.db, 'usernames', cleanUsername(who)));
  return snap.exists() ? snap.data().email : null;
}

// form: { name, age, username, email, password, patientId }
// Returns { user } or { error }.
export async function signUp(form) {
  if (!online) return store.createAccount(form);
  const local = store.signupProblem(form);
  if (local && local !== MSG.idUnknown) return { error: local };
  try {
    const f = await firebase();
    const username = cleanUsername(form.username);
    if ((await f.getDoc(f.doc(f.db, 'usernames', username))).exists()) return { error: MSG.taken };
    // A patient ID from the practitioner only works on the phone where it was made.
    let code = form.patientId && !local ? form.patientId : null;
    if (form.patientId && !code) return { error: MSG.idUnknown };
    if (code && (await f.getDoc(f.doc(f.db, 'patientIds', code))).exists()) return { error: MSG.idClaimed };
    for (let i = 0; !code && i < 20; i++) {
      const c = newPatientId();
      if (!(await f.getDoc(f.doc(f.db, 'patientIds', c))).exists()) code = c;
    }
    const cred = await f.createUserWithEmailAndPassword(f.auth, cleanEmail(form.email), form.password);
    const uid = cred.user.uid;
    const batch = f.writeBatch(f.db);
    batch.set(f.doc(f.db, 'usernames', username), { uid, email: cleanEmail(form.email) });
    batch.set(f.doc(f.db, 'patientIds', code), { uid });
    batch.set(f.doc(f.db, 'patients', uid), { name: String(form.name).trim(), username, code });
    try {
      await batch.commit();
    } catch (err) {
      await cred.user.delete().catch(() => {}); // someone took the username a moment ago
      return { error: MSG.taken };
    }
    return store.createAccount({ ...form, password: undefined, authUid: uid, code, patientId: form.patientId && !local ? form.patientId : undefined });
  } catch (err) {
    return { error: fbError(err) };
  }
}

// Returns { user } or { error }. Accounts kept on this phone (such as the
// demo patient) still work when online accounts are on.
export async function signIn(who, password) {
  const localUser = await store.checkPassword(who, password);
  if (localUser) return { user: localUser };
  if (!online) return { error: MSG.wrong };
  try {
    const f = await firebase();
    const email = await emailFor(f, who.trim());
    if (!email) return { error: MSG.wrong };
    const cred = await f.signInWithEmailAndPassword(f.auth, email, password);
    const snap = await f.getDoc(f.doc(f.db, 'patients', cred.user.uid));
    const profile = snap.exists() ? snap.data() : {};
    return { user: store.ensureOnlineUser(cred.user.uid, { ...profile, email }) };
  } catch (err) {
    return { error: fbError(err) };
  }
}

// Sends the password-reset email. Returns { email } (where it went) or { error }.
export async function sendReset(who) {
  if (!online) {
    return { error: 'Reset emails are not turned on yet. Please ask your practitioner to set a new password for you. · ยังส่งอีเมลรีเซ็ตไม่ได้ กรุณาให้ผู้ดูแลตั้งรหัสผ่านใหม่ให้' };
  }
  try {
    const f = await firebase();
    const email = await emailFor(f, who.trim());
    if (!email) return { error: 'We could not find that username. · ไม่พบชื่อผู้ใช้นี้' };
    await f.sendPasswordResetEmail(f.auth, email);
    return { email };
  } catch (err) {
    return { error: fbError(err) };
  }
}

export async function signOut() {
  if (online && fb) await fb.signOut(fb.auth).catch(() => {});
}

// Practitioner looks up a patient who signed up on another phone.
// Returns { authUid, profile } or null.
export async function findOnlinePatient(code) {
  if (!online) return null;
  try {
    const f = await firebase();
    const idSnap = await f.getDoc(f.doc(f.db, 'patientIds', String(code).trim()));
    if (!idSnap.exists()) return null;
    const authUid = idSnap.data().uid;
    const p = await f.getDoc(f.doc(f.db, 'patients', authUid));
    return p.exists() ? { authUid, profile: p.data() } : null;
  } catch {
    return null;
  }
}

// Hides most of an email: "bo•••@gmail.com".
export const maskEmail = (e) => String(e).replace(/^(.{1,2})[^@]*(@.*)$/, '$1•••$2');
