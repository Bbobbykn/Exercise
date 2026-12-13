// How the phone's records map to online (Firestore) documents, and which
// fields changed since the last sync. Pure functions so they can be tested
// in Node.
//
// Online layout:
//   practitioners/{authUid}            practitioner profile
//   patients/{recordId}                patient record: profile, plan, check-ups,
//                                      pro (practitioner's authUid), owner (patient's authUid)
//   patients/{recordId}/sessions/{id}  workouts
//   patientIds/{4-digit ID}            { rec, name }  so practitioners can add a patient
//   usernames/{username}               { uid, email } so patients sign in by username

// Fields that stay on the phone only (sign-in secrets and local ids).
export const LOCAL_USER_FIELDS = new Set(['id', 'practitionerId', 'authUid', 'salt', 'passHash', 'pinLogin', 'cloudSkip']);
// The made-up patients of 2026-12-13 were marked demo/demoGroup; they are
// ordinary patients now, so these marks are dropped.
export const RETIRED_USER_FIELDS = new Set(['demo', 'demoGroup']);
export const LOCAL_PRO_FIELDS = new Set(['id', 'pin', 'online', 'moved']);
const APPT_FIELDS = ['id', 'date', 'time', 'place', 'note'];

// Firestore rejects `undefined`; a JSON round trip drops it.
export const plain = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
export const fingerprint = (v) => JSON.stringify(v ?? null);

// The online document for a patient. `pro` is the online practitioner's
// authUid (null for a practitioner on this phone only), `owner` the patient's.
export function patientDoc(u, appointments, pro) {
  const out = {};
  for (const [k, v] of Object.entries(u)) if (!LOCAL_USER_FIELDS.has(k) && v !== undefined) out[k] = plain(v);
  out.pro = pro ?? null;
  out.owner = u.authUid ?? null;
  out.appointments = appointments
    .filter((a) => a.userId === u.id)
    .map((a) => Object.fromEntries(APPT_FIELDS.map((f) => [f, a[f] ?? ''])));
  return out;
}

export function practitionerDoc(p) {
  const out = {};
  for (const [k, v] of Object.entries(p)) if (!LOCAL_PRO_FIELDS.has(k) && v !== undefined) out[k] = plain(v);
  return out;
}

export function sessionDoc(s) {
  return plain(s);
}

// Fingerprints of each field, kept as "what the server has".
export function fingerprints(doc) {
  return Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, fingerprint(v)]));
}

// Fields that differ from what the server has. `skip` lists fields this
// side may not change (a patient can't change their practitioner, etc.).
// Returns { set: {field: value}, removed: [field] }.
export function changedFields(doc, sent = {}, skip = []) {
  const set = {};
  const removed = [];
  for (const [k, v] of Object.entries(doc)) if (!skip.includes(k) && fingerprint(v) !== sent[k]) set[k] = v;
  for (const k of Object.keys(sent)) if (!(k in doc) && !skip.includes(k)) removed.push(k);
  return { set, removed };
}

// Puts an online patient document into the phone's records (db is the
// store's data). `sent` is what was last synced for this record, so fields
// removed online are removed here too. Returns the local patient.
export function applyPatientDoc(db, id, data, sent = {}) {
  let u = db.users.find((x) => x.id === id);
  if (!u) {
    u = { id, practitionerId: null, name: '', age: null, phone: '', notes: '', code: '', program: [] };
    db.users.push(u);
  }
  for (const k of Object.keys(sent)) {
    if (!(k in data) && !LOCAL_USER_FIELDS.has(k) && !['pro', 'owner', 'appointments'].includes(k)) delete u[k];
  }
  for (const [k, v] of Object.entries(data)) {
    if (LOCAL_USER_FIELDS.has(k) || ['pro', 'owner', 'appointments'].includes(k)) continue;
    // Retired marks; the next sync removes them online too.
    if (RETIRED_USER_FIELDS.has(k)) continue;
    u[k] = plain(v);
  }
  // A practitioner kept on this phone only is not known online; keep that link.
  const localPro = db.practitioners.find((p) => p.id === u.practitionerId && !p.online);
  if (data.pro || !localPro) u.practitionerId = data.pro ?? null;
  if (data.owner) {
    u.authUid = data.owner;
    delete u.salt;
    delete u.passHash;
    // Name + patient ID logins keep working (online, see js/idlogin.js).
    u.pinLogin = Boolean(data.idLogin);
  }
  u.program ??= [];
  db.appointments = db.appointments
    .filter((a) => a.userId !== id)
    .concat((data.appointments ?? []).map((a) => ({ ...a, userId: id, practitionerId: data.pro ?? u.practitionerId })));
  return u;
}

export function applyPractitionerDoc(db, uid, data) {
  let p = db.practitioners.find((x) => x.id === uid);
  if (!p) {
    p = { id: uid, name: '', online: true };
    db.practitioners.push(p);
  }
  for (const [k, v] of Object.entries(data)) if (!LOCAL_PRO_FIELDS.has(k)) p[k] = plain(v);
  p.online = true;
  return p;
}

// Adds a workout from online, or brings in later changes to one this phone
// already has (the pain/effort check and "felt unwell" details are added
// after the workout is saved). Returns true if anything changed here.
export function applySessionDoc(db, data) {
  const have = db.sessions.find((s) => s.id === data.id);
  if (!have) {
    db.sessions.push(plain(data));
    return true;
  }
  if (fingerprint(sessionDoc({ ...have, ...data })) === fingerprint(sessionDoc(have))) return false;
  Object.assign(have, plain(data));
  return true;
}
