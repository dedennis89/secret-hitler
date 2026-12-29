import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PHASES,
  acknowledgeInvestigate,
  acknowledgePeek,
  addPlayer,
  advanceFromVoteReveal,
  chancellorEnact,
  createGameState,
  executeInvestigate,
  executeKill,
  executeSpecialElection,
  getEligibleChancellorIds,
  markRevealReady,
  nominateChancellor,
  presidentDiscard,
  reorderPlayers,
  requestVeto,
  resetToLobby,
  respondToVeto,
  startGame,
  submitVote,
  togglePause,
  updateConfigOverride,
} from '../backend/src/engine.js';
import { ROLES, TEAMS, getRecommendedConfig, resolveGameConfig } from '../backend/src/rules.js';
import { getViewForPlayer } from '../backend/src/projection.js';

function createLobbyWithPlayers(count) {
  const state = createGameState({ roomCode: 'TESTX', hostId: 'p0', hostName: 'Speler 0', now: 1000 });
  for (let i = 1; i < count; i += 1) {
    addPlayer(state, { id: `p${i}`, name: `Speler ${i}` }, 1000 + i);
  }
  return state;
}

function fixedRng(val = 0.42) {
  return () => val;
}

function startAndSkipReveal(count, opts = {}) {
  const state = createLobbyWithPlayers(count);
  startGame(state, 'p0', { rng: opts.rng ?? fixedRng(), startingPresidentIndex: opts.startIdx ?? 0 }, 2000);
  state.players.forEach((p) => markRevealReady(state, p.id, 2100));
  assert.equal(state.phase, PHASES.NOMINATION);
  return state;
}

function voteAll(state, voteMap) {
  for (const p of state.players.filter((pl) => pl.alive)) {
    submitVote(state, p.id, voteMap[p.id] ?? 'JA', 3000);
  }
  assert.equal(state.phase, PHASES.VOTE_REVEAL);
}

test('Officiële rolverdeling en Hitler-kennis kloppen voor 5–10 spelers', () => {
  assert.deepEqual(getRecommendedConfig(5), {
    liberalCount: 3, fascistCount: 1, leaderCount: 1, leaderKnowsAllies: true, boardType: '5-6', isOfficial: true,
  });
  assert.deepEqual(getRecommendedConfig(6), {
    liberalCount: 4, fascistCount: 1, leaderCount: 1, leaderKnowsAllies: true, boardType: '5-6', isOfficial: true,
  });
  assert.deepEqual(getRecommendedConfig(7), {
    liberalCount: 4, fascistCount: 2, leaderCount: 1, leaderKnowsAllies: false, boardType: '7-8', isOfficial: true,
  });
  assert.deepEqual(getRecommendedConfig(10), {
    liberalCount: 6, fascistCount: 3, leaderCount: 1, leaderKnowsAllies: false, boardType: '9-10', isOfficial: true,
  });
});

test('Host override staat extra fascist toe maar geeft waarschuwingen', () => {
  const state = createLobbyWithPlayers(6);
  updateConfigOverride(state, 'p0', { liberalCount: 3, fascistCount: 2, leaderKnowsAllies: true });
  const check = resolveGameConfig(6, state.configOverride);
  assert.equal(check.valid, true);
  assert.equal(check.config.isOverridden, true);
  assert.ok(check.warnings.length >= 2);
});

test('Tafelvolgorde herordenen werkt in lobby', () => {
  const state = createLobbyWithPlayers(5);
  reorderPlayers(state, 'p0', ['p4', 'p0', 'p2', 'p1', 'p3']);
  assert.deepEqual(
    state.players.map((p) => p.id),
    ['p4', 'p0', 'p2', 'p1', 'p3']
  );
});

