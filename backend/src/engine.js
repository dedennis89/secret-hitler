import { randomInt } from 'node:crypto';
import {
  CHAOS_THRESHOLD,
  DECK_COMPOSITION,
  LEADER_DANGER_THRESHOLD,
  MIN_OFFICIAL_PLAYERS,
  ROLES,
  TEAMS,
  VETO_UNLOCK_THRESHOLD,
  WIN_POLICIES,
  getBoardPower,
  getRoleParty,
  resolveGameConfig,
} from './rules.js';

export const PHASES = Object.freeze({
  LOBBY: 'LOBBY',
  NIGHT_REVEAL: 'NIGHT_REVEAL',
  NOMINATION: 'NOMINATION',
  VOTING: 'VOTING',
  VOTE_REVEAL: 'VOTE_REVEAL',
  LEGISLATIVE_PRES: 'LEGISLATIVE_PRES',
  LEGISLATIVE_CHANC: 'LEGISLATIVE_CHANC',
  VETO_RESPONSE: 'VETO_RESPONSE',
  EXEC_INVESTIGATE: 'EXEC_INVESTIGATE',
  EXEC_INVESTIGATE_RESULT: 'EXEC_INVESTIGATE_RESULT',
  EXEC_PEEK: 'EXEC_PEEK',
  EXEC_SPECIAL: 'EXEC_SPECIAL',
  EXEC_KILL: 'EXEC_KILL',
  GAME_OVER: 'GAME_OVER',
});

export class GameError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GameError';
    this.code = code;
  }
}

/**
 * Cryptografisch eerlijke Fisher-Yates shuffle.
 * In unit tests kan een eigen rng (() => 0..1) meegegeven worden.
 */
function shuffle(items, rng = null) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = rng ? Math.floor(rng() * (i + 1)) : randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildPolicyDeck(rng = null) {
  const deck = [
    ...Array(DECK_COMPOSITION.TEAM_A).fill(TEAMS.TEAM_A),
    ...Array(DECK_COMPOSITION.TEAM_B).fill(TEAMS.TEAM_B),
  ];
  return shuffle(deck, rng);
}

function ensureDeck(state, rng = null, extendIntoNextRound = false) {
  if (state.drawPile.length >= 3) return false;
  state.drawPile = shuffle([...state.drawPile, ...state.discardPile], rng);
  state.discardPile = [];
  state.stats.reshuffleCount += 1;
  state.lastReshuffleAtRound = state.roundNumber;
  state.reshuffleVisibleUntilRound = extendIntoNextRound
    ? state.roundNumber + 1
    : state.roundNumber;
  return true;
}

function assertNotPaused(state) {
  if (state.paused) {
    throw new GameError('GAME_PAUSED', 'Het spel is momenteel gepauzeerd door de host.');
  }
}

function assertPhase(state, allowedPhases) {
  const list = Array.isArray(allowedPhases) ? allowedPhases : [allowedPhases];
  if (!list.includes(state.phase)) {
    throw new GameError(
      'INVALID_PHASE',
      `Deze actie is niet mogelijk in de huidige fase (${state.phase}).`
    );
  }
}

function assertHost(state, actorId) {
  if (actorId !== state.hostId) {
    throw new GameError('NOT_HOST', 'Alleen de host mag deze actie uitvoeren.');
  }
}

function getPlayer(state, playerId) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) {
    throw new GameError('PLAYER_NOT_FOUND', 'Speler niet gevonden in deze kamer.');
  }
  return player;
}

export function getAlivePlayers(state) {
  return state.players.filter((p) => p.alive);
}

export function getCurrentPresident(state) {
  if (state.presidentIndex === null || !state.players[state.presidentIndex]) {
    return null;
  }
  return state.players[state.presidentIndex];
}

function assertCurrentPresident(state, actorId) {
  const pres = getCurrentPresident(state);
  if (!pres || pres.id !== actorId || !pres.alive) {
    throw new GameError('NOT_PRESIDENT', 'Alleen de huidige President mag deze actie uitvoeren.');
  }
  return pres;
}

