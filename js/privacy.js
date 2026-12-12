// Privacy notice and consent (Thailand's Personal Data Protection Act, PDPA).
//
// MoveWell keeps health information (workouts, joint angles, pain and effort,
// "I feel unwell" reports) and photos, which the PDPA treats as sensitive
// personal data: people must agree to it explicitly. Everyone ticks a box
// when they create an account, and people who never agreed (or agreed to an
// older version of the notice) are asked once when they next open the app.
//
// The agreement is kept on the person's record as
//   consent: { v: PRIVACY_VERSION, at: ISO time, lang: 'en' | 'th' }
// and goes online with the rest of the record. Withdrawing adds `withdrawn`.
//
// The notice is written in both languages side by side here, so a lawyer or
// the hospital's data protection officer can review it in one place. Change
// PRIVACY_VERSION whenever the meaning changes, so everyone is asked again.

import { lang } from './i18n.js?v=20261212photocrop';

export const PRIVACY_VERSION = 1;
export const PRIVACY_DATE = '2026-12-12';

// KKB Corporation, who runs MoveWell (the data controller). Also shown on the
// practitioner Profile and under the start and sign-in screens.
export const COMPANY = {
  name: 'KKB Corporation', founders: 'Kein, Kan & Bobby',
  place: 'KCMH · Chula Hospital', city: 'King Chulalongkorn Memorial Hospital, Bangkok',
  map: 'https://www.google.com/maps/search/?api=1&query=King+Chulalongkorn+Memorial+Hospital+Bangkok',
  tel: '0631641638', telShow: '063 164 1638', mail: 'KKBcorp@gmail.com',
};

export const hasConsent = (who) => Boolean(who?.consent && who.consent.v >= PRIVACY_VERSION && !who.consent.withdrawn);
export const consentRecord = (now = new Date()) => ({ v: PRIVACY_VERSION, at: now.toISOString(), lang });
export const withdrawnRecord = (old, now = new Date()) => ({ ...(old ?? { v: PRIVACY_VERSION }), withdrawn: now.toISOString() });

// A pre-filled email to KKB for requests about someone's information.
export const requestMailto = (name = '') => `mailto:${COMPANY.mail}?subject=${encodeURIComponent('MoveWell privacy request')}`
  + `&body=${encodeURIComponent(`Name: ${name}\nRequest (see, copy, correct, delete, withdraw consent): \n`)}`;

// The short version shown next to the tick box.
const SUMMARY = {
  en: [
    'We save your exercise plan, workouts, joint angles, pain and effort scores, "I feel unwell" reports and your photo.',
    'The camera picture stays on your phone. We never record or send video.',
    'Only you, your practitioner and KKB Corporation (to run the app) can see your information. We never sell it.',
    'You can ask to see, correct or delete it, or withdraw consent, at any time.',
  ],
  th: [
    'เราบันทึกแผนการออกกำลังกาย ผลการออกกำลังกาย มุมข้อต่อ คะแนนความเจ็บปวดและความเหนื่อย รายงาน "รู้สึกไม่สบาย" และรูปภาพของคุณ',
    'ภาพจากกล้องอยู่ในมือถือของคุณเท่านั้น เราไม่บันทึกหรือส่งวิดีโอ',
    'มีเพียงคุณ ผู้ดูแลของคุณ และบริษัท KKB (เพื่อดูแลระบบ) ที่เห็นข้อมูลของคุณ เราไม่ขายข้อมูล',
    'คุณขอดู แก้ไข หรือลบข้อมูล หรือถอนความยินยอมได้ทุกเมื่อ',
  ],
};
export const summary = () => SUMMARY[lang] ?? SUMMARY.en;

