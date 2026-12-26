import { playCue, vibrate } from './feedback.js';

const DEFAULT_MS = 60_000;

const timerState = {
  durationMs: DEFAULT_MS,
  remainingMs: DEFAULT_MS,
  running: false,
  endsAtLocal: null,
  expired: false,
  remote: false,
  remoteEmit: null,
  panelOpen: false,
};

let tickHandle = null;
let svgIdSeq = 0;

function getRemainingMs() {
  if (timerState.running && timerState.endsAtLocal !== null) {
    return Math.max(0, timerState.endsAtLocal - Date.now());
  }
  return Math.max(0, timerState.remainingMs);
}

function formatMs(ms) {
  const totalSec = Math.ceil(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function setTimerMode({ remote = false, emitAction = null } = {}) {
  timerState.remote = Boolean(remote);
  timerState.remoteEmit = typeof emitAction === 'function' ? emitAction : null;
  if (!timerState.remote) {
    timerState.panelOpen = false;
  }
}

export function isTimerActive() {
  const rem = getRemainingMs();
  return timerState.running || timerState.expired || (rem > 0 && rem < timerState.durationMs);
}

export function applyRemoteTimer(payload) {
  if (!payload || typeof payload !== 'object') return;
  const now = Date.now();
  const serverOffset =
    typeof payload.serverNow === 'number' ? payload.serverNow - now : 0;

  const durationMs =
    typeof payload.durationMs === 'number' && payload.durationMs > 0
      ? payload.durationMs
      : DEFAULT_MS;
  const running = Boolean(payload.running);
  const endsAtLocal =
    running && typeof payload.endsAt === 'number'
      ? payload.endsAt - serverOffset
      : null;
  const remainingMs =
    running && endsAtLocal !== null
      ? Math.max(0, endsAtLocal - now)
      : Math.max(0, Number(payload.remainingMs ?? durationMs));

  const wasRunning = timerState.running;
  timerState.durationMs = durationMs;
  timerState.remainingMs = remainingMs;
  timerState.running = running && remainingMs > 0;
  timerState.endsAtLocal = timerState.running ? endsAtLocal : null;
  timerState.expired = !timerState.running && remainingMs === 0;

  if (timerState.running || timerState.expired) {
    timerState.panelOpen = true;
    ensureLoop();
  } else if (remainingMs === durationMs) {
    stopTimerLoop();
    timerState.panelOpen = false;
  } else {
    stopTimerLoop();
  }

  // Geen achterstallig alarm bij laat binnenkomen; alleen bij echt aflopen in loop.
  if (wasRunning && !timerState.running && timerState.expired) {
    playCue('timer_done');
    vibrate('timer_done');
  }

  updateTimerDom();
}

export function resetLocalTimer() {
  stopTimerLoop();
  timerState.durationMs = DEFAULT_MS;
  timerState.remainingMs = DEFAULT_MS;
  timerState.running = false;
  timerState.endsAtLocal = null;
  timerState.expired = false;
  timerState.panelOpen = false;
  updateTimerDom();
}

function ensureLoop() {
  if (tickHandle !== null || !timerState.running) return;
  tickHandle = window.setInterval(() => {
    const rem = getRemainingMs();
    if (rem <= 0) {
      timerState.running = false;
      timerState.endsAtLocal = null;
      timerState.remainingMs = 0;
      timerState.expired = true;
      stopTimerLoop();
      updateTimerDom();
      playCue('timer_done');
      vibrate('timer_done');
      return;
    }
    updateTimerDom();
  }, 150);
}

export function stopTimerLoop() {
  if (tickHandle !== null) {
    window.clearInterval(tickHandle);
    tickHandle = null;
  }
}

export function getTimerSnapshot() {
  const remainingMs = getRemainingMs();
  const fraction =
    timerState.durationMs > 0
      ? Math.min(1, remainingMs / timerState.durationMs)
      : 0;
  const status = timerState.expired
    ? 'expired'
    : timerState.running
      ? remainingMs <= 10_000
        ? 'urgent'
        : 'running'
      : remainingMs < timerState.durationMs && remainingMs > 0
        ? 'paused'
        : 'idle';
  return {
    remainingMs,
    durationMs: timerState.durationMs,
    fraction,
    running: timerState.running,
    expired: timerState.expired,
    status,
    formatted: formatMs(remainingMs),
  };
}

function sandGeometry(fraction) {
  const clamped = Math.max(0, Math.min(1, fraction));
  const root = Math.sqrt(clamped);
  const topHeight = 32 * root;
  const topY = 48 - topHeight;
  const botHeight = 30 * (1 - root);
  const botY = 86 - botHeight;
  return { topY, topHeight, botY, botHeight };
}

export function updateTimerDom() {
  const snap = getTimerSnapshot();
  const geom = sandGeometry(snap.fraction);
  const showBanner = timerState.panelOpen || isTimerActive();

  document.querySelectorAll('[data-timer-banner]').forEach((el) => {
    el.classList.toggle('is-open', showBanner);
  });

  document.querySelectorAll('[data-timer-trigger]').forEach((btn) => {
    btn.classList.toggle('is-running', snap.running);
    btn.classList.toggle('is-expired', snap.expired);
    const label = btn.querySelector('[data-timer-trigger-label]');
    if (label) {
      label.textContent = snap.expired
        ? '0:00!'
        : snap.running || snap.status === 'paused'
          ? snap.formatted
          : '1:00';
    }
  });

  document.querySelectorAll('[data-timer-widget]').forEach((widget) => {
    widget.dataset.state = snap.status;
    const readout = widget.querySelector('[data-timer-readout]');
    if (readout) readout.textContent = snap.expired ? '0:00' : snap.formatted;
    const label = widget.querySelector('[data-timer-status]');
    if (label) {
      label.textContent =
        snap.status === 'expired'
          ? 'Tijd is om!'
          : snap.status === 'urgent'
            ? 'Laatste seconden!'
            : snap.status === 'running'
              ? 'Gesprek loopt'
              : snap.status === 'paused'
                ? 'Gepauzeerd'
                : 'Gesprekstimer';
    }
    const topRect = widget.querySelector('[data-sand-top]');
    if (topRect) {
      topRect.setAttribute('y', geom.topY.toFixed(2));
      topRect.setAttribute('height', geom.topHeight.toFixed(2));
    }
    const botRect = widget.querySelector('[data-sand-bottom]');
    if (botRect) {
      botRect.setAttribute('y', geom.botY.toFixed(2));
      botRect.setAttribute('height', geom.botHeight.toFixed(2));
    }
    const stream = widget.querySelector('[data-sand-stream]');
    if (stream) {
      stream.style.opacity = snap.running && snap.remainingMs > 0 ? '0.9' : '0';
    }
    const pauseBtn = widget.querySelector('[data-action="timer-toggle"]');
    if (pauseBtn) {
      pauseBtn.textContent = snap.running
        ? 'Pauze'
        : snap.status === 'paused'
          ? 'Hervat'
          : 'Start 1:00';
    }
  });
}

export function handleTimerAction(action) {
  if (action === 'timer-open') {
    if (isTimerActive()) {
      timerState.panelOpen = !timerState.panelOpen;
      updateTimerDom();
      return true;
    }
    timerState.panelOpen = true;
    if (timerState.remote && timerState.remoteEmit) {
      timerState.remoteEmit('start');
      updateTimerDom();
      return true;
    }
    return handleTimerAction('timer-start');
  }

  if (action === 'timer-close-local') {
    timerState.panelOpen = false;
    updateTimerDom();
    return true;
  }

  if (
    timerState.remote &&
    timerState.remoteEmit &&
    (action === 'timer-start' ||
      action === 'timer-toggle' ||
      action === 'timer-add-30' ||
      action === 'timer-reset')
  ) {
    const map = {
      'timer-start': 'start',
      'timer-toggle': 'toggle',
      'timer-add-30': 'add30',
      'timer-reset': 'reset',
    };
    if (action === 'timer-reset') timerState.panelOpen = false;
    else timerState.panelOpen = true;
    timerState.remoteEmit(map[action]);
    updateTimerDom();
    return true;
  }

  if (
    action === 'timer-start' ||
    (action === 'timer-toggle' &&
      !timerState.running &&
      getRemainingMs() === timerState.durationMs) ||
    (action === 'timer-toggle' && timerState.expired)
  ) {
    timerState.durationMs = DEFAULT_MS;
    timerState.remainingMs = DEFAULT_MS;
    timerState.endsAtLocal = Date.now() + DEFAULT_MS;
    timerState.running = true;
    timerState.expired = false;
    timerState.panelOpen = true;
    ensureLoop();
    updateTimerDom();
    return true;
  }

  if (action === 'timer-toggle') {
    if (timerState.running) {
      timerState.remainingMs = getRemainingMs();
      timerState.endsAtLocal = null;
      timerState.running = false;
      stopTimerLoop();
    } else {
      timerState.endsAtLocal = Date.now() + Math.max(1000, timerState.remainingMs);
      timerState.running = true;
      timerState.expired = false;
      ensureLoop();
    }
    updateTimerDom();
    return true;
  }

  if (action === 'timer-add-30') {
    const addMs = 30_000;
    timerState.panelOpen = true;
    if (timerState.running && timerState.endsAtLocal !== null) {
      timerState.endsAtLocal += addMs;
      timerState.durationMs = Math.max(timerState.durationMs, timerState.endsAtLocal - Date.now());
    } else if (timerState.expired || getRemainingMs() === 0) {
      timerState.durationMs = addMs;
      timerState.remainingMs = addMs;
      timerState.endsAtLocal = Date.now() + addMs;
      timerState.running = true;
      timerState.expired = false;
      ensureLoop();
    } else {
      timerState.remainingMs += addMs;
      timerState.durationMs = Math.max(timerState.durationMs, timerState.remainingMs);
    }
    updateTimerDom();
    return true;
  }

  if (action === 'timer-reset') {
    stopTimerLoop();
    timerState.durationMs = DEFAULT_MS;
    timerState.remainingMs = DEFAULT_MS;
    timerState.endsAtLocal = null;
    timerState.running = false;
    timerState.expired = false;
    timerState.panelOpen = false;
    updateTimerDom();
    return true;
  }

  return false;
}

export function renderTimerTrigger() {
  const snap = getTimerSnapshot();
  const label = snap.expired
    ? '0:00!'
    : snap.running || snap.status === 'paused'
      ? snap.formatted
      : '1:00';
  return `
    <button
      type="button"
      class="btn btn-small btn-ghost timer-trigger ${snap.running ? 'is-running' : ''} ${snap.expired ? 'is-expired' : ''}"
      data-action="timer-open"
      data-timer-trigger
      aria-label="Gesprekstimer (1 minuut)"
    >
      <span aria-hidden="true">⧗</span>
      <span data-timer-trigger-label>${label}</span>
    </button>
  `;
}

export function renderTimerWidget({ compact = false, showSyncNote = false } = {}) {
  const snap = getTimerSnapshot();
  const geom = sandGeometry(snap.fraction);
  svgIdSeq += 1;
  const topClipId = `shSandTop_${svgIdSeq}`;
  const botClipId = `shSandBot_${svgIdSeq}`;
  const isOpen = timerState.panelOpen || isTimerActive();

  const statusText =
    snap.status === 'expired'
      ? 'Tijd is om!'
      : snap.status === 'urgent'
        ? 'Laatste seconden!'
        : snap.status === 'running'
          ? 'Gesprek loopt'
          : snap.status === 'paused'
            ? 'Gepauzeerd'
            : 'Gesprekstimer';

  const btnLabel = snap.running
    ? 'Pauze'
    : snap.status === 'paused'
      ? 'Hervat'
      : 'Start 1:00';

  if (snap.running) ensureLoop();

  return `
    <div class="timer-banner ${isOpen ? 'is-open' : ''}" data-timer-banner>
      <div class="timer-widget ${compact ? 'is-compact' : ''}" data-timer-widget data-state="${snap.status}">
        <svg class="hourglass-svg" viewBox="0 0 80 100" aria-hidden="true">
          <defs>
            <clipPath id="${topClipId}">
              <path d="M18 14 H62 Q62 34 42 48 H38 Q18 34 18 14 Z" />
            </clipPath>
            <clipPath id="${botClipId}">
              <path d="M38 52 H42 Q62 66 62 86 H18 Q18 66 38 52 Z" />
            </clipPath>
          </defs>
          <rect x="12" y="6" width="56" height="8" rx="3" fill="#c8a055" stroke="#5e4318" stroke-width="2" />
          <rect x="12" y="86" width="56" height="8" rx="3" fill="#c8a055" stroke="#5e4318" stroke-width="2" />
          <path d="M18 14 H62 Q62 34 42 48 H38 Q18 34 18 14 Z" fill="rgba(255,248,228,0.14)" stroke="#e6c67e" stroke-width="2" />
          <path d="M38 52 H42 Q62 66 62 86 H18 Q18 66 38 52 Z" fill="rgba(255,248,228,0.14)" stroke="#e6c67e" stroke-width="2" />
          <g clip-path="url(#${topClipId})">
            <rect data-sand-top x="14" y="${geom.topY.toFixed(2)}" width="52" height="${geom.topHeight.toFixed(2)}" fill="#e6c67e" />
          </g>
          <g clip-path="url(#${botClipId})">
            <rect data-sand-bottom x="14" y="${geom.botY.toFixed(2)}" width="52" height="${geom.botHeight.toFixed(2)}" fill="#d9a84e" />
          </g>
          <line
            data-sand-stream
            x1="40"
            y1="48"
            x2="40"
            y2="86"
            stroke="#f5de9c"
            stroke-width="2.2"
            stroke-dasharray="3 3"
            style="opacity:${snap.running && snap.remainingMs > 0 ? '0.9' : '0'};"
          />
        </svg>

        <div class="timer-body">
          <div class="row-between" style="gap:0.4rem;">
            <span class="timer-status" data-timer-status>${statusText}</span>
            ${showSyncNote ? '<span class="tiny" style="color:var(--noir-sand);opacity:0.85;">Live op elke telefoon</span>' : ''}
          </div>
          <div class="timer-readout" data-timer-readout>${snap.expired ? '0:00' : snap.formatted}</div>
          <div class="timer-actions">
            <button type="button" class="btn btn-small btn-primary" data-action="timer-toggle">${btnLabel}</button>
            <button type="button" class="btn btn-small btn-ghost" data-action="timer-add-30">+30s</button>
            <button type="button" class="btn btn-small btn-ghost" data-action="timer-reset">Reset &amp; sluit</button>
          </div>
        </div>
      </div>
    </div>
  `;
}