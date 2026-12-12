// Sign up, sign in and "forgot password" for patients and practitioners.
//
// Two modes:
// - On this phone only (js/firebase-config.js is null): accounts are kept in
//   the phone's storage with salted password hashes. No reset emails.
// - Online (a Firebase config is pasted in): Firebase Authentication keeps
//   the accounts and sends password-reset emails, and js/sync.js keeps
//   patients, plans, check-ups and workouts the same on every phone.
//   Accounts kept on this phone only (such as the demo ones) still work.

import { online, firebase, currentAuthUser } from './cloud.js?v=20261212photocrop';
import { store } from './store.js?v=20261212photocrop';
import { t, half } from './i18n.js?v=20261212photocrop';
import { MSG, USERNAME_RULE, MIN_PASSWORD, cleanUsername, cleanEmail, isEmail, hashPassword } from './accounts.js?v=20261212photocrop';
import { startSync, stopSync, acceptRecord } from './sync.js?v=20261212photocrop';
import { signInWithId, handOverIdLogin, renameIdLogin } from './idlogin.js?v=20261212photocrop';

export { online };

const GENERIC = 'Something went wrong. Please try again. · เกิดข้อผิดพลาด กรุณาลองใหม่';
const NOT_PATIENT = 'This is a practitioner account. Please use "I\'m a health practitioner". · บัญชีนี้เป็นของผู้ดูแล';
const NOT_PRO = 'This is a patient account. Please use "I\'m a patient". · บัญชีนี้เป็นของผู้ป่วย';
function fbError(err) {
  const c = String(err?.code ?? '');
  if (c.includes('email-already-in-use')) return MSG.emailTaken;
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(c)) return MSG.wrong;
  if (c.includes('too-many-requests')) return 'Too many tries. Please wait a few minutes. · ลองหลายครั้งเกินไป กรุณารอสักครู่';
  if (c.includes('weak-password')) return MSG.password;
  if (c.includes('invalid-email')) return MSG.email;
  if (c.includes('network') || c.includes('unavailable') || err instanceof TypeError) return MSG.offline;
  console.warn('[MoveWell auth]', c, err?.message);
  return GENERIC;
}

// Username or email -> the account's email, from the online username list.
async function emailFor(f, who) {
  if (who.includes('@')) return cleanEmail(who);
  const snap = await f.getDoc(f.doc(f.db, 'usernames', cleanUsername(who)));
  return snap.exists() ? snap.data().email : null;
}

// The patient record owned by this Firebase account, or null.
async function ownRecord(f, uid) {
  const q = f.query(f.collection(f.db, 'patients'), f.where('owner', '==', uid), f.limit(1));
  const snap = await f.getDocs(q);
  return snap.empty ? null : { id: snap.docs[0].id, data: snap.docs[0].data() };
}

// An online patient whose sign-in email was changed (they opened the link we
// emailed): keep the username and email on their record the same.
function followAuthEmail(userId, authEmail) {
  const u = store.user(userId);
  const e = cleanEmail(authEmail);
  if (!u || u.pinLogin || !e || e.endsWith('.invalid') || !u.email) return;
  if (u.email !== e) store.setSignInEmail(u.id, e);
}

async function startPatient(f, uid, rec) {
  await startSync('user', uid);
  if (rec.data.pro) {
    // Their practitioner's name and photo, for the first screen.
    const p = await f.getDoc(f.doc(f.db, 'practitioners', rec.data.pro)).catch(() => null);
    if (p?.exists()) store.ensureOnlinePractitioner(rec.data.pro, p.data());
  }
  acceptRecord(rec.id, rec.data);
  followAuthEmail(rec.id, f.auth.currentUser?.email);
  return store.user(rec.id);
}

// ---------- patients ----------

