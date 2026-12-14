// Keeps the signed-in practitioner's or patient's records the same on every
// phone, through Firestore. Changes made here are sent online (Firestore
// queues them while offline); changes made on other phones arrive through
// live listeners and are put into the phone's records.
//
// A practitioner syncs the patients linked to them (pro == their authUid);
// a patient syncs their own record (owner == their authUid). Accounts kept
// on this phone only, like the demo ones, are never sent online.

import { online, firebase } from './cloud.js?v=20261214min05d';
import { store } from './store.js?v=20261214min05d';
import { newPatientId } from './accounts.js?v=20261214min05d';
import { createIdLogin, createDemoLogin } from './idlogin.js?v=20261214min05d';
import {
  patientDoc, practitionerDoc, sessionDoc, fingerprint, fingerprints, changedFields,
  applyPatientDoc, applyPractitionerDoc, applySessionDoc,
} from './cloudmap.js?v=20261214min05d';

let me = null; // { role: 'pro' | 'user', uid }
let state = null; // what the server has, saved per account
let unsubs = [];
const sessionSubs = new Map();
const proSubs = new Map();
const changeFns = new Set();
let pending = 0;
let timer = null;
let pushing = false;
let again = false;

const stateKey = (uid) => `movewell.sync.${uid}`;
function loadState(uid) {
  try {
    const s = JSON.parse(localStorage.getItem(stateKey(uid)));
    if (s) return { sent: s.sent ?? {}, sessions: new Set(s.sessions ?? []), sfp: s.sfp ?? {}, known: s.known ?? {}, pids: s.pids ?? {} };
  } catch { /* start fresh */ }
  return { sent: {}, sessions: new Set(), sfp: {}, known: {}, pids: {} };
}
function saveState() {
  if (!me || !state) return;
  try {
    localStorage.setItem(stateKey(me.uid), JSON.stringify({ sent: state.sent, sessions: [...state.sessions], sfp: state.sfp, known: state.known, pids: state.pids }));
  } catch { /* storage full */ }
}

export const syncOn = () => Boolean(me);

// 'off' | 'synced' | 'saving' | 'offline'
export function syncStatus() {
  if (!me) return 'off';
  if (!navigator.onLine) return 'offline';
  return pending > 0 ? 'saving' : 'synced';
}

// The app redraws the screen when changes arrive from another phone.
export function onRemoteChange(fn) {
  changeFns.add(fn);
  return () => changeFns.delete(fn);
}
let notifyTimer = null;
function notify() {
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => changeFns.forEach((fn) => fn()), 250);
}

const track = (promise) => {
  pending++;
  return promise.finally(() => { pending--; notify(); });
};

// Which local records this account looks after.
function myUsers() {
  const db = store.raw();
  return me.role === 'pro'
    ? db.users.filter((u) => u.practitionerId === me.uid)
    : db.users.filter((u) => u.authUid === me.uid);
}
function proOf(u) {
  const p = store.practitioner(u.practitionerId);
  return p?.online ? p.id : null;
}

// ---------- start / stop ----------

export async function startSync(role, uid) {
  if (!online) return;
  if (me?.uid === uid && me.role === role) return;
  stopSync();
  me = { role, uid };
  state = loadState(uid);
  const f = await firebase();
  if (me?.uid !== uid) return;
  const db = store.raw();

  if (role === 'pro') {
    unsubs.push(f.onSnapshot(f.doc(f.db, 'practitioners', uid), (snap) => {
      if (!snap.exists()) return;
      applyPractitionerDoc(db, uid, snap.data());
      state.sent[`pro:${uid}`] = fingerprints(snap.data());
      store.saveQuiet();
      saveState();
      notify();
    }, logError));
  }
  const q = f.query(f.collection(f.db, 'patients'), f.where(role === 'pro' ? 'pro' : 'owner', '==', uid));
  unsubs.push(f.onSnapshot(q, (snap) => {
    for (const ch of snap.docChanges()) {
      const id = ch.doc.id;
      if (ch.type === 'removed') {
        dropRecord(id);
        continue;
      }
      // Our own change coming back: nothing new.
      if (ch.doc.metadata.hasPendingWrites) continue;
      const data = ch.doc.data();
      applyPatientDoc(db, id, data, state.sent[id]);
      state.sent[id] = fingerprints(data);
      state.known[id] = { code: data.code ?? '', owner: data.owner ?? null, name: data.name ?? '' };
      watchSessions(f, id);
      if (data.pro && role === 'user') watchPractitioner(f, data.pro);
      if (role === 'pro' && !data.owner) giveIdLogin(id);
    }
    store.saveQuiet();
    saveState();
    notify();
    schedulePush(); // records here that are not online yet
  }, logError));

  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  schedulePush(0);
}

