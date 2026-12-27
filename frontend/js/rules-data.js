/**
 * Gedeelde spelregelconstanten voor de frontend (Tafel-modus en Uitlegmodus).
 * Wordt bij het opstarten bijgewerkt vanuit /api/config zodat backend/src/rules.js
 * de enige bron van waarheid blijft; de onderstaande waarden dienen als offline fallback.
 */

export let BOARD_POWERS = {
  '5-6': { 1: null, 2: null, 3: 'PEEK', 4: 'EXECUTION', 5: 'EXECUTION', 6: null },
  '7-8': { 1: null, 2: 'INVESTIGATE', 3: 'SPECIAL_ELECTION', 4: 'EXECUTION', 5: 'EXECUTION', 6: null },
  '9-10': { 1: 'INVESTIGATE', 2: 'INVESTIGATE', 3: 'SPECIAL_ELECTION', 4: 'EXECUTION', 5: 'EXECUTION', 6: null },
};

export let OFFICIAL_ROLE_COUNTS = {
  5: { liberalCount: 3, fascistCount: 1, leaderCount: 1, leaderKnowsAllies: true },
  6: { liberalCount: 4, fascistCount: 1, leaderCount: 1, leaderKnowsAllies: true },
  7: { liberalCount: 4, fascistCount: 2, leaderCount: 1, leaderKnowsAllies: false },
  8: { liberalCount: 5, fascistCount: 2, leaderCount: 1, leaderKnowsAllies: false },
  9: { liberalCount: 5, fascistCount: 3, leaderCount: 1, leaderKnowsAllies: false },
  10: { liberalCount: 6, fascistCount: 3, leaderCount: 1, leaderKnowsAllies: false },
};

export let DECK_COMPOSITION = { TEAM_A: 6, TEAM_B: 11 };
export let WIN_POLICIES = { TEAM_A: 5, TEAM_B: 6 };

export function getBoardType(playerCount) {
  if (playerCount <= 6) return '5-6';
  if (playerCount <= 8) return '7-8';
  return '9-10';
}

export function getBoardPowers(boardType) {
  return BOARD_POWERS[boardType] || BOARD_POWERS['5-6'];
}

export function getRoleConfig(playerCount) {
  const cfg = OFFICIAL_ROLE_COUNTS[playerCount] || OFFICIAL_ROLE_COUNTS[5];
  return {
    lib: cfg.liberalCount,
    fas: cfg.fascistCount,
    leader: cfg.leaderCount ?? 1,
    knows: Boolean(cfg.leaderKnowsAllies),
    board: getBoardType(playerCount),
  };
}

export function applyServerRules(rules) {
  if (!rules || typeof rules !== 'object') return;
  if (rules.boardPowers && typeof rules.boardPowers === 'object') {
    BOARD_POWERS = rules.boardPowers;
  }
  if (rules.officialRoleCounts && typeof rules.officialRoleCounts === 'object') {
    OFFICIAL_ROLE_COUNTS = rules.officialRoleCounts;
  }
  if (rules.deckComposition && typeof rules.deckComposition === 'object') {
    DECK_COMPOSITION = rules.deckComposition;
  }
  if (rules.winPolicies && typeof rules.winPolicies === 'object') {
    WIN_POLICIES = rules.winPolicies;
  }
}
