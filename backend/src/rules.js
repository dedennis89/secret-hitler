export const TEAMS = Object.freeze({
  TEAM_A: 'TEAM_A', // Liberaal
  TEAM_B: 'TEAM_B', // Fascist
});

export const ROLES = Object.freeze({
  ROLE_A: 'ROLE_A', // Liberaal
  ROLE_B: 'ROLE_B', // Fascist
  LEADER: 'LEADER', // Hitler
});

export const POWERS = Object.freeze({
  INVESTIGATE: 'INVESTIGATE',
  PEEK: 'PEEK',
  SPECIAL_ELECTION: 'SPECIAL_ELECTION',
  EXECUTION: 'EXECUTION',
});

export const DECK_COMPOSITION = Object.freeze({
  TEAM_A: 6,
  TEAM_B: 11,
});

export const WIN_POLICIES = Object.freeze({
  TEAM_A: 5,
  TEAM_B: 6,
});

export const LEADER_DANGER_THRESHOLD = 3;
export const VETO_UNLOCK_THRESHOLD = 5;
export const CHAOS_THRESHOLD = 3;
export const MIN_OFFICIAL_PLAYERS = 5;
export const MAX_OFFICIAL_PLAYERS = 10;

/**
 * Officiële rolverdeling voor 5 t/m 10 spelers.
 * leaderCount is in het standaardspel altijd 1.
 */
export const OFFICIAL_ROLE_COUNTS = Object.freeze({
  5: { liberalCount: 3, fascistCount: 1, leaderCount: 1, leaderKnowsAllies: true },
  6: { liberalCount: 4, fascistCount: 1, leaderCount: 1, leaderKnowsAllies: true },
  7: { liberalCount: 4, fascistCount: 2, leaderCount: 1, leaderKnowsAllies: false },
  8: { liberalCount: 5, fascistCount: 2, leaderCount: 1, leaderKnowsAllies: false },
  9: { liberalCount: 5, fascistCount: 3, leaderCount: 1, leaderKnowsAllies: false },
  10: { liberalCount: 6, fascistCount: 3, leaderCount: 1, leaderKnowsAllies: false },
});

/**
 * Presidentiële machten per Fascistisch bordvakje (1-indexed).
 */
export const BOARD_POWERS = Object.freeze({
  '5-6': Object.freeze({
    1: null,
    2: null,
    3: POWERS.PEEK,
    4: POWERS.EXECUTION,
    5: POWERS.EXECUTION, // + Vetorecht actief na de 5e wet
    6: null,
  }),
  '7-8': Object.freeze({
    1: null,
    2: POWERS.INVESTIGATE,
    3: POWERS.SPECIAL_ELECTION,
    4: POWERS.EXECUTION,
    5: POWERS.EXECUTION, // + Vetorecht actief na de 5e wet
    6: null,
  }),
  '9-10': Object.freeze({
    1: POWERS.INVESTIGATE,
    2: POWERS.INVESTIGATE,
    3: POWERS.SPECIAL_ELECTION,
    4: POWERS.EXECUTION,
    5: POWERS.EXECUTION, // + Vetorecht actief na de 5e wet
    6: null,
  }),
});

export function getRoleParty(role) {
  if (role === ROLES.ROLE_A) return TEAMS.TEAM_A;
  if (role === ROLES.ROLE_B || role === ROLES.LEADER) return TEAMS.TEAM_B;
  throw new Error(`Onbekende rol: ${role}`);
}

export function getBoardType(playerCount) {
  if (playerCount <= 6) return '5-6';
  if (playerCount <= 8) return '7-8';
  return '9-10';
}

export function getBoardPower(boardType, enactedTeamBCount) {
  const board = BOARD_POWERS[boardType];
  if (!board) return null;
  return board[enactedTeamBCount] ?? null;
}

/**
 * Geeft de officiële adviesconfiguratie terug voor een gegeven spelersaantal.
 * Buiten 5–10 spelers wordt een redelijk startvoorstel berekend (met waarschuwing).
 */
