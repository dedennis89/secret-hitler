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

function renderHoldCard({ holdId, coverTitle, coverHint, secretHtml, revealTeamClass = '', activeHoldId }) {
  const revealed = activeHoldId === holdId;
  return `
    <button
      type="button"
      class="hold-card ${revealed ? `is-revealed ${revealTeamClass}` : ''}"
      data-hold-id="${escapeHtml(holdId)}"
      aria-label="${escapeHtml(coverTitle)}"
    >
      <div class="hold-cover">
        <div class="display" style="font-size:1.25rem;margin-bottom:0.2rem;">${escapeHtml(coverTitle)}</div>
        <div class="tiny" style="opacity:0.85;">${escapeHtml(coverHint || 'Houd ingedrukt om te bekijken · laat los om te verbergen')}</div>
      </div>
      <div class="hold-secret">${secretHtml}</div>
    </button>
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
    <div class="tiny" style="font-weight:700;text-transform:uppercase;opacity:0.85;">Geheime rol</div>
    <div class="display" style="font-size:2rem;margin:0.15rem 0;">${escapeHtml(roleName(theme, me.role))}</div>
    <div class="small" style="opacity:0.95;">${escapeHtml(roleInfo.summary || '')}</div>
    ${extraNote ? `<div class="tiny" style="margin-top:0.4rem;opacity:0.9;">${escapeHtml(extraNote)}</div>` : ''}
    ${alliesHtml}
  `;
}

