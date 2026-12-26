import {
  applyThemePalette,
  clearSession,
  copyText,
  loadSession,
  releaseWakeLock,
  requestWakeLock,
  saveSession,
} from './helpers.js';
import { renderHomeView, renderLobbyView } from './views-lobby.js?v=6';
import { renderGameShell } from './views-game.js';
import { playBoardCue, renderBoardView, unlockBoardAudio } from './views-board.js';
import { handleBoxClick, renderBoxView } from './views-box.js?v=6';

const appRoot = document.getElementById('app');
const toastRoot = document.getElementById('toast-root');

const params = new URLSearchParams(window.location.search);
const urlRoom = (params.get('room') || '').trim().toUpperCase();
const urlBoard =
  params.get('view') === 'board' ||
  window.location.pathname === '/board' ||
  window.location.pathname.startsWith('/board/');
const urlBox =
  params.get('view') === 'doos' ||
  params.get('view') === 'box' ||
  window.location.pathname === '/doos';
const pathRoom = window.location.pathname.startsWith('/board/')
  ? window.location.pathname.slice('/board/'.length).replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  : '';
const effectiveRoom = urlRoom || pathRoom;

const ctx = {
  socket: null,
  connStatus: 'reconnecting',
  serverConfig: { pinRequired: false, defaultTheme: 'classic' },
  theme: null,
  loadedThemeId: null,
  gameState: null,
  isBoardMode: urlBoard && Boolean(effectiveRoom),
  isBoxMode: urlBox,
  boardRoomCode: urlBoard ? effectiveRoom : '',
  ui: {
    prefillRoom: urlBoard ? '' : effectiveRoom,
    notice: '',
    tab: 'action',
    adminOpen: false,
    draftOverride: null,
    selectedTarget: null,
    selectedCardIdx: null,
    confirmVeto: false,
    confirmExecute: false,
    confirmReset: false,
    activeHoldId: null,
    reconnectCodes: {},
    boardSound: false,
    boardLayout: (() => {
      try {
        return localStorage.getItem('sh_board_layout_v1') === 'list' ? 'list' : 'ring';
      } catch {
        return 'ring';
      }
    })(),
    homeMode: 'box',
  },
  prevPhaseKey: '',
  prevBoardSnapshot: null,
  dragPlayerId: null,
};

function showToast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  toastRoot.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function ensureTheme(themeId) {
  const target = themeId || ctx.serverConfig.defaultTheme || 'classic';
  if (ctx.loadedThemeId === target && ctx.theme) return;
  try {
    const theme = await fetchJson(`/api/themes/${encodeURIComponent(target)}`);
    ctx.theme = theme;
    ctx.loadedThemeId = target;
    applyThemePalette(theme);
  } catch (err) {
    console.error('[theme] Laden mislukt:', err);
  }
}

function emitAck(event, payload = {}) {
  return new Promise((resolve) => {
    if (!ctx.socket || !ctx.socket.connected) {
      resolve({ ok: false, error: { message: 'Geen verbinding met de server.' } });
      return;
    }
    ctx.socket.emit(event, payload, (res) => {
      resolve(res || { ok: false, error: { message: 'Geen reactie van server.' } });
    });
  });
}

function clearTransientUi() {
  ctx.ui.selectedTarget = null;
  ctx.ui.selectedCardIdx = null;
  ctx.ui.confirmVeto = false;
  ctx.ui.confirmExecute = false;
  ctx.ui.confirmReset = false;
}

function render() {
  if (ctx.isBoxMode) {
    appRoot.innerHTML = renderBoxView({ theme: ctx.theme });
    return;
  }
  if (!ctx.gameState) {
    if (ctx.isBoardMode) {
      appRoot.innerHTML = `<main class="screen center-screen"><div class="card"><h1 class="display">Tafelweergave laden…</h1><p class="muted">Kamer ${ctx.boardRoomCode}</p></div></main>`;
      return;
    }
    appRoot.innerHTML = renderHomeView({
      serverConfig: ctx.serverConfig,
      theme: ctx.theme,
      ui: ctx.ui,
      connStatus: ctx.connStatus,
    });
    return;
  }

  if (ctx.isBoardMode || ctx.gameState.isBoardView) {
    appRoot.innerHTML = renderBoardView({
      state: ctx.gameState,
      theme: ctx.theme,
      ui: ctx.ui,
      connStatus: ctx.connStatus,
    });
    return;
  }

  if (ctx.gameState.phase === 'LOBBY') {
    appRoot.innerHTML = renderLobbyView({
      state: ctx.gameState,
      theme: ctx.theme,
      ui: ctx.ui,
      connStatus: ctx.connStatus,
    });
    return;
  }

  appRoot.innerHTML = renderGameShell({
    state: ctx.gameState,
    theme: ctx.theme,
    ui: ctx.ui,
    connStatus: ctx.connStatus,
  });
}