// form: { name, age, username, email, password, patientId }
// Returns { user } or { error }.
export async function signUp(form) {
  if (!online) return store.createAccount(form);
  const local = store.signupProblem(form);
  if (local && local !== MSG.idUnknown) return { error: local };
  let cred = null;
  try {
    const f = await firebase();
    const username = cleanUsername(form.username);
    const email = cleanEmail(form.email);
    if ((await f.getDoc(f.doc(f.db, 'usernames', username))).exists()) return { error: MSG.taken };
    cred = await f.createUserWithEmailAndPassword(f.auth, email, form.password);
    const uid = cred.user.uid;

    // A patient ID from the practitioner: join the record they made.
    let rec = null;
    if (form.patientId) {
      const idSnap = await f.getDoc(f.doc(f.db, 'patientIds', form.patientId));
      if (idSnap.exists()) {
        let id = idSnap.data().rec;
        try {
          await f.updateDoc(f.doc(f.db, 'patients', id), { owner: uid, username, email });
        } catch {
          // Their practitioner gave them a name + ID login: move the record to this account.
          id = await handOverIdLogin(form.name, form.patientId, uid, username, email).catch(() => null);
          if (!id) throw Object.assign(new Error('claimed'), { mw: MSG.idClaimed });
        }
        rec = { id, data: (await f.getDoc(f.doc(f.db, 'patients', id))).data() };
      } else if (local) {
        throw Object.assign(new Error('unknown'), { mw: MSG.idUnknown });
      }
    }
    try {
      await f.setDoc(f.doc(f.db, 'usernames', username), { uid, email });
    } catch {
      throw Object.assign(new Error('taken'), { mw: MSG.taken });
    }

    if (rec) return { user: await startPatient(f, uid, rec) };
    // A new record (or the one made on this phone for that patient ID).
    const r = await store.createAccount({ ...form, password: undefined, authUid: uid });
    if (r.error) return r;
    await startSync('user', uid); // sends the new record online
    return r;
  } catch (err) {
    if (cred) await cred.user.delete().catch(() => {});
    return { error: err?.mw ?? fbError(err) };
  }
}

// Returns { user }, { user, moveOnline: true } for an account kept on this
// phone that could move online, or { error }.
export async function signIn(who, password) {
  const localUser = await store.checkPassword(who, password);
  // A name + patient ID login that is also online signs in online too, so the
  // phone syncs; offline it still works from the phone's copy.
  const alsoOnline = online && localUser?.authUid && localUser.pinLogin;
  if (localUser && !alsoOnline) return { user: localUser, moveOnline: online && !localUser.authUid };
  if (!online) return { error: MSG.wrong };
  try {
    const f = await firebase();
    let cred = await signInWithId(who, password);
    if (!cred) {
      const email = await emailFor(f, who.trim());
      if (!email) return localUser ? { user: localUser } : { error: /^\d{4}$/.test(String(password).trim()) ? MSG.idNotOnline : MSG.wrong };
      cred = await f.signInWithEmailAndPassword(f.auth, email, password);
    }
    const rec = await ownRecord(f, cred.user.uid);
    if (!rec) {
      const isPro = (await f.getDoc(f.doc(f.db, 'practitioners', cred.user.uid))).exists();
      await f.signOut(f.auth);
      return { error: isPro ? NOT_PATIENT : MSG.wrong };
    }
    return { user: await startPatient(f, cred.user.uid, rec) };
  } catch (err) {
    if (localUser) return { user: localUser };
    const msg = fbError(err);
    return { error: msg === MSG.wrong && /^\d{4}$/.test(String(password).trim()) ? MSG.idNotOnline : msg };
  }
}

// Moves a patient account kept on this phone online, so it works on any
// phone and can get reset emails. Returns { user } or { error }.
export async function moveAccountOnline(userId, { username, email, password }) {
  const u = store.user(userId);
  if (!u) return { error: GENERIC };
  email = cleanEmail(email);
  // Older accounts used "<name>@gmail.com" as username; they now sign in with their email.
  username = cleanUsername(username);
  if (!isEmail(email)) return { error: MSG.email };
  if (String(password).length < MIN_PASSWORD) return { error: MSG.password };
  if (!username.includes('@') && !USERNAME_RULE.test(username)) return { error: MSG.username };
  let cred = null;
  let made = false;
  try {
    const f = await firebase();
    if (!username.includes('@')) {
      const snap = await f.getDoc(f.doc(f.db, 'usernames', username));
      if (snap.exists()) {
        cred = await f.signInWithEmailAndPassword(f.auth, email, password).catch(() => null);
        if (snap.data().uid !== cred?.user.uid) return { error: MSG.taken };
      }
    }
    if (!cred) {
      try {
        cred = await f.createUserWithEmailAndPassword(f.auth, email, password);
        made = true;
      } catch (e) {
        if (!String(e?.code).includes('email-already-in-use')) throw e;
        cred = await f.signInWithEmailAndPassword(f.auth, email, password); // made earlier
      }
    }
    const uid = cred.user.uid;
    if (!username.includes('@')) await f.setDoc(f.doc(f.db, 'usernames', username), { uid, email }).catch(() => {});
    else username = email;
    store.updateUser(u.id, { authUid: uid, username, email, salt: undefined, passHash: undefined, pinLogin: false });
    await startSync('user', uid);
    return { user: store.user(u.id) };
  } catch (err) {
    if (made) await cred.user.delete().catch(() => {});
    return { error: fbError(err) };
  }
}

