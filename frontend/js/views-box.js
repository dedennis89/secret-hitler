import { artEmblemMain, artPolicyEmblem, artPowerIcon, artTokenIcon, artWaxSeal } from './art.js';
import {
  escapeHtml,
  policyLabel,
  policyShort,
  powerShort,
  powerTitle,
  roleName,
  teamName,
  teamPlural,
} from './helpers.js';

const BOX_STORAGE_KEY = 'sh_box_v1';

const BOARD_POWERS = {
  '5-6': { 3: 'PEEK', 4: 'EXECUTION', 5: 'EXECUTION' },
  '7-8': { 2: 'INVESTIGATE', 3: 'SPECIAL_ELECTION', 4: 'EXECUTION', 5: 'EXECUTION' },
  '9-10': { 1: 'INVESTIGATE', 2: 'INVESTIGATE', 3: 'SPECIAL_ELECTION', 4: 'EXECUTION', 5: 'EXECUTION' },
};

const ROLE_COUNTS = {
  5: { lib: 3, fas: 1, knows: true, board: '5-6' },
  6: { lib: 4, fas: 1, knows: true, board: '5-6' },
  7: { lib: 4, fas: 2, knows: false, board: '7-8' },
  8: { lib: 5, fas: 2, knows: false, board: '7-8' },
  9: { lib: 5, fas: 3, knows: false, board: '9-10' },
  10: { lib: 6, fas: 3, knows: false, board: '9-10' },
};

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
    ...Array(6).fill('TEAM_A'),
    ...Array(11).fill('TEAM_B'),
  ]);
}

function defaultState() {
  return {
    phase: 'SETUP',
    boardType: '5-6',
    playerCount: 5,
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
    revealConfirm: false,
    revealed: false,
    vetoRejectedThisHand: false,
    selectedCardIdx: null,
    selectedPlayerIdx: null,
    confirmReset: false,
    confirmChaos: false,
    confirmExec: false,
    confirmRevealAll: false,
    confirmHitlerWin: false,
    lastBanner: null,
    winner: null,
    winReason: '',
    investTargetIdx: null,
    execTargetIdx: null,
  };
}

function loadBoxState() {
  try {
    const raw = localStorage.getItem(BOX_STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.drawPile)) {
      return defaultState();
    }
    return { ...defaultState(), ...parsed };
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
      revealConfirm: false,
      cardsHidden: st.phase === 'PRES_PICK' || st.phase === 'CHANC_PICK' ? true : st.cardsHidden,
    };
    localStorage.setItem(BOX_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // Opslag geblokkeerd: werkt wel binnen het huidige tabblad.
  }
}

function ensureDrawPile(showToast) {
  if (st.drawPile.length < 3) {
    st.drawPile = shuffle([...st.drawPile, ...st.discardPile]);
    st.discardPile = [];
    if (showToast) showToast('Trekstapel opnieuw geschud (<3 kaarten over).', 'info');
    return true;
  }
  return false;
}

function getBoardPowers() {
  return BOARD_POWERS[st.boardType] || BOARD_POWERS['5-6'];
}

function checkPolicyWin() {
  if (st.enactedA >= 5) {
    st.winner = 'TEAM_A';
    st.winReason = 'FIVE_LIBERAL';
    st.phase = 'GAME_OVER';
    return true;
  }
  if (st.enactedB >= 6) {
    st.winner = 'TEAM_B';
    st.winReason = 'SIX_FASCIST';
    st.phase = 'GAME_OVER';
    return true;
  }
  return false;
}

function runChaosPolicy(showToast, prefix = '') {
  if (st.drawPile.length === 0) ensureDrawPile(showToast);
  const top = st.drawPile.shift();
  if (top === 'TEAM_A') st.enactedA += 1;
  else st.enactedB += 1;
  st.electionTracker = 0;
  st.confirmChaos = false;
  const reshuffled = checkPolicyWin() ? false : ensureDrawPile(showToast);
  if (st.phase !== 'GAME_OVER') {
    st.phase = 'TABLE';
  }
  st.lastBanner = {
    stamp: top === 'TEAM_A' ? 'Chaos · Liberaal' : 'Chaos · Fascist',
    stampClass: top === 'TEAM_A' ? 'stamp-team-a' : 'stamp-team-b',
    text: `${prefix}Bovenste kaart gelegd. Presidentiële machten vervallen en iedereen is weer kiesbaar.${reshuffled ? ' Trekstapel is opnieuw geschud.' : ''}`,
    powerUnlocked: null,
  };
}

