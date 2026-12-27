import { artEmblemMain, artPolicyEmblem, artPowerIcon, artTokenIcon, artWaxSeal } from './art.js';
import {
  escapeHtml,
  policyLabel,
  policyPlural,
  powerShort,
  roleName,
  teamName,
  teamPlural,
} from './helpers.js';
import {
  BOARD_POWERS,
  DECK_COMPOSITION,
  OFFICIAL_ROLE_COUNTS,
  WIN_POLICIES,
  getBoardPowers,
  getBoardType,
} from './rules-data.js';

export const RULES_STEP_COUNT = 8;

function getRoleTableRows() {
  return [5, 6, 7, 8, 9, 10].map((n) => {
    const cfg = OFFICIAL_ROLE_COUNTS[n];
    return {
      n,
      lib: cfg.liberalCount,
      fas: cfg.fascistCount,
      knows: cfg.leaderKnowsAllies ? 'Ja' : 'Nee',
      board: getBoardType(n),
    };
  });
}

export function getEventHelp(key, theme) {
  const leader = theme?.roles?.LEADER?.name || 'Hitler';
  const lib = teamName(theme, 'TEAM_A');
  const fas = teamName(theme, 'TEAM_B');
  const libPl = teamPlural(theme, 'TEAM_A');
  const fasPl = teamPlural(theme, 'TEAM_B');

  const map = {
    INVESTIGATE: {
      title: 'Loyaliteit onderzoeken',
      body: `De President bekijkt in het geheim de partijkaart (${lib} of ${fas}) van 1 levende speler. Let op: ${leader} toont altijd "${fas}". Iedereen mag hoogstens één keer in het hele spel onderzocht worden. Daarna mag de President de waarheid vertellen óf liegen.`,
    },
    PEEK: {
      title: 'Beleid spieken',
      body: 'De President bekijkt privé de bovenste 3 kaarten van de trekstapel in exacte volgorde (boven → onder), zonder ze te verplaatsen of te schudden. Daarna mag de President hier eerlijk over zijn of bluffen.',
    },
    SPECIAL_ELECTION: {
      title: 'Speciale verkiezing',
      body: 'De President kiest een andere levende speler als eenmalige volgende President. Na die ronde gaat de gewone beurtvolgorde verder links van de President die deze macht inzette. Daardoor kan iemand twee rondes achter elkaar President zijn.',
    },
    EXECUTION: {
      title: 'Executie',
      body: `De President schakelt een andere levende speler uit. Wordt ${leader} neergeschoten? Dan winnen de ${libPl} direct! Is het geen ${leader}, dan blijft de echte rol geheim en mag deze speler niet meer praten, stemmen of genomineerd worden.`,
    },
    EXECUTION_NON_LEADER: {
      title: `Geen ${leader} geraakt`,
      body: `De rol blijft tot het einde geheim. De uitgeschakelde speler mag niet meer spreken, gebaren maken of stemmen (en telt niet meer mee bij de 5-spelersregel).`,
    },
    CHAOS: {
      title: 'Chaos (3 afgewezen verkiezingen)',
      body: 'Na 3 afgewezen regeringen (of goedgekeurde veto’s) op rij wordt de bovenste kaart van de trekstapel open gelegd. Eventuele machten op dat vakje worden overgeslagen en de term limits vervallen — iedereen is weer kiesbaar.',
    },
    VETO_UNLOCKED: {
      title: 'Vetorecht actief (na 5e rode wet)',
      body: `De Kanselier mag één keer per wetgeving voorstellen om beide kaarten af te leggen. Gaat de President akkoord? Dan gaan beide kaarten op de aflegstapel en stijgt de Election Tracker met 1 (bij 3 volgt Chaos). Weigert de President, dan moet de Kanselier alsnog 1 wet leggen.`,
    },
    DANGER_ZONE: {
      title: 'Gevaarzone (3+ fascistische wetten)',
      body: `Wordt ${leader} vanaf nu als Kanselier verkozen, dan winnen de ${fasPl} meteen. Wordt een gekozen Kanselier níet direct tot winnaar uitgeroepen, dan weet iedereen zeker dat die speler niet ${leader} is.`,
    },
    RESHUFFLE: {
      title: 'Trekstapel opnieuw schudden',
      body: 'Officiële regel: liggen er minder dan 3 kaarten op de trekstapel? Dan worden de overgebleven kaarten samen met de aflegstapel tot één nieuwe trekstapel geschud. Tussendoor schud je nooit zelf.',
    },
    FIVE_PLAYER_RULE: {
      title: '5-spelersregel',
      body: 'Zijn er nog 5 (of minder) spelers in leven, dan is alleen de laatst verkozen Kanselier uitgesloten. De vorige President mag dan wél meteen weer als Kanselier gekozen worden.',
    },
    VERIFIED_NOT_LEADER: {
      title: `Geverifieerd: niet ${leader}`,
      body: `Deze Kanselier is verkozen terwijl er al 3+ ${fasPl.toLowerCase()} wetten lagen en het spel ging door. Deze speler kan dus niet ${leader} zijn.`,
    },
  };
  return map[key] || { title: key, body: '' };
}