// A patient changes the email they sign in with. `password` is their
// password, or their patient ID if they sign in with it.
// Returns { user }, { user, pending: email } when an online account must
// confirm the new email from a link we sent there first, or { error }.
export async function changeSignInEmail(userId, newEmail, password) {
  const u = store.user(userId);
  if (!u) return { error: GENERIC };
  const email = cleanEmail(newEmail);
  if (!isEmail(email)) return { error: MSG.email };
  if (email === u.email && email === u.username) return { error: MSG.sameEmail };
  const fields = store.signInFields(u, email);
  if (store.emailInUse(email, u.id)) return { error: MSG.emailTaken };
  const pw = String(password ?? '');
  const idLogin = u.pinLogin && !u.passHash;

  // Accounts on this phone, and name + patient ID logins.
  if (!u.authUid || idLogin) {
    if (idLogin ? pw.trim() !== u.code : !u.passHash || (await hashPassword(pw, u.salt)) !== u.passHash) return { error: MSG.wrong };
    if (u.authUid && online) {
      try {
        if (!(await renameIdLogin(u, fields))) return { error: MSG.relogin };
      } catch (err) {
        return { error: fbError(err) };
      }
    }
    store.setSignInEmail(u.id, email);
    return { user: store.user(u.id) };
  }

  // Online accounts: the email changes at once (Bobby's choice; needs email
  // enumeration protection off in Firebase). If Firebase refuses that, it
  // sends a link to the new email and the change happens when they open it.
  if (!online) return { error: MSG.offline };
  try {
    const f = await firebase();
    const me = await currentAuthUser();
    if (me?.uid !== u.authUid) return { error: MSG.relogin };
    await f.reauthenticateWithCredential(me, f.EmailAuthProvider.credential(me.email, pw));
    try {
      await f.updateEmail(me, email);
    } catch (err) {
      if (!String(err?.code).includes('operation-not-allowed')) throw err;
      await f.verifyBeforeUpdateEmail(me, email);
      return { user: u, pending: email };
    }
    // A plain username signs in through usernames/, which holds the email.
    if (!u.username.includes('@')) {
      await f.setDoc(f.doc(f.db, 'usernames', u.username), { uid: me.uid, email }).catch(() => {});
    }
    store.setSignInEmail(u.id, email);
    return { user: store.user(u.id) };
  } catch (err) {
    return { error: fbError(err) };
  }
}

// A patient sets up or changes their username (3-20 of a-z 0-9 . _). They
// can then sign in with the username or their email.
// Returns { user } or { error }.
export async function changeUsername(userId, newName) {
  const u = store.user(userId);
  if (!u) return { error: GENERIC };
  const name = cleanUsername(newName);
  if (!USERNAME_RULE.test(name)) return { error: MSG.username };
  if (name === u.username) return { user: u };
  const other = store.userByUsername(name);
  if (other && other.id !== u.id) return { error: MSG.taken };
  const idLogin = u.pinLogin && !u.passHash;
  const old = u.username;

  if (u.authUid && online) {
    try {
      if (idLogin) {
        const r = await renameIdLogin(u, { username: name });
        if (r === 'taken') return { error: MSG.taken };
        if (!r) return { error: MSG.relogin };
      } else {
        const f = await firebase();
        const me = await currentAuthUser();
        if (me?.uid !== u.authUid) return { error: MSG.relogin };
        const ref = f.doc(f.db, 'usernames', name);
        const snap = await f.getDoc(ref);
        if (snap.exists() && snap.data().uid !== me.uid) return { error: MSG.taken };
        await f.setDoc(ref, { uid: me.uid, email: me.email });
        if (old && !old.includes('@')) await f.deleteDoc(f.doc(f.db, 'usernames', old)).catch(() => {});
      }
    } catch (err) {
      return { error: fbError(err) };
    }
  }
  store.setUsername(u.id, name);
  return { user: store.user(u.id) };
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
  stopSync();
  if (!online) return;
  const f = await firebase().catch(() => null);
  if (f?.auth.currentUser) await f.signOut(f.auth).catch(() => {});
}

