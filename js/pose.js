// Camera access and in-browser pose detection with MediaPipe Pose Landmarker.
// Video never leaves the phone: the model runs locally in the browser.

import { MAX_PEOPLE } from './follow.js?v=20261213follow';

const MP_VERSION = '0.10.14';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
// The "full" model tracks bodies more accurately than "lite" and is less
// likely to mistake furniture or shapes for a person; phones that are too
// slow for it switch to lite during the session (see runDetection).
const MODEL_URL = {
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
};

// Higher confidence than the default 0.5, so weak "bodies" in the
// background (furniture, shadows) are dropped.
const CONFIDENCE = {
  minPoseDetectionConfidence: 0.6,
  minPosePresenceConfidence: 0.6,
  minTrackingConfidence: 0.6,
};

// Two detectors (js/follow.js chooses and follows the patient with them):
// "one" follows a single person smoothly (VIDEO mode, full model, lite on
// slow phones); "all" finds up to MAX_PEOPLE so the patient can be chosen.
// "all" treats every picture as new (IMAGE): in VIDEO mode it holds on to
// people seen earlier and can miss someone who steps in front of them. It
// runs only while choosing, and uses the lite model to stay quick.
export const POSE_OPTIONS = {
  one: { runningMode: 'VIDEO', numPoses: 1, ...CONFIDENCE },
  all: { runningMode: 'IMAGE', numPoses: MAX_PEOPLE, ...CONFIDENCE },
};

const landmarkers = {};

function loadDetector(kind, variant) {
  const key = `${kind}-${variant}`;
  if (!landmarkers[key]) {
    landmarkers[key] = (async () => {
      const { FilesetResolver, PoseLandmarker } = await import(`${MP_BASE}/vision_bundle.mjs`);
      const fileset = await FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
      const options = (delegate) => ({ baseOptions: { modelAssetPath: MODEL_URL[variant], delegate }, ...POSE_OPTIONS[kind] });
      try {
        return await PoseLandmarker.createFromOptions(fileset, options('GPU'));
      } catch {
        return await PoseLandmarker.createFromOptions(fileset, options('CPU'));
      }
    })();
    landmarkers[key].catch(() => delete landmarkers[key]);
  }
  return landmarkers[key];
}

// Returns { one, all } (see POSE_OPTIONS).
export async function loadPoseModel(variant = 'full') {
  const one = await loadDetector('one', variant);
  return { one, all: await loadDetector('all', 'lite') };
}

// Phones and tablets (iPads report themselves as a Mac with a touch screen).
export function isMobileDevice(nav = globalThis.navigator) {
  const ua = nav?.userAgent ?? '';
  return /Android|iPhone|iPad|iPod|Mobi/i.test(ua) || (/Macintosh/.test(ua) && (nav?.maxTouchPoints ?? 0) > 1);
}

// Picture size to ask for. Phone cameras give their whole view at 4:3.
// Computer webcams are 16:9, and asking them for 4:3 cuts off the sides,
// so computers ask for 16:9 to see the full width of the room.
export function cameraSize(mobile) {
  return mobile ? { width: { ideal: 640 }, height: { ideal: 480 } } : { width: { ideal: 1280 }, height: { ideal: 720 } };
}

// The ultra-wide back lens (the "0.5" camera), where the browser lists it
// separately, for example "Back Ultra Wide Camera" on iPhone.
export function findWideLens(devices) {
  const wide = /ultra[\s-]?wide|ultrawide|อัลตร้?า\s?ไวด์|0[.,]5\s?x/i;
  return devices?.find?.((d) => d.kind === 'videoinput' && wide.test(d.label ?? '') && !/front|user|หน้า/i.test(d.label ?? ''))?.deviceId ?? null;
}

export async function wideLensId() {
  try { return findWideLens(await navigator.mediaDevices.enumerateDevices()); } catch { return null; }
}

// deviceId: start a particular camera (the ultra-wide lens) instead of
// choosing by front/back.
export async function startCamera(video, facingMode = 'user', { deviceId } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('This browser cannot use the camera. Open the app over https in Chrome or Safari.');
  }
  const plain = { ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode }), ...cameraSize(isMobileDevice()) };
  // Only Android phones are asked for the camera's own zoom. On computers
  // (for example Chrome on a Mac) asking for zoom can stop the webcam from
  // starting ("Timeout starting video source"), and iPhones don't offer it.
  // If the zoom request fails for any reason, start the camera plainly.
  const askZoom = /Android/i.test(globalThis.navigator?.userAgent ?? '');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: askZoom ? { ...plain, zoom: true } : plain });
  } catch (err) {
    if (!askZoom || err?.name === 'NotAllowedError') throw err;
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: plain });
  }
  try {
    video.srcObject = stream;
    video.muted = true;
    video.setAttribute('playsinline', '');
    await video.play();
    if (!video.videoWidth) await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));
  } catch (err) {
    stopCamera(stream); // never leave the camera on if the picture fails to start
    throw err;
  }
  return stream;
}

