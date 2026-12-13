import { EXERCISES, exerciseName, measure, formChecks, STRICTNESS, customFields, countingRules, Smoother, RepCounter, itemTarget, isPersonalTarget } from './exercises.js?v=20261213hist';
import { mountCalendar } from './calendar.js?v=20261213hist';
import { parseVideo, videoEmbed } from './video.js?v=20261213hist';
import { ALL_DAYS, ymd, addDays, isScheduled, itemsOn, scheduleText } from './schedule.js?v=20261213hist';
import { store, cleanAge } from './store.js?v=20261213hist';
import { checkSignup, MIN_PASSWORD, isPatientId } from './accounts.js?v=20261213hist';
import {
  online as authOnline, signUp, signIn, sendReset, signOut, maskEmail, moveAccountOnline,
  proSignUp, proSignIn, proSendReset, linkOnlinePatient, resumeSync, changeSignInEmail,
} from './auth.js?v=20261213hist';
import { onRemoteChange, syncStatus, flushSync, setDemoPassword } from './sync.js?v=20261213hist';
import { PRIVACY_VERSION, PRIVACY_DATE, COMPANY, hasConsent, consentRecord, withdrawnRecord, requestMailto, summary as privacySummary, notice as privacyNotice } from './privacy.js?v=20261213hist';
import { Voice } from './voice.js?v=20261213hist';
import { phrase } from './phrases.js?v=20261213hist';
import { OPTIONS, OPTION_LABELS } from './settings.js?v=20261213hist';
import { haptic, chime, unlockAudio, confetti } from './fx.js?v=20261213hist';
import { loadPoseModel, startCamera, stopCamera, runDetection, drawPose, wideLensId } from './pose.js?v=20261213hist';
import { t, tn, lang, setLang, locale } from './i18n.js?v=20261213hist';
import { fitScales, zoomRange, fullRange, pickLens, zoomStops, nextStop, splitZoom, viewBox, zoomLabel, loadZoom, saveZoom, cameraZoomCaps } from './zoom.js?v=20261213hist';
import { DEMO_GROUPS } from './demo.js?v=20261213hist';
import { PAIN_HIGH, painWord, EFFORT, effortLabel, UNWELL_REASONS, reasonText, EMERGENCY_NUMBER, careFlags, streaks, reportData, cleanTime, DEFAULT_REMINDER, nextReminder, reminderIcs, TEXT_SIZES, cleanTextSize } from './care.js?v=20261213hist';

const app = document.getElementById('app');
const voice = new Voice();
const REST_SECONDS = 30;
let cleanup = null; // teardown for the screen currently shown
let redraw = null; // draws the current screen again after a language change

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const $ = (sel) => app.querySelector(sel);
const $$ = (sel) => [...app.querySelectorAll(sel)];

// Screen changes slide in like a native app: forward slides from the right,
// "Back" from the left, tab switches fade. Fixed bars are left still.
let navDir = 'fwd';
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('button, a');
  if (!b) return;
  navDir = b.id === 'back' || b.dataset.back != null ? 'back' : b.closest('.tabbar') ? 'tab' : 'fwd';
}, true);
// A light buzz on every tap, on phones that support it.
document.addEventListener('pointerdown', (e) => {
  if (e.target.closest?.('button, .btn, a, [role=button]')) haptic(8);
}, { passive: true });

// Screens that only show information can be redrawn when changes arrive
// from another phone. They set nextRefresh before calling show().
let nextRefresh = null;
let refreshView = null;
function show(html, after) {
  refreshView = nextRefresh;
  nextRefresh = null;
  if (cleanup) {
    cleanup();
    cleanup = null;
  }
  closeSheet();
  app.innerHTML = html;
  document.body.classList.toggle('in-session', !!app.querySelector('.session'));
  // Signed in: language is chosen in Profile, so the floating flag button goes away.
  document.body.classList.toggle('signed-in', Boolean(store.current));
  app.classList.remove('nav-fwd', 'nav-back', 'nav-tab');
  void app.offsetWidth; // restart the animation
  app.classList.add(`nav-${navDir}`);
  navDir = 'fwd';
  window.scrollTo(0, 0);
  after?.();
  animateTabbar();
}

// ---------- bottom sheets ----------

let sheetEl = null;
function closeSheet() {
  const el = sheetEl;
  if (!el) return;
  sheetEl = null;
  el.classList.add('closing');
  el.onclose?.();
  setTimeout(() => el.remove(), 260);
}
// Slides a card up from the bottom over the current screen.
function openSheet(html, after, { onClose } = {}) {
  closeSheet();
  const el = document.createElement('div');
  el.className = 'sheet-wrap';
  el.innerHTML = `<div class="sheet-backdrop" data-close></div>
    <section class="sheet" role="dialog" aria-modal="true"><span class="grab" aria-hidden="true"></span>${html}</section>`;
  el.onclose = onClose;
  document.body.appendChild(el);
  sheetEl = el;
  el.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closeSheet));
  after?.(el);
  return el;
}

// Sound and subtitles: None, English or Thai, each on its own.
const optionLabel = (v) => OPTION_LABELS[v].title;
const noThaiVoice = () => voice.sound === 'th' && !voice.hasVoice('th');
const soundSummary = () => (voice.sound === 'off' ? 'None · ไม่มีเสียง'
  : `${optionLabel(voice.sound)}${noThaiVoice() ? t(' (no Thai voice on this phone, speaking English)') : ''}`);
const subSummary = () => (voice.subtitles === 'off' ? 'None · ไม่มีคำบรรยาย' : optionLabel(voice.subtitles));

function coachSheet(onChange) {
  const group = (which) => `<div class="choice3" role="radiogroup" data-which="${which}">${OPTIONS.map((v) =>
    `<button role="radio" data-v="${v}" aria-checked="${voice[which] === v}" class="${voice[which] === v ? 'on' : ''}">
      ${v === 'off' ? icon(which === 'sound' ? 'mute' : 'nocap', 26) : `<span class="flag">${v === 'th' ? 'ไทย' : 'EN'}</span>`}
      <b>${OPTION_LABELS[v].title}</b><small>${OPTION_LABELS[v].sub}</small></button>`).join('')}</div>`;
  const note = () => (noThaiVoice()
    ? t("This phone has no Thai voice, so the coach speaks English. Add Thai in the phone's text-to-speech settings.")
    : voice.sound === 'off' ? t('The coach stays quiet.') : t('The coach talks you through each rep.'));
  const body = () => `
    <h2>${t('Sound &amp; subtitles')}</h2>
    <h3>${icon('volume', 22)} Sound · เสียงพูด</h3>
    ${group('sound')}
    <p class="hint">${note()}</p>
    <h3>${icon('caption', 22)} Subtitles · คำบรรยาย</h3>
    ${group('subtitles')}
    <div class="cap-preview ${voice.subtitles === 'off' ? 'off' : ''}">${esc(voice.caption('subSample') ?? t('No words on screen'))}</div>
    <button class="btn dark big wide" data-close>${t('Done')}</button>`;
  openSheet('<div id="coachBody"></div>', (el) => {
    const bind = () => {
      el.querySelector('#coachBody').innerHTML = body();
      el.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closeSheet));
      el.querySelectorAll('.choice3 button').forEach((b) => (b.onclick = () => {
        const which = b.closest('.choice3').dataset.which;
        voice.set(which, b.dataset.v);
        if (which === 'sound' && b.dataset.v !== 'off') {
          voice.unlock();
          voice.sayKey('sample', {}, { urgent: true });
        }
        bind();
        onChange?.();
      }));
    };
    bind();
  });
}

// ---------- install as an app ----------

let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  document.querySelectorAll('[data-install]').forEach((el) => (el.hidden = false));
});
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canOfferInstall = () => !isStandalone() && (installPrompt || isIOS());
async function installApp() {
  if (installPrompt) {
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
    $$('[data-install]').forEach((el) => (el.hidden = true));
    return;
  }
  openSheet(`
    <h2>${t('Add MoveWell to your Home Screen')}</h2>
    <ol class="steps">
      <li>${t('Tap the <b>Share</b> button {icon} in Safari.', { icon: icon('share', 22) })}</li>
      <li>${t('Scroll down and tap <b>Add to Home Screen</b>.')}</li>
      <li>${t('Tap <b>Add</b>. MoveWell then opens full screen, like any other app.')}</li>
    </ol>
    <button class="btn dark big wide" data-close>${t('Got it')}</button>`);
}
const installRow = () => listRow('download', t('Install the app'), t('Open MoveWell from your Home Screen'), `data-install ${canOfferInstall() ? '' : 'hidden'}`);
const bindInstall = () => $$('[data-install]').forEach((b) => (b.onclick = installApp));

// ---------- text size (this phone) ----------

const TEXT_KEY = 'movewell.textSize';
const getTextSize = () => { try { return cleanTextSize(localStorage.getItem(TEXT_KEY)); } catch { return 'normal'; } };
const applyTextSize = (v = getTextSize()) => { document.documentElement.dataset.text = v; };
applyTextSize();
const textSizeLabel = () => { const t = TEXT_SIZES.find((x) => x.id === getTextSize()); return `${t.en} · ${t.th}`; };
const textRow = () => listRow('text', 'Text size · ขนาดตัวอักษร', textSizeLabel(), 'data-textsize');
function textSizeSheet(onChange) {
  const body = () => `
    <h2>Text size · ขนาดตัวอักษร</h2>
    <div class="choice3" role="radiogroup">${TEXT_SIZES.map((t) => `
      <button role="radio" data-v="${t.id}" aria-checked="${getTextSize() === t.id}" class="${getTextSize() === t.id ? 'on' : ''}">
        <span class="aa" style="font-size:${1.1 * t.scale}rem">Aa</span><b>${t.en}</b><small>${t.th}</small></button>`).join('')}</div>
    <p class="hint">Makes words and buttons bigger on every screen. · ตัวอักษรใหญ่ขึ้นทุกหน้า</p>
    <button class="btn dark big wide" data-close>${t('Done')}</button>`;
  openSheet('<div id="textBody"></div>', (el) => {
    const bind = () => {
      el.querySelector('#textBody').innerHTML = body();
      el.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closeSheet));
      el.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => {
        try { localStorage.setItem(TEXT_KEY, b.dataset.v); } catch { /* private mode */ }
        applyTextSize();
        bind();
        onChange?.();
      }));
    };
    bind();
  });
}
const bindTextSize = () => $$('[data-textsize]').forEach((b) => (b.onclick = () => textSizeSheet(() => {
  b.querySelector('small').textContent = textSizeLabel();
})));

// ---------- daily reminders ----------

// Notifications from the app itself go off while MoveWell is open or in the
// background. The phone's calendar (an .ics file with a daily alarm) is the
// dependable way when the app is closed, and the only way on an iPhone
// that has not added MoveWell to the Home Screen.
let reminderTimer = null;
const canNotify = () => typeof Notification !== 'undefined' && 'serviceWorker' in navigator;
const reminderText = (u) => (u.reminder?.on ? t('Every day at {time}', { time: fmtTime(u.reminder.time) }) : 'Off · ปิด');
const fmtTime = (t) => new Date(`2024-01-01T${cleanTime(t)}`).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
function scheduleReminder(u) {
  clearTimeout(reminderTimer);
  reminderTimer = null;
  if (!u?.reminder?.on) return;
  const ms = nextReminder(u.reminder.time) - Date.now();
  reminderTimer = setTimeout(async () => {
    const now = store.user(u.id);
    scheduleReminder(now);
    if (!now?.reminder?.on || store.current?.id !== now.id) return;
    const todays = itemsOn(now.program, new Date());
    const done = store.sessionsOf(now.id).filter((x) => x.completed && isToday(x.date)).map((x) => x.programItemId);
    if (!todays.length || todays.every((it) => done.includes(it.id))) return;
    if (!canNotify() || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    reg.showNotification('MoveWell', {
      body: 'Time for your exercises · ถึงเวลาออกกำลังกายแล้ว',
      icon: 'icons/icon-192.png', badge: 'icons/favicon-64.png', tag: 'movewell-reminder', data: { url: './' },
    });
  }, Math.min(ms, 2 ** 31 - 1));
}
function reminderSheet(u, onChange) {
  let on = u.reminder?.on ?? true;
  let time = cleanTime(u.reminder?.time ?? DEFAULT_REMINDER);
  const status = () => {
    if (!on) return '';
    if (isIOS() && !isStandalone()) return `<p class="note warn">On iPhone, MoveWell can only send notifications after you add it to your Home Screen. Until then, add the reminder to your calendar below. · บน iPhone ต้องเพิ่มแอปไว้ที่หน้าจอโฮมก่อน</p>`;
    if (!canNotify()) return '<p class="note warn">This phone cannot show MoveWell notifications. Add the reminder to your calendar below. · ใช้ปฏิทินแทน</p>';
    if (Notification.permission === 'denied') return `<p class="note warn">${t('Notifications are turned off for MoveWell. Turn them on in your phone settings, or add the reminder to your calendar below.')}</p>`;
    return `<p class="hint">${t('MoveWell reminds you when the app is open or in the background. For a reminder every day, even when MoveWell is closed, also add it to your calendar.')}</p>`;
  };
  const body = () => `
    <h2>Daily reminder · เตือนทุกวัน</h2>
    <div class="choice2" role="radiogroup">
      <button role="radio" data-on="1" aria-checked="${on}" class="${on ? 'on' : ''}">${icon('bell', 26)}<b>On</b><small>เปิด</small></button>
      <button role="radio" data-on="0" aria-checked="${!on}" class="${on ? '' : 'on'}">${icon('close', 26)}<b>Off</b><small>ปิด</small></button>
    </div>
    <label class="time-pick" ${on ? '' : 'hidden'}>Time · เวลา<input id="remTime" type="time" value="${time}"></label>
    ${status()}
    <button class="btn dark big wide" id="remSave">Save · บันทึก</button>
    <div ${on ? '' : 'hidden'}>
      <h3>${icon('calendar', 22)} Add to my calendar · เพิ่มในปฏิทิน</h3>
      <p class="hint">Your phone's calendar will alert you every day at this time. · ปฏิทินในมือถือจะเตือนทุกวัน</p>
      ${isIOS() && !isStandalone() && installPrompt == null ? `<button class="btn ghost wide" data-install>${icon('download', 20)} ${t('Add MoveWell to Home Screen')}</button>` : ''}
      <button class="btn ghost wide" id="remIcs">${icon('calendar', 20)} ${t('Add to calendar')}</button>
    </div>
    <p class="ok" id="remOk" role="status"></p>
    <button class="btn ghost big wide" data-close>${t('Done')}</button>`;
  openSheet('<div id="remBody"></div>', (el) => {
    const q = (sel) => el.querySelector(sel);
    const bind = () => {
      q('#remBody').innerHTML = body();
      el.querySelectorAll('[data-on]').forEach((b) => (b.onclick = () => { time = cleanTime(q('#remTime').value); on = b.dataset.on === '1'; bind(); }));
      q('#remTime').onchange = (e) => { time = cleanTime(e.target.value); };
      el.querySelectorAll('[data-install]').forEach((b) => (b.onclick = installApp));
      el.querySelectorAll('#remBody [data-close]').forEach((b) => (b.onclick = closeSheet));
      q('#remIcs').onclick = () => {
        time = cleanTime(q('#remTime').value);
        const url = URL.createObjectURL(new Blob([reminderIcs(time)], { type: 'text/calendar' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: 'movewell-reminder.ics' });
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        q('#remOk').textContent = 'Open the file and tap Add to put it in your calendar. · เปิดไฟล์แล้วกดเพิ่ม';
      };
      q('#remSave').onclick = async () => {
        time = cleanTime(q('#remTime').value);
        store.updateUser(u.id, { reminder: { on, time } });
        if (on && canNotify() && Notification.permission === 'default') {
          try { await Notification.requestPermission(); } catch { /* older Safari */ }
        }
        scheduleReminder(store.user(u.id));
        onChange?.();
        bind();
        q('#remOk').textContent = on ? `Saved. Reminder every day at ${fmtTime(time)}. · บันทึกแล้ว` : 'Reminder turned off. · ปิดการเตือนแล้ว';
      };
    };
    bind();
  });
}

// ---------- visual helpers ----------

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  chart: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8"/>',
  volume: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  note: '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.2 2.2 3.8 5"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>',
  caption: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M7 15h4M13 15h4M7 11h10"/>',
  nocap: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M4 4l16 16"/>',
  share: '<path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 16V5M7 10l5-5 5 5M5 20h14"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.25 4.25 0 0 1-.5 8.5z"/>',
  shield: '<path d="M12 3 5 6v5c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>',
  lock: '<rect x="4.5" y="10" width="15" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  text: '<path d="M3 7V5h11v2M8.5 5v14M6.5 19h4M14 12v-1.5h7V12M17.5 10.5V19M16 19h3"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
  alert: '<path d="M12 3 2 20h20zM12 10v4M12 17v.5"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  pin: '<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/>',
  print: '<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  flip: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><path d="M9 13.5a3 3 0 0 1 5.2-2M15 13.5a3 3 0 0 1-5.2 2"/>',
};
const icon = (name, size = 24) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

// Simple drawings of each exercise, used on cards and the exercise page.
const FIGURES = {
  squat: `<circle cx="62" cy="22" r="11"/><path d="M60 34 50 72M57 44l34 8M50 72l32 12M82 84l-7 34h14"/>`,
  sitToStand: `<path d="M14 82h38M18 82V40M20 82v36M48 82v36" opacity=".55"/><circle cx="76" cy="20" r="11"/><path d="M76 32l-2 40M75 44l18 16M74 72l4 24-2 24h12"/>`,
  kneeExtension: `<path d="M10 84h44M14 84V40M16 84v34M50 84v34" opacity=".55"/><circle cx="30" cy="22" r="11"/><path d="M30 34v44h34l34-10M30 48l16 18"/>`,
  kneeCurl: `<path d="M16 54h20M26 54v68" opacity=".55"/><circle cx="62" cy="18" r="11"/><path d="M62 30l-2 42M61 42 34 56M60 72l-4 26v24h-10M60 72l4 26 26-10"/>`,
  hipAbduction: `<path d="M86 60h18M95 60v62" opacity=".55"/><circle cx="48" cy="18" r="11"/><path d="M48 30v40M48 40 30 64M48 40l38 20M44 70l-4 52M52 70l26 46"/>`,
  heelRaise: `<path d="M80 52h22M91 52v70" opacity=".55"/><circle cx="52" cy="16" r="11"/><path d="M52 28v44M52 40l28 12M52 72l2 26 2 16 12 8"/>`,
  marching: `<circle cx="52" cy="16" r="11"/><path d="M52 28v44M52 40 40 62M52 40l18 18M52 72l2 26v24h12M52 72h28v28"/>`,
  armRaise: `<circle cx="46" cy="30" r="11"/><path d="M46 42v42M46 48l20-34M46 48l6 28M46 84v38M46 84l-2 38"/>`,
};
// Every exercise uses Bobby's illustration (art/ex-*.webp); the line drawings stay as a fallback.
const ART = Object.fromEntries(['squat', 'sitToStand', 'kneeExtension', 'kneeCurl', 'hipAbduction', 'heelRaise', 'marching', 'armRaise'].map((k) => [k, `ex-${k}`]));
const figure = (id, cls = '') => ART[id]
  ? `<img class="figure art ${cls}" src="art/${ART[id]}.webp" alt="" aria-hidden="true">`
  : `<svg class="figure ${cls}" viewBox="0 0 110 130" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${FIGURES[id] ?? ''}</svg>`;

const PASTELS = ['orange', 'blue', 'green', 'pink', 'cyan', 'purple'];
const tint = (i) => PASTELS[i % PASTELS.length];

const initials = (n) =>
  String(n ?? '').replace(/\(.*?\)/g, '').trim().split(/\s+/).map((w) => w[0] ?? '').slice(0, 2).join('').toUpperCase() || '?';
const hue = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const avatar = (name, cls = '') =>
  `<span class="avatar ${cls}" style="--h:${hue(name)}" aria-hidden="true">${esc(initials(name))}</span>`;
// A person's photo if they have one, otherwise their initials.
const avatarOf = (person, cls = '') =>
  person?.photo
    ? `<img class="avatar photo ${cls}" src="${esc(person.photo)}" alt="">`
    : avatar(person?.name ?? '?', cls);

// Opens a chosen photo so the person can move and zoom it inside the round
// frame, then saves what is in the frame as a 256px square JPEG (small enough
// for local storage). Resolves to null when they cancel.
function photoFromFile(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      cropPhoto(img).then(resolve, reject).finally(() => URL.revokeObjectURL(img.src));
    };
    img.onerror = () => {
      URL.revokeObjectURL(img.src);
      reject(new Error(t('That file is not a picture.')));
    };
    img.src = URL.createObjectURL(file);
  });
}

const PHOTO_SIZE = 256;
const MAX_ZOOM = 4;

// Pure maths for the photo frame, kept apart so it can be tested.
// view: frame width in px; w/h: photo size; zoom: 1 = photo just fills the frame.
function cropView(view, w, h, zoom, x, y) {
  const s = (view / Math.min(w, h)) * zoom;
  const clamp = (v, size) => Math.min(0, Math.max(view - size * s, v));
  return { s, x: clamp(x, w), y: clamp(y, h) };
}