function renderPartySecret(state, theme) {
  const me = state.me;
  if (!me?.party) return '';
  return `
    <div class="tiny" style="font-weight:700;text-transform:uppercase;opacity:0.85;">Partijkaart</div>
    <div class="display" style="font-size:2.2rem;margin:0.2rem 0;">${escapeHtml(teamName(theme, me.party))}</div>
    <div class="tiny" style="opacity:0.9;">${escapeHtml(theme?.contextualRules?.partyCardHint || '')}</div>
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
    items.push(`<div class="rule-banner danger">${escapeHtml(rules.dangerZone || '')}</div>`);
  }
  if (state.board.vetoUnlocked && state.phase !== 'GAME_OVER') {
    items.push(`<div class="rule-banner info">${escapeHtml(rules.vetoUnlocked || '')}</div>`);
  }
  if (state.electionTracker === 2 && state.phase !== 'GAME_OVER') {
    items.push(`<div class="rule-banner danger">${escapeHtml(rules.chaosWarning || '')}</div>`);
  }
  if (aliveCount === 5 && state.phase === 'NOMINATION') {
    items.push(`<div class="rule-banner info">${escapeHtml(rules.fivePlayerTermLimit || '')}</div>`);
  }
  if (state.board.reshuffledThisRound && state.phase !== 'GAME_OVER') {
    items.push(`<div class="rule-banner">${escapeHtml(rules.reshuffleHint || '')}</div>`);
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
    if (slotNum === 5) label = `${label} +Veto`;
    return `<div class="track-slot ${filled ? 'filled-b' : ''}">${escapeHtml(label)}</div>`;
  }).join('');

  const dots = [1, 2, 3]
    .map((n) => `<span class="tracker-dot ${n <= state.board.electionTracker ? 'is-active' : ''} ${n === 3 ? 'is-chaos' : ''}">${n}</span>`)
    .join('');

  return `
    <section class="card stack">
      <div>
        <div class="row-between" style="margin-bottom:0.3rem;">
          <h3 style="color:var(--c-team-a-dark);margin:0;">${escapeHtml(teamPlural(theme, 'TEAM_A'))}</h3>
          <span class="badge badge-a">${state.board.enacted.TEAM_A} / 5</span>
        </div>
        <div class="track track-5">${libSlots}</div>
      </div>

      <div>
        <div class="row-between" style="margin-bottom:0.3rem;">
          <h3 style="color:var(--c-team-b-dark);margin:0;">${escapeHtml(teamPlural(theme, 'TEAM_B'))} (${escapeHtml(state.board.type)})</h3>
          <span class="badge badge-b">${state.board.enacted.TEAM_B} / 6</span>
        </div>
        <div class="track track-6">${fasSlots}</div>
      </div>

      <div class="row-between" style="padding-top:0.25rem;border-top:1px solid var(--c-paper-dark);">
        <div class="row">
          <span class="tiny muted" style="font-weight:700;text-transform:uppercase;">Tracker</span>
          <div class="tracker-dots">${dots}</div>
        </div>
        <div class="tiny muted" style="font-weight:600;">
          Trek: <strong>${state.board.drawPileCount}</strong> · Afleg: <strong>${state.board.discardPileCount}</strong>
        </div>
      </div>
    </section>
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
      <section class="card stack">
        <h2>Geheime rollen bekijken</h2>
        <p class="small muted">Bekijk je eigen rol (en eventuele teamgenoten) door de kaart hieronder ingedrukt te houden. Klik daarna op <strong>Gezien, ik ben klaar</strong>.</p>
        ${renderHoldCard({
          holdId: 'night-role',
          coverTitle: 'Houd ingedrukt: Mijn rol',
          coverHint: 'Laat los zodra je klaar bent',
          secretHtml: renderRoleSecret(state, theme),
          revealTeamClass,
          activeHoldId: ui.activeHoldId,
        })}
        <button type="button" class="btn btn-primary btn-full" data-action="reveal-ready" ${me?.ready ? 'disabled' : ''}>
          ${me?.ready ? 'Wachten op andere spelers…' : 'Gezien, ik ben klaar'}
        </button>
        <div class="row-between tiny muted">
          <span><strong>${readyCount} / ${total}</strong> spelers klaar</span>
          ${isHost ? '<button type="button" class="btn btn-small btn-ghost" data-action="force-reveal">Forceer start</button>' : ''}
        </div>
      </section>
    `;
  }

  if (phase === 'NOMINATION') {
    if (!isPres) {
      return `
        <section class="card stack">
          <div class="badge badge-gold" style="align-self:flex-start;">Ronde ${state.roundNumber} · Nominatie</div>
          <h2>${escapeHtml(presName)} is ${escapeHtml(posPres)}</h2>
          <p class="small muted">${escapeHtml(presName)} kiest nu een ${escapeHtml(posChanc)}kandidaat.</p>
          ${state.government.isSpecialElection ? '<div class="rule-banner info">Speciale verkiezing actief. Hierna gaat de normale volgorde weer verder.</div>' : ''}
        </section>
      `;
    }

    const aliveCount = state.players.filter((p) => p.alive).length;
    const eligibleSet = new Set(state.eligibleChancellorIds);
    const items = state.players
      .map((p) => {
        const eligible = eligibleSet.has(p.id);
        let reason = '';
        if (!p.alive) reason = 'Uitgeschakeld';
        else if (p.id === me.id) reason = 'Jij';
        else if (p.id === state.government.lastElectedChancellorId) reason = `Vorige ${posChanc}`;
        else if (aliveCount > 5 && p.id === state.government.lastElectedPresidentId) reason = `Vorige ${posPres}`;
        const selected = ui.selectedTarget === p.id;
        return `
          <button type="button" class="choice-btn ${selected ? 'is-selected' : ''}" data-action="select-target" data-id="${escapeHtml(p.id)}" ${eligible ? '' : 'disabled'}>
            <span>${escapeHtml(p.name)}</span>
            ${reason ? `<span class="badge badge-muted">${escapeHtml(reason)}</span>` : eligible ? '<span class="badge badge-a">Kiesbaar</span>' : ''}
          </button>
        `;
      })
      .join('');

    return `
      <section class="card stack">
        <div class="badge badge-gold" style="align-self:flex-start;">Jij bent ${escapeHtml(posPres)}</div>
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
      <section class="card stack">
        <div class="badge badge-gold" style="align-self:flex-start;">Ronde ${state.roundNumber} · Stemming</div>
        <h2>${escapeHtml(presName)} + ${escapeHtml(chancName)}</h2>
        <p class="small muted">
          ${escapeHtml(posPres)}: <strong>${escapeHtml(presName)}</strong> · ${escapeHtml(posChanc)}: <strong>${escapeHtml(chancName)}</strong>
        </p>
        <div class="rule-banner">${escapeHtml(theme?.contextualRules?.tieRejected || '')}</div>

        ${
          me?.alive
            ? me.hasVoted
              ? `<div class="card card-gold center"><h3>Stem uitgebracht</h3><p class="small muted" style="margin:0;">Wachten op de rest (${votedCount}/${alive.length}).</p></div>`
              : `
                <div class="vote-grid">
                  <button type="button" class="btn btn-team-a vote-btn" data-action="cast-vote" data-vote="JA" ${canVote ? '' : 'disabled'}>${escapeHtml(votesLabel.JA)}</button>
                  <button type="button" class="btn btn-team-b vote-btn" data-action="cast-vote" data-vote="NEIN" ${canVote ? '' : 'disabled'}>${escapeHtml(votesLabel.NEIN)}</button>
                </div>
              `
            : ''
        }

        <div class="tiny muted" style="font-weight:600;">Gestemd: ${votedCount} / ${alive.length}</div>
        <div class="row row-wrap" style="gap:0.35rem;">
          ${alive
            .map((p) => `<span class="badge ${p.hasVoted ? 'badge-gold' : 'badge-muted'}">${escapeHtml(p.name)}${p.hasVoted ? ' ✓' : ''}</span>`)
            .join('')}
        </div>
      </section>
    `;
  }

  if (phase === 'VOTE_REVEAL') {
    const res = state.voteReveal;
    const passed = Boolean(res?.passed);
    const voteRows = state.players
      .filter((p) => p.alive || res?.votes?.[p.id])
      .map((p) => {
        const v = res?.votes?.[p.id];
        const cls = v === 'JA' ? 'vote-chip-ja' : 'vote-chip-nein';
        const lbl = v === 'JA' ? votesLabel.JA : votesLabel.NEIN;
        return `<li class="player-item"><strong>${escapeHtml(p.name)}</strong><span class="${cls}">${escapeHtml(lbl)}</span></li>`;
      })
      .join('');
    return `
      <section class="card ${passed ? 'card-team-a' : 'card-team-b'} stack">
        <div class="row-between">
          <h2 style="margin:0;">${passed ? 'Aangenomen' : 'Afgewezen'}</h2>
          <span class="badge badge-ink">${res?.jaCount ?? 0} ${escapeHtml(votesLabel.JA)} · ${res?.neinCount ?? 0} ${escapeHtml(votesLabel.NEIN)}</span>
        </div>
        <p class="small" style="margin:0;">
          ${escapeHtml(presName)} + ${escapeHtml(chancName)}
          ${!passed ? ' — Election Tracker gaat +1.' : ''}
        </p>
        <ul class="player-list">${voteRows}</ul>
        ${
          isPres || isHost
            ? '<button type="button" class="btn btn-primary btn-full" data-action="advance-vote-reveal">Doorgaan</button>'
            : `<p class="tiny muted center" style="margin:0;">Wachten tot ${escapeHtml(presName)} of de host doorgaat…</p>`
        }
      </section>
    `;
  }

  if (phase === 'LEGISLATIVE_PRES') {
    const cards = state.private?.legislativeCards;
    return `
      <section class="card stack">
        <div class="badge badge-gold" style="align-self:flex-start;">Wetgeving · ${escapeHtml(posPres)}</div>
        ${
          state.government.verifiedNotLeader
            ? `<div class="rule-banner info">${escapeHtml(theme?.contextualRules?.verifiedNotLeader || '')}</div>`
            : ''
        }
        ${
          isPres && Array.isArray(cards)
            ? `
              <h2>Kies 1 kaart om af te leggen</h2>
              <p class="small muted">De andere 2 kaarten gaan geheim naar ${escapeHtml(chancName)} (${escapeHtml(posChanc)}).</p>
              <div class="policy-grid">
                ${cards
                  .map((c, idx) => {
                    const teamCls = c === 'TEAM_A' ? 'team-a' : 'team-b';
                    const sel = ui.selectedCardIdx === idx ? 'is-selected' : '';
                    return `<button type="button" class="policy-card ${teamCls} ${sel}" data-action="select-card" data-idx="${idx}">${escapeHtml(policyLabel(theme, c))}</button>`;
                  })
                  .join('')}
              </div>
              <button type="button" class="btn btn-danger btn-full" data-action="confirm-pres-discard" ${ui.selectedCardIdx !== null ? '' : 'disabled'}>
                ${ui.selectedCardIdx !== null ? `Leg ${escapeHtml(policyLabel(theme, cards[ui.selectedCardIdx]))} geheim af` : 'Tik een kaart aan'}
              </button>
            `
            : `
              <h2>${escapeHtml(presName)} kiest kaarten…</h2>
              <p class="small muted">De ${escapeHtml(posPres)} bekijkt in stilte 3 beleidskaarten en legt er 1 geheim af.</p>
            `
        }
      </section>
    `;
  }

  if (phase === 'LEGISLATIVE_CHANC') {
    const cards = state.private?.legislativeCards;
    const canVeto = isChanc && state.board.vetoUnlocked && !state.government.vetoRequestedThisRound;
    return `
      <section class="card stack">
        <div class="badge badge-gold" style="align-self:flex-start;">Wetgeving · ${escapeHtml(posChanc)}</div>
        ${
          state.government.verifiedNotLeader
            ? `<div class="rule-banner info">${escapeHtml(theme?.contextualRules?.verifiedNotLeader || '')}</div>`
            : ''
        }
        ${
          isChanc && Array.isArray(cards)
            ? `
              <h2>Kies 1 wet om door te voeren</h2>
              <p class="small muted">De andere kaart gaat geheim op de aflegstapel.</p>
              <div class="policy-grid">
                ${cards
                  .map((c, idx) => {
                    const teamCls = c === 'TEAM_A' ? 'team-a' : 'team-b';
                    const sel = ui.selectedCardIdx === idx ? 'is-selected' : '';
                    return `<button type="button" class="policy-card ${teamCls} ${sel}" data-action="select-card" data-idx="${idx}">${escapeHtml(policyLabel(theme, c))}</button>`;
                  })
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
              <h2>${escapeHtml(chancName)} kiest een wet…</h2>
              <p class="small muted">De ${escapeHtml(posChanc)} ontvangt 2 kaarten en kiest welke wet er op het bord komt.</p>
            `
        }
      </section>
    `;
  }

  if (phase === 'VETO_RESPONSE') {
    return `
      <section class="card card-warn stack">
        <div class="badge badge-gold" style="align-self:flex-start;">Veto aangevraagd</div>
        <h2>${escapeHtml(chancName)} vraagt een veto aan</h2>
        <p class="small">Gaat ${escapeHtml(presName)} akkoord? Dan gaan beide kaarten weg en stijgt de Election Tracker met 1. Bij weigering moet ${escapeHtml(chancName)} alsnog een wet doorvoeren.</p>
        ${
          isPres
            ? `
              <div class="btn-grid-2">
                <button type="button" class="btn btn-danger" data-action="respond-veto" data-approved="true">Akkoord (Veto)</button>
                <button type="button" class="btn btn-primary" data-action="respond-veto" data-approved="false">Weiger veto</button>
              </div>
            `
            : `<p class="tiny muted center" style="margin:0;">Wachten op reactie van ${escapeHtml(presName)}…</p>`
        }
      </section>
    `;
  }

  if (phase === 'EXEC_INVESTIGATE') {
    const info = theme?.powers?.INVESTIGATE || {};
    const validSet = new Set(state.investigablePlayerIds);
    return `
      <section class="card card-team-b stack">
        <div class="badge badge-b" style="align-self:flex-start;">Presidentiële macht</div>
        <h2>${escapeHtml(info.title || 'Onderzoek loyaliteit')}</h2>
        <div class="rule-banner">${escapeHtml(info.ruleText || '')}</div>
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
                ${ui.selectedTarget ? `Onderzoek ${escapeHtml(getPlayerName(state, ui.selectedTarget))}` : 'Selecteer een speler'}
              </button>
            `
            : `<p class="small muted">${escapeHtml(presName)} kiest een speler om privé te onderzoeken…</p>`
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
        <div class="badge badge-b" style="align-self:flex-start;">Privé-inspectie</div>
        <h2>${escapeHtml(presName)} onderzoekt ${escapeHtml(targetName)}</h2>
        ${
          isPres && party
            ? `
              <p class="small muted">Houd de kaart ingedrukt om de partijkaart van <strong>${escapeHtml(targetName)}</strong> privé te bekijken.</p>
              ${renderHoldCard({
                holdId: 'investigate-result',
                coverTitle: `Houd ingedrukt: ${targetName}`,
                coverHint: 'Alleen jij ziet het resultaat',
                secretHtml: `
                  <div class="tiny" style="font-weight:700;text-transform:uppercase;">Partijkaart van ${escapeHtml(targetName)}</div>
                  <div class="display" style="font-size:2.1rem;margin:0.2rem 0;">${escapeHtml(teamName(theme, party))}</div>
                  <div class="tiny" style="opacity:0.9;">${escapeHtml(theme?.contextualRules?.partyCardHint || '')}</div>
                `,
                revealTeamClass: party === 'TEAM_A' ? 'reveal-team-a' : 'reveal-team-b',
                activeHoldId: ui.activeHoldId,
              })}
              <button type="button" class="btn btn-primary btn-full" data-action="ack-investigate">Klaar &amp; verder</button>
            `
            : `<p class="small muted">Wachten tot ${escapeHtml(presName)} het resultaat heeft bekeken…</p>`
        }
      </section>
    `;
  }

  if (phase === 'EXEC_PEEK') {
    const peek = state.private?.peekCards;
    const info = theme?.powers?.PEEK || {};
    return `
      <section class="card card-team-b stack">
        <div class="badge badge-b" style="align-self:flex-start;">Presidentiële macht</div>
        <h2>${escapeHtml(info.title || 'Beleid spieken')}</h2>
        <div class="rule-banner">${escapeHtml(info.ruleText || '')}</div>
        ${
          isPres && Array.isArray(peek)
            ? renderHoldCard({
                holdId: 'peek-cards',
                coverTitle: 'Houd ingedrukt: Bovenste 3 kaarten',
                coverHint: 'Van boven naar beneden in volgorde',
                secretHtml: `
                  <div class="tiny" style="font-weight:700;text-transform:uppercase;margin-bottom:0.45rem;">Volgende 3 kaarten (boven → onder)</div>
                  <div class="policy-grid">
                    ${peek
                      .map((c, i) => `<div class="policy-card policy-card-static ${c === 'TEAM_A' ? 'team-a' : 'team-b'}">${i + 1}. ${escapeHtml(policyLabel(theme, c))}</div>`)
                      .join('')}
                  </div>
                `,
                activeHoldId: ui.activeHoldId,
              }) +
              '<button type="button" class="btn btn-primary btn-full" data-action="ack-peek">Klaar &amp; verder</button>'
            : `<p class="small muted">${escapeHtml(presName)} bekijkt in stilte de bovenste 3 kaarten…</p>`
        }
      </section>
    `;
  }

  if (phase === 'EXEC_SPECIAL') {
    const info = theme?.powers?.SPECIAL_ELECTION || {};
    return `
      <section class="card card-team-b stack">
        <div class="badge badge-b" style="align-self:flex-start;">Presidentiële macht</div>
        <h2>${escapeHtml(info.title || 'Speciale verkiezing')}</h2>
        <div class="rule-banner">${escapeHtml(info.ruleText || '')}</div>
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
            : `<p class="small muted">${escapeHtml(presName)} kiest de volgende speciale ${escapeHtml(posPres)}…</p>`
        }
      </section>
    `;
  }

  if (phase === 'EXEC_KILL') {
    const info = theme?.powers?.EXECUTION || {};
    return `
      <section class="card card-danger stack">
        <div class="badge badge-b" style="align-self:flex-start;">Presidentiële macht</div>
        <h2>${escapeHtml(info.title || 'Executie')}</h2>
        <div class="rule-banner danger">${escapeHtml(info.ruleText || '')}</div>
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
            : `<p class="small muted">${escapeHtml(presName)} kiest een speler om te executeren…</p>`
        }
      </section>
    `;
  }

  if (phase === 'GAME_OVER') {
    const winner = state.winner;
    const reasonText =
      theme?.gameOverReasons?.[state.winReason]?.[winner] || 'Het spel is afgelopen.';
    const roleRows = state.players
      .map((p) => {
        const cls = p.party === 'TEAM_A' ? 'badge-a' : 'badge-b';
        return `
          <li class="player-item ${p.alive ? '' : 'is-dead'}">
            <strong>${escapeHtml(p.name)}</strong>
            <span class="badge ${cls}">${escapeHtml(roleName(theme, p.role))}</span>
          </li>
        `;
      })
      .join('');
    return `
      <section class="card ${winner === 'TEAM_A' ? 'card-team-a' : 'card-team-b'} stack">
        <div class="badge badge-gold" style="align-self:flex-start;">Einde spel</div>
        <h2 style="font-size:1.85rem;">${escapeHtml(teamPlural(theme, winner))} winnen!</h2>
        <p class="small" style="margin:0;">${escapeHtml(reasonText)}</p>
        <h3>Alle rollen</h3>
        <ul class="player-list">${roleRows}</ul>
        <p class="tiny muted" style="margin:0;">De visuele ronde-tijdlijn en statistieken volgen in Fase 4.</p>
        ${
          isHost
            ? '<button type="button" class="btn btn-primary btn-full" data-action="reset-to-lobby">Terug naar lobby (nieuwe pot)</button>'
            : '<p class="tiny muted center" style="margin:0;">De host kan dezelfde groep terugzetten naar de lobby.</p>'
        }
      </section>
    `;
  }

  return `<section class="card"><p>Onbekende fase: ${escapeHtml(phase)}</p></section>`;
}