export function getRecommendedConfig(playerCount) {
  if (OFFICIAL_ROLE_COUNTS[playerCount]) {
    return {
      ...OFFICIAL_ROLE_COUNTS[playerCount],
      boardType: getBoardType(playerCount),
      isOfficial: true,
    };
  }

  // Fallback-advies alleen voor het geval een host via admin-override buiten 5–10 spelers test.
  const leaderCount = 1;
  const fascistCount = Math.max(0, Math.floor((playerCount - 3) / 2));
  const liberalCount = Math.max(1, playerCount - fascistCount - leaderCount);

  return {
    liberalCount,
    fascistCount,
    leaderCount,
    leaderKnowsAllies: fascistCount + leaderCount <= 2,
    boardType: getBoardType(playerCount),
    isOfficial: false,
  };
}

/**
 * Valideert een (eventueel aangepaste) opstelling en geeft waarschuwingen terug.
 * @returns {{ config: object, warnings: string[], valid: boolean, error: string|null }}
 */
export function resolveGameConfig(playerCount, override = null) {
  const recommended = getRecommendedConfig(playerCount);
  const warnings = [];

  if (!override) {
    if (!recommended.isOfficial) {
      warnings.push(
        `Aantal spelers (${playerCount}) valt buiten de officiële 5–10 spelers. Gebruik het ${recommended.boardType}-bord als benadering.`
      );
    }
    return {
      config: { ...recommended, isOverridden: false },
      warnings,
      valid: true,
      error: null,
    };
  }

  const liberalCount = Number.parseInt(override.liberalCount, 10);
  const fascistCount = Number.parseInt(override.fascistCount, 10);
  const leaderCount = 1;
  const leaderKnowsAllies = Boolean(override.leaderKnowsAllies);

  if (!Number.isInteger(liberalCount) || !Number.isInteger(fascistCount)) {
    return {
      config: null,
      warnings: [],
      valid: false,
      error: 'Aantal Liberalen en Fascisten moeten gehele getallen zijn.',
    };
  }

  if (liberalCount < 1) {
    return {
      config: null,
      warnings: [],
      valid: false,
      error: 'Er moet minimaal 1 Liberaal meespelen.',
    };
  }

  if (fascistCount < 0) {
    return {
      config: null,
      warnings: [],
      valid: false,
      error: 'Aantal Fascisten mag niet negatief zijn.',
    };
  }

  const total = liberalCount + fascistCount + leaderCount;
  if (total !== playerCount) {
    return {
      config: null,
      warnings: [],
      valid: false,
      error: `De rolverdeling (${liberalCount}L + ${fascistCount}F + 1 Hitler = ${total}) komt niet overeen met ${playerCount} spelers.`,
    };
  }

  const isOverridden =
    liberalCount !== recommended.liberalCount ||
    fascistCount !== recommended.fascistCount ||
    leaderKnowsAllies !== recommended.leaderKnowsAllies;

  if (!recommended.isOfficial) {
    warnings.push(
      `Aantal spelers (${playerCount}) valt buiten de officiële 5–10 spelers.`
    );
  }

  if (isOverridden) {
    warnings.push('Let op: deze opstelling wijkt af van de officiële spelregels.');
  }

  const teamBTotal = fascistCount + leaderCount;
  if (teamBTotal >= liberalCount) {
    warnings.push(
      'Balanswaarschuwing: het Fascistische team heeft bij start evenveel of meer stemmen dan de Liberalen.'
    );
  }

  if (leaderKnowsAllies !== recommended.leaderKnowsAllies) {
    warnings.push(
      leaderKnowsAllies
        ? 'Hitler ziet in deze opstelling wel de medefascisten.'
        : 'Hitler ziet in deze opstelling de medefascisten niet.'
    );
  }

  return {
    config: {
      liberalCount,
      fascistCount,
      leaderCount,
      leaderKnowsAllies,
      boardType: getBoardType(playerCount),
      isOfficial: recommended.isOfficial && !isOverridden,
      isOverridden,
    },
    warnings,
    valid: true,
    error: null,
  };
}