function clearActiveHold() {
  if (!ctx.ui.activeHoldId) return;
  ctx.ui.activeHoldId = null;
  appRoot.querySelectorAll('.hold-card.is-revealed').forEach((el) => {
    el.classList.remove('is-revealed', 'reveal-team-a', 'reveal-team-b');
  });
}

function syncDraftFromLobby() {
  if (ctx.gameState?.phase !== 'LOBBY' || !ctx.gameState.lobby) {
    ctx.ui.draftOverride = null;
    return;
  }
  const eff = ctx.gameState.lobby.effectiveConfig;
  if (!ctx.ui.adminOpen || !ctx.ui.draftOverride) {
    ctx.ui.draftOverride = {
      liberalCount: eff.liberalCount,
      fascistCount: eff.fascistCount,
      leaderKnowsAllies: Boolean(eff.leaderKnowsAllies),
    };
  }
}

async function handleActionResult(res, successMsg = null) {
  if (!res?.ok) {
    showToast(res?.error?.message || 'Actie mislukt.', 'error');
    return false;
  }
  if (successMsg) showToast(successMsg, 'success');
  return true;
}

function setUrlRoom(roomCode, board = false) {
  const next = new URL(window.location.href);
  if (roomCode) {
    next.searchParams.set('room', roomCode);
    if (board) next.searchParams.set('view', 'board');
    else next.searchParams.delete('view');
  } else {
    next.searchParams.delete('room');
    next.searchParams.delete('view');
  }
  window.history.replaceState({}, '', next.toString());
}

async function attemptAutoReconnect() {
  if (ctx.isBoxMode) return;
  if (ctx.isBoardMode && ctx.boardRoomCode) {
    const res = await emitAck('room:watch_board', { roomCode: ctx.boardRoomCode });
    if (!res.ok) {
      ctx.isBoardMode = false;
      ctx.ui.notice = res.error?.message || 'Kon tafelweergave niet openen.';
      render();
    }
    return;
  }

  const saved = loadSession();
  if (!saved) return;

  // Als de gebruiker bewust een andere QR-link opende, herstel dan niet de oude kamer.
  if (urlRoom && urlRoom !== saved.roomCode) return;

  const res = await emitAck('room:reconnect', {
    roomCode: saved.roomCode,
    sessionToken: saved.sessionToken,
  });
  if (!res.ok) {
    clearSession();
    if (!ctx.gameState) {
      ctx.ui.notice = 'Je vorige sessie is verlopen (bijv. kamer gesloten of server herstart).';
      render();
    }
  }
}