function assertCurrentChancellor(state, actorId) {
  if (!state.nominatedChancellorId || state.nominatedChancellorId !== actorId) {
    throw new GameError('NOT_CHANCELLOR', 'Alleen de huidige Kanselier mag deze actie uitvoeren.');
  }
  const chanc = getPlayer(state, actorId);
  if (!chanc.alive) {
    throw new GameError('PLAYER_DEAD', 'Deze speler is uitgeschakeld.');
  }
  return chanc;
}

function touch(state, now = Date.now()) {
  state.updatedAt = now;
}

function finishGame(state, winner, reason, now = Date.now()) {
  state.phase = PHASES.GAME_OVER;
  state.winner = winner;
  state.winReason = reason;
  state.endedAt = now;
  state.legislativeCards = [];
  state.peekCards = [];
  state.investigationResult = null;
  touch(state, now);
}

function findNextAliveIndex(players, fromIndex) {
  const len = players.length;
  for (let offset = 1; offset <= len; offset += 1) {
    const idx = (fromIndex + offset) % len;
    if (players[idx].alive) return idx;
  }
  throw new GameError('NO_ALIVE_PLAYERS', 'Er zijn geen levende spelers meer over.');
}

function advanceToNextPresident(state) {
  const anchorIndex =
    state.specialElectionReturnIndex !== null
      ? state.specialElectionReturnIndex
      : state.presidentIndex;
  state.specialElectionReturnIndex = null;
  state.presidentIndex = findNextAliveIndex(state.players, anchorIndex);
  state.nominatedChancellorId = null;
  state.votes = {};
  state.currentVoteResult = null;
  state.legislativeCards = [];
  state.peekCards = [];
  state.investigationResult = null;
  state.activeRoundEntryId = null;
  state.roundNumber += 1;
}

function getLatestHistoryEntry(state) {
  if (!state.activeRoundEntryId) return null;
  return state.history.find((entry) => entry.id === state.activeRoundEntryId) ?? null;
}

function checkPolicyWin(state, now) {
  if (state.enacted.TEAM_A >= WIN_POLICIES.TEAM_A) {
    finishGame(state, TEAMS.TEAM_A, 'POLICIES_ENACTED', now);
    return true;
  }
  if (state.enacted.TEAM_B >= WIN_POLICIES.TEAM_B) {
    finishGame(state, TEAMS.TEAM_B, 'POLICIES_ENACTED', now);
    return true;
  }
  return false;
}

function triggerChaos(state, historyEntry, rng = null, now = Date.now()) {
  ensureDeck(state, rng, true);
  const chaosPolicy = state.drawPile.shift();
  state.enacted[chaosPolicy] += 1;
  state.vetoUnlocked = state.enacted.TEAM_B >= VETO_UNLOCK_THRESHOLD;
  state.electionTracker = 0;
  // Bij Chaos vervallen alle term limits.
  state.lastElectedPresidentId = null;
  state.lastElectedChancellorId = null;

  if (historyEntry) {
    historyEntry.chaos = true;
    historyEntry.chaosPolicy = chaosPolicy;
  }

  if (checkPolicyWin(state, now)) {
    return true;
  }

  ensureDeck(state, rng, true);

  // Presidentiële macht op dit vakje wordt bij Chaos expliciet genegeerd.
  advanceToNextPresident(state);
  state.phase = PHASES.NOMINATION;
  touch(state, now);
  return false;
}

/**
 * Bepaalt welke levende spelers op dit moment als Kanselier genomineerd mogen worden.
 */
