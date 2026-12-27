import { PHASES, getCurrentPresident, getEligibleChancellorIds, getInvestigablePlayerIds } from './engine.js';
import { BOARD_POWERS, LEADER_DANGER_THRESHOLD, ROLES, getRecommendedConfig, resolveGameConfig } from './rules.js';

function getKnownTeammates(state, viewer) {
  if (!viewer || !viewer.role || !state.config) return [];
  if (viewer.role === ROLES.ROLE_A) return [];

  if (viewer.role === ROLES.ROLE_B) {
    return state.players
      .filter((p) => p.id !== viewer.id && (p.role === ROLES.ROLE_B || p.role === ROLES.LEADER))
      .map((p) => ({ id: p.id, name: p.name, role: p.role }));
  }

  if (viewer.role === ROLES.LEADER && state.config.leaderKnowsAllies) {
    return state.players
      .filter((p) => p.id !== viewer.id && p.role === ROLES.ROLE_B)
      .map((p) => ({ id: p.id, name: p.name, role: p.role }));
  }

  return [];
}

function sanitizeHistoryEntry(entry, isGameOver) {
  const base = {
    id: entry.id,
    roundNumber: entry.roundNumber,
    presidentId: entry.presidentId,
    chancellorId: entry.chancellorId,
    votes: entry.votes,
    jaCount: entry.jaCount,
    neinCount: entry.neinCount,
    passed: entry.passed,
    isSpecialElection: entry.isSpecialElection,
    verifiedNotLeader: entry.verifiedNotLeader,
    leaderElected: entry.leaderElected,
    vetoRequested: entry.vetoRequested,
    vetoApproved: entry.vetoApproved,
    enactedPolicy: entry.enactedPolicy,
    chaos: entry.chaos,
    chaosPolicy: entry.chaosPolicy,
    timestamp: entry.timestamp,
    powerAction: entry.powerAction
      ? {
          type: entry.powerAction.type,
          targetId: entry.powerAction.targetId ?? null,
          ...(isGameOver
            ? {
                revealedParty: entry.powerAction.revealedParty ?? null,
                executedRole: entry.powerAction.executedRole ?? null,
                executedParty: entry.powerAction.executedParty ?? null,
              }
            : {}),
        }
      : null,
  };

  if (isGameOver) {
    base.drawnCards = entry.drawnCards;
    base.presidentDiscarded = entry.presidentDiscarded;
    base.chancellorHand = entry.chancellorHand;
    base.chancellorDiscarded = entry.chancellorDiscarded;
  }

  return base;
}

function computeRoundMarkers(entry) {
  const markers = [];
  if (Array.isArray(entry.drawnCards) && entry.drawnCards.length === 3) {
    if (entry.drawnCards.every((c) => c === 'TEAM_B')) {
      markers.push('FORCED_TEAM_B');
    } else if (entry.presidentDiscarded === 'TEAM_A') {
      markers.push('PRESIDENT_DISCARDED_TEAM_A');
    }
  }
  if (
    Array.isArray(entry.chancellorHand) &&
    entry.chancellorHand.includes('TEAM_A') &&
    entry.chancellorHand.includes('TEAM_B') &&
    entry.enactedPolicy === 'TEAM_B'
  ) {
    markers.push('CHOSE_TEAM_B_OVER_TEAM_A');
  }
  if (entry.chaos) markers.push('CHAOS_ENACTED');
  if (entry.vetoApproved === true) markers.push('VETO_APPROVED');
  if (entry.vetoRequested && entry.vetoApproved === false) markers.push('VETO_REJECTED');
  if (entry.powerAction?.type === 'EXECUTION') {
    if (entry.powerAction.executedRole === ROLES.LEADER) {
      markers.push('LEADER_EXECUTED_GAME_OVER');
    } else if (entry.powerAction.executedParty === 'TEAM_A') {
      markers.push('EXECUTED_TEAM_A');
    }
  }
  if (entry.leaderElected) markers.push('LEADER_ELECTED_GAME_OVER');
  return markers;
}

/**
 * Bouwt het nabeschouwingsoverzicht uitsluitend op basis van feitelijke speldata.
 */
