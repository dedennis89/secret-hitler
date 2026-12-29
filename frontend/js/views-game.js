import { artPolicyEmblem, artPowerIcon, artTokenIcon, artWaxSeal } from './art.js';
import { isHapticsEnabled, isSoundEnabled } from './feedback.js';
import {
  escapeHtml,
  getPlayerName,
  policyLabel,
  policyShort,
  powerShort,
  powerTitle,
  roleName,
  teamName,
  teamPlural,
} from './helpers.js';
import { renderTimerTrigger, renderTimerWidget } from './timer.js';
import { renderRecapSection } from './views-recap.js';
import { getEventHelp } from './views-rules.js';

function isPlayersTurn(state) {
  const me = state.me;
  if (!me || state.paused || state.phase === 'GAME_OVER') return false;
  const isPres = me.id === state.government.presidentId && me.alive;
  const isChanc = me.id === state.government.chancellorId && me.alive;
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

function renderHoldCard({
  holdId,
  coverStamp = 'Vertrouwelijk',
  coverTitle,
  coverHint,
  sealVariant = 'wax',
  secretHtml,
  revealTeamClass = '',
  activeHoldId,
}) {
  const revealed = activeHoldId === holdId;
  return `
    <button
      type="button"
      class="hold-card ${revealed ? `is-revealed ${revealTeamClass}` : ''}"
      data-hold-id="${escapeHtml(holdId)}"
      aria-label="${escapeHtml(coverTitle)}"
    >
      <div class="hold-cover">
        <div class="hold-stamp-top">${escapeHtml(coverStamp)}</div>
        ${artWaxSeal(sealVariant, 'art-wax-seal')}
        <div class="display" style="font-size:1.15rem;margin-bottom:0.2rem;">${escapeHtml(coverTitle)}</div>
        <div class="tiny" style="opacity:0.82;">${escapeHtml(coverHint || 'Houd ingedrukt om te openen · laat los om te sluiten')}</div>
      </div>
      <div class="hold-secret">${secretHtml}</div>
    </button>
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
    <button type="button" class="decree-card ${teamCls} ${selCls}" data-action="select-card" data-idx="${idx}">
      <span class="decree-kicker">${escapeHtml(kicker)}</span>
      ${artPolicyEmblem(teamKey, 'art-policy-emblem')}
      <span class="decree-title">${escapeHtml(policyLabel(theme, teamKey))}</span>
    </button>
  `;
}

function renderGovTicket(presName, chancName, posPres, posChanc) {
  return `
    <div class="gov-ticket">
      <div class="gov-seat">
        <span class="gov-seat-role">${artTokenIcon('president')} ${escapeHtml(posPres)}</span>
        <span class="gov-seat-name">${escapeHtml(presName)}</span>
      </div>
      <div class="gov-joiner">+</div>
      <div class="gov-seat">
        <span class="gov-seat-role">${artTokenIcon('chancellor')} ${escapeHtml(posChanc)}</span>
        <span class="gov-seat-name">${escapeHtml(chancName)}</span>
      </div>
    </div>
  `;
}

function renderRoleSecret(state, theme) {
  const me = state.me;
  if (!me?.role) return '<p class="muted">Rollen worden uitgedeeld zodra het spel start.</p>';
  const roleInfo = theme?.roles?.[me.role] || {};
  const leaderKnows = Boolean(state.config?.leaderKnowsAllies);
  let extraNote = roleInfo.knowledgeNote || '';
  if (me.role === 'LEADER') {
    extraNote = leaderKnows ? roleInfo.knowsAlliesNote || '' : roleInfo.blindLeaderNote || '';
  }

  const alliesHtml =
    me.knownTeammates?.length > 0
      ? `
        <div style="margin-top:0.65rem;padding-top:0.55rem;border-top:1px solid rgba(255,255,255,0.35);">
          <div class="tiny" style="font-weight:700;text-transform:uppercase;margin-bottom:0.25rem;">Bekende teamgenoten</div>
          ${me.knownTeammates
            .map((t) => `<div><strong>${escapeHtml(t.name)}</strong> — ${escapeHtml(roleName(theme, t.role))}</div>`)
            .join('')}
        </div>
      `
      : '';

  return `
    <div class="secret-sheet">
      ${artPolicyEmblem(me.party || 'TEAM_A', 'secret-watermark')}
      <div class="secret-sheet-body">
        <div class="secret-kicker">Geheime rol</div>
        <div class="secret-role-title">${escapeHtml(roleName(theme, me.role))}</div>
        <div class="small" style="opacity:0.95;">${escapeHtml(roleInfo.summary || '')}</div>
        ${extraNote ? `<div class="tiny" style="margin-top:0.4rem;opacity:0.9;">${escapeHtml(extraNote)}</div>` : ''}
        ${alliesHtml}
      </div>
    </div>
  `;
}

function renderPartySecret(state, theme) {
  const me = state.me;
  if (!me?.party) return '';
  return `
    <div class="secret-sheet">
      ${artPolicyEmblem(me.party, 'secret-watermark')}
      <div class="secret-sheet-body">
        <div class="secret-kicker">Partijkaart</div>
        <div class="secret-role-title">${escapeHtml(teamName(theme, me.party))}</div>
        <div class="tiny" style="opacity:0.9;">${escapeHtml(theme?.contextualRules?.partyCardHint || '')}</div>
      </div>
    </div>
  `;
}

function renderContextualBanners(state, theme) {
  const rules = theme?.contextualRules || {};
  const aliveCount = state.players.filter((p) => p.alive).length;
  const items = [];

  if (state.paused) {
    items.push('<div class="rule-banner danger">Spel is gepauzeerd door de host.</div>');
  }
  if (state.me && !state.me.alive) {
    items.push(`<div class="rule-banner danger">${escapeHtml(rules.executedPlayer || 'Je bent uitgeschakeld.')}</div>`);
  }
  if (state.board.dangerZone && state.phase !== 'GAME_OVER') {
    items.push(
      `<div class="rule-banner danger">${escapeHtml(rules.dangerZone || '')}${renderInlineHelp('DANGER_ZONE', theme, 'Meer uitleg')}</div>`
    );
  }
  if (state.board.vetoUnlocked && state.phase !== 'GAME_OVER') {
    items.push(
      `<div class="rule-banner info">${escapeHtml(rules.vetoUnlocked || '')}${renderInlineHelp('VETO_UNLOCKED', theme, 'Hoe werkt Veto?')}</div>`
    );
  }
  if (state.board.electionTracker === 2 && state.phase !== 'GAME_OVER') {
    items.push(
      `<div class="rule-banner danger">${escapeHtml(rules.chaosWarning || '')}${renderInlineHelp('CHAOS', theme, 'Wat doet Chaos?')}</div>`
    );
  }
  if (aliveCount <= 5 && state.phase === 'NOMINATION') {
    items.push(
      `<div class="rule-banner info">${escapeHtml(rules.fivePlayerTermLimit || '')}${renderInlineHelp('FIVE_PLAYER_RULE', theme, 'Uitleg 5-spelersregel')}</div>`
    );
  }
  if (state.board.reshuffledThisRound && state.phase !== 'GAME_OVER') {
    items.push(
      `<div class="rule-banner info box-reshuffle-banner"><strong>Trekstapel opnieuw geschud (&lt; 3 kaarten over)</strong>${renderInlineHelp('RESHUFFLE', theme, 'Hoe werkt opnieuw schudden?')}</div>`
    );
  }
  return items.join('');
}

function renderBoardsCard(state, theme) {
  const powers = state.board.powers || {};
  const libSlots = Array.from({ length: 5 }, (_, i) => {
    const filled = i < state.board.enacted.TEAM_A;
    const isWin = i === 4;
    return `<div class="track-slot ${filled ? 'filled-a' : ''}">${filled ? escapeHtml(policyShort(theme, 'TEAM_A')) : isWin ? 'WINST' : i + 1}</div>`;
  }).join('');

  const fasSlots = Array.from({ length: 6 }, (_, i) => {
    const slotNum = i + 1;
    const filled = i < state.board.enacted.TEAM_B;
    const pKey = powers[slotNum];
    let label = slotNum === 6 ? 'WINST' : pKey ? powerShort(theme, pKey) : String(slotNum);
    if (slotNum === 5) label = `${label} +V`;
    return `
      <div class="track-slot ${filled ? 'filled-b' : ''}">
        ${!filled && pKey ? artPowerIcon(pKey, 'power-svg') : ''}
        <span>${escapeHtml(filled ? policyShort(theme, 'TEAM_B') : label)}</span>
      </div>
    `;
  }).join('');

  const dots = [1, 2, 3]
    .map(
      (n) =>
        `<span class="tracker-dot ${n <= state.board.electionTracker ? 'is-active' : ''} ${n === 3 ? 'is-chaos' : ''}">${n}</span>`
    )
    .join('');

  return `
    <section class="card stack">
      <div>
        <div class="row-between" style="margin-bottom:0.35rem;">
          <h3 style="color:var(--noir-teal-deep);margin:0;">${escapeHtml(teamPlural(theme, 'TEAM_A'))}</h3>
          <span class="badge badge-a">${state.board.enacted.TEAM_A} / 5</span>
        </div>
        <div class="track track-5">${libSlots}</div>
      </div>

      <div>
        <div class="row-between" style="margin-bottom:0.35rem;">
          <h3 style="color:var(--noir-crimson-deep);margin:0;">${escapeHtml(teamPlural(theme, 'TEAM_B'))} (${escapeHtml(state.board.type)})</h3>
          <span class="badge badge-b">${state.board.enacted.TEAM_B} / 6</span>
        </div>
        <div class="track track-6">${fasSlots}</div>
      </div>

      <div class="row-between" style="padding-top:0.35rem;border-top:1px solid #c6ae82;">
        <div class="row" style="gap:0.5rem;">
          <span class="tiny muted" style="font-weight:700;text-transform:uppercase;">Tracker</span>
          <div class="tracker-rail" style="margin-top:0;">${dots}</div>
        </div>
        <div class="tiny muted" style="font-weight:600;">
          Trek: <strong>${state.board.drawPileCount}</strong> · Afleg: <strong>${state.board.discardPileCount}</strong>
        </div>
      </div>
    </section>
  `;
}

function renderPowerHeader(powerKey, title, tagClass = 'is-team-b') {
  return `
    <span class="dossier-tag ${tagClass}">Presidentiële macht</span>
    <div class="power-header">
      <div class="power-medallion">${artPowerIcon(powerKey, 'power-svg')}</div>
      <h2 style="margin:0;">${escapeHtml(title)}</h2>
    </div>
  `;
}

function renderActionView({ state, theme, ui }) {
  const me = state.me;
  const presId = state.government.presidentId;
  const chancId = state.government.chancellorId;
  const presName = getPlayerName(state, presId);
  const chancName = getPlayerName(state, chancId);
  const isPres = Boolean(me && me.id === presId && me.alive);
  const isChanc = Boolean(me && me.id === chancId && me.alive);
  const isHost = Boolean(me?.isHost);
  const phase = state.phase;
  const posPres = theme?.positions?.president || 'President';
  const posChanc = theme?.positions?.chancellor || 'Kanselier';
  const votesLabel = theme?.votes || { JA: 'JA!', NEIN: 'NEIN!' };

  if (phase === 'NIGHT_REVEAL') {
    const readyCount = state.players.filter((p) => p.ready).length;
    const total = state.players.length;
    const revealTeamClass = me?.party === 'TEAM_A' ? 'reveal-team-a' : 'reveal-team-b';
    return `
      <section class="card card-gold stack">
        <span class="dossier-tag">Nachtfase · Geheim</span>
        <h2>Open je persoonsdossier</h2>
        <p class="small muted" style="margin:0;">Houd de lakzegel ingedrukt om je geheime rol (en eventuele teamgenoten) te lezen. Laat los om direct te verbergen.</p>
        ${renderHoldCard({
          holdId: 'night-role',
          coverStamp: 'Strikt vertrouwelijk',
          coverTitle: 'Mijn geheime dossier',
          coverHint: 'Houd ingedrukt · laat los om te sluiten',
          sealVariant: 'wax',
          secretHtml: renderRoleSecret(state, theme),
          revealTeamClass,
          activeHoldId: ui.activeHoldId,
        })}
        <button type="button" class="btn btn-primary btn-full" data-action="reveal-ready" ${me?.ready ? 'disabled' : ''}>
          ${me?.ready ? 'Wachten op de overige spelers…' : 'Gezien, ik ben klaar'}
        </button>
        <div class="row-between tiny muted">
          <span><strong>${readyCount} / ${total}</strong> dossiers gelezen</span>
          ${isHost ? '<button type="button" class="btn btn-small btn-ghost" data-action="force-reveal">Forceer start</button>' : ''}
        </div>
      </section>
    `;
  }

  if (phase === 'NOMINATION') {
    if (!isPres) {
      return `
        <section class="card stack center">
          <span class="dossier-tag" style="align-self:center;">Ronde ${state.roundNumber} · Nominatie</span>
          <h2>${escapeHtml(presName)} is ${escapeHtml(posPres)}</h2>
          <div class="gov-seat" style="margin:0.15rem 0;">
            <span class="gov-seat-role">${artTokenIcon('president')} Huidige ${escapeHtml(posPres)}</span>
            <span class="gov-seat-name">${escapeHtml(presName)}</span>
          </div>
          <p class="small muted" style="margin:0;">${escapeHtml(presName)} kiest nu een ${escapeHtml(posChanc)}kandidaat.</p>
          ${
            state.government.isSpecialElection
              ? `<div class="rule-banner info" style="text-align:left;">Speciale verkiezing actief. Hierna gaat de normale volgorde weer verder.${renderInlineHelp('SPECIAL_ELECTION', theme, 'Meer uitleg')}</div>`
              : ''
          }
        </section>
      `;
    }

    const aliveCount = state.players.filter((p) => p.alive).length;
    const eligibleSet = new Set(state.eligibleChancellorIds);
    const leaderName = theme?.roles?.LEADER?.name || 'Hitler';
    const items = state.players
      .map((p) => {
        const eligible = eligibleSet.has(p.id);
        let reason = '';
        if (!p.alive) reason = 'Uitgeschakeld';
        else if (p.id === me.id) reason = 'Jij';
        else if (p.id === state.government.lastElectedChancellorId) reason = `Vorige ${posChanc}`;
        else if (aliveCount > 5 && p.id === state.government.lastElectedPresidentId) reason = `Vorige ${posPres}`;
        const selected = ui.selectedTarget === p.id;
        const verifiedBadge =
          eligible && state.board.dangerZone && p.verifiedNotLeader
            ? `<span class="badge badge-a">Niet ${escapeHtml(leaderName)}</span>`
            : '';
        return `
          <button type="button" class="choice-btn ${selected ? 'is-selected' : ''}" data-action="select-target" data-id="${escapeHtml(p.id)}" ${eligible ? '' : 'disabled'}>
            <span>${escapeHtml(p.name)}</span>
            <span class="row" style="gap:0.25rem;flex-wrap:wrap;justify-content:flex-end;">
              ${verifiedBadge}
              ${reason ? `<span class="badge badge-muted">${escapeHtml(reason)}</span>` : eligible ? '<span class="badge badge-a">Kiesbaar</span>' : ''}
            </span>
          </button>
        `;
      })
      .join('');

    return `
      <section class="card card-gold stack">
        <span class="dossier-tag">${artTokenIcon('president')} Jij bent ${escapeHtml(posPres)}</span>
        <h2>${escapeHtml(theme?.positions?.nominationTitle || 'Kies een Kanselierskandidaat')}</h2>
        <div class="choice-list">${items}</div>
        <button type="button" class="btn btn-primary btn-full" data-action="confirm-nominate" ${ui.selectedTarget ? '' : 'disabled'}>
          ${ui.selectedTarget ? `Nomineer ${escapeHtml(getPlayerName(state, ui.selectedTarget))}` : 'Selecteer een speler'}
        </button>
      </section>
    `;
  }

  if (phase === 'VOTING') {
    const alive = state.players.filter((p) => p.alive);
    const votedCount = alive.filter((p) => p.hasVoted).length;
    const canVote = Boolean(me?.alive && !me.hasVoted);
    return `
      <section class="card card-gold stack">
        <span class="dossier-tag">Ronde ${state.roundNumber} · Stemming</span>
        ${renderGovTicket(presName, chancName, posPres, posChanc)}
        <div class="rule-banner">${escapeHtml(theme?.contextualRules?.tieRejected || '')}</div>

        ${
          me?.alive
            ? me.hasVoted
              ? `<div class="vote-envelope is-sealed" style="padding:0.9rem;">
                  <div class="display" style="font-size:1.15rem;">Stem verzegeld</div>
                  <span class="vote-seal-dot" style="width:16px;height:16px;margin:0.35rem auto;"></span>
                  <div class="tiny muted">Wachten op de rest (${votedCount}/${alive.length}).</div>
                </div>`
              : `
                <div class="vote-grid">
                  <button type="button" class="btn btn-team-a vote-btn ${ui.confirmVote === 'JA' ? 'is-selected' : ''}" data-action="cast-vote" data-vote="JA" ${canVote ? '' : 'disabled'}>
                    <span>${ui.confirmVote === 'JA' ? `Bevestig ${escapeHtml(votesLabel.JA)}` : escapeHtml(votesLabel.JA)}</span>
                    <span class="vote-btn-sub">${ui.confirmVote === 'JA' ? 'Tik nogmaals om te stemmen' : 'Voorstel steunen'}</span>
                  </button>
                  <button type="button" class="btn btn-team-b vote-btn ${ui.confirmVote === 'NEIN' ? 'is-selected' : ''}" data-action="cast-vote" data-vote="NEIN" ${canVote ? '' : 'disabled'}>
                    <span>${ui.confirmVote === 'NEIN' ? `Bevestig ${escapeHtml(votesLabel.NEIN)}` : escapeHtml(votesLabel.NEIN)}</span>
                    <span class="vote-btn-sub">${ui.confirmVote === 'NEIN' ? 'Tik nogmaals om te stemmen' : 'Afwijzen'}</span>
                  </button>
                </div>
                ${
                  ui.confirmVote
                    ? '<p class="tiny muted center" style="margin:0;">Tik nogmaals op je keuze om je stem definitief uit te brengen.</p>'
                    : ''
                }
              `
            : ''
        }

        <div class="deco-divider">Stembus · ${votedCount}/${alive.length}</div>
        <div class="vote-envelope-grid">
          ${alive
            .map(
              (p) => `
              <div class="vote-envelope ${p.hasVoted ? 'is-sealed' : ''}" aria-label="${escapeHtml(p.name)}: ${p.hasVoted ? 'gestemd' : 'wacht op stem'}">
                <div>${escapeHtml(p.name)}</div>
                ${p.hasVoted ? '<div class="row" style="justify-content:center;gap:0.25rem;margin-top:0.12rem;"><span class="vote-seal-dot" aria-hidden="true"></span><span class="tiny">Gestemd</span></div>' : '<div class="tiny">Wacht…</div>'}
              </div>
            `
            )
            .join('')}
        </div>
      </section>
    `;
  }

  if (phase === 'VOTE_REVEAL') {
    const res = state.voteReveal;
    const passed = Boolean(res?.passed);
    const isTie = !passed && (res?.jaCount ?? 0) === (res?.neinCount ?? 0);
    const triggersChaos = !passed && state.board.electionTracker >= 2;
    const voteRows = state.players
      .filter((p) => p.alive || res?.votes?.[p.id])
      .map((p) => {
        const v = res?.votes?.[p.id];
        const cls = v === 'JA' ? 'is-ja' : 'is-nein';
        const chipCls = v === 'JA' ? 'vote-chip-ja' : 'vote-chip-nein';
        const lbl = v === 'JA' ? votesLabel.JA : votesLabel.NEIN;
        return `
          <div class="ballot-tile ${cls}">
            <strong class="small">${escapeHtml(p.name)}</strong>
            <span class="${chipCls}">${escapeHtml(lbl)}</span>
          </div>
        `;
      })
      .join('');
    return `
      <section class="card ${passed ? 'card-team-a' : 'card-team-b'} stack">
        <div class="row-between">
          <span class="stamp stamp-slam ${passed ? 'stamp-pass' : 'stamp-reject'}">${passed ? 'Aangenomen' : 'Afgewezen'}</span>
          <span class="badge badge-ink">${res?.jaCount ?? 0} ${escapeHtml(votesLabel.JA)} · ${res?.neinCount ?? 0} ${escapeHtml(votesLabel.NEIN)}</span>
        </div>
        ${renderGovTicket(presName, chancName, posPres, posChanc)}
        ${
          !passed
            ? `<div class="rule-banner danger">${
                isTie ? '<strong>Gelijkspel = afgewezen</strong> (meer dan de helft moet JA! stemmen). ' : 'Verkiezing afgewezen — '
              }${
                triggersChaos
                  ? '<strong>Doorgaan activeert direct Chaos (3/3)!</strong> De bovenste beleidskaart wordt open gelegd.'
                  : 'Election Tracker gaat +1.'
              }${renderInlineHelp('CHAOS', theme, 'Wat gebeurt er bij 3/3?')}</div>`
            : ''
        }
        <div class="ballot-grid">${voteRows}</div>
        ${
          isPres || isHost
            ? `<button type="button" class="btn btn-primary btn-full" data-action="advance-vote-reveal">${triggersChaos ? 'Doorgaan → Chaos uitvoeren' : 'Doorgaan'}</button>`
            : `<p class="tiny muted center" style="margin:0;">Wachten tot ${escapeHtml(presName)} of de host doorgaat…</p>`
        }
      </section>
    `;
  }

  if (phase === 'LEGISLATIVE_PRES') {
    const cards = state.private?.legislativeCards;
    const silence = theme?.contextualRules?.legislativeSilence || '';
    return `
      <section class="card card-gold stack">
        <span class="dossier-tag">Wetgeving · ${escapeHtml(posPres)}</span>
        ${silence ? `<div class="rule-banner info">${escapeHtml(silence)}</div>` : ''}
        ${
          state.government.verifiedNotLeader
            ? `<div class="rule-banner info">${escapeHtml(theme?.contextualRules?.verifiedNotLeader || '')}${renderInlineHelp('VERIFIED_NOT_LEADER', theme, 'Waarom zeker?')}</div>`
            : ''
        }
        ${
          isPres && Array.isArray(cards)
            ? `
              <h2>Leg 1 kaart in het geheim af</h2>
              <p class="small muted" style="margin:0;">De andere 2 decreten gaan gesloten door naar ${escapeHtml(chancName)} (${escapeHtml(posChanc)}).</p>
              <div class="policy-grid-3">
                ${cards
                  .map((c, idx) =>
                    renderDecreeCard({
                      teamKey: c,
                      idx,
                      selected: ui.selectedCardIdx === idx,
                      theme,
                    })
                  )
                  .join('')}
              </div>
              <button type="button" class="btn btn-danger btn-full" data-action="confirm-pres-discard" ${ui.selectedCardIdx !== null ? '' : 'disabled'}>
                ${ui.selectedCardIdx !== null ? `Leg ${escapeHtml(policyLabel(theme, cards[ui.selectedCardIdx]))} in het geheim af` : 'Tik een kaart aan'}
              </button>
            `
            : `
              <h2 class="center">${escapeHtml(presName)} kiest 1 van 3…</h2>
              <div class="card-back-hand">
                <div class="card-back-tall"></div>
                <div class="card-back-tall"></div>
                <div class="card-back-tall"></div>
              </div>
              <p class="small muted center" style="margin:0;">De ${escapeHtml(posPres)} bekijkt in stilte 3 decreten en legt er 1 in het geheim af.</p>
            `
        }
      </section>
    `;
  }

  if (phase === 'LEGISLATIVE_CHANC') {
    const cards = state.private?.legislativeCards;
    const canVeto = isChanc && state.board.vetoUnlocked && !state.government.vetoRequestedThisRound;
    const silence = theme?.contextualRules?.legislativeSilence || '';
    return `
      <section class="card card-gold stack">
        <span class="dossier-tag">Wetgeving · ${escapeHtml(posChanc)}</span>
        ${silence ? `<div class="rule-banner info">${escapeHtml(silence)}</div>` : ''}
        ${
          state.government.verifiedNotLeader
            ? `<div class="rule-banner info">${escapeHtml(theme?.contextualRules?.verifiedNotLeader || '')}${renderInlineHelp('VERIFIED_NOT_LEADER', theme, 'Waarom zeker?')}</div>`
            : ''
        }
        ${
          isChanc && Array.isArray(cards)
            ? `
              <h2>Kies 1 wet om door te voeren</h2>
              <p class="small muted" style="margin:0;">Het andere decreet gaat in het geheim op de aflegstapel.</p>
              <div class="policy-grid-2">
                ${cards
                  .map((c, idx) =>
                    renderDecreeCard({
                      teamKey: c,
                      idx,
                      selected: ui.selectedCardIdx === idx,
                      theme,
                    })
                  )
                  .join('')}
              </div>
              <button type="button" class="btn btn-primary btn-full" data-action="confirm-chanc-enact" ${ui.selectedCardIdx !== null ? '' : 'disabled'}>
                ${ui.selectedCardIdx !== null ? `Voer ${escapeHtml(policyLabel(theme, cards[ui.selectedCardIdx]))} uit` : 'Tik een kaart aan'}
              </button>
              ${
                canVeto
                  ? `<button type="button" class="btn btn-ghost btn-full" data-action="request-veto">${ui.confirmVeto ? 'Bevestig: Veto aanvragen' : 'Veto aanvragen'}</button>`
                  : ''
              }
            `
            : `
              <h2 class="center">${escapeHtml(chancName)} kiest 1 van 2…</h2>
              <div class="card-back-hand">
                <div class="card-back-tall"></div>
                <div class="card-back-tall"></div>
              </div>
              <p class="small muted center" style="margin:0;">De ${escapeHtml(posChanc)} kiest welke wet er nu op het bord komt.</p>
            `
        }
      </section>
    `;
  }

  if (phase === 'VETO_RESPONSE') {
    const confirmApprove = ui.confirmVetoResp === 'approve';
    const confirmReject = ui.confirmVetoResp === 'reject';
    return `
      <section class="card card-warn stack center">
        <span class="dossier-tag" style="align-self:center;">Vetorecht</span>
        <div><span class="stamp stamp-gold stamp-slam">Veto aangevraagd</span></div>
        <p class="small" style="margin:0;">Gaat ${escapeHtml(presName)} akkoord? Dan gaan beide decreten weg en stijgt de Election Tracker met 1. Bij weigering moet ${escapeHtml(chancName)} alsnog een wet doorvoeren.</p>
        ${
          state.board.electionTracker === 2
            ? '<div class="rule-banner danger" style="text-align:left;">Let op: tracker staat op 2 — akkoord gaan triggert direct <strong>Chaos</strong>!</div>'
            : ''
        }
        ${renderInlineHelp('VETO_UNLOCKED', theme, 'Hoe werkt het vetorecht?')}
        ${
          isPres
            ? `
              <div class="btn-grid-2">
                <button type="button" class="btn btn-danger" data-action="respond-veto" data-approved="true">
                  ${confirmApprove ? 'Bevestig: Akkoord (Veto)' : 'Akkoord (Veto)'}
                </button>
                <button type="button" class="btn btn-primary" data-action="respond-veto" data-approved="false">
                  ${confirmReject ? 'Bevestig: Weiger veto' : 'Weiger veto'}
                </button>
              </div>
              ${
                confirmApprove || confirmReject
                  ? '<p class="tiny muted" style="margin:0;">Tik nogmaals op je keuze om te bevestigen.</p>'
                  : ''
              }
            `
            : `<p class="tiny muted" style="margin:0;">Wachten op reactie van ${escapeHtml(presName)}…</p>`
        }
      </section>
    `;
  }

  if (phase === 'EXEC_INVESTIGATE') {
    const info = theme?.powers?.INVESTIGATE || {};
    const validSet = new Set(state.investigablePlayerIds);
    return `
      <section class="card card-team-b stack">
        ${renderPowerHeader('INVESTIGATE', info.title || 'Onderzoek loyaliteit')}
        <div class="rule-banner">${escapeHtml(info.ruleText || '')}${renderInlineHelp('INVESTIGATE', theme, 'Meer uitleg')}</div>
        ${
          isPres
            ? `
              <div class="choice-list">
                ${state.players
                  .map((p) => {
                    const ok = validSet.has(p.id);
                    const badge = !p.alive ? 'Uitgeschakeld' : p.id === me.id ? 'Jij' : p.wasInvestigated ? 'Al onderzocht' : '';
                    return `
                      <button type="button" class="choice-btn ${ui.selectedTarget === p.id ? 'is-selected' : ''}" data-action="select-target" data-id="${escapeHtml(p.id)}" ${ok ? '' : 'disabled'}>
                        <span>${escapeHtml(p.name)}</span>
                        ${badge ? `<span class="badge badge-muted">${escapeHtml(badge)}</span>` : ''}
                      </button>
                    `;
                  })
                  .join('')}
              </div>
              <button type="button" class="btn btn-primary btn-full" data-action="confirm-investigate" ${ui.selectedTarget ? '' : 'disabled'}>
                ${
                  ui.selectedTarget
                    ? ui.confirmInvestigate
                      ? `Bevestig onderzoek van ${escapeHtml(getPlayerName(state, ui.selectedTarget))}`
                      : `Onderzoek ${escapeHtml(getPlayerName(state, ui.selectedTarget))}`
                    : 'Selecteer een speler'
                }
              </button>
              ${
                ui.confirmInvestigate
                  ? '<p class="tiny muted center" style="margin:0;">Iedere speler mag maar 1× onderzocht worden — tik nogmaals om te bevestigen.</p>'
                  : ''
              }
            `
            : `<p class="small muted" style="margin:0;">${escapeHtml(presName)} kiest een speler om privé te onderzoeken…</p>`
        }
      </section>
    `;
  }

  if (phase === 'EXEC_INVESTIGATE_RESULT') {
    const targetId = state.private?.investigation?.targetId;
    const targetName = getPlayerName(state, targetId);
    const party = state.private?.investigation?.party;
    return `
      <section class="card card-team-b stack">
        ${renderPowerHeader('INVESTIGATE', 'Privé-inspectie')}
        <p class="small" style="margin:0;"><strong>${escapeHtml(presName)}</strong> inspecteert het dossier van <strong>${escapeHtml(targetName)}</strong>.</p>
        ${
          isPres && party
            ? `
              ${renderHoldCard({
                holdId: 'investigate-result',
                coverStamp: 'Alleen voor jou',
                coverTitle: `Dossier: ${targetName}`,
                coverHint: 'Houd ingedrukt om de partijkaart te zien',
                sealVariant: 'wax',
                secretHtml: `
                  <div class="secret-sheet">
                    ${artPolicyEmblem(party, 'secret-watermark')}
                    <div class="secret-sheet-body">
                      <div class="secret-kicker">Partijkaart van ${escapeHtml(targetName)}</div>
                      <div class="secret-role-title">${escapeHtml(teamName(theme, party))}</div>
                      <div class="tiny" style="opacity:0.9;">${escapeHtml(theme?.contextualRules?.partyCardHint || '')}</div>
                    </div>
                  </div>
                `,
                revealTeamClass: party === 'TEAM_A' ? 'reveal-team-a' : 'reveal-team-b',
                activeHoldId: ui.activeHoldId,
              })}
              <button type="button" class="btn btn-primary btn-full" data-action="ack-investigate">Klaar &amp; verder</button>
            `
            : `<p class="small muted" style="margin:0;">Wachten tot ${escapeHtml(presName)} het resultaat heeft bekeken…</p>`
        }
      </section>
    `;
  }

  if (phase === 'EXEC_PEEK') {
    const peek = state.private?.peekCards;
    const info = theme?.powers?.PEEK || {};
    return `
      <section class="card card-team-b stack">
        ${renderPowerHeader('PEEK', info.title || 'Beleid spieken')}
        <div class="rule-banner">${escapeHtml(info.ruleText || '')}${renderInlineHelp('PEEK', theme, 'Meer uitleg')}</div>
        ${
          isPres && Array.isArray(peek)
            ? renderHoldCard({
                holdId: 'peek-cards',
                coverStamp: 'Geheime inzage',
                coverTitle: 'Bovenste 3 kaarten',
                coverHint: 'Houd ingedrukt · volgorde boven → onder',
                sealVariant: 'gold',
                secretHtml: `
                  <div class="secret-kicker" style="margin-bottom:0.5rem;">Volgende 3 decreten (boven → onder)</div>
                  <div class="policy-grid-3">
                    ${peek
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
                `,
                activeHoldId: ui.activeHoldId,
              }) +
              '<button type="button" class="btn btn-primary btn-full" data-action="ack-peek">Klaar &amp; verder</button>'
            : `<p class="small muted" style="margin:0;">${escapeHtml(presName)} bekijkt in stilte de bovenste 3 kaarten…</p>`
        }
      </section>
    `;
  }

  if (phase === 'EXEC_SPECIAL') {
    const info = theme?.powers?.SPECIAL_ELECTION || {};
    return `
      <section class="card card-team-b stack">
        ${renderPowerHeader('SPECIAL_ELECTION', info.title || 'Speciale verkiezing')}
        <div class="rule-banner">${escapeHtml(info.ruleText || '')}${renderInlineHelp('SPECIAL_ELECTION', theme, 'Meer uitleg')}</div>
        ${
          isPres
            ? `
              <div class="choice-list">
                ${state.players
                  .map((p) => {
                    const ok = p.alive && p.id !== me.id;
                    return `
                      <button type="button" class="choice-btn ${ui.selectedTarget === p.id ? 'is-selected' : ''}" data-action="select-target" data-id="${escapeHtml(p.id)}" ${ok ? '' : 'disabled'}>
                        <span>${escapeHtml(p.name)}</span>
                        ${!p.alive ? '<span class="badge badge-muted">Uitgeschakeld</span>' : p.id === me.id ? '<span class="badge badge-muted">Jij</span>' : ''}
                      </button>
                    `;
                  })
                  .join('')}
              </div>
              <button type="button" class="btn btn-primary btn-full" data-action="confirm-special" ${ui.selectedTarget ? '' : 'disabled'}>
                ${ui.selectedTarget ? `Wijs ${escapeHtml(getPlayerName(state, ui.selectedTarget))} aan` : 'Selecteer een speler'}
              </button>
            `
            : `<p class="small muted" style="margin:0;">${escapeHtml(presName)} kiest de volgende speciale ${escapeHtml(posPres)}…</p>`
        }
      </section>
    `;
  }

  if (phase === 'EXEC_KILL') {
    const info = theme?.powers?.EXECUTION || {};
    return `
      <section class="card card-danger stack">
        ${renderPowerHeader('EXECUTION', info.title || 'Executie', 'is-danger')}
        <div class="rule-banner danger">${escapeHtml(info.ruleText || '')}${renderInlineHelp('EXECUTION', theme, 'Wat gebeurt er als je Hitler neerschiet?')}</div>
        ${
          isPres
            ? `
              <div class="choice-list">
                ${state.players
                  .map((p) => {
                    const ok = p.alive && p.id !== me.id;
                    return `
                      <button type="button" class="choice-btn ${ui.selectedTarget === p.id ? 'is-selected' : ''}" data-action="select-target" data-id="${escapeHtml(p.id)}" ${ok ? '' : 'disabled'}>
                        <span>${escapeHtml(p.name)}</span>
                        ${!p.alive ? '<span class="badge badge-muted">Al dood</span>' : p.id === me.id ? '<span class="badge badge-muted">Jij</span>' : ''}
                      </button>
                    `;
                  })
                  .join('')}
              </div>
              <button type="button" class="btn btn-danger btn-full" data-action="confirm-execute" ${ui.selectedTarget ? '' : 'disabled'}>
                ${
                  ui.selectedTarget
                    ? ui.confirmExecute
                      ? `Bevestig executie van ${escapeHtml(getPlayerName(state, ui.selectedTarget))}`
                      : `Executeer ${escapeHtml(getPlayerName(state, ui.selectedTarget))}`
                    : 'Selecteer een speler'
                }
              </button>
            `
            : `<p class="small muted" style="margin:0;">${escapeHtml(presName)} kiest een speler om te executeren…</p>`
        }
      </section>
    `;
  }

  if (phase === 'GAME_OVER') {
    return renderRecapSection({ state, theme, isHost, showRematch: true });
  }

  return `<section class="card"><p>Onbekende fase: ${escapeHtml(phase)}</p></section>`;
}

function renderBoardAndLogTab({ state, theme, ui }) {
  const isHost = Boolean(state.me?.isHost);
  const presId = state.government.presidentId;
  const chancId = state.government.chancellorId;
  const soundOn = isSoundEnabled();
  const hapticsOn = isHapticsEnabled();

  const leader = theme?.roles?.LEADER?.name || 'Hitler';
  const votesLabel = theme?.votes || { JA: 'JA!', NEIN: 'NEIN!' };

  const roster = state.players
    .map((p, idx) => {
      const badges = [];
      if (p.id === presId) {
        badges.push(`<span class="badge badge-gold">${artTokenIcon('president')} ${escapeHtml(theme?.positions?.president || 'Pres')}</span>`);
      }
      if (p.id === chancId) {
        badges.push(`<span class="badge badge-ink">${artTokenIcon('chancellor')} ${escapeHtml(theme?.positions?.chancellor || 'Kans')}</span>`);
      }
      if (p.id === state.government.lastElectedPresidentId) badges.push('<span class="badge badge-muted">Ex-P</span>');
      if (p.id === state.government.lastElectedChancellorId) badges.push('<span class="badge badge-muted">Ex-K</span>');
      if (p.wasInvestigated) {
        const byName = p.investigatedById ? getPlayerName(state, p.investigatedById) : '';
        const invLabel =
          byName && byName !== 'Onbekend'
            ? `Onderzocht door ${byName}`
            : 'Onderzocht';
        badges.push(`<span class="badge badge-b">${escapeHtml(invLabel)}</span>`);
      }
      if (p.verifiedNotLeader) {
        badges.push(`<span class="badge badge-a" title="Geverifieerd: niet ${escapeHtml(leader)}">Niet ${escapeHtml(leader)}</span>`);
      }
      if (!p.alive) badges.push(`<span class="badge badge-muted">${artTokenIcon('dead')} Dood</span>`);
      const codeObj = ui.reconnectCodes?.[p.id];
      return `
        <li class="player-item ${p.alive ? '' : 'is-dead'}" style="flex-direction:column;align-items:stretch;gap:0.35rem;">
          <div class="row-between" style="flex-wrap:wrap;gap:0.35rem;align-items:center;">
            <div class="row" style="min-width:0;flex-wrap:wrap;flex:1;">
              <span class="seat-num">${idx + 1}</span>
              <span class="conn-dot ${p.connected ? 'conn-online' : 'conn-offline'}"></span>
              <strong>${escapeHtml(p.name)}</strong>
              ${badges.join('')}
            </div>
            ${
              isHost
                ? `<button type="button" class="btn btn-small btn-ghost" style="flex-shrink:0;" data-action="gen-reconnect" data-id="${escapeHtml(p.id)}">${p.isHost ? 'Wissel toestel' : 'Herkoppel'}</button>`
                : ''
            }
          </div>
          ${
            codeObj
              ? `<div class="reconnect-box tiny"><span>Code voor <strong>${escapeHtml(p.name)}</strong> (kamer ${escapeHtml(state.roomCode)}):</span><strong class="mono" style="font-size:1.05rem;">${escapeHtml(codeObj.code)}</strong></div>`
              : ''
          }
        </li>
      `;
    })
    .join('');

  const historyItems = [...state.history]
    .reverse()
    .map((h) => {
      const pName = getPlayerName(state, h.presidentId);
      const cName = getPlayerName(state, h.chancellorId);
      const outcome = h.chaos
        ? `<span class="badge badge-b">Chaos → ${escapeHtml(policyShort(theme, h.chaosPolicy))}</span>`
        : h.vetoApproved
          ? '<span class="badge badge-gold">Veto</span>'
          : h.enactedPolicy
            ? `<span class="badge ${h.enactedPolicy === 'TEAM_A' ? 'badge-a' : 'badge-b'}">${escapeHtml(policyLabel(theme, h.enactedPolicy))}</span>`
            : h.passed
              ? '<span class="badge badge-ink">Aangenomen</span>'
              : '<span class="badge badge-muted">Afgewezen</span>';
      const powerText = h.powerAction
        ? `<div class="tiny muted">Macht: ${escapeHtml(powerTitle(theme, h.powerAction.type))}${h.powerAction.targetId ? ` → ${escapeHtml(getPlayerName(state, h.powerAction.targetId))}` : ''}</div>`
        : '';
      const votesHtml = Object.entries(h.votes || {})
        .map(([pid, v]) => {
          const vCls = v === 'JA' ? 'ja' : 'nein';
          const vText = v === 'JA' ? votesLabel.JA : votesLabel.NEIN;
          return `<span class="vote-mini ${vCls}">${escapeHtml(getPlayerName(state, pid))}: ${escapeHtml(vText)}</span>`;
        })
        .join('');
      return `
        <div class="log-item">
          <div class="row-between">
            <strong>R${h.roundNumber}: ${escapeHtml(pName)} + ${escapeHtml(cName)}</strong>
            ${outcome}
          </div>
          <div class="tiny muted">Stemmen: ${h.jaCount} JA / ${h.neinCount} NEIN${h.isSpecialElection ? ' · Spec. verkiezing' : ''}${h.verifiedNotLeader ? ` · Niet ${escapeHtml(leader)}` : ''}</div>
          ${powerText}
          ${
            votesHtml
              ? `<details class="collapsible log-votes-details" id="log-votes-${escapeHtml(h.id)}">
                  <summary>Stemmen per speler</summary>
                  <div class="vote-mini-grid" style="margin-top:0.35rem;">${votesHtml}</div>
                </details>`
              : ''
          }
        </div>
      `;
    })
    .join('');

  return `
    ${
      state.board.reshuffledThisRound && state.phase !== 'GAME_OVER'
        ? `<div class="rule-banner info box-reshuffle-banner"><strong>Trekstapel opnieuw geschud (&lt; 3 kaarten over)</strong>${renderInlineHelp('RESHUFFLE', theme, 'Hoe werkt opnieuw schudden?')}</div>`
        : ''
    }

    ${renderBoardsCard(state, theme)}

    <section class="card stack">
      <h3>Spelers aan tafel</h3>
      <ul class="player-list">${roster}</ul>
      <div class="deco-divider">Geluid &amp; trillen (dit toestel)</div>
      <div class="box-settings-row">
        <button type="button" class="btn btn-small ${soundOn ? 'btn-primary' : 'btn-ghost'}" data-action="toggle-sound">
          Geluid: ${soundOn ? 'Aan' : 'Uit'}
        </button>
        <button type="button" class="btn btn-small ${hapticsOn ? 'btn-primary' : 'btn-ghost'}" data-action="toggle-haptics">
          Trillen: ${hapticsOn ? 'Aan' : 'Uit'}
        </button>
      </div>
      ${
        isHost && state.phase !== 'GAME_OVER'
          ? `
        <div class="btn-grid-2" style="padding-top:0.25rem;">
          <button type="button" class="btn btn-small btn-ghost" data-action="toggle-pause">${state.paused ? 'Hervat spel' : 'Pauzeer spel'}</button>
          <button type="button" class="btn btn-small btn-danger" data-action="reset-to-lobby">${ui.confirmReset ? 'Bevestig stoppen' : 'Stop & terug naar lobby'}</button>
        </div>
      `
          : ''
      }
    </section>

    <section class="card stack">
      <h3>Ronde-logboek</h3>
      <div class="log-list">
        ${historyItems || '<p class="tiny muted" style="margin:0;">Nog geen voltooide stemmingen.</p>'}
      </div>
    </section>
  `;
}

function renderIdentityTab({ state, theme, ui }) {
  const me = state.me;
  const partyClass = me?.party === 'TEAM_A' ? 'reveal-team-a' : 'reveal-team-b';
  return `
    <section class="card card-gold stack">
      <span class="dossier-tag">Persoonlijke dossiers</span>
      <h2>Mijn identiteit</h2>
      <p class="small muted" style="margin:0;">Beide verzegelde kaarten zijn alleen zichtbaar zolang je de lakzegel ingedrukt houdt. Laat los om direct te sluiten.</p>

      <div class="stack" style="gap:0.35rem;">
        <div class="deco-divider">1. Geheime rol</div>
        ${renderHoldCard({
          holdId: 'id-role',
          coverStamp: 'Strikt vertrouwelijk',
          coverTitle: 'Geheime rol',
          coverHint: 'Toont rol & eventuele teamgenoten',
          sealVariant: 'wax',
          secretHtml: renderRoleSecret(state, theme),
          revealTeamClass: partyClass,
          activeHoldId: ui.activeHoldId,
        })}
      </div>

      <div class="stack" style="gap:0.35rem;">
        <div class="deco-divider">2. Partijkaart</div>
        ${renderHoldCard({
          holdId: 'id-party',
          coverStamp: 'Partijlidmaatschap',
          coverTitle: 'Partijkaart',
          coverHint: 'Toont alleen Liberaal of Fascist',
          sealVariant: 'gold',
          secretHtml: renderPartySecret(state, theme),
          revealTeamClass: partyClass,
          activeHoldId: ui.activeHoldId,
        })}
      </div>
    </section>
  `;
}

function renderTopPips(state) {
  const libPips = Array.from(
    { length: 5 },
    (_, i) => `<span class="mini-pip ${i < state.board.enacted.TEAM_A ? 'is-a' : ''}"></span>`
  ).join('');
  const fasPips = Array.from(
    { length: 6 },
    (_, i) => `<span class="mini-pip ${i < state.board.enacted.TEAM_B ? 'is-b' : ''}"></span>`
  ).join('');
  const trPips = Array.from({ length: 3 }, (_, i) => {
    const active = i < state.board.electionTracker;
    const isChaos = i === 2 && active;
    return `<span class="mini-pip is-tracker ${isChaos ? 'is-tracker-chaos' : active ? 'is-tracker-on' : ''}"></span>`;
  }).join('');

  return `
    <div class="top-pips-wrap">
      <span class="pip-group" aria-label="Liberaal ${state.board.enacted.TEAM_A} van 5"><span class="pip-label">L</span>${libPips}</span>
      <span class="pip-group" aria-label="Fascist ${state.board.enacted.TEAM_B} van 6"><span class="pip-label">F</span>${fasPips}</span>
      <span class="pip-group" aria-label="Election Tracker ${state.board.electionTracker} van 3"><span class="pip-label">T</span>${trPips}</span>
    </div>
  `;
}

function navIconSvg(kind) {
  if (kind === 'action') {
    return '<svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 15 9 22 9.5 16.5 14 18.2 21 12 17.2 5.8 21 7.5 14 2 9.5 9 9"/></svg>';
  }
  if (kind === 'board') {
    return '<svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="10" x2="9" y2="20"/></svg>';
  }
  return '<svg class="nav-svg" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
}

export function renderGameShell({ state, theme, ui, connStatus }) {
  const tab = ui.tab || 'action';
  const myTurn = isPlayersTurn(state);
  const showTimer = state.phase !== 'GAME_OVER';
  const banners = renderContextualBanners(state, theme);
  const bodyHtml =
    tab === 'board'
      ? renderBoardAndLogTab({ state, theme, ui })
      : tab === 'identity'
        ? renderIdentityTab({ state, theme, ui })
        : `${banners}${renderActionView({ state, theme, ui })}`;

  return `
    <div class="game-shell">
      <header class="top-bar">
        <div class="top-bar-inner">
          <div class="row-between tiny" style="gap:0.4rem;">
            <span class="row" style="min-width:0;">
              <span class="conn-dot conn-${connStatus}" data-self-conn-dot></span>
              <strong class="mono">${escapeHtml(state.roomCode)}</strong>
              ${state.me ? `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">· ${escapeHtml(state.me.name)}</span>` : ''}
            </span>
            <span class="row" style="gap:0.28rem;flex-shrink:0;">
              ${showTimer ? renderTimerTrigger() : ''}
              <button type="button" class="btn btn-small btn-ghost box-icon-btn" data-action="open-cheatsheet" aria-label="Spiekbriefje spelregels" title="Spiekbriefje">?</button>
            </span>
          </div>
          <div class="row-between status-strip" style="gap:0.45rem;flex-wrap:wrap;">
            ${renderTopPips(state)}
            <span class="tiny" style="color:var(--noir-sand);white-space:nowrap;">R${state.roundNumber} · Stapel: ${state.board.drawPileCount}</span>
          </div>
        </div>
      </header>

      <main class="game-content">
        ${showTimer ? renderTimerWidget({ compact: true, showSyncNote: true }) : ''}
        ${bodyHtml}
        <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
      </main>

      <nav class="bottom-nav" aria-label="Hoofdnavigatie">
        <div class="bottom-nav-inner">
          <button type="button" class="nav-btn ${tab === 'action' ? 'is-active' : ''}" data-action="switch-tab" data-tab="action">
            ${myTurn && tab !== 'action' ? '<span class="nav-turn-dot" aria-label="Jouw beurt"></span>' : ''}
            ${navIconSvg('action')}
            <span>Actie</span>
          </button>
          <button type="button" class="nav-btn ${tab === 'board' ? 'is-active' : ''}" data-action="switch-tab" data-tab="board">
            ${navIconSvg('board')}
            <span>Bord &amp; Log</span>
          </button>
          <button type="button" class="nav-btn ${tab === 'identity' ? 'is-active' : ''}" data-action="switch-tab" data-tab="identity">
            ${navIconSvg('identity')}
            <span>Identiteit</span>
          </button>
        </div>
      </nav>
    </div>
  `;
}