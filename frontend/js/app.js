import {
  isHapticsEnabled,
  isSoundEnabled,
  playCue,
  setHapticsEnabled,
  setSoundEnabled,
  unlockAudio,
  vibrate,
} from './feedback.js';
import {
  applyThemePalette,
  clearSession,
  copyText,
  escapeHtml,
  loadSession,
  releaseWakeLock,
  requestWakeLock,
  saveSession,
} from './helpers.js';
import { applyServerRules } from './rules-data.js';
import {
  applyRemoteTimer,
  handleTimerAction,
  resetLocalTimer,
  setTimerMode,
} from './timer.js';
import { renderBoardView } from './views-board.js';
import {
  closeBoxConfirm,
  getBoxBoardType,
  getBoxSummary,
  handleBoxClick,
  renderBoxView,
  resetBoxState,
  syncBoxDraftNames,
} from './views-box.js';
import { renderGameShell } from './views-game.js';
import { renderHomeView, renderLobbyView } from './views-lobby.js';
import {
  RULES_STEP_COUNT,
  renderCheatSheetModal,
  renderRulesView,
} from './views-rules.js';

const BOARD_LAYOUT_KEY = 'sh_board_layout_v1';

const appRoot = document.getElementById('app');
const toastRoot = document.getElementById('toast-root');

const params = new URLSearchParams(window.location.search);
const urlRoom = (params.get('room') || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5);
const urlBoard =
  params.get('view') === 'board' ||
  window.location.pathname === '/board' ||
  window.location.pathname.startsWith('/board/');
const urlBox =
  params.get('view') === 'doos' ||
  params.get('view') === 'box' ||
  window.location.pathname === '/doos';
const urlRules =
  params.get('view') === 'regels' ||
  params.get('view') === 'rules' ||
  window.location.pathname === '/regels';
const pathRoom = window.location.pathname.startsWith('/board/')
  ? window.location.pathname.slice('/board/'.length).replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 5)
  : '';
const effectiveRoom = urlRoom || pathRoom;

const FALLBACK_THEME = {
  id: 'classic',
  name: 'Classic',
  tagline: 'Een spel van politieke intriges en verraad',
  licenseCredit: 'Gebaseerd op Secret Hitler (Goat, Wolf, & Cabbage LLC) — CC BY-NC-SA 4.0.',
  teams: {
    TEAM_A: { name: 'Liberaal', plural: 'Liberalen', policyLabel: 'Liberale wet', policyPlural: 'liberale wetten', policyShort: 'L' },
    TEAM_B: { name: 'Fascist', plural: 'Fascisten', policyLabel: 'Fascistische wet', policyPlural: 'fascistische wetten', policyShort: 'F' },
  },
  roles: {
    ROLE_A: { name: 'Liberaal', partyTeam: 'TEAM_A', summary: 'Win bij 5 liberale wetten of executie van Hitler.' },
    ROLE_B: { name: 'Fascist', partyTeam: 'TEAM_B', summary: 'Win bij 6 fascistische wetten of Hitler als Kanselier bij 3+ F.' },
    LEADER: { name: 'Hitler', partyTeam: 'TEAM_B', summary: 'Partijkaart toont Fascist.' },
  },
  positions: { president: 'President', chancellor: 'Kanselier', nominationTitle: 'Kies een Kanselierskandidaat' },
  votes: { JA: 'JA!', NEIN: 'NEIN!' },
  powers: {
    INVESTIGATE: { title: 'Onderzoek loyaliteit', short: 'Onderzoek', ruleText: '' },
    PEEK: { title: 'Beleid spieken', short: 'Spieken', ruleText: '' },
    SPECIAL_ELECTION: { title: 'Speciale verkiezing', short: 'Spec. verkiezing', ruleText: '' },
    EXECUTION: { title: 'Executie', short: 'Executie', ruleText: '' },
  },
  contextualRules: {},
};

const ctx = {
  socket: null,
  connStatus: 'reconnecting',
  serverConfig: { pinRequired: false, defaultTheme: 'classic' },
  theme: FALLBACK_THEME,
  loadedThemeId: null,
  gameState: null,
  isBoardMode: urlBoard && Boolean(effectiveRoom),
  isBoxMode: urlBox && !urlBoard,
  isRulesMode: urlRules,
  boardRoomCode: urlBoard ? effectiveRoom : '',
  prevBoardSnapshot: null,
  prevWasMyTurn: false,
  dragPlayerId: null,
  pendingRender: false,
  lastStampKey: null,
  ui: {
    prefillRoom: !urlBoard && !urlBox ? effectiveRoom : '',
    notice: '',
    tab: 'action',
    activeHoldId: null,
    selectedTarget: null,
    selectedCardIdx: null,
    confirmVote: null,
    confirmVeto: false,
    confirmVetoResp: null,
    confirmInvestigate: false,
    confirmExecute: false,
    confirmReset: false,
    confirmHomeNewBox: false,
    adminOpen: false,
    draftOverride: null,
    reconnectCodes: {},
    boardSound: isSoundEnabled(),
    boardLayout: (() => {
      try {
        const saved = localStorage.getItem(BOARD_LAYOUT_KEY);
        if (saved === 'list' || saved === 'ring') return saved;
      } catch {
        // Opslag geblokkeerd.
      }
      return typeof window !== 'undefined' && window.innerWidth < 640 ? 'list' : 'ring';
    })(),
    homeMode: effectiveRoom && !urlBox ? 'multi' : 'box',
    rulesStep: 0,
    rulesViewMode: 'guide',
    rulesBoard: '5-6',
    cheatSheetOpen: false,
  },
};

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const isSecure =
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';
  if (!isSecure) return;
  navigator.serviceWorker.register('/sw.js').catch((err) => {
    console.warn('[sw] Registratie overgeslagen:', err?.message || err);
  });
}

