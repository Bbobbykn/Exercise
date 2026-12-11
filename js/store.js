// Demo storage in the browser's localStorage. Everything lives on this one
// device; a shared backend is needed before practitioners and users can
// work from different phones.

const KEY = 'exerciseApp.v1';

import { ALL_DAYS, ymd, addDays } from './schedule.js?v=20261211v';
import { MSG, cleanUsername, cleanEmail, newPatientId, newSalt, hashPassword, legacyUsername } from './accounts.js?v=20261211v';

const uid = () => Math.random().toString(36).slice(2, 10);

function seed() {
  return {
    practitioners: [{ id: 'p-demo', name: 'Demo Practitioner', pin: '1234' }],
    users: [
      {
        id: 'u-demo',
        practitionerId: 'p-demo',
        name: 'Mary (demo)',
        age: 72,
        code: '1111',
        // Demo sign-in: username mary@gmail.com, password 1111 (her patient ID)
        username: 'mary@gmail.com',
        email: 'mary@gmail.com',
        pinLogin: true,
        notes: 'Uses a walking stick. Keep squats shallow.',
        program: [
          { id: uid(), exerciseId: 'squat', sets: 2, reps: 8, target: 115, video: 'https://youtu.be/A8_Zwr3SIac' },
          { id: uid(), exerciseId: 'sitToStand', sets: 2, reps: 10, target: 160 },
        ],
      },
    ],
    sessions: [],
    appointments: [
      {
        id: uid(),
        userId: 'u-demo',
        practitionerId: 'p-demo',
        date: ymd(addDays(new Date(), 4)),
        time: '10:00',
        place: 'Clinic, room 2',
        note: 'Review squat progress',
      },
    ],
  };
}

// Fill in fields added in later versions so older saved data keeps working.
function migrate(data) {
  data.appointments ??= [];
  for (const u of data.users) {
    u.phone ??= '';
    u.practitionerId ??= null;
    u.username ??= '';
    u.email ??= '';
    if (u.id === 'u-demo' && u.username === 'mary' && u.salt === 'demo-salt') {
      // The first demo sign-in (mary / mary1234) moves to the same rule as everyone else.
      Object.assign(u, { username: '', salt: undefined, passHash: undefined });
    }
    for (const it of u.program) {
      it.days ??= [...ALL_DAYS];
      it.level ??= 'standard';
      it.startDate ??= '';
      it.endDate ??= '';
      it.custom ??= null;
    }
  }
  // Once: every patient made before username sign-in gets a login of
  // <name>@gmail.com with their 4-digit patient ID as the password.
  if (!data.pinLoginsGiven) {
    const taken = new Set(data.users.map((u) => u.username).filter(Boolean));
    for (const u of data.users) {
      if (u.username || !u.code) continue;
      u.username = legacyUsername(u.name, u.code, taken);
      taken.add(u.username);
      if (!u.email) u.email = u.username;
      u.pinLogin = true;
    }
    data.pinLoginsGiven = true;
  }
  return data;
}

const byWhen = (a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);

let db = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch {
    /* fall through to seed */
  }
  return migrate(seed());
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* storage full or blocked; keep working in memory */
  }
}
save();

// Ages 1-100; anything else is left blank.
export const cleanAge = (v) => {
  const n = Math.round(Number(v));
  return n >= 1 ? Math.min(100, n) : null;
};

