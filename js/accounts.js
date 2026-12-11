// Patient account rules: usernames, passwords, emails and the 4-digit
// patient ID. Pure functions so they can be tested in Node.

export const USERNAME_RULE = /^[a-z0-9._]{3,20}$/;
export const MIN_PASSWORD = 6;

// Usernames are not case sensitive: "Mary" and "mary" are the same person.
export const cleanUsername = (v) => String(v ?? '').trim().toLowerCase();
export const cleanEmail = (v) => String(v ?? '').trim().toLowerCase();
export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail(v));
export const isPatientId = (v) => /^\d{4}$/.test(String(v ?? '').trim());

// Messages are shown in English and Thai, since many patients read Thai.
export const MSG = {
  name: 'Please enter your name. · กรุณาใส่ชื่อ',
  username: 'Username: 3 to 20 letters or numbers (a-z, 0-9, dot or _). · ชื่อผู้ใช้ 3-20 ตัวอักษรภาษาอังกฤษหรือตัวเลข',
  email: 'Please enter a valid email, such as name@gmail.com. · กรุณาใส่อีเมลให้ถูกต้อง',
  password: `Password needs at least ${MIN_PASSWORD} characters. · รหัสผ่านอย่างน้อย ${MIN_PASSWORD} ตัว`,
  confirm: 'The two passwords do not match. · รหัสผ่านทั้งสองช่องไม่ตรงกัน',
  patientId: 'Patient ID is 4 digits. · รหัสผู้ป่วยมี 4 หลัก',
  taken: 'That username is already used. Please choose another. · ชื่อผู้ใช้นี้มีคนใช้แล้ว',
  emailTaken: 'That email already has an account. Try "Forgot password". · อีเมลนี้มีบัญชีแล้ว',
  idUnknown: 'That patient ID was not found. Check it with your practitioner. · ไม่พบรหัสผู้ป่วยนี้',
  idClaimed: 'That patient ID already has an account. Please sign in. · รหัสผู้ป่วยนี้มีบัญชีแล้ว',
  wrong: 'Username or password is not right. · ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',
  // Name + patient ID login not found online: usually the practitioner hasn't moved their patients online yet.
  idNotOnline: 'Name or patient ID is not right, or your practitioner has not put your account online yet. Ask them to sign in to MoveWell and tap "Bring your patients online". · ชื่อหรือรหัสผู้ป่วยไม่ถูกต้อง หรือผู้ดูแลยังไม่ได้นำบัญชีของคุณขึ้นออนไลน์',
  sameEmail: 'That is already your sign-in email. · นี่คืออีเมลที่คุณใช้อยู่แล้ว',
  relogin: 'Please sign out and sign in again, then try once more. · กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่ แล้วลองอีกครั้ง',
  offline: 'Could not reach the internet. Please try again. · ไม่สามารถเชื่อมต่ออินเทอร์เน็ต',
};

// Returns the first problem with a sign-up form, or null if it is fine.
export function checkSignup({ name, username, email, password, confirm, patientId }) {
  if (!String(name ?? '').trim()) return MSG.name;
  if (!USERNAME_RULE.test(cleanUsername(username))) return MSG.username;
  if (!isEmail(email)) return MSG.email;
  if (String(password ?? '').length < MIN_PASSWORD) return MSG.password;
  if (password !== confirm) return MSG.confirm;
  if (patientId && !isPatientId(patientId)) return MSG.patientId;
  return null;
}

// A new 4-digit ID that is not in `taken` (a Set or array of IDs).
export function newPatientId(taken = [], rnd = Math.random) {
  const used = new Set(taken);
  if (used.size >= 9000) throw new Error('No patient IDs left');
  let id;
  do id = String(Math.floor(1000 + rnd() * 9000));
  while (used.has(id));
  return id;
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const newSalt = () => hex(globalThis.crypto.getRandomValues(new Uint8Array(16)));

// Salted SHA-256, so passwords are never kept as plain text on the phone.
// (Accounts on this phone only; online accounts are checked by the server.)
export async function hashPassword(password, salt) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  return hex(await globalThis.crypto.subtle.digest('SHA-256', data));
}

// Patients who existed before username sign-in get "<name>@gmail.com" as
// their username and their 4-digit patient ID as password (Bobby's choice).
// Name letters other than a-z and 0-9 are dropped; if that leaves nothing,
// or the username is taken, the patient ID is added ("bobby1111@gmail.com").
export function legacyUsername(name, code, taken = new Set()) {
  const base = String(name ?? '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
  let u = `${base || 'patient' + code}@gmail.com`;
  if (taken.has(u)) u = `${base}${code}@gmail.com`;
  for (let i = 2; taken.has(u); i++) u = `${base}${code}-${i}@gmail.com`;
  return u;
}
