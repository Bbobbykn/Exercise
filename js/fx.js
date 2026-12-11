// Small touches that make the app feel native: vibration on phones that
// support it (Android; iPhones ignore it) and a soft chime made in the
// browser, so no sound files need downloading.

let ctx = null;

export function haptic(pattern = 12) {
  try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
}

// kind: 'rep' (soft ding), 'set' (two rising notes), 'done' (three notes)
export function chime(kind = 'rep') {
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const notes = { rep: [880], set: [660, 990], done: [523, 659, 784, 1047] }[kind] ?? [880];
    notes.forEach((f, i) => {
      const t = ctx.currentTime + i * 0.13;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.4);
    });
  } catch { /* no audio */ }
}

// The page's one shared audio context (also plays the coach's voice clips).
export function audioContext() {
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch { return null; }
}

// Unlock audio on a tap (phones block sound until the user touches the page).
export function unlockAudio() {
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume();
  } catch { /* no audio */ }
}

// Little burst of pastel confetti for finishing a workout.
export function confetti(host, count = 60) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#b3a4f4', '#f5c46e', '#aecbfa', '#a9e5b2', '#efaaf0', '#a8e1ec'];
  const layer = document.createElement('div');
  layer.className = 'confetti';
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    p.style.setProperty('--x', `${Math.random() * 100}vw`);
    p.style.setProperty('--dx', `${(Math.random() - 0.5) * 40}vw`);
    p.style.setProperty('--r', `${Math.random() * 720 - 360}deg`);
    p.style.setProperty('--d', `${1.8 + Math.random() * 1.6}s`);
    p.style.setProperty('--delay', `${Math.random() * 0.4}s`);
    p.style.background = colors[i % colors.length];
    layer.appendChild(p);
  }
  host.appendChild(layer);
  setTimeout(() => layer.remove(), 4200);
}