// ---------- practitioners ----------

// Returns { pro } or { error }.
export async function proSignUp({ name, email, password, consent }) {
  name = String(name ?? '').trim();
  email = cleanEmail(email);
  if (!name) return { error: t('Please enter your name.') };
  if (!isEmail(email)) return { error: t('Please enter a valid email.') };
  if (String(password).length < MIN_PASSWORD) return { error: t('The password needs at least {n} characters.', { n: MIN_PASSWORD }) };
  let cred = null;
  try {
    const f = await firebase();
    cred = await f.createUserWithEmailAndPassword(f.auth, email, password);
    const profile = consent ? { name, email, consent } : { name, email };
    await f.setDoc(f.doc(f.db, 'practitioners', cred.user.uid), profile);
    const pro = store.ensureOnlinePractitioner(cred.user.uid, profile);
    await startSync('pro', pro.id);
    return { pro };
  } catch (err) {
    if (cred) await cred.user.delete().catch(() => {});
    const msg = fbError(err);
    return { error: msg === MSG.emailTaken ? t('That email already has an account. Sign in instead.') : half(msg) };
  }
}

// Name + PIN for accounts on this phone, email + password for online ones.
// Returns { pro } or { error }.
export async function proSignIn(who, secret) {
  const local = store.findPractitioner(who, secret);
  if (local) return { pro: local };
  if (!online || !who.includes('@')) return { error: t('Name or PIN is not right.') };
  try {
    const f = await firebase();
    const cred = await f.signInWithEmailAndPassword(f.auth, cleanEmail(who), secret);
    const snap = await f.getDoc(f.doc(f.db, 'practitioners', cred.user.uid));
    if (!snap.exists()) {
      await f.signOut(f.auth);
      return { error: half(NOT_PRO) };
    }
    const pro = store.ensureOnlinePractitioner(cred.user.uid, snap.data());
    await startSync('pro', pro.id);
    return { pro };
  } catch (err) {
    const msg = fbError(err);
    return { error: msg === MSG.wrong ? t('Email or password is not right.') : half(msg) };
  }
}

export async function proSendReset(email) {
  if (!isEmail(email)) return { error: t('Please enter your email.') };
  try {
    const f = await firebase();
    await f.sendPasswordResetEmail(f.auth, cleanEmail(email));
    return { email: cleanEmail(email) };
  } catch (err) {
    return { error: half(fbError(err)) };
  }
}

// Practitioner adds a patient who is online, by their 4-digit ID.
// Returns { user } or { error }, or null when the ID is not online.
export async function linkOnlinePatient(proId, code) {
  if (!online || !store.practitioner(proId)?.online) return null;
  try {
    const f = await firebase();
    const idSnap = await f.getDoc(f.doc(f.db, 'patientIds', String(code).trim()));
    if (!idSnap.exists()) return null;
    const { rec, name } = idSnap.data();
    const ref = f.doc(f.db, 'patients', rec);
    try {
      await f.updateDoc(ref, { pro: proId });
    } catch {
      // Already ours, or with another practitioner.
      const mine = await f.getDoc(ref).catch(() => null);
      if (mine?.exists() && mine.data().pro === proId) return { error: t('{name} is already one of your patients.', { name }) };
      return { error: name ? t('{name} is already with another practitioner.', { name }) : t('This patient is already with another practitioner.') };
    }
    acceptRecord(rec, (await f.getDoc(ref)).data());
    return { user: store.user(rec) };
  } catch (err) {
    return { error: half(fbError(err)) };
  }
}

// ---------- reopening the app ----------

// Starts syncing for whoever is still signed in on this phone. Returns false
// if the online sign-in has ended (they need to sign in again).
export async function resumeSync(who) {
  if (!online || !who) return true;
  const onlineAccount = who.role === 'pro' ? store.practitioner(who.id)?.online : store.user(who.id)?.authUid;
  if (!onlineAccount) return true;
  try {
    const user = await currentAuthUser();
    const uid = who.role === 'pro' ? who.id : store.user(who.id).authUid;
    if (user?.uid !== uid) return false;
    if (who.role !== 'pro') followAuthEmail(who.id, user.email);
    await startSync(who.role, uid);
    return true;
  } catch {
    return true; // offline: keep working from the phone's copy
  }
}

// Hides most of an email: "bo•••@gmail.com".
export const maskEmail = (e) => String(e).replace(/^(.{1,2})[^@]*(@.*)$/, '$1•••$2');