export function buildRecap(state) {
  if (state.phase !== PHASES.GAME_OVER) return null;

  const rounds = state.history.map((entry) => ({
    ...sanitizeHistoryEntry(entry, true),
    markers: computeRoundMarkers(entry),
  }));

  const perPlayer = state.players.map((player) => {
    let timesPresident = 0;
    let timesVotedDown = 0;
    let alignedVotes = 0;
    let scoredVotes = 0;

    for (const entry of state.history) {
      if (entry.presidentId === player.id) timesPresident += 1;
      if (!entry.passed && (entry.presidentId === player.id || entry.chancellorId === player.id)) {
        timesVotedDown += 1;
      }
      const vote = entry.votes[player.id];
      if (vote && entry.enactedPolicy) {
        scoredVotes += 1;
        const aligned =
          (entry.enactedPolicy === player.party && vote === 'JA') ||
          (entry.enactedPolicy !== player.party && vote === 'NEIN');
        if (aligned) alignedVotes += 1;
      }
    }

    return {
      id: player.id,
      name: player.name,
      role: player.role,
      party: player.party,
      alive: player.alive,
      timesPresident,
      timesVotedDown,
      alignedVotes,
      scoredVotes,
      alignedRate: scoredVotes > 0 ? Math.round((alignedVotes / scoredVotes) * 100) : null,
    };
  });

  const pickLeaders = (list, key, { minSampleKey = null, minSample = 2 } = {}) => {
    let valid = list.filter((item) => typeof item[key] === 'number' && item[key] > 0);
    if (minSampleKey) {
      const withMinSample = valid.filter((item) => (item[minSampleKey] ?? 0) >= minSample);
      if (withMinSample.length > 0) valid = withMinSample;
    }
    if (valid.length === 0) return [];
    const maxVal = Math.max(...valid.map((item) => item[key]));
    return valid
      .filter((item) => item[key] === maxVal)
      .map((item) => ({
        id: item.id,
        name: item.name,
        value: maxVal,
        ...(key === 'alignedRate'
          ? { alignedVotes: item.alignedVotes, scoredVotes: item.scoredVotes }
          : {}),
      }));
  };

  const durationMs =
    state.startedAt && state.endedAt ? Math.max(0, state.endedAt - state.startedAt) : 0;

  return {
    durationMs,
    reshuffleCount: state.stats.reshuffleCount,
    players: perPlayer,
    rounds,
    highlights: {
      mostPresident: pickLeaders(perPlayer, 'timesPresident'),
      mostVotedDown: pickLeaders(perPlayer, 'timesVotedDown'),
      mostAligned: pickLeaders(perPlayer, 'alignedRate', { minSampleKey: 'scoredVotes', minSample: 2 }),
    },
  };
}

/**
 * Geeft de veilige weergave terug voor één speler (of voor het centrale bord als playerId === null).
 */