function renderBoardAndLogTab({ state, theme, ui }) {
  const isHost = Boolean(state.me?.isHost);
  const presId = state.government.presidentId;
  const chancId = state.government.chancellorId;

  const roster = state.players
    .map((p) => {
      const badges = [];
      if (p.id === presId) badges.push(`<span class="badge badge-gold">${escapeHtml(theme?.positions?.president || 'Pres')}</span>`);
      if (p.id === chancId) badges.push(`<span class="badge badge-ink">${escapeHtml(theme?.positions?.chancellor || 'Kans')}</span>`);
      if (p.id === state.government.lastElectedPresidentId) badges.push('<span class="badge badge-muted">Ex-P</span>');
      if (p.id === state.government.lastElectedChancellorId) badges.push('<span class="badge badge-muted">Ex-K</span>');
      if (p.wasInvestigated) badges.push('<span class="badge badge-b">Onderzocht</span>');
      if (!p.alive) badges.push('<span class="badge badge-muted">Dood</span>');
      const codeObj = ui.reconnectCodes?.[p.id];
      return `
        <li class="player-item ${p.alive ? '' : 'is-dead'}" style="flex-direction:column;align-items:stretch;gap:0.35rem;">
          <div class="row-between">
            <div class="row" style="min-width:0;flex-wrap:wrap;">
              <span class="conn-dot ${p.connected ? 'conn-online' : 'conn-offline'}"></span>
              <strong>${escapeHtml(p.name)}</strong>
              ${badges.join('')}
            </div>
            ${
              isHost && !p.isHost
                ? `<button type="button" class="btn btn-small btn-ghost" data-action="gen-reconnect" data-id="${escapeHtml(p.id)}">Herkoppel</button>`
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
      return `
        <div class="log-item">
          <div class="row-between">
            <strong>R${h.roundNumber}: ${escapeHtml(pName)} + ${escapeHtml(cName)}</strong>
            ${outcome}
          </div>
          <div class="tiny muted">Stemmen: ${h.jaCount} JA / ${h.neinCount} NEIN${h.isSpecialElection ? ' · Spec. verkiezing' : ''}</div>
          ${powerText}
        </div>
      `;
    })
    .join('');

  return `
    ${renderBoardsCard(state, theme)}

    <section class="card stack">
      <h3>Spelers aan tafel</h3>
      <ul class="player-list">${roster}</ul>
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
    <section class="card stack">
      <h2>Mijn identiteit</h2>
      <p class="small muted">Beide kaarten zijn gescheiden en alleen zichtbaar zolang je vinger op de knop blijft. Laat los om direct te verbergen.</p>

      <div>
        <div class="tiny muted" style="font-weight:700;text-transform:uppercase;margin-bottom:0.25rem;">1. Geheime rol</div>
        ${renderHoldCard({
          holdId: 'id-role',
          coverTitle: 'Houd ingedrukt: Geheime rol',
          coverHint: 'Toont rol & eventuele teamgenoten',
          secretHtml: renderRoleSecret(state, theme),
          revealTeamClass: partyClass,
          activeHoldId: ui.activeHoldId,
        })}
      </div>

      <div>
        <div class="tiny muted" style="font-weight:700;text-transform:uppercase;margin-bottom:0.25rem;">2. Partijkaart</div>
        ${renderHoldCard({
          holdId: 'id-party',
          coverTitle: 'Houd ingedrukt: Partijkaart',
          coverHint: 'Toont alleen Liberaal of Fascist',
          secretHtml: renderPartySecret(state, theme),
          revealTeamClass: partyClass,
          activeHoldId: ui.activeHoldId,
        })}
      </div>
    </section>
  `;
}

export function renderGameShell({ state, theme, ui, connStatus }) {
  const tab = ui.tab || 'action';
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
          <div class="row-between tiny">
            <span class="row">
              <span class="conn-dot conn-${connStatus}"></span>
              <strong class="mono">${escapeHtml(state.roomCode)}</strong>
              ${state.me ? `<span>· ${escapeHtml(state.me.name)}</span>` : ''}
            </span>
            <span style="opacity:0.85;">Ronde ${state.roundNumber}</span>
          </div>
          <div class="status-strip">
            <span class="row" style="gap:0.35rem;">
              <span class="pill-a">${escapeHtml(policyShort(theme, 'TEAM_A'))}: ${state.board.enacted.TEAM_A}/5</span>
              <span class="pill-b">${escapeHtml(policyShort(theme, 'TEAM_B'))}: ${state.board.enacted.TEAM_B}/6</span>
            </span>
            <span>Tracker: ${state.board.electionTracker}/3 · Stapel: ${state.board.drawPileCount}</span>
          </div>
        </div>
      </header>

      <main class="game-content">
        ${bodyHtml}
        <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
      </main>

      <nav class="bottom-nav" aria-label="Hoofdnavigatie">
        <div class="bottom-nav-inner">
          <button type="button" class="nav-btn ${tab === 'action' ? 'is-active' : ''}" data-action="switch-tab" data-tab="action">
            <span>Actie</span>
          </button>
          <button type="button" class="nav-btn ${tab === 'board' ? 'is-active' : ''}" data-action="switch-tab" data-tab="board">
            <span>Bord &amp; Log</span>
          </button>
          <button type="button" class="nav-btn ${tab === 'identity' ? 'is-active' : ''}" data-action="switch-tab" data-tab="identity">
            <span>Identiteit</span>
          </button>
        </div>
      </nav>
    </div>
  `;
}

export function renderBoardPlaceholder({ state, theme, ui, connStatus }) {
  return `
    <main class="screen">
      <header class="brand-header">
        <div class="row-between tiny muted">
          <span class="row"><span class="conn-dot conn-${connStatus}"></span><span>Tafelweergave</span></span>
          <strong class="mono">${escapeHtml(state.roomCode)}</strong>
        </div>
        <h1 class="brand-title">Secret Hitler</h1>
        <p class="small muted">Voorlopige tafelweergave — het grote tablet/tv-ontwerp volgt in Fase 4.</p>
      </header>
      ${renderContextualBanners(state, theme)}
      ${renderBoardAndLogTab({ state, theme, ui })}
      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
    </main>
  `;
}