export function getEligibleChancellorIds(state) {
  const pres = getCurrentPresident(state);
  if (!pres) return [];

  const alive = getAlivePlayers(state);
  const applyPresidentTermLimit = alive.length > 5;

  const eligible = alive.filter((p) => {
    if (p.id === pres.id) return false;
    if (p.id === state.lastElectedChancellorId) return false;
    if (applyPresidentTermLimit && p.id === state.lastElectedPresidentId) return false;
    return true;
  });

  // Veiligheidsvangnet alleen bij extreme admin-override (< 5 levende spelers).
  if (eligible.length === 0) {
    return alive.filter((p) => p.id !== pres.id).map((p) => p.id);
  }

  return eligible.map((p) => p.id);
}

export function getInvestigablePlayerIds(state) {
  const pres = getCurrentPresident(state);
  if (!pres) return [];
  return getAlivePlayers(state)
    .filter((p) => p.id !== pres.id && !state.investigatedIds.includes(p.id))
    .map((p) => p.id);
}

export function createGameState({
  roomCode,
  hostId,
  hostName,
  themeId = 'classic',
  now = Date.now(),
}) {
  return {
    roomCode,
    hostId,
    themeId,
    phase: PHASES.LOBBY,
    paused: false,
    players: [
      {
        id: hostId,
        name: String(hostName).trim().slice(0, 24),
        role: null,
        party: null,
        alive: true,
        ready: false,
        connected: true,
      },
    ],
    configOverride: null,
    config: null,
    configWarnings: [],
    drawPile: [],
    discardPile: [],
    enacted: {
      TEAM_A: 0,
      TEAM_B: 0,
    },
    electionTracker: 0,
    vetoUnlocked: false,
    presidentIndex: null,
    specialElectionReturnIndex: null,
    nominatedChancellorId: null,
    lastElectedPresidentId: null,
    lastElectedChancellorId: null,
    votes: {},
    currentVoteResult: null,
    legislativeCards: [],
    peekCards: [],
    investigatedIds: [],
    investigatedBy: {},
    investigationResult: null,
    roundNumber: 0,
    activeRoundEntryId: null,
    history: [],
    stats: {
      reshuffleCount: 0,
    },
    lastReshuffleAtRound: null,
    reshuffleVisibleUntilRound: null,
    winner: null,
    winReason: null,
    createdAt: now,
    updatedAt: now,
    startedAt: null,
    endedAt: null,
  };
}

export function addPlayer(state, { id, name }, now = Date.now()) {
  assertPhase(state, PHASES.LOBBY);
  const cleanName = String(name ?? '').trim().slice(0, 24);
  if (!cleanName) {
    throw new GameError('INVALID_NAME', 'Vul een geldige naam in.');
  }
  if (state.players.some((p) => p.id === id)) {
    throw new GameError('DUPLICATE_PLAYER', 'Deze speler zit al in de kamer.');
  }
  if (
    state.players.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())
  ) {
    throw new GameError('DUPLICATE_NAME', 'Deze naam is al in gebruik in deze kamer.');
  }

  state.players.push({
    id,
    name: cleanName,
    role: null,
    party: null,
    alive: true,
    ready: false,
    connected: true,
  });
  touch(state, now);
  return state;
}

export function removePlayer(state, actorId, targetId, now = Date.now()) {
  assertPhase(state, PHASES.LOBBY);
  if (actorId !== targetId) {
    assertHost(state, actorId);
  }
  if (targetId === state.hostId) {
    throw new GameError('CANNOT_REMOVE_HOST', 'De host kan zichzelf niet uit de lobby verwijderen.');
  }
  const idx = state.players.findIndex((p) => p.id === targetId);
  if (idx === -1) {
    throw new GameError('PLAYER_NOT_FOUND', 'Speler niet gevonden.');
  }
  state.players.splice(idx, 1);

  // Override vervalt als aantal spelers niet meer klopt.
  if (state.configOverride) {
    const check = resolveGameConfig(state.players.length, state.configOverride);
    if (!check.valid) {
      state.configOverride = null;
    }
  }
  touch(state, now);
  return state;
}