function dealRoles(count, names) {
  const cfg = ROLE_COUNTS[count] || ROLE_COUNTS[5];
  const deck = shuffle([
    ...Array(cfg.lib).fill('LIBERAL'),
    ...Array(cfg.fas).fill('FASCIST'),
    'LEADER',
  ]);
  return deck.map((role, idx) => ({
    id: `p${idx}`,
    name: names[idx] || `Speler ${idx + 1}`,
    role,
    party: role === 'LIBERAL' ? 'TEAM_A' : 'TEAM_B',
    alive: true,
    investigated: false,
  }));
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
  if (st.revealConfirm) {
    return `
      <div class="reveal-gate is-confirming">
        <div class="hold-stamp-top">Weet je het zeker?</div>
        <p class="small" style="margin:0.35rem 0 0.8rem;color:var(--noir-ivory);">
          <strong>${escapeHtml(confirmText)}</strong>
        </p>
        <div class="btn-grid-2">
          <button type="button" class="btn btn-primary" data-action="${escapeHtml(confirmAction)}">Ja, toon nu</button>
          <button type="button" class="btn btn-ghost box-dark-ghost" data-action="box-reveal-cancel">Annuleer</button>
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
      <button type="button" class="btn btn-primary btn-full" data-action="box-reveal-ask">${escapeHtml(openLabel)}</button>
    </div>
  `;
}

function renderPresHandoverView() {
  return `
    <main class="screen center-screen">
      <section class="card card-gold stack">
        <span class="dossier-tag">${artTokenIcon('president')} President · 3 kaarten</span>
        <h2 style="margin:0;">Geef aan de President</h2>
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
    <section class="card big-board big-board-a stack" style="padding:0.85rem;">
      <div class="row-between">
        <h2 style="margin:0;font-size:1.08rem;">${escapeHtml(teamPlural(theme, 'TEAM_A'))}</h2>
        <span class="badge badge-a">${st.enactedA} / 5</span>
      </div>
      <div class="big-track big-track-5">${libSlots}</div>
    </section>

    <section class="card big-board big-board-b stack ${st.enactedB >= 3 && st.phase !== 'GAME_OVER' ? 'danger-pulse' : ''}" style="padding:0.85rem;">
      <div class="row-between">
        <h2 style="margin:0;font-size:1.08rem;">${escapeHtml(teamPlural(theme, 'TEAM_B'))} <span class="tiny" style="opacity:0.8;">(${escapeHtml(st.boardType)})</span></h2>
        <div class="row">
          ${st.enactedB >= 5 ? '<span class="badge badge-gold">Veto</span>' : ''}
          <span class="badge badge-b">${st.enactedB} / 6</span>
        </div>
      </div>
      <div class="big-track big-track-6">${fasSlots}</div>
    </section>

    <div class="box-meta-grid">
      <div class="deck-box" style="flex-direction:column;align-items:stretch;gap:0.45rem;">
        <div class="row-between">
          <span class="tiny muted" style="font-weight:700;text-transform:uppercase;">Tracker</span>
          <span class="tiny muted"><strong>${st.electionTracker}</strong>/3</span>
        </div>
        <div class="tracker-rail">${dots}</div>
        <div class="row" style="gap:0.35rem;">
          <button type="button" class="btn btn-icon btn-ghost" data-action="box-tracker-dec" ${st.electionTracker === 0 ? 'disabled' : ''} aria-label="Tracker omlaag">−</button>
          <button type="button" class="btn btn-small btn-ghost" style="flex:1;" data-action="box-tracker-inc">
            ${st.electionTracker >= 2 ? '3× → Chaos!' : '+1 Afgewezen'}
          </button>
        </div>
      </div>

      <div class="deck-box" style="gap:0.65rem;">
        <div class="stack" style="gap:0.35rem;flex:1;">
          <div class="row-between tiny muted">
            <span>Trek</span>
            <strong>${st.drawPile.length}</strong>
          </div>
          <div class="row-between tiny muted">
            <span>Afleg</span>
            <strong>${st.discardPile.length}</strong>
          </div>
        </div>
        <div class="row" style="gap:0.4rem;">
          <div class="deck-stack-icon" title="Trekstapel">${st.drawPile.length}</div>
          <div class="deck-stack-icon discard" title="Aflegstapel">${st.discardPile.length}</div>
        </div>
      </div>
    </div>
  `;
}

function renderTopBar() {
  const showBack = st.phase !== 'SETUP' && st.phase !== 'TABLE' && st.phase !== 'GAME_OVER';
  return `
    <div class="row-between">
      <span class="row tiny">
        <span class="badge badge-gold">Tafel-modus</span>
        <span style="color:var(--noir-sand);">${st.phase === 'SETUP' ? '1 telefoon' : `Bord ${escapeHtml(st.boardType)}`}</span>
      </span>
      <div class="row" style="gap:0.35rem;">
        ${
          showBack && st.phase !== 'PRES_HANDOVER' && st.phase !== 'PRES_PICK' && st.phase !== 'CHANC_HANDOVER' && st.phase !== 'CHANC_PICK' && st.phase !== 'VETO_PRES_CHECK'
            ? '<button type="button" class="btn btn-small btn-ghost" data-action="box-to-table">Terug</button>'
            : ''
        }
        <button type="button" class="btn btn-small btn-ghost" data-action="box-exit">Home</button>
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
    .map(([slot, p]) => `F${slot}: ${powerShort(theme, p)}`)
    .join(' · ');

  return `
    <main class="screen">
      ${renderTopBar()}
      <header class="brand-header">
        ${artEmblemMain('hero-emblem')}
        <h1 class="brand-title">Tafel-modus</h1>
        <p class="brand-tagline">Digitale speldoos · 1 telefoon op tafel</p>
      </header>

      <section class="card card-gold stack">
        <span class="dossier-tag">Snel starten (zonder rollen)</span>
        <h2 style="margin:0;">Alleen kaarten &amp; bord</h2>
        <p class="small muted" style="margin:0;">Houd zelf bij wie President &amp; Kanselier is en stem met duimen. Deze telefoon beheert de trek-/aflegstapel, het bord en de wetgeving.</p>
        <div class="box-grid-3">${boardButtons}</div>
        <div class="rule-banner info">
          <strong>Stapel:</strong> 6× ${escapeHtml(teamName(theme, 'TEAM_A'))}, 11× ${escapeHtml(teamName(theme, 'TEAM_B'))}<br />
          <strong>Machten (${escapeHtml(st.boardType)}):</strong> ${escapeHtml(powerList)} · Veto na F5
        </div>
        <button type="button" class="btn btn-primary btn-full" data-action="box-start-deck-only">Start direct met bord</button>
      </section>

      <section class="card stack">
        <span class="dossier-tag">Volledige back-up</span>
        <h2 style="margin:0;">Ook rollen uitdelen (doorgeven)</h2>
        <p class="small muted" style="margin:0;">Geen kaartspel bij je? Laat deze telefoon eenmalig alle rollen via een lakzegel uitdelen. Daarna werkt ook <em>Onderzoeken</em> en <em>Executie</em>.</p>
        <button type="button" class="btn btn-team-a btn-full" data-action="box-open-role-setup">Rollen instellen (5–10 spelers)</button>
      </section>

      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
    </main>
  `;
}

function renderRoleSetupView(theme) {
  const cfg = ROLE_COUNTS[st.playerCount] || ROLE_COUNTS[5];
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
        value="${escapeHtml(st.players[i]?.name || '')}"
        placeholder="Speler ${i + 1}"
        aria-label="Naam speler ${i + 1}"
      />
    `
  ).join('');

  return `
    <main class="screen">
      ${renderTopBar()}
      <section class="card card-gold stack">
        <span class="dossier-tag">Rollen instellen</span>
        <h2 style="margin:0;">Aantal spelers</h2>
        <div class="box-count-grid">${countBtns}</div>
        <div class="rule-banner info">
          <strong>${st.playerCount} spelers (bord ${cfg.board}):</strong>
          ${cfg.lib} ${escapeHtml(teamPlural(theme, 'TEAM_A'))} ·
          ${cfg.fas} ${escapeHtml(teamPlural(theme, 'TEAM_B'))} ·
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
  const cfg = ROLE_COUNTS[st.playerCount] || ROLE_COUNTS[5];
  const isLast = st.roleCursor >= st.players.length - 1;
  const roleInfo = theme?.roles?.[player.role] || {};

  let allies = [];
  if (player.role === 'FASCIST') {
    allies = st.players.filter((p) => p.id !== player.id && p.party === 'TEAM_B');
  } else if (player.role === 'LEADER' && cfg.knows) {
    allies = st.players.filter((p) => p.id !== player.id && p.role === 'FASCIST');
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
    <main class="screen">
      ${renderTopBar()}

      ${
        banner
          ? `
        <section class="card stack" style="padding:0.8rem 0.9rem;">
          <div class="row-between" style="flex-wrap:wrap;gap:0.4rem;">
            <span class="stamp stamp-slam ${escapeHtml(banner.stampClass)}" style="font-size:1.05rem;">${escapeHtml(banner.stamp)}</span>
            <button type="button" class="btn btn-icon btn-ghost" data-action="box-dismiss-banner" aria-label="Sluit melding">×</button>
          </div>
          <p class="small" style="margin:0;">${escapeHtml(banner.text)}</p>
          ${powerActionBtn ? `<div class="row row-wrap">${powerActionBtn}</div>` : ''}
        </section>
      `
          : ''
      }

      ${
        st.enactedB >= 3 && st.phase === 'TABLE'
          ? '<div class="rule-banner danger">Gevaarzone: wordt Hitler nu als Kanselier gekozen, dan winnen de Fascisten direct!</div>'
          : ''
      }

      ${renderBoxBoards(theme)}

      <button type="button" class="btn btn-primary btn-full box-draw-cta" data-action="box-draw-3">
        President: trek 3 kaarten
      </button>

      <div class="btn-grid-2">
        <button type="button" class="btn btn-small btn-ghost box-table-sec" data-action="box-open-peek">Beleid spieken (3)</button>
        ${
          st.useRoles
            ? '<button type="button" class="btn btn-small btn-ghost box-table-sec" data-action="box-open-tools">Rollen &amp; machten</button>'
            : '<button type="button" class="btn btn-small btn-ghost box-table-sec" data-action="box-reset-prompt">' +
              (st.confirmReset ? 'Bevestig reset' : 'Nieuw spel') +
              '</button>'
        }
      </div>

      <section class="card" style="padding:0.7rem 0.9rem;">
        <details class="collapsible">
          <summary>Opties &amp; einde spel</summary>
          <div class="stack" style="margin-top:0.6rem;">
            <button type="button" class="btn btn-small btn-danger btn-full" data-action="box-hitler-win">
              ${st.confirmHitlerWin ? 'Bevestig: Hitler verkozen (Fascisten winnen)' : 'Hitler verkozen → Fascisten winnen'}
            </button>
            <button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-shuffle-now">Schud aflegstapel nu bij trekstapel</button>
            <button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-reset-prompt">
              ${st.confirmReset ? 'Bevestig: alles wissen & nieuw spel' : 'Reset / nieuw spel'}
            </button>
          </div>
        </details>
      </section>

      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
    </main>
  `;
}

