# MoveWell (working name)

A mobile-first web app that helps older adults exercise safely. The phone camera tracks the body, measures joint angles, counts reps and speaks feedback. Health practitioners add users, assign programs and follow progress on a dashboard.

## What's in this first version

**Sign in.** The first screen asks "I'm exercising" or "I'm a health practitioner".
- Practitioners sign in with name + PIN (or create an account).
- Patients sign up with their own username, password and email, and sign in with username + password. Each patient has a 4-digit patient ID that practitioners use to add them (Add patient > Add by patient ID).
- Demo logins: practitioner `Demo Practitioner` / PIN `1234`; patient `mary@gmail.com` / password `1111` (her patient ID).
- Every patient without their own login gets `<name>@gmail.com` as username and their 4-digit patient ID as password: patients added by a practitioner (straight away) and older patients (when the app loads). Name letters other than a-z/0-9 are dropped, and the ID is added if two names clash. They can still sign up with their patient ID to choose their own username and password, and practitioners can set a new password for them.

**Practitioner dashboard**
- Patients progress page: every patient on one page with their photo, plan done in the last 7 days (progress bar), which days they exercised, reps, full-range % and best squat. Sort by "Needs attention" or A–Z. Tapping a photo or name opens that patient's profile.
- Patient photos: add one when creating a patient, or tap the photo on their profile to change it (stored on the device, shrunk to 256 px).
- List of users with last exercised, sessions completed this week and % of full-range reps.
- Add a user (name, age 1-100, notes); the app gives them a patient ID they can sign up with later to choose their own username and password.
- Pastel card design with a dark pill tab bar (Users, Add user, Profile).
- Patient profile (name, age, phone, notes, photo) is added and edited by the practitioner only; patients see it read-only.
- Practitioners edit their own profile on the Profile tab: photo, name, role, clinic, phone, email and PIN. Patients see their practitioner's name and photo.
- Plan ahead: each exercise has its weekdays, a start date and an optional end date, plus a "Next 2 weeks" preview on the patient page. Patients only see the exercises planned for today, with a "Coming up" list.
- Check-ups: practitioners book appointments (date, time, place, what it's for). Patients see the next check-up on their home screen, in their profile and on the calendar; practitioners see upcoming check-ups across all patients on their home screen.
- Counting strictness per exercise (Gentle / Standard / Strict), or **Custom** to set each counting rule yourself: hold time at the target, minimum time per rep, the start position angle, the angle where a rep begins, and for squats the maximum forward lean and the "too deep" limit. Angles are kept in a sensible order (for squats: standing > rep starts > target > too deep).
- Per user: edit the program (exercise, sets, reps, target angle and an optional instruction video link: YouTube, Vimeo or .mp4), notes, a workout calendar, and session history (reps, partial reps, best angle, time).
- Per patient target: each exercise in a patient's plan has a "Target for this patient" slider (easier on the left) with the usual value and a "Use usual" button, so someone after knee surgery can do a shallower squat. Rep counting, the green/red joints and the coach's cues all use that patient's target; plan items without one use the exercise default. The target is part of the plan, so it syncs online with it. Ranges: squat 80-145°, sit to stand 140-175°, knee extension 115-178°, knee bend 70-145°, side leg raise 15-45°, heel raise 28-55°, marching 95-155°, arm raise 80-175°.

**User side**
- Today's exercises with a "Done today" tick, a safety reminder, and setup steps before each exercise.
- Home: greeting, a "Today's plan" card with a start button, this week's day strip (dots on workout days) and pastel plan cards.
- Tab bar: Home, Calendar (finished and stopped-early days, tap for details), Progress (weekly stats and recent workouts) and Profile (Sound: None / English / Thai, Subtitles: None / English / Thai, install the app, sign out).
- Exercise pages play the practitioner's instruction video under "Watch how" before the user starts.
- Every exercise comes with a default instruction video (short NHS physio demos: Nottingham University Hospitals' Spine School for squats and sit to stand, The Rotherham NHS Foundation Trust for most others, MU Health for marching). Practitioners can swap it for their own link, or clear the box to show no video.
- Full-screen camera with the skeleton drawn on top. The checked body parts turn green when in a proper position (standing tall, seated, or at the target angle) and red when outside it (part-way, too deep, or leaning too far forward on squats). No angle numbers are shown on the body.
- A rep ring and timer at the top. Set, reps, a green/red form dot and the target along the bottom.
- 30-second rest between sets, then a summary screen. Results are saved to the practitioner's history.

**Exercises**

| Exercise | Joint measured | A rep counts when | Practitioner sets |
|---|---|---|---|
| Squats | Knee (hip-knee-ankle) | You bend to the target and stand back up past 160° | Depth, 80-130° (default 110°) |
| Sit to stand | Hip (shoulder-hip-knee) | You rise from seated (≤120°) to the target | Standing angle, 140-175° (default 160°) |
| Seated knee extension | Knee (hip-knee-ankle), either leg | You straighten from seated (≤110°) to the target, hold, and lower | Straightness, 130-178° (default 160°) |
| Standing knee bend | Knee (hip-knee-ankle), either leg | You bend the heel back to the target, hold, and stand straight again | Bend, 70-130° (default 100°) |
| Side leg raise | Leg out from the pelvis (knee-hip-other hip, minus 90°), either leg, facing the phone | You lift the leg out to the target, hold, and bring it back (≤12°) | Leg-out angle, 15-45° (default 25°) |
| Heel raises | Foot (knee-ankle-toe, minus 90°) | You rise onto your toes to the target, hold, and lower | Heel-lift angle, 28-55° (default 35°) |
| Marching on the spot | Hip (shoulder-hip-knee), either leg; each knee lift is one rep | You lift the knee to the target, hold, and put the foot down | Knee lift, 95-150° (default 130°) |
| Arm raises | Shoulder (hip-shoulder-elbow), upper body only, seated or standing | You raise the arms forward from your sides (≤35°) to the target, hold, and lower | Arm height, 80-175° (default 150°) |

The six newer exercises follow the strength and balance exercises used in fall-prevention programmes for older adults, such as the Otago Exercise Programme (front and back of the knee, side of the hip, calves), plus marching for balance and arm raises for shoulder range. Each has a "Why this helps" line, setup steps, Thai and English coaching, and a body-lean check where leaning is the usual cheat. **Staying on the person** (js/track.js, js/pose.js): the tracker uses MediaPipe's full pose model (more accurate than lite; phones that take over 85 ms a frame switch to lite mid-session), uses confidence 0.6, and follows the person exercising (see **Other people in the picture** below). A skeleton that is not a believable person (main joints barely seen, tiny in the picture, impossible limb lengths, or suddenly jumping across the room) is ignored and counts as not visible. On the marching video, the model alone followed the helper standing beside the exerciser; now it follows the exerciser (tests/track.test.mjs, real landmarks in tests/fixtures/poses.json). **Part of the body on screen:** each exercise only needs its own body parts (`need` in js/exercises.js), e.g. heel raises need hips to feet, side leg raises hips and ankles, marching and sit to stand hips and knees, arm raises shoulders, hips and elbows. The pose model still has to see the hips and some of the body above or below them: in tests on close-ups of only the legs and feet it found no person at normal settings, and at the lowest settings it guessed hips far outside the picture, so a legs-only view cannot be tracked. Joints the model guesses off the edge of the picture count as not seen. When parts are cut off, the screen says which way to tilt the phone (or step back, or tap − to zoom out). **How each one is measured** (js/exercises.js, checked against frames from each exercise's instruction video run through MediaPipe): *Side leg raise* uses the angle between the two legs (hip-to-ankle lines), facing the phone, usual target 20°; the old hip-to-hip line read a clear 30° lift as about 25°, right on the old 25° target, so reps were often missed. *Heel raises* measure how far the whole body (shoulders and hips) rises above the heels-down level the app learns as you stand, shown as an ankle angle: about 10° for a 3 cm heel lift (usual target), about 20° for a full raise; the toe points were too jumpy to use. Keep the phone still. *Sit to stand* and *Marching* read how upright the thigh is from the knee's height below the hip, so they work with the phone in front (as in their videos) or to the side; sit to stand is also capped by the knee angle so half standing does not count. Body lean is smoothed, and for side leg raises measured from the middle of the body, so one jumpy frame no longer spoils a rep. Once the target is reached, a wobble of 2-3° back does not restart the hold. Heel raise targets saved before Dec 2026 (old 28-55° foot-angle scale) fall back to the usual target.

A rep only counts when the person starts from the proper position (fully standing for squats, seated for sit-to-stand), reaches the target and **holds it**, keeps good form the whole way (no leaning too far forward, no going dangerously deep), takes long enough (no bouncing), and stays fully in view (shoulder, hip, knee and ankle clearly visible). Anything else is logged as "not counted" and the coach says why.

| Strictness | Hold at target | Minimum time per rep |
|---|---|---|
| Gentle | 0.3 s | 1.5 s |
| Standard (default) | 0.6 s | 2 s |
| Strict | 1 s | 3 s |

For sit-to-stand the minimum time applies to the way up, so it is halved. With **Custom** counting the practitioner sets each of these numbers (and the angles) per exercise.

**Spoken feedback** (browser speech, mute button on screen): "Stand up tall to begin", "Good, now slowly bend your knees", "Try to bend a little lower", "Try to stand up all the way", "Keep your chest up" (squats, if leaning over 50°), "Step back so I can see your whole body", rep counts, "One more!", "Nice and slow" for rushed reps, set complete / rest / get ready, and a well done at the end.

**Language.** The button at the top right of every screen (hidden while exercising) switches the whole site between English and Thai (ภาษาไทย). The choice is saved on the phone; the first visit follows the phone's language. All on-screen text lives in js/i18n.js (`t('English text')` returns the Thai version when Thai is on). Text that was already written in both languages, the coach's sound and subtitles, and anything people type stay as they are. In Thai, Thai letters use Prompt by Cadson Demak (fonts/, SIL Open Font License, free for any use; licence in fonts/OFL-Prompt.txt), cut down to Thai letters only so each file is about 14 KB and saved for offline use; numbers and English words keep Outfit.

**Made-up patients and history** (2026-12-13, for showing the app): ten made-up older adults (five with Doctor Chuchu, five with Doctor Tim, each with their own `<first name>@gmail.com` login) and about two months of made-up workouts for every patient were added once, then made ordinary patients at Bobby's request. The generator and its Profile screen were removed afterwards (see git history, PRs 38 and 39). The made-up workouts still carry `demo: true` in Firestore (patients/{id}/sessions), so they can be found and deleted in the console; the patients' old `demo` marks are dropped by the app (js/store.js migrate, cloudmap RETIRED_USER_FIELDS).

**Other people in the picture:** the app follows only one person. It looks for up to 5 people, chooses the biggest one near the middle (closest to the phone), and then shows the pose model only the part of the picture around that person, so people behind are not drawn or counted. If that person disappears it waits 3 seconds for them before choosing again (about half a second before the first rep). Until the first rep of each set, someone clearly bigger can take over after about 1 second, in case the patient walks into view last. Tap a person in the picture to follow them instead. Looking for everyone all the time was tried and was slower and lost the patient more often when people overlapped. Someone right behind or in front of the patient can still confuse it (js/follow.js, tests/follow.test.mjs). The person followed then goes through the believable-body check above (js/track.js). Two detectors run: the full model follows the patient (lite on slow phones) and the lite model looks for everyone, only while choosing.

**Camera zoom** during a session: big + / − buttons on the right edge (1.0× = picture fills the screen, as before). Zooming out shows the whole camera picture, so more of the body fits; zooming in goes up to 3×. Where the browser can drive the camera's own zoom (mostly Android Chrome, also a wide lens below 1× if the phone offers it) that is used first; otherwise the picture is scaled on screen. On computers the webcam is asked for its full 16:9 picture (asking for 4:3 cut off the sides). On the back camera of phones that list an ultra-wide lens by name (iPhone: "Back Ultra Wide Camera"), zooming out past the main camera's whole picture switches to that lens; zoom-out then ends at 0.5×, the ultra-wide picture filling the screen, like the iPhone camera app. Pose detection always runs on the full camera frame and the skeleton is scaled with the video, so the green/red joints stay lined up. The choice is saved on the phone for the front and back camera separately (js/zoom.js, tests/zoom.test.mjs).

**Sound and subtitles** are chosen separately (Profile, the exercise page, or the speaker button during a session): Sound None / English / Thai and Subtitles None / English / Thai, saved on the phone (js/settings.js). **Thai voice coach** (default): every cue above is spoken in complete, natural Thai the way a friendly trainer talks (js/phrases.js), for example "ยืนตัวตรงก่อน แล้วค่อยเริ่มนะครับ", "ย่อลงอีกนิดครับ", "นั่งลงอีกนิดครับ", "ค้างท่านี้ไว้ก่อนครับ", and rep counts. The "step back so I can see you" hint is shown on screen only, not spoken. The voice is a recorded natural male voice (Thai: Niwat, English: Andrew, Microsoft neural voices), one small MP3 per line in audio/, played through Web Audio and preloaded when the exercise starts. After changing a phrase, run `pip install edge-tts` then `node tools/make-voice.mjs` to record the new lines (a test fails if any line has no clip). Step coaching: if a rep stalls part way for 3 seconds the coach says "go a little lower" / "stand up a little more", and if they stay at the top or bottom it says "stand up tall" / "sit down a little more"; after each sit-to-stand rep it says "now sit down slowly". If a clip can't load, the phone's own speech says the line instead.

**Wellbeing and safety** (js/care.js)
- After each workout patients rate pain 0-10 and how hard it felt (Easy / Just right / Hard / Too hard). Pain 6 or more shows advice to rest and talk to their practitioner.
- A big red "Stop, I feel unwell · หยุด ไม่สบาย" button is always on the session screen (also during rests). It stops at once, saves the stop, and shows calm steps, a "Call 1669" emergency button, a call button for the practitioner (if their phone is set) and a "What do you feel?" choice (dizzy, pain, short of breath, chest pain, very tired, something else).
- Rests between sets suggest sitting down and breathing slowly, with "30 s more rest". After an exercise with more left today, patients are told to rest a minute first.
- Practitioners see unwell stops, high pain (6+), pain going up three times in a row and "too hard" at the top of "Needs your attention", plus a pain chart, the flags and the last check on each patient's page.
- Daily reminder (patient Profile): a time of day. MoveWell sends a notification while it is open or in the background; "Add to calendar" downloads a daily calendar event with an alarm, which works even when the app is closed (and is the only option on iPhone until MoveWell is added to the Home Screen). Real push reminders need the online server.
- Progress report (patient page): one A4 page for the last 30 or 90 days with workouts, plan followed, active days, reps, full-range %, streaks, each exercise's angles (first to last), the pain chart, effort, unwell stops and notes. "Print or save as PDF" uses the phone's print screen.
- Text size (Profile, both roles): Normal, Large or Extra large, saved on the phone.

## How it works

- Plain HTML, CSS and JavaScript modules. No build step.
- Pose detection: [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) (lite model), loaded from a CDN and run on the phone. Video never leaves the device.
- The app uses whichever side of the body the camera sees best, so the phone should face the person side-on.
- Storage: browser `localStorage`. **All data stays on one device**, so a practitioner and a user only share data if they use the same phone. A real backend is the next step for separate devices.

```
index.html
css/styles.css
js/app.js        screens and the exercise session
js/exercises.js  exercise settings, angle maths, rep counter (pure, tested)
js/pose.js       camera + MediaPipe + skeleton drawing
js/follow.js     chooses the patient and keeps following them when other people are in the picture
js/track.js      ignores skeletons that are not a believable body; which body parts must be on screen
js/zoom.js       camera zoom during a session (camera zoom or on-screen scale, saved per camera)
js/voice.js      spoken feedback (recorded clips, phone speech as backup) and subtitles
audio/           recorded coach lines (audio/manifest.json maps text to clip)
tools/make-voice.mjs  records the coach lines
js/settings.js   sound / subtitle choices (None, English, Thai)
js/fx.js         vibration, rep chime, confetti
sw.js            offline support so the app can be installed
manifest.webmanifest, icons/   app name, icon and launch colours
logo/            Bobby's MoveWell logo: mark split into arches + head (for the opening animation) and wordmark
js/phrases.js    coaching phrases in Thai and English
js/calendar.js   calendar of workouts, planned days and check-ups
js/schedule.js   which exercises are planned on which day
js/video.js      instruction video links (YouTube, Vimeo, .mp4)
js/store.js      demo storage
tests/           node --test tests/*.test.mjs
```

## Running it

**Live site:** https://bbobbykn.github.io/Exercise/ (deployed by `.github/workflows/pages.yml` on every push to `main`; Settings → Pages → Source must be "GitHub Actions").

Phones only allow the camera on `https://` pages (or `localhost`). Any static host works: GitHub Pages, Netlify, Vercel or Cloudflare Pages. Upload this folder as is.

On a computer: `npx serve .` (or `python3 -m http.server`) and open `http://localhost:3000` with a webcam.

**Updating:** file links carry a version (`?v=…` in `index.html` and every `import` in `js/`). Change it on each release so phones load the new files instead of cached ones.

## Patient accounts

- **Sign up** (`js/app.js` userSignup): name, optional age, username (3-20 of a-z 0-9 . _), email, password (6+). Optional patient ID: if the practitioner already made a record for them, the account joins it and keeps the plan.
- **Sign in** with username + password. **Forgot password** sends a reset link to the patient's email.
- **Change sign-in email**: Profile > *Sign-in email*. Patients confirm with their password (or patient ID for ID logins). Phone-only accounts and ID logins change at once; online accounts change at once with Firebase `updateEmail`, which needs Authentication > Settings > Email enumeration protection turned off (it is, Bobby's choice); if it is on, they get a link at the new email instead (`verifyBeforeUpdateEmail`).
- Rules and hashing: `js/accounts.js`. Sign up / sign in / reset: `js/auth.js`.
- **Two modes.** With `js/firebase-config.js` left as `null`, accounts stay on this phone (salted SHA-256 hashes) and forgot password asks the practitioner, who can use *Set a new password* on the patient's page. To go online, create a Firebase project, turn on Authentication > Email/Password, create a Firestore database, publish `firestore.rules`, add `bbobbykn.github.io` under Authentication > Settings > Authorized domains, then paste the web config into `js/firebase-config.js`. Firebase then holds the accounts and sends the reset emails.

## Online accounts and sync

Online since 2026-12-11 (Firebase project `movewell-adeca`, Firestore in Bangkok). With a Firebase config in `js/firebase-config.js`, practitioners and patients use the same data from any phone or computer. With `null`, everything stays on one phone, as before.

- **Practitioners** create an account with name, email and password (6+), sign in with email + password on any device, and get a *Forgot password?* email. Accounts made earlier on a phone (name + PIN, including the demo) still sign in with name + PIN in the same boxes, but stay on that phone.
- **Moving a phone's data online.** When an online practitioner signs in on a phone that has patients under a name + PIN account, the app offers *Bring your patients online* (enter that name and PIN). Patients, plans, check-ups and workout history move to the online account. It is also on Profile > *Move patients online*. A patient whose account is on one phone is offered *Use MoveWell on any phone* when they sign in (or Profile > *Use on any phone*): they confirm their email (and choose a 6+ character password if they used their 4-digit ID), and their record goes online. Older `<name>@gmail.com` usernames then sign in with their real email.
- **What syncs** (`js/sync.js`): patient profile and photo, plan, check-ups, workouts, and the practitioner's profile. Changes are sent a moment after they are made, and other phones get them through live listeners; screens that only show information (home, progress, profile) redraw by themselves. Offline, the phone keeps working from its own copy and Firestore sends queued changes when the internet is back (Profile shows *Online account: Saved online / Saving / No internet*).
- **Name + patient ID logins work on any phone** (`js/idlogin.js`): when a practitioner's patients are online, each patient with an ID login (name or `<name>@gmail.com` + 4-digit ID) gets an online account behind the scenes, so they can sign in on any phone or browser. If they later sign up with their ID to choose their own username and password, their record moves to that account and the ID login stops working.
- **Add by patient ID** works across phones: the practitioner types the 4-digit ID and the patient joins their list, if they have no practitioner yet. A patient who signs up with the ID their practitioner gave them joins the record the practitioner made.
- **Security** (`firestore.rules`): a practitioner reads and writes only patients linked to them; a patient only their own record and workouts; nobody can list records, usernames or patient IDs. A practitioner can't take another practitioner's patient or change who owns a record; a patient can't change their practitioner. Removing a patient who has their own account only unlinks them.
- **Layout** (`js/cloudmap.js`): `practitioners/{uid}`, `patients/{recordId}` (with `pro` and `owner`), `patients/{recordId}/sessions/{id}`, `patientIds/{ID}`, `usernames/{name}`. Passwords and PINs never leave the phone.
- **Tests:** `tests/cloudmap.test.mjs` runs with the others. `tests/rules.emulator.mjs` (security rules) and `tests/sync.browser.mjs` (three phones: move data online, sign in on a new phone, patient sign-up with ID, plan changes both ways, a workout done offline, another practitioner blocked, demo still working) need the Firebase emulators; see the top of each file.

### Turning it on (Firebase, free plan)

1. Go to console.firebase.google.com and create a project (Analytics can be off).
2. Build > Authentication > Get started > Email/Password > Enable > Save.
3. Build > Firestore Database > Create database > pick a location near your patients > Start in production mode.
4. In Firestore > Rules, replace everything with `firestore.rules` from this repo and Publish.
5. Authentication > Settings > Authorized domains: add `bbobbykn.github.io`.
6. Project settings (gear) > General > Your apps > Web (`</>`), register "MoveWell", and copy the `firebaseConfig` values into `js/firebase-config.js`. These values are meant to be public; the rules protect the data.

## Privacy and consent (PDPA)

MoveWell keeps health information (workouts, joint angles, pain and effort, "I feel unwell" reports) and photos, which Thailand's PDPA treats as sensitive personal data. So:

- Patient and practitioner sign-up show a short privacy summary, a link to the full notice, and a tick box that must be ticked before the account is made.
- Anyone who has not agreed to the current notice (accounts made before it, or after the notice version changes) is asked once when they next open the app.
- The agreement is saved on the person's record as `consent: { v, at, lang }` and goes online with it. Profile > Privacy shows the notice, when they agreed, how to contact KKB Corporation (the data controller) about their information, and "Withdraw consent", which marks the record (`withdrawn`) and signs them out.
- The notice text (English and Thai side by side) is in `js/privacy.js`. Raise `PRIVACY_VERSION` there when its meaning changes, so everyone is asked again. The wording has not been reviewed by a lawyer yet; it should be checked by one or by the hospital's data protection officer.

## Known limits

- Online sync needs the Firebase setup above; until then everything is stored per phone.
- A practitioner-made patient ID is 4 digits, so someone who guesses an unused ID could sign up with it before the real patient. The practitioner would then see a username they don't recognise on that patient's page; longer IDs or a one-time invite code would close this.
- Online mode lets anyone who knows a username look up its email (needed to sign in by username without a paid server function).
- Patient records a practitioner makes hold details before the patient agrees in the app; the practitioner's tick box says they only add patients who agreed. Withdrawing consent stops the app for that person; deleting their data is still done by KKB on request.
- Angles are 2D from one camera, so accuracy is best side-on with the whole body in view and good lighting.
- Thresholds (start/standing angles, trunk lean) are sensible defaults and should be checked by a practitioner with real users.

## Install as an app

MoveWell is an installable web app. On Android (Chrome) tap Profile > Install the app. On iPhone, Safari > Share > Add to Home Screen (Profile > Install the app shows these steps). It opens full screen with its own icon and launch screen, keeps the screen awake during exercise, buzzes on each rep (Android), and works offline after the first visit (the movement tracker is saved after the first workout).

The opening screen draws the MoveWell logo in (arches sweep in, the head drops and bounces, then the wordmark rises), then the start screen shows the logo with the head gently bobbing. Sign-in pages show the logo at the top. App icons are made from logo/mark.png.

The opening screen also shows four MoveWell people (art/, cut from Bobby's illustration) popping up on a floor and moving in place. Tap to skip. The marching exercise and the patient card on the start screen use the marching illustration; other exercises keep their line drawings, which show each exact movement.

Practitioner side uses Bobby's care-team illustration (art/pro-*.webp): start card, sign-in hero, dashboard hero, progress and add-patient banners, profile team card, and the empty state. The dashboard adds today's tiles (exercised today, need a nudge, check-ups this week), a 'Needs your attention' list (no workout 3+ days, stopped early, or not started), and a patient search when there are more than two patients.
