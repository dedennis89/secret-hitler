import { artEmblemMain, artPolicyEmblem, artPowerIcon, artTokenIcon, artWaxSeal } from './art.js';
import { isHapticsEnabled, isSoundEnabled, triggerFeedback, vibrate } from './feedback.js';
import {
  escapeHtml,
  policyLabel,
  policyPlural,
  policyShort,
  powerShort,
  roleName,
  teamCountLabel,
  teamName,
  teamPlural,
} from './helpers.js';
import {
  BOARD_POWERS,
  DECK_COMPOSITION,
  WIN_POLICIES,
  getBoardPowers as getPowersForBoard,
  getRoleConfig,
} from './rules-data.js';
import { renderTimerTrigger, renderTimerWidget, resetLocalTimer } from './timer.js';
import { getEventHelp } from './views-rules.js';

const BOX_STORAGE_KEY = 'sh_box_v1';

function normalizeBoxRole(role) {
  if (role === 'LIBERAL') return 'ROLE_A';
  if (role === 'FASCIST') return 'ROLE_B';
  return role;
}

function randomInt(max) {
  if (globalThis.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    const limit = Math.floor(0xffffffff / max) * max;
    let val;
    do {
      globalThis.crypto.getRandomValues(arr);
      val = arr[0];
    } while (val >= limit);
    return val % max;
  }
  return Math.floor(Math.random() * max);
}

