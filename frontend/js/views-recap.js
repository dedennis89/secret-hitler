import { artPolicyEmblem, artTokenIcon } from './art.js';
import {
  escapeHtml,
  getPlayerName,
  policyLabel,
  policyShort,
  powerTitle,
  roleName,
  teamName,
  teamPlural,
} from './helpers.js';

function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) return `${hours}u ${String(mins).padStart(2, '0')}m`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
  return `${secs}s`;
}

function renderPolicyFlow(entry, theme) {
  if (!Array.isArray(entry.drawnCards) || entry.drawnCards.length === 0) return '';

  // Markeer hoogstens één kaart als afgelegd (voorkomt dubbel doorstrepen bij dubbele kaarten).
  let presDiscardRemaining = entry.presidentDiscarded ? 1 : 0;
  const drawnHtml = entry.drawnCards
    .map((card) => {
      let discarded = false;
      if (presDiscardRemaining > 0 && card === entry.presidentDiscarded) {
        discarded = true;
        presDiscardRemaining -= 1;
      }
      const cls = card === 'TEAM_A' ? 'team-a' : 'team-b';
      return `<span class="mini-decree ${cls} ${discarded ? 'is-discarded' : ''}" title="${discarded ? 'Afgelegd door President' : 'Doorgestuurd'}">${artPolicyEmblem(card, '')}${escapeHtml(policyShort(theme, card))}</span>`;
    })
    .join('');

  let chancHtml = '';
  if (Array.isArray(entry.chancellorHand) && entry.chancellorHand.length > 0) {
    let chancDiscardRemaining = entry.chancellorDiscarded ? 1 : 0;
    let enactedRemaining = entry.enactedPolicy ? 1 : 0;
    chancHtml = entry.chancellorHand
      .map((card) => {
        const cls = card === 'TEAM_A' ? 'team-a' : 'team-b';
        if (entry.vetoApproved) {
          return `<span class="mini-decree ${cls} is-discarded" title="Afgelegd via veto">${artPolicyEmblem(card, '')}${escapeHtml(policyShort(theme, card))}</span>`;
        }
        if (enactedRemaining > 0 && card === entry.enactedPolicy) {
          enactedRemaining -= 1;
          return `<span class="mini-decree ${cls} is-enacted" title="Aangenomen wet">${artPolicyEmblem(card, '')}${escapeHtml(policyShort(theme, card))} ✓</span>`;
        }
        if (chancDiscardRemaining > 0 && card === entry.chancellorDiscarded) {
          chancDiscardRemaining -= 1;
          return `<span class="mini-decree ${cls} is-discarded" title="Afgelegd door Kanselier">${artPolicyEmblem(card, '')}${escapeHtml(policyShort(theme, card))}</span>`;
        }
        return `<span class="mini-decree ${cls}">${artPolicyEmblem(card, '')}${escapeHtml(policyShort(theme, card))}</span>`;
      })
      .join('');
  }

  return `
    <div class="stack" style="gap:0.4rem;">
      <div class="mini-card-row">
        <span class="tiny muted" style="min-width:88px;font-weight:700;">Getrokken (3):</span>
        ${drawnHtml}
      </div>
      ${
        chancHtml
          ? `
        <div class="mini-card-row">
          <span class="tiny muted" style="min-width:88px;font-weight:700;">Kanselier (2):</span>
          <span class="flow-arrow" aria-hidden="true">→</span>
          ${chancHtml}
        </div>
      `
          : ''
      }
    </div>
  `;
}

function formatLeaderList(leaders, suffix = '×') {
  if (!Array.isArray(leaders) || leaders.length === 0) {
    return { value: '—', names: 'Geen data' };
  }
  const value = `${leaders[0].value}${suffix}`;
  const names = leaders
    .map((l) =>
      typeof l.alignedVotes === 'number' && typeof l.scoredVotes === 'number'
        ? `${l.name} (${l.alignedVotes}/${l.scoredVotes})`
        : l.name
    )
    .join(', ');
  return { value, names };
}

function markerBadgeClass(key) {
  if (
    key === 'EXECUTED_TEAM_A' ||
    key === 'CHOSE_TEAM_B_OVER_TEAM_A' ||
    key === 'PRESIDENT_DISCARDED_TEAM_A' ||
    key === 'LEADER_ELECTED_GAME_OVER' ||
    key === 'CHAOS_ENACTED'
  ) {
    return 'badge-b';
  }
  if (key === 'LEADER_EXECUTED_GAME_OVER') return 'badge-a';
  if (key === 'VETO_APPROVED' || key === 'VETO_REJECTED') return 'badge-gold';
  return 'badge-muted';
}

