const PREFS_KEY = 'sh_prefs_v1';

let audioCtx = null;
let prefs = loadPrefs();

export function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { sound: false, haptics: true };
    const parsed = JSON.parse(raw);
    return {
      sound: Boolean(parsed?.sound),
      haptics: parsed?.haptics !== false,
    };
  } catch {
    return { sound: false, haptics: true };
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Opslag geblokkeerd: voorkeur geldt wel voor deze sessie.
  }
}

export function isSoundEnabled() {
  return prefs.sound;
}

export function isHapticsEnabled() {
  return prefs.haptics;
}

export function setSoundEnabled(enabled) {
  prefs.sound = Boolean(enabled);
  savePrefs();
  if (prefs.sound) {
    unlockAudio();
    playCue('unlock', true);
  }
  return prefs.sound;
}

export function setHapticsEnabled(enabled) {
  prefs.haptics = Boolean(enabled);
  savePrefs();
  if (prefs.haptics) vibrate('tap', true);
  return prefs.haptics;
}

export function unlockAudio() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!audioCtx) audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, startOffset, duration, type = 'triangle', gainPeak = 0.09) {
  const ctx = unlockAudio();
  if (!ctx) return;
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playCue(cue, force = false) {
  if (!force && !prefs.sound) return;
  try {
    if (cue === 'unlock' || cue === 'tap') {
      playTone(520, 0, 0.07, 'sine', 0.05);
    } else if (cue === 'undo') {
      playTone(340, 0, 0.09, 'triangle', 0.06);
      playTone(260, 0.06, 0.12, 'triangle', 0.05);
    } else if (cue === 'vote_pass') {
      playTone(392, 0, 0.14, 'triangle', 0.08);
      playTone(523.25, 0.1, 0.22, 'triangle', 0.08);
    } else if (cue === 'vote_fail') {
      playTone(185, 0, 0.18, 'sawtooth', 0.05);
      playTone(145, 0.1, 0.24, 'triangle', 0.07);
    } else if (cue === 'policy_a') {
      playTone(440, 0, 0.18, 'triangle', 0.09);
      playTone(659.25, 0.12, 0.3, 'triangle', 0.09);
    } else if (cue === 'policy_b') {
      playTone(130.8, 0, 0.28, 'sawtooth', 0.06);
      playTone(98, 0.05, 0.36, 'triangle', 0.1);
    } else if (cue === 'danger') {
      playTone(110, 0, 0.38, 'sawtooth', 0.08);
      playTone(103.8, 0.28, 0.45, 'triangle', 0.1);
    } else if (cue === 'timer_done') {
      playTone(660, 0, 0.16, 'triangle', 0.1);
      playTone(660, 0.22, 0.16, 'triangle', 0.1);
      playTone(880, 0.44, 0.32, 'triangle', 0.11);
    } else if (cue === 'game_over_a') {
      playTone(392, 0, 0.18, 'triangle', 0.09);
      playTone(493.88, 0.14, 0.18, 'triangle', 0.09);
      playTone(587.33, 0.28, 0.42, 'triangle', 0.1);
    } else if (cue === 'game_over_b') {
      playTone(196, 0, 0.24, 'sawtooth', 0.07);
      playTone(155.56, 0.18, 0.28, 'sawtooth', 0.07);
      playTone(130.81, 0.36, 0.5, 'triangle', 0.1);
    }
  } catch {
    // Audiobeperking van browser negeren.
  }
}

const HAPTIC_PATTERNS = {
  tap: 18,
  turn: [30, 40, 30],
  policy_a: 25,
  policy_b: [45, 35, 70],
  danger: [80, 40, 80],
  timer_done: [120, 60, 120, 60, 200],
  game_over: [100, 50, 160],
};

export function vibrate(kind = 'tap', force = false) {
  if (!force && !prefs.haptics) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(HAPTIC_PATTERNS[kind] ?? 20);
    }
  } catch {
    // Niet ondersteund (bijv. iOS Safari): stil negeren.
  }
}

export function triggerFeedback(cue, hapticKind = null) {
  playCue(cue);
  if (hapticKind) vibrate(hapticKind);
}