function cropPhoto(img) {
  return new Promise((resolve) => {
    const w = img.naturalWidth, h = img.naturalHeight;
    let done = false;
    const finish = (value) => { if (!done) { done = true; resolve(value); } };
    openSheet(`
      <h2>${t('Move your photo')}</h2>
      <p class="hint">${t('Drag the photo, or use the arrows, so the face sits in the circle.')}</p>
      <div class="crop-frame" id="cropFrame" tabindex="0" aria-label="${t('Photo position')}">
        <img id="cropImg" alt="" draggable="false"><span class="crop-ring" aria-hidden="true"></span>
      </div>
      <div class="crop-zoom">
        <button type="button" class="crop-btn" id="zoomOut" aria-label="${t('Zoom out')}">${icon('minus', 26)}</button>
        <input type="range" id="cropZoom" min="1" max="${MAX_ZOOM}" step="0.01" value="1" aria-label="${t('Zoom')}">
        <button type="button" class="crop-btn" id="zoomIn" aria-label="${t('Zoom in')}">${icon('plus', 26)}</button>
      </div>
      <div class="crop-pad">
        <button type="button" class="crop-btn" data-move="0,-1" style="grid-area:up" aria-label="${t('Move up')}">${icon('up', 28)}</button>
        <button type="button" class="crop-btn" data-move="-1,0" style="grid-area:left" aria-label="${t('Move left')}">${icon('left', 28)}</button>
        <button type="button" class="crop-btn reset" id="cropReset" style="grid-area:mid" aria-label="${t('Back to the middle')}">${icon('target', 26)}</button>
        <button type="button" class="crop-btn" data-move="1,0" style="grid-area:right" aria-label="${t('Move right')}">${icon('right', 28)}</button>
        <button type="button" class="crop-btn" data-move="0,1" style="grid-area:down" aria-label="${t('Move down')}">${icon('down', 28)}</button>
      </div>
      <div class="crop-actions">
        <button class="btn ghost big" data-close>${t('Cancel')}</button>
        <button class="btn dark big" id="cropUse">${icon('check', 22)} ${t('Use this photo')}</button>
      </div>
    `, (el) => {
      const frame = el.querySelector('#cropFrame');
      const pic = el.querySelector('#cropImg');
      const slider = el.querySelector('#cropZoom');
      pic.src = img.src;
      pic.style.width = `${w}px`;
      pic.style.height = `${h}px`;
      const view = () => frame.clientWidth || 260;
      let zoom = 1, x = 0, y = 0, s = 1;
      const draw = (nx, ny) => {
        ({ s, x, y } = cropView(view(), w, h, zoom, nx, ny));
        pic.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
        slider.value = zoom;
      };
      const centre = () => {
        zoom = 1;
        const s1 = view() / Math.min(w, h);
        draw((view() - w * s1) / 2, (view() - h * s1) / 2);
      };
      // Zoom while keeping the point under (px, py) in the frame still.
      const zoomTo = (z, px = view() / 2, py = view() / 2) => {
        const ix = (px - x) / s, iy = (py - y) / s;
        zoom = Math.min(MAX_ZOOM, Math.max(1, z));
        const ns = (view() / Math.min(w, h)) * zoom;
        draw(px - ix * ns, py - iy * ns);
      };
      const nudge = (dx, dy) => draw(x + dx * view() * 0.08, y + dy * view() * 0.08); // the photo moves the way the arrow points
      centre();

      // One finger drags, two fingers pinch.
      const pts = new Map();
      let last = null;
      const spread = () => {
        const [a, b] = [...pts.values()];
        return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      };
      frame.addEventListener('pointerdown', (e) => {
        frame.setPointerCapture(e.pointerId);
        pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        last = pts.size === 2 ? spread() : null;
      });
      frame.addEventListener('pointermove', (e) => {
        const p = pts.get(e.pointerId);
        if (!p) return;
        if (pts.size === 1) {
          draw(x + e.clientX - p.x, y + e.clientY - p.y);
          pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        } else if (pts.size === 2) {
          pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const now = spread(), r = frame.getBoundingClientRect();
          if (last?.d) zoomTo(zoom * (now.d / last.d), now.mx - r.left, now.my - r.top);
          last = now;
        }
      });
      const lift = (e) => { pts.delete(e.pointerId); last = pts.size === 2 ? spread() : null; };
      frame.addEventListener('pointerup', lift);
      frame.addEventListener('pointercancel', lift);
      frame.addEventListener('wheel', (e) => {
        e.preventDefault();
        const r = frame.getBoundingClientRect();
        zoomTo(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top);
      }, { passive: false });
      frame.addEventListener('keydown', (e) => {
        const k = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
        if (k) { e.preventDefault(); nudge(...k); }
      });

      slider.oninput = () => zoomTo(Number(slider.value));
      el.querySelector('#zoomIn').onclick = () => zoomTo(zoom + 0.25);
      el.querySelector('#zoomOut').onclick = () => zoomTo(zoom - 0.25);
      el.querySelector('#cropReset').onclick = centre;
      el.querySelectorAll('[data-move]').forEach((b) => {
        const [dx, dy] = b.dataset.move.split(',').map(Number);
        b.onclick = () => nudge(dx, dy);
      });
      el.querySelector('#cropUse').onclick = () => {
        const c = document.createElement('canvas');
        c.width = c.height = PHOTO_SIZE;
        const side = view() / s;
        c.getContext('2d').drawImage(img, -x / s, -y / s, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
        finish(c.toDataURL('image/jpeg', 0.82));
        closeSheet();
      };
    }, { onClose: () => finish(null) });
  });
}

// First name, skipping a title such as "Dr" so it reads "Hello, Somchai".
const firstName = (n) => {
  const words = String(n).replace(/\s*\(demo\)$/, '').trim().split(/\s+/);
  return (words.length > 1 && /^(dr|mr|mrs|ms|miss|prof|khun)\.?$/i.test(words[0]) ? words[1] : words[0]) ?? '';
};

// Dark pill tab bar at the bottom of the screen. The white pill slides
// from the last tab to the new one.
let lastTab = null;
// "Saved online" status on the profile pages of online accounts.
const SYNC_TEXT = {
  synced: 'Saved online · บันทึกออนไลน์แล้ว',
  saving: 'Saving… · กำลังบันทึก',
  offline: 'No internet. Changes are kept and sent later. · ไม่มีอินเทอร์เน็ต',
};
function syncRow(isOnline) {
  if (!isOnline) return '';
  return listRow('cloud', t('Online account'), SYNC_TEXT[syncStatus()] ?? SYNC_TEXT.synced);
}

function tabbar(items, active) {
  const to = Math.max(0, items.findIndex((i) => i.id === active));
  const from = lastTab && lastTab.n === items.length ? lastTab.i : to;
  lastTab = { i: to, n: items.length };
  return `<nav class="tabbar" aria-label="${t('Main')}" style="--n:${items.length};--i:${from}" data-to="${to}"><span class="tab-pill" aria-hidden="true"></span>${items.map((i) =>
    `<button data-tab="${i.id}" class="${i.id === active ? 'on' : ''}" aria-label="${t(i.label)}" ${i.id === active ? 'aria-current="page"' : ''}>${icon(i.icon)}</button>`).join('')}</nav>`;
}
function animateTabbar() {
  const bar = app.querySelector('.tabbar');
  if (!bar) return (lastTab = null);
  requestAnimationFrame(() => requestAnimationFrame(() => bar.style.setProperty('--i', bar.dataset.to)));
}
const bindTabs = (go) => $$('.tabbar [data-tab]').forEach((b) => (b.onclick = () => go(b.dataset.tab)));

const tile = (label, value, color) =>
  `<div class="tile ${color}"><small>${label}</small><b>${value}</b></div>`;
const listRow = (ic, title, sub, attrs = '') =>
  `<${attrs ? 'button' : 'div'} class="list-row" ${attrs}>${icon(ic)}<span><b>${title}</b><small>${sub}</small></span>${attrs ? icon('right', 20) : ''}</${attrs ? 'button' : 'div'}>`;

// ---------- data helpers ----------

const DAY = 86400000;
const isToday = (iso) => new Date(iso).toDateString() === new Date().toDateString();
const todayLabel = () => t('Today {date}', { date: new Date().toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) });
function fmtDate(iso) {
  const d = new Date(iso);
  return isToday(iso) ? t('Today') : d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });
}
function ago(iso) {
  if (!iso) return t('Never');
  if (isToday(iso)) return t('Today');
  const days = Math.max(1, Math.round((Date.now() - new Date(iso)) / DAY));
  return days <= 1 ? t('Yesterday') : t('{n} days ago', { n: days });
}
const dayName = (d, long = false) => new Date(d).toLocaleDateString(locale(), { weekday: long ? 'long' : 'short' });
const apptDate = (a) => new Date(`${a.date}T${a.time || '00:00'}`);
const fmtAppt = (a) =>
  `${apptDate(a).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })}${a.time ? ' · ' + apptDate(a).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' }) : ''}`;
const upcoming = (appts) => appts.filter((a) => a.date >= ymd());
const weekdayLetters = () => ALL_DAYS.map((d) => new Date(2024, 0, 7 + d).toLocaleDateString(locale(), { weekday: 'narrow' }));
// Custom counting: one number field per rule (see customFields in exercises.js).
const rulesToCustom = (ex, item) => {
  const r = countingRules(ex, item);
  return Object.fromEntries(customFields(ex).map((f) => [f.key, r[f.key]]));
};
const customEditor = (ex, item) => {
  const r = countingRules(ex, item);
  return `<fieldset class="custom-rules"><legend>${t('Custom counting rules')}</legend>
    <div class="grid2">${customFields(ex).map((f) => `
      <label>${t(f.label)} (${t(f.unit)})
        <input type="number" inputmode="decimal" data-c="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}" value="${r[f.key] / (f.scale ?? 1)}"></label>`).join('')}
    </div>
    <small class="hint">${t('Order is kept: start position, then "rep starts", then the target{deep}.', { deep: ex.safeLimit != null ? t(', then "too deep"') : '' })}</small>
  </fieldset>`;
};

const targetText = (ex, item) => `${t(ex.targetWord)} ${itemTarget(ex, item)}°`;
const sign = (ex) => (ex.direction < 0 ? '≤' : '≥');
// Practitioner side: notes when this patient's target differs from the usual one.
const proTargetText = (ex, item) => targetText(ex, item) + (isPersonalTarget(ex, item) ? ' ' + t('(usual {v}°)', { v: ex.defaultTarget }) : '');
// Plan editor: this patient's target, as a slider (easier on the left) and a
// number. A squat is easier with a bigger angle, so its slider runs right to left.
function targetEditor(ex, item) {
  const v = itemTarget(ex, item);
  const [lo, hi] = ex.targetRange;
  const personal = isPersonalTarget(ex, item);
  const label = esc(t('{joint} target', { joint: t(ex.jointLabel) }));
  return `<div class="tgt-set ${personal ? 'personal' : ''}">
    <div class="row between tgt-head"><b>${t('Target for this patient')}</b><span class="pill tgt-badge">${t('Personal')}</span></div>
    <div class="tgt-num"><span>${t(ex.targetLabel)} ${sign(ex)}</span><input type="number" inputmode="numeric" min="${lo}" max="${hi}" data-f="target" value="${v}" aria-label="${label}"><span>°</span></div>
    <input type="range" class="tgt-range" min="${lo}" max="${hi}" step="1" value="${v}" data-f="target" dir="${ex.direction < 0 ? 'rtl' : 'ltr'}" aria-label="${label}">
    <div class="row between tgt-ends"><small>${t('Easier')}</small><small>${t('Harder')}</small></div>
    <div class="row between"><small>${t('Usual {v}° · range {a}–{b}°', { v: ex.defaultTarget, a: lo, b: hi })}</small>
      <button type="button" class="link" data-reset-target ${personal ? '' : 'hidden'}>${t('Use usual')}</button></div>
    <small class="hint">${t('Make it easier for someone who cannot move as far yet, for example after knee surgery. Rep counting, the green joints and the coach all follow this target.')}</small>
  </div>`;
}
const minutes = (sec) => t('{n} min', { n: Math.max(1, Math.round(sec / 60)) });

function userStats(userId) {
  const sessions = store.sessionsOf(userId);
  const program = store.user(userId)?.program ?? [];
  // Last 7 days (oldest first): did they finish anything that day?
  const now = new Date();
  const days = [...Array(7)].map((_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i));
  const doneKeys = new Set(sessions.filter((x) => x.completed).map((x) => `${new Date(x.date).toDateString()}|${x.programItemId}`));
  const doneDays = new Set(sessions.filter((x) => x.completed).map((x) => new Date(x.date).toDateString()));
  // Plan %: of the exercises scheduled in the last 7 days, how many were finished that day.
  const planned = days.reduce((n, d) => n + itemsOn(program, d).length, 0);
  const planDone = days.reduce((n, d) => n + itemsOn(program, d).filter((it) => doneKeys.has(`${d.toDateString()}|${it.id}`)).length, 0);
  const week = sessions.filter((s) => Date.now() - new Date(s.date) < 7 * DAY);
  const reps = week.reduce((n, s) => n + s.reps, 0);
  const partials = week.reduce((n, s) => n + s.partials, 0);
  const squats = sessions.filter((s) => s.exerciseId === 'squat' && s.bestAngle != null);
  return {
    sessions,
    last: sessions[0]?.date ?? null,
    weekSessions: week.length,
    weekCompleted: week.filter((s) => s.completed).length,
    weekReps: reps,
    quality: reps + partials ? Math.round((reps / (reps + partials)) * 100) : null,
    bestSquat: squats.length ? Math.round(Math.min(...squats.map((s) => s.bestAngle))) : null,
    last7: days.map((d) => ({ date: d, done: doneDays.has(d.toDateString()) })),
    planPct: planned ? Math.round((planDone / planned) * 100) : null,
  };
}

// Sun-Sat chips for this week: a filled dot marks a finished workout,
// a hollow dot a day with exercises planned.
function weekStrip(sessions, program = []) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
  const doneDays = new Set(sessions.filter((s) => s.completed).map((s) => new Date(s.date).toDateString()));
  return `<div class="week">${[...Array(7)].map((_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const today = d.toDateString() === now.toDateString();
    const dot = doneDays.has(d.toDateString()) ? 'on' : itemsOn(program, d).length ? 'planned' : '';
    return `<div class="day ${today ? 'today' : ''}"><i class="${dot}"></i>
      <small>${d.toLocaleDateString(locale(), { weekday: lang === 'th' ? 'narrow' : 'short' })}</small><b>${d.getDate()}</b></div>`;
  }).join('')}</div>`;
}

// ---------- sign in ----------

// Bobby's MoveWell logo: the arches with the head as a separate layer, so
// it can be drawn in and the head can bob like someone exercising.
const logoMark = (cls = '') =>
  `<span class="logo-anim ${cls}" aria-hidden="true"><img class="lb" src="logo/mark-body.png" alt=""><img class="lh" src="logo/mark-head.png" alt=""></span>`;
// Company contact card on the practitioner profile (Bobby's KKB Corporation;
// COMPANY lives in js/privacy.js, as KKB is also the data controller).
const companyCard = () => {
  const row = (ic, tint, href, main, sub, ext = false) =>
    `<a class="kkb-row" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}>
      <span class="kkb-ic ${tint}">${icon(ic, 20)}</span><span class="kkb-txt"><b>${main}</b><small>${sub}</small></span>${icon('right', 18)}</a>`;
  return `<h2 class="section-title">${t('Contact us')}</h2>
    <section class="card kkb-card">
      <div class="kkb-head"><img class="kkb-logo" src="logo/kkb-mark.webp" alt="KKB Corporation logo">
        <div><small class="kkb-eyebrow">${t('MoveWell is made by')}</small><strong>${COMPANY.name}</strong>
          <small>${t('Co-founders {names}', { names: esc(COMPANY.founders) })}</small></div></div>
      ${row('pin', 'blue', COMPANY.map, COMPANY.place, COMPANY.city, true)}
      ${row('phone', 'green', `tel:${COMPANY.tel}`, COMPANY.telShow, t('Tap to call'))}
      ${row('mail', 'cyan', `mailto:${COMPANY.mail}`, COMPANY.mail, t('Tap to email'))}
    </section>`;
};

// Small plain-text contact line at the bottom of the start and sign-in
// screens, for visitors curious about who makes MoveWell.
const contactFooter = () =>
  `<footer class="site-contact">
    <p>${t('MoveWell is made by')} <b>${COMPANY.name}</b> · ${COMPANY.place}</p>
    <p><a href="tel:${COMPANY.tel}">${COMPANY.telShow}</a> · <a href="mailto:${COMPANY.mail}">${COMPANY.mail}</a></p>
  </footer>`;

// ---------- privacy (PDPA) ----------

// The privacy notice: [heading, paragraphs] sections from js/privacy.js.
const noticeHtml = () => privacyNotice().map(([h, ps]) =>
  `<h3>${esc(h)}</h3>${ps.map((p) => `<p>${esc(p)}</p>`).join('')}`).join('');
const noticeMeta = () => `<p class="hint">${t('Version {v} · {date}', { v: PRIVACY_VERSION, date: new Date(`${PRIVACY_DATE}T12:00:00`).toLocaleDateString(locale(), { dateStyle: 'long' }) })}</p>`;

// The full notice in a sheet, so a half-filled sign-up form is kept.
function noticeSheet() {
  openSheet(`<h2>${t('Privacy notice')}</h2>${noticeMeta()}<div class="notice">${noticeHtml()}</div>
    <button class="btn dark big wide" data-close>${t('Close')}</button>`);
}