function shuffle(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createDeck() {
  return shuffle([
    ...Array(DECK_COMPOSITION.TEAM_A).fill('TEAM_A'),
    ...Array(DECK_COMPOSITION.TEAM_B).fill('TEAM_B'),
  ]);
}

function defaultState() {
  return {
    phase: 'SETUP',
    boardType: '5-6',
    playerCount: 5,
    draftNames: [],
    useRoles: false,
    players: [],
    roleCursor: 0,
    drawPile: createDeck(),
    discardPile: [],
    enactedA: 0,
    enactedB: 0,
    electionTracker: 0,
    hand: [],
    cardsHidden: false,
    revealed: false,
    vetoRejectedThisHand: false,
    selectedCardIdx: null,
    selectedPlayerIdx: null,
    confirmAction: null,
    reshuffledNotice: false,
    lastBanner: null,
    winner: null,
    winReason: '',
    investTargetIdx: null,
    execTargetIdx: null,
    undo: null,
  };
}

function sanitizeLoadedState(parsed) {
  const merged = {
    ...defaultState(),
    ...parsed,
    revealed: false,
    confirmAction: null,
  };
  // Voorkom opengeklapte kaarten na een onverwachte herlaad.
  if (merged.phase === 'PRES_PICK') {
    merged.phase = 'PRES_HANDOVER';
    merged.cardsHidden = true;
  } else if (merged.phase === 'CHANC_PICK') {
    merged.phase = 'CHANC_HANDOVER';
    merged.cardsHidden = true;
  }
  if (!Array.isArray(merged.drawPile)) merged.drawPile = createDeck();
  if (!Array.isArray(merged.discardPile)) merged.discardPile = [];
  if (!Array.isArray(merged.players)) merged.players = [];
  merged.players = merged.players.map((p) => ({
    ...p,
    role: normalizeBoxRole(p.role),
    party: p.party || (normalizeBoxRole(p.role) === 'ROLE_A' ? 'TEAM_A' : 'TEAM_B'),
  }));
  if (!Array.isArray(merged.hand)) merged.hand = [];
  if (!Array.isArray(merged.draftNames)) merged.draftNames = [];
  return merged;
}

function loadBoxState() {
  try {
    const raw = localStorage.getItem(BOX_STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaultState();
    return sanitizeLoadedState(parsed);
  } catch {
    return defaultState();
  }
}

let st = loadBoxState();

function saveBoxState() {
  try {
    const safe = {
      ...st,
      revealed: false,
      confirmAction: null,
      cardsHidden:
        st.phase === 'PRES_PICK' || st.phase === 'CHANC_PICK' ? true : st.cardsHidden,
    };
    localStorage.setItem(BOX_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // Opslag geblokkeerd: werkt wel binnen het huidige tabblad.
  }
}

/**
 * Slaat een spoiler-vrije 1-staps Undo-snapshot op.
 * Kaartschermen worden altijd als gesloten HANDOVER-fase vastgelegd.
 */
function saveUndo(label, overridePhase = null) {
  const { undo: _u, confirmAction: _c, ...rest } = st;
  const safePhase =
    overridePhase ??
    (rest.phase === 'PRES_PICK'
      ? 'PRES_HANDOVER'
      : rest.phase === 'CHANC_PICK'
        ? 'CHANC_HANDOVER'
        : rest.phase);

  st.undo = {
    label,
    snapshot: JSON.parse(
      JSON.stringify({
        ...rest,
        phase: safePhase,
        revealed: false,
        cardsHidden: true,
        selectedCardIdx: null,
      })
    ),
  };
}

function ensureDrawPile() {
  if (st.drawPile.length < 3) {
    st.drawPile = shuffle([...st.drawPile, ...st.discardPile]);
    st.discardPile = [];
    st.reshuffledNotice = true;
    return true;
  }
  return false;
}

function getBoardPowers() {
  return getPowersForBoard(st.boardType);
}

function checkPolicyWin() {
  if (st.enactedA >= WIN_POLICIES.TEAM_A) {
    st.winner = 'TEAM_A';
    st.winReason = 'FIVE_LIBERAL';
    st.phase = 'GAME_OVER';
    return true;
  }
  if (st.enactedB >= WIN_POLICIES.TEAM_B) {
    st.winner = 'TEAM_B';
    st.winReason = 'SIX_FASCIST';
    st.phase = 'GAME_OVER';
    return true;
  }
  return false;
}

function runChaosPolicy(prefix = '') {
  st.reshuffledNotice = false;
  if (st.drawPile.length < 3) ensureDrawPile();
  const top = st.drawPile.shift();
  if (top === 'TEAM_A') st.enactedA += 1;
  else st.enactedB += 1;
  st.electionTracker = 0;

  const won = checkPolicyWin();
  if (!won) {
    ensureDrawPile();
    st.phase = 'TABLE';
  }

  st.lastBanner = {
    stamp: top === 'TEAM_A' ? 'Chaos · Liberaal' : 'Chaos · Fascist',
    stampClass: top === 'TEAM_A' ? 'stamp-team-a' : 'stamp-team-b',
    text: `${prefix}Bovenste kaart open gelegd. Presidentiële machten vervallen en iedereen is weer kiesbaar.`,
    powerUnlocked: null,
    helpKey: 'CHAOS',
  };

  if (won) {
    triggerFeedback(st.winner === 'TEAM_A' ? 'game_over_a' : 'game_over_b', 'game_over');
  } else {
    triggerFeedback(top === 'TEAM_A' ? 'policy_a' : 'policy_b', top === 'TEAM_A' ? 'policy_a' : 'policy_b');
  }
}

function dealRoles(count, names) {
  const cfg = getRoleConfig(count);
  const deck = shuffle([
    ...Array(cfg.lib).fill('ROLE_A'),
    ...Array(cfg.fas).fill('ROLE_B'),
    'LEADER',
  ]);
  return deck.map((role, idx) => ({
    id: `p${idx}`,
    name: names[idx] || `Speler ${idx + 1}`,
    role,
    party: role === 'ROLE_A' ? 'TEAM_A' : 'TEAM_B',
    alive: true,
    investigated: false,
  }));
}

function syncDraftNames() {
  const inputs = Array.from(document.querySelectorAll('[data-box-name]'));
  if (inputs.length === 0) return;
  inputs.forEach((input) => {
    const idx = Number.parseInt(input.dataset.boxName, 10);
    if (Number.isInteger(idx) && idx >= 0) {
      st.draftNames[idx] = input.value;
    }
  });
}

export function syncBoxDraftNames() {
  syncDraftNames();
}

export function closeBoxConfirm() {
  if (!st.confirmAction) return false;
  st.confirmAction = null;
  return true;
}

function openConfirm(spec) {
  if (st.phase === 'PRES_PICK' || st.phase === 'CHANC_PICK') {
    st.cardsHidden = true;
  }
  st.confirmAction = spec;
}

export function getBoxBoardType() {
  return st.boardType || '5-6';
}

export function getBoxSummary() {
  if (st.phase === 'SETUP' || st.phase === 'ROLE_SETUP') return null;
  const phaseLabels = {
    ROLE_HANDOVER: `Rollen uitdelen (${st.roleCursor + 1}/${st.players.length})`,
    TABLE: 'Tafelbord actief',
    PRES_HANDOVER: 'Overdracht naar President',
    PRES_PICK: 'President kiest (3 kaarten)',
    CHANC_HANDOVER: 'Overdracht naar Kanselier',
    CHANC_PICK: 'Kanselier kiest (2 kaarten)',
    VETO_PRES_CHECK: 'Veto-beslissing',
    PEEK_OVERLAY: 'Beleid spieken',
    CHAOS_CONFIRM: 'Chaos-bevestiging',
    TOOLS: 'Rollen & machten',
    INVEST_RESULT: 'Privé-inspectie',
    OWN_ROLE_RESULT: 'Eigen rol bekijken',
    EXEC_RESULT: 'Executie voltooid',
    GAME_OVER: 'Pot afgelopen',
  };
  return {
    hasGame: true,
    isGameOver: st.phase === 'GAME_OVER',
    boardType: st.boardType,
    enactedA: st.enactedA,
    enactedB: st.enactedB,
    electionTracker: st.electionTracker,
    drawCount: st.drawPile.length,
    discardCount: st.discardPile.length,
    useRoles: st.useRoles,
    playerCount: st.players.length,
    phaseLabel: phaseLabels[st.phase] || 'Lopend spel',
  };
}

export function resetBoxState() {
  st = defaultState();
  resetLocalTimer();
  saveBoxState();
}

function renderInlineHelp(helpKey, theme, label = 'Wat betekent dit?') {
  if (!helpKey) return '';
  const help = getEventHelp(helpKey, theme);
  if (!help?.body) return '';
  return `
    <details class="collapsible box-help-details">
      <summary>${escapeHtml(label)}</summary>
      <p class="tiny muted" style="margin:0.35rem 0 0;">${escapeHtml(help.body)}</p>
    </details>
  `;
}

function renderDecreeCard({ teamKey, idx = null, selected = false, staticCard = false, orderLabel = '', theme }) {
  const teamCls = teamKey === 'TEAM_A' ? 'team-a' : 'team-b';
  const selCls = selected ? 'is-selected' : '';
  const kicker = orderLabel || 'Decreet';
  if (staticCard) {
    return `
      <div class="decree-card is-static ${teamCls}">
        <span class="decree-kicker">${escapeHtml(kicker)}</span>
        ${artPolicyEmblem(teamKey, 'art-policy-emblem')}
        <span class="decree-title">${escapeHtml(policyLabel(theme, teamKey))}</span>
      </div>
    `;
  }
  return `
    <button type="button" class="decree-card ${teamCls} ${selCls}" data-action="box-select-card" data-idx="${idx}">
      <span class="decree-kicker">${escapeHtml(kicker)}</span>
      ${artPolicyEmblem(teamKey, 'art-policy-emblem')}
      <span class="decree-title">${escapeHtml(policyLabel(theme, teamKey))}</span>
    </button>
  `;
}

function renderRevealGate({
  stamp = 'Vertrouwelijk',
  title,
  confirmText,
  openLabel,
  confirmAction = 'box-reveal-confirm',
  sealVariant = 'wax',
  hint = '',
}) {
  if (st.confirmAction?.kind === 'reveal-gate' && st.confirmAction.confirmAction === confirmAction) {
    return `
      <div class="reveal-gate is-confirming">
        <div class="hold-stamp-top">Weet je het zeker?</div>
        <p class="small" style="margin:0.35rem 0 0.85rem;color:var(--noir-ivory);">
          <strong>${escapeHtml(confirmText)}</strong>
        </p>
        <div class="btn-grid-2">
          <button type="button" class="btn btn-primary" data-action="${escapeHtml(confirmAction)}">Ja, toon nu</button>
          <button type="button" class="btn btn-ghost box-dark-ghost" data-action="box-confirm-no">Annuleer</button>
        </div>
      </div>
    `;
  }
  return `
    <div class="reveal-gate">
      <div class="hold-stamp-top">${escapeHtml(stamp)}</div>
      ${artWaxSeal(sealVariant, 'art-wax-seal')}
      <div class="display" style="font-size:1.15rem;color:var(--noir-brass-bright);margin-bottom:0.2rem;">${escapeHtml(title)}</div>
      ${hint ? `<div class="tiny" style="color:var(--noir-sand);margin-bottom:0.75rem;">${escapeHtml(hint)}</div>` : ''}
      <button type="button" class="btn btn-primary btn-full" data-action="box-reveal-ask" data-confirm-action="${escapeHtml(confirmAction)}">${escapeHtml(openLabel)}</button>
    </div>
  `;
}

function renderConfirmModal() {
  const c = st.confirmAction;
  if (!c || c.kind === 'reveal-gate') return '';

  return `
    <div class="modal-backdrop">
      <div class="modal-sheet card card-gold stack" role="dialog" aria-modal="true" aria-label="${escapeHtml(c.title)}">
        <span class="dossier-tag ${c.danger ? 'is-danger' : ''}" style="margin:0;">Weet je het zeker?</span>
        <h2 style="margin:0;">${escapeHtml(c.title)}</h2>
        <p class="small" style="margin:0;">${escapeHtml(c.text)}</p>
        ${c.note ? `<div class="rule-banner ${c.danger ? 'danger' : 'info'}">${escapeHtml(c.note)}</div>` : ''}
        <div class="btn-grid-2">
          <button type="button" class="btn btn-ghost" data-action="box-confirm-no">Annuleer</button>
          <button type="button" class="btn ${c.danger ? 'btn-danger' : 'btn-primary'}" data-action="box-confirm-yes">${escapeHtml(c.confirmLabel || 'Bevestig')}</button>
        </div>
      </div>
    </div>
  `;
}

function renderTopBar({ showTimer = false, showUndo = true } = {}) {
  const isRoleSetup = st.phase === 'ROLE_SETUP';
  const showBack =
    isRoleSetup ||
    st.phase === 'TOOLS' ||
    st.phase === 'PEEK_OVERLAY' ||
    st.phase === 'CHAOS_CONFIRM' ||
    st.phase === 'INVEST_RESULT' ||
    st.phase === 'OWN_ROLE_RESULT' ||
    st.phase === 'EXEC_RESULT';

  return `
    <div class="box-topbar">
      <span class="row tiny" style="min-width:0;">
        <span class="badge badge-gold">Tafel</span>
        ${st.phase !== 'SETUP' ? `<span style="color:var(--noir-sand);white-space:nowrap;">${escapeHtml(st.boardType)}</span>` : ''}
      </span>
      <div class="box-top-actions">
        ${showTimer ? renderTimerTrigger() : ''}
        ${
          showUndo && st.undo
            ? '<button type="button" class="btn btn-small btn-ghost box-icon-btn" data-action="box-undo-ask" aria-label="Laatste actie ongedaan maken" title="Ongedaan maken">↶</button>'
            : ''
        }
        <button type="button" class="btn btn-small btn-ghost box-icon-btn" data-action="open-cheatsheet" aria-label="Spiekbriefje spelregels" title="Spiekbriefje">?</button>
        ${
          showBack
            ? `<button type="button" class="btn btn-small btn-ghost" data-action="${isRoleSetup ? 'box-to-setup' : 'box-to-table'}">Terug</button>`
            : ''
        }
        <button type="button" class="btn btn-small btn-ghost" data-action="box-exit">Home</button>
      </div>
    </div>
  `;
}

function renderBoxBoards(theme) {
  const powers = getBoardPowers();
  const libSlots = Array.from({ length: 5 }, (_, i) => {
    const filled = i < st.enactedA;
    if (filled) {
      return `
        <div class="big-slot is-filled-a">
          <div class="slot-decree">
            ${artPolicyEmblem('TEAM_A', 'art-policy-emblem')}
            <span class="big-slot-label">${escapeHtml(policyShort(theme, 'TEAM_A'))}</span>
          </div>
        </div>
      `;
    }
    return `<div class="big-slot"><span class="big-slot-label">${i === 4 ? 'WINST' : i + 1}</span></div>`;
  }).join('');

  const fasSlots = Array.from({ length: 6 }, (_, i) => {
    const num = i + 1;
    const filled = i < st.enactedB;
    const pKey = powers[num];
    if (filled) {
      return `
        <div class="big-slot is-filled-b">
          <div class="slot-decree">
            ${artPolicyEmblem('TEAM_B', 'art-policy-emblem')}
            <span class="big-slot-label">${escapeHtml(policyShort(theme, 'TEAM_B'))}</span>
          </div>
        </div>
      `;
    }
    let label = num === 6 ? 'WINST' : pKey ? powerShort(theme, pKey) : String(num);
    if (num === 5) label = `${label} +V`;
    return `
      <div class="big-slot ${num >= 3 && num <= 5 ? 'is-danger-slot' : ''}">
        ${pKey ? artPowerIcon(pKey, 'power-svg') : ''}
        <span class="big-slot-label">${escapeHtml(label)}</span>
      </div>
    `;
  }).join('');

  const dots = [1, 2, 3]
    .map(
      (n) =>
        `<span class="tracker-dot ${n <= st.electionTracker ? 'is-active' : ''} ${n === 3 ? 'is-chaos' : ''}">${n}</span>`
    )
    .join('');

  return `
    <section class="card big-board big-board-a stack" style="padding:0.78rem;">
      <div class="row-between">
        <h2 style="margin:0;font-size:1.02rem;">${escapeHtml(teamPlural(theme, 'TEAM_A'))}</h2>
        <span class="badge badge-a">${st.enactedA} / 5</span>
      </div>
      <div class="big-track big-track-5">${libSlots}</div>
    </section>

    <section class="card big-board big-board-b stack ${st.enactedB >= 3 && st.phase !== 'GAME_OVER' ? 'danger-pulse' : ''}" style="padding:0.78rem;">
      <div class="row-between">
        <h2 style="margin:0;font-size:1.02rem;">${escapeHtml(teamPlural(theme, 'TEAM_B'))} <span class="tiny" style="opacity:0.8;">(${escapeHtml(st.boardType)})</span></h2>
        <div class="row">
          ${st.enactedB >= 5 ? '<span class="badge badge-gold">Veto</span>' : ''}
          <span class="badge badge-b">${st.enactedB} / 6</span>
        </div>
      </div>
      <div class="big-track big-track-6">${fasSlots}</div>
    </section>

    <div class="deck-box" style="flex-direction:column;align-items:stretch;gap:0.45rem;">
      <div class="row-between">
        <div class="row" style="gap:0.55rem;">
          <span class="tiny muted" style="font-weight:700;text-transform:uppercase;">Tracker</span>
          <div class="tracker-rail" style="margin-top:0;">${dots}</div>
        </div>
        <span class="tiny muted"><strong>${st.electionTracker}</strong>/3</span>
      </div>
      <div class="row" style="gap:0.35rem;">
        <button type="button" class="btn btn-icon btn-ghost" data-action="box-tracker-dec" ${st.electionTracker === 0 ? 'disabled' : ''} aria-label="Tracker omlaag">−</button>
        <button type="button" class="btn btn-small btn-ghost" style="flex:1;" data-action="box-tracker-inc">
          ${st.electionTracker >= 2 ? '3× afgewezen → Chaos!' : '+1 Afgewezen stemming'}
        </button>
      </div>
    </div>
  `;
}

function renderSetupView(theme) {
  const boardButtons = ['5-6', '7-8', '9-10']
    .map(
      (b) =>
        `<button type="button" class="btn btn-small ${st.boardType === b ? 'btn-primary' : 'btn-ghost'}" data-action="box-set-board" data-board="${b}">${b} sp.</button>`
    )
    .join('');

  const powers = BOARD_POWERS[st.boardType];
  const powerList = Object.entries(powers)
    .filter(([, p]) => Boolean(p))
    .map(([slot, p]) => `F${slot}: ${powerShort(theme, p)}`)
    .join(' · ');

  return `
    <main class="screen">
      ${renderTopBar({ showTimer: false, showUndo: false })}
      <header class="brand-header">
        ${artEmblemMain('hero-emblem')}
        <h1 class="brand-title">Tafel-modus</h1>
        <p class="brand-tagline">Digitale speldoos · 1 telefoon op tafel</p>
      </header>

      <section class="card card-gold stack">
        <span class="dossier-tag">Snel starten (zonder rollen)</span>
        <h2 style="margin:0;">Alleen kaarten &amp; bord</h2>
        <p class="small muted" style="margin:0;">Houd zelf bij wie President &amp; Kanselier is en stem met duimen. Deze telefoon beheert de stapels, het bord en de wetgeving.</p>
        <div class="box-grid-3">${boardButtons}</div>
        <div class="rule-banner info">
          <strong>Stapel:</strong> ${DECK_COMPOSITION.TEAM_A}× ${escapeHtml(teamName(theme, 'TEAM_A'))}, ${DECK_COMPOSITION.TEAM_B}× ${escapeHtml(teamName(theme, 'TEAM_B'))}<br />
          <strong>Machten (${escapeHtml(st.boardType)}):</strong> ${escapeHtml(powerList)} · Veto na F5
        </div>
        <button type="button" class="btn btn-primary btn-full" data-action="box-start-deck-only">Start direct met bord</button>
      </section>

      <section class="card stack">
        <span class="dossier-tag">Volledige back-up</span>
        <h2 style="margin:0;">Ook rollen uitdelen (doorgeven)</h2>
        <p class="small muted" style="margin:0;">Geen kaartspel bij je? Laat deze telefoon eenmalig alle rollen uitdelen. Daarna werken ook <em>Onderzoeken</em> en <em>Executie</em>.</p>
        <button type="button" class="btn btn-team-a btn-full" data-action="box-open-role-setup">Rollen instellen (5–10 spelers)</button>
      </section>

      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
    </main>
  `;
}

function renderRoleSetupView(theme) {
  const cfg = getRoleConfig(st.playerCount);
  const countBtns = [5, 6, 7, 8, 9, 10]
    .map(
      (n) =>
        `<button type="button" class="btn btn-small ${st.playerCount === n ? 'btn-primary' : 'btn-ghost'}" data-action="box-set-count" data-count="${n}">${n}</button>`
    )
    .join('');

  const nameInputs = Array.from(
    { length: st.playerCount },
    (_, i) => `
      <input
  type="text"
  maxlength="24"
  data-box-name="${i}"
  autocomplete="off"
  data-lpignore="true"
  data-1p-ignore
  data-bwignore="true"
  data-form-type="other"
  value="${escapeHtml(st.draftNames[i] ?? st.players[i]?.name ?? '')}"
  placeholder="Speler ${i + 1}"
  aria-label="Naam speler ${i + 1}"
/>
    `
  ).join('');

  return `
    <main class="screen">
      ${renderTopBar({ showTimer: false, showUndo: false })}
      <section class="card card-gold stack">
        <span class="dossier-tag">Rollen instellen</span>
        <h2 style="margin:0;">Aantal spelers</h2>
        <div class="box-count-grid">${countBtns}</div>
        <div class="rule-banner info">
          <strong>${st.playerCount} spelers (bord ${cfg.board}):</strong>
          ${escapeHtml(teamCountLabel(theme, 'TEAM_A', cfg.lib))} ·
          ${escapeHtml(teamCountLabel(theme, 'TEAM_B', cfg.fas))} ·
          1 ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')}<br />
          ${cfg.knows ? 'Hitler kent de medefascist.' : 'Hitler kent de medefascisten niet.'}
        </div>
        <div class="stack" style="gap:0.4rem;">
          <div class="tiny muted" style="font-weight:700;">Namen (optioneel, makkelijk bij onderzoeken):</div>
          <div class="box-names-grid">${nameInputs}</div>
        </div>
        <button type="button" class="btn btn-primary btn-full" data-action="box-deal-roles">Deel rollen &amp; geef door</button>
      </section>
    </main>
  `;
}

function renderRoleHandoverView(theme) {
  const player = st.players[st.roleCursor];
  const cfg = getRoleConfig(st.playerCount);
  const isLast = st.roleCursor >= st.players.length - 1;
  const roleInfo = theme?.roles?.[player.role] || {};

  let allies = [];
  if (player.role === 'ROLE_B') {
    allies = st.players.filter((p) => p.id !== player.id && p.party === 'TEAM_B');
  } else if (player.role === 'LEADER' && cfg.knows) {
    allies = st.players.filter((p) => p.id !== player.id && p.role === 'ROLE_B');
  }

  let extraNote = roleInfo.knowledgeNote || '';
  if (player.role === 'LEADER') {
    extraNote = cfg.knows ? roleInfo.knowsAlliesNote || '' : roleInfo.blindLeaderNote || '';
  }

  const alliesHtml =
    allies.length > 0
      ? `
        <div style="margin-top:0.65rem;padding-top:0.55rem;border-top:1px solid rgba(255,255,255,0.35);">
          <div class="tiny" style="font-weight:700;text-transform:uppercase;margin-bottom:0.25rem;">Bekende teamgenoten</div>
          ${allies
            .map((a) => `<div><strong>${escapeHtml(a.name)}</strong> — ${escapeHtml(roleName(theme, a.role))}</div>`)
            .join('')}
        </div>
      `
      : '';

  const partyCls = player.party === 'TEAM_A' ? 'reveal-team-a' : 'reveal-team-b';
  return `
    <main class="screen center-screen">
      ${renderTopBar({ showTimer: false, showUndo: false })}
      <section class="card card-gold stack">
        <span class="dossier-tag">Speler ${st.roleCursor + 1} van ${st.players.length}</span>
        <h2 style="margin:0;">Geef aan ${escapeHtml(player.name)}</h2>
        ${
          st.revealed
            ? `
          <div class="revealed-sheet ${partyCls}">
            <div class="secret-sheet">
              ${artPolicyEmblem(player.party, 'secret-watermark')}
              <div class="secret-sheet-body">
                <div class="secret-kicker">Geheime rol</div>
                <div class="secret-role-title">${escapeHtml(roleName(theme, player.role))}</div>
                <div class="small" style="opacity:0.95;">${escapeHtml(roleInfo.summary || '')}</div>
                ${extraNote ? `<div class="tiny" style="margin-top:0.4rem;opacity:0.9;">${escapeHtml(extraNote)}</div>` : ''}
                ${alliesHtml}
              </div>
            </div>
          </div>
          <button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-reveal-hide">Verberg rol</button>
          <button type="button" class="btn btn-primary btn-full" data-action="box-role-next">
            ${isLast ? 'Verberg & open het tafelbord' : `Verberg & geef aan ${escapeHtml(st.players[st.roleCursor + 1].name)}`}
          </button>
        `
            : `
          <p class="small muted" style="margin:0;">Geef de telefoon eerst door. Open pas als alleen <strong>${escapeHtml(player.name)}</strong> kijkt.</p>
          ${renderRevealGate({
            stamp: 'Strikt vertrouwelijk',
            title: `Dossier: ${player.name}`,
            confirmText: `Weet je zeker dat jij ${player.name} bent en niemand anders meekijkt?`,
            openLabel: `Toon rol van ${player.name}`,
            sealVariant: 'wax',
          })}
        `
        }
      </section>
    </main>
  `;
}

function renderTableView(theme) {
  const banner = st.lastBanner;
  const soundOn = isSoundEnabled();
  const hapticsOn = isHapticsEnabled();

  let powerActionBtn = '';
  if (banner?.powerUnlocked === 'PEEK') {
    powerActionBtn = '<button type="button" class="btn btn-small btn-primary" data-action="box-open-peek">Beleid spieken (3)</button>';
  } else if (banner?.powerUnlocked === 'INVESTIGATE') {
    powerActionBtn = st.useRoles
      ? '<button type="button" class="btn btn-small btn-primary" data-action="box-open-tools">Onderzoek speler</button>'
      : '<span class="tiny"><em>Bekijk iemands partijkaart buiten de app.</em></span>';
  } else if (banner?.powerUnlocked === 'EXECUTION') {
    powerActionBtn = st.useRoles
      ? '<button type="button" class="btn btn-small btn-danger" data-action="box-open-tools">Executie controleren</button>'
      : '<span class="tiny"><em>Kies samen wie uitgeschakeld wordt.</em></span>';
  } else if (banner?.powerUnlocked === 'SPECIAL_ELECTION') {
    powerActionBtn = '<span class="tiny"><em>De President wijst eenmalig de volgende President aan.</em></span>';
  }

  return `
    <main class="screen box-screen">
      ${renderTopBar({ showTimer: true, showUndo: true })}
      ${renderTimerWidget({ compact: true })}

      ${
        st.reshuffledNotice
          ? `
        <div class="rule-banner info box-reshuffle-banner">
          <div class="row-between" style="gap:0.4rem;">
            <strong>Trekstapel opnieuw geschud (&lt; 3 kaarten over)</strong>
            <button type="button" class="btn btn-icon btn-ghost" style="min-height:28px;min-width:28px;" data-action="box-dismiss-reshuffle" aria-label="Sluit melding">×</button>
          </div>
          ${renderInlineHelp('RESHUFFLE', theme, 'Hoe werkt dit?')}
        </div>
      `
          : ''
      }

      ${
        banner
          ? `
        <section class="card stack" style="padding:0.75rem 0.85rem;">
          <div class="row-between" style="flex-wrap:nowrap;align-items:flex-start;gap:0.45rem;">
            <span class="stamp stamp-slam ${escapeHtml(banner.stampClass)}" style="font-size:clamp(0.84rem,3.6vw,1.02rem);">${escapeHtml(banner.stamp)}</span>
            <button type="button" class="btn btn-icon btn-ghost" style="flex-shrink:0;" data-action="box-dismiss-banner" aria-label="Sluit melding">×</button>
          </div>
          <p class="small" style="margin:0;">${escapeHtml(banner.text)}</p>
          ${powerActionBtn ? `<div class="row row-wrap">${powerActionBtn}</div>` : ''}
          ${banner.helpKey ? renderInlineHelp(banner.helpKey, theme, 'Uitleg bij deze gebeurtenis') : ''}
        </section>
      `
          : ''
      }

      ${
        st.enactedB >= 3
          ? `<div class="rule-banner danger">
              <strong>Gevaarzone:</strong> wordt ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')} nu als Kanselier gekozen, dan winnen de ${escapeHtml(teamPlural(theme, 'TEAM_B'))} direct!
              ${renderInlineHelp('DANGER_ZONE', theme, 'Meer uitleg')}
            </div>`
          : ''
      }

      ${
        st.enactedB >= 5
          ? `<div class="rule-banner info">
              <strong>Vetorecht actief:</strong> de Kanselier mag nu eenmalig per wetgeving voorstellen beide kaarten af te leggen.
              ${renderInlineHelp('VETO_UNLOCKED', theme, 'Hoe werkt Veto?')}
            </div>`
          : ''
      }

      ${
        st.electionTracker === 2
          ? `<div class="rule-banner danger">
              <strong>Chaos nabij:</strong> bij nog 1 afgewezen stemming (of goedgekeurd veto) wordt de bovenste kaart open gespeeld.
              ${renderInlineHelp('CHAOS', theme, 'Wat doet Chaos?')}
            </div>`
          : ''
      }

      ${renderBoxBoards(theme)}

      ${(() => {
        const boardHasPeek = Object.values(getBoardPowers()).includes('PEEK');
        if (boardHasPeek) {
          return `
            <div class="btn-grid-2">
              <button type="button" class="btn btn-small btn-ghost box-table-sec" data-action="box-open-peek">Beleid spieken (3)</button>
              ${
                st.useRoles
                  ? '<button type="button" class="btn btn-small btn-ghost box-table-sec" data-action="box-open-tools">Rollen &amp; machten</button>'
                  : '<button type="button" class="btn btn-small btn-ghost box-table-sec" data-action="open-cheatsheet">Spiekbriefje</button>'
              }
            </div>
          `;
        }
        return st.useRoles
          ? `
            <div class="btn-grid-2">
              <button type="button" class="btn btn-small btn-ghost box-table-sec" data-action="box-open-tools">Rollen &amp; machten</button>
              <button type="button" class="btn btn-small btn-ghost box-table-sec" data-action="open-cheatsheet">Spiekbriefje</button>
            </div>
          `
          : '<button type="button" class="btn btn-small btn-ghost box-table-sec btn-full" data-action="open-cheatsheet">Spiekbriefje spelregels</button>';
      })()}

      <section class="card" style="padding:0.7rem 0.9rem;">
        <details class="collapsible" id="box-settings-details">
          <summary>Instellingen, opties &amp; einde spel</summary>
          <div class="stack" style="margin-top:0.65rem;">
            <div class="box-settings-row">
              <button type="button" class="btn btn-small ${soundOn ? 'btn-primary' : 'btn-ghost'}" data-action="toggle-sound">
                Geluid: ${soundOn ? 'Aan' : 'Uit'}
              </button>
              <button type="button" class="btn btn-small ${hapticsOn ? 'btn-primary' : 'btn-ghost'}" data-action="toggle-haptics">
                Trillen: ${hapticsOn ? 'Aan' : 'Uit'}
              </button>
            </div>
            ${
              Object.values(getBoardPowers()).includes('PEEK')
                ? ''
                : '<button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-open-peek">Extra: Beleid spieken (3 kaarten)</button>'
            }
            <div class="deco-divider">Einde spel</div>
            <button type="button" class="btn btn-small btn-danger btn-full" data-action="box-hitler-win-ask">
              ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')} verkozen → ${escapeHtml(teamPlural(theme, 'TEAM_B'))} winnen
            </button>
            ${
              st.undo
                ? `<button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-undo-ask">↶ Ongedaan maken (${escapeHtml(st.undo.label)})</button>`
                : ''
            }
            <button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-reset-ask">
              Nieuwe pot starten (alles wissen)
            </button>
          </div>
        </details>
      </section>

      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>

      <div class="box-bottom-dock">
        <div class="box-bottom-dock-inner">
          <div class="box-dock-counts" aria-label="Stapeltellers">
            <span><strong>${st.drawPile.length}</strong> Trek</span>
            <span><strong>${st.discardPile.length}</strong> Afleg</span>
          </div>
          <button type="button" class="btn btn-primary box-dock-cta" data-action="box-draw-3">
            Trek 3 kaarten
          </button>
        </div>
      </div>
    </main>
  `;
}

function renderPresHandoverView(theme) {
  const silence = theme?.contextualRules?.legislativeSilence || 'Stilteregel: President en Kanselier mogen niet praten of gebaren totdat er een wet op tafel ligt.';
  return `
    <main class="screen center-screen">
      ${renderTopBar({ showTimer: true, showUndo: true })}
      ${renderTimerWidget({ compact: true })}
      <section class="card card-gold stack">
        <span class="dossier-tag">${artTokenIcon('president')} President · 3 kaarten</span>
        <h2 style="margin:0;">Geef aan de President</h2>
        <div class="rule-banner info">${escapeHtml(silence)}</div>
        <p class="small muted" style="margin:0;">De 3 beleidskaarten liggen klaar. Tik pas op <strong>Toon</strong> als alleen de President meekijkt.</p>
        ${renderRevealGate({
          stamp: 'Alleen voor de President',
          title: '3 kaarten liggen klaar',
          confirmText: 'Weet je zeker dat jij de President bent en niemand anders meekijkt?',
          openLabel: 'Toon 3 kaarten',
          confirmAction: 'box-pres-open',
          sealVariant: 'wax',
          hint: 'Op vertrouwen: bevestig voordat de kaarten open gaan',
        })}
        <button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-pres-cancel-draw">
          Per ongeluk getikt? Leg kaarten terug bovenop
        </button>
      </section>
    </main>
  `;
}

function renderPresPickView(theme) {
  const silence = theme?.contextualRules?.legislativeSilence || '';
  return `
    <main class="screen center-screen">
      ${renderTopBar({ showTimer: true, showUndo: true })}
      <section class="card card-gold stack">
        <div class="row-between">
          <span class="dossier-tag" style="margin:0;">${artTokenIcon('president')} President · 3 kaarten</span>
          <button type="button" class="btn btn-small btn-ghost" data-action="box-toggle-hide">${st.cardsHidden ? 'Toon' : 'Verberg'}</button>
        </div>
        <h2 style="margin:0;">Leg 1 kaart in het geheim af</h2>
        <p class="small muted" style="margin:0;">De andere 2 decreten gaan door naar de Kanselier (via een gesloten tussenscherm).</p>
        ${silence ? `<div class="rule-banner info">${escapeHtml(silence)}</div>` : ''}

        ${
          st.cardsHidden
            ? '<div class="card-back-hand"><div class="card-back-tall"></div><div class="card-back-tall"></div><div class="card-back-tall"></div></div>'
            : `<div class="policy-grid-3">
                ${st.hand
                  .map((c, idx) =>
                    renderDecreeCard({
                      teamKey: c,
                      idx,
                      selected: st.selectedCardIdx === idx,
                      theme,
                    })
                  )
                  .join('')}
              </div>`
        }

        <button
          type="button"
          class="btn btn-danger btn-full"
          data-action="box-pres-discard"
          ${!st.cardsHidden && st.selectedCardIdx !== null ? '' : 'disabled'}
        >
          ${
            st.selectedCardIdx !== null && !st.cardsHidden
              ? `Leg ${escapeHtml(policyLabel(theme, st.hand[st.selectedCardIdx]))} af & geef door`
              : 'Tik een kaart aan'
          }
        </button>
      </section>
    </main>
  `;
}

function renderChancHandoverView(theme) {
  const silence = theme?.contextualRules?.legislativeSilence || 'Stilteregel: President en Kanselier mogen niet praten of gebaren totdat er een wet op tafel ligt.';
  return `
    <main class="screen center-screen">
      ${renderTopBar({ showTimer: true, showUndo: true })}
      ${renderTimerWidget({ compact: true })}
      <section class="card card-gold stack">
        <div class="deco-divider">Gesloten overdracht</div>
        <h2 class="center" style="margin:0;">Geef aan de Kanselier</h2>
        <div class="rule-banner info">${escapeHtml(silence)}</div>
        ${renderRevealGate({
          stamp: 'Alleen voor de Kanselier',
          title: '2 kaarten liggen klaar',
          confirmText: 'Weet je zeker dat jij de Kanselier bent en niemand anders meekijkt?',
          openLabel: 'Kanselier: toon 2 kaarten',
          confirmAction: 'box-chanc-open',
          sealVariant: 'wax',
          hint: st.vetoRejectedThisHand
            ? 'Veto geweigerd — de Kanselier moet nu alsnog 1 wet kiezen.'
            : 'De President heeft 1 kaart in het geheim afgelegd.',
        })}
      </section>
    </main>
  `;
}

function renderChancPickView(theme) {
  const canVeto = st.enactedB >= 5 && !st.vetoRejectedThisHand;
  const silence = theme?.contextualRules?.legislativeSilence || '';
  return `
    <main class="screen center-screen">
      ${renderTopBar({ showTimer: true, showUndo: true })}
      <section class="card card-gold stack">
        <div class="row-between">
          <span class="dossier-tag" style="margin:0;">${artTokenIcon('chancellor')} Kanselier · 2 kaarten</span>
          <button type="button" class="btn btn-small btn-ghost" data-action="box-toggle-hide">${st.cardsHidden ? 'Toon' : 'Verberg'}</button>
        </div>
        <h2 style="margin:0;">Kies 1 wet om door te voeren</h2>
        <p class="small muted" style="margin:0;">De andere kaart gaat in het geheim op de aflegstapel.</p>
        ${silence ? `<div class="rule-banner info">${escapeHtml(silence)}</div>` : ''}

        ${
          st.cardsHidden
            ? '<div class="card-back-hand"><div class="card-back-tall"></div><div class="card-back-tall"></div></div>'
            : `<div class="policy-grid-2">
                ${st.hand
                  .map((c, idx) =>
                    renderDecreeCard({
                      teamKey: c,
                      idx,
                      selected: st.selectedCardIdx === idx,
                      theme,
                    })
                  )
                  .join('')}
              </div>`
        }

        <button
          type="button"
          class="btn btn-primary btn-full"
          data-action="box-chanc-enact"
          ${!st.cardsHidden && st.selectedCardIdx !== null ? '' : 'disabled'}
        >
          ${
            st.selectedCardIdx !== null && !st.cardsHidden
              ? `Voer ${escapeHtml(policyLabel(theme, st.hand[st.selectedCardIdx]))} uit`
              : 'Tik een kaart aan'
          }
        </button>

        ${
          canVeto
            ? '<button type="button" class="btn btn-ghost btn-full" data-action="box-request-veto-ask">Veto aanvragen (terug naar President)</button>'
            : ''
        }
      </section>
    </main>
  `;
}

function renderVetoCheckView(theme) {
  return `
    <main class="screen center-screen">
      ${renderTopBar({ showTimer: true, showUndo: true })}
      <section class="card card-warn stack center">
        <div class="deco-divider">Vetorecht</div>
        <div><span class="stamp stamp-gold stamp-slam">Veto aangevraagd</span></div>
        <p class="small" style="margin:0;">Geef de telefoon terug aan de <strong>President</strong>. Gaat de President akkoord? Dan gaan beide kaarten op de aflegstapel en gaat de Election Tracker +1.</p>
        ${renderInlineHelp('VETO_UNLOCKED', theme, 'Hoe werkt het vetorecht?')}
        <div class="btn-grid-2">
          <button type="button" class="btn btn-danger" data-action="box-veto-approve-ask">Akkoord (Veto)</button>
          <button type="button" class="btn btn-primary" data-action="box-veto-reject-ask">Weiger veto</button>
        </div>
      </section>
    </main>
  `;
}

function renderPeekOverlay(theme) {
  const top3 = st.drawPile.slice(0, 3);
  return `
    <main class="screen center-screen">
      ${renderTopBar({ showTimer: false, showUndo: false })}
      <section class="card card-team-b stack">
        <span class="dossier-tag is-team-b">Alleen voor de President</span>
        <div class="power-header">
          <div class="power-medallion">${artPowerIcon('PEEK', 'power-svg')}</div>
          <h2 style="margin:0;">Beleid spieken</h2>
        </div>
        ${renderInlineHelp('PEEK', theme, 'Uitleg: Beleid spieken')}
        ${
          st.revealed
            ? `
          <div class="tiny muted" style="font-weight:700;text-transform:uppercase;">Volgende 3 kaarten (boven → onder)</div>
          <div class="policy-grid-3">
            ${top3
              .map((c, i) =>
                renderDecreeCard({
                  teamKey: c,
                  staticCard: true,
                  orderLabel: `${i + 1}e`,
                  theme,
                })
              )
              .join('')}
          </div>
          <button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-reveal-hide">Verberg kaarten</button>
          <button type="button" class="btn btn-primary btn-full" data-action="box-to-table">Klaar &amp; terug naar bord</button>
        `
            : `
          <p class="small muted" style="margin:0;">Bekijk de bovenste 3 kaarten van de trekstapel in volgorde. De volgorde verandert niet.</p>
          ${renderRevealGate({
            stamp: 'Geheime inzage',
            title: 'Bovenste 3 kaarten',
            confirmText: 'Weet je zeker dat jij de President bent en niemand anders meekijkt?',
            openLabel: 'Toon bovenste 3 kaarten',
            sealVariant: 'gold',
          })}
          <button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-to-table">Terug naar bord</button>
        `
        }
      </section>
    </main>
  `;
}

function renderChaosConfirmView(theme) {
  return `
    <main class="screen center-screen">
      ${renderTopBar({ showTimer: false, showUndo: true })}
      <section class="card card-danger stack center">
        <div class="deco-divider">Election Tracker: 3 / 3</div>
        <div><span class="stamp stamp-reject stamp-slam">Chaos!</span></div>
        <p class="small" style="margin:0;">${escapeHtml(getEventHelp('CHAOS', theme).body)}</p>
        <button type="button" class="btn btn-danger btn-full" data-action="box-chaos-enact">Leg bovenste kaart open op tafel</button>
        <button type="button" class="btn btn-ghost btn-full" data-action="box-to-table">Annuleer</button>
      </section>
    </main>
  `;
}

function renderToolsView(theme) {
  const playerButtons = st.players
    .map((p, idx) => {
      const sel = st.selectedPlayerIdx === idx ? 'is-selected' : '';
      const flags = [];
      if (p.investigated) flags.push('<span class="badge badge-b">Onderzocht</span>');
      if (!p.alive) flags.push('<span class="badge badge-muted">Dood</span>');
      return `
        <button type="button" class="choice-btn ${sel}" data-action="box-select-player" data-idx="${idx}">
          <span>${escapeHtml(p.name)}</span>
          <span class="row" style="gap:0.25rem;">${flags.join('')}</span>
        </button>
      `;
    })
    .join('');

  const sel = st.selectedPlayerIdx !== null ? st.players[st.selectedPlayerIdx] : null;

  return `
    <main class="screen">
      ${renderTopBar({ showTimer: false, showUndo: true })}
      <section class="card card-gold stack">
        <span class="dossier-tag">Rollen &amp; machten</span>
        <h2 style="margin:0;">Kies een speler</h2>
        <div class="choice-list">${playerButtons}</div>

        <div class="stack" style="gap:0.45rem;">
          <button
            type="button"
            class="btn btn-team-a btn-full"
            data-action="box-investigate-ask"
            ${sel && sel.alive && !sel.investigated ? '' : 'disabled'}
          >
            ${sel ? `Onderzoek partijkaart: ${escapeHtml(sel.name)}` : 'Onderzoek partijkaart'}
          </button>

          <button
            type="button"
            class="btn btn-danger btn-full"
            data-action="box-execute-ask"
            ${sel && sel.alive ? '' : 'disabled'}
          >
            ${sel ? `Executeer ${escapeHtml(sel.name)} (checkt ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')})` : 'Executeer speler'}
          </button>

          <button
            type="button"
            class="btn btn-small btn-ghost btn-full"
            data-action="box-peek-own-role"
            ${sel ? '' : 'disabled'}
          >
            ${sel ? `Rol vergeten? Toon dossier van ${escapeHtml(sel.name)}` : 'Eigen rol opnieuw bekijken'}
          </button>
        </div>

        ${renderInlineHelp('EXECUTION', theme, 'Wat gebeurt er bij executie?')}
        ${renderInlineHelp('INVESTIGATE', theme, 'Wat toont onderzoeken?')}

        <div class="deco-divider">Of</div>
        <button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-reveal-all-ask">
          Beëindig spel &amp; toon alle rollen
        </button>
      </section>
      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
    </main>
  `;
}

function renderInvestResultView(theme, showFullRole = false) {
  const player = st.players[st.investTargetIdx];
  if (!player) return renderTableView(theme);
  const cfg = getRoleConfig(st.playerCount);
  let extra = '';
  if (showFullRole) {
    let allies = [];
    if (player.role === 'ROLE_B') {
      allies = st.players.filter((p) => p.id !== player.id && p.party === 'TEAM_B');
    } else if (player.role === 'LEADER' && cfg.knows) {
      allies = st.players.filter((p) => p.id !== player.id && p.role === 'ROLE_B');
    }
    if (allies.length > 0) {
      extra = `<div class="tiny" style="margin-top:0.5rem;">${allies.map((a) => `${escapeHtml(a.name)} (${escapeHtml(roleName(theme, a.role))})`).join(' · ')}</div>`;
    }
  }

  const partyCls = player.party === 'TEAM_A' ? 'reveal-team-a' : 'reveal-team-b';
  return `
    <main class="screen center-screen">
      ${renderTopBar({ showTimer: false, showUndo: !showFullRole })}
      <section class="card card-team-b stack">
        <span class="dossier-tag is-team-b">${showFullRole ? 'Eigen dossier' : 'Privé-inspectie'}</span>
        <h2 style="margin:0;">${showFullRole ? escapeHtml(player.name) : `Partijkaart: ${escapeHtml(player.name)}`}</h2>
        ${
          st.revealed
            ? `
          <div class="revealed-sheet ${partyCls}">
            <div class="secret-sheet">
              ${artPolicyEmblem(player.party, 'secret-watermark')}
              <div class="secret-sheet-body">
                <div class="secret-kicker">${showFullRole ? 'Geheime rol' : 'Partijkaart'}</div>
                <div class="secret-role-title">${escapeHtml(showFullRole ? roleName(theme, player.role) : teamName(theme, player.party))}</div>
                ${showFullRole ? extra : `<div class="tiny" style="opacity:0.9;">${escapeHtml(theme?.contextualRules?.partyCardHint || '')}</div>`}
              </div>
            </div>
          </div>
          <button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-reveal-hide">Verberg</button>
          <button type="button" class="btn btn-primary btn-full" data-action="box-to-table">Klaar &amp; terug naar bord</button>
        `
            : `
          ${renderRevealGate({
            stamp: 'Alleen voor jou',
            title: `Dossier: ${player.name}`,
            confirmText: showFullRole
              ? `Weet je zeker dat jij ${player.name} bent en niemand anders meekijkt?`
              : `Weet je zeker dat alleen de President nu kijkt naar de partijkaart van ${player.name}?`,
            openLabel: showFullRole ? 'Toon mijn rol' : 'Toon partijkaart',
            sealVariant: showFullRole ? 'wax' : 'gold',
            hint: showFullRole ? 'Toont jouw rol & eventuele teamgenoten' : 'Toont alleen Liberaal of Fascist',
          })}
          <button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-to-table">Terug naar bord</button>
        `
        }
      </section>
    </main>
  `;
}

function renderExecResultView(theme) {
  const player = st.players[st.execTargetIdx];
  const help = getEventHelp('EXECUTION_NON_LEADER', theme);
  return `
    <main class="screen center-screen">
      ${renderTopBar({ showTimer: false, showUndo: true })}
      <section class="card card-danger stack center">
        <div class="deco-divider">Executie voltooid</div>
        <h2 style="margin:0;">${escapeHtml(player?.name || 'Speler')} is uitgeschakeld</h2>
        <span class="stamp stamp-gold stamp-slam">Geen ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')}</span>
        <p class="small" style="margin:0;">${escapeHtml(help.body)}</p>
        <button type="button" class="btn btn-primary btn-full" data-action="box-to-table">Terug naar bord</button>
      </section>
    </main>
  `;
}

function renderGameOverView(theme) {
  const winner = st.winner || 'TEAM_B';
  const reasonMap = {
    FIVE_LIBERAL: `${WIN_POLICIES.TEAM_A} ${policyPlural(theme, 'TEAM_A').toLowerCase()} zijn aangenomen.`,
    SIX_FASCIST: `${WIN_POLICIES.TEAM_B} ${policyPlural(theme, 'TEAM_B').toLowerCase()} zijn aangenomen.`,
    LEADER_EXECUTED: `${theme?.roles?.LEADER?.name || 'Hitler'} is geëxecuteerd!`,
    LEADER_ELECTED: `${theme?.roles?.LEADER?.name || 'Hitler'} is verkozen in de gevaarzone.`,
    MANUAL_REVEAL: 'Het spel is beëindigd.',
  };

  return `
    <main class="screen">
      ${renderTopBar({ showTimer: false, showUndo: true })}
      <section class="news-sheet stack" style="gap:0.9rem;">
        <header class="news-masthead">
          <div class="news-kicker-row">
            <span>Tafel-modus</span>
            <span>Eindstand: ${st.enactedA}L – ${st.enactedB}F</span>
          </div>
          <h2 class="news-paper-title">Extra Editie</h2>
        </header>

        <div class="center stack" style="gap:0.5rem;">
          ${
            st.winReason !== 'MANUAL_REVEAL'
              ? `<div><span class="stamp stamp-xl stamp-slam ${winner === 'TEAM_A' ? 'stamp-team-a' : 'stamp-team-b'}">${escapeHtml(teamPlural(theme, winner))} winnen!</span></div>`
              : ''
          }
          <h3 class="news-headline">${escapeHtml(reasonMap[st.winReason] || 'Spel afgelopen.')}</h3>
        </div>

        ${
          st.useRoles && st.players.length > 0
            ? `
          <section class="stack" style="gap:0.5rem;">
            <h3 class="news-section-head">Ontmaskerde rollen</h3>
            <ul class="recap-roles-grid">
              ${st.players
                .map((p) => {
                  const cls = p.party === 'TEAM_A' ? 'badge-a' : 'badge-b';
                  const emblemCls = p.party === 'TEAM_A' ? 'is-a' : 'is-b';
                  return `
                    <li class="recap-role-item ${p.alive ? '' : 'is-dead'}">
                      ${artPolicyEmblem(p.party, `recap-role-emblem ${emblemCls}`)}
                      <div style="flex:1;min-width:0;">
                        <div class="row-between" style="gap:0.3rem;flex-wrap:wrap;">
                          <strong>${escapeHtml(p.name)}${!p.alive ? ` ${artTokenIcon('dead')}` : ''}</strong>
                          <span class="badge ${cls}">${escapeHtml(roleName(theme, p.role))}</span>
                        </div>
                      </div>
                    </li>
                  `;
                })
                .join('')}
            </ul>
          </section>
        `
            : ''
        }

        <div class="stack" style="gap:0.45rem;">
          ${
            st.undo
              ? '<button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-undo-ask">↶ Per ongeluk? Maak laatste actie ongedaan</button>'
              : ''
          }
          <button type="button" class="btn btn-primary btn-full" data-action="box-reset-now">Nieuwe pot starten</button>
        </div>
      </section>
    </main>
  `;
}

export function renderBoxView({ theme }) {
  let body = '';
  if (st.phase === 'SETUP') body = renderSetupView(theme);
  else if (st.phase === 'ROLE_SETUP') body = renderRoleSetupView(theme);
  else if (st.phase === 'ROLE_HANDOVER') body = renderRoleHandoverView(theme);
  else if (st.phase === 'TABLE') body = renderTableView(theme);
  else if (st.phase === 'PRES_HANDOVER') body = renderPresHandoverView(theme);
  else if (st.phase === 'PRES_PICK') body = renderPresPickView(theme);
  else if (st.phase === 'CHANC_HANDOVER') body = renderChancHandoverView(theme);
  else if (st.phase === 'CHANC_PICK') body = renderChancPickView(theme);
  else if (st.phase === 'VETO_PRES_CHECK') body = renderVetoCheckView(theme);
  else if (st.phase === 'PEEK_OVERLAY') body = renderPeekOverlay(theme);
  else if (st.phase === 'CHAOS_CONFIRM') body = renderChaosConfirmView(theme);
  else if (st.phase === 'TOOLS') body = renderToolsView(theme);
  else if (st.phase === 'INVEST_RESULT') body = renderInvestResultView(theme, false);
  else if (st.phase === 'OWN_ROLE_RESULT') body = renderInvestResultView(theme, true);
  else if (st.phase === 'EXEC_RESULT') body = renderExecResultView(theme);
  else if (st.phase === 'GAME_OVER') body = renderGameOverView(theme);
  else body = renderTableView(theme);

  return `${body}${renderConfirmModal()}`;
}

function executeConfirmedAction(spec, { showToast, requestRender }) {
  if (!spec) return;

  if (spec.kind === 'undo') {
    if (!st.undo?.snapshot) return;
    st = {
      ...st.undo.snapshot,
      undo: null,
      confirmAction: null,
      revealed: false,
      cardsHidden: true,
    };
    saveBoxState();
    triggerFeedback('undo', 'tap');
    showToast('Laatste actie ongedaan gemaakt.', 'info');
    requestRender();
    return;
  }

  if (spec.kind === 'reset') {
    resetBoxState();
    showToast('Nieuwe pot klaargezet.', 'success');
    requestRender();
    return;
  }

  if (spec.kind === 'hitler-win') {
    saveUndo('Spel beëindigd', 'TABLE');
    st.winner = 'TEAM_B';
    st.winReason = 'LEADER_ELECTED';
    st.phase = 'GAME_OVER';
    saveBoxState();
    triggerFeedback('game_over_b', 'game_over');
    requestRender();
    return;
  }

  if (spec.kind === 'reveal-all') {
    saveUndo('Spel beëindigd', 'TOOLS');
    st.winner = 'TEAM_B';
    st.winReason = 'MANUAL_REVEAL';
    st.phase = 'GAME_OVER';
    saveBoxState();
    triggerFeedback('tap', 'tap');
    requestRender();
    return;
  }

  if (spec.kind === 'request-veto') {
    saveUndo('Veto aangevraagd', 'CHANC_HANDOVER');
    st.selectedCardIdx = null;
    st.phase = 'VETO_PRES_CHECK';
    saveBoxState();
    vibrate('tap');
    requestRender();
    return;
  }

  if (spec.kind === 'veto-approve') {
    saveUndo('Veto goedgekeurd', 'VETO_PRES_CHECK');
    st.discardPile.push(...st.hand);
    st.hand = [];
    st.vetoRejectedThisHand = false;
    st.reshuffledNotice = false;
    st.electionTracker += 1;
    if (st.electionTracker >= 3) {
      runChaosPolicy('Veto goedgekeurd → 3e afwijzing! ');
    } else {
      ensureDrawPile();
      st.phase = 'TABLE';
      st.lastBanner = {
        stamp: 'Veto',
        stampClass: 'stamp-gold',
        text: `Beide kaarten weggelegd. Election Tracker staat nu op ${st.electionTracker}/3.`,
        powerUnlocked: null,
        helpKey: 'VETO_UNLOCKED',
      };
      triggerFeedback('vote_fail', 'tap');
    }
    saveBoxState();
    requestRender();
    return;
  }

  if (spec.kind === 'veto-reject') {
    saveUndo('Veto geweigerd', 'VETO_PRES_CHECK');
    st.vetoRejectedThisHand = true;
    st.phase = 'CHANC_HANDOVER';
    saveBoxState();
    vibrate('tap');
    requestRender();
    return;
  }

  if (spec.kind === 'investigate') {
    const p = st.players[spec.targetIdx];
    if (!p || !p.alive || p.investigated) return;
    saveUndo('Speler onderzocht', 'TOOLS');
    p.investigated = true;
    st.investTargetIdx = spec.targetIdx;
    st.revealed = false;
    st.phase = 'INVEST_RESULT';
    saveBoxState();
    vibrate('tap');
    requestRender();
    return;
  }

  if (spec.kind === 'execute') {
    const p = st.players[spec.targetIdx];
    if (!p || !p.alive) return;
    saveUndo('Executie uitgevoerd', 'TOOLS');
    p.alive = false;
    st.execTargetIdx = spec.targetIdx;
    if (p.role === 'LEADER') {
      st.winner = 'TEAM_A';
      st.winReason = 'LEADER_EXECUTED';
      st.phase = 'GAME_OVER';
      triggerFeedback('game_over_a', 'game_over');
    } else {
      st.phase = 'EXEC_RESULT';
      triggerFeedback('policy_b', 'policy_b');
    }
    saveBoxState();
    requestRender();
  }
}

export function handleBoxClick(action, btn, { showToast, requestRender, onExit, theme = null }) {
  if (action === 'box-exit') {
    onExit();
    return;
  }

  if (action === 'box-confirm-no') {
    st.confirmAction = null;
    requestRender();
    return;
  }

  if (action === 'box-confirm-yes') {
    const spec = st.confirmAction;
    st.confirmAction = null;
    executeConfirmedAction(spec, { showToast, requestRender });
    return;
  }

  if (action === 'box-undo-ask') {
    if (!st.undo) return;
    openConfirm({
      kind: 'undo',
      title: 'Laatste actie ongedaan maken?',
      text: `Terugdraaien: "${st.undo.label}".`,
      note: 'Kaarten en rollen blijven na het terugzetten verborgen. Iets wat iemand al gezien heeft kan natuurlijk niet uit iemands geheugen gewist worden.',
      confirmLabel: 'Ja, draai terug',
    });
    requestRender();
    return;
  }

  if (action === 'box-set-board') {
    const b = btn.dataset.board;
    if (BOARD_POWERS[b]) st.boardType = b;
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-start-deck-only') {
    resetLocalTimer();
    st = {
      ...defaultState(),
      boardType: st.boardType,
      useRoles: false,
      phase: 'TABLE',
    };
    saveBoxState();
    vibrate('tap');
    requestRender();
    return;
  }

  if (action === 'box-open-role-setup') {
    st.phase = 'ROLE_SETUP';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-set-count') {
    syncDraftNames();
    const n = Number.parseInt(btn.dataset.count, 10);
    if (n >= 5 && n <= 10) {
      st.playerCount = n;
      st.boardType = getRoleConfig(n).board;
      saveBoxState();
      requestRender();
    }
    return;
  }

  if (action === 'box-deal-roles') {
    syncDraftNames();
    const names = Array.from({ length: st.playerCount }, (_, i) => {
      const val = String(st.draftNames[i] ?? '').trim();
      return val.slice(0, 24) || `Speler ${i + 1}`;
    });
    const cfg = getRoleConfig(st.playerCount);
    resetLocalTimer();
    st = {
      ...defaultState(),
      boardType: cfg.board,
      playerCount: st.playerCount,
      draftNames: [...st.draftNames],
      useRoles: true,
      players: dealRoles(st.playerCount, names),
      roleCursor: 0,
      phase: 'ROLE_HANDOVER',
    };
    saveBoxState();
    vibrate('tap');
    requestRender();
    return;
  }

  if (action === 'box-reveal-ask') {
    st.confirmAction = {
      kind: 'reveal-gate',
      confirmAction: btn.dataset.confirmAction || 'box-reveal-confirm',
    };
    requestRender();
    return;
  }

  if (action === 'box-reveal-confirm') {
    st.confirmAction = null;
    st.revealed = true;
    vibrate('tap');
    requestRender();
    return;
  }

  if (action === 'box-reveal-hide') {
    st.confirmAction = null;
    st.revealed = false;
    requestRender();
    return;
  }

  if (action === 'box-role-next') {
    st.revealed = false;
    st.confirmAction = null;
    if (st.roleCursor < st.players.length - 1) {
      st.roleCursor += 1;
    } else {
      st.phase = 'TABLE';
    }
    saveBoxState();
    vibrate('tap');
    requestRender();
    return;
  }

  if (action === 'box-draw-3') {
    if (st.phase !== 'TABLE') return;
    saveUndo('3 kaarten getrokken', 'TABLE');
    if (st.drawPile.length < 3) ensureDrawPile();
    st.hand = st.drawPile.splice(0, 3);
    st.cardsHidden = true;
    st.confirmAction = null;
    st.revealed = false;
    st.selectedCardIdx = null;
    st.vetoRejectedThisHand = false;
    st.lastBanner = null;
    st.phase = 'PRES_HANDOVER';
    saveBoxState();
    vibrate('tap');
    requestRender();
    return;
  }

  if (action === 'box-pres-open') {
    st.confirmAction = null;
    st.cardsHidden = false;
    st.phase = 'PRES_PICK';
    saveBoxState();
    vibrate('tap');
    requestRender();
    return;
  }

  if (action === 'box-pres-cancel-draw') {
    if (st.phase === 'PRES_HANDOVER' && st.hand.length === 3) {
      if (st.undo?.snapshot && st.undo.label === '3 kaarten getrokken') {
        st = {
          ...st.undo.snapshot,
          undo: null,
          confirmAction: null,
          revealed: false,
          cardsHidden: true,
        };
      } else {
        st.drawPile.unshift(...st.hand);
        st.hand = [];
        st.confirmAction = null;
        st.undo = null;
        st.phase = 'TABLE';
      }
      saveBoxState();
      requestRender();
    }
    return;
  }

  if (action === 'box-toggle-hide') {
    st.cardsHidden = !st.cardsHidden;
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-select-card') {
    st.selectedCardIdx = Number.parseInt(btn.dataset.idx, 10);
    vibrate('tap');
    requestRender();
    return;
  }

  if (action === 'box-pres-discard') {
    if (st.phase !== 'PRES_PICK' || st.selectedCardIdx === null || st.hand.length !== 3) return;
    saveUndo('President legde 1 kaart af', 'PRES_HANDOVER');
    const [discarded] = st.hand.splice(st.selectedCardIdx, 1);
    st.discardPile.push(discarded);
    st.selectedCardIdx = null;
    st.cardsHidden = true;
    st.confirmAction = null;
    st.revealed = false;
    st.phase = 'CHANC_HANDOVER';
    saveBoxState();
    vibrate('tap');
    requestRender();
    return;
  }

  if (action === 'box-chanc-open') {
    st.confirmAction = null;
    st.selectedCardIdx = null;
    st.cardsHidden = false;
    st.phase = 'CHANC_PICK';
    saveBoxState();
    vibrate('tap');
    requestRender();
    return;
  }

  if (action === 'box-chanc-enact') {
    if (st.phase !== 'CHANC_PICK' || st.selectedCardIdx === null || st.hand.length !== 2) return;
    saveUndo('Wet op bord gelegd', 'CHANC_HANDOVER');
    const [enacted] = st.hand.splice(st.selectedCardIdx, 1);
    st.discardPile.push(st.hand[0]);
    st.hand = [];
    st.selectedCardIdx = null;
    st.vetoRejectedThisHand = false;
    st.electionTracker = 0;
    st.reshuffledNotice = false;

    let powerUnlocked = null;
    if (enacted === 'TEAM_A') {
      st.enactedA += 1;
    } else {
      st.enactedB += 1;
      powerUnlocked = getBoardPowers()[st.enactedB] || null;
    }

    const won = checkPolicyWin();
    if (!won) {
      ensureDrawPile();
      st.phase = 'TABLE';
    }

    const vetoJustUnlocked = !won && enacted === 'TEAM_B' && st.enactedB === 5;
    st.lastBanner = {
      stamp: enacted === 'TEAM_A' ? 'Liberale wet' : 'Fascistische wet',
      stampClass: enacted === 'TEAM_A' ? 'stamp-team-a' : 'stamp-team-b',
      text: `${enacted === 'TEAM_A' ? 'Liberaal' : 'Fascistisch'} decreet op tafel gelegd.${
        powerUnlocked
          ? ` Macht vrijgespeeld: ${
              powerUnlocked === 'PEEK'
                ? 'Beleid spieken'
                : powerUnlocked === 'INVESTIGATE'
                  ? 'Loyaliteit onderzoeken'
                  : powerUnlocked === 'SPECIAL_ELECTION'
                    ? 'Speciale verkiezing'
                    : 'Executie'
            }${vetoJustUnlocked ? ' + Vetorecht actief' : ''}!`
          : vetoJustUnlocked
            ? ' Vetorecht is vanaf nu actief!'
            : ''
      }`,
      powerUnlocked: won ? null : powerUnlocked,
      helpKey: won ? null : powerUnlocked,
    };

    if (won) {
      triggerFeedback(st.winner === 'TEAM_A' ? 'game_over_a' : 'game_over_b', 'game_over');
    } else {
      triggerFeedback(
        enacted === 'TEAM_A' ? 'policy_a' : 'policy_b',
        enacted === 'TEAM_A' ? 'policy_a' : 'policy_b'
      );
    }
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-request-veto-ask') {
    openConfirm({
      kind: 'request-veto',
      title: 'Veto aanvragen?',
      text: 'Wil je de President vragen om beide decreten af te leggen? Gaat de President akkoord, dan stijgt de Election Tracker met 1.',
      note: st.electionTracker === 2 ? 'Let op: bij goedkeuring volgt direct Chaos!' : null,
      confirmLabel: 'Ja, vraag veto aan',
    });
    requestRender();
    return;
  }

  if (action === 'box-veto-approve-ask') {
    openConfirm({
      kind: 'veto-approve',
      title: 'Akkoord met veto?',
      text: 'Beide kaarten gaan op de aflegstapel en de Election Tracker stijgt met 1.',
      note: st.electionTracker === 2 ? 'Let op: tracker staat op 2 — dit triggert direct Chaos!' : null,
      confirmLabel: 'Ja, keur veto goed',
      danger: true,
    });
    requestRender();
    return;
  }

  if (action === 'box-veto-reject-ask') {
    openConfirm({
      kind: 'veto-reject',
      title: 'Veto weigeren?',
      text: 'De telefoon gaat terug naar de Kanselier, die alsnog 1 van de 2 wetten moet kiezen.',
      confirmLabel: 'Ja, weiger veto',
    });
    requestRender();
    return;
  }

  if (action === 'box-tracker-dec') {
    if (st.electionTracker === 0) return;
    saveUndo('Tracker verlaagd', 'TABLE');
    st.electionTracker = Math.max(0, st.electionTracker - 1);
    saveBoxState();
    vibrate('tap');
    requestRender();
    return;
  }

  if (action === 'box-tracker-inc') {
    if (st.electionTracker >= 2) {
      st.phase = 'CHAOS_CONFIRM';
      saveBoxState();
      triggerFeedback('danger', 'danger');
      requestRender();
      return;
    }
    saveUndo('Tracker verhoogd', 'TABLE');
    st.electionTracker += 1;
    if (st.electionTracker === 2) {
      triggerFeedback('danger', 'danger');
    } else {
      triggerFeedback('vote_fail', 'tap');
    }
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-chaos-enact') {
    saveUndo('Chaos-wet gelegd', 'TABLE');
    runChaosPolicy();
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-open-peek') {
    ensureDrawPile();
    st.revealed = false;
    st.confirmAction = null;
    st.phase = 'PEEK_OVERLAY';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-open-tools') {
    st.selectedPlayerIdx = null;
    st.confirmAction = null;
    st.phase = 'TOOLS';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-select-player') {
    st.selectedPlayerIdx = Number.parseInt(btn.dataset.idx, 10);
    vibrate('tap');
    requestRender();
    return;
  }

  if (action === 'box-investigate-ask') {
    const p = st.players[st.selectedPlayerIdx];
    if (!p || !p.alive || p.investigated) return;
    openConfirm({
      kind: 'investigate',
      targetIdx: st.selectedPlayerIdx,
      title: `${p.name} onderzoeken?`,
      text: `Weet je zeker dat de President de partijkaart van ${p.name} wil bekijken?`,
      note: 'Iedere speler mag maar één keer in het hele spel onderzocht worden.',
      confirmLabel: 'Ja, onderzoek',
    });
    requestRender();
    return;
  }

  if (action === 'box-execute-ask') {
    const p = st.players[st.selectedPlayerIdx];
    if (!p || !p.alive) return;
    const leader = theme?.roles?.LEADER?.name || 'Hitler';
    const libPl = teamPlural(theme, 'TEAM_A');
    openConfirm({
      kind: 'execute',
      targetIdx: st.selectedPlayerIdx,
      title: `${p.name} executeren?`,
      text: `${p.name} wordt uitgeschakeld. De app controleert automatisch of dit ${leader} is.`,
      note: `Is het ${leader}, dan winnen de ${libPl} direct. Anders blijft de rol geheim.`,
      confirmLabel: 'Ja, executeer',
      danger: true,
    });
    requestRender();
    return;
  }

  if (action === 'box-peek-own-role') {
    const p = st.players[st.selectedPlayerIdx];
    if (!p) return;
    st.investTargetIdx = st.selectedPlayerIdx;
    st.revealed = false;
    st.confirmAction = null;
    st.phase = 'OWN_ROLE_RESULT';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-reveal-all-ask') {
    openConfirm({
      kind: 'reveal-all',
      title: 'Spel beëindigen?',
      text: 'Het spel stopt direct en alle geheime rollen worden open op tafel getoond.',
      confirmLabel: 'Ja, toon alle rollen',
      danger: true,
    });
    requestRender();
    return;
  }

  if (action === 'box-hitler-win-ask') {
    const leader = theme?.roles?.LEADER?.name || 'Hitler';
    const fasPl = teamPlural(theme, 'TEAM_B');
    const fasPolicies = policyPlural(theme, 'TEAM_B').toLowerCase();
    const belowDanger = st.enactedB < 3;
    openConfirm({
      kind: 'hitler-win',
      title: `${leader} verkozen?`,
      text: belowDanger
        ? `Let op: er liggen pas ${st.enactedB} ${fasPolicies} op tafel (officieel wint ${leader} pas vanaf 3). Wil je het spel toch beëindigen?`
        : `Weet je zeker dat ${leader} als Kanselier is verkozen met 3 of meer ${fasPolicies} op tafel?`,
      note: `De ${fasPl} winnen dan direct.`,
      confirmLabel: `Ja, ${fasPl} winnen`,
      danger: true,
    });
    requestRender();
    return;
  }

  if (action === 'box-dismiss-banner') {
    st.lastBanner = null;
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-dismiss-reshuffle') {
    st.reshuffledNotice = false;
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-to-setup') {
    syncDraftNames();
    st.phase = 'SETUP';
    st.selectedCardIdx = null;
    st.revealed = false;
    st.confirmAction = null;
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-to-table') {
    st.phase = 'TABLE';
    st.selectedCardIdx = null;
    st.revealed = false;
    st.confirmAction = null;
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-reset-ask') {
    openConfirm({
      kind: 'reset',
      title: 'Nieuwe pot starten?',
      text: 'De huidige stand, kaarten en rollen in de Tafel-modus worden gewist.',
      confirmLabel: 'Ja, wis & nieuw spel',
      danger: true,
    });
    requestRender();
    return;
  }

  if (action === 'box-reset-now') {
    resetBoxState();
    requestRender();
  }
}