function setupSocket() {
  const socket = window.io({
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 4000,
  });
  ctx.socket = socket;

  socket.on('connect', () => {
    ctx.connStatus = 'online';
    if (!ctx.isBoxMode) render();
    attemptAutoReconnect();
  });

  socket.io.on('reconnect_attempt', () => {
    ctx.connStatus = 'reconnecting';
    if (!ctx.isBoxMode) render();
  });

  socket.on('disconnect', () => {
    ctx.connStatus = 'reconnecting';
    clearActiveHold();
    if (!ctx.isBoxMode) render();
  });

  socket.on('game:state', async (nextState) => {
    if (ctx.isBoxMode) return;
    const phaseKey = `${nextState.roomCode}:${nextState.phase}:${nextState.roundNumber}`;
    if (phaseKey !== ctx.prevPhaseKey) {
      ctx.prevPhaseKey = phaseKey;
      clearTransientUi();
      clearActiveHold();
      if (nextState.phase !== 'LOBBY' && ctx.ui.tab === 'action') {
        requestWakeLock();
      }
      if (nextState.phase === 'LOBBY') {
        ctx.ui.reconnectCodes = {};
      }
      if (nextState.phase === 'GAME_OVER') {
        ctx.ui.tab = 'action';
      }
    }
    ctx.gameState = nextState;
    ctx.ui.notice = '';
    await ensureTheme(nextState.themeId);
    if (ctx.isBoardMode || nextState.isBoardView) {
      const snap = {
        phase: nextState.phase,
        enactedA: nextState.board.enacted.TEAM_A,
        enactedB: nextState.board.enacted.TEAM_B,
        dangerZone: nextState.board.dangerZone,
        passed: nextState.voteReveal?.passed ?? null,
        winner: nextState.winner,
      };
      if (ctx.prevBoardSnapshot && ctx.ui.boardSound) {
        const prev = ctx.prevBoardSnapshot;
        if (snap.phase === 'GAME_OVER' && prev.phase !== 'GAME_OVER') {
          playBoardCue(snap.winner === 'TEAM_A' ? 'game_over_a' : 'game_over_b');
        } else if (snap.enactedA > prev.enactedA) {
          playBoardCue('policy_a');
        } else if (snap.enactedB > prev.enactedB) {
          playBoardCue(snap.dangerZone && !prev.dangerZone ? 'danger' : 'policy_b');
        } else if (snap.phase === 'VOTE_REVEAL' && prev.phase !== 'VOTE_REVEAL') {
          playBoardCue(snap.passed ? 'vote_pass' : 'vote_fail');
        }
      }
      ctx.prevBoardSnapshot = snap;
    } else {
      ctx.prevBoardSnapshot = null;
    }
    syncDraftFromLobby();
    render();
  });

  socket.on('room:kicked', () => {
    clearSession();
    ctx.gameState = null;
    ctx.ui.notice = 'Je bent door de host uit de kamer verwijderd.';
    releaseWakeLock();
    render();
  });

  socket.on('room:session_replaced', () => {
    clearSession();
    ctx.gameState = null;
    ctx.ui.notice = 'Jouw plek is overgenomen door een ander apparaat.';
    releaseWakeLock();
    render();
  });
}

// Formulier-afhandeling via delegatie
appRoot.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = new FormData(form);

  if (form.id === 'form-create') {
    const res = await emitAck('room:create', {
      hostName: String(data.get('hostName') || '').trim(),
      pin: String(data.get('pin') || '').trim(),
      themeId: ctx.serverConfig.defaultTheme,
    });
    if (await handleActionResult(res)) {
      saveSession({
        roomCode: res.roomCode,
        playerId: res.playerId,
        sessionToken: res.sessionToken,
      });
      ctx.ui.prefillRoom = '';
      setUrlRoom(res.roomCode, false);
      requestWakeLock();
    }
    return;
  }

  if (form.id === 'form-join') {
    const res = await emitAck('room:join', {
      roomCode: String(data.get('roomCode') || '').trim().toUpperCase(),
      playerName: String(data.get('playerName') || '').trim(),
    });
    if (await handleActionResult(res)) {
      saveSession({
        roomCode: res.roomCode,
        playerId: res.playerId,
        sessionToken: res.sessionToken,
      });
      ctx.ui.prefillRoom = '';
      setUrlRoom(res.roomCode, false);
      requestWakeLock();
    }
    return;
  }

  if (form.id === 'form-redeem') {
    const res = await emitAck('room:redeem_code', {
      roomCode: String(data.get('roomCode') || '').trim().toUpperCase(),
      reconnectCode: String(data.get('reconnectCode') || '').trim().toUpperCase(),
    });
    if (await handleActionResult(res, 'Opnieuw gekoppeld!')) {
      saveSession({
        roomCode: res.roomCode,
        playerId: res.playerId,
        sessionToken: res.sessionToken,
      });
      setUrlRoom(res.roomCode, false);
      requestWakeLock();
    }
    return;
  }

  if (form.id === 'form-board') {
    const code = String(data.get('roomCode') || '').trim().toUpperCase();
    const res = await emitAck('room:watch_board', { roomCode: code });
    if (await handleActionResult(res)) {
      ctx.isBoardMode = true;
      ctx.boardRoomCode = code;
      setUrlRoom(code, true);
      requestWakeLock();
    }
    return;
  }

  if (form.id === 'form-admin-config') {
    const liberalCount = Number.parseInt(document.getElementById('cfg-lib')?.value, 10);
    const fascistCount = Number.parseInt(document.getElementById('cfg-fas')?.value, 10);
    const leaderKnowsAllies = Boolean(document.getElementById('cfg-know')?.checked);
    ctx.ui.draftOverride = { liberalCount, fascistCount, leaderKnowsAllies };
    const res = await emitAck('host:set_config', {
      override: { liberalCount, fascistCount, leaderKnowsAllies },
    });
    await handleActionResult(res, 'Opstelling toegepast.');
  }
});