function showToast(message, type = 'info') {
  if (!toastRoot || !message) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = String(message);
  toastRoot.appendChild(el);
  window.setTimeout(() => {
    el.classList.add('is-leaving');
    window.setTimeout(() => el.remove(), 260);
  }, 3200);
}

function setUrlRoom(roomCode, isBoard = false) {
  const next = new URL(window.location.href);
  if (isBoard && roomCode) {
    next.pathname = `/board/${encodeURIComponent(roomCode)}`;
    next.searchParams.delete('room');
    next.searchParams.delete('view');
  } else {
    next.pathname = '/';
    next.searchParams.delete('view');
    if (roomCode) next.searchParams.set('room', roomCode);
    else next.searchParams.delete('room');
  }
  window.history.replaceState({}, '', next.toString());
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function loadTheme(themeId) {
  const safeId = /^[a-z0-9_-]+$/i.test(themeId || '') ? themeId : 'classic';
  if (ctx.loadedThemeId === safeId && ctx.theme) return;
  try {
    const data = await fetchJson(`/api/themes/${encodeURIComponent(safeId)}`);
    ctx.theme = data;
    ctx.loadedThemeId = safeId;
    applyThemePalette(data);
  } catch {
    if (!ctx.theme) ctx.theme = FALLBACK_THEME;
  }
}

async function loadServerConfig() {
  try {
    const data = await fetchJson('/api/config');
    ctx.serverConfig = {
      pinRequired: Boolean(data?.pinRequired),
      defaultTheme: data?.defaultTheme || 'classic',
    };
    if (data?.rules) {
      applyServerRules(data.rules);
    }
  } catch {
    // Offline of tijdelijk onbereikbaar: gebruik veilige defaults.
  }
  await loadTheme(ctx.serverConfig.defaultTheme);
}

function clearActiveHold() {
  const hadHold = Boolean(ctx.ui.activeHoldId);
  ctx.ui.activeHoldId = null;
  document.querySelectorAll('.hold-card.is-revealed').forEach((card) => {
    card.classList.remove('is-revealed', 'reveal-team-a', 'reveal-team-b');
  });
  if (hadHold && ctx.pendingRender) {
    ctx.pendingRender = false;
    render();
  }
}

function isPlayersTurn(state) {
  const me = state?.me;
  if (!me || state.paused || state.phase === 'GAME_OVER') return false;
  const isPres = me.id === state.government?.presidentId && me.alive;
  const isChanc = me.id === state.government?.chancellorId && me.alive;
  if (state.phase === 'NIGHT_REVEAL') return !me.ready;
  if (state.phase === 'NOMINATION') return isPres;
  if (state.phase === 'VOTING') return Boolean(me.alive && !me.hasVoted);
  if (state.phase === 'VOTE_REVEAL') return Boolean(isPres || me.isHost);
  if (state.phase === 'LEGISLATIVE_PRES') return isPres;
  if (state.phase === 'LEGISLATIVE_CHANC') return isChanc;
  if (state.phase === 'VETO_RESPONSE') return isPres;
  if (
    state.phase === 'EXEC_INVESTIGATE' ||
    state.phase === 'EXEC_INVESTIGATE_RESULT' ||
    state.phase === 'EXEC_PEEK' ||
    state.phase === 'EXEC_SPECIAL' ||
    state.phase === 'EXEC_KILL'
  ) {
    return isPres;
  }
  return false;
}

function emitAck(eventName, payload = {}) {
  return new Promise((resolve) => {
    if (!ctx.socket || !ctx.socket.connected) {
      resolve({ ok: false, error: { code: 'OFFLINE', message: 'Geen verbinding met de server.' } });
      return;
    }
    ctx.socket.timeout(10_000).emit(eventName, payload, (err, response) => {
      if (err) {
        resolve({ ok: false, error: { code: 'TIMEOUT', message: 'Server reageerde niet op tijd.' } });
        return;
      }
      resolve(response || { ok: false, error: { code: 'EMPTY', message: 'Leeg antwoord.' } });
    });
  });
}

function syncTimerForCurrentMode() {
  if (ctx.isBoxMode || (!ctx.gameState && !ctx.isBoardMode)) {
    setTimerMode({ remote: false, emitAction: null });
  } else {
    setTimerMode({
      remote: true,
      emitAction: (timerAction) => {
        emitAck('timer:action', { action: timerAction }).then((res) => {
          if (!res.ok) showToast(res.error?.message || 'Timer kon niet bijgewerkt worden.', 'error');
        });
      },
    });
  }
}

function getActiveBoardType() {
  if (ctx.isBoxMode) return getBoxBoardType();
  if (ctx.gameState?.board?.type) return ctx.gameState.board.type;
  if (ctx.gameState?.lobby?.effectiveConfig?.boardType) return ctx.gameState.lobby.effectiveConfig.boardType;
  return ctx.ui.rulesBoard || '5-6';
}

function maybeTriggerStateFeedback(nextState) {
  const prev = ctx.prevBoardSnapshot;
  const curr = {
    roomCode: nextState.roomCode,
    phase: nextState.phase,
    enactedA: nextState.board?.enacted?.TEAM_A ?? 0,
    enactedB: nextState.board?.enacted?.TEAM_B ?? 0,
    tracker: nextState.board?.electionTracker ?? 0,
    dangerZone: Boolean(nextState.board?.dangerZone),
    winner: nextState.winner ?? null,
    passed: Boolean(nextState.voteReveal?.passed),
  };

  if (prev && prev.roomCode === curr.roomCode) {
    if (curr.phase === 'GAME_OVER' && prev.phase !== 'GAME_OVER') {
      playCue(curr.winner === 'TEAM_A' ? 'game_over_a' : 'game_over_b');
      vibrate('game_over');
    } else if (curr.enactedA > prev.enactedA) {
      playCue('policy_a');
      vibrate('policy_a');
    } else if (curr.enactedB > prev.enactedB) {
      playCue('policy_b');
      vibrate('policy_b');
    } else if (curr.phase === 'VOTE_REVEAL' && prev.phase !== 'VOTE_REVEAL') {
      playCue(curr.passed ? 'vote_pass' : 'vote_fail');
      vibrate('tap');
    } else if (
      (curr.dangerZone && !prev.dangerZone) ||
      (curr.tracker === 2 && prev.tracker < 2)
    ) {
      playCue('danger');
      vibrate('danger');
    }
  }

  ctx.prevBoardSnapshot = curr;

  if (!ctx.isBoardMode && nextState.me) {
    const nowMyTurn = isPlayersTurn(nextState);
    if (nowMyTurn && !ctx.prevWasMyTurn && prev?.roomCode === curr.roomCode) {
      vibrate('turn');
    }
    ctx.prevWasMyTurn = nowMyTurn;
  }
}

function getDetailsKey(el, idx) {
  if (el.id) return `id:${el.id}`;
  const summary = el.querySelector(':scope > summary');
  const txt = (summary?.textContent || '').trim().replace(/\s+/g, ' ');
  return txt ? `sum:${txt}` : `idx:${idx}`;
}

function getCurrentStampKey() {
  if (ctx.isBoxMode) return 'box';
  if (!ctx.gameState) return 'home';
  return `${ctx.gameState.roomCode}:${ctx.gameState.roundNumber}:${ctx.gameState.phase}:${ctx.gameState.winner || ''}`;
}

function render() {
  ctx.ui.boardSound = isSoundEnabled();

  const openDetailKeys = new Set();
  appRoot.querySelectorAll('details').forEach((el, idx) => {
    if (el.open) openDetailKeys.add(getDetailsKey(el, idx));
  });
  const stampKey = getCurrentStampKey();
  const skipStampAnim = stampKey === ctx.lastStampKey;
  ctx.lastStampKey = stampKey;

  let html = '';

  if (ctx.isRulesMode) {
    html = renderRulesView({ theme: ctx.theme, ui: ctx.ui });
  } else if (ctx.isBoxMode) {
    html = renderBoxView({ theme: ctx.theme });
  } else if (!ctx.gameState) {
    if (ctx.isBoardMode) {
      html = `
        <main class="screen center-screen">
          <section class="card card-gold stack center">
            <h1 class="display" style="margin:0;">Tafelweergave laden…</h1>
            <p class="small muted" style="margin:0;">Verbinden met kamer <strong>${escapeHtml(ctx.boardRoomCode)}</strong></p>
            <button type="button" class="btn btn-small btn-ghost" data-action="exit-board">Terug naar start</button>
          </section>
        </main>
      `;
    } else {
      html = renderHomeView({
        serverConfig: ctx.serverConfig,
        theme: ctx.theme,
        ui: ctx.ui,
        connStatus: ctx.connStatus,
        boxSummary: getBoxSummary(),
      });
    }
  } else if (ctx.isBoardMode) {
    html = renderBoardView({
      state: ctx.gameState,
      theme: ctx.theme,
      ui: ctx.ui,
      connStatus: ctx.connStatus,
    });
  } else if (ctx.gameState.phase === 'LOBBY') {
    html = renderLobbyView({
      state: ctx.gameState,
      theme: ctx.theme,
      ui: ctx.ui,
      connStatus: ctx.connStatus,
    });
  } else {
    html = renderGameShell({
      state: ctx.gameState,
      theme: ctx.theme,
      ui: ctx.ui,
      connStatus: ctx.connStatus,
    });
  }

  if (ctx.ui.cheatSheetOpen) {
    html += renderCheatSheetModal({
      theme: ctx.theme,
      boardType: getActiveBoardType(),
    });
  }

  appRoot.innerHTML = html;

  if (openDetailKeys.size > 0) {
    appRoot.querySelectorAll('details').forEach((el, idx) => {
      if (openDetailKeys.has(getDetailsKey(el, idx))) {
        el.open = true;
      }
    });
  }
  if (skipStampAnim) {
    appRoot.querySelectorAll('.stamp-slam').forEach((el) => {
      el.classList.remove('stamp-slam');
    });
  }
}

async function attemptAutoReconnect() {
  if (ctx.isBoxMode) return;
  if (ctx.isBoardMode && ctx.boardRoomCode) {
    const res = await emitAck('room:watch_board', { roomCode: ctx.boardRoomCode });
    if (!res.ok) {
      ctx.isBoardMode = false;
      ctx.boardRoomCode = '';
      ctx.ui.notice = res.error?.message || 'Kamer niet gevonden.';
      setUrlRoom('', false);
      render();
    } else {
      requestWakeLock();
    }
    return;
  }

  const session = loadSession();
  if (!session) return;
  if (ctx.ui.prefillRoom && session.roomCode !== ctx.ui.prefillRoom) return;

  const res = await emitAck('room:reconnect', session);
  if (!res.ok) {
    if (
      res.error?.code === 'ROOM_NOT_FOUND' ||
      res.error?.code === 'INVALID_TOKEN' ||
      res.error?.code === 'INVALID_SESSION'
    ) {
      clearSession();
    }
  } else {
    ctx.ui.prefillRoom = '';
    requestWakeLock();
  }
}

function updateConnectionIndicator() {
  const status = ctx.connStatus;
  const label =
    status === 'online'
      ? 'Verbonden'
      : status === 'reconnecting'
        ? 'Opnieuw verbinden…'
        : 'Offline';
  const boardLabel =
    status === 'online' ? 'Live' : status === 'reconnecting' ? 'Herverbinden…' : 'Offline';

  document.querySelectorAll('[data-self-conn-dot]').forEach((dot) => {
    dot.classList.remove('conn-online', 'conn-reconnecting', 'conn-offline');
    dot.classList.add(`conn-${status}`);
  });
  document.querySelectorAll('[data-self-conn-label]').forEach((el) => {
    el.textContent = label;
  });
  document.querySelectorAll('[data-self-conn-board-label]').forEach((el) => {
    el.textContent = boardLabel;
  });
}

function initSocket() {
  if (typeof window.io !== 'function') {
    ctx.connStatus = 'offline';
    ctx.socket = null;
    updateConnectionIndicator();
    return;
  }

  const socket = window.io({
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 600,
    reconnectionDelayMax: 4000,
  });

  ctx.socket = socket;

  socket.on('connect', () => {
    ctx.connStatus = 'online';
    updateConnectionIndicator();
    attemptAutoReconnect();
  });

  socket.io.on('reconnect_attempt', () => {
    ctx.connStatus = 'reconnecting';
    updateConnectionIndicator();
  });

  socket.on('disconnect', () => {
    ctx.connStatus = 'reconnecting';
    clearActiveHold();
    updateConnectionIndicator();
  });

  socket.on('connect_error', () => {
    ctx.connStatus = 'offline';
    updateConnectionIndicator();
  });

  socket.on('timer:state', (payload) => {
    if (ctx.isBoxMode) return;
    applyRemoteTimer(payload);
  });

  socket.on('game:state', async (nextState) => {
    if (ctx.isBoxMode) return;
    const prevPhase = ctx.gameState?.phase;
    ctx.gameState = nextState;
    syncTimerForCurrentMode();

    if (nextState.themeId && nextState.themeId !== ctx.loadedThemeId) {
      await loadTheme(nextState.themeId);
    }

    if (prevPhase !== nextState.phase) {
      clearActiveHold();
      ctx.ui.selectedTarget = null;
      ctx.ui.selectedCardIdx = null;
      ctx.ui.confirmVote = null;
      ctx.ui.confirmVeto = false;
      ctx.ui.confirmVetoResp = null;
      ctx.ui.confirmInvestigate = false;
      ctx.ui.confirmExecute = false;
      ctx.ui.confirmReset = false;
      if (nextState.phase === 'LOBBY') {
        ctx.ui.tab = 'action';
        ctx.ui.reconnectCodes = {};
      }
      if (nextState.phase === 'NOMINATION' || nextState.phase === 'VOTING' || nextState.phase === 'GAME_OVER') {
        ctx.ui.tab = 'action';
      }
    }

    if (nextState.phase === 'LOBBY' && !ctx.ui.adminOpen) {
      ctx.ui.draftOverride = null;
    }

    maybeTriggerStateFeedback(nextState);
    if (!ctx.isRulesMode) {
      if (ctx.ui.activeHoldId) {
        ctx.pendingRender = true;
      } else {
        render();
      }
    }
  });

  socket.on('room:kicked', () => {
    clearSession();
    ctx.gameState = null;
    ctx.prevBoardSnapshot = null;
    ctx.prevWasMyTurn = false;
    ctx.ui.notice = 'Je bent door de host uit de kamer verwijderd.';
    setUrlRoom('', false);
    releaseWakeLock();
    resetLocalTimer();
    syncTimerForCurrentMode();
    render();
  });

  socket.on('room:session_replaced', () => {
    clearSession();
    ctx.gameState = null;
    ctx.prevBoardSnapshot = null;
    ctx.prevWasMyTurn = false;
    ctx.ui.notice = 'Jouw plek is overgenomen op een ander apparaat of tabblad.';
    setUrlRoom('', false);
    releaseWakeLock();
    resetLocalTimer();
    syncTimerForCurrentMode();
    render();
  });

  socket.on('room:closed', () => {
    clearSession();
    ctx.isBoardMode = false;
    ctx.boardRoomCode = '';
    ctx.gameState = null;
    ctx.prevBoardSnapshot = null;
    ctx.prevWasMyTurn = false;
    ctx.ui.notice = 'De kamer is gesloten omdat iedereen de lobby heeft verlaten.';
    setUrlRoom('', false);
    releaseWakeLock();
    resetLocalTimer();
    syncTimerForCurrentMode();
    render();
  });
}

// --- Event Listeners ---

appRoot.addEventListener('submit', async (e) => {
  const form = e.target;
  if (!(form instanceof HTMLFormElement)) return;
  e.preventDefault();
  const fd = new FormData(form);

  if (form.id === 'form-join') {
    const roomCode = String(fd.get('roomCode') || '').trim().toUpperCase();
    const playerName = String(fd.get('playerName') || '').trim();
    const res = await emitAck('room:join', { roomCode, playerName });
    if (!res.ok) {
      showToast(res.error?.message || 'Deelnemen mislukt.', 'error');
      return;
    }
    saveSession({ roomCode: res.roomCode, sessionToken: res.sessionToken });
    ctx.ui.prefillRoom = '';
    ctx.ui.notice = '';
    ctx.isBoxMode = false;
    setUrlRoom(res.roomCode, false);
    syncTimerForCurrentMode();
    requestWakeLock();
    return;
  }

  if (form.id === 'form-create') {
    const hostName = String(fd.get('hostName') || '').trim();
    const pin = String(fd.get('pin') || '');
    const res = await emitAck('room:create', { hostName, pin });
    if (!res.ok) {
      showToast(res.error?.message || 'Kamer aanmaken mislukt.', 'error');
      return;
    }
    saveSession({ roomCode: res.roomCode, sessionToken: res.sessionToken });
    ctx.ui.prefillRoom = '';
    ctx.ui.notice = '';
    ctx.isBoxMode = false;
    setUrlRoom(res.roomCode, false);
    syncTimerForCurrentMode();
    requestWakeLock();
    return;
  }

  if (form.id === 'form-redeem') {
    const roomCode = String(fd.get('roomCode') || '').trim().toUpperCase();
    const reconnectCode = String(fd.get('reconnectCode') || '').trim().toUpperCase();
    const res = await emitAck('room:redeem_code', { roomCode, reconnectCode });
    if (!res.ok) {
      showToast(res.error?.message || 'Herkoppelen mislukt.', 'error');
      return;
    }
    saveSession({ roomCode: res.roomCode, sessionToken: res.sessionToken });
    ctx.ui.prefillRoom = '';
    ctx.ui.notice = '';
    ctx.isBoxMode = false;
    setUrlRoom(res.roomCode, false);
    syncTimerForCurrentMode();
    requestWakeLock();
    showToast('Plek succesvol hersteld.', 'success');
    return;
  }

  if (form.id === 'form-board') {
    const roomCode = String(fd.get('roomCode') || '').trim().toUpperCase();
    const res = await emitAck('room:watch_board', { roomCode });
    if (!res.ok) {
      showToast(res.error?.message || 'Kamer niet gevonden.', 'error');
      return;
    }
    ctx.isBoardMode = true;
    ctx.isBoxMode = false;
    ctx.boardRoomCode = res.roomCode;
    ctx.ui.notice = '';
    setUrlRoom(res.roomCode, true);
    syncTimerForCurrentMode();
    requestWakeLock();
    return;
  }

  if (form.id === 'form-admin-config') {
    const lib = Number.parseInt(document.getElementById('cfg-lib')?.value || '0', 10);
    const fas = Number.parseInt(document.getElementById('cfg-fas')?.value || '0', 10);
    const knows = Boolean(document.getElementById('cfg-know')?.checked);
    const res = await emitAck('host:set_config', {
      override: {
        liberalCount: lib,
        fascistCount: fas,
        leaderKnowsAllies: knows,
      },
    });
    if (!res.ok) {
      showToast(res.error?.message || 'Ongeldige opstelling.', 'error');
      return;
    }
    ctx.ui.draftOverride = { liberalCount: lib, fascistCount: fas, leaderKnowsAllies: knows };
    showToast('Opstelling bijgewerkt.', 'success');
  }
});

appRoot.addEventListener('toggle', (e) => {
  const target = e.target;
  if (target instanceof HTMLDetailsElement && target.id === 'admin-config-details') {
    ctx.ui.adminOpen = target.open;
  }
}, true);

appRoot.addEventListener('input', (e) => {
  const el = e.target;
  if (el?.matches?.('[data-box-name]')) {
    syncBoxDraftNames();
    return;
  }
  if (el?.id === 'cfg-lib' || el?.id === 'cfg-fas') {
    ctx.ui.draftOverride = {
      liberalCount: Number.parseInt(document.getElementById('cfg-lib')?.value || '0', 10),
      fascistCount: Number.parseInt(document.getElementById('cfg-fas')?.value || '0', 10),
      leaderKnowsAllies: Boolean(document.getElementById('cfg-know')?.checked),
    };
  }
});

appRoot.addEventListener('change', (e) => {
  const el = e.target;
  if (el?.id === 'cfg-know') {
    ctx.ui.draftOverride = {
      liberalCount: Number.parseInt(document.getElementById('cfg-lib')?.value || '0', 10),
      fascistCount: Number.parseInt(document.getElementById('cfg-fas')?.value || '0', 10),
      leaderKnowsAllies: Boolean(el.checked),
    };
  }
});

// Drag & drop voor zitvolgorde in lobby
appRoot.addEventListener('dragstart', (e) => {
  const item = e.target.closest?.('#lobby-player-list .player-item[draggable="true"]');
  if (!item) return;
  ctx.dragPlayerId = item.dataset.playerId || null;
  item.classList.add('is-dragging');
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', ctx.dragPlayerId || '');
  }
});