export const store = {
  // Practitioners
  findPractitioner(name, pin) {
    const n = name.trim().toLowerCase();
    return db.practitioners.find((p) => p.name.toLowerCase() === n && p.pin === pin) ?? null;
  },
  addPractitioner(name, pin) {
    const p = { id: uid(), name: name.trim(), pin };
    db.practitioners.push(p);
    save();
    return p;
  },
  practitioner(id) {
    return db.practitioners.find((p) => p.id === id) ?? null;
  },
  // Practitioners edit their own profile. Returns an error message or null.
  updatePractitioner(id, changes) {
    const p = this.practitioner(id);
    if (!p) return 'Account not found.';
    const name = (changes.name ?? p.name).trim();
    const pin = changes.pin || p.pin;
    if (!name) return 'Please enter your name.';
    if (changes.pin != null && changes.pin !== '' && !/^\d{4,8}$/.test(changes.pin)) return 'The PIN must be 4 to 8 digits.';
    const clash = db.practitioners.some((o) => o.id !== id && o.name.toLowerCase() === name.toLowerCase() && o.pin === pin);
    if (clash) return 'Another account already uses that name and PIN. Choose a different PIN.';
    Object.assign(p, changes, { name, pin });
    save();
    return null;
  },

  // Users
  usersOf(practitionerId) {
    return db.users.filter((u) => u.practitionerId === practitionerId);
  },
  user(id) {
    return db.users.find((u) => u.id === id) ?? null;
  },
  userByCode(code) {
    return db.users.find((u) => u.code === code.trim()) ?? null;
  },
  addUser(practitionerId, { name, age, notes, phone }) {
    const code = newPatientId(db.users.map((u) => u.code));
    const u = { id: uid(), practitionerId, name: name.trim(), age: cleanAge(age), phone: phone ?? '', notes: notes ?? '', code, program: [] };
    db.users.push(u);
    save();
    return u;
  },

  // Patient accounts. Patients choose a username and password; the 4-digit
  // patient ID (u.code) is what practitioners use to find and add them.
  userByUsername(username) {
    const n = cleanUsername(username);
    return n ? db.users.find((u) => u.username === n) ?? null : null;
  },
  userByAuth(authUid) {
    return db.users.find((u) => authUid && u.authUid === authUid) ?? null;
  },
  // Local check before creating an account. Returns an error message or null.
  // A patient ID from the practitioner must exist here and not have an account yet.
  signupProblem({ username, email, patientId }) {
    if (this.userByUsername(username)) return MSG.taken;
    const e = cleanEmail(email);
    if (e && db.users.some((u) => u.email === e)) return MSG.emailTaken;
    if (patientId) {
      const u = this.userByCode(patientId);
      if (!u) return MSG.idUnknown;
      if (u.username && !u.pinLogin) return MSG.idClaimed;
    }
    return null;
  },
  // Creates the patient's account, or adds it to the record their practitioner
  // already made when they give that patient ID. Pass password for accounts on
  // this phone only, or authUid (and optionally code) for online accounts.
  async createAccount({ name, age, username, email, password, patientId, authUid, code }) {
    const problem = this.signupProblem({ username, email, patientId });
    if (problem) return { error: problem };
    const account = { username: cleanUsername(username), email: cleanEmail(email), pinLogin: false };
    if (authUid) account.authUid = authUid;
    else {
      account.salt = newSalt();
      account.passHash = await hashPassword(password, account.salt);
    }
    let u = patientId ? this.userByCode(patientId) : null;
    if (u) Object.assign(u, account);
    else {
      u = {
        id: uid(), practitionerId: null, name: String(name).trim(), age: cleanAge(age), phone: '', notes: '',
        code: code || newPatientId(db.users.map((x) => x.code)), program: [], ...account,
      };
      db.users.push(u);
    }
    save();
    return { user: u };
  },
  // Accounts on this phone only. Returns the patient, or null.
  async checkPassword(username, password) {
    const u = this.userByUsername(username);
    if (!u) return null;
    if (!u.passHash) return u.pinLogin && String(password).trim() === u.code ? u : null;
    return (await hashPassword(password, u.salt)) === u.passHash ? u : null;
  },
  // Online accounts: the patient's record on this phone, made from their
  // online profile the first time they sign in here.
  ensureOnlineUser(authUid, profile) {
    const sameId = profile.code ? this.userByCode(profile.code) : null;
    let u = this.userByAuth(authUid) ?? (sameId && !sameId.username ? sameId : null);
    if (!u) {
      u = { id: uid(), practitionerId: null, name: profile.name ?? '', age: null, phone: '', notes: '', code: profile.code, program: [] };
      db.users.push(u);
    }
    Object.assign(u, { authUid, username: profile.username ?? u.username, email: profile.email ?? u.email });
    save();
    return u;
  },
  // Practitioner sets a new password for a patient whose account is on this phone.
  async setPassword(userId, password) {
    const u = this.user(userId);
    if (!u?.username || u.authUid) return;
    u.pinLogin = false;
    u.salt = newSalt();
    u.passHash = await hashPassword(password, u.salt);
    save();
  },
  // Practitioner adds an existing patient by their 4-digit ID.
  // Returns { user } or { error }.
  linkPatient(practitionerId, code) {
    const u = this.userByCode(code);
    if (!u) return { error: 'No patient has that ID on this phone. Check the number with the patient.' };
    if (u.practitionerId === practitionerId) return { error: `${u.name} is already one of your patients.` };
    if (u.practitionerId) return { error: `${u.name} is already with another practitioner.` };
    u.practitionerId = practitionerId;
    save();
    return { user: u };
  },
  // Practitioner adds a patient they found online (another phone).
  addOnlinePatient(practitionerId, authUid, profile) {
    const u = this.ensureOnlineUser(authUid, profile);
    if (u.practitionerId && u.practitionerId !== practitionerId) return { error: `${u.name} is already with another practitioner.` };
    u.practitionerId = practitionerId;
    save();
    return { user: u };
  },
  updateUser(id, changes) {
    const u = this.user(id);
    if (!u) return;
    Object.assign(u, changes);
    save();
  },
  deleteUser(id) {
    db.users = db.users.filter((u) => u.id !== id);
    db.sessions = db.sessions.filter((s) => s.userId !== id);
    db.appointments = db.appointments.filter((a) => a.userId !== id);
    save();
  },
  newProgramItem(exerciseId, target) {
    return { id: uid(), exerciseId, sets: 2, reps: 8, target, level: 'standard', days: [...ALL_DAYS], startDate: ymd(), endDate: '' };
  },

  // Exercise sessions
  addSession(session) {
    const s = { id: uid(), date: new Date().toISOString(), ...session };
    db.sessions.push(s);
    save();
    return s;
  },
  // Adds the after-workout check (pain, effort) or "felt unwell" details.
  updateSession(id, changes) {
    const s = db.sessions.find((x) => x.id === id);
    if (!s) return null;
    Object.assign(s, changes);
    save();
    return s;
  },
  sessionsOf(userId) {
    return db.sessions.filter((s) => s.userId === userId).sort((a, b) => b.date.localeCompare(a.date));
  },

  // Check-up appointments, soonest first
  addAppointment(appt) {
    const a = { id: uid(), ...appt };
    db.appointments.push(a);
    save();
    return a;
  },
  deleteAppointment(id) {
    db.appointments = db.appointments.filter((a) => a.id !== id);
    save();
  },
  appointmentsOf(userId) {
    return db.appointments.filter((a) => a.userId === userId).sort(byWhen);
  },
  appointmentsFor(practitionerId) {
    return db.appointments.filter((a) => a.practitionerId === practitionerId).sort(byWhen);
  },

  // Who is signed in on this device
  get current() {
    try {
      return JSON.parse(sessionStorage.getItem(KEY + '.who')) ?? null;
    } catch {
      return null;
    }
  },
  set current(who) {
    try {
      if (who) sessionStorage.setItem(KEY + '.who', JSON.stringify(who));
      else sessionStorage.removeItem(KEY + '.who');
    } catch {
      /* ignore */
    }
  },

  resetDemo() {
    db = seed();
    save();
  },
};