function miniDecree(teamKey, theme, extraClass = '', labelOverride = null) {
  const cls = teamKey === 'TEAM_A' ? 'team-a' : 'team-b';
  const lbl = labelOverride || policyLabel(theme, teamKey);
  return `
    <div class="rules-mini-card ${cls} ${extraClass}">
      ${artPolicyEmblem(teamKey, 'art-policy-emblem')}
      <span>${escapeHtml(lbl)}</span>
    </div>
  `;
}

function renderInteractiveBoardPreview(boardType, theme) {
  const powers = BOARD_POWERS[boardType] || BOARD_POWERS['5-6'];
  const slots = Array.from({ length: 6 }, (_, i) => {
    const num = i + 1;
    const pKey = powers[num];
    let label = num === 6 ? 'WINST' : pKey ? powerShort(theme, pKey) : String(num);
    if (num === 5) label = `${label} +V`;
    return `
      <div class="big-slot ${num >= 3 && num <= 5 ? 'is-danger-slot' : ''}">
        ${pKey ? artPowerIcon(pKey, 'power-svg') : ''}
        <span class="big-slot-label">${escapeHtml(label)}</span>
      </div>
    `;
  }).join('');

  return `
    <div class="rules-board-tabs" role="group" aria-label="Kies spelersaantal voor bordvoorbeeld">
      ${['5-6', '7-8', '9-10']
        .map(
          (b) =>
            `<button type="button" class="btn btn-small ${boardType === b ? 'btn-primary' : 'btn-ghost'}" data-action="rules-set-board" data-board="${b}">${b} sp.</button>`
        )
        .join('')}
    </div>
    <div class="card big-board big-board-b" style="padding:0.75rem;">
      <div class="row-between" style="margin-bottom:0.45rem;">
        <strong style="font-family:var(--font-crest);color:var(--noir-ivory);font-size:0.9rem;">${escapeHtml(teamPlural(theme, 'TEAM_B'))} (${escapeHtml(boardType)})</strong>
        <span class="badge badge-gold">Gevaar vanaf 3</span>
      </div>
      <div class="big-track big-track-6">${slots}</div>
    </div>
  `;
}