// The full notice: [heading, paragraphs] per section.
const NOTICE = {
  en: [
    ['Who we are', [
      `${COMPANY.name} runs MoveWell and is responsible for your personal information (the "data controller" under Thailand's Personal Data Protection Act B.E. 2562, "PDPA").`,
      `${COMPANY.place}, ${COMPANY.city}. Phone ${COMPANY.telShow}. Email ${COMPANY.mail}.`,
    ]],
    ['What we collect', [
      'Account details: your name, age, username, sign-in email and patient ID. Your password is kept scrambled; we cannot read it.',
      'Health information: the exercise plan your practitioner gives you, your workouts, repetitions, joint angles measured during exercise, pain and effort scores, and reports that you felt unwell and why.',
      'Your photo, if you or your practitioner add one, and check-up appointments and notes your practitioner writes.',
      'For practitioners: name, role, clinic, phone, email and photo.',
    ]],
    ['The camera', [
      'The camera picture is analysed on your phone only, to find the position of your joints. We do not record, save or send any video or picture from the camera. Only the measured angles and repetition counts are saved.',
    ]],
    ['Why we use it', [
      'To show your exercise plan, count your repetitions and coach you; so your practitioner can follow your progress and keep you safe; and so your account works on any phone.',
      'We use your health information only with your explicit consent. We do not sell your information or use it for advertising.',
    ]],
    ['Who can see it', [
      'You, and the health practitioner you are linked to. KKB Corporation staff only when needed to run or fix the service.',
      'Google Firebase stores the information for us as our service provider and may not use it for anything else. We share information with others only if a law requires it.',
    ]],
    ['Where it is kept', [
      'On your phone, and online in Google Firebase. Exercise and health records are kept in Bangkok, Thailand. Sign-in accounts (email and password) are kept by Firebase Authentication, which may store them outside Thailand under Google\'s data protection terms.',
    ]],
    ['How long we keep it', [
      'While your account is open. If you ask us to delete your account, we delete your information within 30 days, unless a law requires us to keep it longer.',
    ]],
    ['Your consent', [
      'You can withdraw consent at any time in Profile > Privacy, or by contacting us. Information used before you withdrew stays lawful, but we stop collecting new health information, and you will not be able to use the exercise tracking.',
      'If you are under 20, a parent or guardian must agree for you.',
    ]],
    ['Your rights', [
      'You can ask to see or get a copy of your information, correct it, delete it, object to or limit how we use it, or move it to another service. Contact us by phone or email; we answer within 30 days.',
      'You can also complain to the Personal Data Protection Committee (PDPC) of Thailand.',
    ]],
    ['Changes', [
      'If we change this notice in a way that matters, we will show it to you in the app and ask you again.',
    ]],
  ],
  th: [
    ['เราคือใคร', [
      `${COMPANY.name} เป็นผู้ให้บริการ MoveWell และเป็น "ผู้ควบคุมข้อมูลส่วนบุคคล" ของคุณตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)`,
      `โรงพยาบาลจุฬาลงกรณ์ สภากาชาดไทย กรุงเทพฯ โทร ${COMPANY.telShow} อีเมล ${COMPANY.mail}`,
    ]],
    ['ข้อมูลที่เราเก็บ', [
      'ข้อมูลบัญชี: ชื่อ อายุ ชื่อผู้ใช้ อีเมลสำหรับเข้าสู่ระบบ และรหัสผู้ป่วย รหัสผ่านของคุณถูกเข้ารหัสไว้ เราอ่านไม่ได้',
      'ข้อมูลสุขภาพ: แผนการออกกำลังกายที่ผู้ดูแลกำหนด ผลการออกกำลังกาย จำนวนครั้ง มุมข้อต่อที่วัดได้ระหว่างออกกำลังกาย คะแนนความเจ็บปวดและความเหนื่อย และรายงานเมื่อคุณรู้สึกไม่สบายพร้อมเหตุผล',
      'รูปภาพของคุณ หากคุณหรือผู้ดูแลเพิ่มไว้ รวมถึงนัดตรวจและบันทึกที่ผู้ดูแลเขียน',
      'สำหรับผู้ดูแล: ชื่อ ตำแหน่ง คลินิก เบอร์โทร อีเมล และรูปภาพ',
    ]],
    ['กล้อง', [
      'ภาพจากกล้องถูกประมวลผลในมือถือของคุณเท่านั้น เพื่อหาตำแหน่งข้อต่อ เราไม่บันทึก ไม่เก็บ และไม่ส่งวิดีโอหรือภาพใดๆ จากกล้อง เราบันทึกเฉพาะมุมที่วัดได้และจำนวนครั้งเท่านั้น',
    ]],
    ['เราใช้ข้อมูลเพื่ออะไร', [
      'เพื่อแสดงแผนการออกกำลังกาย นับจำนวนครั้ง และแนะนำคุณ เพื่อให้ผู้ดูแลติดตามความคืบหน้าและดูแลความปลอดภัยของคุณ และเพื่อให้ใช้บัญชีได้จากทุกเครื่อง',
      'เราใช้ข้อมูลสุขภาพของคุณเมื่อได้รับความยินยอมโดยชัดแจ้งเท่านั้น เราไม่ขายข้อมูลและไม่ใช้เพื่อการโฆษณา',
    ]],
    ['ใครเห็นข้อมูลได้บ้าง', [
      'คุณ และผู้ดูแลสุขภาพที่เชื่อมกับคุณ เจ้าหน้าที่บริษัท KKB เห็นได้เฉพาะเมื่อจำเป็นต้องดูแลหรือแก้ไขระบบ',
      'Google Firebase เก็บข้อมูลแทนเราในฐานะผู้ให้บริการ และนำไปใช้เพื่อการอื่นไม่ได้ เราจะเปิดเผยข้อมูลแก่ผู้อื่นเฉพาะเมื่อกฎหมายกำหนดเท่านั้น',
    ]],
    ['ข้อมูลเก็บไว้ที่ไหน', [
      'ในมือถือของคุณ และออนไลน์ใน Google Firebase ข้อมูลการออกกำลังกายและสุขภาพเก็บไว้ที่กรุงเทพฯ ประเทศไทย บัญชีเข้าสู่ระบบ (อีเมลและรหัสผ่าน) เก็บโดย Firebase Authentication ซึ่งอาจเก็บไว้นอกประเทศไทยภายใต้ข้อกำหนดการคุ้มครองข้อมูลของ Google',
    ]],
    ['เราเก็บข้อมูลนานเท่าไร', [
      'ตลอดเวลาที่บัญชีของคุณยังเปิดอยู่ หากคุณขอให้ลบบัญชี เราจะลบข้อมูลภายใน 30 วัน เว้นแต่กฎหมายกำหนดให้เก็บนานกว่านั้น',
    ]],
    ['ความยินยอมของคุณ', [
      'คุณถอนความยินยอมได้ทุกเมื่อที่ โปรไฟล์ > ความเป็นส่วนตัว หรือติดต่อเรา ข้อมูลที่ใช้ก่อนถอนความยินยอมยังถือว่าชอบด้วยกฎหมาย แต่เราจะหยุดเก็บข้อมูลสุขภาพใหม่ และคุณจะใช้การติดตามการออกกำลังกายไม่ได้',
      'หากคุณอายุต่ำกว่า 20 ปี ต้องให้บิดามารดาหรือผู้ปกครองยินยอมแทน',
    ]],
    ['สิทธิของคุณ', [
      'คุณขอดูหรือขอสำเนาข้อมูล แก้ไข ลบ คัดค้านหรือจำกัดการใช้ข้อมูล หรือขอโอนข้อมูลไปยังบริการอื่นได้ ติดต่อเราทางโทรศัพท์หรืออีเมล เราจะตอบภายใน 30 วัน',
      'คุณยังร้องเรียนต่อคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล (สคส.) ได้',
    ]],
    ['การเปลี่ยนแปลง', [
      'หากเราเปลี่ยนแปลงประกาศนี้ในเรื่องสำคัญ เราจะแสดงในแอปและขอความยินยอมจากคุณอีกครั้ง',
    ]],
  ],
};
export const notice = () => NOTICE[lang] ?? NOTICE.en;