function renderPresPickView(theme) {
  return `
    <main class="screen center-screen">
      <section class="card card-gold stack">
        <div class="row-between">
          <span class="dossier-tag" style="margin:0;">${artTokenIcon('president')} President · 3 kaarten</span>
          <button type="button" class="btn btn-small btn-ghost" data-action="box-toggle-hide">${st.cardsHidden ? 'Toon' : 'Verberg'}</button>
        </div>
        <h2 style="margin:0;">Leg 1 kaart geheim af</h2>
        <p class="small muted" style="margin:0;">De andere 2 decreten gaan door naar de Kanselier (via een gesloten tussenscherm).</p>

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

function renderChancHandoverView() {
  return `
    <main class="screen center-screen">
      <section class="card card-gold stack">
        <div class="deco-divider">Gesloten overdracht</div>
        <h2 class="center" style="margin:0;">Geef aan de Kanselier</h2>
        ${renderRevealGate({
          stamp: 'Alleen voor de Kanselier',
          title: '2 kaarten liggen klaar',
          confirmText: 'Weet je zeker dat jij de Kanselier bent en niemand anders meekijkt?',
          openLabel: 'Kanselier: toon 2 kaarten',
          confirmAction: 'box-chanc-open',
          sealVariant: 'wax',
          hint: st.vetoRejectedThisHand
            ? 'Veto geweigerd — de Kanselier moet alsnog 1 wet kiezen.'
            : 'De President heeft 1 kaart geheim afgelegd.',
        })}
      </section>
    </main>
  `;
}

function renderChancPickView(theme) {
  const canVeto = st.enactedB >= 5 && !st.vetoRejectedThisHand;
  return `
    <main class="screen center-screen">
      <section class="card card-gold stack">
        <div class="row-between">
          <span class="dossier-tag" style="margin:0;">${artTokenIcon('chancellor')} Kanselier · 2 kaarten</span>
          <button type="button" class="btn btn-small btn-ghost" data-action="box-toggle-hide">${st.cardsHidden ? 'Toon' : 'Verberg'}</button>
        </div>
        <h2 style="margin:0;">Kies 1 wet om door te voeren</h2>
        <p class="small muted" style="margin:0;">De andere kaart gaat geheim op de aflegstapel.</p>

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
            ? '<button type="button" class="btn btn-ghost btn-full" data-action="box-request-veto">Veto aanvragen (terug naar President)</button>'
            : ''
        }
      </section>
    </main>
  `;
}

function renderVetoCheckView() {
  return `
    <main class="screen center-screen">
      <section class="card card-warn stack center">
        <div class="deco-divider">Vetorecht</div>
        <div><span class="stamp stamp-gold stamp-slam">Veto aangevraagd</span></div>
        <p class="small" style="margin:0;">Geef de telefoon terug aan de <strong>President</strong>. Gaat de President akkoord? Dan gaan beide kaarten op de aflegstapel en gaat de Election Tracker +1.</p>
        <div class="btn-grid-2">
          <button type="button" class="btn btn-danger" data-action="box-veto-approve">Akkoord (Veto)</button>
          <button type="button" class="btn btn-primary" data-action="box-veto-reject">Weiger veto</button>
        </div>
      </section>
    </main>
  `;
}

function renderPeekOverlay(theme) {
  const top3 = st.drawPile.slice(0, 3);
  return `
    <main class="screen center-screen">
      <section class="card card-team-b stack">
        <span class="dossier-tag is-team-b">Alleen voor de President</span>
        <div class="power-header">
          <div class="power-medallion">${artPowerIcon('PEEK', 'power-svg')}</div>
          <h2 style="margin:0;">Beleid spieken</h2>
        </div>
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

