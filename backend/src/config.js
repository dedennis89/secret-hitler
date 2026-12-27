function parsePositiveInt(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback;
  }
  const num = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(num) || num <= 0) {
    return fallback;
  }
  return num;
}

function parseBoolFlag(raw, fallback = false) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback;
  }
  const normalized = String(raw).trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

export function loadConfig(env = process.env) {
  return {
    port: parsePositiveInt(env.PORT, 3000),
    hostPin: String(env.HOST_PIN ?? '').trim(),
    maxRooms: parsePositiveInt(env.MAX_ROOMS, 10),
    maxPlayersPerRoom: parsePositiveInt(env.MAX_PLAYERS_PER_ROOM, 20),
    roomTtlMs: parsePositiveInt(env.ROOM_TTL_HOURS, 6) * 60 * 60 * 1000,
    lobbyTtlMs: parsePositiveInt(env.LOBBY_TTL_MINUTES, 30) * 60 * 1000,
    cleanupIntervalMs: parsePositiveInt(env.CLEANUP_INTERVAL_MINUTES, 5) * 60 * 1000,
    pinMaxAttempts: parsePositiveInt(env.PIN_MAX_ATTEMPTS, 5),
    pinWindowMs: parsePositiveInt(env.PIN_WINDOW_MINUTES, 10) * 60 * 1000,
    pinLockMs: parsePositiveInt(env.PIN_LOCK_MINUTES, 15) * 60 * 1000,
    reconnectCodeTtlMs: parsePositiveInt(env.RECONNECT_CODE_MINUTES, 10) * 60 * 1000,
    defaultTheme: String(env.DEFAULT_THEME ?? 'classic').trim() || 'classic',
    trustProxy: parseBoolFlag(env.TRUST_PROXY, false),
  };
}