appRoot.addEventListener('dragover', (e) => {
  const item = e.target.closest?.('#lobby-player-list .player-item[draggable="true"]');
  if (!item || !ctx.dragPlayerId) return;
  e.preventDefault();
});

appRoot.addEventListener('drop', async (e) => {
  const item = e.target.closest?.('#lobby-player-list .player-item[draggable="true"]');
  if (!item || !ctx.dragPlayerId || !ctx.gameState) return;
  e.preventDefault();
  const targetId = item.dataset.playerId;
  const fromId = ctx.dragPlayerId;
  ctx.dragPlayerId = null;
  if (!targetId || targetId === fromId) return;
  const ids = ctx.gameState.players.map((p) => p.id);
  const fromIdx = ids.indexOf(fromId);
  const toIdx = ids.indexOf(targetId);
  if (fromIdx === -1 || toIdx === -1) return;
  ids.splice(fromIdx, 1);
  ids.splice(toIdx, 0, fromId);
  const res = await emitAck('host:reorder', { orderedIds: ids });
  if (!res.ok) showToast(res.error?.message || 'Volgorde wijzigen mislukt.', 'error');
});

appRoot.addEventListener('dragend', () => {
  ctx.dragPlayerId = null;
  document.querySelectorAll('.player-item.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
});

// Press-and-hold voor verzegelde dossiers in Eigen telefoons-modus
appRoot.addEventListener('pointerdown', (e) => {
  const card = e.target.closest?.('.hold-card');
  if (!card) return;
  e.preventDefault();
  const holdId = card.dataset.holdId;
  ctx.ui.activeHoldId = holdId;
  card.classList.add('is-revealed');

  const isRoleOrParty = holdId === 'night-role' || holdId === 'id-role' || holdId === 'id-party';
  if (card.dataset.revealClass) {
    card.classList.add(card.dataset.revealClass);
  } else if (isRoleOrParty && ctx.gameState?.me?.party) {
    card.classList.add(ctx.gameState.me.party === 'TEAM_A' ? 'reveal-team-a' : 'reveal-team-b');
  } else if (holdId === 'investigate-result' && ctx.gameState?.private?.investigation?.party) {
    card.classList.add(
      ctx.gameState.private.investigation.party === 'TEAM_A' ? 'reveal-team-a' : 'reveal-team-b'
    );
  }
});

appRoot.addEventListener('contextmenu', (e) => {
  if (e.target.closest?.('.hold-card')) e.preventDefault();
});

window.addEventListener('pointerup', clearActiveHold);
window.addEventListener('pointercancel', clearActiveHold);
window.addEventListener('blur', clearActiveHold);
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (ctx.ui.cheatSheetOpen) {
    ctx.ui.cheatSheetOpen = false;
    render();
    return;
  }
  if (ctx.isBoxMode && closeBoxConfirm()) {
    render();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearActiveHold();
  } else if (ctx.isBoxMode || ctx.isBoardMode || (ctx.gameState && ctx.gameState.phase !== 'LOBBY')) {
    requestWakeLock();
  }
});