// Sends what changed now and waits (up to `ms`) for the server to take it,
// e.g. a withdrawn consent just before signing out.
export async function flushSync(ms = 4000) {
  if (!me) return;
  clearTimeout(timer);
  await push();
  const end = Date.now() + ms;
  while ((pending > 0 || pushing) && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
}

export function stopSync() {
  unsubs.forEach((u) => u());
  sessionSubs.forEach((u) => u());
  proSubs.forEach((u) => u());
  unsubs = [];
  sessionSubs.clear();
  proSubs.clear();
  clearTimeout(timer);
  saveState();
  me = null;
  state = null;
}

function watchSessions(f, id) {
  if (sessionSubs.has(id)) return;
  sessionSubs.set(id, f.onSnapshot(f.collection(f.db, 'patients', id, 'sessions'), (snap) => {
    let added = false;
    for (const ch of snap.docChanges()) {
      if (ch.type !== 'added' && ch.type !== 'modified') continue;
      const data = { ...ch.doc.data(), id: ch.doc.id };
      if (applySessionDoc(store.raw(), data)) added = true;
      state?.sessions.add(ch.doc.id);
      // Remember what the server has, so it is not sent back.
      const local = store.raw().sessions.find((x) => x.id === ch.doc.id);
      if (state && local) state.sfp[ch.doc.id] = fingerprint(sessionDoc(local));
    }
    if (added) {
      store.saveQuiet();
      notify();
    }
    saveState();
  }, logError));
}

function watchPractitioner(f, uid) {
  if (proSubs.has(uid)) return;
  proSubs.set(uid, f.onSnapshot(f.doc(f.db, 'practitioners', uid), (snap) => {
    if (!snap.exists()) return;
    applyPractitionerDoc(store.raw(), uid, snap.data());
    store.saveQuiet();
    notify();
  }, logError));
}

// A patient with a name + patient ID login gets an online account for it,
// so it works on any phone (js/idlogin.js). Once per record.
function giveIdLogin(id) {
  const u = store.user(id);
  if (!u?.pinLogin || u.passHash || u.authUid || !u.code || !u.username) return;
  if (demoPasswords.has(id)) return giveDemoLogin(u);
  state.idLogins ??= {};
  if (state.idLogins[id]) return;
  state.idLogins[id] = true;
  saveState();
  track(createIdLogin(u)).then((uid) => {
    const x = store.user(id);
    if (x && !x.authUid) {
      x.authUid = uid;
      store.saveQuiet();
    }
  }).catch((e) => {
    logError(e);
    if (state?.idLogins) delete state.idLogins[id];
  });
}

// The Demo-OA patient (js/demo-oa.js) gets an online account with the
// password the practitioner typed. Kept in memory only.
const demoPasswords = new Map();
export function setDemoPassword(id, password) {
  demoPasswords.set(id, password);
}
function giveDemoLogin(u) {
  const password = demoPasswords.get(u.id);
  demoPasswords.delete(u.id);
  track(createDemoLogin(u, password)).then(({ uid, email }) => {
    const x = store.user(u.id);
    if (x && !x.authUid) {
      Object.assign(x, { authUid: uid, username: email, email, pinLogin: false });
      store.saveQuiet();
      notify();
    }
  }).catch((e) => {
    logError(e);
    demoPasswords.set(u.id, password);
  });
}

// The record was deleted online, or the practitioner was unlinked.
function dropRecord(id) {
  sessionSubs.get(id)?.();
  sessionSubs.delete(id);
  delete state.sent[id];
  delete state.known[id];
  const db = store.raw();
  if (me.role === 'pro') {
    const u = db.users.find((x) => x.id === id);
    if (u?.practitionerId === me.uid) {
      db.users = db.users.filter((x) => x.id !== id);
      db.sessions = db.sessions.filter((s) => s.userId !== id);
      db.appointments = db.appointments.filter((a) => a.userId !== id);
    }
  }
}

// Puts a record read straight from the server into the phone's records.
export function acceptRecord(id, data) {
  if (!state) return;
  applyPatientDoc(store.raw(), id, data, state.sent[id]);
  state.sent[id] = fingerprints(data);
  state.known[id] = { code: data.code ?? '', owner: data.owner ?? null, name: data.name ?? '' };
  store.saveQuiet();
  saveState();
}

// ---------- sending changes ----------

store.onSave(() => schedulePush());

let retries = 0;
let retryTimer = null;
function retrySoon() {
  if (retryTimer || retries >= 5) return;
  retries++;
  retryTimer = setTimeout(() => { retryTimer = null; schedulePush(0); }, 3000 * retries);
}

function schedulePush(ms = 400) {
  if (!me) return;
  clearTimeout(timer);
  timer = setTimeout(push, ms);
}

async function push() {
  if (!me) return;
  if (pushing) { again = true; return; }
  pushing = true;
  try {
    const f = await firebase();
    const db = store.raw();
    const mine = myUsers();

    if (me.role === 'pro') {
      const p = store.practitioner(me.uid);
      if (p) {
        const key = `pro:${me.uid}`;
        const { set, removed } = changedFields(practitionerDoc(p), state.sent[key]);
        if (Object.keys(set).length || removed.length) {
          const data = { ...set };
          for (const k of removed) data[k] = f.deleteField();
          state.sent[key] = fingerprints(practitionerDoc(p));
          track(f.setDoc(f.doc(f.db, 'practitioners', me.uid), data, { merge: true })).catch(() => { delete state.sent[key]; });
        }
      }
    }

    for (const u of mine) pushRecord(f, db, u);

    // Records that were removed on this phone.
    if (me.role === 'pro') {
      const ids = new Set(mine.map((u) => u.id));
      for (const [id, info] of Object.entries(state.known)) {
        if (!ids.has(id)) removeRecord(f, id, info, db.users.some((u) => u.id === id));
      }
    }

    // New workouts, and later changes to them (pain/effort check, unwell details).
    const myIds = new Set(mine.map((u) => u.id));
    for (const s of db.sessions) {
      if (!myIds.has(s.userId)) continue;
      const doc = sessionDoc(s);
      const fp = fingerprint(doc);
      const isNew = !state.sessions.has(s.id);
      if (!isNew && (state.sfp[s.id] ?? fp) === fp) continue;
      const before = state.sfp[s.id];
      state.sessions.add(s.id);
      state.sfp[s.id] = fp;
      track(f.setDoc(f.doc(f.db, 'patients', s.userId, 'sessions', s.id), doc, { merge: true }))
        .catch((e) => {
          logError(e);
          if (isNew) state?.sessions.delete(s.id);
          if (state) { if (before === undefined) delete state.sfp[s.id]; else state.sfp[s.id] = before; }
          // Usually a workout sent before its new patient record reached the
          // server: try again shortly instead of waiting for the next change.
          retrySoon();
        });
    }
    saveState();
  } catch (e) {
    logError(e);
  } finally {
    pushing = false;
    if (again) { again = false; schedulePush(); }
  }
}

function pushRecord(f, db, u) {
  const id = u.id;
  const doc = patientDoc(u, db.appointments, me.role === 'pro' ? me.uid : proOf(u));
  if (me.role === 'user') doc.owner = me.uid;
  const ref = f.doc(f.db, 'patients', id);
  const known = state.sent[id];
  // A practitioner can't change who owns the record, nor a patient who their practitioner is.
  const skip = me.role === 'pro' ? ['owner', 'idLogin'] : ['pro', 'idLogin'];

  if (!known) {
    // Not online yet (or not seen yet): create it, or join the record that is.
    if (me.role === 'user') doc.pro = null;
    state.sent[id] = fingerprints(doc);
    track(writeNew(f, ref, doc)).then(() => {
      if (me?.role === 'pro' && !doc.owner) giveIdLogin(id);
    }).catch((e) => {
      logError(e);
      if (state) delete state.sent[id];
    });
  } else {
    const { set, removed } = changedFields(doc, known, skip);
    if (Object.keys(set).length || removed.length) {
      const data = { ...set };
      for (const k of removed) data[k] = f.deleteField();
      state.sent[id] = { ...fingerprints(doc), ...Object.fromEntries(skip.filter((k) => k in known).map((k) => [k, known[k]])) };
      track(f.updateDoc(ref, data)).catch((e) => {
        logError(e);
        if (state) delete state.sent[id];
      });
    }
  }
  state.known[id] = { code: u.code ?? '', owner: known?.owner ? JSON.parse(known.owner) : doc.owner, name: u.name ?? '' };
  pushPatientId(f, u);
}

// Creates the record, or adds this account to a record that already exists
// online (a practitioner moving their patients, or a patient moving their
// own account online), then sends everything else.
async function writeNew(f, ref, doc) {
  try {
    await f.setDoc(ref, doc, { merge: true });
    return;
  } catch (e) {
    if (!String(e?.code).includes('permission')) throw e;
  }
  const join = me.role === 'pro' ? { pro: me.uid } : { owner: me.uid, username: doc.username ?? '', email: doc.email ?? '' };
  await f.updateDoc(ref, join);
  const { pro, owner, ...rest } = doc;
  await f.setDoc(ref, rest, { merge: true });
}

// patientIds/{ID} lets practitioners add a patient by their 4-digit ID.
// If another record online already has the ID, this patient gets a new one.
function pushPatientId(f, u) {
  if (!u.code) return;
  const key = `${u.code}|${u.name}`;
  if (state.pids?.[u.id] === key) return;
  (state.pids ??= {})[u.id] = key;
  const ref = f.doc(f.db, 'patientIds', u.code);
  track(f.setDoc(ref, { rec: u.id, name: u.name ?? '' })).catch(async (e) => {
    if (state?.pids) delete state.pids[u.id];
    if (!String(e?.code).includes('permission')) return logError(e);
    const other = await f.getDoc(ref).catch(() => null);
    if (other?.exists() && other.data().rec !== u.id) {
      u.code = newPatientId(store.raw().users.map((x) => x.code));
      store.saveQuiet();
      schedulePush();
      notify();
    } else {
      logError(e);
    }
  });
}

function removeRecord(f, id, info, stillHere) {
  delete state.known[id];
  delete state.sent[id];
  sessionSubs.get(id)?.();
  sessionSubs.delete(id);
  const ref = f.doc(f.db, 'patients', id);
  if (info.owner || stillHere) {
    // The patient has their own account: just unlink them.
    track(f.updateDoc(ref, { pro: null, appointments: [] })).catch(logError);
  } else {
    const batch = f.writeBatch(f.db);
    if (info.code) batch.delete(f.doc(f.db, 'patientIds', info.code));
    batch.delete(ref);
    track(batch.commit()).catch(logError);
  }
}

function logError(e) {
  console.warn('[MoveWell sync]', e?.code ?? '', e?.message ?? e);
}
