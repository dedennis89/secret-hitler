import {
  escapeHtml,
  getPlayerName,
  policyLabel,
  policyShort,
  powerShort,
  powerTitle,
  teamPlural,
} from './helpers.js';
import { renderRecapSection } from './views-recap.js';

let boardAudioCtx = null;

export function unlockBoardAudio() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!boardAudioCtx) {
    boardAudioCtx = new AudioCtx();
  }
  if (boardAudioCtx.state === 'suspended') {
    boardAudioCtx.resume().catch(() => {});
  }
  return boardAudioCtx;
}

function playTone(freq, startOffset, duration, type = 'triangle', gainPeak = 0.09) {
  const ctx = unlockBoardAudio();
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

export function playBoardCue(cue) {
  try {
    if (cue === 'unlock') {
      playTone(520, 0, 0.08, 'sine', 0.05);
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

function powerIconSvg(powerKey) {
  if (powerKey === 'INVESTIGATE') {
    return '<svg class="power-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><line x1="15.5" y1="15.5" x2="21" y2="21"/></svg>';
  }
  if (powerKey === 'PEEK') {
    return '<svg class="power-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
  }
  if (powerKey === 'SPECIAL_ELECTION') {
    return '<svg class="power-svg" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 3 14.9 8.9 21.4 9.8 16.7 14.4 17.8 20.8 12 17.8 6.2 20.8 7.3 14.4 2.6 9.8 9.1 8.9 12 3"/></svg>';
  }
  if (powerKey === 'EXECUTION') {
    return '<svg class="power-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><line x1="12" y1="2" x2="12" y2="7"/><line x1="12" y1="17" x2="12" y2="22"/><line x1="2" y1="12" x2="7" y2="12"/><line x1="17" y1="12" x2="22" y2="12"/></svg>';
  }
  return '';
}

function renderPolicyBoards(state, theme) {
  const powers = state.board.powers || {};
  const libSlots = Array.from({ length: 5 }, (_, i) => {
    const filled = i < state.board.enacted.TEAM_A;
    const isWin = i === 4;
    return `
      <div class="big-slot ${filled ? 'is-filled-a' : ''}">
        <span class="big-slot-label">${filled ? escapeHtml(policyLabel(theme, 'TEAM_A')) : isWin ? 'WINST' : `${i + 1}`}</span>
      </div>
    `;
  }).join('');

  const fasSlots = Array.from({ length: 6 }, (_, i) => {
    const num = i + 1;
    const filled = i < state.board.enacted.TEAM_B;
    const pKey = powers[num];
    const danger = num >= 3 && num <= 5;
    let label = num === 6 ? 'WINST' : pKey ? powerShort(theme, pKey) : `${num}`;
    if (num === 5) label = `${label} +Veto`;
    return `
      <div class="big-slot ${filled ? 'is-filled-b' : ''} ${danger && !filled ? 'is-danger-slot' : ''}">
        ${!filled && pKey ? powerIconSvg(pKey) : ''}
        <span class="big-slot-label">${escapeHtml(filled ? policyLabel(theme, 'TEAM_B') : label)}</span>
      </div>
    `;
  }).join('');

  const dots = [1, 2, 3]
    .map((n) => `<span class="tracker-dot ${n <= state.board.electionTracker ? 'is-active' : ''} ${n === 3 ? 'is-chaos' : ''}">${n}</span>`)
    .join('');

  return `
    <section class="card big-board big-board-a stack">
      <div class="row-between">
        <h2 style="color:var(--c-team-a-dark);margin:0;">${escapeHtml(teamPlural(theme, 'TEAM_A'))}</h2>
        <span class="badge badge-a">${state.board.enacted.TEAM_A} / 5</span>
      </div>
      <div class="big-track big-track-5">${libSlots}</div>
    </section>

    <section class="card big-board big-board-b stack ${state.board.dangerZone && state.phase !== 'GAME_OVER' ? 'danger-pulse' : ''}">
      <div class="row-between">
        <h2 style="color:var(--c-team-b-dark);margin:0;">${escapeHtml(teamPlural(theme, 'TEAM_B'))} <span class="tiny muted">(${escapeHtml(state.board.type)})</span></h2>
        <div class="row">
          ${state.board.vetoUnlocked ? '<span class="badge badge-gold">Veto actief</span>' : ''}
          <span class="badge badge-b">${state.board.enacted.TEAM_B} / 6</span>
        </div>
      </div>
      <div class="big-track big-track-6">${fasSlots}</div>
    </section>

    <div class="board-meta-strip">
      <div class="deck-box">
        <div>
          <div class="tiny muted" style="font-weight:700;text-transform:uppercase;">Election Tracker</div>
          <div class="tracker-dots" style="margin-top:0.3rem;">${dots}</div>
        </div>
        ${state.board.electionTracker === 2 ? '<span class="badge badge-b">Chaos nabij</span>' : ''}
      </div>
      <div class="deck-box">
        <div>
          <div class="tiny muted" style="font-weight:700;text-transform:uppercase;">Trekstapel</div>
          <div class="tiny muted">Nog te trekken</div>
        </div>
        <div class="deck-stack-icon">${state.board.drawPileCount}</div>
      </div>
      <div class="deck-box">
        <div>
          <div class="tiny muted" style="font-weight:700;text-transform:uppercase;">Aflegstapel</div>
          <div class="tiny muted">Geheim</div>
        </div>
        <div class="deck-stack-icon discard">${state.board.discardPileCount}</div>
      </div>
    </div>
  `;
}

function renderStageCard(state, theme) {
  const phase = state.phase;
  const presName = getPlayerName(state, state.government.presidentId);
  const chancName = getPlayerName(state, state.government.chancellorId);
  const posPres = theme?.positions?.president || 'President';
  const posChanc = theme?.positions?.chancellor || 'Kanselier';
  const votesLabel = theme?.votes || { JA: 'JA!', NEIN: 'NEIN!' };

  if (phase === 'LOBBY') {
    const rec = state.lobby?.effectiveConfig || state.lobby?.recommendedConfig;
    const count = state.players.length;
    return `
      <section class="card card-gold stack center">
        <div class="deco-divider">Scan om mee te doen</div>
        <div class="room-code-big" style="align-self:center;">${escapeHtml(state.roomCode)}</div>
        <img class="qr-img" style="width:240px;height:240px;align-self:center;" src="/api/rooms/${encodeURIComponent(state.roomCode)}/qr.svg" alt="QR-code om deel te nemen" />
        <p class="small muted" style="margin:0;">
          <strong>${count} speler${count === 1 ? '' : 's'}</strong> in de lobby
          ${rec ? ` · ${rec.liberalCount} ${escapeHtml(teamPlural(theme, 'TEAM_A'))} · ${rec.fascistCount} ${escapeHtml(teamPlural(theme, 'TEAM_B'))} · 1 ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')}` : ''}
        </p>
      </section>
    `;
  }

  if (phase === 'NIGHT_REVEAL') {
    const ready = state.players.filter((p) => p.ready).length;
    return `
      <section class="card card-gold stack center">
        <div class="deco-divider">Geheime nachtfase</div>
        <h2>Iedereen bekijkt nu de eigen rol</h2>
        <p class="small muted" style="margin:0;">Klaar: <strong>${ready} / ${state.players.length}</strong> spelers</p>
        <div class="ballot-grid">
          ${state.players
            .map((p) => `<div class="ballot-tile ${p.ready ? 'is-cast' : 'is-waiting'}"><strong>${escapeHtml(p.name)}</strong><span class="badge ${p.ready ? 'badge-gold' : 'badge-muted'}">${p.ready ? 'Klaar ✓' : 'Leest…'}</span></div>`)
            .join('')}
        </div>
      </section>
    `;
  }

  if (phase === 'NOMINATION') {
    return `
      <section class="card stack center">
        <div class="deco-divider">Ronde ${state.roundNumber} · Nominatie</div>
        <h2>${escapeHtml(presName)} is ${escapeHtml(posPres)}</h2>
        <p class="small muted" style="margin:0;">Wachten op de nominatie van een ${escapeHtml(posChanc)}kandidaat op de telefoon van ${escapeHtml(presName)}.</p>
        ${state.government.isSpecialElection ? '<div class="rule-banner info">Speciale verkiezing actief.</div>' : ''}
      </section>
    `;
  }

  if (phase === 'VOTING') {
    const alive = state.players.filter((p) => p.alive);
    const castCount = alive.filter((p) => p.hasVoted).length;
    return `
      <section class="card stack">
        <div class="deco-divider">Ronde ${state.roundNumber} · Stemming</div>
        <h2 class="center">${escapeHtml(presName)} + ${escapeHtml(chancName)}</h2>
        <p class="small muted center" style="margin:0;">${escapeHtml(posPres)} &amp; ${escapeHtml(posChanc)} · Uitgebracht: <strong>${castCount} / ${alive.length}</strong></p>
        <div class="ballot-grid">
          ${alive
            .map((p) => `<div class="ballot-tile ${p.hasVoted ? 'is-cast' : 'is-waiting'}"><strong>${escapeHtml(p.name)}</strong><span class="badge ${p.hasVoted ? 'badge-gold' : 'badge-muted'}">${p.hasVoted ? 'Gestemd' : 'Wacht…'}</span></div>`)
            .join('')}
        </div>
      </section>
    `;
  }

  if (phase === 'VOTE_REVEAL') {
    const res = state.voteReveal;
    const passed = Boolean(res?.passed);
    const tiles = state.players
      .filter((p) => p.alive || res?.votes?.[p.id])
      .map((p) => {
        const v = res?.votes?.[p.id];
        const cls = v === 'JA' ? 'is-ja' : 'is-nein';
        const lbl = v === 'JA' ? votesLabel.JA : votesLabel.NEIN;
        return `<div class="ballot-tile ${cls}"><strong>${escapeHtml(p.name)}</strong><span class="${v === 'JA' ? 'vote-chip-ja' : 'vote-chip-nein'}">${escapeHtml(lbl)}</span></div>`;
      })
      .join('');
    return `
      <section class="card ${passed ? 'card-team-a' : 'card-team-b'} stack center">
        <div class="deco-divider">Stemuitslag</div>
        <div>
          <span class="stamp stamp-xl stamp-slam ${passed ? 'stamp-pass' : 'stamp-reject'}">${passed ? 'Aangenomen' : 'Afgewezen'}</span>
        </div>
        <p class="small" style="margin:0;"><strong>${res?.jaCount ?? 0} ${escapeHtml(votesLabel.JA)}</strong> · <strong>${res?.neinCount ?? 0} ${escapeHtml(votesLabel.NEIN)}</strong></p>
        <div class="ballot-grid">${tiles}</div>
      </section>
    `;
  }

  if (phase === 'LEGISLATIVE_PRES' || phase === 'LEGISLATIVE_CHANC') {
    const isPresTurn = phase === 'LEGISLATIVE_PRES';
    return `
      <section class="card stack center">
        <div class="deco-divider">Wetgeving</div>
        <h2>${isPresTurn ? `${escapeHtml(presName)} kiest 1 van 3` : `${escapeHtml(chancName)} kiest 1 van 2`}</h2>
        <div class="policy-flow-row">
          ${Array(isPresTurn ? 3 : 2).fill('<span class="card-back-mini"></span>').join('')}
        </div>
        <p class="small muted" style="margin:0;">
          ${isPresTurn ? `De ${escapeHtml(posPres)} legt 1 kaart geheim af en stuurt er 2 naar ${escapeHtml(chancName)}.` : `De ${escapeHtml(posChanc)} kiest welke wet er op het bord komt.`}
        </p>
        ${state.government.verifiedNotLeader ? `<div class="rule-banner info">${escapeHtml(theme?.contextualRules?.verifiedNotLeader || '')}</div>` : ''}
      </section>
    `;
  }

  if (phase === 'VETO_RESPONSE') {
    return `
      <section class="card card-warn stack center">
        <div class="deco-divider">Vetorecht</div>
        <div><span class="stamp stamp-gold stamp-slam">Veto aangevraagd</span></div>
        <p class="small" style="margin:0;">${escapeHtml(chancName)} vraagt een veto aan. ${escapeHtml(presName)} beslist nu of beide kaarten weg mogen.</p>
      </section>
    `;
  }

  if (phase === 'EXEC_INVESTIGATE' || phase === 'EXEC_INVESTIGATE_RESULT') {
    const info = theme?.powers?.INVESTIGATE || {};
    const targetName =
      phase === 'EXEC_INVESTIGATE_RESULT'
        ? getPlayerName(state, state.private?.investigation?.targetId)
        : '';
    return `
      <section class="card card-team-b stack center">
        <div class="deco-divider">Presidentiële macht</div>
        <div class="row" style="justify-content:center;">${powerIconSvg('INVESTIGATE')}<h2 style="margin:0;">${escapeHtml(info.title || 'Onderzoek loyaliteit')}</h2></div>
        <p class="small" style="margin:0;">
          ${phase === 'EXEC_INVESTIGATE_RESULT' ? `${escapeHtml(presName)} bekijkt nu privé de partijkaart van <strong>${escapeHtml(targetName)}</strong>.` : `${escapeHtml(presName)} kiest een speler om privé te onderzoeken.`}
        </p>
        <div class="rule-banner" style="text-align:left;">${escapeHtml(info.ruleText || '')}</div>
      </section>
    `;
  }

  if (phase === 'EXEC_PEEK') {
    const info = theme?.powers?.PEEK || {};
    return `
      <section class="card card-team-b stack center">
        <div class="deco-divider">Presidentiële macht</div>
        <div class="row" style="justify-content:center;">${powerIconSvg('PEEK')}<h2 style="margin:0;">${escapeHtml(info.title || 'Beleid spieken')}</h2></div>
        <p class="small" style="margin:0;">${escapeHtml(presName)} bekijkt nu in stilte de bovenste 3 kaarten van de trekstapel.</p>
        <div class="rule-banner" style="text-align:left;">${escapeHtml(info.ruleText || '')}</div>
      </section>
    `;
  }

  if (phase === 'EXEC_SPECIAL') {
    const info = theme?.powers?.SPECIAL_ELECTION || {};
    return `
      <section class="card card-team-b stack center">
        <div class="deco-divider">Presidentiële macht</div>
        <div class="row" style="justify-content:center;">${powerIconSvg('SPECIAL_ELECTION')}<h2 style="margin:0;">${escapeHtml(info.title || 'Speciale verkiezing')}</h2></div>
        <p class="small" style="margin:0;">${escapeHtml(presName)} wijst een andere levende speler aan als volgende ${escapeHtml(posPres)}.</p>
        <div class="rule-banner" style="text-align:left;">${escapeHtml(info.ruleText || '')}</div>
      </section>
    `;
  }

  if (phase === 'EXEC_KILL') {
    const info = theme?.powers?.EXECUTION || {};
    return `
      <section class="card card-danger stack center">
        <div class="deco-divider">Presidentiële macht</div>
        <div class="row" style="justify-content:center;color:var(--c-danger);">${powerIconSvg('EXECUTION')}<h2 style="margin:0;">${escapeHtml(info.title || 'Executie')}</h2></div>
        <p class="small" style="margin:0;">${escapeHtml(presName)} kiest een speler om te executeren.</p>
        <div class="rule-banner danger" style="text-align:left;">${escapeHtml(info.ruleText || '')}</div>
      </section>
    `;
  }

  return '';
}

function renderRuleStrip(state, theme) {
  const rules = theme?.contextualRules || {};
  const aliveCount = state.players.filter((p) => p.alive).length;
  const out = [];
  if (state.paused) out.push('<div class="rule-banner danger">Spel is gepauzeerd door de host.</div>');
  if (state.board.dangerZone && state.phase !== 'GAME_OVER') {
    out.push(`<div class="rule-banner danger">${escapeHtml(rules.dangerZone || '')}</div>`);
  }
  if (state.board.vetoUnlocked && state.phase !== 'GAME_OVER') {
    out.push(`<div class="rule-banner info">${escapeHtml(rules.vetoUnlocked || '')}</div>`);
  }
  if (state.board.electionTracker === 2 && state.phase !== 'GAME_OVER') {
    out.push(`<div class="rule-banner danger">${escapeHtml(rules.chaosWarning || '')}</div>`);
  }
  if (aliveCount === 5 && state.phase === 'NOMINATION') {
    out.push(`<div class="rule-banner info">${escapeHtml(rules.fivePlayerTermLimit || '')}</div>`);
  }
  if (state.board.reshuffledThisRound && state.phase !== 'GAME_OVER') {
    out.push(`<div class="rule-banner">${escapeHtml(rules.reshuffleHint || '')}</div>`);
  }
  return out.join('');
}

export function renderBoardView({ state, theme, ui, connStatus }) {
  const presId = state.government.presidentId;
  const chancId = state.government.chancellorId;
  const roster = state.players
    .map((p, i) => {
      const badges = [];
      if (p.id === presId) badges.push(`<span class="badge badge-gold">${escapeHtml(theme?.positions?.president || 'Pres')}</span>`);
      if (p.id === chancId) badges.push(`<span class="badge badge-ink">${escapeHtml(theme?.positions?.chancellor || 'Kans')}</span>`);
      if (p.id === state.government.lastElectedPresidentId) badges.push('<span class="badge badge-muted">Ex-P</span>');
      if (p.id === state.government.lastElectedChancellorId) badges.push('<span class="badge badge-muted">Ex-K</span>');
      if (p.wasInvestigated) badges.push('<span class="badge badge-b">Onderzocht</span>');
      if (!p.alive) badges.push('<span class="badge badge-muted">Dood</span>');
      return `
        <li class="player-item ${p.alive ? '' : 'is-dead'}">
          <div class="row" style="flex-wrap:wrap;min-width:0;">
            <span class="seat-num">${i + 1}</span>
            <span class="conn-dot ${p.connected ? 'conn-online' : 'conn-offline'}"></span>
            <strong>${escapeHtml(p.name)}</strong>
            ${badges.join('')}
          </div>
        </li>
      `;
    })
    .join('');

  const recentLog = [...state.history]
    .reverse()
    .slice(0, 6)
    .map((h) => {
      const outcome = h.chaos
        ? `<span class="badge badge-b">Chaos → ${escapeHtml(policyShort(theme, h.chaosPolicy))}</span>`
        : h.vetoApproved
          ? '<span class="badge badge-gold">Veto</span>'
          : h.enactedPolicy
            ? `<span class="badge ${h.enactedPolicy === 'TEAM_A' ? 'badge-a' : 'badge-b'}">${escapeHtml(policyShort(theme, h.enactedPolicy))}</span>`
            : h.passed
              ? '<span class="badge badge-ink">Aangenomen</span>'
              : '<span class="badge badge-muted">Afgewezen</span>';
      return `
        <div class="log-item">
          <div class="row-between">
            <strong>R${h.roundNumber}: ${escapeHtml(getPlayerName(state, h.presidentId))} + ${escapeHtml(getPlayerName(state, h.chancellorId))}</strong>
            ${outcome}
          </div>
          <div class="tiny muted">${h.jaCount} JA / ${h.neinCount} NEIN${h.powerAction ? ` · ${escapeHtml(powerTitle(theme, h.powerAction.type))}` : ''}</div>
        </div>
      `;
    })
    .join('');

  const connLabel =
    connStatus === 'online' ? 'Live' : connStatus === 'reconnecting' ? 'Herverbinden…' : 'Offline';

  return `
    <div class="board-shell">
      <header class="board-topbar">
        <div class="row" style="gap:0.75rem;">
          <span class="conn-dot conn-${connStatus}"></span>
          <h1 class="board-title">Secret Hitler</h1>
          <span class="badge badge-gold mono">${escapeHtml(state.roomCode)}</span>
          <span class="tiny" style="opacity:0.8;">${connLabel}${state.roundNumber > 0 ? ` · Ronde ${state.roundNumber}` : ''}</span>
        </div>
        <div class="board-controls">
          <button type="button" class="btn btn-small btn-ghost" data-action="toggle-board-sound">
            ${ui.boardSound ? 'Geluid: Aan' : 'Geluid: Uit'}
          </button>
          <button type="button" class="btn btn-small btn-ghost" data-action="toggle-fullscreen">
            Schermvullend
          </button>
          <button type="button" class="btn btn-small btn-ghost" data-action="exit-board">
            Sluiten
          </button>
        </div>
      </header>

      ${
        state.phase === 'GAME_OVER'
          ? renderRecapSection({ state, theme, isHost: false, showRematch: false })
          : `
        <div class="board-layout">
          <div class="board-main-col">
            ${renderRuleStrip(state, theme)}
            ${renderStageCard(state, theme)}
            ${state.phase !== 'LOBBY' ? renderPolicyBoards(state, theme) : ''}
          </div>
          <aside class="board-side-col">
            <section class="card stack">
              <h3>Aan tafel (${state.players.length})</h3>
              <ul class="player-list">${roster}</ul>
            </section>
            ${
              state.phase !== 'LOBBY'
                ? `
              <section class="card stack">
                <h3>Laatste stemmingen</h3>
                <div class="log-list">${recentLog || '<p class="tiny muted" style="margin:0;">Nog geen stemmingen voltooid.</p>'}</div>
              </section>
            `
                : ''
            }
          </aside>
        </div>
      `
      }

      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
    </div>
  `;
}