// The short summary and the tick box people must tick to create an account.
const consentBox = (role) => `
  <section class="card consent-card">
    <h3>${icon('shield', 22)} ${t('Your privacy')}</h3>
    ${role === 'user' ? `<ul class="consent-points">${privacySummary().map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
    <button type="button" class="link" data-notice>${t('Read the full privacy notice')}</button>
    <label class="consent-tick"><input type="checkbox" id="agree">
      <span>${role === 'user'
        ? t('I have read the privacy notice. I agree that MoveWell may collect and use my health information (workouts, joint angles, pain and how I feel) and photo to guide my exercise, and share it with my practitioner.')
        : t('I have read the privacy notice and agree to it. I will only add patients who have agreed to use MoveWell.')}</span></label>
  </section>`;
const bindNotice = () => $$('[data-notice]').forEach((b) => (b.onclick = noticeSheet));
const NEED_TICK = 'Please tick the box to agree to the privacy notice.';

// People who have not agreed to this version of the notice (accounts made
// before it existed) are asked once, before anything else.
function consentScreen(role, id, next) {
  redraw = () => consentScreen(role, id, next);
  show(`
    ${brandRow()}
    <section class="hero green small">
      <h2>${t('Before you continue')}</h2>
      <p>${t('Please read how MoveWell looks after your information, and tick the box to agree.')}</p>
    </section>
    <form id="f" class="stack">
      ${consentBox(role)}
      <p id="err" class="error" role="alert"></p>
      <button class="btn dark big" type="submit">${t('Agree and continue')}</button>
    </form>
    <button class="link center-link" id="out">${t('Not now, sign out')}</button>
    ${contactFooter()}
  `, () => {
    bindNotice();
    $('#out').onclick = roleScreen;
    $('#f').onsubmit = (e) => {
      e.preventDefault();
      if (!$('#agree').checked) return ($('#err').textContent = t(NEED_TICK));
      if (role === 'pro') store.updatePractitioner(id, { consent: consentRecord() });
      else store.updateUser(id, { consent: consentRecord() });
      haptic();
      next();
    };
  });
}

// Profile > Demo patients (js/demo.js): every practitioner sees the row
// (Bobby found ?demo too hidden; the home-screen app has its own storage).
// Opening the app with ?demo=off hides it on that phone.
const DEMO_KEY = 'movewell.demoTools';
try {
  const q = new URLSearchParams(location.search).get('demo');
  if (q != null) q === 'off' ? localStorage.setItem(DEMO_KEY, 'off') : localStorage.removeItem(DEMO_KEY);
} catch { /* private mode */ }
function demoTools(pid) {
  let off = false;
  try { off = localStorage.getItem(DEMO_KEY) === 'off'; } catch { /* private mode */ }
  return !off || store.demoPatientsOf(pid).length > 0;
}

function demoScreen(pid, back) {
  redraw = () => demoScreen(pid, back);
  const mine = store.demoPatientsOf(pid);
  const p = store.practitioner(pid);
  const has = (g) => mine.some((u) => u.demoGroup === g);
  const group = (g) => `
    <section class="card">
      <h3>${t('Group {n}', { n: g })}</h3>
      <p class="hint">${DEMO_GROUPS[g].map((x) => esc(x.name)).join(', ')}</p>
      <button class="btn ${has(g) ? 'ghost' : 'dark'} big wide" data-add="${g}" ${has(g) ? 'disabled' : ''}>
        ${has(g) ? t('Added') : t('Add these 5 patients')}</button>
    </section>`;
  show(`
    ${backHeader(t('Demo patients'))}
    <p class="hint">${t('Made-up older adults with a plan and about two months of workouts: some do almost every session, some about half, some hardly any. Use one group per practitioner account. They are marked as demo and can be removed at any time.')}</p>
    ${authOnline && p?.online ? `<label>${t('Sign-in password for these patients')}
      <input id="demoPw" type="text" minlength="${MIN_PASSWORD}" autocomplete="off" placeholder="${t('At least {n} characters', { n: MIN_PASSWORD })}"></label>
      <p class="hint">${t('Each one signs in with their first name and @gmail.com, for example {email}, on any phone.', { email: 'somchai@gmail.com' })}</p>
      <small class="video-err" id="demoErr"></small>` : ''}
    ${group(1)}
    ${group(2)}
    <section class="card">
      <h3>${t('Your own patients')}</h3>
      <p class="hint">${t('Adds about two months of made-up workouts for your patients who are not demo patients. Their own workouts stay. These made-up workouts can only be removed in the Firebase console.')}</p>
      ${(() => { const left = store.realWithoutHistory(pid); return `<button class="btn ${left.length ? 'dark' : 'ghost'} big wide" id="demoHist" ${left.length ? '' : 'disabled'}>${left.length ? t('Add history for {n} patients', { n: left.length }) : t('Added')}</button>`; })()}
    </section>
    ${mine.length ? `<button class="btn ghost danger big wide" id="demoOff">${t('Remove demo patients ({n})', { n: mine.length })}</button>` : ''}
  `, () => {
    $('#back').onclick = back;
    for (const b of document.querySelectorAll('[data-add]')) {
      b.onclick = () => {
        const pw = $('#demoPw')?.value.trim();
        if ($('#demoPw') && pw.length < MIN_PASSWORD) {
          $('#demoErr').textContent = t('The password needs at least {n} characters.', { n: MIN_PASSWORD });
          return;
        }
        b.disabled = true;
        const made = store.addDemoPatients(pid, Number(b.dataset.add));
        if (pw && made) setDemoPassword(made.map((u) => u.id), pw);
        demoScreen(pid, back);
      };
    }
    if ($('#demoHist')) $('#demoHist').onclick = (e) => {
      const n = store.realWithoutHistory(pid).length;
      if (!confirm(t('Add made-up workouts for {n} of your real patients?', { n }))) return;
      e.currentTarget.disabled = true;
      store.addDemoHistory(pid);
      demoScreen(pid, back);
    };
    if ($('#demoOff')) $('#demoOff').onclick = () => {
      if (!confirm(t('Remove {n} demo patients and all their workouts?', { n: mine.length }))) return;
      store.removeDemoPatients(pid);
      demoScreen(pid, back);
    };
  });
}

// Profile > Privacy: the notice, when they agreed, and how to ask about,
// delete or stop sharing their information.
function privacyScreen(role, id, back) {
  redraw = () => privacyScreen(role, id, back);
  const who = role === 'pro' ? store.practitioner(id) : store.user(id);
  const at = who?.consent?.at ? new Date(who.consent.at).toLocaleDateString(locale(), { dateStyle: 'long' }) : '';
  show(`
    ${backHeader(t('Privacy'))}
    <section class="card green consent-status">
      ${icon('shield', 26)}<span><b>${t('You agreed to the privacy notice')}</b>
      <small>${at ? t('On {date} · version {v}', { date: at, v: who.consent.v }) : ''}</small></span>
    </section>
    <div class="list">
      <a class="list-row" href="${requestMailto(who?.name)}">${icon('mail', 22)}<span><b>${t('Ask about your information')}</b>
        <small>${t('See, copy, correct or delete it: {mail}', { mail: COMPANY.mail })}</small></span>${icon('right', 20)}</a>
      <a class="list-row" href="tel:${COMPANY.tel}">${icon('phone', 22)}<span><b>${t('Call us')}</b><small>${COMPANY.telShow}</small></span>${icon('right', 20)}</a>
    </div>
    <h2 class="section-title">${t('Privacy notice')}</h2>
    <section class="card notice notice-card">${noticeMeta()}${noticeHtml()}</section>
    <button class="btn ghost danger big wide" id="withdraw">${t('Withdraw consent')}</button>
  `, () => {
    $('#back').onclick = back;
    $('#withdraw').onclick = () => openSheet(`
      <h2>${t('Withdraw consent?')}</h2>
      <p>${t('MoveWell will stop saving your information and you will be signed out. What was saved before stays until you ask us to delete it.')}</p>
      <p class="hint">${t('To use MoveWell again, sign in and agree again.')}</p>
      <div class="stack"><button class="btn danger big wide" id="yesWithdraw">${t('Withdraw and sign out')}</button>
      <button class="btn ghost big wide" data-close>${t('Cancel')}</button></div>`, (el) => {
      el.querySelector('#yesWithdraw').onclick = async (e) => {
        e.currentTarget.disabled = true;
        if (role === 'pro') store.updatePractitioner(id, { consent: withdrawnRecord(who.consent) });
        else store.updateUser(id, { consent: withdrawnRecord(who.consent) });
        await flushSync(); // so the withdrawal reaches the server before signing out
        if (role !== 'pro') scheduleReminder(null);
        roleScreen();
      };
    });
  });
}

// Bobby's MoveWell practitioner team illustration, one person per image.
const proArt = (name, cls = '') => `<img class="pro-art ${cls}" src="art/pro-${name}.webp" alt="" aria-hidden="true">`;
const brandRow = () =>
  `<div class="brand-row" role="img" aria-label="MoveWell">${logoMark('sm')}<img class="brand-word" src="logo/wordmark.png" alt=""></div>`;

function roleScreen() {
  redraw = roleScreen;
  store.current = null;
  signOut();
  show(`
    <section class="hero white welcome">
      <div class="blobs" aria-hidden="true"><i></i><i></i><i></i></div>
      <h1 class="hero-logo" aria-label="MoveWell">${logoMark('draw bob')}<img class="brand-word" src="logo/wordmark.png" alt=""></h1>
      <p>${t('Guided exercise with your phone camera. It counts your reps and coaches you out loud.')}</p>
    </section>
    <h2 class="section-title">${t('Who is using the app?')}</h2>
    <div class="grid2">
      <button class="card orange tall choice" data-role="user">
        <span class="pill">Patient · ผู้ป่วย</span>
        <strong>${t("I'm a patient")}</strong>
        <small>${t('Sign in with your username, or create an account')}</small>
        <img class="card-figure art patient-art" src="art/band.webp" alt="" aria-hidden="true">
      </button>
      <button class="card blue tall choice" data-role="pro">
        <span class="pill">${t('Practitioner')}</span>
        <strong>${t("I'm a health practitioner")}</strong>
        <small>${t('Add users, assign plans, track progress')}</small>
        <img class="card-figure art" src="art/pro-tablet.webp" alt="" aria-hidden="true">
      </button>
    </div>
    <div class="list install-list">${installRow()}</div>
    ${contactFooter()}
  `, () => {
    bindInstall();
    $('[data-role=user]').onclick = () => userLogin();
    $('[data-role=pro]').onclick = () => proLogin(false);
  });
}

function backHeader(title, onBack, right = '') {
  return `<header class="topbar">
    <button class="round" id="back" aria-label="${t('Back')}">${icon('left')}</button>
    <h1>${title}</h1>${right || '<span class="round-spacer"></span>'}</header>`;
}

// Patients sign in with the username and password they chose.
function userLogin(notice = '') {
  if (typeof notice !== 'string') notice = '';
  redraw = () => userLogin(notice);
  show(`
    ${backHeader(t('Patient sign in'))}
    ${brandRow()}
    <section class="hero orange small">
      <h2>Sign in · เข้าสู่ระบบ</h2>
      <p>Use the username and password you chose. · ใช้ชื่อผู้ใช้และรหัสผ่านของคุณ</p>
    </section>
    ${notice ? `<p class="ok center" role="status">${esc(notice)}</p>` : ''}
    <form id="f" class="stack">
      <label>Username · ชื่อผู้ใช้<input id="un" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required></label>
      <label>Password · รหัสผ่าน<span class="pw"><input id="pw" type="password" autocomplete="current-password" required>
        <button type="button" class="link" data-peek="pw">${t('Show')}</button></span></label>
      <p id="err" class="error" role="alert"></p>
      <button class="btn dark big" type="submit" id="go">Sign in · เข้าสู่ระบบ</button>
    </form>
    <button class="link center-link" id="forgot">Forgot password? · ลืมรหัสผ่าน?</button>
    <div class="card cyan signup-card">
      <strong>New here? · ผู้ใช้ใหม่?</strong>
      <small>Create your own username and password. · สร้างบัญชีของคุณเอง</small>
      <button class="btn dark" id="signup">Create account · สมัครสมาชิก</button>
    </div>
    ${contactFooter()}
  `, () => {
    $('#back').onclick = roleScreen;
    bindPeek();
    $('#forgot').onclick = () => forgotPassword($('#un').value);
    $('#signup').onclick = () => userSignup();
    $('#f').onsubmit = async (e) => {
      e.preventDefault();
      const pw = $('#pw').value;
      const r = await busy($('#go'), () => signIn($('#un').value, pw));
      if (r.error) return ($('#err').textContent = r.error);
      store.current = { role: 'user', id: r.user.id };
      if (r.moveOnline && !(r.user.cloudSkip > Date.now())) return moveOnlineScreen(r.user, pw);
      userApp(r.user.id);
    };
  });
}

// "Show" buttons next to password boxes, so people can check what they typed.
function bindPeek() {
  $$('[data-peek]').forEach((b) => (b.onclick = () => {
    const input = $('#' + b.dataset.peek);
    const hidden = input.type === 'password';
    input.type = hidden ? 'text' : 'password';
    b.textContent = hidden ? t('Hide') : t('Show');
  }));
}

// Disables a button while async work runs, and returns the work's result.
async function busy(btn, work) {
  const label = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner small" aria-hidden="true"></span> ${t('Please wait…')}`;
  try {
    return await work();
  } finally {
    btn.disabled = false;
    btn.innerHTML = label;
  }
}

function userSignup() {
  redraw = userSignup;
  show(`
    ${backHeader(t('Create account|header'))}
    ${brandRow()}
    <section class="hero green small">
      <h2>Create your account · สมัครสมาชิก</h2>
      <p>Choose a username and password you will remember. · เลือกชื่อผู้ใช้และรหัสผ่านที่จำได้ง่าย</p>
    </section>
    <form id="f" class="stack">
      <label>Your name · ชื่อของคุณ<input id="name" autocomplete="name" required></label>
      <label>Age · อายุ <small>${t('(optional)')}</small><input id="age" type="number" min="1" max="100" inputmode="numeric"></label>
      <label>Username · ชื่อผู้ใช้<input id="un" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"
        required minlength="3" maxlength="20" placeholder="${t('e.g. somchai.k')}">
        <small class="hint">3-20 letters or numbers. · ตัวอักษรภาษาอังกฤษหรือตัวเลข 3-20 ตัว</small></label>
      <label>Email (Gmail) · อีเมล<input id="em" type="email" autocomplete="email" autocapitalize="none" required placeholder="name@gmail.com">
        <small class="hint">Used only if you forget your password. · ใช้เมื่อลืมรหัสผ่านเท่านั้น</small></label>
      <label>Password · รหัสผ่าน<span class="pw"><input id="pw" type="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required>
        <button type="button" class="link" data-peek="pw">${t('Show')}</button></span>
        <small class="hint">At least ${MIN_PASSWORD} characters. · อย่างน้อย ${MIN_PASSWORD} ตัว</small></label>
      <label>Password again · ยืนยันรหัสผ่าน<span class="pw"><input id="pw2" type="password" autocomplete="new-password" required>
        <button type="button" class="link" data-peek="pw2">${t('Show')}</button></span></label>
      <label>Patient ID from your practitioner · รหัสผู้ป่วย <small>${t('(only if you were given one)')}</small>
        <input id="pid" class="pid-input" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="••••"></label>
      ${consentBox('user')}
      <p id="err" class="error" role="alert"></p>
      <button class="btn dark big" type="submit" id="go">Create account · สมัคร</button>
    </form>
    <button class="link center-link" id="toLogin">I already have an account · มีบัญชีแล้ว</button>
  `, () => {
    $('#back').onclick = () => userLogin();
    $('#toLogin').onclick = () => userLogin();
    bindPeek();
    bindNotice();
    $('#f').onsubmit = async (e) => {
      e.preventDefault();
      const form = {
        name: $('#name').value, age: $('#age').value, username: $('#un').value, email: $('#em').value,
        password: $('#pw').value, confirm: $('#pw2').value, patientId: $('#pid').value.trim(),
      };
      const problem = checkSignup(form);
      if (problem) return ($('#err').textContent = problem);
      if (!$('#agree').checked) return ($('#err').textContent = t(NEED_TICK));
      const r = await busy($('#go'), () => signUp(form));
      if (r.error) return ($('#err').textContent = r.error);
      store.updateUser(r.user.id, { consent: consentRecord() }); // goes online with the record
      store.current = { role: 'user', id: r.user.id };
      signupDone(r.user);
    };
  });
}

// After sign-up: show the patient ID their practitioner uses to add them.
function signupDone(u) {
  redraw = () => signupDone(u);
  const pro = store.practitioner(u.practitionerId);
  show(`
    <section class="hero purple welcome">
      <div class="blobs" aria-hidden="true"><i></i><i></i><i></i></div>
      <h1>${t('Welcome, {name}!', { name: esc(firstName(u.name)) })}</h1>
      <p>Your account is ready. · บัญชีของคุณพร้อมใช้งานแล้ว</p>
    </section>
    <div class="card orange id-card">
      <small>Your patient ID · รหัสผู้ป่วยของคุณ</small>
      <b class="big-id">${esc(u.code)}</b>
      <small>${pro ? `You are linked to ${esc(pro.name)}. · เชื่อมกับผู้ดูแลแล้ว`
        : 'Give this number to your practitioner so they can add you. · แจ้งรหัสนี้กับผู้ดูแลของคุณ'}</small>
    </div>
    <div class="list">
      ${listRow('user', 'Username · ชื่อผู้ใช้', esc(u.username))}
    </div>
    <button class="btn dark big" id="go">Continue · ต่อไป</button>
  `, () => { $('#go').onclick = () => userApp(u.id); });
}

// Online accounts are on and this patient's account is on this phone only:
// offer to move it online so it works on any phone.
function moveOnlineScreen(u, typedPassword = '', fromProfile = false) {
  const legacy = u.pinLogin || String(u.username).includes('@');
  const keepPw = !u.pinLogin && typedPassword.length >= MIN_PASSWORD;
  redraw = () => moveOnlineScreen(u, typedPassword, fromProfile);
  show(`
    ${fromProfile ? backHeader(t('Use on any phone')) : ''}
    <section class="hero green small">
      <h2>Use MoveWell on any phone · ใช้ได้ทุกเครื่อง</h2>
      <p>Your plan and workouts are saved online, so your practitioner sees them and you can sign in on a new phone.
        · บันทึกข้อมูลออนไลน์ ผู้ดูแลเห็นความคืบหน้า และเข้าสู่ระบบจากเครื่องอื่นได้</p>
    </section>
    <form id="f" class="stack">
      ${legacy ? '' : `<label>Username · ชื่อผู้ใช้<input id="un" autocapitalize="none" autocorrect="off" spellcheck="false" required value="${esc(u.username)}"></label>`}
      <label>Your email · อีเมลของคุณ<input id="em" type="email" autocomplete="email" autocapitalize="none" required
        value="${legacy ? '' : esc(u.email)}" placeholder="name@gmail.com">
        <small class="hint">${legacy ? t('From now on you sign in with this email.') + ' ' : ''}We send a link here if you forget your password. · ใช้เมื่อลืมรหัสผ่าน</small></label>
      ${keepPw ? '' : `<label>Choose a password · ตั้งรหัสผ่าน<span class="pw"><input id="pw" type="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required>
        <button type="button" class="link" data-peek="pw">${t('Show')}</button></span>
        <small class="hint">At least ${MIN_PASSWORD} characters. · อย่างน้อย ${MIN_PASSWORD} ตัว</small></label>`}
      <p id="err" class="error" role="alert"></p>
      <button class="btn dark big" type="submit" id="go">Save online · บันทึกออนไลน์</button>
    </form>
    <button class="link center-link" id="later">Not now · ไว้ทีหลัง</button>
  `, () => {
    bindPeek();
    const leave = () => (fromProfile ? userApp(u.id, 'profile') : userApp(u.id));
    if (fromProfile) $('#back').onclick = leave;
    $('#later').onclick = () => {
      store.updateUser(u.id, { cloudSkip: Date.now() + 7 * DAY });
      leave();
    };
    $('#f').onsubmit = async (e) => {
      e.preventDefault();
      const r = await busy($('#go'), () => moveAccountOnline(u.id, {
        username: legacy ? u.username : $('#un').value,
        email: $('#em').value,
        password: keepPw ? typedPassword : $('#pw').value,
      }));
      if (r.error) return ($('#err').textContent = r.error);
      haptic();
      userApp(u.id);
    };
  });
}

// A patient changes the email they sign in with.
function changeEmailScreen(userId, sentTo = '') {
  const u = store.user(userId);
  const idLogin = u.pinLogin && !u.passHash;
  const linkFirst = Boolean(u.authUid) && !idLogin && authOnline;
  redraw = () => changeEmailScreen(userId, sentTo);
  const leave = () => { navDir = 'back'; userApp(userId, 'profile'); };
  if (sentTo) {
    return show(`
      ${backHeader(t('Sign-in email'))}
      <section class="hero green small">
        <h2>${t('Check your email')}</h2>
        <p>${t('We sent a link to {email}. Open it to finish. Until then, keep signing in with {old}.', { email: `<b>${esc(sentTo)}</b>`, old: `<b>${esc(u.username)}</b>` })}</p>
      </section>
      <p class="hint">${t('After you open the link, sign in again with your new email.')}</p>
      <button class="btn dark big" id="done">${t('Done')}</button>
    `, () => { $('#back').onclick = leave; $('#done').onclick = leave; });
  }
  show(`
    ${backHeader(t('Sign-in email'))}
    <section class="hero blue small">
      <h2>${t('Change your sign-in email')}</h2>
      <p>${t('You sign in with {email} now.', { email: `<b>${esc(u.email || u.username)}</b>` })}</p>
    </section>
    <form id="f" class="stack">
      <label>${t('New email')}<input id="em" type="email" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false" required placeholder="name@gmail.com"></label>
      <label>${idLogin ? t('Your patient ID') : t('Your password')}<span class="pw"><input id="pw" type="password" ${idLogin ? 'inputmode="numeric"' : 'autocomplete="current-password"'} required>
        <button type="button" class="link" data-peek="pw">${t('Show')}</button></span>
        <small class="hint">${idLogin ? t('Your password stays your patient ID.') : t('Your password stays the same.')}</small></label>
      ${linkFirst ? `<p class="hint">${t('We will email a link to the new address. The change happens when you open it.')}</p>` : ''}
      <p id="err" class="error" role="alert"></p>
      <button class="btn dark big" type="submit" id="go">${t('Change email')}</button>
    </form>
  `, () => {
    bindPeek();
    $('#back').onclick = leave;
    $('#f').onsubmit = async (e) => {
      e.preventDefault();
      const r = await busy($('#go'), () => changeSignInEmail(userId, $('#em').value, $('#pw').value));
      if (r.error) return ($('#err').textContent = r.error);
      haptic();
      if (r.pending) return changeEmailScreen(userId, r.pending);
      leave();
    };
  });
}

function forgotPassword(prefill = '') {
  redraw = () => forgotPassword(prefill);
  show(`
    ${backHeader(t('Forgot password'))}
    ${brandRow()}
    <section class="hero blue small">
      <h2>Forgot password? · ลืมรหัสผ่าน?</h2>
      <p>${authOnline ? "Type your username or email. We'll email you a link to choose a new password. · เราจะส่งลิงก์ไปที่อีเมลของคุณ"
        : 'Ask your practitioner to set a new password for you. · กรุณาให้ผู้ดูแลตั้งรหัสผ่านใหม่ให้'}</p>
    </section>
    ${authOnline ? `<form id="f" class="stack">
      <label>Username or email · ชื่อผู้ใช้หรืออีเมล<input id="who" autocomplete="username" autocapitalize="none" required value="${esc(prefill)}"></label>
      <p id="err" class="error" role="alert"></p>
      <button class="btn dark big" type="submit" id="go">Send reset email · ส่งอีเมล</button>
    </form>` : `<p class="hint">Email reset is coming soon. Your practitioner can open your profile and choose
      "Set a new password". · เร็วๆ นี้จะรีเซ็ตทางอีเมลได้</p>`}
    <button class="link center-link" id="toLogin">Back to sign in · กลับไปหน้าเข้าสู่ระบบ</button>
  `, () => {
    $('#back').onclick = () => userLogin();
    $('#toLogin').onclick = () => userLogin();
    if (!authOnline) return;
    $('#f').onsubmit = async (e) => {
      e.preventDefault();
      const r = await busy($('#go'), () => sendReset($('#who').value));
      if (r.error) return ($('#err').textContent = r.error);
      userLogin(`Email sent to ${maskEmail(r.email)}. Open it and tap the link, then sign in with your new password. Check Spam if you can't see it. · ส่งอีเมลแล้ว`);
    };
  });
}