function renderChaosConfirmView() {
  return `
    <main class="screen center-screen">
      <section class="card card-danger stack center">
        <div class="deco-divider">Election Tracker: 3 / 3</div>
        <div><span class="stamp stamp-reject stamp-slam">Chaos!</span></div>
        <p class="small" style="margin:0;">Drie keer achter elkaar een regering afgewezen. De bovenste kaart van de trekstapel wordt direct doorgevoerd zonder presidentiële macht.</p>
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
      ${renderTopBar()}
      <section class="card card-gold stack">
        <span class="dossier-tag">Rollen &amp; machten</span>
        <h2 style="margin:0;">Kies een speler</h2>
        <div class="choice-list">${playerButtons}</div>

        <div class="stack" style="gap:0.45rem;">
          <button
            type="button"
            class="btn btn-team-a btn-full"
            data-action="box-investigate"
            ${sel && sel.alive && !sel.investigated ? '' : 'disabled'}
          >
            ${sel ? `Onderzoek partijkaart: ${escapeHtml(sel.name)}` : 'Onderzoek partijkaart'}
          </button>

          <button
            type="button"
            class="btn btn-danger btn-full"
            data-action="box-execute"
            ${sel && sel.alive ? '' : 'disabled'}
          >
            ${
              sel
                ? st.confirmExec
                  ? `Bevestig executie van ${escapeHtml(sel.name)}`
                  : `Executeer ${escapeHtml(sel.name)} (checkt Hitler)`
                : 'Executeer speler'
            }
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

        <div class="deco-divider">Of</div>
        <button type="button" class="btn btn-small btn-ghost btn-full" data-action="box-reveal-all">
          ${st.confirmRevealAll ? 'Bevestig: beëindig spel & toon alle rollen' : 'Beëindig spel & toon alle rollen'}
        </button>
      </section>
      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
    </main>
  `;
}