export function reorderPlayers(state, actorId, orderedIds, now = Date.now()) {
  assertPhase(state, PHASES.LOBBY);
  assertHost(state, actorId);

  if (
    !Array.isArray(orderedIds) ||
    orderedIds.length !== state.players.length ||
    new Set(orderedIds).size !== state.players.length
  ) {
    throw new GameError('INVALID_ORDER', 'Ongeldige tafelvolgorde opgegeven.');
  }

  const byId = new Map(state.players.map((p) => [p.id, p]));
  const reordered = orderedIds.map((id) => {
    const p = byId.get(id);
    if (!p) throw new GameError('PLAYER_NOT_FOUND', 'Speler ontbreekt in nieuwe volgorde.');
    return p;
  });

  state.players = reordered;
  touch(state, now);
  return state;
}

export function updateConfigOverride(state, actorId, override, now = Date.now()) {
  assertPhase(state, PHASES.LOBBY);
  assertHost(state, actorId);

  if (override === null) {
    state.configOverride = null;
    touch(state, now);
    return state;
  }

  const result = resolveGameConfig(state.players.length, override);
  if (!result.valid) {
    throw new GameError('INVALID_CONFIG', result.error);
  }

  state.configOverride = {
    liberalCount: result.config.liberalCount,
    fascistCount: result.config.fascistCount,
    leaderKnowsAllies: result.config.leaderKnowsAllies,
  };
  touch(state, now);
  return state;
}

export function startGame(state, actorId, options = {}, now = Date.now()) {
  assertPhase(state, PHASES.LOBBY);
  assertHost(state, actorId);

  const playerCount = state.players.length;
  if (!state.configOverride && playerCount < MIN_OFFICIAL_PLAYERS) {
    throw new GameError(
      'NOT_ENOUGH_PLAYERS',
      `Je hebt minimaal ${MIN_OFFICIAL_PLAYERS} spelers nodig om te starten.`
    );
  }
  if (playerCount < 3) {
    throw new GameError('NOT_ENOUGH_PLAYERS', 'Minimaal 3 spelers vereist.');
  }

  const resolved = resolveGameConfig(playerCount, state.configOverride);
  if (!resolved.valid) {
    throw new GameError('INVALID_CONFIG', resolved.error);
  }

  const rng = options.rng ?? null;

  state.config = resolved.config;
  state.configWarnings = resolved.warnings;

  const roleDeck = shuffle(
    [
      ...Array(resolved.config.liberalCount).fill(ROLES.ROLE_A),
      ...Array(resolved.config.fascistCount).fill(ROLES.ROLE_B),
      ...Array(resolved.config.leaderCount).fill(ROLES.LEADER),
    ],
    rng
  );

  state.players.forEach((player, i) => {
    player.role = roleDeck[i];
    player.party = getRoleParty(roleDeck[i]);
    player.alive = true;
    player.ready = false;
  });

  state.drawPile = buildPolicyDeck(rng);
  state.discardPile = [];
  state.enacted = { TEAM_A: 0, TEAM_B: 0 };
  state.electionTracker = 0;
  state.vetoUnlocked = false;
  state.specialElectionReturnIndex = null;
  state.nominatedChancellorId = null;
  state.lastElectedPresidentId = null;
  state.lastElectedChancellorId = null;
  state.votes = {};
  state.currentVoteResult = null;
  state.legislativeCards = [];
  state.peekCards = [];
  state.investigatedIds = [];
  state.investigatedBy = {};
  state.investigationResult = null;
  state.history = [];
  state.stats = { reshuffleCount: 0 };
  state.lastReshuffleAtRound = null;
  state.reshuffleVisibleUntilRound = null;
  state.winner = null;
  state.winReason = null;
  state.paused = false;

  const startIdx =
    typeof options.startingPresidentIndex === 'number'
      ? ((options.startingPresidentIndex % playerCount) + playerCount) % playerCount
      : rng
        ? Math.floor(rng() * playerCount)
        : randomInt(playerCount);

  state.presidentIndex = startIdx;
  state.roundNumber = 1;
  state.activeRoundEntryId = null;
  state.phase = PHASES.NIGHT_REVEAL;
  state.startedAt = now;
  state.endedAt = null;
  touch(state, now);
  return state;
}