export function stopCamera(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}

// The two ways js/follow.js looks at a picture (a video or canvas).
// models.one may be swapped later (see runDetection).
export function poseFinders(models, source, size = () => [source.videoWidth, source.videoHeight]) {
  const masked = document.createElement('canvas');
  const ctx = masked.getContext('2d');
  return {
    findAll: () => models.all.detect(source).landmarks ?? [],
    // The rest of the picture is blacked out instead of cut off, so joint
    // positions stay the same as in the full picture.
    findOne: ({ left, top, right, bottom }, fresh) => {
      const [w, h] = size();
      if (masked.width !== w || masked.height !== h) { masked.width = w; masked.height = h; }
      const x = Math.floor(left * w), y = Math.floor(top * h);
      const aw = Math.ceil(right * w) - x, ah = Math.ceil(bottom * h) - y;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      // An empty picture makes the model let go of whoever it followed before.
      if (fresh) models.one.detectForVideo(masked, performance.now());
      if (aw > 0 && ah > 0) ctx.drawImage(source, x, y, aw, ah, x, y, aw, ah);
      return models.one.detectForVideo(masked, performance.now()).landmarks?.[0] ?? null;
    },
  };
}

// Calls onFrame with the finders for each new video frame. If the full
// model is too slow on this phone (over 85 ms a frame on average for the
// person followed), it switches to the lite model so the picture keeps up.
export function runDetection(loaded, video, onFrame, { slowMs = 85 } = {}) {
  const models = { ...loaded };
  const plain = poseFinders(models, video);
  let timed = 0, total = 0, switching = false;
  const finders = {
    findAll: plain.findAll,
    findOne: (...args) => {
      const t0 = performance.now();
      const found = plain.findOne(...args);
      if (!switching && ++timed > 5) {
        total += performance.now() - t0; // skip the first frames, which warm up
        if (timed === 35 && total / 30 > slowMs) {
          switching = true;
          loadDetector('one', 'lite').then((lite) => { models.one = lite; }).catch(() => {});
        }
      }
      return found;
    },
  };
  let running = true;
  let lastTime = -1;
  const loop = () => {
    if (!running) return;
    if (video.readyState >= 2 && video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      onFrame(finders);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return () => (running = false);
}

const BONES = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 31], [28, 32], [27, 29], [28, 30], [29, 31], [30, 32],
];

// Draws the skeleton. Body parts the exercise checks are drawn thicker in
// green (proper position) or red (outside the proper range); the rest is white.
// checks: [{ ids: [landmark indices], good }] from formChecks.
// mirrored: flip x to match a mirrored selfie preview.
export const GOOD = '#22c55e';
export const BAD = '#ef4444';

export function drawPose(canvas, landmarks, { checks = [], mirrored }) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (!landmarks) return;
  const px = (p) => [(mirrored ? 1 - p.x : p.x) * w, p.y * h];
  const scale = Math.max(w, h) / 640;
  const visible = (p) => (p.visibility ?? 1) >= 0.4;
  const line = (a, b) => {
    ctx.beginPath();
    ctx.moveTo(...px(a));
    ctx.lineTo(...px(b));
    ctx.stroke();
  };
  const dot = (p, r) => {
    ctx.beginPath();
    ctx.arc(...px(p), r, 0, Math.PI * 2);
    ctx.fill();
  };

  ctx.lineCap = 'round';
  ctx.lineWidth = 4 * scale;
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.fillStyle = '#ffffff';
  for (const [a, b] of BONES) {
    if (visible(landmarks[a]) && visible(landmarks[b])) line(landmarks[a], landmarks[b]);
  }
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    if (visible(landmarks[i])) dot(landmarks[i], 4 * scale);
  }

  for (const { ids, good } of checks) {
    const color = good ? GOOD : BAD;
    const pts = ids.map((i) => landmarks[i]);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 9 * scale;
    for (let k = 1; k < pts.length; k++) line(pts[k - 1], pts[k]);
    // A ring on the joint itself (the middle point of a three-point check).
    if (pts.length === 3) {
      dot(pts[1], 13 * scale);
      ctx.fillStyle = '#ffffff';
      dot(pts[1], 5 * scale);
    }
  }
}