function renderInvestResultView(theme, showFullRole = false) {
  const player = st.players[st.investTargetIdx];
  if (!player) return renderTableView(theme);
  const cfg = ROLE_COUNTS[st.playerCount] || ROLE_COUNTS[5];
  let extra = '';
  if (showFullRole) {
    let allies = [];
    if (player.role === 'FASCIST') {
      allies = st.players.filter((p) => p.id !== player.id && p.party === 'TEAM_B');
    } else if (player.role === 'LEADER' && cfg.knows) {
      allies = st.players.filter((p) => p.id !== player.id && p.role === 'FASCIST');
    }
    if (allies.length > 0) {
      extra = `<div class="tiny" style="margin-top:0.5rem;">${allies.map((a) => `${escapeHtml(a.name)} (${escapeHtml(roleName(theme, a.role))})`).join(' · ')}</div>`;
    }
  }

  const partyCls = player.party === 'TEAM_A' ? 'reveal-team-a' : 'reveal-team-b';
  return `
    <main class="screen center-screen">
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
  return `
    <main class="screen center-screen">
      <section class="card card-danger stack center">
        <div class="deco-divider">Executie voltooid</div>
        <h2 style="margin:0;">${escapeHtml(player?.name || 'Speler')} is uitgeschakeld</h2>
        <span class="stamp stamp-gold stamp-slam">Geen ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')}</span>
        <p class="small" style="margin:0;">De exacte rol blijft geheim. Het spel gaat gewoon verder.</p>
        <button type="button" class="btn btn-primary btn-full" data-action="box-to-table">Terug naar bord</button>
      </section>
    </main>
  `;
}

function renderGameOverView(theme) {
  const winner = st.winner || 'TEAM_B';
  const reasonMap = {
    FIVE_LIBERAL: `5 ${teamPlural(theme, 'TEAM_A')} wetten zijn aangenomen.`,
    SIX_FASCIST: `6 ${teamPlural(theme, 'TEAM_B')} wetten zijn aangenomen.`,
    LEADER_EXECUTED: `${theme?.roles?.LEADER?.name || 'Hitler'} is geëxecuteerd!`,
    LEADER_ELECTED: `${theme?.roles?.LEADER?.name || 'Hitler'} is verkozen in de gevaarzone.`,
    MANUAL_REVEAL: 'Het spel is beëindigd.',
  };

  return `
    <main class="screen">
      ${renderTopBar()}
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

        <button type="button" class="btn btn-primary btn-full" data-action="box-reset-now">Nieuwe pot starten</button>
      </section>
    </main>
  `;
}

export function renderBoxView({ theme }) {
  if (st.phase === 'SETUP') return renderSetupView(theme);
  if (st.phase === 'ROLE_SETUP') return renderRoleSetupView(theme);
  if (st.phase === 'ROLE_HANDOVER') return renderRoleHandoverView(theme);
  if (st.phase === 'TABLE') return renderTableView(theme);
  if (st.phase === 'PRES_HANDOVER') return renderPresHandoverView();
  if (st.phase === 'PRES_PICK') return renderPresPickView(theme);
  if (st.phase === 'CHANC_HANDOVER') return renderChancHandoverView();
  if (st.phase === 'CHANC_PICK') return renderChancPickView(theme);
  if (st.phase === 'VETO_PRES_CHECK') return renderVetoCheckView();
  if (st.phase === 'PEEK_OVERLAY') return renderPeekOverlay(theme);
  if (st.phase === 'CHAOS_CONFIRM') return renderChaosConfirmView();
  if (st.phase === 'TOOLS') return renderToolsView(theme);
  if (st.phase === 'INVEST_RESULT') return renderInvestResultView(theme, false);
  if (st.phase === 'OWN_ROLE_RESULT') return renderInvestResultView(theme, true);
  if (st.phase === 'EXEC_RESULT') return renderExecResultView(theme);
  if (st.phase === 'GAME_OVER') return renderGameOverView(theme);
  return renderTableView(theme);
}

export function handleBoxClick(action, btn, { showToast, requestRender, onExit }) {
  if (action === 'box-exit') {
    onExit();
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
    st = {
      ...defaultState(),
      boardType: st.boardType,
      useRoles: false,
      phase: 'TABLE',
    };
    saveBoxState();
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
    const n = Number.parseInt(btn.dataset.count, 10);
    if (ROLE_COUNTS[n]) {
      st.playerCount = n;
      st.boardType = ROLE_COUNTS[n].board;
      saveBoxState();
      requestRender();
    }
    return;
  }

  if (action === 'box-deal-roles') {
    const inputs = Array.from(document.querySelectorAll('[data-box-name]'));
    const names = Array.from({ length: st.playerCount }, (_, i) => {
      const val = inputs[i]?.value?.trim() || '';
      return val.slice(0, 24) || `Speler ${i + 1}`;
    });
    const cfg = ROLE_COUNTS[st.playerCount] || ROLE_COUNTS[5];
    st = {
      ...defaultState(),
      boardType: cfg.board,
      playerCount: st.playerCount,
      useRoles: true,
      players: dealRoles(st.playerCount, names),
      roleCursor: 0,
      phase: 'ROLE_HANDOVER',
    };
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-reveal-ask') {
    st.revealConfirm = true;
    requestRender();
    return;
  }

  if (action === 'box-reveal-cancel') {
    st.revealConfirm = false;
    requestRender();
    return;
  }

  if (action === 'box-reveal-confirm') {
    st.revealConfirm = false;
    st.revealed = true;
    requestRender();
    return;
  }

  if (action === 'box-reveal-hide') {
    st.revealConfirm = false;
    st.revealed = false;
    requestRender();
    return;
  }

  if (action === 'box-role-next') {
    st.revealed = false;
    st.revealConfirm = false;
    if (st.roleCursor < st.players.length - 1) {
      st.roleCursor += 1;
    } else {
      st.phase = 'TABLE';
    }
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-draw-3') {
    if (st.phase !== 'TABLE') return;
    ensureDrawPile(showToast);
    st.hand = st.drawPile.splice(0, 3);
    st.cardsHidden = true;
    st.revealConfirm = false;
    st.revealed = false;
    st.selectedCardIdx = null;
    st.vetoRejectedThisHand = false;
    st.confirmReset = false;
    st.confirmHitlerWin = false;
    st.lastBanner = null;
    st.phase = 'PRES_HANDOVER';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-pres-open') {
    st.revealConfirm = false;
    st.cardsHidden = false;
    st.phase = 'PRES_PICK';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-pres-cancel-draw') {
    if (st.phase === 'PRES_HANDOVER' && st.hand.length === 3) {
      st.drawPile.unshift(...st.hand);
      st.hand = [];
      st.revealConfirm = false;
      st.phase = 'TABLE';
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
    requestRender();
    return;
  }

  if (action === 'box-pres-discard') {
    if (st.phase !== 'PRES_PICK' || st.selectedCardIdx === null || st.hand.length !== 3) return;
    const [discarded] = st.hand.splice(st.selectedCardIdx, 1);
    st.discardPile.push(discarded);
    st.selectedCardIdx = null;
    st.cardsHidden = false;
    st.revealConfirm = false;
    st.revealed = false;
    st.phase = 'CHANC_HANDOVER';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-chanc-open') {
    st.revealConfirm = false;
    st.selectedCardIdx = null;
    st.cardsHidden = false;
    st.phase = 'CHANC_PICK';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-chanc-enact') {
    if (st.phase !== 'CHANC_PICK' || st.selectedCardIdx === null || st.hand.length !== 2) return;
    const [enacted] = st.hand.splice(st.selectedCardIdx, 1);
    st.discardPile.push(st.hand[0]);
    st.hand = [];
    st.selectedCardIdx = null;
    st.vetoRejectedThisHand = false;
    st.electionTracker = 0;

    let powerUnlocked = null;
    if (enacted === 'TEAM_A') {
      st.enactedA += 1;
    } else {
      st.enactedB += 1;
      powerUnlocked = getBoardPowers()[st.enactedB] || null;
    }

    const won = checkPolicyWin();
    const reshuffled = won ? false : ensureDrawPile(showToast);
    if (!won) st.phase = 'TABLE';

    st.lastBanner = {
      stamp: enacted === 'TEAM_A' ? 'Liberale wet' : 'Fascistische wet',
      stampClass: enacted === 'TEAM_A' ? 'stamp-team-a' : 'stamp-team-b',
      text: `${enacted === 'TEAM_A' ? 'Liberaal' : 'Fascistisch'} decreet op tafel gelegd.${powerUnlocked ? ` Macht vrijgespeeld: ${powerUnlocked === 'PEEK' ? 'Beleid spieken' : powerUnlocked === 'INVESTIGATE' ? 'Loyaliteit onderzoeken' : powerUnlocked === 'SPECIAL_ELECTION' ? 'Speciale verkiezing' : 'Executie'}!` : ''}${reshuffled ? ' Trekstapel opnieuw geschud.' : ''}`,
      powerUnlocked: won ? null : powerUnlocked,
    };
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-request-veto') {
    st.selectedCardIdx = null;
    st.phase = 'VETO_PRES_CHECK';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-veto-approve') {
    st.discardPile.push(...st.hand);
    st.hand = [];
    st.vetoRejectedThisHand = false;
    st.electionTracker += 1;
    if (st.electionTracker >= 3) {
      runChaosPolicy(showToast, 'Veto goedgekeurd → 3e afwijzing! ');
    } else {
      const reshuffled = ensureDrawPile(showToast);
      st.phase = 'TABLE';
      st.lastBanner = {
        stamp: 'Veto',
        stampClass: 'stamp-gold',
        text: `Beide kaarten weggelegd. Election Tracker staat nu op ${st.electionTracker}/3.${reshuffled ? ' Trekstapel opnieuw geschud.' : ''}`,
        powerUnlocked: null,
      };
    }
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-veto-reject') {
    st.vetoRejectedThisHand = true;
    st.revealConfirm = false;
    st.phase = 'CHANC_HANDOVER';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-tracker-dec') {
    st.electionTracker = Math.max(0, st.electionTracker - 1);
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-tracker-inc') {
    if (st.electionTracker >= 2) {
      st.phase = 'CHAOS_CONFIRM';
    } else {
      st.electionTracker += 1;
    }
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-chaos-enact') {
    runChaosPolicy(showToast);
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-open-peek') {
    ensureDrawPile(showToast);
    st.revealed = false;
    st.revealConfirm = false;
    st.phase = 'PEEK_OVERLAY';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-open-tools') {
    st.selectedPlayerIdx = null;
    st.confirmExec = false;
    st.confirmRevealAll = false;
    st.phase = 'TOOLS';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-select-player') {
    st.selectedPlayerIdx = Number.parseInt(btn.dataset.idx, 10);
    st.confirmExec = false;
    requestRender();
    return;
  }

  if (action === 'box-investigate') {
    const p = st.players[st.selectedPlayerIdx];
    if (!p || !p.alive || p.investigated) return;
    p.investigated = true;
    st.investTargetIdx = st.selectedPlayerIdx;
    st.revealed = false;
    st.revealConfirm = false;
    st.phase = 'INVEST_RESULT';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-peek-own-role') {
    const p = st.players[st.selectedPlayerIdx];
    if (!p) return;
    st.investTargetIdx = st.selectedPlayerIdx;
    st.revealed = false;
    st.revealConfirm = false;
    st.phase = 'OWN_ROLE_RESULT';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-execute') {
    const p = st.players[st.selectedPlayerIdx];
    if (!p || !p.alive) return;
    if (!st.confirmExec) {
      st.confirmExec = true;
      requestRender();
      return;
    }
    p.alive = false;
    st.confirmExec = false;
    st.execTargetIdx = st.selectedPlayerIdx;
    if (p.role === 'LEADER') {
      st.winner = 'TEAM_A';
      st.winReason = 'LEADER_EXECUTED';
      st.phase = 'GAME_OVER';
    } else {
      st.phase = 'EXEC_RESULT';
    }
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-reveal-all') {
    if (!st.confirmRevealAll) {
      st.confirmRevealAll = true;
      requestRender();
      return;
    }
    st.winner = 'TEAM_B';
    st.winReason = 'MANUAL_REVEAL';
    st.phase = 'GAME_OVER';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-hitler-win') {
    if (!st.confirmHitlerWin) {
      st.confirmHitlerWin = true;
      requestRender();
      return;
    }
    st.winner = 'TEAM_B';
    st.winReason = 'LEADER_ELECTED';
    st.phase = 'GAME_OVER';
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-shuffle-now') {
    st.drawPile = shuffle([...st.drawPile, ...st.discardPile]);
    st.discardPile = [];
    showToast('Aflegstapel bij trekstapel geschud.', 'success');
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-dismiss-banner') {
    st.lastBanner = null;
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-to-table') {
    st.phase = 'TABLE';
    st.selectedCardIdx = null;
    st.revealed = false;
    st.revealConfirm = false;
    st.confirmExec = false;
    st.confirmRevealAll = false;
    saveBoxState();
    requestRender();
    return;
  }

  if (action === 'box-reset-prompt') {
    if (!st.confirmReset) {
      st.confirmReset = true;
      requestRender();
      return;
    }
    st = defaultState();
    saveBoxState();
    showToast('Nieuwe pot klaargezet.', 'success');
    requestRender();
    return;
  }

  if (action === 'box-reset-now') {
    st = defaultState();
    saveBoxState();
    requestRender();
  }
}