// Practitioners on this phone only sign in with name + PIN. With online
// accounts on, new practitioners sign up with email + password; the same box
// still takes a name + PIN for accounts made on this phone (and the demo).
function proLogin(creating, notice = '') {
  redraw = () => proLogin(creating, notice);
  const cloud = authOnline;
  show(`
    ${backHeader(t(creating ? 'New account' : 'Sign in'))}
    ${brandRow()}
    <section class="hero blue small team-hero">
      <h2>${t(creating ? 'Create a practitioner account' : 'Practitioner sign in')}</h2>
      <p>${t(creating ? (cloud ? 'Use your work email. You can sign in on any phone or computer.' : 'Choose a name and a PIN of 4 to 8 digits.')
        : (cloud ? 'Use your email and password.' : 'Use your name and PIN.'))}</p>
      <img class="team" src="art/pro-group.webp" alt="" aria-hidden="true">
    </section>
    ${notice ? `<p class="ok center" role="status">${esc(notice)}</p>` : ''}
    <form id="f" class="stack">
      ${creating || !cloud ? `<label>${t('Your name')}<input id="name" autocomplete="name" required></label>` : ''}
      ${cloud && creating ? `<label>${t('Email')}<input id="email" type="email" autocomplete="email" autocapitalize="none" required></label>` : ''}
      ${cloud && !creating ? `<label>${t('Email')}<input id="name" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>` : ''}
      ${cloud ? `<label>${t('Password')}<span class="pw"><input id="pin" type="password" autocomplete="${creating ? 'new-password' : 'current-password'}"
          ${creating ? `minlength="${MIN_PASSWORD}"` : ''} required><button type="button" class="link" data-peek="pin">${t('Show')}</button></span>
          ${creating ? `<small class="hint">${t('At least {n} characters.', { n: MIN_PASSWORD })}</small>` : ''}</label>`
        : `<label>${t('PIN')}<input id="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required></label>`}
      ${creating ? consentBox('pro') : ''}
      <p id="err" class="error" role="alert"></p>
      <button class="btn dark big" type="submit" id="go">${t(creating ? 'Create account' : 'Sign in')}</button>
    </form>
    ${cloud && !creating ? `<button class="link center-link" id="forgot">${t('Forgot password?')}</button>` : ''}
    <button class="link" id="toggle">${t(creating ? 'I already have an account' : 'Create a new account')}</button>
    ${contactFooter()}
  `, () => {
    $('#back').onclick = roleScreen;
    $('#toggle').onclick = () => proLogin(!creating);
    bindPeek();
    bindNotice();
    if ($('#forgot')) $('#forgot').onclick = () => proForgot($('#name').value);
    $('#f').onsubmit = async (e) => {
      e.preventDefault();
      const pin = $('#pin').value;
      if (creating && !$('#agree').checked) return ($('#err').textContent = t(NEED_TICK));
      let p;
      if (creating && cloud) {
        const r = await busy($('#go'), () => proSignUp({ name: $('#name').value, email: $('#email').value, password: pin, consent: consentRecord() }));
        if (r.error) return ($('#err').textContent = r.error);
        p = r.pro;
      } else if (creating) {
        p = store.addPractitioner($('#name').value, pin);
        store.updatePractitioner(p.id, { consent: consentRecord() });
      } else {
        const r = await busy($('#go'), () => proSignIn($('#name').value, pin));
        if (r.error) return ($('#err').textContent = r.error);
        p = r.pro;
      }
      store.current = { role: 'pro', id: p.id };
      if (p.online && store.movablePractitioners({ askAfterSignIn: true }).length) return proMoveScreen(p.id);
      proApp(p.id);
    };
  });
}

function proForgot(prefill = '') {
  redraw = () => proForgot(prefill);
  show(`
    ${backHeader(t('Forgot password'))}
    <section class="hero blue small"><h2>${t('Forgot password?')}</h2>
      <p>${t("Type your email. We'll send you a link to choose a new password.")}</p></section>
    <form id="f" class="stack">
      <label>${t('Email')}<input id="who" type="email" autocomplete="username" autocapitalize="none" required value="${esc(prefill.includes('@') ? prefill : '')}"></label>
      <p id="err" class="error" role="alert"></p>
      <button class="btn dark big" type="submit" id="go">${t('Send reset email')}</button>
    </form>
  `, () => {
    $('#back').onclick = () => proLogin(false);
    $('#f').onsubmit = async (e) => {
      e.preventDefault();
      const r = await busy($('#go'), () => proSendReset($('#who').value));
      if (r.error) return ($('#err').textContent = r.error);
      proLogin(false, t("Email sent to {email}. Tap the link in it, then sign in with your new password. Check Spam if you can't see it.", { email: maskEmail(r.email) }));
    };
  });
}

// After an online practitioner signs in on a phone that has patients under
// a name + PIN account: move those patients (with plans, check-ups and
// workout history) to the online account.
function proMoveScreen(pid, fromProfile = false) {
  redraw = () => proMoveScreen(pid, fromProfile);
  const olds = store.movablePractitioners();
  const count = (o) => store.usersOf(o.id).length;
  show(`
    ${fromProfile ? backHeader(t('Move patients online')) : ''}
    <section class="hero green small pro-banner">${proArt('clipboard', 'banner-art')}
      <h2>${t('Bring your patients online')}</h2>
      <p>${t('This phone has patients saved under a name and PIN. Move them to your online account so their plans and progress show on every phone, and their own phones send you their workouts.')}</p>
    </section>
    <div class="list">${olds.map((o) => listRow('users', esc(o.name), tn(count(o), '{n} patient', '{n} patients'), `data-pick="${esc(o.name)}"`)).join('')}</div>
    <form id="f" class="stack">
      <label>${t('Name on this phone')}<input id="name" required value="${olds.length === 1 ? esc(olds[0].name) : ''}"></label>
      <label>${t('PIN')}<input id="pin" type="password" inputmode="numeric" maxlength="8" required></label>
      <p id="err" class="error" role="alert"></p>
      <button class="btn dark big" type="submit">${t('Move patients')}</button>
    </form>
    <button class="link center-link" id="later">${t('Not now')}</button>
  `, () => {
    const leave = () => proApp(pid, fromProfile ? 'profile' : 'home');
    if (fromProfile) $('#back').onclick = leave;
    $('#later').onclick = () => { store.moveLater(); leave(); };
    $$('[data-pick]').forEach((b) => (b.onclick = () => { $('#name').value = b.dataset.pick; $('#pin').focus(); }));
    $('#f').onsubmit = (e) => {
      e.preventDefault();
      const r = store.movePatients(pid, $('#name').value, $('#pin').value);
      if (r.error) return ($('#err').textContent = r.error);
      haptic();
      if (store.movablePractitioners().length) return proMoveScreen(pid, fromProfile);
      proApp(pid);
    };
  });
}

// ---------- practitioner ----------

const PRO_TABS = [
  { id: 'home', icon: 'home', label: 'Patients' },
  { id: 'progress', icon: 'chart', label: 'Patients progress' },
  { id: 'add', icon: 'plus', label: 'Add patient' },
  { id: 'profile', icon: 'user', label: 'Profile' },
];

function proApp(pid, tab = 'home') {
  const p = store.practitioner(pid);
  if (!p) return roleScreen();
  if (!hasConsent(p)) return consentScreen('pro', pid, () => proApp(pid, tab));
  redraw = () => proApp(pid, tab);
  if (['home', 'progress', 'profile'].includes(tab)) nextRefresh = () => proApp(pid, tab);
  const go = (t) => proApp(pid, t);
  if (tab === 'add') return proAddUser(p, go);
  if (tab === 'profile' || tab === 'profile-edit') return proProfile(p, go, tab === 'profile-edit');
  if (tab === 'progress') return proProgress(p, go);

  const users = store.usersOf(pid);
  const stats = users.map((u) => ({ u, s: userStats(u.id) }));
  const activeWeek = stats.filter(({ s }) => s.weekSessions > 0).length;
  const doneToday = stats.filter(({ s }) => s.sessions.some((x) => x.completed && isToday(x.date))).length;
  const weekEnd = ymd(addDays(new Date(), 6));
  const apptsWeek = upcoming(store.appointmentsFor(pid)).filter((a) => a.date <= weekEnd).length;
  // Who needs a nudge: has a plan but no workout for 3+ days, or stopped early last time.
  const attention = stats.map(({ u, s }) => {
    // Safety first: felt unwell, high pain or "too hard" in the last week.
    const flag = careFlags(s.sessions, exerciseName)[0];
    if (flag) return { u, why: flag.why, level: flag.level };
    if (!u.program.length) return null;
    const lastS = s.sessions[0];
    if (!s.last) return { u, why: t('Has a plan but has not started yet') };
    const days = Math.floor((Date.now() - new Date(s.last)) / DAY);
    if (days >= 3) return { u, why: t('No workout for {n} days', { n: days }) };
    if (lastS && !lastS.completed) return { u, why: t('Stopped {exercise} early {when}', { exercise: t(exerciseName(lastS.exerciseId)), when: ago(lastS.date).toLowerCase() }) };
    return null;
  }).filter(Boolean).sort((a, b) => (b.level ? FLAG_ORDER[b.level] : 0) - (a.level ? FLAG_ORDER[a.level] : 0));
  const cards = stats.map(({ u, s }, i) => {
    const status = !s.last ? [t('Not started'), 'muted'] : Date.now() - new Date(s.last) < 3 * DAY ? [t('Active'), 'good'] : [t('Check in'), 'warn'];
    const program = u.program.map((it) => `${t(exerciseName(it.exerciseId))} ${it.sets}×${it.reps}`).join(' · ') || t('No plan yet');
    return `<button class="card ${tint(i)} user-card" data-user="${u.id}" data-find="${esc((u.name + ' ' + u.code + ' ' + (u.username ?? '')).toLowerCase())}">
      <span class="uc-head">${avatarOf(u, 'lg')}<span class="pill ${status[1]}">${status[0]}</span></span>
      <strong>${esc(u.name)}</strong>
      <small>${u.age ? t('{age} yrs · ', { age: esc(u.age) }) : ''}${t('ID {code}', { code: esc(u.code) })}${u.username ? '' : t(' · No account yet')}</small>
      <small>${esc(program)}</small>
      <span class="card-foot"><span><small>${t('Last exercised')}</small><b>${ago(s.last)}</b></span>
        <span><small>${t('Full reps')}</small><b>${s.quality ?? '–'}${s.quality != null ? '%' : ''}</b></span></span>
    </button>`;
  }).join('');

  show(`
    <header class="greet">
      ${avatarOf(p, 'lg')}
      <div><b>${t('Hello, {name}', { name: esc(firstName(p.name)) })}</b><small>${todayLabel()}</small></div>
      <button class="round" id="addTop" aria-label="${t('Add patient')}">${icon('plus')}</button>
    </header>
    <section class="hero purple pro-hero">
      ${proArt('doctor', 'hero-art')}
      <h2>${t('Your patients')}</h2>
      <p>${t('{a} of {b} exercised this week', { a: activeWeek, b: users.length })}</p>
      <div class="faces">${users.slice(0, 3).map((u) => avatarOf(u)).join('')}${users.length > 3 ? `<span class="avatar more">+${users.length - 3}</span>` : ''}</div>
      <button class="btn dark" id="toProgress">${t("See everyone's progress")}</button>
    </section>
    <div class="tiles today-tiles">
      ${tile(t('Exercised today'), `${doneToday}/${users.length}`, 'green')}
      ${tile(t('Need a nudge'), attention.length, attention.length ? 'orange' : 'cyan')}
      ${tile(t('Check-ups this week'), apptsWeek, 'blue')}
    </div>
    ${attention.length ? `<h2 class="section-title">${t('Needs your attention')}</h2>
      <div class="list attention">${attention.map(({ u, why, level }) =>
        `<button class="list-row ${level ? 'flag-' + level : ''}" data-user="${u.id}">${avatarOf(u, 'sm')}<span><b>${esc(u.name)}</b><small>${level ? icon(level === 'urgent' ? 'alert' : 'heart', 16) + ' ' : ''}${esc(why)}</small></span>${icon('right', 20)}</button>`).join('')}</div>` : ''}
    ${apptList(upcoming(store.appointmentsFor(pid)).slice(0, 5), { showPatient: true, title: t('Upcoming check-ups') })}
    <h2 class="section-title">${t('Patients')}</h2>
    ${users.length > 2 ? `<label class="search">${icon('users', 22)}<input id="find" type="search" placeholder="${t('Find a patient by name or ID')}" aria-label="${t('Find a patient')}" autocomplete="off"></label>` : ''}
    <div class="stack" id="patientCards">${cards || `<div class="card pink empty-team">${proArt('coach', 'empty-art')}<strong>${t('No patients yet')}</strong>
      <small>${t('Add someone with their patient ID, or create a new patient.')}</small><button class="btn dark" id="addFirst">${icon('plus', 20)} ${t('Add a patient')}</button></div>`}</div>
    <p class="empty" id="noMatch" hidden>${t('No patient matches that.')}</p>
    ${tabbar(PRO_TABS, 'home')}
  `, () => {
    bindTabs(go);
    $('#addTop').onclick = () => go('add');
    $('#addFirst')?.addEventListener('click', () => go('add'));
    $('#toProgress').onclick = () => go('progress');
    $('#find')?.addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      let shown = 0;
      $$('#patientCards [data-find]').forEach((c) => { const on = !q || c.dataset.find.includes(q); c.hidden = !on; shown += on; });
      $('#noMatch').hidden = shown > 0;
    });
    $$('[data-user]').forEach((b) => (b.onclick = () => userDetail(pid, b.dataset.user)));
  });
}

// Check-up appointments as list rows. showPatient adds the patient's photo
// and name (and makes the row open their profile); canDelete adds a remove button.
const FLAG_ORDER = { urgent: 3, high: 2, medium: 1 };
const enTh = (o) => (lang === 'th' ? o.th : o.en);

function apptList(appts, { showPatient = false, canDelete = false, title = '' } = {}) {
  if (!appts.length) return title && !showPatient ? `<h2 class="section-title">${title}</h2><p class="empty">${t('No check-ups booked.')}</p>` : '';
  return `${title ? `<h2 class="section-title">${title}</h2>` : ''}<div class="list">${appts.map((a) => {
    const u = store.user(a.userId);
    const lead = showPatient ? avatarOf(u, 'sm') : icon('calendar');
    const body = `<span><b>${showPatient ? esc(u?.name ?? '') + ' · ' : ''}${fmtAppt(a)}</b><small>${esc([a.place, a.note].filter(Boolean).join(' · ') || t('Check-up'))}</small></span>`;
    if (showPatient) return `<button class="list-row" data-user="${a.userId}">${lead}${body}${icon('right', 20)}</button>`;
    return `<div class="list-row">${lead}${body}${canDelete ? `<button class="link danger-text" data-del-appt="${a.id}">${t('Cancel')}</button>` : ''}</div>`;
  }).join('')}</div>`;
}

function proAddUser(p, go) {
  show(`
    <header class="topbar"><span class="round-spacer"></span><h1>${t('Add patient')}</h1><span class="round-spacer"></span></header>
    <form id="linkForm" class="card cyan stack link-card">
      <strong>${t('Add by patient ID')}</strong>
      <small>${t('Patients who signed up themselves have a 4-digit patient ID. Ask them for it.')}</small>
      <input id="linkId" class="pid-input" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="••••" aria-label="${t('Patient ID')}" required>
      <p id="linkErr" class="error" role="alert"></p>
      <button class="btn dark" type="submit" id="linkGo">${icon('plus', 20)} ${t('Add patient')}</button>
    </form>
    <section class="hero green small pro-banner">${proArt('tablet', 'banner-art')}
      <h2>${t('New patient')}</h2>
      <p>${t('For someone without an account. They get a patient ID, and can sign up later with it to choose their own username and password.')}</p>
    </section>
    <form id="addForm" class="stack">
      <label class="photo-pick"><span id="photoPreview">${avatar('+', 'xl')}</span>
        <span><b>${t('Add a photo')}</b><small>${t('Optional. Helps you recognise them.')}</small></span>
        <input id="uPhoto" type="file" accept="image/*" hidden></label>
      <p id="photoErr" class="error" role="alert"></p>
      <label>${t('Name')}<input id="uName" required></label>
      <label>${t('Age')}<input id="uAge" type="number" min="1" max="100" inputmode="numeric"></label>
      <label>${t('Phone')}<input id="uPhone" type="tel" autocomplete="off"></label>
      <label>${t('Notes')}<textarea id="uNotes" rows="3" placeholder="${t('Health conditions, mobility aids…')}"></textarea></label>
      <button class="btn dark big" type="submit">${t('Add patient')}</button>
    </form>
    ${tabbar(PRO_TABS, 'add')}
  `, () => {
    bindTabs(go);
    let photo = null;
    $('#uPhoto').onchange = async (e) => {
      const file = e.target.files?.[0];
      e.target.value = ''; // so picking the same photo again still opens the frame
      if (!file) return;
      try {
        const picked = await photoFromFile(file);
        if (!picked) return;
        photo = picked;
        $('#photoPreview').innerHTML = avatarOf({ photo }, 'xl');
        $('#photoErr').textContent = '';
      } catch (err) {
        $('#photoErr').textContent = err.message;
      }
    };
    $('#linkForm').onsubmit = async (e) => {
      e.preventDefault();
      const code = $('#linkId').value.trim();
      if (!isPatientId(code)) return ($('#linkErr').textContent = t('The patient ID is 4 digits.'));
      let r = store.linkPatient(p.id, code);
      if (r.error && !store.userByCode(code) && p.online) {
        r = (await busy($('#linkGo'), () => linkOnlinePatient(p.id, code))) ?? r;
      }
      if (r.error) return ($('#linkErr').textContent = r.error);
      haptic();
      userDetail(p.id, r.user.id);
    };
    $('#addForm').onsubmit = (e) => {
      e.preventDefault();
      const u = store.addUser(p.id, { name: $('#uName').value, age: $('#uAge').value, phone: $('#uPhone').value, notes: $('#uNotes').value });
      if (photo) store.updateUser(u.id, { photo });
      userDetail(p.id, u.id);
    };
  });
}

function proProfile(p, go, editing = false) {
  const users = store.usersOf(p.id);
  const all = users.flatMap((u) => store.sessionsOf(u.id));
  const week = all.filter((s) => Date.now() - new Date(s.date) < 7 * DAY);
  const details = `
    <div class="list details">
      ${listRow('trophy', t('Role'), esc(p.role || t('Health practitioner')))}
      ${listRow('home', t('Clinic'), esc(p.clinic || t('Not set')))}
      ${listRow('note', t('Phone'), esc(p.phone || t('Not set')))}
      ${listRow('user', t('Email'), esc(p.email || t('Not set')))}
    </div>`;
  const form = `
    <form id="proForm" class="stack sheet">
      <label>${t('Name')}<input id="prName" required value="${esc(p.name)}"></label>
      <label>${t('Role')}<input id="prRole" placeholder="${t('Physiotherapist')}" value="${esc(p.role ?? '')}"></label>
      <label>${t('Clinic')}<input id="prClinic" value="${esc(p.clinic ?? '')}"></label>
      <label>${t('Phone')}<input id="prPhone" type="tel" value="${esc(p.phone ?? '')}"></label>
      <label>${t('Email')}<input id="prEmail" type="email" value="${esc(p.email ?? '')}"></label>
      ${p.online ? `<p class="hint">${t('You sign in with your account email. To change your password, sign out and use "Forgot password?".')}</p>` : `
      <label>${t('New PIN')} <small>${t('(leave blank to keep your PIN)')}</small><input id="prPin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" autocomplete="new-password"></label>
      <p class="hint">${t('You sign in with your name and PIN, so remember them if you change them.')}</p>`}
      <small class="video-err" id="proErr"></small>
      <div class="row"><button class="btn dark" type="submit">${t('Save details')}</button><button class="btn ghost" type="button" id="cancelPro">${t('Cancel')}</button></div>
    </form>`;
  show(`
    <header class="topbar"><span class="round-spacer"></span><h1>${t('Profile')}</h1><span class="round-spacer"></span></header>
    <div class="profile-head">
      <label class="photo-edit" aria-label="${t('Change your photo')}">${avatarOf(p, 'xl')}<span class="cam">${icon('camera', 14)}</span>
        <input id="proPhoto" type="file" accept="image/*" hidden></label>
      <div><b>${esc(p.name)}</b><small>${esc(p.role || t('Health practitioner'))}</small></div>
    </div>
    <small class="video-err" id="photoErr"></small>
    <div class="tiles">
      ${tile(t('Patients'), users.length, 'green')}
      ${tile(t('Workouts/wk'), week.length, 'cyan')}
      ${tile(t('Reps/wk'), week.reduce((n, s) => n + s.reps, 0), 'orange')}
    </div>
    <div class="row between"><h2 class="section-title">${t('Your details')}</h2>${editing ? '' : `<button class="btn ghost" id="editPro">${t('Edit')}</button>`}</div>
    ${editing ? form : details}
    ${companyCard()}
    <div class="list">
      ${listRow('users', t('Your patients'), tn(users.length, '{n} person', '{n} people'), 'id="toUsers"')}
      ${listRow('chart', t('Patients progress'), t('Everyone on one page'), 'id="toProgress"')}
      ${langRow()}
      ${textRow()}
      ${listRow('shield', t('Privacy'), t('Privacy notice and your consent'), 'id="privacy"')}
      ${demoTools(p.id) ? listRow('users', t('Demo patients'), t('Made-up patients with two months of workouts, for showing the app'), 'id="demo"') : ''}
      ${syncRow(p.online)}
      ${p.online && store.movablePractitioners().length ? listRow('upload', t('Move patients online'), t('Patients saved under a name and PIN on this phone'), 'id="move"') : ''}
      ${listRow('logout', t('Sign out'), t('Return to the start screen'), 'id="out"')}
    </div>
    ${tabbar(PRO_TABS, 'profile')}
  `, () => {
    bindTabs(go);
    $('#toUsers').onclick = () => go('home');
    $('#toProgress').onclick = () => go('progress');
    bindTextSize();
    bindLang();
    $('#privacy').onclick = () => privacyScreen('pro', p.id, () => { navDir = 'back'; go('profile'); });
    $('#out').onclick = roleScreen;
    if ($('#move')) $('#move').onclick = () => proMoveScreen(p.id, true);
    if ($('#demo')) $('#demo').onclick = () => demoScreen(p.id, () => { navDir = 'back'; go('profile'); });
    $('#proPhoto').onchange = async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const photo = await photoFromFile(file);
        if (!photo) return;
        store.updatePractitioner(p.id, { photo });
        go(editing ? 'profile-edit' : 'profile');
      } catch (err) {
        $('#photoErr').textContent = err.message;
      }
    };
    if (!editing) {
      $('#editPro').onclick = () => go('profile-edit');
      return;
    }
    $('#cancelPro').onclick = () => go('profile');
    $('#proForm').onsubmit = (e) => {
      e.preventDefault();
      const err = store.updatePractitioner(p.id, {
        name: $('#prName').value,
        role: $('#prRole').value.trim(),
        clinic: $('#prClinic').value.trim(),
        phone: $('#prPhone').value.trim(),
        email: $('#prEmail').value.trim(),
        pin: $('#prPin')?.value.trim() ?? '',
      });
      if (err) $('#proErr').textContent = err;
      else go('profile');
    };
  });
}

// Everyone's progress on one page. Each photo opens that patient's profile.
function proProgress(p, go, sort = 'attention') {
  redraw = () => proProgress(p, go, sort);
  const users = store.usersOf(p.id);
  const rows = users.map((u) => ({ u, s: userStats(u.id) }));
  if (sort === 'name') rows.sort((a, b) => a.u.name.localeCompare(b.u.name));
  else rows.sort((a, b) => (a.s.planPct ?? -1) - (b.s.planPct ?? -1) || String(a.s.last).localeCompare(String(b.s.last)));
  const active = rows.filter(({ s }) => s.weekSessions > 0).length;
  const withPlan = rows.filter(({ s }) => s.planPct != null);
  const avgPlan = withPlan.length ? Math.round(withPlan.reduce((n, { s }) => n + s.planPct, 0) / withPlan.length) : null;

  const cards = rows.map(({ u, s }, i) => {
    const pct = s.planPct ?? 0;
    const level = s.planPct == null ? 'muted' : pct >= 70 ? 'good' : pct >= 30 ? 'mid' : 'low';
    return `<article class="card ${tint(i)} prog-card">
      <div class="pc-head">
        <button class="photo-link" data-user="${u.id}" aria-label="${t("Open {name}'s profile", { name: esc(u.name) })}">${avatarOf(u, 'xl')}</button>
        <div class="pc-name"><button class="name-link" data-user="${u.id}">${esc(u.name)}</button>
          <small>${u.age ? t('{age} yrs · ', { age: esc(u.age) }) : ''}${s.last ? t('Last exercised {when}', { when: ago(s.last).toLowerCase() }) : t('Not exercised yet')}</small></div>
      </div>
      <div class="pc-bar"><span><small>${t('Plan done, last 7 days')}</small><b>${s.planPct != null ? pct + '%' : t('No plan')}</b></span>
        <div class="pbar ${level}" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div></div>
      <div class="pc-days" aria-label="${t('Days exercised in the last 7 days')}">${s.last7.map((d) =>
        `<span class="${d.done ? 'on' : ''}"><i></i><small>${d.date.toLocaleDateString(locale(), { weekday: 'narrow' })}</small></span>`).join('')}</div>
      <div class="pc-stats">
        <span><b>${s.weekReps}</b><small>${t('Reps')}</small></span>
        <span><b>${s.quality != null ? s.quality + '%' : '–'}</b><small>${t('Full range')}</small></span>
        <span><b>${s.bestSquat != null ? s.bestSquat + '°' : '–'}</b><small>${t('Best squat')}</small></span>
      </div>
    </article>`;
  }).join('');

  show(`
    <header class="topbar"><span class="round-spacer"></span><h1>${t('Patients progress')}</h1><span class="round-spacer"></span></header>
    <section class="hero cyan small pro-banner">${proArt('clipboard', 'banner-art')}
      <h2>${t('How everyone is doing')}</h2><p>${t('Plan done in the last 7 days, newest first by who needs help.')}</p></section>
    <div class="tiles">
      ${tile(t('Patients'), users.length, 'green')}
      ${tile(t('Active this week'), `${active}/${users.length}`, 'cyan')}
      ${tile(t('Avg plan done'), avgPlan != null ? avgPlan + '%' : '–', 'orange')}
    </div>
    ${users.length ? `<div class="face-strip">${rows.map(({ u }) =>
      `<button class="photo-link" data-user="${u.id}" aria-label="${t("Open {name}'s profile", { name: esc(u.name) })}">${avatarOf(u, 'lg')}<small>${esc(firstName(u.name))}</small></button>`).join('')}</div>` : ''}
    <div class="row between">
      <h2 class="section-title">${t('Everyone')}</h2>
      <div class="seg" role="group" aria-label="${t('Sort')}">
        <button data-sort="attention" aria-pressed="${sort === 'attention'}">${t('Needs attention')}</button>
        <button data-sort="name" aria-pressed="${sort === 'name'}">${t('A–Z')}</button>
      </div>
    </div>
    <div class="stack">${cards || `<p class="empty">${t('No patients yet. Tap + to add one.')}</p>`}</div>
    ${tabbar(PRO_TABS, 'progress')}
  `, () => {
    bindTabs(go);
    $$('[data-sort]').forEach((b) => (b.onclick = () => proProgress(p, go, b.dataset.sort)));
    $$('[data-user]').forEach((b) => (b.onclick = () => userDetail(p.id, b.dataset.user, 'progress')));
  });
}

function userDetail(pid, uidv, from = 'home', editing = false) {
  const u = store.user(uidv);
  if (!u) return proApp(pid, from);
  redraw = () => userDetail(pid, uidv, from, editing);
  let draft = structuredClone(u.program);
  const s = userStats(u.id);
  const appts = store.appointmentsOf(u.id);
  const reopen = (edit = false) => userDetail(pid, u.id, from, edit);

  const history = s.sessions.slice(0, 20).map((x) => listRow(
    'activity',
    `${esc(t(exerciseName(x.exerciseId)))}${x.unwell ? ` <span class="pill danger">${t('Felt unwell')}</span>` : x.completed ? '' : ` <span class="pill warn">${t('Stopped')}</span>`}`,
    t('{date} · {r}/{t} reps · {p} not counted · best {angle} · {min}', { date: fmtDate(x.date), r: x.reps, t: x.targetSets * x.targetReps, p: x.partials, angle: x.bestAngle != null ? Math.round(x.bestAngle) + '°' : '–', min: minutes(x.durationSec) }) + checkText(x),
  )).join('');
  const flags = careFlags(s.sessions, exerciseName);
  const checks = s.sessions.filter((x) => x.pain != null).slice(0, 14).reverse();
  const lastCheck = s.sessions.find((x) => x.pain != null || x.effort);

  // The next two weeks, day by day: planned exercises and check-ups.
  const ahead = [...Array(14)].map((_, i) => {
    const d = addDays(new Date(), i);
    const items = itemsOn(u.program, d);
    const dayAppts = appts.filter((a) => a.date === ymd(d));
    if (!items.length && !dayAppts.length) return '';
    return `<div class="ahead-row ${i === 0 ? 'today' : ''}">
      <span class="ahead-day"><b>${i === 0 ? t('Today') : dayName(d)}</b><small>${d.getDate()}</small></span>
      <span class="ahead-items">${items.map((it, k) => `<span class="pill ${tint(u.program.indexOf(it))}">${t(exerciseName(it.exerciseId))} ${it.sets}×${it.reps}</span>`).join('')}
        ${dayAppts.map((a) => `<span class="pill appt">${t('Check-up {time}', { time: a.time ? esc(a.time) : '' })}</span>`).join('')}</span>
    </div>`;
  }).join('');

  const profileView = `
    <div class="list details">
      ${listRow('user', t('Account'), u.username ? t('Username {u}', { u: esc(u.username) }) + (u.pinLogin ? t(' · password {code} (their patient ID)', { code: esc(u.code) }) : '') : t('No account yet. They can sign up with patient ID {code}.', { code: esc(u.code) }))}
      ${(u.passHash || u.pinLogin) && !u.authUid ? listRow('lock', t('Set a new password'), t('If they forgot theirs'), 'id="setPw"') : ''}
      ${listRow('user', t('Age'), u.age ? t('{n} years old', { n: esc(u.age) }) : t('Not set'))}
      ${listRow('note', t('Phone'), esc(u.phone || t('Not set')))}
      ${listRow('bell', t('Daily reminder'), u.reminder?.on ? t('Every day at {time} (set by the patient)', { time: fmtTime(u.reminder.time) }) : t('Off (the patient can turn it on in their Profile)'))}
      ${listRow('activity', t('Notes'), esc(u.notes || t('None')))}
    </div>`;
  const profileForm = `
    <form id="profileForm" class="stack sheet">
      <label>${t('Name')}<input id="pName" required value="${esc(u.name)}"></label>
      <label>${t('Age')}<input id="pAge" type="number" min="1" max="100" inputmode="numeric" value="${esc(u.age ?? '')}"></label>
      <label>${t('Phone')}<input id="pPhone" type="tel" value="${esc(u.phone ?? '')}"></label>
      <label>${t('Notes')}<textarea id="pNotes" rows="3" placeholder="${t('Health conditions, mobility aids…')}">${esc(u.notes)}</textarea></label>
      <div class="row"><button class="btn dark" type="submit">${t('Save details')}</button><button class="btn ghost" type="button" id="cancelEdit">${t('Cancel')}</button></div>
    </form>`;

  show(`
    ${backHeader(t('Patient'))}
    <div class="profile-head">
      <label class="photo-edit" aria-label="${t('Change photo')}">${avatarOf(u, 'xl')}<span class="cam">${icon('camera', 14)}</span>
        <input id="photo" type="file" accept="image/*" hidden></label>
      <div><b>${esc(u.name)}</b><small>${u.age ? t('{n} years old', { n: esc(u.age) }) : t('Age not set')}</small></div>
      <div class="code-chip"><small>${t('Patient ID')}</small><b>${esc(u.code)}</b></div>
    </div>
    <div class="tiles">
      ${tile(t('Last active'), ago(s.last), 'green')}
      ${tile(t('Plan, 7 days'), s.planPct != null ? s.planPct + '%' : '–', 'cyan')}
      ${tile(t('Full range'), s.quality != null ? s.quality + '%' : '–', 'orange')}
    </div>
    <button class="btn dark wide report-btn" id="report">${icon('print', 22)} ${t('Progress report (print or PDF)')}</button>

    <h2 class="section-title">${t('How they feel')}</h2>
    <section class="sheet feel">
      ${flags.length ? `<div class="list">${flags.map((f) => `<div class="list-row flag-${f.level}">${icon(f.level === 'urgent' ? 'alert' : 'heart')}<span><b>${esc(f.why)}</b><small>${t(f.kind === 'unwell' ? 'They pressed “Stop, I feel unwell”.' : f.kind === 'effort' ? 'Consider easing the plan.' : 'Check in before their next workout.')}</small></span></div>`).join('')}</div>` : ''}
      ${checks.length ? `<h3>${t('Pain after each workout')} <small>${t('(last {n})', { n: checks.length })}</small></h3>${painChart(checks)}` : `<p class="empty">${t('No pain checks yet. Patients rate pain and effort after each workout.')}</p>`}
      ${lastCheck ? `<p class="hint">${t('Last check, {date}:', { date: fmtDate(lastCheck.date).toLowerCase() })} ${lastCheck.pain != null ? t('pain {n}/10 ({word})', { n: lastCheck.pain, word: enTh(painWord(lastCheck.pain)).toLowerCase() }) : t('no pain rating')}${lastCheck.effort ? t(' · felt {effort}', { effort: effortLabel(lastCheck.effort).toLowerCase() }) : ''}</p>` : ''}
    </section>

    <div class="row between"><h2 class="section-title">${t('Profile')}</h2>${editing ? '' : `<button class="btn ghost" id="editProfile">${t('Edit')}</button>`}</div>
    ${editing ? profileForm : profileView}

    <h2 class="section-title">${t('Next 2 weeks')}</h2>
    <div class="ahead sheet">${ahead || `<p class="empty">${t('Nothing planned. Add exercises below and choose their days.')}</p>`}</div>

    <div class="row between plan-head"><h2 class="section-title">${t('Plan')} <span class="count-pill" id="planCount"></span></h2>
      <button class="link" id="toggleAll" type="button"></button></div>
    <p class="hint">${t('Tap an exercise to open its setup. Tap again to fold it away.')}</p>
    <div id="program" class="stack"></div>
    <div class="row">
      <button class="btn ghost" id="addEx">${icon('plus', 20)} ${t('Add exercise')}</button>
      <button class="btn dark" id="saveProg">${t('Save plan')}</button>
    </div>
    <p id="saved" class="ok" role="status"></p>

    ${apptList(upcoming(appts), { canDelete: true, title: t('Check-ups') })}
    <form id="apptForm" class="sheet stack appt-form">
      <b>${t('Book a check-up')}</b>
      <div class="grid2">
        <label>${t('Date')}<input id="aDate" type="date" min="${ymd()}" required></label>
        <label>${t('Time')}<input id="aTime" type="time" required value="10:00"></label>
      </div>
      <label>${t('Place')}<input id="aPlace" placeholder="${t('Clinic, room 2')}"></label>
      <label>${t("What it's for")}<input id="aNote" placeholder="${t('Review progress')}"></label>
      <button class="btn dark" type="submit">${icon('plus', 20)} ${t('Add check-up')}</button>
    </form>

    <h2 class="section-title">${t('Calendar')}</h2>
    <section class="sheet" id="cal"></section>

    <h2 class="section-title">${t('History')}</h2>
    <div class="list">${history || `<p class="empty">${t('No sessions yet.')}</p>`}</div>

    <button class="btn danger" id="del">${icon('trash', 20)} ${t('Remove patient')}</button>
  `, () => {
    $('#back').onclick = () => proApp(pid, from);
    $('#report').onclick = () => reportScreen(pid, u.id, () => reopen(false));
    $('#photo').onchange = async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const photo = await photoFromFile(file);
        if (!photo) return;
        store.updateUser(u.id, { photo });
        reopen(editing);
      } catch (err) {
        alert(err.message);
      }
    };
    if (editing) {
      $('#cancelEdit').onclick = () => reopen(false);
      $('#profileForm').onsubmit = (e) => {
        e.preventDefault();
        store.updateUser(u.id, {
          name: $('#pName').value.trim() || u.name,
          age: cleanAge($('#pAge').value),
          phone: $('#pPhone').value.trim(),
          notes: $('#pNotes').value,
        });
        reopen(false);
      };
    } else {
      $('#editProfile').onclick = () => reopen(true);
      if ((u.passHash || u.pinLogin) && !u.authUid) $('#setPw').onclick = () => openSheet(`
        <h2>${t('New password for {name}', { name: esc(firstName(u.name)) })}</h2>
        <form id="pwForm" class="stack">
          <label>${t('New password')}<input id="npw" autocomplete="off" minlength="${MIN_PASSWORD}" required></label>
          <p class="hint">${t('Tell {name} this password. They sign in with username {u}.', { name: esc(firstName(u.name)), u: `<b>${esc(u.username)}</b>` })}</p>
          <p id="pwErr" class="error" role="alert"></p>
          <button class="btn dark big" type="submit">${t('Save password')}</button>
        </form>`, (sheet) => {
        sheet.querySelector('#pwForm').onsubmit = async (e) => {
          e.preventDefault();
          const pw = sheet.querySelector('#npw').value;
          if (pw.length < MIN_PASSWORD) return (sheet.querySelector('#pwErr').textContent = t('At least {n} characters.', { n: MIN_PASSWORD }));
          await store.setPassword(u.id, pw);
          closeSheet();
          $('#saved').textContent = t('New password saved for {name}.', { name: u.name });
          $('#saved').scrollIntoView({ block: 'center' });
        };
      });
    }
    mountCalendar($('#cal'), s.sessions, { appointments: appts, program: u.program });

    const ex0 = (i) => EXERCISES[draft[i].exerciseId];
    // Show the rules actually used, after clamping and ordering.
    const syncCustom = (i) => {
      if (draft[i].level !== 'custom') return;
      draft[i].custom = rulesToCustom(ex0(i), draft[i]);
      const card = $(`#program [data-i="${i}"]`);
      for (const f of customFields(ex0(i))) {
        const input = card.querySelector(`[data-c="${f.key}"]`);
        if (input) input.value = draft[i].custom[f.key] / (f.scale ?? 1);
      }
    };
    // Each exercise folds down to one row; open rows show the full setup.
    const open = new Set();
    const planSummary = (item) => {
      const ex = EXERCISES[item.exerciseId];
      return `${t('{s} × {r} reps', { s: item.sets, r: item.reps })} · ${proTargetText(ex, item)} · ${scheduleText(item)}`;
    };
    // Puts the item's target into both the slider and the number box.
    const showTarget = (i) => {
      const card = $(`#program [data-i="${i}"]`);
      if (!card) return;
      const ex = ex0(i), v = itemTarget(ex, draft[i]), personal = isPersonalTarget(ex, draft[i]);
      card.querySelectorAll('[data-f=target]').forEach((el) => (el.value = v));
      card.querySelector('.tgt-set').classList.toggle('personal', personal);
      card.querySelector('[data-reset-target]').hidden = !personal;
      refreshHead(i);
    };
    const refreshHead = (i) => {
      const el = $(`#program [data-i="${i}"] .acc-sum`);
      if (el) el.textContent = planSummary(draft[i]);
    };
    const setOpen = (i, on) => {
      const card = $(`#program [data-i="${i}"]`);
      if (!card) return;
      on ? open.add(draft[i].id) : open.delete(draft[i].id);
      card.classList.toggle('open', on);
      card.querySelector('.acc-head').setAttribute('aria-expanded', on);
      updateToggleAll();
    };
    const updateToggleAll = () => {
      $('#planCount').textContent = tn(draft.length, '{n} exercise', '{n} exercises');
      const anyOpen = draft.some((it) => open.has(it.id));
      $('#toggleAll').textContent = anyOpen ? t('Fold all') : t('Open all');
      $('#toggleAll').hidden = !draft.length;
    };
    const renderProgram = () => {
      $('#program').innerHTML = draft.map((item, i) => {
        const ex = EXERCISES[item.exerciseId];
        const days = item.days?.length ? item.days : ALL_DAYS;
        const isOpen = open.has(item.id);
        return `<div class="card ${tint(i)} prog-item acc ${isOpen ? 'open' : ''}" data-i="${i}">
          <button type="button" class="acc-head" aria-expanded="${isOpen}" aria-controls="acc-${i}">
            <span class="acc-num">${i + 1}</span>${figure(item.exerciseId, 'mini')}
            <span class="acc-title"><b>${esc(t(ex.name))}</b><small class="acc-sum">${esc(planSummary(item))}</small></span>
            <span class="acc-chev" aria-hidden="true">${icon('right', 22)}</span>
          </button>
          <div class="acc-body" id="acc-${i}"><div class="acc-inner">
          <div class="prog-top">
            <label>${t('Exercise')}<select data-f="exerciseId">
              ${Object.values(EXERCISES).map((e) => `<option value="${e.id}" ${e.id === item.exerciseId ? 'selected' : ''}>${t(e.name)}</option>`).join('')}
            </select></label></div>
          <small class="ex-about">${esc(t(ex.about))}</small>
          <div class="grid2">
            <label>${t('Sets')}<input type="number" min="1" max="10" data-f="sets" value="${item.sets}"></label>
            <label>${t('Reps')}<input type="number" min="1" max="50" data-f="reps" value="${item.reps}"></label>
          </div>
          ${targetEditor(ex, item)}
          <label>${t('Counting')}
            <select data-f="level">${Object.entries(STRICTNESS).map(([k, v]) =>
              `<option value="${k}" ${k === (item.level ?? 'standard') ? 'selected' : ''}>${t('{level}: hold {h}s, at least {m}s per rep', { level: t(v.label), h: v.holdMs / 1000, m: v.minRepMs / 1000 })}</option>`).join('')}
              <option value="custom" ${item.level === 'custom' ? 'selected' : ''}>${t('Custom: set each rule yourself')}</option></select></label>
          ${item.level === 'custom' ? customEditor(ex, item) : ''}
          <fieldset class="days"><legend>${t('Days')}</legend>
            ${ALL_DAYS.map((d) => `<button type="button" class="day-chip" data-day="${d}" aria-pressed="${days.includes(d)}" aria-label="${dayName(new Date(2024, 0, 7 + d), true)}">${weekdayLetters()[d]}</button>`).join('')}
          </fieldset>
          <div class="grid2">
            <label>${t('Starts')}<input type="date" data-f="startDate" value="${esc(item.startDate ?? '')}"></label>
            <label>${t('Ends')}<input type="date" data-f="endDate" value="${esc(item.endDate ?? '')}"></label>
          </div>
          <label>${t('Instruction video link')} <small>${t('(YouTube, Vimeo or .mp4)')}</small>
            <input type="url" inputmode="url" data-f="video" value="${esc(item.video ?? EXERCISES[item.exerciseId].video ?? '')}" placeholder="https://youtu.be/…"></label>
          <small class="video-err" data-err="${i}"></small>
          <div class="row between"><span></span><button class="link danger-text" data-remove="${i}">${t('Remove')}</button></div>
          </div></div>
        </div>`;
      }).join('') || `<p class="empty">${t('No exercises assigned.')}</p>`;
      updateToggleAll();
      $$('#program .acc-head').forEach((h) => (h.onclick = () => {
        const i = Number(h.closest('[data-i]').dataset.i);
        setOpen(i, !open.has(draft[i].id));
      }));
      $$('#program [data-f]').forEach((el) => {
        el.onchange = () => {
          const i = Number(el.closest('[data-i]').dataset.i);
          const f = el.dataset.f;
          if (f === 'exerciseId') {
            // Swap in the new exercise's default video unless a custom link was set.
            if (draft[i].video == null || draft[i].video === EXERCISES[draft[i].exerciseId].video) draft[i].video = undefined;
            draft[i].exerciseId = el.value;
            draft[i].target = EXERCISES[el.value].defaultTarget;
            draft[i].custom = draft[i].level === 'custom' ? rulesToCustom(EXERCISES[el.value], { ...draft[i], level: 'standard' }) : null;
            renderProgram();
          } else if (f === 'video') {
            const ok = !el.value.trim() || parseVideo(el.value);
            draft[i].video = ok ? el.value.trim() : draft[i].video;
            $(`[data-err="${i}"]`).textContent = ok ? '' : t('That link does not look like a video. Paste a YouTube, Vimeo or .mp4 link.');
          } else if (f === 'level') {
            // Start custom rules from whatever the item was counting with.
            if (el.value === 'custom' && !draft[i].custom) draft[i].custom = rulesToCustom(ex0(i), draft[i]);
            draft[i].level = el.value;
            renderProgram();
          } else if (f === 'startDate' || f === 'endDate') {
            draft[i][f] = el.value;
          } else {
            const ex = EXERCISES[draft[i].exerciseId];
            const [lo, hi] = f === 'target' ? ex.targetRange : f === 'sets' ? [1, 10] : [1, 50];
            const v = Math.min(hi, Math.max(lo, Math.round(Number(el.value) || lo)));
            draft[i][f] = v;
            el.value = v;
            if (f === 'target') { showTarget(i); syncCustom(i); }
          }
          refreshHead(i);
          $('#saved').textContent = '';
        };
      });
      // Live feedback while the slider moves; the change handler then tidies up.
      $$('#program input[type=range][data-f=target]').forEach((el) => (el.oninput = () => {
        const i = Number(el.closest('[data-i]').dataset.i);
        draft[i].target = Number(el.value);
        showTarget(i);
      }));
      $$('#program [data-reset-target]').forEach((b) => (b.onclick = () => {
        const i = Number(b.closest('[data-i]').dataset.i);
        draft[i].target = ex0(i).defaultTarget;
        showTarget(i);
        syncCustom(i);
        $('#saved').textContent = '';
      }));
      $$('#program [data-c]').forEach((el) => {
        el.onchange = () => {
          const i = Number(el.closest('[data-i]').dataset.i);
          const field = customFields(ex0(i)).find((c) => c.key === el.dataset.c);
          const n = Number(el.value);
          if (el.value !== '' && !Number.isNaN(n)) {
            const v = Math.min(field.max, Math.max(field.min, n));
            draft[i].custom = { ...draft[i].custom, [field.key]: Math.round(v * (field.scale ?? 1)) };
          }
          syncCustom(i);
          $('#saved').textContent = '';
        };
      });
      $$('#program [data-day]').forEach((b) => (b.onclick = () => {
        const i = Number(b.closest('[data-i]').dataset.i);
        const d = Number(b.dataset.day);
        const days = new Set(draft[i].days?.length ? draft[i].days : ALL_DAYS);
        if (days.has(d)) {
          if (days.size === 1) return; // keep at least one day
          days.delete(d);
        } else days.add(d);
        draft[i].days = [...days].sort();
        b.setAttribute('aria-pressed', days.has(d));
        refreshHead(i);
        $('#saved').textContent = '';
      }));
      $$('#program [data-remove]').forEach((b) => (b.onclick = () => { draft.splice(Number(b.dataset.remove), 1); renderProgram(); }));
    };
    renderProgram();

    $('#addEx').onclick = () => {
      const item = store.newProgramItem('squat', EXERCISES.squat.defaultTarget);
      draft.push(item);
      open.add(item.id);
      renderProgram();
      $(`#program [data-i="${draft.length - 1}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    $('#toggleAll').onclick = () => {
      const anyOpen = draft.some((it) => open.has(it.id));
      draft.forEach((_, i) => setOpen(i, !anyOpen));
    };
    $('#saveProg').onclick = () => {
      const bad = draft.find((it) => it.startDate && it.endDate && it.endDate < it.startDate);
      if (bad) return ($('#saved').textContent = t('{exercise}: the end date is before the start date.', { exercise: t(exerciseName(bad.exerciseId)) }));
      store.updateUser(u.id, { program: structuredClone(draft) });
      reopen(editing);
      $('#saved').textContent = t('Saved. {name} will see this plan next time they open the app.', { name: u.name });
      $('#saved').scrollIntoView({ block: 'center' });
    };
    $('#apptForm').onsubmit = (e) => {
      e.preventDefault();
      store.addAppointment({
        userId: u.id,
        practitionerId: pid,
        date: $('#aDate').value,
        time: $('#aTime').value,
        place: $('#aPlace').value.trim(),
        note: $('#aNote').value.trim(),
      });
      reopen(editing);
    };
    $$('[data-del-appt]').forEach((b) => (b.onclick = () => {
      if (confirm(t('Cancel this check-up?'))) { store.deleteAppointment(b.dataset.delAppt); reopen(editing); }
    }));
    $('#del').onclick = () => {
      if (confirm(t('Remove {name} and all their history?', { name: u.name }))) { store.deleteUser(u.id); proApp(pid, from); }
    };
  });
}

// Pain and effort shown on history rows.
const checkText = (x) => [
  x.pain != null ? t(' · pain {n}/10', { n: x.pain }) : '',
  x.effort ? ` · ${effortLabel(x.effort).toLowerCase()}` : '',
  x.unwell && x.unwellReasons?.length ? ` · ${reasonText(x.unwellReasons)}` : '',
].join('');

// Pain 0-10 after each workout, oldest on the left. One bar per check;
// bars at the "high" line or above are red, and the line is labelled.
function painChart(points, { w = 320, h = 150 } = {}) {
  const left = 22, right = 32, top = 12, bottom = 22;
  const pw = w - left - right, ph = h - top - bottom;
  const slot = pw / Math.max(points.length, 7);
  const bw = Math.min(26, slot - 4);
  const y = (v) => top + ph - (v / 10) * ph;
  const day = (p) => new Date(p.date).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  const bar = (p, i) => {
    const x = left + i * slot + (slot - bw) / 2;
    const v = Math.max(p.pain, 0.15);
    const y0 = y(0), y1 = y(v), r = Math.min(4, (y0 - y1) / 2, bw / 2);
    const d = `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + bw - r}Q${x + bw},${y1} ${x + bw},${y1 + r}V${y0}Z`;
    const label = `${day(p)} · ${t(exerciseName(p.exerciseId))}${t(' · pain {n}/10', { n: p.pain })}`;
    return `<g class="pc-bar"><rect x="${left + i * slot}" y="${top}" width="${slot}" height="${ph}" fill="transparent"><title>${esc(label)}</title></rect>
      <path d="${d}" class="${p.pain >= PAIN_HIGH ? 'hi' : ''}"><title>${esc(label)}</title></path></g>`;
  };
  const last = points[points.length - 1];
  const lastX = left + (points.length - 1) * slot + slot / 2;
  return `<figure class="pain-chart"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${t('Pain after each workout: {list} out of 10', { list: points.map((p) => p.pain).join(', ') })}">
    ${[0, 5, 10].map((v) => `<line x1="${left}" x2="${w - right}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${left - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    <line x1="${left}" x2="${w - right}" y1="${y(PAIN_HIGH)}" y2="${y(PAIN_HIGH)}" class="hi-line"/>
    <text x="${w - 2}" y="${y(PAIN_HIGH) + 4}" text-anchor="end" class="hi-text">${t('High')}</text>
    ${points.map(bar).join('')}
    <text x="${lastX}" y="${y(last.pain) - 5}" text-anchor="middle" class="val">${last.pain}</text>
    <text x="${left}" y="${h - 5}" class="axis">${day(points[0])}</text>
    ${points.length > 1 ? `<text x="${w - right}" y="${h - 5}" text-anchor="end" class="axis">${day(last)}</text>` : ''}
  </svg></figure>`;
}

// One-page progress report for a patient, made to print or save as a PDF.
function reportScreen(pid, uidv, onBack, days = 30) {
  redraw = () => reportScreen(pid, uidv, onBack, days);
  const u = store.user(uidv);
  if (!u) return onBack();
  const pro = store.practitioner(u.practitionerId ?? pid);
  const all = store.sessionsOf(u.id);
  const r = reportData(u, all, days);
  const fmt = (d) => new Date(d + 'T00:00').toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
  const exRows = r.exercises.map((e) => {
    const ex = EXERCISES[e.exerciseId];
    const better = e.first != null && e.last != null && e.first !== e.last ? (ex.direction < 0 ? e.last < e.first : e.last > e.first) : null;
    return `<tr><td>${esc(t(ex?.name ?? e.exerciseId))}</td><td>${e.completed}/${e.sessions}</td><td>${e.reps}</td>
      <td>${e.reps + e.partials ? Math.round((e.reps / (e.reps + e.partials)) * 100) + '%' : '–'}</td>
      <td>${e.target != null ? (ex?.direction < 0 ? '≤' : '≥') + e.target + '°' : '–'}</td>
      <td>${e.avg != null ? e.avg + '°' : '–'}</td>
      <td>${e.first != null ? `${e.first}° → ${e.last}°${better == null ? '' : better ? ` <span class="pill good">${t('better')}</span>` : ` <span class="pill warn">${t('less')}</span>`}` : '–'}</td></tr>`;
  }).join('');
  const effortTotal = Object.values(r.effort).reduce((a, b) => a + b, 0);
  show(`
    <header class="topbar no-print">
      <button class="round" id="back" aria-label="Back">${icon('left')}</button>
      <h1>${t('Progress report')}</h1>
      <button class="round" id="print" aria-label="${t('Print or save as PDF')}">${icon('print')}</button>
    </header>
    <div class="seg no-print report-range" aria-label="${t('Period')}">
      ${[30, 90].map((d) => `<button data-days="${d}" aria-pressed="${d === days}">${t('Last {n} days', { n: d })}</button>`).join('')}
    </div>
    <article class="report">
      <header class="rp-head">
        <img src="logo/wordmark.png" alt="MoveWell" class="rp-logo">
        <div><h1>${t('Progress report')}</h1><small>${fmt(r.from)} – ${fmt(r.to)} ${t('({n} days)', { n: days })}</small></div>
      </header>
      <section class="rp-who">
        <div><small>${t('Patient')}</small><b>${esc(u.name)}</b><span>${u.age ? t('{n} years', { n: esc(u.age) }) + ' · ' : ''}${t('Patient ID {code}', { code: esc(u.code) })}</span></div>
        <div><small>${t('Practitioner')}</small><b>${esc(pro?.name ?? '–')}</b><span>${esc([pro?.role, pro?.clinic].filter(Boolean).join(' · ') || ' ')}</span></div>
      </section>
      <section class="rp-tiles">
        ${[['Workouts done', r.workouts], ['Plan followed', r.plan != null ? r.plan + '%' : '–'], ['Active days', `${r.activeDays}/${days}`],
          ['Reps', r.reps], ['Full-range reps', r.quality != null ? r.quality + '%' : '–'], ['Streak now / best', t('{a} / {b} days', { a: r.streak.current, b: r.streak.best })]]
          .map(([k, v]) => `<div><small>${t(k)}</small><b>${v}</b></div>`).join('')}
      </section>
      <h2>${t('Exercises')}</h2>
      ${exRows ? `<table class="rp-table"><thead><tr>${['Exercise', 'Finished', 'Reps', 'Full range', 'Target', 'Avg best', 'First → last'].map((h) => `<th>${t(h)}</th>`).join('')}</tr></thead><tbody>${exRows}</tbody></table>`
        : `<p class="empty">${t('No workouts in this period.')}</p>`}
      <div class="rp-cols">
        <section><h2>${t('Pain after workouts')}</h2>
          ${r.pain.length ? painChart(r.pain.slice(-30), { w: 360, h: 150 }) + `<p class="hint">${tn(r.pain.length, 'Average {avg}/10 over {n} check. 0 = no pain, 10 = worst pain.', 'Average {avg}/10 over {n} checks. 0 = no pain, 10 = worst pain.', { avg: r.painAvg })}</p>` : `<p class="empty">${t('No pain checks in this period.')}</p>`}
        </section>
        <section><h2>${t('How hard it felt')}</h2>
          ${effortTotal ? `<div class="rp-effort">${EFFORT.map((e) => `<div><span>${enTh(e)}</span><i style="--w:${Math.round((r.effort[e.id] / effortTotal) * 100)}%"></i><b>${r.effort[e.id]}</b></div>`).join('')}</div>` : `<p class="empty">${t('No effort ratings in this period.')}</p>`}
        </section>
      </div>
      <h2>${t('Safety')}</h2>
      ${r.unwell.length ? `<ul class="rp-list">${r.unwell.map((x) => `<li><b>${new Date(x.date).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}</b> ${t('Felt unwell during {ex}', { ex: esc(t(exerciseName(x.exerciseId))) })}${x.unwellReasons?.length ? ` (${esc(reasonText(x.unwellReasons))})` : ''}</li>`).join('')}</ul>`
        : `<p>${t('No “I feel unwell” stops.')}</p>`}
      <p class="hint">${tn(r.stopped, '{n} workout stopped early.', '{n} workouts stopped early.')}</p>
      ${u.notes ? `<h2>${t('Notes')}</h2><p>${esc(u.notes)}</p>` : ''}
      <footer class="rp-foot">${t('Made with MoveWell on {date}. Angles are measured by the phone camera and are a guide, not a clinical measurement.', { date: new Date().toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) })}</footer>
    </article>
    <button class="btn dark big wide no-print" id="print2">${icon('print', 22)} ${t('Print or save as PDF')}</button>
  `, () => {
    $('#back').onclick = onBack;
    $('#print').onclick = $('#print2').onclick = () => window.print();
    $$('[data-days]').forEach((b) => (b.onclick = () => reportScreen(pid, uidv, onBack, Number(b.dataset.days))));
  });
}

// ---------- user ----------

const USER_TABS = [
  { id: 'home', icon: 'home', label: 'Home' },
  { id: 'calendar', icon: 'calendar', label: 'Calendar' },
  { id: 'progress', icon: 'chart', label: 'Progress' },
  { id: 'profile', icon: 'user', label: 'Profile' },
];

function userApp(uidv, tab = 'home') {
  const u = store.user(uidv);
  if (!u) return roleScreen();
  if (!hasConsent(u)) return consentScreen('user', uidv, () => userApp(uidv, tab));
  nextRefresh = () => userApp(uidv, tab);
  redraw = () => userApp(uidv, tab);
  const go = (to) => userApp(uidv, to);
  const s = userStats(u.id);
  const pro = store.practitioner(u.practitionerId);
  const doneToday = (item) => s.sessions.some((x) => x.programItemId === item.id && x.completed && isToday(x.date));
  const appts = store.appointmentsOf(u.id);
  const nextAppt = upcoming(appts)[0];
  scheduleReminder(u);

  if (tab === 'calendar') {
    return show(`
      <header class="topbar"><span class="round-spacer"></span><h1>${t('Calendar')}</h1><span class="round-spacer"></span></header>
      <section class="sheet" id="cal"></section>
      ${tabbar(USER_TABS, 'calendar')}
    `, () => { bindTabs(go); mountCalendar($('#cal'), s.sessions, { appointments: appts, program: u.program }); });
  }

  if (tab === 'progress') {
    const rows = s.sessions.slice(0, 20).map((x) => listRow(
      'activity',
      `${esc(t(exerciseName(x.exerciseId)))}${x.completed ? '' : ` <span class="pill warn">${t('Stopped')}</span>`}`,
      t('{date} · {n} reps · {min}', { date: fmtDate(x.date), n: x.reps, min: minutes(x.durationSec) }) + (x.pain != null ? t(' · pain {n}/10', { n: x.pain }) : '') + (x.unwell ? t(' · felt unwell') : ''),
    )).join('');
    return show(`
      <header class="topbar"><span class="round-spacer"></span><h1>${t('Progress')}</h1><span class="round-spacer"></span></header>
      <div class="tiles">
        ${tile(t('Workouts this week'), s.weekCompleted, 'green')}
        ${tile(t('Reps this week'), s.weekReps, 'cyan')}
        ${tile(t('Full range'), s.quality != null ? s.quality + '%' : '–', 'orange')}
      </div>
      <h2 class="section-title">${t('Recent workouts')}</h2>
      <div class="list">${rows || `<p class="empty">${t('No workouts yet. Your first one will show here.')}</p>`}</div>
      ${tabbar(USER_TABS, 'progress')}
    `, () => bindTabs(go));
  }

  if (tab === 'profile') {
    return show(`
      <header class="topbar"><span class="round-spacer"></span><h1>${t('Profile')}</h1><span class="round-spacer"></span></header>
      <div class="profile-head">${avatarOf(u, 'xl')}<div><b>${esc(u.name)}</b><small>${u.age ? t('{n} years old', { n: esc(u.age) }) + ' · ' : ''}${t('Patient ID {code}', { code: esc(u.code) })}</small></div></div>
      <p class="hint">${t('Your practitioner keeps your details up to date. Ask them if anything needs changing.')}</p>
      <div class="tiles">
        ${tile(t('Workouts'), s.sessions.filter((x) => x.completed).length, 'green')}
        ${tile(t('Best squat'), s.bestSquat != null ? s.bestSquat + '°' : '–', 'cyan')}
        ${tile(t('This week'), t('{n} reps', { n: s.weekReps }), 'orange')}
      </div>
      <div class="list">
        ${listRow('activity', t('Physical activity'), ago(s.last), 'id="toCal"')}
        ${listRow('note', t('Statistics'), t('This week: {n} reps', { n: s.weekReps }), 'id="toProg"')}
        ${listRow('calendar', t('Next check-up'), nextAppt ? fmtAppt(nextAppt) : t('None booked'), nextAppt ? 'id="toCal2"' : '')}
        ${u.username ? listRow('note', t('Sign-in email'), esc(u.email || u.username), 'id="changeEmail"') : ''}
        ${listRow('trophy', t('Practitioner'), esc(pro?.name ?? t('Not linked yet. Give them your patient ID {code}.', { code: u.code })))}
        ${listRow(voice.enabled ? 'volume' : 'mute', 'Sound · เสียงพูด', soundSummary(), 'data-coach')}
        ${listRow(voice.subtitles === 'off' ? 'nocap' : 'caption', 'Subtitles · คำบรรยาย', subSummary(), 'data-coach')}
        ${listRow('bell', 'Daily reminder · เตือนทุกวัน', reminderText(u), 'id="remRow"')}
        ${langRow()}
        ${textRow()}
        ${installRow()}
        ${listRow('shield', t('Privacy'), t('Privacy notice and your consent'), 'id="privacy"')}
        ${syncRow(Boolean(u.authUid))}
        ${authOnline && !u.authUid && u.username ? listRow('upload', 'Use on any phone · ใช้ได้ทุกเครื่อง', 'Save your account online · บันทึกบัญชีออนไลน์', 'id="moveOnline"') : ''}
        ${listRow('logout', t('Sign out'), t('Return to the start screen'), 'id="out"')}
      </div>
      ${tabbar(USER_TABS, 'profile')}
    `, () => {
      bindTabs(go);
      $('#toCal').onclick = () => go('calendar');
      $('#toProg').onclick = () => go('progress');
      if (nextAppt) $('#toCal2').onclick = () => go('calendar');
      $$('[data-coach]').forEach((b) => (b.onclick = () => coachSheet(() => {
        const rows = $$('[data-coach]');
        rows[0].querySelector('small').textContent = soundSummary();
        rows[1].querySelector('small').textContent = subSummary();
      })));
      bindInstall();
      bindTextSize();
      bindLang();
      $('#remRow').onclick = () => reminderSheet(u, () => ($('#remRow small').textContent = reminderText(store.user(u.id))));
      if ($('#moveOnline')) $('#moveOnline').onclick = () => moveOnlineScreen(u, '', true);
      if ($('#changeEmail')) $('#changeEmail').onclick = () => changeEmailScreen(u.id);
      $('#privacy').onclick = () => privacyScreen('user', u.id, () => { navDir = 'back'; go('profile'); });
      $('#out').onclick = () => { scheduleReminder(null); roleScreen(); };
    });
  }

  const todays = itemsOn(u.program, new Date());
  const remaining = todays.filter((i) => !doneToday(i));
  const cards = todays.map((item) => {
    const i = u.program.indexOf(item);
    const ex = EXERCISES[item.exerciseId];
    const done = doneToday(item);
    return `<button class="card ${tint(i)} tall plan-card" data-start="${item.id}">
      <span class="pill">${done ? t('Done today ✓') : `${item.sets} × ${item.reps}`}</span>
      <strong>${t(ex.name)}</strong>
      <small>${tn(item.sets, '{n} set of {r}', '{n} sets of {r}', { r: item.reps })}</small>
      <small>${targetText(ex, item)}</small>
      ${parseVideo(item.video ?? ex.video) ? `<small>${t('▶ Video guide')}</small>` : ''}
      ${figure(item.exerciseId, 'card-figure')}
      <span class="trainer">${avatarOf(pro, 'sm')}<span><small>${t('Practitioner')}</small><b>${esc(firstName(pro?.name ?? ''))}</b></span></span>
    </button>`;
  });
  if (cards.length % 2) {
    cards.push(`<div class="card pink tall tip-card"><span class="pill">${t('Tip')}</span><strong>${t('Stay safe')}</strong>
      <small>${t('Keep a sturdy chair within reach. Stop if you feel pain or dizzy: tap the red “I feel unwell” button.')}</small></div>`);
  }

  // The next 6 days that have exercises or a check-up.
  const comingUp = [...Array(6)].map((_, k) => addDays(new Date(), k + 1)).map((d) => {
    const items = itemsOn(u.program, d);
    const dayAppts = appts.filter((a) => a.date === ymd(d));
    if (!items.length && !dayAppts.length) return '';
    return `<div class="ahead-row"><span class="ahead-day"><b>${dayName(d)}</b><small>${d.getDate()}</small></span>
      <span class="ahead-items">${items.map((it) => `<span class="pill ${tint(u.program.indexOf(it))}">${t(exerciseName(it.exerciseId))}</span>`).join('')}
      ${dayAppts.map((a) => `<span class="pill appt">${t('Check-up {time}', { time: esc(a.time) })}</span>`).join('')}</span></div>`;
  }).join('');
  const nextDay = [...Array(30)].map((_, k) => addDays(new Date(), k + 1)).find((d) => itemsOn(u.program, d).length);

  const heroTitle = t(!pro ? 'Welcome' : !u.program.length ? 'Welcome' : !todays.length ? 'Rest day' : remaining.length ? "Today's plan" : 'All done today');
  const heroText = !pro ? t('Your practitioner will add you, then your exercises will show here.') : !u.program.length ? t('Your practitioner has not assigned any exercises yet.')
    : !todays.length ? (nextDay ? t('Next exercises on {day}.', { day: dayName(nextDay, true) }) : t('Nothing planned yet.'))
    : tn(todays.length, '{a} of {n} exercise done', '{a} of {n} exercises done', { a: todays.length - remaining.length });

  show(`
    <header class="greet">
      ${avatarOf(u, 'lg')}
      <div><b>${t('Hello, {name}', { name: esc(firstName(u.name)) })}</b><small>${todayLabel()}</small></div>
      <button class="round" id="toCalTop" aria-label="${t('Calendar')}">${icon('calendar')}</button>
    </header>
    <section class="hero purple">
      <div class="blobs" aria-hidden="true"><i></i><i></i><i></i></div>
      <h2>${heroTitle}</h2>
      <p>${heroText}</p>
      ${remaining.length ? `<button class="btn dark" id="startNext">${t('Start {exercise}', { exercise: t(EXERCISES[remaining[0].exerciseId].name) })}</button>` : ''}
    </section>
    ${pro ? '' : `<div class="card orange id-card">
      <small>Your patient ID · รหัสผู้ป่วยของคุณ</small><b class="big-id">${esc(u.code)}</b>
      <small>Give this number to your practitioner so they can add you. · แจ้งรหัสนี้กับผู้ดูแลของคุณ</small></div>`}
    ${nextAppt ? `<button class="card blue appt-card" id="apptCard">
      <span class="pill">${t('Next check-up')}</span>
      <strong>${fmtAppt(nextAppt)}</strong>
      <small>${esc([nextAppt.place, nextAppt.note].filter(Boolean).join(' · ') || t('With your practitioner'))}</small>
      <span class="trainer">${avatarOf(pro, 'sm')}<span><small>${t('With')}</small><b>${esc(pro?.name ?? '')}</b></span></span>
    </button>` : ''}
    ${weekStrip(s.sessions, u.program)}
    ${todays.length ? `<h2 class="section-title">${t('Today')}</h2><div class="grid2">${cards.join('')}</div>` : ''}
    ${comingUp ? `<h2 class="section-title">${t('Coming up')}</h2><div class="ahead sheet">${comingUp}</div>` : ''}
    ${tabbar(USER_TABS, 'home')}
  `, () => {
    bindTabs(go);
    $('#toCalTop').onclick = () => go('calendar');
    if (nextAppt) $('#apptCard').onclick = () => go('calendar');
    if (remaining.length) $('#startNext').onclick = () => prepScreen(u.id, remaining[0].id);
    $$('[data-start]').forEach((b) => (b.onclick = () => prepScreen(u.id, b.dataset.start)));
  });
}

function prepScreen(uidv, itemId) {
  const u = store.user(uidv);
  const idx = u?.program.findIndex((i) => i.id === itemId) ?? -1;
  if (idx < 0) return userApp(uidv);
  redraw = () => prepScreen(uidv, itemId);
  const item = u.program[idx];
  const ex = EXERCISES[item.exerciseId];
  const pro = store.practitioner(u.practitionerId);
  loadPoseModel().catch(() => {}); // start downloading the model while they read
  show(`
    <div class="detail compact">
      <header class="topbar">
        <button class="round" id="back" aria-label="${t('Back')}">${icon('left')}</button>
        <h1>${t(ex.name)}</h1>
        <span class="step-pill" aria-label="${t('Exercise {i} of {n}', { i: idx + 1, n: u.program.length })}">${idx + 1}/${u.program.length}</span>
      </header>
      <section class="detail-sheet">
        <div class="ex-row">
          <span class="thumb ${tint(idx)}">${figure(item.exerciseId)}</span>
          <div><b>${tn(item.sets, '{n} set of {r} reps', '{n} sets of {r} reps', { r: item.reps })}</b>
            <div class="pills"><span class="pill orange">${targetText(ex, item)}</span><span class="pill purple">${t('{n}s rest', { n: REST_SECONDS })}</span></div>
            ${pro ? `<span class="with-pro">${avatarOf(pro, 'sm')}<small>${t('Set by {name}', { name: `<b>${esc(pro.name)}</b>` })}</small></span>` : ''}</div>
        </div>
        ${parseVideo(item.video ?? ex.video) ? `<h3>${t('Watch how')}</h3>${videoEmbed(item.video ?? ex.video, t('{exercise} instructions', { exercise: t(ex.name) }))}` : ''}
        <h3>${t('Why this helps')}</h3>
        <p class="ex-about">${esc(t(ex.about))}</p>
        <h3>${t('Before you start')}</h3>
        <ol class="steps">${ex.setup.map((st) => `<li>${esc(t(st))}</li>`).join('')}${voice.enabled ? `<li>${t('Turn your volume up so you can hear the coach.')}</li>` : ''}</ol>
        <div class="legend"><span><i class="g"></i>${t('Green: good position')}</span><span><i class="r"></i>${t('Red: adjust')}</span></div>
        <button class="coach-chips" id="coachChips" aria-label="${t('Sound and subtitles')}"></button>
        <button class="btn dark big" id="go">${t("I'm ready")}</button>
      </section>
    </div>
  `, () => {
    $('#back').onclick = () => userApp(uidv);
    const chips = () => ($('#coachChips').innerHTML =
      `<span>${icon(voice.enabled ? 'volume' : 'mute', 22)} ${esc(voice.enabled ? optionLabel(voice.sound) : t('No sound'))}</span>
       <span>${icon(voice.subtitles === 'off' ? 'nocap' : 'caption', 22)} ${esc(voice.subtitles === 'off' ? t('No subtitles') : optionLabel(voice.subtitles))}</span>
       <span class="chg">${t('Change')}</span>`);
    chips();
    $('#coachChips').onclick = () => coachSheet(chips);
    $('#go').onclick = () => {
      voice.unlock();
      unlockAudio();
      voice.preload();
      exerciseScreen(uidv, item);
    };
  });
}

function exerciseScreen(uidv, item) {
  const ex = EXERCISES[item.exerciseId];
  const target = itemTarget(ex, item);

  const ringLen = 2 * Math.PI * 44;
  show(`
    <div class="session">
      <div class="stage" id="stage">
        <div class="cam" id="cam">
          <video id="video" playsinline muted autoplay></video>
          <canvas id="canvas"></canvas>
        </div>
        <div class="zoom" role="group" aria-label="${t('Camera zoom')}">
          <button class="round-btn" id="zoomIn" aria-label="${t('Zoom in')}">${icon('plus', 28)}</button>
          <b id="zoomLevel" aria-live="polite">1.0×</b>
          <button class="round-btn" id="zoomOut" aria-label="${t('Zoom out')}">${icon('minus', 28)}</button>
        </div>
        <div class="s-top">
          <button class="round-btn" id="stop" aria-label="${t('Stop exercise')}">${icon('close', 26)}</button>
          <div class="ring" aria-label="${t('Reps done')}">
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="44" class="ring-bg"></circle>
              <circle cx="50" cy="50" r="44" class="ring-fg" id="ring" stroke-dasharray="${ringLen}" stroke-dashoffset="${ringLen}"></circle>
            </svg>
            <b id="reps">0</b>
          </div>
          <div class="s-clock"><b id="clock">00:00</b><small>${t(ex.name)}</small></div>
          <button class="round-btn" id="mute" aria-label="${t('Sound and subtitles')}"></button>
        </div>
        <div class="s-bottom">
          <div class="feedback" id="feedback" role="status" aria-live="polite"></div>
          <div class="s-stats">
            <div><b id="setLabel">1/${item.sets}</b><small>${t('Set')}</small></div>
            <div><b id="repsOf">0/${item.reps}</b><small>${t('Reps')}</small></div>
            <div><b id="form" class="form-ind" aria-hidden="true"></b><small id="formLabel">${t('Form')}</small></div>
            <div><b>${ex.direction < 0 ? '≤' : '≥'}${target}°</b><small>${t('Target')}</small></div>
          </div>
          <div class="s-actions">
            <button class="round-btn" id="flip" aria-label="${t('Switch camera')}">${icon('flip', 26)}</button>
            <button class="btn unwell" data-unwell>${icon('alert', 24)}<span>Stop, I feel unwell<small>หยุด ไม่สบาย</small></span></button>
          </div>
        </div>
        <div class="overlay" id="status"><span class="spinner" aria-hidden="true"></span><p>${t('Starting camera…')}</p></div>
        <div class="overlay rest" id="rest" hidden>
          <p>Set complete. Rest. · พักก่อน</p>
          <div class="rest-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" class="ring-bg"></circle>
            <circle cx="50" cy="50" r="44" class="ring-fg" id="restRing" stroke-dasharray="${ringLen}" stroke-dashoffset="0"></circle></svg>
            <b id="restLeft">${REST_SECONDS}</b></div>
          <p class="rest-tip">Sit down if you need to. Breathe slowly. Have a sip of water.<small>นั่งพักได้ หายใจช้าๆ จิบน้ำ</small></p>
          <div class="rest-btns">
            <button class="btn ghost on-dark" id="moreRest">${icon('plus', 20)} ${t('30 s more rest')}</button>
            <button class="btn primary big" id="skipRest">${t('Start next set')}</button>
          </div>
        </div>
        <div class="rep-burst" id="burst" aria-hidden="true"></div>
      </div>
    </div>
  `);

  const video = $('#video'), canvas = $('#canvas'), status = $('#status');
  let facing = 'user', stream = null, stopDetect = null;

  // Zoom: the camera's own zoom where the phone allows it, otherwise the
  // picture is scaled on screen (video and skeleton together). Saved per camera.
  const stage = $('#stage'), cam = $('#cam');
  // Back camera only: phones with an ultra-wide lens switch to it when zooming
  // out past the main camera's whole picture (wideId null = none found).
  let hwZoom = null, hwMain = null, zoom = 1, camZoomNow = null;
  let lens = 'main', wideId;
  const hasWide = () => facing === 'environment' && !!wideId;
  const scalesNow = () => fitScales(stage.clientWidth, stage.clientHeight, video.videoWidth, video.videoHeight);
  const applyZoom = (z, { save = false } = {}) => {
    const scales = scalesNow();
    const range = fullRange(scales, hwMain, hasWide());
    zoom = Math.min(range.max, Math.max(range.min, z));
    if (save) saveZoom(localStorage, facing, zoom);
    const pick = pickLens(zoom, scales, hwMain, hasWide());
    $('#zoomLevel').textContent = zoomLabel(zoom);
    $('#zoomOut').disabled = zoom <= range.min + 0.005;
    $('#zoomIn').disabled = zoom >= range.max - 0.005;
    if (stream && pick.lens !== lens) {
      // Change lens: restart the camera on the other lens, then zoom again.
      lens = pick.lens;
      stopCam();
      begin();
      return;
    }
    const lensHw = lens === 'main' ? hwMain : hwZoom;
    const parts = splitZoom(pick.z, lensHw, scales);
    const track = stream?.getVideoTracks?.()[0];
    if (lensHw && track && parts.cam !== camZoomNow) {
      camZoomNow = parts.cam;
      track.applyConstraints({ advanced: [{ zoom: parts.cam }] }).catch(() => {});
    }
    if (video.videoWidth) {
      const box = viewBox(stage.clientWidth, stage.clientHeight, video.videoWidth, video.videoHeight, parts.scale);
      Object.assign(cam.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    }
  };
  const stepZoom = (dir) => {
    const stops = zoomStops(fullRange(scalesNow(), hwMain, hasWide()));
    applyZoom(nextStop(stops, zoom, dir), { save: true });
    haptic(15);
  };
  const onResize = () => applyZoom(zoom);
  window.addEventListener('resize', onResize);
  const rules = countingRules(ex, item);
  let counter = RepCounter.forExercise(ex, target, item.level, item.custom);
  const smoother = new Smoother();
  let set = 1, totalReps = 0, totalPartials = 0, resting = false, finished = false;
  let lostSince = null, restTimer = null;
  let formIssue = null; // 'lean' | 'deep' during the current rep
  let stateSince = Date.now(), afterRepAt = 0;
  const STUCK_MS = 3000; // coach "a little lower / sit down more" after this
  const extremes = [];
  const t0 = Date.now();
  const mmss = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  const clockTimer = setInterval(() => {
    const el = $('#clock');
    if (el) el.textContent = mmss(Math.floor((Date.now() - t0) / 1000));
  }, 1000);

  const showReps = (pop = false) => {
    $('#reps').textContent = counter.reps;
    if (pop) {
      const ring = $('.s-top .ring'), burst = $('#burst');
      ring.classList.remove('pop'); burst.classList.remove('go');
      void ring.offsetWidth;
      burst.textContent = counter.reps;
      ring.classList.add('pop'); burst.classList.add('go');
    }
    $('#repsOf').textContent = `${counter.reps}/${item.reps}`;
    $('#ring').style.strokeDashoffset = ringLen * (1 - Math.min(1, counter.reps / item.reps));
  };

  // Phrases are looked up by key (js/phrases.js). Sound and subtitles each
  // have their own language (or None); Thai sound falls back to English
  // speech if the phone has no Thai voice.
  const cueKey = (k) => `${ex.id}.${k}`;
  const say = (key, vars, opts) => voice.sayKey(key, vars, opts);
  let lastCap = null;
  const feedback = (key, { vars, speak = true, urgent = false, tone = '' } = {}) => {
    const el = $('#feedback');
    if (!el || !voice.has(key)) return;
    lastCap = { key, vars, tone };
    const text = voice.caption(key, vars);
    el.hidden = !text;
    if (text && el.textContent !== text) {
      el.textContent = text;
      el.classList.remove('in');
      void el.offsetWidth;
      el.classList.add('in');
    }
    el.classList.toggle('good', tone === 'good');
    el.classList.toggle('warn', tone === 'warn');
    if (speak) say(key, vars, { urgent });
  };
  const refreshCoach = () => {
    $('#mute').innerHTML = icon(voice.enabled ? 'volume' : 'mute', 26);
    if (lastCap) feedback(lastCap.key, { ...lastCap, speak: false });
    else $('#feedback').hidden = true;
  };
  refreshCoach();

  const handle = (e) => {
    if (e.type === 'ready') feedback(cueKey('ready'), { tone: 'good', urgent: true });
    else if (e.type === 'goal') feedback(cueKey('goal'), { tone: 'good' });
    else if (e.type === 'holding') feedback(cueKey('holding'), { tone: 'good' });
    else if (e.type === 'partial') {
      totalPartials++;
      const formCue = formIssue === 'deep' ? 'deepRep' : cueKey('form');
      const cue = { shallow: cueKey('partial'), nohold: cueKey('nohold'), form: formCue, fast: 'fast' }[e.reason];
      feedback(cue ?? cueKey('partial'), { tone: 'warn', urgent: true });
    } else if (e.type === 'rep') {
      totalReps++;
      extremes.push(e.extreme);
      showReps(true);
      haptic(40);
      if (voice.enabled) chime('rep');
      const left = item.reps - counter.reps;
      const vars = { n: counter.reps };
      feedback(left === 1 ? 'repShownOneMore' : 'repShown', { vars, speak: false, tone: 'good' });
      say(left === 1 ? 'repOneMore' : 'repCount', vars, { urgent: true });
      if (left <= 0) completeSet();
      // Sit to stand counts at the top: remind them to sit back down.
      else if (voice.has(cueKey('afterRep'))) afterRepAt = Date.now() + 1200;
    }
  };

  const onFrame = (landmarks) => {
    const w = video.videoWidth, h = video.videoHeight;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; applyZoom(zoom); }
    const mirrored = facing === 'user';
    const checks = formChecks(ex, landmarks, w, h, target, rules);
    drawPose(canvas, landmarks, { checks, mirrored });
    const formOk = checks.length ? checks.every((c) => c.good) : null;
    $('#form').className = 'form-ind ' + (formOk == null ? '' : formOk ? 'g' : 'r');
    $('#formLabel').textContent = t(formOk == null ? 'Form' : formOk ? 'Good' : 'Adjust');
    const m = measure(ex, landmarks, w, h);
    if (!m) {
      lostSince ??= Date.now();
      // Out of view for a moment: cancel the rep in progress so it can't count.
      if (Date.now() - lostSince > 700) {
        counter.interrupt();
        smoother.reset();
      }
      if (Date.now() - lostSince > 2000 && !resting && !finished) {
        feedback('notVisible', { tone: 'warn' });
      }
      return;
    }
    lostSince = null;
    const a = smoother.next(m.angle);
    if (resting || finished) return;
    const leaning = ex.checkTrunk && m.lean > rules.maxLean;
    const tooDeep = rules.safeLimit != null && (ex.direction < 0 ? a < rules.safeLimit : a > rules.safeLimit);
    if (counter.state === 'start') formIssue = null;
    if (tooDeep) formIssue = 'deep';
    else if (leaning) formIssue ??= 'lean';
    const prevState = counter.state;
    counter.update(a, Date.now(), !(leaning || tooDeep)).forEach(handle);
    const now = Date.now();
    if (counter.state !== prevState) stateSince = now;
    if (afterRepAt && now >= afterRepAt) {
      afterRepAt = 0;
      if (counter.state === 'goal') feedback(cueKey('afterRep'), { tone: 'good' });
    }
    if (tooDeep) feedback('tooDeep', { tone: 'warn' });
    if (counter.state === 'waiting') feedback(cueKey('waiting'), { tone: 'warn' });
    else if (ex.checkTrunk && counter.state !== 'start' && leaning) feedback(voice.has(cueKey('lean')) ? cueKey('lean') : 'lean', { tone: 'warn' });
    // Step coaching: stuck part way down/up, or not yet back to the start.
    else if (counter.state === 'moving' && counter.goalSince == null && now - stateSince > STUCK_MS) feedback(cueKey('more'), { tone: 'warn' });
    else if (counter.state === 'goal' && now - stateSince > STUCK_MS + 1500) feedback(cueKey('back'), { tone: 'warn' });
  };

  const completeSet = () => {
    if (set >= item.sets) return finish(true);
    resting = true;
    $('.session').classList.add('resting');
    haptic([60, 80, 60]);
    if (voice.enabled) chime('set');
    say('setDone', { n: set }, { urgent: true });
    restLeft = REST_SECONDS;
    restTotal = REST_SECONDS;
    $('#rest').hidden = false;
    $('#restLeft').textContent = restLeft;
    $('#restRing').style.strokeDashoffset = 0;
    restTimer = setInterval(() => {
      restLeft--;
      $('#restLeft').textContent = restLeft;
      $('#restRing').style.strokeDashoffset = ringLen * (1 - restLeft / restTotal);
      if (restTotal - restLeft === 4) say('restBreathe');
      if (restLeft === 5) say('getReady', {}, { urgent: true });
      if (restLeft <= 0) nextSet();
    }, 1000);
  };
  let restLeft = 0, restTotal = REST_SECONDS;
  const moreRest = () => {
    restLeft += 30;
    restTotal = Math.max(restTotal, restLeft);
    $('#restLeft').textContent = restLeft;
    $('#restRing').style.strokeDashoffset = ringLen * (1 - restLeft / restTotal);
  };

  const nextSet = () => {
    clearInterval(restTimer);
    $('#rest').hidden = true;
    $('.session').classList.remove('resting');
    set++;
    counter = RepCounter.forExercise(ex, target, item.level, item.custom);
    showReps();
    $('#setLabel').textContent = `${set}/${item.sets}`;
    resting = false;
    say('setStart', (lang) => ({ n: set, cue: phrase(lang, cueKey('waiting')) }), { urgent: true });
  };

  const finish = (completed, { unwell = false } = {}) => {
    if (finished) return;
    finished = true;
    const best = extremes.length ? (ex.direction < 0 ? Math.min(...extremes) : Math.max(...extremes)) : null;
    const avg = extremes.length ? extremes.reduce((a, b) => a + b, 0) / extremes.length : null;
    const result = {
      userId: uidv,
      exerciseId: ex.id,
      programItemId: item.id,
      targetSets: item.sets,
      targetReps: item.reps,
      target,
      setsCompleted: completed ? item.sets : set - 1,
      reps: totalReps,
      partials: totalPartials,
      bestAngle: best,
      avgAngle: avg,
      durationSec: Math.round((Date.now() - t0) / 1000),
      completed,
    };
    if (unwell) Object.assign(result, { unwell: true, unwellReasons: [] });
    // Unwell stops are always saved so the practitioner sees them.
    const saved = completed || totalReps > 0 || unwell ? store.addSession(result) : null;
    // Stop the camera but let the closing words play.
    closed = true;
    stopAll();
    window.removeEventListener('resize', onResize);
    clearInterval(restTimer);
    clearInterval(clockTimer);
    cleanup = null;
    if (unwell) {
      haptic([200]);
      sayLines(['unwell']);
      return unwellScreen(uidv, ex, saved);
    }
    if (completed) {
      haptic([80, 60, 80, 60, 160]);
      if (voice.enabled) chime('done');
    }
    if (saved) sayLines(completed ? ['finished', 'painAsk'] : ['painAsk']);
    summaryScreen(uidv, ex, saved ?? result);
  };

  // The camera can take a few seconds to start. If the person leaves the
  // screen (or switches camera) meanwhile, a late camera must be turned off
  // straight away instead of staying on in the background.
  let closed = false, attempt = 0;
  const begin = async () => {
    const mine = ++attempt;
    const stale = () => closed || mine !== attempt;
    status.hidden = false;
    status.innerHTML = `<span class="spinner" aria-hidden="true"></span><p>${t('Starting camera…')}</p>`;
    try {
      const s = await startCamera(video, facing, { deviceId: facing === 'environment' && lens === 'wide' && wideId ? wideId : undefined });
      if (stale()) { stopCamera(s); return; }
      stream = s;
      video.classList.toggle('mirrored', facing === 'user');
      hwZoom = cameraZoomCaps(stream.getVideoTracks()[0]);
      if (lens === 'main') hwMain = hwZoom;
      camZoomNow = null;
      // Camera names are only readable once the camera is allowed.
      if (facing === 'environment' && wideId === undefined) {
        wideId = await wideLensId();
        if (stale()) return;
      }
      applyZoom(loadZoom(localStorage, facing));
      status.innerHTML = `<span class="spinner" aria-hidden="true"></span><p>${t('Loading movement tracker…')}</p>`;
      const landmarker = await loadPoseModel();
      if (stale()) return;
      status.hidden = true;
      feedback(cueKey('waiting'), { tone: 'warn' });
      stopDetect = runDetection(landmarker, video, onFrame);
    } catch (err) {
      if (stale()) return;
      const denied = err?.name === 'NotAllowedError';
      status.innerHTML = `<p>${denied ? t('Camera access was blocked. Allow the camera in your browser settings, then try again.') : esc(err?.message || t('Something went wrong.'))}</p>
        <button class="btn primary" id="retry">${t('Try again')}</button>`;
      $('#retry').onclick = begin;
    }
  };

  // Keep the screen from dimming while they exercise.
  let wake = null;
  const keepAwake = async () => {
    try { if (!wake && document.visibilityState === 'visible') wake = await navigator.wakeLock?.request('screen'); wake?.addEventListener?.('release', () => (wake = null)); } catch { /* not supported */ }
  };
  document.addEventListener('visibilitychange', keepAwake);
  keepAwake();
  const letSleep = () => {
    document.removeEventListener('visibilitychange', keepAwake);
    wake?.release?.().catch(() => {});
    wake = null;
  };

  // Turns the camera off (used when switching camera or lens).
  const stopCam = () => {
    stopDetect?.();
    stopDetect = null;
    stopCamera(stream);
    stream = null;
    if (video.srcObject) { stopCamera(video.srcObject); video.srcObject = null; }
  };
  const stopAll = () => {
    letSleep();
    stopCam();
  };

  cleanup = () => {
    closed = true;
    window.removeEventListener('resize', onResize);
    stopAll();
    clearInterval(restTimer);
    clearInterval(clockTimer);
    voice.stop();
  };

  $('#stop').onclick = () => {
    if (totalReps === 0) return userApp(uidv);
    finish(false);
  };
  $('#skipRest').onclick = nextSet;
  $('#moreRest').onclick = moreRest;
  $$('[data-unwell]').forEach((b) => (b.onclick = () => finish(false, { unwell: true })));
  $('#mute').onclick = () => coachSheet(refreshCoach);
  $('#zoomIn').onclick = () => stepZoom(1);
  $('#zoomOut').onclick = () => stepZoom(-1);
  $('#flip').onclick = () => {
    stopCam();
    facing = facing === 'user' ? 'environment' : 'user';
    lens = 'main';
    hwMain = null;
    begin();
  };

  begin();
}

// Speaks several phrases one after another, cutting off anything playing.
function sayLines(keys) {
  const lang = voice.speakLang?.();
  if (!lang) return;
  voice.say(keys.map((k) => phrase(lang, k)), { urgent: true }, lang);
}

// The quick check after each workout: pain 0-10 and how hard it felt.
// Saved on the session so the practitioner sees it.
function painCheck(r) {
  return `<section class="sheet check" id="check">
    <h2>How do you feel now?<small>ตอนนี้รู้สึกอย่างไร</small></h2>
    <h3>Pain · ความเจ็บปวด</h3>
    <div class="pain-scale" role="radiogroup" aria-label="Pain from 0, no pain, to 10, worst pain">${[...Array(11)].map((_, n) =>
      `<button role="radio" data-pain="${n}" style="--h:${130 - n * 13}" aria-checked="${r.pain === n}" class="${r.pain === n ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="pain-ends"><small>No pain<br>ไม่เจ็บ</small><small>Worst pain<br>เจ็บมากที่สุด</small></div>
    <p class="pain-word" id="painWord">${r.pain != null ? `${r.pain}: ${painWord(r.pain).en} · ${painWord(r.pain).th}` : ''}</p>
    <p class="note warn" id="painAdvice" ${r.pain >= PAIN_HIGH ? '' : 'hidden'}>That is a lot of pain. Rest now, and talk to your practitioner before your next workout. · พักก่อน แล้วแจ้งผู้ดูแลก่อนออกกำลังกายครั้งต่อไป</p>
    <h3>How hard was it? · หนักแค่ไหน</h3>
    <div class="choice4" role="radiogroup">${EFFORT.map((e) =>
      `<button role="radio" data-effort="${e.id}" aria-checked="${r.effort === e.id}" class="${r.effort === e.id ? 'on' : ''}"><b>${e.en}</b><small>${e.th}</small></button>`).join('')}</div>
    <p class="ok" id="checkOk" role="status">${r.pain != null || r.effort ? 'Saved. Your practitioner will see this. · บันทึกแล้ว' : ''}</p>
  </section>`;
}
function bindPainCheck(r) {
  const saved = () => ($('#checkOk').textContent = 'Saved. Your practitioner will see this. · บันทึกแล้ว');
  $$('[data-pain]').forEach((b) => (b.onclick = () => {
    const n = Number(b.dataset.pain);
    store.updateSession(r.id, { pain: n });
    $$('[data-pain]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
    $('#painWord').textContent = `${n}: ${painWord(n).en} · ${painWord(n).th}`;
    $('#painAdvice').hidden = n < PAIN_HIGH;
    saved();
  }));
  $$('[data-effort]').forEach((b) => (b.onclick = () => {
    store.updateSession(r.id, { effort: b.dataset.effort });
    $$('[data-effort]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
    saved();
  }));
}

function summaryScreen(uidv, ex, r) {
  // Read the session again so pain and effort picked on this screen stay picked.
  redraw = () => summaryScreen(uidv, ex, (r.id && store.sessionsOf(uidv).find((x) => x.id === r.id)) || r);
  const quality = r.reps + r.partials ? Math.round((r.reps / (r.reps + r.partials)) * 100) : 0;
  const u = store.user(uidv);
  const doneIds = store.sessionsOf(uidv).filter((x) => x.completed && isToday(x.date)).map((x) => x.programItemId);
  const more = itemsOn(u?.program ?? [], new Date()).some((it) => !doneIds.includes(it.id));
  show(`
    <section class="hero ${r.completed ? 'green' : 'orange'} summary-hero">
      <div class="blobs" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="big-emoji pop-in" aria-hidden="true">${r.completed ? '🎉' : '👍'}</div>
      <h1>${t(r.completed ? 'Well done!' : 'Good effort!')}</h1>
      <p>${t(r.completed ? '{exercise}: {n} reps, all sets finished.' : '{exercise}: {n} reps.', { exercise: t(ex.name), n: r.reps })}</p>
    </section>
    <div class="tiles four">
      ${tile(t('Sets'), `${r.setsCompleted}/${r.targetSets}`, 'green')}
      ${tile(t('Best {joint}', { joint: lang === 'th' ? t(ex.jointLabel) : ex.jointLabel.toLowerCase() }), r.bestAngle != null ? Math.round(r.bestAngle) + '°' : '–', 'cyan')}
      ${tile(t('Full-range reps'), quality + '%', 'orange')}
      ${tile(t('Time'), minutes(r.durationSec), 'purple')}
    </div>
    ${r.id ? painCheck(r) : ''}
    ${more ? `<p class="note">${icon('heart', 22)} <span>Rest for a minute before your next exercise. · พักสักครู่ก่อนท่าต่อไป</span></p>` : ''}
    <button class="btn dark big wide" id="home">${t('Back to my plan')}</button>
  `, () => {
    $('#home').onclick = () => userApp(uidv);
    if (r.id) bindPainCheck(r);
    if (r.completed) confetti(document.body);
    countUp($$('.tiles b'));
  });
}

// After "Stop, I feel unwell": calm instructions, emergency number,
// a quick "what do you feel" and a note that the practitioner will see it.
function unwellScreen(uidv, ex, saved) {
  redraw = () => unwellScreen(uidv, ex, (saved?.id && store.sessionsOf(uidv).find((x) => x.id === saved.id)) || saved);
  const u = store.user(uidv);
  const pro = store.practitioner(u?.practitionerId);
  const reasons = new Set(saved?.unwellReasons ?? []);
  show(`
    <section class="hero orange unwell-hero">
      <h1>Stop and rest<small>หยุดพักก่อน</small></h1>
      <p>You did the right thing by stopping. · หยุดถูกแล้วครับ</p>
    </section>
    <ol class="steps calm">
      <li><b>Sit down</b> on a chair or bed. · นั่งลงบนเก้าอี้หรือเตียง</li>
      <li><b>Breathe slowly</b> and rest for a few minutes. · หายใจช้าๆ พักสักครู่</li>
      <li><b>No more exercise today.</b> · วันนี้ไม่ต้องออกกำลังกายต่อ</li>
    </ol>
    <section class="card emergency">
      <strong>${icon('alert', 26)} Chest pain, hard to breathe, or feel faint?</strong>
      <small>เจ็บหน้าอก หายใจลำบาก หรือจะเป็นลม โทรเรียกรถพยาบาลทันที</small>
      <a class="btn sos big wide" href="tel:${EMERGENCY_NUMBER}">${icon('phone', 24)} Call ${EMERGENCY_NUMBER} now · โทร ${EMERGENCY_NUMBER}</a>
    </section>
    ${pro?.phone ? `<a class="btn ghost big wide" href="tel:${esc(pro.phone.replace(/[^\d+]/g, ''))}">${icon('phone', 22)} ${t('Call {name}, your practitioner', { name: esc(firstName(pro.name)) })}</a>` : ''}
    ${saved ? `<section class="sheet check">
      <h3>What do you feel? · รู้สึกอย่างไร</h3>
      <div class="chips">${UNWELL_REASONS.map((r) => `<button class="chip ${reasons.has(r.id) ? 'on' : ''}" aria-pressed="${reasons.has(r.id)}" data-reason="${r.id}">${r.en}<small>${r.th}</small></button>`).join('')}</div>
      <p class="hint">${pro ? `${esc(firstName(pro.name))} will see this on their dashboard.` : 'Your practitioner will see this.'} · ผู้ดูแลจะเห็นข้อมูลนี้</p>
    </section>` : ''}
    <button class="btn dark big wide" id="home">I'm resting now · กลับหน้าหลัก</button>
  `, () => {
    $('#home').onclick = () => userApp(uidv);
    $$('[data-reason]').forEach((b) => (b.onclick = () => {
      const id = b.dataset.reason;
      reasons.has(id) ? reasons.delete(id) : reasons.add(id);
      b.classList.toggle('on', reasons.has(id));
      b.setAttribute('aria-pressed', reasons.has(id));
      store.updateSession(saved.id, { unwellReasons: [...reasons] });
    }));
  });
}

// Numbers on result tiles count up from zero.
function countUp(els) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  els.forEach((el) => {
    const m = el.textContent.match(/^(\d+)(.*)$/);
    if (!m) return;
    const end = +m[1], rest = m[2], t0 = performance.now(), dur = 900;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      el.textContent = Math.round(end * (1 - (1 - k) ** 3)) + rest;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// ---------- language ----------

// Round flags for the language button. Each call gets its own clip id.
let flagN = 0;
function flag(code) {
  if (code === 'th') {
    return `<span class="flag-dot" aria-hidden="true"><svg viewBox="0 0 9 6" preserveAspectRatio="xMidYMid slice">
      <rect width="9" height="6" fill="#a51931"/><rect y="1" width="9" height="4" fill="#f4f5f8"/><rect y="2" width="9" height="2" fill="#2d2a4a"/></svg></span>`;
  }
  const id = `uk-${++flagN}`;
  return `<span class="flag-dot" aria-hidden="true"><svg viewBox="0 0 60 30" preserveAspectRatio="xMidYMid slice">
    <clipPath id="${id}"><path d="M30 15h30v15zv15H0zH0V0zV0h30z"/></clipPath>
    <rect width="60" height="30" fill="#012169"/>
    <path d="M0 0l60 30M60 0L0 30" stroke="#fff" stroke-width="6"/>
    <path d="M0 0l60 30M60 0L0 30" clip-path="url(#${id})" stroke="#c8102e" stroke-width="4"/>
    <path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10"/>
    <path d="M30 0v30M0 15h60" stroke="#c8102e" stroke-width="6"/></svg></span>`;
}

const LANG_NAMES = { en: 'English', th: 'ภาษาไทย' };

function changeLang(l) {
  if (l === lang) return;
  setLang(l);
  document.documentElement.lang = lang;
  langPill?.();
  navDir = 'tab';
  redraw?.();
}

// Profile row and sheet: English or ภาษาไทย, each with its round flag.
const langRow = () => `<button class="list-row" data-lang-row>${flag(lang)}<span><b>Language · ภาษา</b><small>${LANG_NAMES[lang]}</small></span>${icon('right', 20)}</button>`;
function langSheet() {
  openSheet(`
    <h2>Language · ภาษา</h2>
    <div class="lang-opts" role="radiogroup">${['en', 'th'].map((l) => `
      <button type="button" role="radio" aria-checked="${l === lang}" data-lang="${l}" lang="${l}">
        ${flag(l)}<span>${LANG_NAMES[l]}</span>${l === lang ? icon('check', 22) : ''}</button>`).join('')}
    </div>
    <p class="hint">${t('Changes the words on every screen. The coach’s sound and subtitles are set separately.')}</p>
    <button class="btn dark big wide" data-close>${t('Done')}</button>`, (el) => {
    el.querySelectorAll('[data-lang]').forEach((b) => (b.onclick = () => changeLang(b.dataset.lang)));
  });
}
const bindLang = () => $$('[data-lang-row]').forEach((b) => (b.onclick = langSheet));

// Before signing in, a small flag button at the top right of the page (it
// scrolls with the page) lets people pick a
// language for the start and sign-in screens. Once signed in it is hidden
// (body.signed-in) and the choice lives in Profile.
let langPill = null;
function mountLangSwitch() {
  const el = document.createElement('div');
  el.className = 'lang';
  document.body.appendChild(el);
  const draw = () => {
    el.innerHTML = `
      <button class="lang-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="${t('Change language')}">
        ${flag(lang)}<b>${lang.toUpperCase()}</b></button>
      <div class="lang-menu" role="menu" hidden>${['en', 'th'].map((l) => `
        <button type="button" role="menuitemradio" aria-checked="${l === lang}" data-lang="${l}" lang="${l}">
          ${flag(l)}<span>${LANG_NAMES[l]}</span>${l === lang ? icon('check', 20) : ''}</button>`).join('')}
      </div>`;
    const btn = el.querySelector('.lang-btn'), menu = el.querySelector('.lang-menu');
    const open = (on) => { menu.hidden = !on; btn.setAttribute('aria-expanded', on); };
    btn.onclick = () => open(menu.hidden);
    menu.querySelectorAll('[data-lang]').forEach((b) => (b.onclick = () => { open(false); changeLang(b.dataset.lang); }));
  };
  langPill = draw;
  draw();
  document.addEventListener('pointerdown', (e) => {
    if (!el.contains(e.target)) { const m = el.querySelector('.lang-menu'); if (m && !m.hidden) { m.hidden = true; el.querySelector('.lang-btn').setAttribute('aria-expanded', false); } }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { const m = el.querySelector('.lang-menu'); if (m) m.hidden = true; }
  });
}

// ---------- start ----------

// The start screen's logo animates once the launch screen has gone.
const splashSeen = (() => {
  try { const seen = sessionStorage.getItem('movewell.splash') === '1'; sessionStorage.setItem('movewell.splash', '1'); return seen; } catch { return false; }
})();
const splashMs = splashSeen ? 700 : 3000;
document.body.style.setProperty('--intro', `${Math.max(0, splashMs - performance.now()) / 1000}s`);
setTimeout(() => document.body.style.setProperty('--intro', '0s'), splashMs + 100);

document.documentElement.lang = lang;
mountLangSwitch();

const who = store.current;
if (who?.role === 'pro' && store.practitioner(who.id)) proApp(who.id);
else if (who?.role === 'user' && store.user(who.id)) userApp(who.id);
else roleScreen();
// Online accounts: pick up syncing again, or ask to sign in if that ended.
resumeSync(store.current).then((ok) => { if (!ok) roleScreen(); });

// Changes from another phone: redraw screens that only show information,
// unless the person is typing or has a card open.
onRemoteChange(() => {
  if (!refreshView || sheetEl || app.querySelector('.session')) return;
  const el = document.activeElement;
  if (el && app.contains(el) && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) return;
  const y = window.scrollY;
  navDir = 'none';
  refreshView();
  window.scrollTo(0, y);
});

// Fade out the launch screen once the first screen is drawn.
const splash = document.getElementById('splash');
// The logo animation takes about 2.3 s from page start; reloads skip most of it.
if (splash) {
  if (splashSeen) splash.classList.add('quick');
  const wait = Math.max(0, splashMs - performance.now());
  const end = () => { if (splash.classList.contains('done')) return; splash.classList.add('done'); setTimeout(() => splash.remove(), 600); };
  setTimeout(end, wait);
  splash.addEventListener('pointerdown', end); // tap to skip
}

// Works offline after the first visit, and lets phones install the app.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