test('Gelijkspel wordt afgewezen en Election Tracker reset niet bij winnende stemming', () => {
  const state = startAndSkipReveal(6, { startIdx: 0 });
  nominateChancellor(state, 'p0', 'p1');
  voteAll(state, { p0: 'JA', p1: 'JA', p2: 'JA', p3: 'NEIN', p4: 'NEIN', p5: 'NEIN' });
  assert.equal(state.currentVoteResult.passed, false);
  advanceFromVoteReveal(state, 'p0', { rng: fixedRng() });
  assert.equal(state.electionTracker, 1);

  // Tweede stemming slaagt -> tracker blijft 1 tot een wet op het bord ligt!
  nominateChancellor(state, 'p1', 'p2');
  voteAll(state, {});
  assert.equal(state.currentVoteResult.passed, true);
  advanceFromVoteReveal(state, 'p1', { rng: fixedRng() });
  assert.equal(state.phase, PHASES.LEGISLATIVE_PRES);
  assert.equal(state.electionTracker, 1);

  presidentDiscard(state, 'p1', 0);
  chancellorEnact(state, 'p2', 0, { rng: fixedRng() });
  assert.equal(state.electionTracker, 0);
});

test('Term limits: 6 spelers sluit beide uit, 5 spelers laat vorige President toe', () => {
  const state = startAndSkipReveal(6, { startIdx: 0 });
  state.drawPile = ['TEAM_A', 'TEAM_A', 'TEAM_A', ...state.drawPile.slice(3)];
  // Regering p0 (Pres) + p1 (Chanc) speelt wet
  nominateChancellor(state, 'p0', 'p1');
  voteAll(state, {});
  advanceFromVoteReveal(state, 'p0', { rng: fixedRng() });
  presidentDiscard(state, 'p0', 0);
  chancellorEnact(state, 'p1', 0, { rng: fixedRng() });

  // Nu is p2 Pres; zowel p0 als p1 zijn uitgesloten (6 levende spelers)
  let eligible = getEligibleChancellorIds(state);
  assert.equal(eligible.includes('p0'), false);
  assert.equal(eligible.includes('p1'), false);

  // Schakel p5 uit -> 5 levende spelers: p0 (vorige Pres) mag nu weer wel, p1 (vorige Chanc) niet!
  state.players[5].alive = false;
  eligible = getEligibleChancellorIds(state);
  assert.equal(eligible.includes('p0'), true);
  assert.equal(eligible.includes('p1'), false);
});

test('Chaos bij 3 afgewezen verkiezingen negeert macht en reset term limits + schudt bij < 3', () => {
  const state = startAndSkipReveal(6, { startIdx: 0 });
  state.enacted.TEAM_B = 3; // 4e F zou normaal EXECUTIE triggeren!
  state.lastElectedPresidentId = 'p0';
  state.lastElectedChancellorId = 'p1';
  state.drawPile = ['TEAM_B', 'TEAM_B']; // slechts 2 over -> moet reshufflen
  state.discardPile = ['TEAM_B', 'TEAM_B']; // na reshuffle gegarandeerd TEAM_B bovenaan

  for (let i = 0; i < 3; i += 1) {
    const pres = state.players[state.presidentIndex];
    const target = state.players.find((p) => p.id !== pres.id && getEligibleChancellorIds(state).includes(p.id));
    nominateChancellor(state, pres.id, target.id);
    voteAll(state, { p0: 'NEIN', p1: 'NEIN', p2: 'NEIN', p3: 'NEIN', p4: 'NEIN', p5: 'NEIN' });
    advanceFromVoteReveal(state, pres.id, { rng: fixedRng() });
  }

  assert.equal(state.enacted.TEAM_B, 4);
  assert.equal(state.phase, PHASES.NOMINATION); // EXECUTIE is overgeslagen!
  assert.equal(state.electionTracker, 0);
  assert.equal(state.lastElectedPresidentId, null);
  assert.equal(state.lastElectedChancellorId, null);
  assert.ok(state.stats.reshuffleCount >= 1);
  assert.ok(state.drawPile.length >= 3);
});

