// The app's records, kept in the browser's localStorage. With online
// accounts on (js/firebase-config.js), js/sync.js copies the records of the
// signed-in practitioner or patient to and from Firestore, so this is also
// the copy the app shows straight away and works from offline.

const KEY = 'exerciseApp.v1';

import { ALL_DAYS, ymd, addDays } from './schedule.js?v=20261213hist';
import { t } from './i18n.js?v=20261213hist';
import { demoGroup, demoHistory } from './demo.js?v=20261213hist';
import { MSG, cleanUsername, cleanEmail, newPatientId, newSalt, hashPassword, legacyUsername } from './accounts.js?v=20261213hist';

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
  // Every patient gets a login of <name>@gmail.com with their 4-digit patient
  // ID as the password, unless they chose their own (Bobby's rule). This also
  // fills in patients added before the rule, and patients that arrive from
  // another phone without a password here.
  giveIdLogins(data.users);
  return data;
}

function giveIdLogins(users) {
  const taken = new Set(users.map((u) => u.username).filter(Boolean));
  for (const u of users) {
    if (u.authUid || u.passHash || !u.code) continue;
    if (!u.username) {
      u.username = legacyUsername(u.name, u.code, taken);
      taken.add(u.username);
      if (!u.email) u.email = u.username;
    }
    u.pinLogin = true;
  }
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

const listeners = new Set();
function write() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    /* storage full or blocked; keep working in memory */
  }
}
// Every change made on this phone; sync.js listens so it can send it online.
function save() {
  write();
  for (const fn of listeners) fn();
}
write();

// Ages 1-100; anything else is left blank.
export const cleanAge = (v) => {
  const n = Math.round(Number(v));
  return n >= 1 ? Math.min(100, n) : null;
};