export function markRevealReady(state, playerId, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.NIGHT_REVEAL);
  const player = getPlayer(state, playerId);
  player.ready = true;

  if (state.players.every((p) => p.ready)) {
    state.phase = PHASES.NOMINATION;
  }
  touch(state, now);
  return state;
}

export function forceAdvanceFromReveal(state, actorId, now = Date.now()) {
  assertPhase(state, PHASES.NIGHT_REVEAL);
  assertHost(state, actorId);
  state.players.forEach((p) => {
    p.ready = true;
  });
  state.phase = PHASES.NOMINATION;
  touch(state, now);
  return state;
}

export function nominateChancellor(state, actorId, targetId, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.NOMINATION);
  assertCurrentPresident(state, actorId);

  const eligible = getEligibleChancellorIds(state);
  if (!eligible.includes(targetId)) {
    throw new GameError(
      'INVALID_NOMINEE',
      'Deze speler mag nu niet als Kanselier genomineerd worden (term limit of niet in leven).'
    );
  }

  state.nominatedChancellorId = targetId;
  state.votes = {};
  state.currentVoteResult = null;
  state.phase = PHASES.VOTING;
  touch(state, now);
  return state;
}

export function submitVote(state, actorId, voteValue, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.VOTING);

  const player = getPlayer(state, actorId);
  if (!player.alive) {
    throw new GameError('PLAYER_DEAD', 'Uitgeschakelde spelers mogen niet stemmen.');
  }
  if (voteValue !== 'JA' && voteValue !== 'NEIN') {
    throw new GameError('INVALID_VOTE', 'Stem moet JA of NEIN zijn.');
  }
  if (Object.hasOwn(state.votes, actorId)) {
    throw new GameError('ALREADY_VOTED', 'Je hebt je stem al uitgebracht.');
  }

  state.votes[actorId] = voteValue;

  const alive = getAlivePlayers(state);
  if (Object.keys(state.votes).length === alive.length) {
    const jaCount = Object.values(state.votes).filter((v) => v === 'JA').length;
    const neinCount = alive.length - jaCount;
    // Strikt meer dan de helft moet JA zijn; gelijkspel = afgewezen.
    const passed = jaCount > alive.length / 2;
    const pres = getCurrentPresident(state);

    const entryId = `r-${state.roundNumber}-${state.history.length + 1}`;
    const entry = {
      id: entryId,
      roundNumber: state.roundNumber,
      presidentId: pres.id,
      chancellorId: state.nominatedChancellorId,
      votes: { ...state.votes },
      jaCount,
      neinCount,
      passed,
      isSpecialElection: state.specialElectionReturnIndex !== null,
      verifiedNotLeader: false,
      leaderElected: false,
      drawnCards: null,
      presidentDiscarded: null,
      chancellorHand: null,
      chancellorDiscarded: null,
      vetoRequested: false,
      vetoApproved: null,
      enactedPolicy: null,
      chaos: false,
      chaosPolicy: null,
      powerAction: null,
      timestamp: now,
    };

    state.history.push(entry);
    state.activeRoundEntryId = entryId;
    state.currentVoteResult = { jaCount, neinCount, passed, votes: { ...state.votes } };
    state.phase = PHASES.VOTE_REVEAL;
  }

  touch(state, now);
  return state;
}