test('Hitler verkozen bij 3+ F geeft directe Fascistische winst', () => {
  const state = startAndSkipReveal(5, { startIdx: 0 });
  // Zet p1 als Hitler
  state.players.forEach((p) => {
    p.role = ROLES.ROLE_A;
    p.party = TEAMS.TEAM_A;
  });
  state.players[1].role = ROLES.LEADER;
  state.players[1].party = TEAMS.TEAM_B;
  state.players[2].role = ROLES.ROLE_B;
  state.players[2].party = TEAMS.TEAM_B;
  state.enacted.TEAM_B = 3;

  nominateChancellor(state, 'p0', 'p1');
  voteAll(state, {});
  advanceFromVoteReveal(state, 'p0', { rng: fixedRng() });

  assert.equal(state.phase, PHASES.GAME_OVER);
  assert.equal(state.winner, TEAMS.TEAM_B);
  assert.equal(state.winReason, 'LEADER_ELECTED');
});

test('Veto geweigerd verplicht tot spelen; veto goedgekeurd naar Chaos werkt', () => {
  const state = startAndSkipReveal(5, { startIdx: 0 });
  state.enacted.TEAM_B = 5;
  state.vetoUnlocked = true;
  state.electionTracker = 2;
  state.drawPile = ['TEAM_A', 'TEAM_A', 'TEAM_A', 'TEAM_A', 'TEAM_B'];

  nominateChancellor(state, 'p0', 'p1');
  voteAll(state, {});
  advanceFromVoteReveal(state, 'p0', { rng: fixedRng() });
  presidentDiscard(state, 'p0', 0);

  // Kanselier vraagt veto aan, President weigert -> terug naar LEGISLATIVE_CHANC
  requestVeto(state, 'p1');
  assert.equal(state.phase, PHASES.VETO_RESPONSE);
  respondToVeto(state, 'p0', false, { rng: fixedRng() });
  assert.equal(state.phase, PHASES.LEGISLATIVE_CHANC);
  assert.throws(() => requestVeto(state, 'p1'), /al een veto/);

  // Test goedgekeurd veto bij tracker = 2 -> tracker = 3 -> Chaos met TEAM_A (geen winst!)
  const state2 = startAndSkipReveal(5, { startIdx: 0 });
  state2.enacted.TEAM_B = 5;
  state2.vetoUnlocked = true;
  state2.electionTracker = 2;
  state2.drawPile = ['TEAM_B', 'TEAM_B', 'TEAM_B', 'TEAM_A', 'TEAM_A', 'TEAM_A'];

  nominateChancellor(state2, 'p0', 'p1');
  voteAll(state2, {});
  advanceFromVoteReveal(state2, 'p0', { rng: fixedRng() });
  presidentDiscard(state2, 'p0', 0);
  requestVeto(state2, 'p1');
  respondToVeto(state2, 'p0', true, { rng: fixedRng() });

  assert.equal(state2.enacted.TEAM_A, 1);
  assert.equal(state2.electionTracker, 0);
  assert.equal(state2.phase, PHASES.NOMINATION);
});

test('Speciale verkiezing laat speler 2x achter elkaar President zijn', () => {
  const state = startAndSkipReveal(7, { startIdx: 0 });
  state.enacted.TEAM_B = 2;
  state.drawPile = ['TEAM_B', 'TEAM_B', 'TEAM_B', 'TEAM_A', 'TEAM_A'];

  nominateChancellor(state, 'p0', 'p1');
  voteAll(state, {});
  advanceFromVoteReveal(state, 'p0', { rng: fixedRng() });
  presidentDiscard(state, 'p0', 0);
  chancellorEnact(state, 'p1', 0, { rng: fixedRng() });

  assert.equal(state.phase, PHASES.EXEC_SPECIAL);
  // p0 kiest p1 (direct links van p0!)
  executeSpecialElection(state, 'p0', 'p1');
  assert.equal(state.presidentIndex, 1);

  // p1's speciale verkiezing wordt afgewezen -> volgende reguliere President moet p1 OPNIEUW zijn!
  nominateChancellor(state, 'p1', 'p2');
  voteAll(state, { p0: 'NEIN', p1: 'NEIN', p2: 'NEIN', p3: 'NEIN', p4: 'NEIN', p5: 'NEIN', p6: 'NEIN' });
  advanceFromVoteReveal(state, 'p1', { rng: fixedRng() });
  assert.equal(state.presidentIndex, 1);
});

