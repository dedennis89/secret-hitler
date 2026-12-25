import { artEmblemMain, artPolicyEmblem, artPowerIcon, artTokenIcon, artWaxSeal } from './art.js';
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

function renderPolicyBoards(state, theme) {
  const powers = state.board.powers || {};
  const libSlots = Array.from({ length: 5 }, (_, i) => {
    const filled = i < state.board.enacted.TEAM_A;
    const isWin = i === 4;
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
    return `
      <div class="big-slot">
        <span class="big-slot-label">${isWin ? 'WINST' : `${i + 1}`}</span>
      </div>
    `;
  }).join('');

  const fasSlots = Array.from({ length: 6 }, (_, i) => {
    const num = i + 1;
    const filled = i < state.board.enacted.TEAM_B;
    const pKey = powers[num];
    const danger = num >= 3 && num <= 5;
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
    let label = num === 6 ? 'WINST' : pKey ? powerShort(theme, pKey) : `${num}`;
    if (num === 5) label = `${label} +Veto`;
    return `
      <div class="big-slot ${danger ? 'is-danger-slot' : ''}">
        ${pKey ? artPowerIcon(pKey, 'power-svg') : ''}
        <span class="big-slot-label">${escapeHtml(label)}</span>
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
    <section class="card big-board big-board-a stack">
      <div class="row-between">
        <h2 style="margin:0;">${escapeHtml(teamPlural(theme, 'TEAM_A'))}</h2>
        <span class="badge badge-a">${state.board.enacted.TEAM_A} / 5</span>
      </div>
      <div class="big-track big-track-5">${libSlots}</div>
    </section>

    <section class="card big-board big-board-b stack ${state.board.dangerZone && state.phase !== 'GAME_OVER' ? 'danger-pulse' : ''}">
      <div class="row-between">
        <h2 style="margin:0;">${escapeHtml(teamPlural(theme, 'TEAM_B'))} <span class="tiny" style="opacity:0.8;">(${escapeHtml(state.board.type)})</span></h2>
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
          <div class="tracker-rail">${dots}</div>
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

function renderTableRing(state, theme) {
  const players = state.players || [];
  const count = players.length;
  const presId = state.government.presidentId;
  const chancId = state.government.chancellorId;
  const votesLabel = theme?.votes || { JA: 'JA!', NEIN: 'NEIN!' };

  let centerTitle = `Kamer ${state.roomCode}`;
  let centerSub = `${count} speler${count === 1 ? '' : 's'} · ↻ Met de klok mee`;
  let centerStampHtml = '';

  if (state.phase === 'NIGHT_REVEAL') {
    const readyCount = players.filter((p) => p.ready).length;
    centerTitle = 'Nachtfase';
    centerSub = `${readyCount} / ${count} klaar`;
  } else if (state.phase === 'NOMINATION') {
    centerTitle = `Ronde ${state.roundNumber}`;
    centerSub = 'Nominatie';
  } else if (state.phase === 'VOTING') {
    const alive = players.filter((p) => p.alive);
    const castCount = alive.filter((p) => p.hasVoted).length;
    centerTitle = `Ronde ${state.roundNumber} · Stemming`;
    centerSub = `${castCount} / ${alive.length} gestemd`;
  } else if (state.phase === 'VOTE_REVEAL') {
    const passed = Boolean(state.voteReveal?.passed);
    centerTitle = `Ronde ${state.roundNumber}`;
    centerSub = `${state.voteReveal?.jaCount ?? 0} ${votesLabel.JA} / ${state.voteReveal?.neinCount ?? 0} ${votesLabel.NEIN}`;
    centerStampHtml = `<span class="stamp ring-center-stamp stamp-slam ${passed ? 'stamp-pass' : 'stamp-reject'}">${passed ? 'Aangenomen' : 'Afgewezen'}</span>`;
  } else if (state.phase === 'LEGISLATIVE_PRES' || state.phase === 'LEGISLATIVE_CHANC') {
    centerTitle = `Ronde ${state.roundNumber}`;
    centerSub = state.phase === 'LEGISLATIVE_PRES' ? 'Wetgeving (3 kaarten)' : 'Wetgeving (2 kaarten)';
  } else if (state.phase === 'VETO_RESPONSE') {
    centerTitle = `Ronde ${state.roundNumber}`;
    centerStampHtml = '<span class="stamp ring-center-stamp stamp-gold stamp-slam">Veto?</span>';
    centerSub = '';
  } else if (state.phase.startsWith('EXEC_')) {
    centerTitle = `Ronde ${state.roundNumber}`;
    centerSub = 'Presidentiële macht';
  }

  const seatsHtml = players
    .map((p, i) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, count);
      const cos = Math.cos(angle).toFixed(4);
      const sin = Math.sin(angle).toFixed(4);
      const isPres = p.id === presId;
      const isChanc = p.id === chancId;
      const voteVal = state.phase === 'VOTE_REVEAL' ? state.voteReveal?.votes?.[p.id] : null;

      const seatClasses = ['ring-seat'];
      if (isPres) seatClasses.push('is-president');
      if (isChanc) seatClasses.push('is-chancellor');
      if (!p.alive) seatClasses.push('is-dead');
      if (voteVal === 'JA') seatClasses.push('is-vote-ja');
      if (voteVal === 'NEIN') seatClasses.push('is-vote-nein');

      const badges = [];
      if (isPres) badges.push(`<span class="ring-badge ring-badge-pres">${artTokenIcon('president')} Pres</span>`);
      if (isChanc) badges.push(`<span class="ring-badge ring-badge-chanc">${artTokenIcon('chancellor')} Kans</span>`);
      if (p.id === state.government.lastElectedPresidentId) badges.push('<span class="ring-badge ring-badge-exp">Ex-P</span>');
      if (p.id === state.government.lastElectedChancellorId) badges.push('<span class="ring-badge ring-badge-exp">Ex-K</span>');
      if (p.wasInvestigated) badges.push('<span class="ring-badge ring-badge-inv">Onderz.</span>');
      if (!p.alive) badges.push(`<span class="ring-badge ring-badge-dead">${artTokenIcon('dead')} Dood</span>`);

      if (state.phase === 'NIGHT_REVEAL') {
        badges.push(
          p.ready
            ? '<span class="ring-badge ring-badge-cast">Klaar ✓</span>'
            : '<span class="ring-badge ring-badge-wait">Leest…</span>'
        );
      } else if (state.phase === 'VOTING' && p.alive) {
        badges.push(
          p.hasVoted
            ? '<span class="ring-badge ring-badge-cast">Gestemd</span>'
            : '<span class="ring-badge ring-badge-wait">Wacht…</span>'
        );
      } else if (voteVal) {
        badges.push(
          `<span class="ring-badge ${voteVal === 'JA' ? 'ring-badge-ja' : 'ring-badge-nein'}">${escapeHtml(voteVal === 'JA' ? votesLabel.JA : votesLabel.NEIN)}</span>`
        );
      }

      return `
        <div class="${seatClasses.join(' ')}" style="--cos:${cos};--sin:${sin};">
          <div class="ring-seat-top">
            <span class="ring-seat-num">${i + 1}</span>
            <span class="conn-dot ${p.connected ? 'conn-online' : 'conn-offline'}" title="${p.connected ? 'Online' : 'Offline'}"></span>
          </div>
          <div class="ring-seat-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</div>
          ${badges.length ? `<div class="ring-seat-badges">${badges.join('')}</div>` : ''}
        </div>
      `;
    })
    .join('');

  return `
    <section class="ring-card" aria-label="Tafelvolgorde in kring">
      ${
        count === 0
          ? '<p class="small center" style="color:var(--noir-sand);margin:1rem 0;">Nog geen spelers aan tafel.</p>'
          : `
        <div class="ring-arena">
          <div class="ring-felt-oval">
            ${artEmblemMain('ring-center-emblem')}
            <div class="ring-center-title">${escapeHtml(centerTitle)}</div>
            ${centerStampHtml}
            ${centerSub ? `<div class="ring-center-sub">${escapeHtml(centerSub)}</div>` : ''}
          </div>
          ${seatsHtml}
        </div>
      `
      }
    </section>
  `;
}

function renderStageCard(state, theme, boardLayout) {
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
        ${boardLayout === 'list' ? artEmblemMain('qr-emblem-mini') : artWaxSeal('gold', 'art-wax-seal')}
        <div class="deco-divider">Scan om mee te doen</div>
        <div class="room-code-big" style="align-self:center;">${escapeHtml(state.roomCode)}</div>
        <div class="qr-plate" style="align-self:center;">
          <img class="qr-img" style="width:210px;height:210px;" src="/api/rooms/${encodeURIComponent(state.roomCode)}/qr.svg" alt="QR-code om deel te nemen" />
          <span class="qr-caption">Open op telefoon</span>
        </div>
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
        ${artWaxSeal('wax', 'art-wax-seal')}
        <h2 style="margin:0;">Iedereen opent nu het eigen dossier</h2>
        <p class="small muted" style="margin:0;">Klaar: <strong>${ready} / ${state.players.length}</strong> spelers</p>
        ${
          boardLayout === 'list'
            ? `<div class="ballot-grid">
                ${state.players
                  .map(
                    (p) =>
                      `<div class="ballot-tile ${p.ready ? 'is-cast' : 'is-waiting'}"><strong>${escapeHtml(p.name)}</strong><span class="badge ${p.ready ? 'badge-gold' : 'badge-muted'}">${p.ready ? 'Klaar ✓' : 'Leest…'}</span></div>`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </section>
    `;
  }

  if (phase === 'NOMINATION') {
    return `
      <section class="card stack center">
        <div class="deco-divider">Ronde ${state.roundNumber} · Nominatie</div>
        <h2 style="margin:0;">${escapeHtml(presName)} is ${escapeHtml(posPres)}</h2>
        <p class="small muted" style="margin:0;">Wachten op de nominatie van een ${escapeHtml(posChanc)}kandidaat op de telefoon van ${escapeHtml(presName)}.</p>
        ${state.government.isSpecialElection ? '<div class="rule-banner info" style="text-align:left;">Speciale verkiezing actief.</div>' : ''}
      </section>
    `;
  }

  if (phase === 'VOTING') {
    const alive = state.players.filter((p) => p.alive);
    const castCount = alive.filter((p) => p.hasVoted).length;
    return `
      <section class="card card-gold stack">
        <div class="deco-divider">Ronde ${state.roundNumber} · Stemming</div>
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
        <p class="small muted center" style="margin:0;">Uitgebracht: <strong>${castCount} / ${alive.length}</strong> stembiljetten</p>
        ${
          boardLayout === 'list'
            ? `<div class="ballot-grid">
                ${alive
                  .map(
                    (p) =>
                      `<div class="ballot-tile ${p.hasVoted ? 'is-cast' : 'is-waiting'}"><strong>${escapeHtml(p.name)}</strong><span class="badge ${p.hasVoted ? 'badge-gold' : 'badge-muted'}">${p.hasVoted ? 'Gestemd' : 'Wacht…'}</span></div>`
                  )
                  .join('')}
              </div>`
            : ''
        }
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
        ${boardLayout === 'list' ? `<div class="ballot-grid">${tiles}</div>` : ''}
      </section>
    `;
  }

  if (phase === 'LEGISLATIVE_PRES' || phase === 'LEGISLATIVE_CHANC') {
    const isPresTurn = phase === 'LEGISLATIVE_PRES';
    return `
      <section class="card card-gold stack center">
        <div class="deco-divider">Wetgeving</div>
        <h2 style="margin:0;">${isPresTurn ? `${escapeHtml(presName)} kiest 1 van 3` : `${escapeHtml(chancName)} kiest 1 van 2`}</h2>
        <div class="policy-flow-row">
          ${Array(isPresTurn ? 3 : 2).fill('<span class="card-back-mini"></span>').join('')}
        </div>
        <p class="small muted" style="margin:0;">
          ${isPresTurn ? `De ${escapeHtml(posPres)} legt 1 decreet geheim af en stuurt er 2 naar ${escapeHtml(chancName)}.` : `De ${escapeHtml(posChanc)} kiest welke wet er op het bord komt.`}
        </p>
        ${state.government.verifiedNotLeader ? `<div class="rule-banner info" style="text-align:left;">${escapeHtml(theme?.contextualRules?.verifiedNotLeader || '')}</div>` : ''}
      </section>
    `;
  }

  if (phase === 'VETO_RESPONSE') {
    return `
      <section class="card card-warn stack center">
        <div class="deco-divider">Vetorecht</div>
        <div><span class="stamp stamp-gold stamp-slam">Veto aangevraagd</span></div>
        <p class="small" style="margin:0;">${escapeHtml(chancName)} vraagt een veto aan. ${escapeHtml(presName)} beslist nu of beide decreten weg mogen.</p>
      </section>
    `;
  }

  if (phase === 'EXEC_INVESTIGATE' || phase === 'EXEC_INVESTIGATE_RESULT') {
    const info = theme?.powers?.INVESTIGATE || {};
    const targetName =
      phase === 'EXEC_INVESTIGATE_RESULT'
        ? getPlayerName(state, state.private?.investigation?.targetId)
        : '';
    const hasTarget = targetName && targetName !== 'Onbekend';
    return `
      <section class="card card-team-b stack center">
        <div class="deco-divider">Presidentiële macht</div>
        <div class="power-header" style="justify-content:center;">
          <div class="power-medallion">${artPowerIcon('INVESTIGATE', 'power-svg')}</div>
          <h2 style="margin:0;">${escapeHtml(info.title || 'Onderzoek loyaliteit')}</h2>
        </div>
        <p class="small" style="margin:0;">
          ${
            phase === 'EXEC_INVESTIGATE_RESULT'
              ? `${escapeHtml(presName)} bekijkt privé de partijkaart van <strong>${hasTarget ? escapeHtml(targetName) : 'een speler'}</strong>.`
              : `${escapeHtml(presName)} kiest een speler om privé te onderzoeken.`
          }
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
        <div class="power-header" style="justify-content:center;">
          <div class="power-medallion">${artPowerIcon('PEEK', 'power-svg')}</div>
          <h2 style="margin:0;">${escapeHtml(info.title || 'Beleid spieken')}</h2>
        </div>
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
        <div class="power-header" style="justify-content:center;">
          <div class="power-medallion">${artPowerIcon('SPECIAL_ELECTION', 'power-svg')}</div>
          <h2 style="margin:0;">${escapeHtml(info.title || 'Speciale verkiezing')}</h2>
        </div>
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
        <div class="power-header" style="justify-content:center;">
          <div class="power-medallion">${artPowerIcon('EXECUTION', 'power-svg')}</div>
          <h2 style="margin:0;">${escapeHtml(info.title || 'Executie')}</h2>
        </div>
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

function renderRosterListCard(state, theme) {
  const presId = state.government.presidentId;
  const chancId = state.government.chancellorId;
  const roster = state.players
    .map((p, i) => {
      const badges = [];
      if (p.id === presId) {
        badges.push(`<span class="badge badge-gold">${artTokenIcon('president')} ${escapeHtml(theme?.positions?.president || 'Pres')}</span>`);
      }
      if (p.id === chancId) {
        badges.push(`<span class="badge badge-ink">${artTokenIcon('chancellor')} ${escapeHtml(theme?.positions?.chancellor || 'Kans')}</span>`);
      }
      if (p.id === state.government.lastElectedPresidentId) badges.push('<span class="badge badge-muted">Ex-P</span>');
      if (p.id === state.government.lastElectedChancellorId) badges.push('<span class="badge badge-muted">Ex-K</span>');
      if (p.wasInvestigated) badges.push('<span class="badge badge-b">Onderzocht</span>');
      if (!p.alive) badges.push(`<span class="badge badge-muted">${artTokenIcon('dead')} Dood</span>`);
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

  return `
    <section class="card stack">
      <h3 style="margin:0;">Aan tafel (${state.players.length})</h3>
      <ul class="player-list">${roster}</ul>
    </section>
  `;
}

function renderRecentLogCard(state, theme) {
  const recentLog = [...state.history]
    .reverse()
    .slice(0, 6)
    .map((h) => {
      const outcome = h.chaos
        ? `<span class="badge badge-b">Chaos → ${escapeHtml(policyShort(theme, h.chaosPolicy))}</span>`
        : h.vetoApproved
          ? '<span class="badge badge-gold">Veto</span>'
          : h.enactedPolicy
            ? `<span class="badge ${h.enactedPolicy === 'TEAM_A' ? 'badge-a' : 'badge-b'}">${escapeHtml(policyLabel(theme, h.enactedPolicy))}</span>`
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

  return `
    <section class="card stack">
      <h3 style="margin:0;">Laatste stemmingen</h3>
      <div class="log-list">${recentLog || '<p class="tiny muted" style="margin:0;">Nog geen stemmingen voltooid.</p>'}</div>
    </section>
  `;
}

export function renderBoardView({ state, theme, ui, connStatus }) {
  const boardLayout = ui.boardLayout === 'list' ? 'list' : 'ring';
  const connLabel =
    connStatus === 'online' ? 'Live' : connStatus === 'reconnecting' ? 'Herverbinden…' : 'Offline';

  return `
    <div class="board-shell">
      <header class="board-topbar">
        <div class="row row-wrap" style="gap:0.65rem;">
          <span class="conn-dot conn-${connStatus}"></span>
          <h1 class="board-title">Secret Hitler</h1>
          <span class="badge badge-gold mono">${escapeHtml(state.roomCode)}</span>
          <span class="tiny" style="opacity:0.82;">${connLabel}${state.roundNumber > 0 ? ` · Ronde ${state.roundNumber}` : ''}</span>
        </div>
        <div class="board-controls">
          <div class="layout-switch" role="group" aria-label="Spelersweergave">
            <button
              type="button"
              class="layout-switch-btn ${boardLayout === 'ring' ? 'is-active' : ''}"
              data-action="set-board-layout"
              data-layout="ring"
            >Kring</button>
            <button
              type="button"
              class="layout-switch-btn ${boardLayout === 'list' ? 'is-active' : ''}"
              data-action="set-board-layout"
              data-layout="list"
            >Lijst</button>
          </div>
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
          : boardLayout === 'ring'
            ? `
          ${renderRuleStrip(state, theme)}
          <div class="board-ring-grid">
            ${renderTableRing(state, theme)}
            <div class="stack" style="gap:0.95rem;">
              ${renderStageCard(state, theme, 'ring')}
              ${state.phase !== 'LOBBY' ? renderRecentLogCard(state, theme) : ''}
            </div>
          </div>
          ${state.phase !== 'LOBBY' ? `<div class="stack" style="gap:0.95rem;">${renderPolicyBoards(state, theme)}</div>` : ''}
        `
            : `
          <div class="board-layout">
            <div class="board-main-col">
              ${renderRuleStrip(state, theme)}
              ${renderStageCard(state, theme, 'list')}
              ${state.phase !== 'LOBBY' ? renderPolicyBoards(state, theme) : ''}
            </div>
            <aside class="board-side-col">
              ${renderRosterListCard(state, theme)}
              ${state.phase !== 'LOBBY' ? renderRecentLogCard(state, theme) : ''}
            </aside>
          </div>
        `
      }

      <footer class="license-footer">${escapeHtml(theme?.licenseCredit || '')}</footer>
    </div>
  `;
}