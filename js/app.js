import { EXERCISES, exerciseName, measure, formChecks, STRICTNESS, customFields, countingRules, Smoother, RepCounter } from './exercises.js?v=20261211v';
import { mountCalendar } from './calendar.js?v=20261211v';
import { parseVideo, videoEmbed } from './video.js?v=20261211v';
import { ALL_DAYS, ymd, addDays, isScheduled, itemsOn, scheduleText } from './schedule.js?v=20261211v';
import { store, cleanAge } from './store.js?v=20261211v';
import { checkSignup, MIN_PASSWORD, isPatientId } from './accounts.js?v=20261211v';
import { online as authOnline, signUp, signIn, sendReset, signOut, findOnlinePatient, maskEmail } from './auth.js?v=20261211v';
import { Voice } from './voice.js?v=20261211v';
import { phrase } from './phrases.js?v=20261211v';
import { OPTIONS, OPTION_LABELS } from './settings.js?v=20261211v';
import { haptic, chime, unlockAudio, confetti } from './fx.js?v=20261211v';
import { loadPoseModel, startCamera, stopCamera, runDetection, drawPose } from './pose.js?v=20261211v';
import { t, tn, lang, setLang, locale } from './i18n.js?v=20261211v';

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

function show(html, after) {
  if (cleanup) {
    cleanup();
    cleanup = null;
  }
  closeSheet();
  app.innerHTML = html;
  document.body.classList.toggle('in-session', !!app.querySelector('.session'));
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

// ---------- visual helpers ----------

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  chart: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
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
  lock: '<rect x="4.5" y="10" width="15" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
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

// Shrinks a chosen photo to a 256px square JPEG so it fits in local storage.
function photoFromFile(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 256, side = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error(t('That file is not a picture.')));
    img.src = URL.createObjectURL(file);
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

const targetText = (ex, target) => `${t(ex.targetWord)} ${target}°`;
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
// Bobby's MoveWell practitioner team illustration, one person per image.
const proArt = (name, cls = '') => `<img class="pro-art ${cls}" src="art/pro-${name}.webp" alt="" aria-hidden="true">`;
const brandRow = () =>
  `<div class="brand-row" role="img" aria-label="MoveWell">${logoMark('sm')}<img class="brand-word" src="logo/wordmark.png" alt=""></div>`;

function roleScreen() {
  redraw = roleScreen;
  store.current = null;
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
    <p class="hint center">${t('Demo: username {u}, password {p}', { u: '<strong>mary@gmail.com</strong>', p: '<strong>1111</strong>' })}</p>
  `, () => {
    $('#back').onclick = roleScreen;
    bindPeek();
    $('#forgot').onclick = () => forgotPassword($('#un').value);
    $('#signup').onclick = () => userSignup();
    $('#f').onsubmit = async (e) => {
      e.preventDefault();
      const r = await busy($('#go'), () => signIn($('#un').value, $('#pw').value));
      if (r.error) return ($('#err').textContent = r.error);
      store.current = { role: 'user', id: r.user.id };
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
      <p id="err" class="error" role="alert"></p>
      <button class="btn dark big" type="submit" id="go">Create account · สมัคร</button>
    </form>
    <button class="link center-link" id="toLogin">I already have an account · มีบัญชีแล้ว</button>
  `, () => {
    $('#back').onclick = () => userLogin();
    $('#toLogin').onclick = () => userLogin();
    bindPeek();
    $('#f').onsubmit = async (e) => {
      e.preventDefault();
      const form = {
        name: $('#name').value, age: $('#age').value, username: $('#un').value, email: $('#em').value,
        password: $('#pw').value, confirm: $('#pw2').value, patientId: $('#pid').value.trim(),
      };
      const problem = checkSignup(form);
      if (problem) return ($('#err').textContent = problem);
      const r = await busy($('#go'), () => signUp(form));
      if (r.error) return ($('#err').textContent = r.error);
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

function proLogin(creating) {
  redraw = () => proLogin(creating);
  show(`
    ${backHeader(t(creating ? 'New account' : 'Sign in'))}
    ${brandRow()}
    <section class="hero blue small team-hero">
      <h2>${t(creating ? 'Create a practitioner account' : 'Practitioner sign in')}</h2>
      <p>${t(creating ? 'Choose a name and a PIN of 4 to 8 digits.' : 'Use your name and PIN.')}</p>
      <img class="team" src="art/pro-group.webp" alt="" aria-hidden="true">
    </section>
    <form id="f" class="stack">
      <label>${t('Your name')}<input id="name" autocomplete="name" required></label>
      <label>${t('PIN')}<input id="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" required></label>
      <p id="err" class="error" role="alert"></p>
      <button class="btn dark big" type="submit">${t(creating ? 'Create account' : 'Sign in')}</button>
    </form>
    <button class="link" id="toggle">${t(creating ? 'I already have an account' : 'Create a new account')}</button>
    ${creating ? '' : `<p class="hint center">${t('Demo: {name}, PIN {pin}', { name: '<strong>Demo Practitioner</strong>', pin: '<strong>1234</strong>' })}</p>`}
  `, () => {
    $('#back').onclick = roleScreen;
    $('#toggle').onclick = () => proLogin(!creating);
    $('#f').onsubmit = (e) => {
      e.preventDefault();
      const name = $('#name').value, pin = $('#pin').value;
      const p = creating ? store.addPractitioner(name, pin) : store.findPractitioner(name, pin);
      if (!p) return ($('#err').textContent = t('Name or PIN is not right.'));
      store.current = { role: 'pro', id: p.id };
      proApp(p.id);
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
  redraw = () => proApp(pid, tab);
  const go = (to) => proApp(pid, to);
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
    if (!u.program.length) return null;
    const lastS = s.sessions[0];
    if (!s.last) return { u, why: t('Has a plan but has not started yet') };
    const days = Math.floor((Date.now() - new Date(s.last)) / DAY);
    if (days >= 3) return { u, why: t('No workout for {n} days', { n: days }) };
    if (lastS && !lastS.completed) return { u, why: t('Stopped {exercise} early {when}', { exercise: t(exerciseName(lastS.exerciseId)), when: ago(lastS.date).toLowerCase() }) };
    return null;
  }).filter(Boolean);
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
      <div class="list attention">${attention.map(({ u, why }) =>
        `<button class="list-row" data-user="${u.id}">${avatarOf(u, 'sm')}<span><b>${esc(u.name)}</b><small>${esc(why)}</small></span>${icon('right', 20)}</button>`).join('')}</div>` : ''}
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
      if (!file) return;
      try {
        photo = await photoFromFile(file);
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
      if (r.error && !store.userByCode(code) && authOnline) {
        const found = await busy($('#linkGo'), () => findOnlinePatient(code));
        if (found) r = store.addOnlinePatient(p.id, found.authUid, found.profile);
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
      <label>${t('New PIN')} <small>${t('(leave blank to keep your PIN)')}</small><input id="prPin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" autocomplete="new-password"></label>
      <p class="hint">${t('You sign in with your name and PIN, so remember them if you change them.')}</p>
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
    <section class="card blue team-card">${proArt('coach', 'tc-art')}<strong>${t('MoveWell care team')}</strong>
      <small>${t("Plans you assign appear on your patients' phones straight away. Their reps and check-ups show here.")}</small></section>
    <div class="list">
      ${listRow('users', t('Your patients'), tn(users.length, '{n} person', '{n} people'), 'id="toUsers"')}
      ${listRow('chart', t('Patients progress'), t('Everyone on one page'), 'id="toProgress"')}
      ${listRow('logout', t('Sign out'), t('Return to the start screen'), 'id="out"')}
    </div>
    ${tabbar(PRO_TABS, 'profile')}
  `, () => {
    bindTabs(go);
    $('#toUsers').onclick = () => go('home');
    $('#toProgress').onclick = () => go('progress');
    $('#out').onclick = roleScreen;
    $('#proPhoto').onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        store.updatePractitioner(p.id, { photo: await photoFromFile(file) });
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
        pin: $('#prPin').value.trim(),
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
    `${esc(t(exerciseName(x.exerciseId)))}${x.completed ? '' : ` <span class="pill warn">${t('Stopped')}</span>`}`,
    t('{date} · {r}/{t} reps · {p} not counted · best {angle} · {min}', { date: fmtDate(x.date), r: x.reps, t: x.targetSets * x.targetReps, p: x.partials, angle: x.bestAngle != null ? Math.round(x.bestAngle) + '°' : '–', min: minutes(x.durationSec) }),
  )).join('');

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
      ${u.passHash || u.pinLogin ? listRow('lock', t('Set a new password'), t('If they forgot theirs'), 'id="setPw"') : ''}
      ${listRow('user', t('Age'), u.age ? t('{n} years old', { n: esc(u.age) }) : t('Not set'))}
      ${listRow('note', t('Phone'), esc(u.phone || t('Not set')))}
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
    $('#photo').onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        store.updateUser(u.id, { photo: await photoFromFile(file) });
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
      if (u.passHash || u.pinLogin) $('#setPw').onclick = () => openSheet(`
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
      return `${t('{s} × {r} reps', { s: item.sets, r: item.reps })} · ${targetText(ex, item.target)} · ${scheduleText(item)}`;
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
          <div class="grid3">
            <label>${t('Sets')}<input type="number" min="1" max="10" data-f="sets" value="${item.sets}"></label>
            <label>${t('Reps')}<input type="number" min="1" max="50" data-f="reps" value="${item.reps}"></label>
            <label>${t(ex.targetLabel)} ${ex.direction < 0 ? '≤' : '≥'}<input type="number" min="${ex.targetRange[0]}" max="${ex.targetRange[1]}" data-f="target" value="${item.target}"></label>
          </div>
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
          <div class="row between"><small>${t('{joint} target, {a}–{b}°', { joint: t(ex.jointLabel), a: ex.targetRange[0], b: ex.targetRange[1] })}</small>
          <button class="link danger-text" data-remove="${i}">${t('Remove')}</button></div>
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
            if (f === 'target') syncCustom(i);
          }
          refreshHead(i);
          $('#saved').textContent = '';
        };
      });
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
  redraw = () => userApp(uidv, tab);
  const go = (to) => userApp(uidv, to);
  const s = userStats(u.id);
  const pro = store.practitioner(u.practitionerId);
  const doneToday = (item) => s.sessions.some((x) => x.programItemId === item.id && x.completed && isToday(x.date));
  const appts = store.appointmentsOf(u.id);
  const nextAppt = upcoming(appts)[0];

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
      t('{date} · {n} reps · {min}', { date: fmtDate(x.date), n: x.reps, min: minutes(x.durationSec) }),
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
        ${listRow('user', 'Username · ชื่อผู้ใช้', esc(u.username || '–'))}
        ${listRow('trophy', t('Practitioner'), esc(pro?.name ?? t('Not linked yet. Give them your patient ID {code}.', { code: u.code })))}
        ${listRow(voice.enabled ? 'volume' : 'mute', 'Sound · เสียงพูด', soundSummary(), 'data-coach')}
        ${listRow(voice.subtitles === 'off' ? 'nocap' : 'caption', 'Subtitles · คำบรรยาย', subSummary(), 'data-coach')}
        ${installRow()}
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
      $('#out').onclick = () => { signOut(); roleScreen(); };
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
      <small>${targetText(ex, item.target)}</small>
      ${parseVideo(item.video ?? ex.video) ? `<small>${t('▶ Video guide')}</small>` : ''}
      ${figure(item.exerciseId, 'card-figure')}
      <span class="trainer">${avatarOf(pro, 'sm')}<span><small>${t('Practitioner')}</small><b>${esc(firstName(pro?.name ?? ''))}</b></span></span>
    </button>`;
  });
  if (cards.length % 2) {
    cards.push(`<div class="card pink tall tip-card"><span class="pill">${t('Tip')}</span><strong>${t('Stay safe')}</strong>
      <small>${t('Keep a sturdy chair within reach. Stop if you feel pain or dizzy.')}</small></div>`);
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
            <div class="pills"><span class="pill orange">${targetText(ex, item.target)}</span><span class="pill purple">${t('{n}s rest', { n: REST_SECONDS })}</span></div>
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
  const target = item.target ?? ex.defaultTarget;

  const ringLen = 2 * Math.PI * 44;
  show(`
    <div class="session">
      <div class="stage" id="stage">
        <video id="video" playsinline muted autoplay></video>
        <canvas id="canvas"></canvas>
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
          <button class="btn ghost on-dark" id="flip">${icon('flip', 22)} ${t('Switch camera')}</button>
        </div>
        <div class="overlay" id="status"><span class="spinner" aria-hidden="true"></span><p>${t('Starting camera…')}</p></div>
        <div class="overlay rest" id="rest" hidden>
          <p>${t('Set complete. Rest.')}</p>
          <div class="rest-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" class="ring-bg"></circle>
            <circle cx="50" cy="50" r="44" class="ring-fg" id="restRing" stroke-dasharray="${ringLen}" stroke-dashoffset="0"></circle></svg>
            <b id="restLeft">${REST_SECONDS}</b></div>
          <button class="btn primary big" id="skipRest">${t('Start next set')}</button>
        </div>
        <div class="rep-burst" id="burst" aria-hidden="true"></div>
      </div>
    </div>
  `);

  const video = $('#video'), canvas = $('#canvas'), status = $('#status');
  let facing = 'user', stream = null, stopDetect = null;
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
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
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
    haptic([60, 80, 60]);
    if (voice.enabled) chime('set');
    say('setDone', { n: set }, { urgent: true });
    let left = REST_SECONDS;
    $('#rest').hidden = false;
    $('#restLeft').textContent = left;
    $('#restRing').style.strokeDashoffset = 0;
    restTimer = setInterval(() => {
      left--;
      $('#restLeft').textContent = left;
      $('#restRing').style.strokeDashoffset = ringLen * (1 - left / REST_SECONDS);
      if (left === 5) say('getReady', {}, { urgent: true });
      if (left <= 0) nextSet();
    }, 1000);
  };

  const nextSet = () => {
    clearInterval(restTimer);
    $('#rest').hidden = true;
    set++;
    counter = RepCounter.forExercise(ex, target, item.level, item.custom);
    showReps();
    $('#setLabel').textContent = `${set}/${item.sets}`;
    resting = false;
    say('setStart', (lang) => ({ n: set, cue: phrase(lang, cueKey('waiting')) }), { urgent: true });
  };

  const finish = (completed) => {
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
    if (completed || totalReps > 0) store.addSession(result);
    // Stop the camera but let the closing words play.
    stopAll();
    clearInterval(restTimer);
    clearInterval(clockTimer);
    cleanup = null;
    if (completed) {
      haptic([80, 60, 80, 60, 160]);
      if (voice.enabled) chime('done');
      say('finished', {}, { urgent: true });
    }
    summaryScreen(uidv, ex, result);
  };

  const begin = async () => {
    status.hidden = false;
    status.innerHTML = `<span class="spinner" aria-hidden="true"></span><p>${t('Starting camera…')}</p>`;
    try {
      stream = await startCamera(video, facing);
      video.classList.toggle('mirrored', facing === 'user');
      status.innerHTML = `<span class="spinner" aria-hidden="true"></span><p>${t('Loading movement tracker…')}</p>`;
      const landmarker = await loadPoseModel();
      status.hidden = true;
      feedback(cueKey('waiting'), { tone: 'warn' });
      stopDetect = runDetection(landmarker, video, onFrame);
    } catch (err) {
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

  const stopAll = () => {
    letSleep();
    stopDetect?.();
    stopDetect = null;
    stopCamera(stream);
    stream = null;
  };

  cleanup = () => {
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
  $('#mute').onclick = () => coachSheet(refreshCoach);
  $('#flip').onclick = () => {
    stopAll();
    facing = facing === 'user' ? 'environment' : 'user';
    begin();
  };

  begin();
}

function summaryScreen(uidv, ex, r) {
  redraw = () => summaryScreen(uidv, ex, r);
  const quality = r.reps + r.partials ? Math.round((r.reps / (r.reps + r.partials)) * 100) : 0;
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
    <button class="btn dark big wide" id="home">${t('Back to my plan')}</button>
  `, () => {
    $('#home').onclick = () => userApp(uidv);
    if (r.completed) confetti(document.body);
    countUp($$('.tiles b'));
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

// The language button at the top right of every screen (hidden while
// exercising). Tapping it pops out English and ภาษาไทย; choosing one redraws
// the current screen in that language.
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
    menu.querySelectorAll('[data-lang]').forEach((b) => (b.onclick = () => {
      open(false);
      if (b.dataset.lang === lang) return;
      setLang(b.dataset.lang);
      document.documentElement.lang = lang;
      draw();
      navDir = 'tab';
      redraw?.();
    }));
  };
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