test('Projection schermt alle geheime data af en geeft recap vrij bij GAME_OVER', () => {
  const state = startAndSkipReveal(7, { startIdx: 0 });
  state.players.forEach((p) => {
    p.role = ROLES.ROLE_A;
    p.party = TEAMS.TEAM_A;
  });
  state.players[1].role = ROLES.LEADER;
  state.players[1].party = TEAMS.TEAM_B;
  state.players[2].role = ROLES.ROLE_B;
  state.players[2].party = TEAMS.TEAM_B;
  state.players[3].role = ROLES.ROLE_B;
  state.players[3].party = TEAMS.TEAM_B;

  // Hitler (p1) weet in 7-speler spel niet wie Fascisten zijn; Fascist (p2) weet het wel!
  assert.equal(getViewForPlayer(state, 'p1').me.knownTeammates.length, 0);
  assert.equal(getViewForPlayer(state, 'p2').me.knownTeammates.length, 2);

  // Boardview ziet nul rollen en nul private data
  const board = getViewForPlayer(state, null);
  assert.equal(board.me, null);
  assert.equal(board.players[1].role, undefined);

  // Stemming verbergt individuele stemmen
  nominateChancellor(state, 'p0', 'p4');
  submitVote(state, 'p0', 'JA');
  const midVoteView = getViewForPlayer(state, 'p1');
  assert.equal(midVoteView.players[0].hasVoted, true);
  assert.equal(midVoteView.voteReveal, null);

  // Forceer 2e F -> Investigate Loyalty op Hitler (p1) toont TEAM_B alleen aan President (p0)
  state.enacted.TEAM_B = 1;
  state.drawPile = ['TEAM_B', 'TEAM_B', 'TEAM_B', 'TEAM_A', 'TEAM_A'];
  for (let i = 1; i < 7; i += 1) submitVote(state, `p${i}`, 'JA');
  advanceFromVoteReveal(state, 'p0', { rng: fixedRng() });
  // Alleen p0 ziet de 3 legislative cards
  assert.equal(getViewForPlayer(state, 'p0').private.legislativeCards.length, 3);
  assert.equal(getViewForPlayer(state, 'p1').private.legislativeCards, null);
  presidentDiscard(state, 'p0', 0);
  chancellorEnact(state, 'p4', 0, { rng: fixedRng() });

  assert.equal(state.phase, PHASES.EXEC_INVESTIGATE);
  executeInvestigate(state, 'p0', 'p1');
  assert.equal(state.phase, PHASES.EXEC_INVESTIGATE_RESULT);
  assert.equal(getViewForPlayer(state, 'p0').private.investigation.party, TEAMS.TEAM_B);
  assert.equal(getViewForPlayer(state, 'p2').private.investigation.party, undefined);
  assert.equal(getViewForPlayer(state, null).private.investigation.party, undefined);
  acknowledgeInvestigate(state, 'p0');

  // Beveiliging: pauze blokkeert acties
  togglePause(state, 'p0', true);
  assert.throws(() => nominateChancellor(state, 'p1', 'p2'), /gepauzeerd/);
  togglePause(state, 'p0', false);

  // Peek-check & executie op Hitler -> GAME_OVER + recap
  state.enacted.TEAM_B = 4;
  state.drawPile = ['TEAM_B', 'TEAM_B', 'TEAM_B', 'TEAM_A', 'TEAM_A'];
  nominateChancellor(state, 'p1', 'p2');
  voteAll(state, {});
  advanceFromVoteReveal(state, 'p1', { rng: fixedRng() });
  presidentDiscard(state, 'p1', 0);
  chancellorEnact(state, 'p2', 0, { rng: fixedRng() });
  assert.equal(state.phase, PHASES.EXEC_KILL);
  executeKill(state, 'p1', 'p1' === 'p1' ? 'p2' : 'p1'); // p2 is Fascist (niet Hitler)
  assert.equal(state.phase, PHASES.NOMINATION);
  assert.equal(getViewForPlayer(state, 'p0').players[2].role, undefined); // Rol blijft geheim!

  // Volgende executie pakt Hitler (p1) -> Liberalen winnen + recap gevuld
  state.phase = PHASES.EXEC_KILL;
  executeKill(state, 'p2' === 'p2' ? state.players[state.presidentIndex].id : 'p0', 'p1');
  assert.equal(state.phase, PHASES.GAME_OVER);
  assert.equal(state.winner, TEAMS.TEAM_A);
  const endView = getViewForPlayer(state, null);
  assert.ok(endView.recap);
  assert.equal(endView.players[1].role, ROLES.LEADER);

  // Reset naar lobby behoudt spelers & volgorde
  resetToLobby(state, 'p0');
  assert.equal(state.phase, PHASES.LOBBY);
  assert.equal(state.players.length, 7);
});