export function renderRecapSection({ state, theme, isHost = false, showRematch = false }) {
  const winner = state.winner;
  const reasonText =
    theme?.gameOverReasons?.[state.winReason]?.[winner] || 'Het spel is afgelopen.';
  const recap = state.recap;
  const statLabels = theme?.recapLabels?.stats || {};
  const markerLabels = theme?.recapLabels?.markers || {};
  const votesLabel = theme?.votes || { JA: 'JA!', NEIN: 'NEIN!' };

  const mostPres = formatLeaderList(recap?.highlights?.mostPresident, '×');
  const mostDown = formatLeaderList(recap?.highlights?.mostVotedDown, '×');
  const mostAligned = formatLeaderList(recap?.highlights?.mostAligned, '%');
  const roundCount = recap?.rounds?.length ?? state.history?.length ?? 0;

  const playerRows = (recap?.players || state.players)
    .map((p) => {
      const party = p.party === 'TEAM_A' ? 'TEAM_A' : 'TEAM_B';
      const cls = party === 'TEAM_A' ? 'badge-a' : 'badge-b';
      const emblemCls = party === 'TEAM_A' ? 'is-a' : 'is-b';
      const detail =
        typeof p.timesPresident === 'number'
          ? `Pres: ${p.timesPresident}× · Weggestemd: ${p.timesVotedDown}× · Team-lijn: ${p.alignedRate !== null ? `${p.alignedRate}%` : '—'}`
          : '';
      return `
        <li class="recap-role-item ${p.alive ? '' : 'is-dead'}">
          ${artPolicyEmblem(party, `recap-role-emblem ${emblemCls}`)}
          <div style="flex:1;min-width:0;">
            <div class="row-between" style="gap:0.35rem;flex-wrap:wrap;">
              <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(p.name)}${!p.alive ? ` ${artTokenIcon('dead')}` : ''}</strong>
              <span class="badge ${cls}">${escapeHtml(roleName(theme, p.role))}</span>
            </div>
            ${detail ? `<div class="tiny muted" style="margin-top:0.15rem;">${escapeHtml(detail)}</div>` : ''}
          </div>
        </li>
      `;
    })
    .join('');

  const rounds = recap?.rounds || [];
  const roundsHtml = rounds
    .map((entry, idx) => {
      const presName = getPlayerName(state, entry.presidentId);
      const chancName = getPlayerName(state, entry.chancellorId);

      let outcomeBadge = '<span class="badge badge-muted">Afgewezen</span>';
      if (entry.leaderElected) {
        outcomeBadge = `<span class="badge badge-b">${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')} verkozen</span>`;
      } else if (entry.chaos) {
        outcomeBadge = `<span class="badge badge-b">Chaos → ${escapeHtml(policyShort(theme, entry.chaosPolicy))}</span>`;
      } else if (entry.vetoApproved) {
        outcomeBadge = '<span class="badge badge-gold">Veto</span>';
      } else if (entry.enactedPolicy) {
        outcomeBadge = `<span class="badge ${entry.enactedPolicy === 'TEAM_A' ? 'badge-a' : 'badge-b'}">${escapeHtml(policyLabel(theme, entry.enactedPolicy))}</span>`;
      } else if (entry.passed) {
        outcomeBadge = '<span class="badge badge-ink">Aangenomen</span>';
      }

      const markersHtml = (entry.markers || [])
        .map((m) => `<span class="badge ${markerBadgeClass(m)}">${escapeHtml(markerLabels[m] || m)}</span>`)
        .join('');

      let powerHtml = '';
      if (entry.powerAction) {
        const pTitle = powerTitle(theme, entry.powerAction.type);
        const tName = entry.powerAction.targetId
          ? getPlayerName(state, entry.powerAction.targetId)
          : '';
        let extra = '';
        if (entry.powerAction.type === 'INVESTIGATE' && entry.powerAction.revealedParty) {
          extra = ` → zag ${escapeHtml(teamName(theme, entry.powerAction.revealedParty))}`;
        } else if (entry.powerAction.type === 'EXECUTION' && entry.powerAction.executedRole) {
          extra = ` (${escapeHtml(roleName(theme, entry.powerAction.executedRole))})`;
        }
        powerHtml = `<div class="tiny"><strong>Macht:</strong> ${escapeHtml(pTitle)}${tName ? ` op ${escapeHtml(tName)}` : ''}${extra}</div>`;
      }

      const votesHtml = Object.entries(entry.votes || {})
        .map(([pid, v]) => {
          const vCls = v === 'JA' ? 'ja' : 'nein';
          const vText = v === 'JA' ? votesLabel.JA : votesLabel.NEIN;
          return `<span class="vote-mini ${vCls}">${escapeHtml(getPlayerName(state, pid))}: ${escapeHtml(vText)}</span>`;
        })
        .join('');

      return `
        <details class="recap-round" ${idx === rounds.length - 1 ? 'open' : ''}>
          <summary>
            <div class="row-between">
              <strong class="small">R${entry.roundNumber}: ${escapeHtml(presName)} + ${escapeHtml(chancName)}</strong>
              ${outcomeBadge}
            </div>
            <div class="row row-wrap tiny muted" style="gap:0.3rem;">
              <span>${entry.jaCount} ${escapeHtml(votesLabel.JA)} / ${entry.neinCount} ${escapeHtml(votesLabel.NEIN)}</span>
              ${entry.isSpecialElection ? '<span class="badge badge-gold">Spec. verkiezing</span>' : ''}
              ${entry.verifiedNotLeader ? `<span class="badge badge-a">Niet ${escapeHtml(theme?.roles?.LEADER?.name || 'Hitler')}</span>` : ''}
              ${markersHtml}
            </div>
          </summary>
          <div class="recap-round-body">
            ${renderPolicyFlow(entry, theme)}
            ${powerHtml}
            <div class="vote-mini-grid">${votesHtml}</div>
          </div>
        </details>
      `;
    })
    .join('');

  return `
    <article class="news-sheet stack" style="gap:1rem;">
      <header class="news-masthead">
        <div class="news-kicker-row">
          <span>Staatsarchief · Kamer ${escapeHtml(state.roomCode)}</span>
          <span>${roundCount} stemming${roundCount === 1 ? '' : 'en'}</span>
        </div>
        <h2 class="news-paper-title">Extra Editie</h2>
      </header>

      <div class="center stack" style="gap:0.55rem;">
        <div>
          <span class="stamp stamp-xl stamp-slam ${winner === 'TEAM_A' ? 'stamp-team-a' : 'stamp-team-b'}">
            ${escapeHtml(teamPlural(theme, winner))} winnen!
          </span>
        </div>
        <h3 class="news-headline">${escapeHtml(reasonText)}</h3>
        ${
          showRematch
            ? isHost
              ? '<button type="button" class="btn btn-primary btn-full" style="margin-top:0.25rem;" data-action="reset-to-lobby">Nieuwe zitting (terug naar lobby)</button>'
              : '<p class="tiny muted" style="margin:0;">De host kan dezelfde groep terugzetten naar de lobby.</p>'
            : ''
        }
      </div>

      ${
        recap
          ? `
        <section class="stack" style="gap:0.55rem;">
          <h3 class="news-section-head">Dossierstatistieken</h3>
          <div class="recap-stats-grid">
            <div class="stat-card">
              <div class="stat-label">${escapeHtml(statLabels.mostPresident || 'Vaakst President')}</div>
              <div class="stat-value">${escapeHtml(mostPres.value)}</div>
              <div class="stat-sub">${escapeHtml(mostPres.names)}</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">${escapeHtml(statLabels.mostVotedDown || 'Vaakst weggestemd')}</div>
              <div class="stat-value">${escapeHtml(mostDown.value)}</div>
              <div class="stat-sub">${escapeHtml(mostDown.names)}</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">${escapeHtml(statLabels.mostAligned || 'Team-lijn achteraf')}</div>
              <div class="stat-value">${escapeHtml(mostAligned.value)}</div>
              <div class="stat-sub">${escapeHtml(mostAligned.names)}</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">${escapeHtml(statLabels.duration || 'Speelduur')}</div>
              <div class="stat-value">${escapeHtml(formatDuration(recap.durationMs))}</div>
              <div class="stat-sub">${escapeHtml(statLabels.reshuffles || 'Opnieuw geschud')}: ${recap.reshuffleCount}×</div>
            </div>
          </div>
        </section>
      `
          : ''
      }

      <section class="stack" style="gap:0.55rem;">
        <h3 class="news-section-head">Ontmaskerde rollen</h3>
        <ul class="recap-roles-grid">${playerRows}</ul>
      </section>

      ${
        rounds.length > 0
          ? `
        <section class="stack" style="gap:0.55rem;">
          <h3 class="news-section-head">Ronde-archief (${rounds.length} stemmingen)</h3>
          <p class="tiny muted" style="margin:0;">Tik op een ronde om de exacte kaarten, eventuele machten en alle stemmen open te klappen.</p>
          <div class="stack" style="gap:0.45rem;">${roundsHtml}</div>
        </section>
      `
          : ''
      }
    </article>
  `;
}