// Centrale klik-afhandeling
appRoot.addEventListener('click', async (e) => {
  const btn = e.target.closest?.('[data-action]');
  if (!btn || btn.disabled) return;
  const action = btn.dataset.action;

  // --- Spiekbriefje (overal beschikbaar) ---
  if (action === 'open-cheatsheet') {
    if (ctx.isBoxMode) syncBoxDraftNames();
    ctx.ui.cheatSheetOpen = true;
    render();
    return;
  }
  if (action === 'close-cheatsheet') {
    ctx.ui.cheatSheetOpen = false;
    render();
    return;
  }
  if (action === 'close-cheatsheet-backdrop') {
    if (e.target === btn) {
      ctx.ui.cheatSheetOpen = false;
      render();
    }
    return;
  }

  // --- Spelregels / uitlegmodus ---
  if (action === 'open-rules') {
    ctx.isRulesMode = true;
    ctx.ui.rulesBoard = getActiveBoardType();
    if (!ctx.isBoxMode && !ctx.gameState && !ctx.isBoardMode) {
      const next = new URL(window.location.href);
      next.pathname = '/regels';
      next.searchParams.delete('view');
      window.history.replaceState({}, '', next.toString());
    }
    render();
    return;
  }
  if (action === 'close-rules') {
    ctx.isRulesMode = false;
    if (!ctx.isBoxMode && !ctx.gameState && !ctx.isBoardMode) {
      const next = new URL(window.location.href);
      if (next.pathname === '/regels') next.pathname = '/';
      next.searchParams.delete('view');
      window.history.replaceState({}, '', next.toString());
    }
    render();
    return;
  }
  if (action === 'rules-mode') {
    ctx.ui.rulesViewMode = btn.dataset.mode === 'all' ? 'all' : 'guide';
    render();
    return;
  }
  if (action === 'rules-set-board') {
    ctx.ui.rulesBoard = btn.dataset.board || '5-6';
    render();
    return;
  }
  if (action === 'rules-goto') {
    const n = Number.parseInt(btn.dataset.step || '0', 10);
    ctx.ui.rulesStep = Math.max(0, Math.min(RULES_STEP_COUNT - 1, n));
    render();
    return;
  }
  if (action === 'rules-prev') {
    ctx.ui.rulesStep = Math.max(0, ctx.ui.rulesStep - 1);
    render();
    return;
  }
  if (action === 'rules-next') {
    ctx.ui.rulesStep = Math.min(RULES_STEP_COUNT - 1, ctx.ui.rulesStep + 1);
    render();
    return;
  }

  // --- Geluid & trilfeedback (globaal + compatibel met oude /board knop) ---
  if (action === 'toggle-sound' || action === 'toggle-board-sound') {
    const next = setSoundEnabled(!isSoundEnabled());
    ctx.ui.boardSound = next;
    showToast(next ? 'Geluid aangezet.' : 'Geluid uitgezet.', 'info');
    render();
    return;
  }
  if (action === 'toggle-haptics') {
    const next = setHapticsEnabled(!isHapticsEnabled());
    showToast(next ? 'Trilfeedback aangezet.' : 'Trilfeedback uitgezet.', 'info');
    render();
    return;
  }

  // --- Gesprekstimer (zandloper) ---
  if (action.startsWith('timer-')) {
    syncTimerForCurrentMode();
    if (isSoundEnabled()) unlockAudio();
    handleTimerAction(action);
    return;
  }

  // --- Home & Tafel-modus ---
  if (action === 'set-home-mode') {
    ctx.ui.homeMode = btn.dataset.mode === 'multi' ? 'multi' : 'box';
    ctx.ui.confirmHomeNewBox = false;
    render();
    return;
  }

  if (action === 'box-home-new-ask') {
    ctx.ui.confirmHomeNewBox = true;
    render();
    return;
  }
  if (action === 'box-home-new-cancel') {
    ctx.ui.confirmHomeNewBox = false;
    render();
    return;
  }
  if (action === 'box-home-new-confirm') {
    resetBoxState();
    ctx.ui.confirmHomeNewBox = false;
    ctx.isBoxMode = true;
    const next = new URL(window.location.href);
    next.pathname = '/doos';
    next.searchParams.delete('room');
    next.searchParams.delete('view');
    window.history.replaceState({}, '', next.toString());
    syncTimerForCurrentMode();
    requestWakeLock();
    render();
    return;
  }

  if (action === 'open-box-mode') {
    ctx.isBoxMode = true;
    ctx.ui.confirmHomeNewBox = false;
    const next = new URL(window.location.href);
    next.pathname = '/doos';
    next.searchParams.delete('room');
    next.searchParams.delete('view');
    window.history.replaceState({}, '', next.toString());
    syncTimerForCurrentMode();
    requestWakeLock();
    render();
    return;
  }

  if (action.startsWith('box-')) {
    handleBoxClick(action, btn, {
      showToast,
      requestRender: render,
      onExit: () => {
        ctx.isBoxMode = false;
        const next = new URL(window.location.href);
        if (next.pathname === '/doos') next.pathname = '/';
        next.searchParams.delete('view');
        window.history.replaceState({}, '', next.toString());
        syncTimerForCurrentMode();
        releaseWakeLock();
        render();
      },
    });
    return;
  }

  // --- Lobby-acties ---
  if (action === 'copy-url') {
    const ok = await copyText(btn.dataset.url || window.location.href);
    showToast(ok ? 'Uitnodigingslink gekopieerd.' : 'Kopiëren mislukt.', ok ? 'success' : 'error');
    return;
  }

  if (action === 'move-player' && ctx.gameState) {
    const id = btn.dataset.id;
    const dir = Number.parseInt(btn.dataset.dir || '0', 10);
    const ids = ctx.gameState.players.map((p) => p.id);
    const idx = ids.indexOf(id);
    const target = idx + dir;
    if (idx === -1 || target < 0 || target >= ids.length) return;
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    const res = await emitAck('host:reorder', { orderedIds: ids });
    if (!res.ok) showToast(res.error?.message || 'Verplaatsen mislukt.', 'error');
    return;
  }

  if (action === 'kick-player') {
    const res = await emitAck('host:kick', { targetId: btn.dataset.id });
    if (!res.ok) showToast(res.error?.message || 'Verwijderen mislukt.', 'error');
    return;
  }

  if (action === 'reset-config') {
    const res = await emitAck('host:set_config', { override: null });
    if (!res.ok) showToast(res.error?.message || 'Reset mislukt.', 'error');
    else {
      ctx.ui.draftOverride = null;
      showToast('Teruggezet naar officiële regels.', 'success');
    }
    return;
  }

  if (action === 'start-game') {
    const res = await emitAck('host:start');
    if (!res.ok) showToast(res.error?.message || 'Starten mislukt.', 'error');
    return;
  }

  if (action === 'leave-room') {
    await emitAck('room:leave');
    clearSession();
    ctx.gameState = null;
    ctx.prevBoardSnapshot = null;
    ctx.prevWasMyTurn = false;
    ctx.ui.notice = '';
    setUrlRoom('', false);
    resetLocalTimer();
    syncTimerForCurrentMode();
    releaseWakeLock();
    render();
    return;
  }

  // --- In-game navigatie & acties ---
  if (action === 'switch-tab') {
    ctx.ui.tab = btn.dataset.tab || 'action';
    clearActiveHold();
    render();
    return;
  }

  if (action === 'reveal-ready') {
    const res = await emitAck('game:reveal_ready');
    if (!res.ok) showToast(res.error?.message || 'Actie mislukt.', 'error');
    return;
  }

  if (action === 'force-reveal') {
    const res = await emitAck('host:force_reveal_done');
    if (!res.ok) showToast(res.error?.message || 'Actie mislukt.', 'error');
    return;
  }

  if (action === 'select-target') {
    ctx.ui.selectedTarget = btn.dataset.id || null;
    ctx.ui.confirmInvestigate = false;
    ctx.ui.confirmExecute = false;
    vibrate('tap');
    render();
    return;
  }

  if (action === 'confirm-nominate' && ctx.ui.selectedTarget) {
    const res = await emitAck('game:nominate', { targetId: ctx.ui.selectedTarget });
    if (!res.ok) showToast(res.error?.message || 'Nominatie mislukt.', 'error');
    return;
  }

  if (action === 'cast-vote') {
    const vote = btn.dataset.vote;
    if (ctx.ui.confirmVote !== vote) {
      ctx.ui.confirmVote = vote;
      vibrate('tap');
      render();
      return;
    }
    ctx.ui.confirmVote = null;
    const res = await emitAck('game:vote', { vote });
    if (!res.ok) showToast(res.error?.message || 'Stemmen mislukt.', 'error');
    else vibrate('tap');
    return;
  }

  if (action === 'advance-vote-reveal') {
    const res = await emitAck('game:advance_vote_reveal');
    if (!res.ok) showToast(res.error?.message || 'Doorgaan mislukt.', 'error');
    return;
  }

  if (action === 'select-card') {
    ctx.ui.selectedCardIdx = Number.parseInt(btn.dataset.idx || '0', 10);
    vibrate('tap');
    render();
    return;
  }

  if (action === 'confirm-pres-discard' && ctx.ui.selectedCardIdx !== null) {
    const res = await emitAck('game:president_discard', { cardIndex: ctx.ui.selectedCardIdx });
    if (!res.ok) showToast(res.error?.message || 'Afleggen mislukt.', 'error');
    return;
  }

  if (action === 'confirm-chanc-enact' && ctx.ui.selectedCardIdx !== null) {
    const res = await emitAck('game:chancellor_enact', { cardIndex: ctx.ui.selectedCardIdx });
    if (!res.ok) showToast(res.error?.message || 'Wet uitvoeren mislukt.', 'error');
    return;
  }

  if (action === 'request-veto') {
    if (!ctx.ui.confirmVeto) {
      ctx.ui.confirmVeto = true;
      render();
      return;
    }
    ctx.ui.confirmVeto = false;
    const res = await emitAck('game:request_veto');
    if (!res.ok) showToast(res.error?.message || 'Veto aanvragen mislukt.', 'error');
    return;
  }

  if (action === 'respond-veto') {
    const approved = btn.dataset.approved === 'true';
    const choice = approved ? 'approve' : 'reject';
    if (ctx.ui.confirmVetoResp !== choice) {
      ctx.ui.confirmVetoResp = choice;
      render();
      return;
    }
    ctx.ui.confirmVetoResp = null;
    const res = await emitAck('game:respond_veto', { approved });
    if (!res.ok) showToast(res.error?.message || 'Veto-reactie mislukt.', 'error');
    return;
  }

  if (action === 'confirm-investigate' && ctx.ui.selectedTarget) {
    if (!ctx.ui.confirmInvestigate) {
      ctx.ui.confirmInvestigate = true;
      render();
      return;
    }
    ctx.ui.confirmInvestigate = false;
    const res = await emitAck('game:investigate', { targetId: ctx.ui.selectedTarget });
    if (!res.ok) showToast(res.error?.message || 'Onderzoek mislukt.', 'error');
    return;
  }

  if (action === 'ack-investigate') {
    const res = await emitAck('game:ack_investigate');
    if (!res.ok) showToast(res.error?.message || 'Doorgaan mislukt.', 'error');
    return;
  }

  if (action === 'ack-peek') {
    const res = await emitAck('game:ack_peek');
    if (!res.ok) showToast(res.error?.message || 'Doorgaan mislukt.', 'error');
    return;
  }

  if (action === 'confirm-special' && ctx.ui.selectedTarget) {
    const res = await emitAck('game:special_election', { targetId: ctx.ui.selectedTarget });
    if (!res.ok) showToast(res.error?.message || 'Speciale verkiezing mislukt.', 'error');
    return;
  }

  if (action === 'confirm-execute' && ctx.ui.selectedTarget) {
    if (!ctx.ui.confirmExecute) {
      ctx.ui.confirmExecute = true;
      render();
      return;
    }
    ctx.ui.confirmExecute = false;
    const res = await emitAck('game:execute', { targetId: ctx.ui.selectedTarget });
    if (!res.ok) showToast(res.error?.message || 'Executie mislukt.', 'error');
    return;
  }

  if (action === 'gen-reconnect') {
    const targetId = btn.dataset.id;
    const res = await emitAck('host:generate_reconnect_code', { targetId });
    if (!res.ok) {
      showToast(res.error?.message || 'Code genereren mislukt.', 'error');
      return;
    }
    ctx.ui.reconnectCodes[targetId] = res;
    render();
    return;
  }

  if (action === 'toggle-pause' && ctx.gameState) {
    const res = await emitAck('host:pause', { paused: !ctx.gameState.paused });
    if (!res.ok) showToast(res.error?.message || 'Pauzeren mislukt.', 'error');
    return;
  }

  if (action === 'reset-to-lobby') {
    if (!ctx.ui.confirmReset) {
      ctx.ui.confirmReset = true;
      render();
      return;
    }
    ctx.ui.confirmReset = false;
    const res = await emitAck('host:reset_to_lobby');
    if (!res.ok) showToast(res.error?.message || 'Terugzetten mislukt.', 'error');
    return;
  }

  // --- /board controls ---
  if (action === 'toggle-fullscreen') {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    } catch {
      showToast('Schermvullend wordt niet ondersteund door deze browser.', 'error');
    }
    return;
  }

  if (action === 'set-board-layout') {
    const nextLayout = btn.dataset.layout === 'list' ? 'list' : 'ring';
    ctx.ui.boardLayout = nextLayout;
    try {
      localStorage.setItem(BOARD_LAYOUT_KEY, nextLayout);
    } catch {
      // Opslag geblokkeerd.
    }
    render();
    return;
  }

  if (action === 'exit-board') {
    await emitAck('room:leave');
    ctx.isBoardMode = false;
    ctx.boardRoomCode = '';
    ctx.prevBoardSnapshot = null;
    ctx.gameState = null;
    setUrlRoom('', false);
    resetLocalTimer();
    syncTimerForCurrentMode();
    releaseWakeLock();
    render();
  }
});

// --- Boot ---
async function boot() {
  registerServiceWorker();
  syncTimerForCurrentMode();
  await loadServerConfig();
  render();
  if (ctx.isBoxMode || ctx.isBoardMode) {
    requestWakeLock();
  }
  initSocket();
}

boot();