// Houd admin-override velden synchroon tijdens typen
appRoot.addEventListener('input', (e) => {
  const el = e.target;
  if (!ctx.gameState || ctx.gameState.phase !== 'LOBBY') return;
  const count = ctx.gameState.players.length;
  if (el.id === 'cfg-lib') {
    const lib = Number.parseInt(el.value, 10);
    const fasInput = document.getElementById('cfg-fas');
    if (Number.isInteger(lib) && fasInput) {
      const fas = Math.max(0, count - 1 - lib);
      fasInput.value = String(fas);
      ctx.ui.draftOverride = {
        liberalCount: lib,
        fascistCount: fas,
        leaderKnowsAllies: Boolean(document.getElementById('cfg-know')?.checked),
      };
    }
  } else if (el.id === 'cfg-fas') {
    const fas = Number.parseInt(el.value, 10);
    const libInput = document.getElementById('cfg-lib');
    if (Number.isInteger(fas) && libInput) {
      const lib = Math.max(1, count - 1 - fas);
      libInput.value = String(lib);
      ctx.ui.draftOverride = {
        liberalCount: lib,
        fascistCount: fas,
        leaderKnowsAllies: Boolean(document.getElementById('cfg-know')?.checked),
      };
    }
  }
});

appRoot.addEventListener('change', (e) => {
  if (e.target.id === 'cfg-know' && ctx.ui.draftOverride) {
    ctx.ui.draftOverride.leaderKnowsAllies = Boolean(e.target.checked);
  }
});

appRoot.addEventListener(
  'toggle',
  (e) => {
    if (e.target.id === 'admin-config-details') {
      ctx.ui.adminOpen = e.target.open;
    }
  },
  true
);