export function advanceFromVoteReveal(state, actorId, options = {}, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.VOTE_REVEAL);

  const pres = getCurrentPresident(state);
  if (actorId !== pres?.id && actorId !== state.hostId) {
    throw new GameError(
      'NOT_AUTHORIZED',
      'Alleen de President of host kan door naar de volgende stap.'
    );
  }

  const rng = options.rng ?? null;
  const entry = getLatestHistoryEntry(state);
  const { passed } = state.currentVoteResult;

  if (passed) {
    state.lastElectedPresidentId = pres.id;
    state.lastElectedChancellorId = state.nominatedChancellorId;

    const chancellor = getPlayer(state, state.nominatedChancellorId);
    if (
      state.enacted.TEAM_B >= LEADER_DANGER_THRESHOLD &&
      chancellor.role === ROLES.LEADER
    ) {
      if (entry) entry.leaderElected = true;
      finishGame(state, TEAMS.TEAM_B, 'LEADER_ELECTED', now);
      return state;
    }

    if (state.enacted.TEAM_B >= LEADER_DANGER_THRESHOLD && entry) {
      entry.verifiedNotLeader = true;
    }

    ensureDeck(state, rng);
    const drawn = state.drawPile.splice(0, 3);
    state.legislativeCards = [...drawn];
    if (entry) {
      entry.drawnCards = [...drawn];
    }

    state.currentVoteResult = null;
    state.phase = PHASES.LEGISLATIVE_PRES;
    touch(state, now);
    return state;
  }

  // Stemming afgewezen: Election Tracker omhoog.
  state.currentVoteResult = null;
  state.electionTracker += 1;

  if (state.electionTracker >= CHAOS_THRESHOLD) {
    triggerChaos(state, entry, rng, now);
    return state;
  }

  advanceToNextPresident(state);
  state.phase = PHASES.NOMINATION;
  touch(state, now);
  return state;
}

export function presidentDiscard(state, actorId, cardIndex, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.LEGISLATIVE_PRES);
  assertCurrentPresident(state, actorId);

  if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= state.legislativeCards.length) {
    throw new GameError('INVALID_CARD', 'Ongeldige kaart geselecteerd.');
  }

  const [discarded] = state.legislativeCards.splice(cardIndex, 1);
  state.discardPile.push(discarded);

  const entry = getLatestHistoryEntry(state);
  if (entry) {
    entry.presidentDiscarded = discarded;
    entry.chancellorHand = [...state.legislativeCards];
  }

  state.phase = PHASES.LEGISLATIVE_CHANC;
  touch(state, now);
  return state;
}

export function chancellorEnact(state, actorId, cardIndex, options = {}, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.LEGISLATIVE_CHANC);
  assertCurrentChancellor(state, actorId);

  if (!Number.isInteger(cardIndex) || cardIndex < 0 || cardIndex >= state.legislativeCards.length) {
    throw new GameError('INVALID_CARD', 'Ongeldige kaart geselecteerd.');
  }

  const rng = options.rng ?? null;
  const enactedPolicy = state.legislativeCards[cardIndex];
  const discarded = state.legislativeCards[cardIndex === 0 ? 1 : 0];
  state.legislativeCards = [];
  state.discardPile.push(discarded);

  state.enacted[enactedPolicy] += 1;
  state.vetoUnlocked = state.enacted.TEAM_B >= VETO_UNLOCK_THRESHOLD;
  // Election Tracker reset pas zodra er een wet op het bord wordt gelegd.
  state.electionTracker = 0;

  const entry = getLatestHistoryEntry(state);
  if (entry) {
    entry.chancellorDiscarded = discarded;
    entry.enactedPolicy = enactedPolicy;
  }

  if (checkPolicyWin(state, now)) {
    return state;
  }

  ensureDeck(state, rng, true);

  if (enactedPolicy === TEAMS.TEAM_B) {
    const power = getBoardPower(state.config.boardType, state.enacted.TEAM_B);
    if (power === 'INVESTIGATE') {
      if (getInvestigablePlayerIds(state).length > 0) {
        state.phase = PHASES.EXEC_INVESTIGATE;
        touch(state, now);
        return state;
      }
    } else if (power === 'PEEK') {
      state.peekCards = state.drawPile.slice(0, 3);
      state.phase = PHASES.EXEC_PEEK;
      touch(state, now);
      return state;
    } else if (power === 'SPECIAL_ELECTION') {
      if (getAlivePlayers(state).length > 1) {
        state.phase = PHASES.EXEC_SPECIAL;
        touch(state, now);
        return state;
      }
    } else if (power === 'EXECUTION') {
      // Bij extreme 3-speler admin-override: voorkom soft-lock met slechts 1 levende speler.
      if (getAlivePlayers(state).length > 2) {
        state.phase = PHASES.EXEC_KILL;
        touch(state, now);
        return state;
      }
    }
  }

  advanceToNextPresident(state);
  state.phase = PHASES.NOMINATION;
  touch(state, now);
  return state;
}