test('Peek toont bovenste 3 kaarten alleen aan President', () => {
  const state = startAndSkipReveal(5, { startIdx: 0 });
  state.enacted.TEAM_B = 2;
  state.drawPile = ['TEAM_B', 'TEAM_B', 'TEAM_B', 'TEAM_A', 'TEAM_B', 'TEAM_A'];

  nominateChancellor(state, 'p0', 'p1');
  voteAll(state, {});
  advanceFromVoteReveal(state, 'p0', { rng: fixedRng() });
  presidentDiscard(state, 'p0', 0);
  chancellorEnact(state, 'p1', 0, { rng: fixedRng() });

  assert.equal(state.phase, PHASES.EXEC_PEEK);
  assert.deepEqual(getViewForPlayer(state, 'p0').private.peekCards, ['TEAM_A', 'TEAM_B', 'TEAM_A']);
  assert.equal(getViewForPlayer(state, 'p1').private.peekCards, null);
  acknowledgePeek(state, 'p0');
  assert.equal(state.phase, PHASES.NOMINATION);
});

test('Reshuffle-badge blijft zichtbaar in de volgende ronde en investigatedBy wordt publiek getoond', () => {
  const state = startAndSkipReveal(7, { startIdx: 0 });
  state.enacted.TEAM_B = 1; // 2e F op bord 7-8 triggert INVESTIGATE
  state.drawPile = ['TEAM_B', 'TEAM_B', 'TEAM_B', 'TEAM_A']; // 1 over na trekken -> reshuffle!
  state.discardPile = ['TEAM_A', 'TEAM_A', 'TEAM_B'];

  nominateChancellor(state, 'p0', 'p4');
  voteAll(state, {});
  advanceFromVoteReveal(state, 'p0', { rng: fixedRng() });
  presidentDiscard(state, 'p0', 0);
  chancellorEnact(state, 'p4', 0, { rng: fixedRng() });

  // Tijdens EXEC_INVESTIGATE in ronde 1 moet de reshuffle-badge zichtbaar zijn
  assert.equal(state.phase, PHASES.EXEC_INVESTIGATE);
  assert.equal(getViewForPlayer(state, null).board.reshuffledThisRound, true);

  executeInvestigate(state, 'p0', 'p2');
  acknowledgeInvestigate(state, 'p0');

  // Ook aan het begin van ronde 2 moet de reshuffle-badge zichtbaar blijven
  assert.equal(state.roundNumber, 2);
  const r2View = getViewForPlayer(state, 'p3');
  assert.equal(r2View.board.reshuffledThisRound, true);
  assert.equal(r2View.players[2].wasInvestigated, true);
  assert.equal(r2View.players[2].investigatedById, 'p0');
  assert.equal(r2View.private.investigation, null);
});