function getGuideSteps(theme, boardType) {
  const leader = theme?.roles?.LEADER?.name || 'Hitler';
  const lib = teamName(theme, 'TEAM_A');
  const fas = teamName(theme, 'TEAM_B');
  const libPl = teamPlural(theme, 'TEAM_A');
  const fasPl = teamPlural(theme, 'TEAM_B');
  const libPolPl = policyPlural(theme, 'TEAM_A').toLowerCase();
  const fasPolPl = policyPlural(theme, 'TEAM_B').toLowerCase();
  const ja = theme?.votes?.JA || 'JA!';
  const nein = theme?.votes?.NEIN || 'NEIN!';
  const totalDeck = DECK_COMPOSITION.TEAM_A + DECK_COMPOSITION.TEAM_B;
  const pctA = Math.round((DECK_COMPOSITION.TEAM_A / totalDeck) * 100);
  const pctB = 100 - pctA;

  return [
    {
      kicker: 'Stap 1 van 8 · Overzicht',
      title: 'Twee teams, één tafel vol bluf',
      say: `Zeg tegen nieuwe spelers: "${libPl} zijn in de meerderheid maar weten niets. ${fasPl} zijn in de minderheid, maar werken stiekem samen om ${leader} aan de macht te helpen."`,
      html: `
        <div class="rules-win-grid">
          <div class="rules-team-box is-a">
            <div class="row" style="gap:0.45rem;">
              ${artPolicyEmblem('TEAM_A', 'rules-box-icon')}
              <strong>${escapeHtml(libPl)} winnen bij:</strong>
            </div>
            <ul class="rules-list">
              <li><strong>${WIN_POLICIES.TEAM_A}</strong> ${escapeHtml(libPolPl)} op tafel, <em>óf</em></li>
              <li><strong>${escapeHtml(leader)}</strong> wordt geëxecuteerd.</li>
            </ul>
          </div>
          <div class="rules-team-box is-b">
            <div class="row" style="gap:0.45rem;">
              ${artPolicyEmblem('TEAM_B', 'rules-box-icon')}
              <strong>${escapeHtml(fasPl)} winnen bij:</strong>
            </div>
            <ul class="rules-list">
              <li><strong>${WIN_POLICIES.TEAM_B}</strong> ${escapeHtml(fasPolPl)} op tafel, <em>óf</em></li>
              <li><strong>${escapeHtml(leader)}</strong> wordt Kanselier zodra er <strong>3+</strong> rode wetten liggen.</li>
            </ul>
          </div>
        </div>
        <div class="rules-table-wrap">
          <table class="rules-table rules-table-compact">
            <thead>
              <tr><th>Spelers</th><th>Lib.</th><th>Fas.</th><th>${escapeHtml(leader)}</th><th>Kent team?</th></tr>
            </thead>
            <tbody>
              ${getRoleTableRows().map((r) => `<tr><td><strong>${r.n}</strong></td><td>${r.lib}</td><td>${r.fas}</td><td>1</td><td>${r.knows}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      `,
    },
    {
      kicker: 'Stap 2 van 8 · Geheimen',
      title: 'Rolkaart vs. Partijkaart (belangrijk!)',
      say: `Benadruk: "${leader} heeft twee kanten. De geheime rol zegt '${leader}', maar de partijkaart (die je ziet bij Onderzoeken) zegt gewoon '${fas}'."`,
      html: `
        <div class="rules-visual-pair">
          <div class="rules-sample-envelope">
            ${artWaxSeal('wax', 'rules-sample-seal')}
            <strong class="small">Geheime rol</strong>
            <span class="tiny muted">${escapeHtml(roleName(theme, 'ROLE_A'))}, ${escapeHtml(roleName(theme, 'ROLE_B'))} of <strong>${escapeHtml(leader)}</strong></span>
          </div>
          <div class="rules-sample-envelope">
            ${artWaxSeal('gold', 'rules-sample-seal')}
            <strong class="small">Partijkaart</strong>
            <span class="tiny muted">Alleen <strong>${escapeHtml(lib)}</strong> of <strong>${escapeHtml(fas)}</strong></span>
          </div>
        </div>
        <div class="rule-banner info">
          <strong>5–6 spelers:</strong> ${escapeHtml(leader)} en de ${escapeHtml(fas)} kennen elkaar.<br />
          <strong>7–10 spelers:</strong> de ${escapeHtml(fasPl)} kennen ${escapeHtml(leader)}, maar <strong>${escapeHtml(leader)} weet niet</strong> wie de ${escapeHtml(fasPl)} zijn.
        </div>
      `,
    },
    {
      kicker: 'Stap 3 van 8 · Spelverloop',
      title: 'Elke ronde heeft 3 korte fases',
      say: 'Leg uit dat de President elke ronde met de klok mee doorschuift. Alleen de gekozen President en Kanselier mogen samen een wet kiezen.',
      html: `
        <div class="rules-flow-steps">
          <div class="rules-flow-card">
            <span class="seat-num">1</span>
            <div>
              <div class="row" style="gap:0.35rem;flex-wrap:wrap;"><strong>Nominatie</strong> <span class="badge badge-gold">${artTokenIcon('president')} Pres</span> <span class="badge badge-ink">${artTokenIcon('chancellor')} Kans</span></div>
              <p class="tiny muted" style="margin:0.15rem 0 0;">De President kiest een Kanselier. De <strong>vorige verkozen regering</strong> mag niet direct opnieuw (bij 5 spelers mag de vorige President wél meteen weer als Kanselier).</p>
            </div>
          </div>
          <div class="rules-flow-card">
            <span class="seat-num">2</span>
            <div>
              <div class="row" style="gap:0.35rem;flex-wrap:wrap;"><strong>Openbare stemming</strong> <span class="vote-chip-ja">${escapeHtml(ja)}</span> <span class="vote-chip-nein">${escapeHtml(nein)}</span></div>
              <p class="tiny muted" style="margin:0.15rem 0 0;">Iedere levende speler stemt tegelijk. <strong>Meer dan de helft</strong> moet ${escapeHtml(ja)} stemmen. Gelijkspel = afgewezen!</p>
            </div>
          </div>
          <div class="rules-flow-card">
            <span class="seat-num">3</span>
            <div>
              <strong>Wetgeving (alleen bij ${escapeHtml(ja)})</strong>
              <p class="tiny muted" style="margin:0.15rem 0 0;">President trekt 3 kaarten, legt er 1 in het geheim af en geeft 2 aan de Kanselier. Die kiest er 1 voor op het bord. <strong>Tijdens wetgeving mag er niet gepraat of gebaard worden!</strong></p>
            </div>
          </div>
        </div>
      `,
    },
    {
      kicker: 'Stap 4 van 8 · Wetgeving & bluf',
      title: 'Waarom er zo vaak "rood" valt (en je mag liegen!)',
      say: 'Wijs op de verhouding in de stapel (11 rood vs. 6 blauw). Zeg expliciet: iedereen mag na afloop eerlijk zijn óf keihard liegen over de kaarten.',
      html: `
        <div class="rules-deck-bar">
          <div class="ratio-bar" style="height:18px;">
            <div class="ratio-seg-a" style="width:${((DECK_COMPOSITION.TEAM_A / totalDeck) * 100).toFixed(1)}%"></div>
            <div class="ratio-seg-b" style="width:${((DECK_COMPOSITION.TEAM_B / totalDeck) * 100).toFixed(1)}%"></div>
          </div>
          <div class="row-between tiny" style="font-weight:700;">
            <span style="color:var(--noir-teal-deep);">${DECK_COMPOSITION.TEAM_A}× ${escapeHtml(lib)} (${pctA}%)</span>
            <span style="color:var(--noir-crimson-deep);">${DECK_COMPOSITION.TEAM_B}× ${escapeHtml(fas)} (${pctB}%)</span>
          </div>
        </div>
        <div class="rules-policy-flow">
          <div class="rules-flow-group">
            <span class="tiny muted" style="font-weight:700;">President (3)</span>
            <div class="row" style="gap:0.25rem;">
              ${miniDecree('TEAM_B', theme, '', 'F')}
              ${miniDecree('TEAM_A', theme, 'is-ghosted', 'L')}
              ${miniDecree('TEAM_B', theme, '', 'F')}
            </div>
          </div>
          <span class="flow-arrow">→</span>
          <div class="rules-flow-group">
            <span class="tiny muted" style="font-weight:700;">Kanselier (2)</span>
            <div class="row" style="gap:0.25rem;">
              ${miniDecree('TEAM_B', theme, 'is-ghosted', 'F')}
              ${miniDecree('TEAM_B', theme, 'is-winner', 'F ✓')}
            </div>
          </div>
        </div>
        <div class="rule-banner">
          <strong>Bluffen hoort erbij:</strong> zowel de President als de Kanselier mag liegen over welke kaarten ze kregen (bijv. beweren dat ze 3× rood trokken). Het spel controleert uitspraken niet — alleen echte keuzes.
        </div>
      `,
    },
    {
      kicker: 'Stap 5 van 8 · Election Tracker',
      title: 'Afwijzen & Chaos (3× op rij)',
      say: 'Leg uit: "Nee stemmen is veilig, behalve drie keer achter elkaar. Dan kiest het volk met Chaos blind de bovenste kaart."',
      html: `
        <div class="deck-box" style="flex-direction:column;align-items:stretch;gap:0.45rem;">
          <div class="row-between">
            <strong class="small">Election Tracker</strong>
            <span class="badge badge-b">3 = Chaos</span>
          </div>
          <div class="tracker-rail">
            <span class="tracker-dot is-active">1</span>
            <span class="tracker-dot is-active">2</span>
            <span class="tracker-dot is-chaos is-active">3</span>
          </div>
          <p class="tiny muted" style="margin:0;">De tracker reset <strong>niet</strong> bij een aangenomen stemming, maar pas zodra er een <strong>wet op het bord</strong> wordt gelegd.</p>
        </div>
        <div class="rule-banner danger">
          ${escapeHtml(getEventHelp('CHAOS', theme).body)}
        </div>
      `,
    },
    {
      kicker: 'Stap 6 van 8 · Machten',
      title: 'Presidentiële machten op het rode bord',
      say: 'Klik op het juiste spelersaantal om te laten zien welke machten er bij jullie potje vrijkomen. De President voert de macht uit direct nadat die rode wet ligt.',
      html: `
        ${renderInteractiveBoardPreview(boardType, theme)}
        <div class="rules-powers-list">
          ${['INVESTIGATE', 'PEEK', 'SPECIAL_ELECTION', 'EXECUTION']
            .map((pKey) => {
              const info = getEventHelp(pKey, theme);
              return `
                <div class="rules-power-item">
                  <div class="power-medallion rules-medallion-sm">${artPowerIcon(pKey, 'power-svg')}</div>
                  <div>
                    <strong class="small">${escapeHtml(info.title)}</strong>
                    <p class="tiny muted" style="margin:0.12rem 0 0;">${escapeHtml(info.body)}</p>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `,
    },
    {
      kicker: 'Stap 7 van 8 · Eindfase',
      title: 'Gevaarzone (3+ rood) & Vetorecht (5 rood)',
      say: `Vanaf 3 rode wetten wordt elke stemming spannend: elke Kanselier die daarna niet wint voor de ${fasPl}, is bewezen níet ${leader}.`,
      html: `
        <div class="rule-banner danger">
          <strong>${escapeHtml(getEventHelp('DANGER_ZONE', theme).title)}:</strong><br />
          ${escapeHtml(getEventHelp('DANGER_ZONE', theme).body)}
        </div>
        <div class="rule-banner info">
          <strong>${escapeHtml(getEventHelp('VETO_UNLOCKED', theme).title)}:</strong><br />
          ${escapeHtml(getEventHelp('VETO_UNLOCKED', theme).body)}
        </div>
        <div class="rules-sample-row">
          <span class="stamp stamp-gold" style="font-size:1rem;">Veto?</span>
          <span class="tiny muted">Alleen beschikbaar na de 5e rode wet — eenmalig per wetgeving.</span>
        </div>
      `,
    },
    {
      kicker: 'Stap 8 van 8 · Afronding',
      title: 'Stapel, dood zijn & tafelafspraken',
      say: 'Laatste tip: blijf als geëxecuteerde speler echt stil — één wenkbrauw optrekken kan de hele pot verklappen.',
      html: `
        <div class="rules-flow-steps">
          <div class="rules-flow-card">
            <span class="badge badge-gold" style="flex-shrink:0;">Stapel</span>
            <p class="tiny" style="margin:0;">${escapeHtml(getEventHelp('RESHUFFLE', theme).body)}</p>
          </div>
          <div class="rules-flow-card">
            <span class="badge badge-muted" style="flex-shrink:0;">${artTokenIcon('dead')} Dood</span>
            <p class="tiny" style="margin:0;">Een uitgeschakelde speler mag <strong>niet meer praten, stemmen of gebaren maken</strong>. De rol blijft geheim (behalve als het ${escapeHtml(leader)} was — dan is het spel meteen voorbij).</p>
          </div>
          <div class="rules-flow-card">
            <span class="badge badge-a" style="flex-shrink:0;">Speeltips</span>
            <p class="tiny" style="margin:0;">Gebruik de <strong>1-minuut zandloper</strong> als een debat blijft hangen, en twijfel je halverwege? Tik bovenin op <strong>? Regels</strong> voor het korte spiekbriefje.</p>
          </div>
        </div>
      `,
    },
  ];
}

export function renderRulesView({ theme, ui }) {
  const viewMode = ui.rulesViewMode === 'all' ? 'all' : 'guide';
  const boardType = BOARD_POWERS[ui.rulesBoard] ? ui.rulesBoard : '5-6';
  const steps = getGuideSteps(theme, boardType);
  const stepIdx = Math.max(0, Math.min(steps.length - 1, Number(ui.rulesStep) || 0));
  const current = steps[stepIdx];

  const dotsHtml = steps
    .map(
      (_, i) =>
        `<button type="button" class="rules-dot ${i === stepIdx ? 'is-active' : ''}" data-action="rules-goto" data-step="${i}" aria-label="Stap ${i + 1}">${i + 1}</button>`
    )
    .join('');

  return `
    <main class="screen">
      <div class="row-between">
        <span class="row tiny">
          <span class="badge badge-gold">Uitlegmodus</span>
        </span>
        <button type="button" class="btn btn-small btn-ghost" data-action="close-rules">Terug</button>
      </div>

      <header class="brand-header" style="padding:0.65rem 0.6rem;">
        ${artEmblemMain('qr-emblem-mini')}
        <h1 class="brand-title" style="font-size:1.65rem;">Spelregels</h1>
        <p class="brand-tagline">Stapsgewijs uitleggen aan nieuwe spelers</p>
      </header>

      <div class="layout-switch" style="align-self:center;" role="group" aria-label="Weergave spelregels">
        <button type="button" class="layout-switch-btn ${viewMode === 'guide' ? 'is-active' : ''}" data-action="rules-mode" data-mode="guide">Stapsgewijs</button>
        <button type="button" class="layout-switch-btn ${viewMode === 'all' ? 'is-active' : ''}" data-action="rules-mode" data-mode="all">Alles onder elkaar</button>
      </div>

      ${
        viewMode === 'guide'
          ? `
        <div class="rules-dots">${dotsHtml}</div>
        <section class="card card-gold stack">
          <span class="dossier-tag">${escapeHtml(current.kicker)}</span>
          <h2 style="margin:0;">${escapeHtml(current.title)}</h2>
          <div class="rules-say-box">
            <span class="tiny" style="font-weight:700;text-transform:uppercase;color:var(--noir-brass-dark);">Tip voor de uitlegger:</span>
            <span class="small">${escapeHtml(current.say)}</span>
          </div>
          ${current.html}
        </section>

        <div class="btn-grid-2">
          <button type="button" class="btn btn-ghost box-dark-ghost" data-action="rules-prev" ${stepIdx === 0 ? 'disabled' : ''}>← Vorige</button>
          ${
            stepIdx < steps.length - 1
              ? '<button type="button" class="btn btn-primary" data-action="rules-next">Volgende →</button>'
              : '<button type="button" class="btn btn-primary" data-action="close-rules">Klaar — spelen!</button>'
          }
        </div>
      `
          : `
        <div class="stack" style="gap:0.85rem;">
          ${steps
            .map(
              (s) => `
              <section class="card stack">
                <span class="dossier-tag">${escapeHtml(s.kicker)}</span>
                <h2 style="margin:0;">${escapeHtml(s.title)}</h2>
                ${s.html}
              </section>
            `
            )
            .join('')}
        </div>
      `
      }

      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
    </main>
  `;
}

export function renderCheatSheetModal({ theme, boardType = '5-6' }) {
  const leader = theme?.roles?.LEADER?.name || 'Hitler';
  const libPl = teamPlural(theme, 'TEAM_A');
  const fasPl = teamPlural(theme, 'TEAM_B');
  const powers = BOARD_POWERS[boardType] || BOARD_POWERS['5-6'];

  const activePowers = Object.entries(powers)
    .filter(([, pKey]) => Boolean(pKey))
    .map(([slot, pKey]) => {
      const info = getEventHelp(pKey, theme);
      return `
        <div class="rules-power-item">
          <div class="power-medallion rules-medallion-sm">${artPowerIcon(pKey, 'power-svg')}</div>
          <div>
            <strong class="small">F${slot}: ${escapeHtml(info.title)}</strong>
            <p class="tiny muted" style="margin:0.1rem 0 0;">${escapeHtml(info.body)}</p>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="modal-backdrop" data-action="close-cheatsheet-backdrop">
      <div class="modal-sheet card card-gold stack" role="dialog" aria-modal="true" aria-label="Spiekbriefje spelregels">
        <div class="row-between">
          <span class="dossier-tag" style="margin:0;">Spiekbriefje · Bord ${escapeHtml(boardType)}</span>
          <button type="button" class="btn btn-icon btn-ghost" data-action="close-cheatsheet" aria-label="Sluit spiekbriefje">×</button>
        </div>

        <details class="collapsible" open>
          <summary>Winnen &amp; Rol vs. Partijkaart</summary>
          <div class="stack" style="gap:0.35rem;margin-top:0.4rem;">
            <p class="tiny" style="margin:0;"><strong>${escapeHtml(libPl)}:</strong> 5 blauwe wetten <em>óf</em> ${escapeHtml(leader)} neerschieten.</p>
            <p class="tiny" style="margin:0;"><strong>${escapeHtml(fasPl)}:</strong> 6 rode wetten <em>óf</em> ${escapeHtml(leader)} wordt Kanselier bij 3+ rode wetten.</p>
            <p class="tiny muted" style="margin:0;">De <strong>partijkaart</strong> toont alleen Liberaal/Fascist (${escapeHtml(leader)} ziet er dus uit als Fascist). Bij 5–6 spelers kennen ${escapeHtml(leader)} en Fascist elkaar; bij 7–10 weet ${escapeHtml(leader)} het niet.</p>
          </div>
        </details>

        <details class="collapsible">
          <summary>Stemmen, term limits &amp; Chaos</summary>
          <div class="stack" style="gap:0.35rem;margin-top:0.4rem;">
            <p class="tiny" style="margin:0;"><strong>Gelijkspel:</strong> telt als afgewezen (meer dan de helft moet JA stemmen).</p>
            <p class="tiny" style="margin:0;"><strong>Term limits:</strong> vorige verkozen President én Kanselier zijn uitgesloten. <em>5-spelersregel:</em> alleen de vorige Kanselier is uitgesloten.</p>
            <p class="tiny" style="margin:0;"><strong>Chaos (3× afgewezen):</strong> ${escapeHtml(getEventHelp('CHAOS', theme).body)}</p>
          </div>
        </details>

        <details class="collapsible">
          <summary>Liegen, Veto &amp; Stapel</summary>
          <div class="stack" style="gap:0.35rem;margin-top:0.4rem;">
            <p class="tiny" style="margin:0;"><strong>Liegen:</strong> je mag altijd liegen over getrokken/doorgegeven kaarten, spiek-resultaten en onderzoek.</p>
            <p class="tiny" style="margin:0;"><strong>Veto (na 5e F):</strong> ${escapeHtml(getEventHelp('VETO_UNLOCKED', theme).body)}</p>
            <p class="tiny" style="margin:0;"><strong>Opnieuw schudden:</strong> ${escapeHtml(getEventHelp('RESHUFFLE', theme).body)}</p>
          </div>
        </details>

        <details class="collapsible" open>
          <summary>Machten op dit bord (${escapeHtml(boardType)})</summary>
          <div class="rules-powers-list" style="margin-top:0.45rem;">${activePowers}</div>
        </details>

        <details class="collapsible">
          <summary>Uitgeschakeld (dood)</summary>
          <p class="tiny" style="margin:0.4rem 0 0;">Je mag niet meer praten, gebaren maken, stemmen of genomineerd worden. Als je niet ${escapeHtml(leader)} was, blijft je rol geheim.</p>
        </details>

        <button type="button" class="btn btn-primary btn-full" data-action="close-cheatsheet">Sluit spiekbriefje</button>
      </div>
    </div>
  `;
}