export const store = {
  // Practitioners
  findPractitioner(name, pin) {
    const n = name.trim().toLowerCase();
    return db.practitioners.find((p) => !p.online && p.name.toLowerCase() === n && p.pin === pin) ?? null;
  },
  // Online practitioner account (id = their Firebase authUid).
  ensureOnlinePractitioner(authUid, profile = {}) {
    let p = this.practitioner(authUid);
    if (!p) {
      p = { id: authUid, name: profile.name ?? '', online: true };
      db.practitioners.push(p);
    }
    Object.assign(p, profile, { online: true });
    save();
    return p;
  },
  // Accounts made on this phone before online accounts, with patients that
  // can be moved to an online account.
  // The demo account counts only once it has patients other than the demo one.
  // "Not now" (p.moveLater) hides the offer after sign-in, not on the Profile page.
  movablePractitioners({ askAfterSignIn = false } = {}) {
    return db.practitioners.filter((p) => !p.online && !p.moved && !(askAfterSignIn && p.moveLater)
      && db.users.some((u) => u.practitionerId === p.id && !u.id.startsWith('u-demo')));
  },
  moveLater() {
    for (const p of this.movablePractitioners()) p.moveLater = true;
    save();
  },
  // Moves the patients and check-ups of the phone account (name + PIN) to
  // the online practitioner `toId`. Returns { count } or { error }.
  movePatients(toId, name, pin) {
    const from = this.findPractitioner(name, pin);
    if (!from) return { error: t('Name or PIN is not right.') };
    const to = this.practitioner(toId);
    const users = db.users.filter((u) => u.practitionerId === from.id);
    for (const u of users) {
      u.practitionerId = toId;
      // The demo patient has the same id on every phone; give it its own one
      // online, unless it is already online under this id (its own account).
      if (u.id.startsWith('u-demo') && !u.authUid) {
        const id = uid() + uid();
        for (const x of [...db.sessions, ...db.appointments]) if (x.userId === u.id) x.userId = id;
        u.id = id;
      }
    }
    for (const a of db.appointments) if (a.practitionerId === from.id) a.practitionerId = toId;
    for (const k of ['photo', 'role', 'clinic', 'phone']) if (from[k] && !to[k]) to[k] = from[k];
    from.moved = toId;
    save();
    return { count: users.length };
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
    if (!p) return t('Account not found.');
    const name = (changes.name ?? p.name).trim();
    const pin = changes.pin || p.pin;
    if (!name) return t('Please enter your name.');
    if (changes.pin != null && changes.pin !== '' && !/^\d{4,8}$/.test(changes.pin)) return t('The PIN must be 4 to 8 digits.');
    const clash = db.practitioners.some((o) => o.id !== id && o.name.toLowerCase() === name.toLowerCase() && o.pin === pin);
    if (clash) return t('Another account already uses that name and PIN. Choose a different PIN.');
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
    giveIdLogins(db.users);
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
    // The record being claimed (practitioner-made, with an ID login) doesn't count.
    const claimed = patientId ? this.userByCode(patientId) : null;
    const other = (u) => u !== claimed;
    const byName = this.userByUsername(username);
    if (byName && other(byName)) return MSG.taken;
    const e = cleanEmail(email);
    if (e && db.users.some((u) => u.email === e && other(u))) return MSG.emailTaken;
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
    giveIdLogins(db.users); // in case a patient was added since the app opened
    const u = this.userByUsername(username) ?? this.idLoginMatch(username, password);
    if (!u) return null;
    if (!u.passHash) return u.pinLogin && String(password).trim() === u.code ? u : null;
    return (await hashPassword(password, u.salt)) === u.passHash ? u : null;
  },
  // Patients with an ID login: also accept the first name or full name, with or
  // without @gmail.com, in any case and with spaces ("Kein", "kein somchai@gmail.com").
  idLoginMatch(typed, password) {
    const code = String(password ?? '').trim();
    const t = String(typed ?? '').trim().toLowerCase().replace(/@gmail\.com$/, '').replace(/[^a-z0-9]/g, '');
    if (!t || !/^\d{4}$/.test(code)) return null;
    const keys = (u) => {
      const words = String(u.name ?? '').toLowerCase().replace(/\(.*?\)/g, '').split(/\s+/).map((w) => w.replace(/[^a-z0-9]/g, '')).filter(Boolean);
      return [words.join(''), words[0], String(u.username).toLowerCase().replace(/@gmail\.com$/, '').replace(/[^a-z0-9]/g, '')];
    };
    return db.users.find((u) => u.pinLogin && !u.passHash && u.code === code && keys(u).includes(t)) ?? null;
  },
  // True if another patient already signs in with this email or uses it.
  emailInUse(email, exceptId) {
    const e = cleanEmail(email);
    return db.users.some((u) => u.id !== exceptId && (u.username === e || u.email === e));
  },
  // A patient changes the email they sign in with (their username).
  // Patients who sign in with their email (no username of their own) keep
  // signing in with the new one.
  signInFields(u, email) {
    const e = cleanEmail(email);
    const own = u.username && !u.username.includes('@');
    return { email: e, username: own ? u.username : e };
  },
  setSignInEmail(userId, email) {
    const u = this.user(userId);
    if (u) this.updateUser(userId, this.signInFields(u, email));
  },
  // A patient sets up or changes their username.
  setUsername(userId, name) {
    this.updateUser(userId, { username: cleanUsername(name) });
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
    if (!u) return { error: t('No patient has that ID on this phone. Check the number with the patient.') };
    if (u.practitionerId === practitionerId) return { error: t('{name} is already one of your patients.', { name: u.name }) };
    if (u.practitionerId) return { error: t('{name} is already with another practitioner.', { name: u.name }) };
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

  // For sync.js: the raw records, a change listener, and saving changes
  // that came from online without sending them back.
  raw() {
    return db;
  },
  onSave(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  saveQuiet() {
    write();
  },

  // Demo patients (js/demo.js): made-up people with two months of workouts,
  // marked demo: true so they can be removed again. Returns how many were added.
  demoPatientsOf(practitionerId) {
    return this.usersOf(practitionerId).filter((u) => u.demo);
  },
  addDemoPatients(practitionerId, group) {
    if (this.demoPatientsOf(practitionerId).some((u) => u.demoGroup === group)) return 0;
    const made = demoGroup(group, {
      practitionerId,
      newId: () => uid() + uid(),
      newCode: (taken) => newPatientId([...db.users.map((u) => u.code), ...taken]),
    });
    // Sign-in: <first name>@gmail.com (full name if taken), as Bobby asked.
    const taken = new Set(db.users.flatMap((u) => [u.username, u.email]).filter(Boolean));
    for (const u of made.users) {
      const words = u.name.toLowerCase().split(/\s+/);
      const email = [`${words[0]}@gmail.com`, `${words.join('')}@gmail.com`, `${words.join('')}${u.code}@gmail.com`].find((e) => !taken.has(e));
      taken.add(email);
      Object.assign(u, { username: email, email });
    }
    db.users.push(...made.users);
    db.sessions.push(...made.sessions);
    db.appointments.push(...made.appointments);
    giveIdLogins(db.users);
    save();
    return made.users;
  },
  // Made-up workouts (demo: true) for this practitioner's real patients that
  // have none yet. Returns how many patients got a history.
  realWithoutHistory(practitionerId) {
    const have = new Set(db.sessions.filter((s) => s.demo).map((s) => s.userId));
    return this.usersOf(practitionerId).filter((u) => !u.demo && !have.has(u.id));
  },
  addDemoHistory(practitionerId) {
    const users = this.realWithoutHistory(practitionerId);
    if (!users.length) return 0;
    const { plans, sessions } = demoHistory(users, { newId: () => uid() + uid(), sessions: db.sessions });
    for (const u of users) u.program = plans[u.id];
    db.sessions.push(...sessions);
    save();
    return users.length;
  },
  // Removes this practitioner's demo patients with their workouts and check-ups.
  removeDemoPatients(practitionerId) {
    const ids = new Set(this.demoPatientsOf(practitionerId).map((u) => u.id));
    db.users = db.users.filter((u) => !ids.has(u.id));
    db.sessions = db.sessions.filter((s) => !ids.has(s.userId));
    db.appointments = db.appointments.filter((a) => !ids.has(a.userId));
    save();
    return ids.size;
  },

  resetDemo() {
    db = seed();
    save();
  },
};