export function requestVeto(state, actorId, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.LEGISLATIVE_CHANC);
  assertCurrentChancellor(state, actorId);

  if (!state.vetoUnlocked) {
    throw new GameError('VETO_LOCKED', 'Het vetorecht is pas actief na de 5e Fascistische wet.');
  }

  const entry = getLatestHistoryEntry(state);
  if (entry?.vetoRequested) {
    throw new GameError('VETO_ALREADY_REQUESTED', 'Er is deze ronde al een veto aangevraagd.');
  }

  if (entry) entry.vetoRequested = true;
  state.phase = PHASES.VETO_RESPONSE;
  touch(state, now);
  return state;
}

export function respondToVeto(state, actorId, approved, options = {}, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.VETO_RESPONSE);
  assertCurrentPresident(state, actorId);

  const rng = options.rng ?? null;
  const entry = getLatestHistoryEntry(state);

  if (!approved) {
    if (entry) entry.vetoApproved = false;
    state.phase = PHASES.LEGISLATIVE_CHANC;
    touch(state, now);
    return state;
  }

  // Veto goedgekeurd: beide kaarten naar aflegstapel, Election Tracker +1.
  state.discardPile.push(...state.legislativeCards);
  state.legislativeCards = [];
  if (entry) entry.vetoApproved = true;

  ensureDeck(state, rng, true);
  state.electionTracker += 1;

  if (state.electionTracker >= CHAOS_THRESHOLD) {
    triggerChaos(state, entry, rng, now);
    return state;
  }

  advanceToNextPresident(state);
  state.phase = PHASES.NOMINATION;
  touch(state, now);
  return state;
}

export function executeInvestigate(state, actorId, targetId, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.EXEC_INVESTIGATE);
  assertCurrentPresident(state, actorId);

  const eligible = getInvestigablePlayerIds(state);
  if (!eligible.includes(targetId)) {
    throw new GameError(
      'INVALID_TARGET',
      'Deze speler kan niet worden onderzocht (al onderzocht, jezelf of uitgeschakeld).'
    );
  }

  const target = getPlayer(state, targetId);
  state.investigatedIds.push(targetId);
  if (!state.investigatedBy) state.investigatedBy = {};
  state.investigatedBy[targetId] = actorId;
  state.investigationResult = { targetId, party: target.party };

  const entry = getLatestHistoryEntry(state);
  if (entry) {
    entry.powerAction = {
      type: 'INVESTIGATE',
      targetId,
      revealedParty: target.party,
    };
  }

  state.phase = PHASES.EXEC_INVESTIGATE_RESULT;
  touch(state, now);
  return state;
}

export function acknowledgeInvestigate(state, actorId, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.EXEC_INVESTIGATE_RESULT);
  assertCurrentPresident(state, actorId);

  advanceToNextPresident(state);
  state.phase = PHASES.NOMINATION;
  touch(state, now);
  return state;
}

export function acknowledgePeek(state, actorId, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.EXEC_PEEK);
  assertCurrentPresident(state, actorId);

  const entry = getLatestHistoryEntry(state);
  if (entry) {
    entry.powerAction = {
      type: 'PEEK',
    };
  }

  advanceToNextPresident(state);
  state.phase = PHASES.NOMINATION;
  touch(state, now);
  return state;
}