export function getViewForPlayer(state, playerId = null) {
  const isBoardView = playerId === null;
  const isGameOver = state.phase === PHASES.GAME_OVER;
  const viewer = isBoardView ? null : state.players.find((p) => p.id === playerId) ?? null;
  const currentPresident = getCurrentPresident(state);
  const isCurrentPresident = Boolean(viewer && currentPresident && viewer.id === currentPresident.id);
  const isCurrentChancellor = Boolean(
    viewer && state.nominatedChancellorId && viewer.id === state.nominatedChancellorId
  );

  const recommendedConfig = getRecommendedConfig(state.players.length);
  const lobbyConfigCheck = resolveGameConfig(state.players.length, state.configOverride);

  const verifiedNotLeaderSet = new Set(
    state.history
      .filter((entry) => entry.verifiedNotLeader && entry.chancellorId)
      .map((entry) => entry.chancellorId)
  );

  const playersView = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    alive: p.alive,
    ready: p.ready,
    connected: p.connected,
    isHost: p.id === state.hostId,
    hasVoted: state.phase === PHASES.VOTING ? Object.hasOwn(state.votes, p.id) : false,
    wasInvestigated: state.investigatedIds.includes(p.id),
    investigatedById: state.investigatedBy?.[p.id] ?? null,
    verifiedNotLeader: verifiedNotLeaderSet.has(p.id),
    ...(isGameOver ? { role: p.role, party: p.party } : {}),
  }));

  const currentVoteReveal =
    state.phase === PHASES.VOTE_REVEAL ? state.currentVoteResult : null;

  let privateInvestigation = null;
  if (state.phase === PHASES.EXEC_INVESTIGATE_RESULT && state.investigationResult) {
    privateInvestigation = isCurrentPresident
      ? {
          targetId: state.investigationResult.targetId,
          party: state.investigationResult.party,
        }
      : {
          targetId: state.investigationResult.targetId,
        };
  }

  let privateLegislativeCards = null;
  if (
    (state.phase === PHASES.LEGISLATIVE_PRES && isCurrentPresident) ||
    (state.phase === PHASES.LEGISLATIVE_CHANC && isCurrentChancellor)
  ) {
    privateLegislativeCards = [...state.legislativeCards];
  }

  const privatePeekCards =
    state.phase === PHASES.EXEC_PEEK && isCurrentPresident ? [...state.peekCards] : null;

  const activeEntry = state.activeRoundEntryId
    ? state.history.find((entry) => entry.id === state.activeRoundEntryId) ?? null
    : null;

  return {
    roomCode: state.roomCode,
    themeId: state.themeId,
    phase: state.phase,
    paused: state.paused,
    isBoardView,
    hostId: state.hostId,
    roundNumber: state.roundNumber,
    players: playersView,
    lobby:
      state.phase === PHASES.LOBBY
        ? {
            recommendedConfig,
            effectiveConfig: lobbyConfigCheck.config,
            warnings: lobbyConfigCheck.warnings,
            hasOverride: state.configOverride !== null,
            needsMorePlayers: state.players.length < 5 && state.configOverride === null,
          }
        : null,
    config: state.config,
    configWarnings: state.configWarnings,
    board: {
      type: state.config?.boardType ?? recommendedConfig.boardType,
      powers: BOARD_POWERS[state.config?.boardType ?? recommendedConfig.boardType],
      enacted: { ...state.enacted },
      electionTracker: state.electionTracker,
      vetoUnlocked: state.vetoUnlocked,
      dangerZone: state.enacted.TEAM_B >= LEADER_DANGER_THRESHOLD,
      drawPileCount: state.drawPile.length,
      discardPileCount: state.discardPile.length,
      reshuffledThisRound:
        (state.reshuffleVisibleUntilRound ?? state.lastReshuffleAtRound) !== null &&
        state.roundNumber <= (state.reshuffleVisibleUntilRound ?? state.lastReshuffleAtRound),
    },
    government: {
      presidentId: currentPresident?.id ?? null,
      chancellorId: state.nominatedChancellorId,
      lastElectedPresidentId: state.lastElectedPresidentId,
      lastElectedChancellorId: state.lastElectedChancellorId,
      isSpecialElection: state.specialElectionReturnIndex !== null,
      verifiedNotLeader: Boolean(activeEntry?.verifiedNotLeader),
      verifiedNotLeaderIds: Array.from(verifiedNotLeaderSet),
      vetoRequestedThisRound: Boolean(activeEntry?.vetoRequested),
    },
    eligibleChancellorIds:
      state.phase === PHASES.NOMINATION ? getEligibleChancellorIds(state) : [],
    investigablePlayerIds:
      state.phase === PHASES.EXEC_INVESTIGATE ? getInvestigablePlayerIds(state) : [],
    voteReveal: currentVoteReveal,
    history: state.history.map((entry) => sanitizeHistoryEntry(entry, isGameOver)),
    me: viewer
      ? {
          id: viewer.id,
          name: viewer.name,
          alive: viewer.alive,
          isHost: viewer.id === state.hostId,
          ready: viewer.ready,
          role: viewer.role,
          party: viewer.party,
          knownTeammates: getKnownTeammates(state, viewer),
          hasVoted: state.phase === PHASES.VOTING ? Object.hasOwn(state.votes, viewer.id) : false,
        }
      : null,
    private: {
      legislativeCards: privateLegislativeCards,
      peekCards: privatePeekCards,
      investigation: privateInvestigation,
    },
    winner: state.winner,
    winReason: state.winReason,
    recap: isGameOver ? buildRecap(state) : null,
  };
}