// Knop-acties via delegatie
appRoot.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn || btn.disabled) return;
  const action = btn.dataset.action;

  if (action === 'copy-url') {
    try {
      await copyText(btn.dataset.url || window.location.href);
      showToast('Uitnodigingslink gekopieerd.', 'success');
    } catch {
      showToast('Kopiëren lukte niet; kopieer uit de adresbalk.', 'error');
    }
    return;
  }

  if (action === 'leave-room') {
    await emitAck('room:leave');
    clearSession();
    ctx.gameState = null;
    ctx.ui.notice = '';
    setUrlRoom('', false);
    releaseWakeLock();
    render();
    return;
  }

  if (action === 'move-player') {
    const id = btn.dataset.id;
    const dir = Number.parseInt(btn.dataset.dir, 10);
    const ids = ctx.gameState.players.map((p) => p.id);
    const idx = ids.indexOf(id);
    const targetIdx = idx + dir;
    if (idx === -1 || targetIdx < 0 || targetIdx >= ids.length) return;
    [ids[idx], ids[targetIdx]] = [ids[targetIdx], ids[idx]];
    await handleActionResult(await emitAck('host:reorder', { orderedIds: ids }));
    return;
  }

  if (action === 'kick-player') {
    await handleActionResult(await emitAck('host:kick', { targetId: btn.dataset.id }));
    return;
  }

  if (action === 'reset-config') {
    ctx.ui.draftOverride = null;
    await handleActionResult(await emitAck('host:set_config', { override: null }), 'Officiële regels hersteld.');
    return;
  }

  if (action === 'start-game') {
    await handleActionResult(await emitAck('host:start'));
    return;
  }

  if (action === 'switch-tab') {
    clearActiveHold();
    ctx.ui.tab = btn.dataset.tab || 'action';
    render();
    return;
  }

  if (action === 'reveal-ready') {
    await handleActionResult(await emitAck('game:reveal_ready'));
    return;
  }

  if (action === 'force-reveal') {
    await handleActionResult(await emitAck('host:force_reveal_done'));
    return;
  }

  if (action === 'select-target') {
    ctx.ui.selectedTarget = btn.dataset.id;
    ctx.ui.confirmExecute = false;
    render();
    return;
  }

  if (action === 'confirm-nominate') {
    await handleActionResult(await emitAck('game:nominate', { targetId: ctx.ui.selectedTarget }));
    return;
  }

  if (action === 'cast-vote') {
    await handleActionResult(await emitAck('game:vote', { vote: btn.dataset.vote }));
    return;
  }

  if (action === 'advance-vote-reveal') {
    await handleActionResult(await emitAck('game:advance_vote_reveal'));
    return;
  }

  if (action === 'select-card') {
    ctx.ui.selectedCardIdx = Number.parseInt(btn.dataset.idx, 10);
    render();
    return;
  }

  if (action === 'confirm-pres-discard') {
    await handleActionResult(await emitAck('game:president_discard', { cardIndex: ctx.ui.selectedCardIdx }));
    return;
  }

  if (action === 'confirm-chanc-enact') {
    await handleActionResult(await emitAck('game:chancellor_enact', { cardIndex: ctx.ui.selectedCardIdx }));
    return;
  }

  if (action === 'request-veto') {
    if (!ctx.ui.confirmVeto) {
      ctx.ui.confirmVeto = true;
      render();
      return;
    }
    await handleActionResult(await emitAck('game:request_veto'));
    return;
  }

  if (action === 'respond-veto') {
    const approved = btn.dataset.approved === 'true';
    await handleActionResult(await emitAck('game:respond_veto', { approved }));
    return;
  }

  if (action === 'confirm-investigate') {
    await handleActionResult(await emitAck('game:investigate', { targetId: ctx.ui.selectedTarget }));
    return;
  }

  if (action === 'ack-investigate') {
    await handleActionResult(await emitAck('game:ack_investigate'));
    return;
  }

  if (action === 'ack-peek') {
    await handleActionResult(await emitAck('game:ack_peek'));
    return;
  }

  if (action === 'confirm-special') {
    await handleActionResult(await emitAck('game:special_election', { targetId: ctx.ui.selectedTarget }));
    return;
  }

  if (action === 'confirm-execute') {
    if (!ctx.ui.confirmExecute) {
      ctx.ui.confirmExecute = true;
      render();
      return;
    }
    await handleActionResult(await emitAck('game:execute', { targetId: ctx.ui.selectedTarget }));
    return;
  }

  if (action === 'toggle-pause') {
    await handleActionResult(await emitAck('host:pause', { paused: !ctx.gameState.paused }));
    return;
  }

  if (action === 'reset-to-lobby') {
    if (ctx.gameState.phase !== 'GAME_OVER' && !ctx.ui.confirmReset) {
      ctx.ui.confirmReset = true;
      render();
      return;
    }
    await handleActionResult(await emitAck('host:reset_to_lobby'));
    return;
  }

  if (action === 'gen-reconnect') {
    const res = await emitAck('host:generate_reconnect_code', { targetId: btn.dataset.id });
    if (await handleActionResult(res, 'Herkoppel-code aangemaakt.')) {
      ctx.ui.reconnectCodes[res.targetId] = { code: res.code, expiresAt: res.expiresAt };
      render();
    }
    return;
  }

  if (action === 'toggle-board-sound') {
    ctx.ui.boardSound = !ctx.ui.boardSound;
    if (ctx.ui.boardSound) {
      unlockBoardAudio();
      playBoardCue('unlock');
    }
    render();
    return;
  }

  if (action === 'toggle-fullscreen') {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      showToast('Schermvullend wordt niet ondersteund door deze browser.', 'error');
    }
    return;
  }

  if (action === 'set-board-layout') {
    const nextLayout = btn.dataset.layout === 'list' ? 'list' : 'ring';
    ctx.ui.boardLayout = nextLayout;
    try {
      localStorage.setItem('sh_board_layout_v1', nextLayout);
    } catch {
      // Opslag geblokkeerd: schakelaar werkt wel tijdens deze sessie.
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
    releaseWakeLock();
    render();
    return;
  }

  if (action === 'set-home-mode') {
    ctx.ui.homeMode = btn.dataset.mode === 'multi' ? 'multi' : 'box';
    render();
    return;
  }

  if (action === 'open-box-mode') {
    ctx.isBoxMode = true;
    const next = new URL(window.location.href);
    next.searchParams.delete('room');
    next.searchParams.set('view', 'doos');
    window.history.replaceState({}, '', next.toString());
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
        releaseWakeLock();
        render();
      },
    });
  }
});