test('Geen spook-reshuffle bij winnende wet of winnende Chaos-wet', () => {
  const state = startAndSkipReveal(5, { startIdx: 0 });
  state.enacted.TEAM_A = 4;
  state.drawPile = ['TEAM_A', 'TEAM_A', 'TEAM_A']; // exact 3 -> 0 over na trekken, maar spel eindigt direct!
  state.discardPile = ['TEAM_B', 'TEAM_B', 'TEAM_B'];
  state.stats.reshuffleCount = 0;

  nominateChancellor(state, 'p0', 'p1');
  voteAll(state, {});
  advanceFromVoteReveal(state, 'p0', { rng: fixedRng() });
  presidentDiscard(state, 'p0', 0);
  chancellorEnact(state, 'p1', 0, { rng: fixedRng() });

  assert.equal(state.phase, PHASES.GAME_OVER);
  assert.equal(state.winner, TEAMS.TEAM_A);
  assert.equal(state.stats.reshuffleCount, 0);

  // Zelfde controle voor Chaos-winst met minder dan 3 kaarten over
  const cState = startAndSkipReveal(5, { startIdx: 0 });
  cState.enacted.TEAM_A = 4;
  cState.electionTracker = 2;
  cState.drawPile = ['TEAM_A', 'TEAM_A', 'TEAM_A']; // na 1 chaos-kaart nog 2 over, maar spel is klaar!
  cState.discardPile = ['TEAM_B', 'TEAM_B', 'TEAM_B'];
  cState.stats.reshuffleCount = 0;

  nominateChancellor(cState, 'p0', 'p1');
  voteAll(cState, { p0: 'NEIN', p1: 'NEIN', p2: 'NEIN', p3: 'NEIN', p4: 'NEIN' });
  advanceFromVoteReveal(cState, 'p0', { rng: fixedRng() });

  assert.equal(cState.phase, PHASES.GAME_OVER);
  assert.equal(cState.winner, TEAMS.TEAM_A);
  assert.equal(cState.stats.reshuffleCount, 0);
});

test('verifiedNotLeader blijft zichtbaar in volgende rondes en needsMorePlayers klopt in lobby', () => {
  const lobby = createLobbyWithPlayers(2);
  assert.equal(getViewForPlayer(lobby, 'p0').lobby.needsMorePlayers, true);
  addPlayer(lobby, { id: 'p2', name: 'Speler 2' });
  addPlayer(lobby, { id: 'p3', name: 'Speler 3' });
  addPlayer(lobby, { id: 'p4', name: 'Speler 4' });
  assert.equal(getViewForPlayer(lobby, 'p0').lobby.needsMorePlayers, false);

  const state = startAndSkipReveal(5, { startIdx: 0 });
  state.players.forEach((p) => {
    p.role = ROLES.ROLE_A;
    p.party = TEAMS.TEAM_A;
  });
  state.players[3].role = ROLES.LEADER;
  state.players[3].party = TEAMS.TEAM_B;
  state.players[4].role = ROLES.ROLE_B;
  state.players[4].party = TEAMS.TEAM_B;
  state.enacted.TEAM_B = 3;
  state.drawPile = ['TEAM_A', 'TEAM_A', 'TEAM_A', 'TEAM_A', 'TEAM_B'];

  nominateChancellor(state, 'p0', 'p1');
  voteAll(state, {});
  advanceFromVoteReveal(state, 'p0', { rng: fixedRng() });
  presidentDiscard(state, 'p0', 0);
  chancellorEnact(state, 'p1', 0, { rng: fixedRng() });

  const view = getViewForPlayer(state, null);
  assert.equal(view.government.verifiedNotLeaderIds.includes('p1'), true);
  assert.equal(view.players[1].verifiedNotLeader, true);
  assert.equal(view.players[2].verifiedNotLeader, false);
});