export function executeSpecialElection(state, actorId, targetId, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.EXEC_SPECIAL);
  const pres = assertCurrentPresident(state, actorId);

  const targetIdx = state.players.findIndex((p) => p.id === targetId);
  if (targetIdx === -1) {
    throw new GameError('PLAYER_NOT_FOUND', 'Speler niet gevonden.');
  }
  const target = state.players[targetIdx];
  if (!target.alive || target.id === pres.id) {
    throw new GameError(
      'INVALID_TARGET',
      'Kies een andere levende speler voor de speciale verkiezing.'
    );
  }

  const entry = getLatestHistoryEntry(state);
  if (entry) {
    entry.powerAction = {
      type: 'SPECIAL_ELECTION',
      targetId,
    };
  }

  state.specialElectionReturnIndex = state.presidentIndex;
  state.presidentIndex = targetIdx;
  state.nominatedChancellorId = null;
  state.votes = {};
  state.currentVoteResult = null;
  state.activeRoundEntryId = null;
  state.roundNumber += 1;
  state.phase = PHASES.NOMINATION;
  touch(state, now);
  return state;
}

export function executeKill(state, actorId, targetId, now = Date.now()) {
  assertNotPaused(state);
  assertPhase(state, PHASES.EXEC_KILL);
  const pres = assertCurrentPresident(state, actorId);

  const target = getPlayer(state, targetId);
  if (!target.alive || target.id === pres.id) {
    throw new GameError(
      'INVALID_TARGET',
      'Kies een andere levende speler om te executeren.'
    );
  }

  target.alive = false;

  const entry = getLatestHistoryEntry(state);
  if (entry) {
    entry.powerAction = {
      type: 'EXECUTION',
      targetId,
      executedRole: target.role,
      executedParty: target.party,
    };
  }

  if (target.role === ROLES.LEADER) {
    finishGame(state, TEAMS.TEAM_A, 'LEADER_EXECUTED', now);
    return state;
  }

  advanceToNextPresident(state);
  state.phase = PHASES.NOMINATION;
  touch(state, now);
  return state;
}

export function togglePause(state, actorId, paused = null, now = Date.now()) {
  assertHost(state, actorId);
  if (state.phase === PHASES.LOBBY || state.phase === PHASES.GAME_OVER) {
    throw new GameError('INVALID_PHASE', 'Pauzeren kan alleen tijdens een lopend spel.');
  }
  state.paused = paused === null ? !state.paused : Boolean(paused);
  touch(state, now);
  return state;
}

export function resetToLobby(state, actorId, now = Date.now()) {
  assertHost(state, actorId);
  state.phase = PHASES.LOBBY;
  state.paused = false;
  state.players.forEach((p) => {
    p.role = null;
    p.party = null;
    p.alive = true;
    p.ready = false;
  });
  state.config = null;
  state.configWarnings = [];
  state.drawPile = [];
  state.discardPile = [];
  state.enacted = { TEAM_A: 0, TEAM_B: 0 };
  state.electionTracker = 0;
  state.vetoUnlocked = false;
  state.presidentIndex = null;
  state.specialElectionReturnIndex = null;
  state.nominatedChancellorId = null;
  state.lastElectedPresidentId = null;
  state.lastElectedChancellorId = null;
  state.votes = {};
  state.currentVoteResult = null;
  state.legislativeCards = [];
  state.peekCards = [];
  state.investigatedIds = [];
  state.investigatedBy = {};
  state.investigationResult = null;
  state.roundNumber = 0;
  state.activeRoundEntryId = null;
  state.history = [];
  state.stats = { reshuffleCount: 0 };
  state.lastReshuffleAtRound = null;
  state.reshuffleVisibleUntilRound = null;
  state.winner = null;
  state.winReason = null;
  state.startedAt = null;
  state.endedAt = null;
  touch(state, now);
  return state;
}