// Drag & Drop voor desktop in lobby
appRoot.addEventListener('dragstart', (e) => {
  const item = e.target.closest('.player-item[draggable="true"]');
  if (!item) return;
  ctx.dragPlayerId = item.dataset.playerId;
  item.classList.add('is-dragging');
  e.dataTransfer.effectAllowed = 'move';
});

appRoot.addEventListener('dragend', () => {
  ctx.dragPlayerId = null;
  appRoot.querySelectorAll('.player-item.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
});

appRoot.addEventListener('dragover', (e) => {
  if (!ctx.dragPlayerId) return;
  const target = e.target.closest('.player-item[draggable="true"]');
  if (!target) return;
  e.preventDefault();
});

appRoot.addEventListener('drop', async (e) => {
  if (!ctx.dragPlayerId) return;
  const target = e.target.closest('.player-item[draggable="true"]');
  if (!target) return;
  e.preventDefault();
  const targetId = target.dataset.playerId;
  if (!targetId || targetId === ctx.dragPlayerId) return;

  const ids = ctx.gameState.players.map((p) => p.id);
  const fromIdx = ids.indexOf(ctx.dragPlayerId);
  const toIdx = ids.indexOf(targetId);
  if (fromIdx === -1 || toIdx === -1) return;
  const [moved] = ids.splice(fromIdx, 1);
  ids.splice(toIdx, 0, moved);
  ctx.dragPlayerId = null;
  await handleActionResult(await emitAck('host:reorder', { orderedIds: ids }));
});

// Press-and-hold beveiliging (sluit bij loslaten, verlaten van knop of tab-wissel)
document.addEventListener('pointerdown', (e) => {
  const card = e.target.closest('.hold-card');
  if (!card) return;
  e.preventDefault();
  ctx.ui.activeHoldId = card.dataset.holdId || null;
  card.classList.add('is-revealed');
  const isRoleOrParty = card.dataset.holdId === 'night-role' || card.dataset.holdId === 'id-role' || card.dataset.holdId === 'id-party';
  if (card.dataset.revealClass) {
    card.classList.add(card.dataset.revealClass);
  } else if (isRoleOrParty && ctx.gameState?.me?.party) {
    card.classList.add(ctx.gameState.me.party === 'TEAM_A' ? 'reveal-team-a' : 'reveal-team-b');
  } else if (card.dataset.holdId === 'investigate-result' && ctx.gameState?.private?.investigation?.party) {
    card.classList.add(
      ctx.gameState.private.investigation.party === 'TEAM_A' ? 'reveal-team-a' : 'reveal-team-b'
    );
  }
});

document.addEventListener('pointerup', clearActiveHold);
document.addEventListener('pointercancel', clearActiveHold);
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('.hold-card')) e.preventDefault();
});
window.addEventListener('blur', clearActiveHold);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') {
    clearActiveHold();
  } else if (ctx.isBoxMode || (ctx.gameState && ctx.gameState.phase !== 'LOBBY')) {
    requestWakeLock();
  }
});

async function init() {
  try {
    ctx.serverConfig = await fetchJson('/api/config');
  } catch (err) {
    console.error('[config] Laden mislukt:', err);
  }
  await ensureTheme(ctx.serverConfig.defaultTheme);
  render();
  setupSocket();
}

init();