test('Recap mostAligned geeft voorkeur aan spelers met >= 2 getelde stemmen en bevat breuk', () => {
  const state = startAndSkipReveal(5, { startIdx: 0 });
  state.players.forEach((p) => {
    p.role = ROLES.ROLE_A;
    p.party = TEAMS.TEAM_A;
  });
  state.players[3].role = ROLES.LEADER;
  state.players[3].party = TEAMS.TEAM_B;
  state.players[4].role = ROLES.ROLE_B;
  state.players[4].party = TEAMS.TEAM_B;

  state.history = [
    {
      id: 'h1', roundNumber: 1, presidentId: 'p0', chancellorId: 'p1',
      votes: { p0: 'JA', p1: 'JA', p2: 'JA' }, jaCount: 3, neinCount: 0, passed: true,
      enactedPolicy: TEAMS.TEAM_A, chaos: false,
    },
    {
      id: 'h2', roundNumber: 2, presidentId: 'p1', chancellorId: 'p2',
      votes: { p0: 'JA', p1: 'NEIN' }, jaCount: 1, neinCount: 1, passed: true,
      enactedPolicy: TEAMS.TEAM_A, chaos: false,
    },
  ];
  state.phase = PHASES.GAME_OVER;
  state.winner = TEAMS.TEAM_A;
  state.winReason = 'POLICIES_ENACTED';
  state.endedAt = 9000;

  const recap = getViewForPlayer(state, null).recap;
  assert.equal(recap.highlights.mostAligned.length, 1);
  assert.equal(recap.highlights.mostAligned[0].id, 'p0');
  assert.equal(recap.highlights.mostAligned[0].alignedVotes, 2);
  assert.equal(recap.highlights.mostAligned[0].scoredVotes, 2);
});

test('Pauze blokkeert ook markRevealReady in NIGHT_REVEAL', () => {
  const state = createLobbyWithPlayers(5);
  startGame(state, 'p0', { rng: fixedRng(), startingPresidentIndex: 0 }, 2000);
  togglePause(state, 'p0', true);
  assert.throws(() => markRevealReady(state, 'p1'), /gepauzeerd/);
  togglePause(state, 'p0', false);
  markRevealReady(state, 'p1');
  assert.equal(state.players[1].ready, true);
});

test('3-speler admin-override slaat executie over bij <= 2 levende spelers (geen soft-lock)', () => {
  const state = createLobbyWithPlayers(3);
  updateConfigOverride(state, 'p0', { liberalCount: 2, fascistCount: 0, leaderKnowsAllies: false });
  startGame(state, 'p0', { rng: fixedRng(), startingPresidentIndex: 0 }, 2000);
  state.players.forEach((p) => markRevealReady(state, p.id));

  // Zet p0=Lib, p1=Lib, p2=Hitler; dood p1 alvast zodat nog 2 leven (p0 en p2)
  state.players[0].role = ROLES.ROLE_A; state.players[0].party = TEAMS.TEAM_A;
  state.players[1].role = ROLES.ROLE_A; state.players[1].party = TEAMS.TEAM_A; state.players[1].alive = false;
  state.players[2].role = ROLES.LEADER; state.players[2].party = TEAMS.TEAM_B;
  state.enacted.TEAM_B = 4; // 5e F zou normaal EXECUTION triggeren
  state.drawPile = ['TEAM_B', 'TEAM_B', 'TEAM_B', 'TEAM_A', 'TEAM_A'];

  // p0 (Pres) en p2 (Chanc -> zou bij 3+ F Hitler winnen, dus test met p2 als Pres en p0 als Chanc)
  state.presidentIndex = 2;
  nominateChancellor(state, 'p2', 'p0');
  voteAll(state, {});
  advanceFromVoteReveal(state, 'p2', { rng: fixedRng() });
  presidentDiscard(state, 'p2', 0);
  chancellorEnact(state, 'p0', 0, { rng: fixedRng() });

  // Omdat er nog maar 2 spelers leven, wordt EXEC_KILL overgeslagen en blijft het spel speelbaar!
  assert.equal(state.phase, PHASES.NOMINATION);
  assert.equal(state.players.filter((p) => p.alive).length, 2);
});