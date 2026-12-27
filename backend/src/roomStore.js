import {
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import {
  GameError,
  PHASES,
  addPlayer,
  createGameState,
  removePlayer,
} from './engine.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode(length) {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return out;
}

export function normalizeRoomCode(raw) {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Timing-safe vergelijking op basis van SHA-256 zodat lengte of inhoud niet uitlekt.
 */
export function safeCompareStrings(a, b) {
  const hashA = createHash('sha256').update(String(a)).digest();
  const hashB = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(hashA, hashB);
}

export function createRoomStore(config) {
  const rooms = new Map();
  const pinAttempts = new Map();

  function assertPinAllowed(clientIp, pin, now) {
    if (!config.hostPin) return;

    const entry = pinAttempts.get(clientIp);
    if (entry && entry.lockedUntil > now) {
      const waitMin = Math.max(1, Math.ceil((entry.lockedUntil - now) / 60000));
      throw new GameError(
        'PIN_LOCKED',
        `Te veel foute pincodes. Probeer het over ongeveer ${waitMin} min opnieuw.`
      );
    }

    const supplied = String(pin ?? '').trim();
    if (!supplied || !safeCompareStrings(supplied, config.hostPin)) {
      const fresh = !entry || now - entry.firstAt > config.pinWindowMs;
      const next = fresh
        ? { count: 1, firstAt: now, lockedUntil: 0 }
        : { ...entry, count: entry.count + 1 };

      if (next.count >= config.pinMaxAttempts) {
        next.lockedUntil = now + config.pinLockMs;
      }
      pinAttempts.set(clientIp, next);
      throw new GameError('INVALID_PIN', 'Ongeldige pincode voor het aanmaken van een kamer.');
    }

    pinAttempts.delete(clientIp);
  }

  function generateUniqueRoomCode() {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const code = randomCode(5);
      if (!rooms.has(code)) return code;
    }
    throw new GameError('ROOM_CODE_EXHAUSTED', 'Kon geen vrije kamercode genereren.');
  }

  function generateSessionToken() {
    return randomBytes(24).toString('hex');
  }

  function getRoom(roomCode) {
    const code = normalizeRoomCode(roomCode);
    if (!code) return null;
    return rooms.get(code) ?? null;
  }

  function getRoomOrThrow(roomCode) {
    const room = getRoom(roomCode);
    if (!room) {
      throw new GameError('ROOM_NOT_FOUND', 'Deze kamer bestaat niet (meer).');
    }
    return room;
  }

  function createRoom({ hostName, pin, themeId, clientIp = 'unknown', socketId = null, now = Date.now() }) {
    const cleanName = String(hostName ?? '').trim().slice(0, 24);
    if (!cleanName) {
      throw new GameError('INVALID_NAME', 'Vul een geldige naam in.');
    }

    assertPinAllowed(clientIp, pin, now);

    if (rooms.size >= config.maxRooms) {
      throw new GameError(
        'MAX_ROOMS_REACHED',
        `Het maximum aantal actieve kamers (${config.maxRooms}) is bereikt. Probeer het later opnieuw.`
      );
    }

    const roomCode = generateUniqueRoomCode();
    const hostId = randomUUID();
    const sessionToken = generateSessionToken();

    const state = createGameState({
      roomCode,
      hostId,
      hostName: cleanName,
      themeId: themeId || config.defaultTheme,
      now,
    });

    const room = {
      roomCode,
      state,
      tokens: new Map([[hostId, sessionToken]]),
      activeSockets: new Map(socketId ? [[hostId, socketId]] : []),
      reconnectCodes: new Map(),
    };

    rooms.set(roomCode, room);
    return { room, playerId: hostId, sessionToken };
  }

  function joinRoom({ roomCode, playerName, socketId = null, now = Date.now() }) {
    const room = getRoomOrThrow(roomCode);
    if (room.state.phase !== PHASES.LOBBY) {
      throw new GameError(
        'GAME_ALREADY_STARTED',
        'Dit spel is al begonnen. Vraag de host om een herkoppel-code als je van telefoon bent gewisseld.'
      );
    }
    if (room.state.players.length >= config.maxPlayersPerRoom) {
      throw new GameError(
        'ROOM_FULL',
        `Deze kamer zit vol (max. ${config.maxPlayersPerRoom} spelers).`
      );
    }

    const playerId = randomUUID();
    addPlayer(room.state, { id: playerId, name: playerName }, now);

    const sessionToken = generateSessionToken();
    room.tokens.set(playerId, sessionToken);
    if (socketId) {
      room.activeSockets.set(playerId, socketId);
    }
    return { room, playerId, sessionToken };
  }

  function kickPlayer(roomCode, actorId, targetId, now = Date.now()) {
    const room = getRoomOrThrow(roomCode);
    removePlayer(room.state, actorId, targetId, now);

    const oldSocketId = room.activeSockets.get(targetId) ?? null;
    room.activeSockets.delete(targetId);
    room.tokens.delete(targetId);

    for (const [code, meta] of room.reconnectCodes.entries()) {
      if (meta.playerId === targetId) {
        room.reconnectCodes.delete(code);
      }
    }

    return { room, oldSocketId };
  }

  function leaveLobby(roomCode, playerId, now = Date.now()) {
    const room = getRoom(roomCode);
    if (!room || room.state.phase !== PHASES.LOBBY) {
      return { room: null, removed: false, hostTransferredTo: null, roomDeleted: false };
    }

    const idx = room.state.players.findIndex((p) => p.id === playerId);
    if (idx === -1) {
      return { room, removed: false, hostTransferredTo: null, roomDeleted: false };
    }

    const wasHost = room.state.hostId === playerId;
    room.state.players.splice(idx, 1);
    room.activeSockets.delete(playerId);
    room.tokens.delete(playerId);
    for (const [code, meta] of room.reconnectCodes.entries()) {
      if (meta.playerId === playerId) {
        room.reconnectCodes.delete(code);
      }
    }

    if (room.state.players.length === 0) {
      rooms.delete(room.roomCode);
      return { room: null, removed: true, hostTransferredTo: null, roomDeleted: true };
    }

    let hostTransferredTo = null;
    if (wasHost) {
      const nextHost =
        room.state.players.find((p) => p.connected) ?? room.state.players[0];
      room.state.hostId = nextHost.id;
      hostTransferredTo = nextHost.id;
    }

    if (room.state.configOverride) {
      const total =
        (Number.parseInt(room.state.configOverride.liberalCount, 10) || 0) +
        (Number.parseInt(room.state.configOverride.fascistCount, 10) || 0) +
        1;
      if (total !== room.state.players.length) {
        room.state.configOverride = null;
      }
    }

    room.state.updatedAt = now;
    return { room, removed: true, hostTransferredTo, roomDeleted: false };
  }

  function reconnect({ roomCode, sessionToken, socketId = null, now = Date.now() }) {
    const room = getRoomOrThrow(roomCode);
    const supplied = String(sessionToken ?? '').trim();
    if (!supplied) {
      throw new GameError('INVALID_TOKEN', 'Geen geldige sessietoken gevonden.');
    }

    let matchedPlayerId = null;
    for (const [playerId, storedToken] of room.tokens.entries()) {
      if (safeCompareStrings(supplied, storedToken)) {
        matchedPlayerId = playerId;
        break;
      }
    }

    if (!matchedPlayerId) {
      throw new GameError('INVALID_TOKEN', 'Sessie is verlopen of ongeldig.');
    }

    const player = room.state.players.find((p) => p.id === matchedPlayerId);
    if (!player) {
      room.tokens.delete(matchedPlayerId);
      throw new GameError('PLAYER_NOT_FOUND', 'Speler zit niet meer in deze kamer.');
    }

    const oldSocketId = room.activeSockets.get(matchedPlayerId) ?? null;
    if (socketId) {
      room.activeSockets.set(matchedPlayerId, socketId);
    }
    player.connected = true;
    room.state.updatedAt = now;

    return { room, playerId: matchedPlayerId, oldSocketId };
  }

  function generateReconnectCode({ roomCode, actorId, targetId, now = Date.now() }) {
    const room = getRoomOrThrow(roomCode);
    if (actorId !== room.state.hostId) {
      throw new GameError('NOT_HOST', 'Alleen de host mag een herkoppel-code aanmaken.');
    }
    const target = room.state.players.find((p) => p.id === targetId);
    if (!target) {
      throw new GameError('PLAYER_NOT_FOUND', 'Speler niet gevonden in deze kamer.');
    }

    // Eventuele eerdere ongebruikte code voor dezelfde speler ongeldig maken.
    for (const [existingCode, meta] of room.reconnectCodes.entries()) {
      if (meta.playerId === targetId) {
        room.reconnectCodes.delete(existingCode);
      }
    }

    let code = randomCode(6);
    while (room.reconnectCodes.has(code)) {
      code = randomCode(6);
    }

    const expiresAt = now + config.reconnectCodeTtlMs;
    room.reconnectCodes.set(code, { playerId: targetId, expiresAt });
    return { code, expiresAt, targetId };
  }

  function redeemReconnectCode({ roomCode, reconnectCode, socketId = null, now = Date.now() }) {
    const room = getRoomOrThrow(roomCode);
    const code = normalizeRoomCode(reconnectCode);
    const meta = room.reconnectCodes.get(code);

    if (!meta) {
      throw new GameError('INVALID_RECONNECT_CODE', 'Herkoppel-code is ongeldig of al gebruikt.');
    }

    room.reconnectCodes.delete(code);

    if (meta.expiresAt <= now) {
      throw new GameError('RECONNECT_CODE_EXPIRED', 'Herkoppel-code is verlopen. Vraag de host om een nieuwe.');
    }

    const player = room.state.players.find((p) => p.id === meta.playerId);
    if (!player) {
      throw new GameError('PLAYER_NOT_FOUND', 'Speler zit niet meer in deze kamer.');
    }

    // Oude sessietoken ongeldig maken zodat het oude apparaat niets meer kan doen.
    const oldSocketId = room.activeSockets.get(player.id) ?? null;
    const newSessionToken = generateSessionToken();
    room.tokens.set(player.id, newSessionToken);
    if (socketId) {
      room.activeSockets.set(player.id, socketId);
    }
    player.connected = true;
    room.state.updatedAt = now;

    return { room, playerId: player.id, sessionToken: newSessionToken, oldSocketId };
  }

  function markDisconnected(roomCode, playerId, socketId, now = Date.now()) {
    const room = getRoom(roomCode);
    if (!room) return { room: null, changed: false };

    const activeSid = room.activeSockets.get(playerId);
    // Voorkom een offline-flits bij netwerkwissel (bijv. wifi -> 4G) met een nieuwe socket.
    if (activeSid && activeSid !== socketId) {
      return { room, changed: false };
    }

    room.activeSockets.delete(playerId);
    const player = room.state.players.find((p) => p.id === playerId);
    if (!player || !player.connected) {
      return { room, changed: false };
    }

    player.connected = false;
    room.state.updatedAt = now;
    return { room, changed: true };
  }

  function cleanup(now = Date.now()) {
    let removedRooms = 0;

    for (const [ip, entry] of pinAttempts.entries()) {
      const lockExpired = entry.lockedUntil <= now;
      const windowExpired = now - entry.firstAt > config.pinWindowMs;
      if (lockExpired && windowExpired) {
        pinAttempts.delete(ip);
      }
    }

    for (const [code, room] of rooms.entries()) {
      for (const [rc, meta] of room.reconnectCodes.entries()) {
        if (meta.expiresAt <= now) {
          room.reconnectCodes.delete(rc);
        }
      }

      const idleMs = now - room.state.updatedAt;
      const anyoneConnected = room.state.players.some((p) => p.connected);
      const staleEmptyLobby =
        room.state.phase === PHASES.LOBBY && !anyoneConnected && idleMs >= config.lobbyTtlMs;
      const staleRoom = idleMs >= config.roomTtlMs;

      if (staleEmptyLobby || staleRoom) {
        rooms.delete(code);
        removedRooms += 1;
      }
    }

    return { removedRooms, activeRooms: rooms.size };
  }

  function getStats() {
    return {
      activeRooms: rooms.size,
      maxRooms: config.maxRooms,
      pinRequired: Boolean(config.hostPin),
    };
  }

  return {
    createRoom,
    joinRoom,
    kickPlayer,
    leaveLobby,
    reconnect,
    generateReconnectCode,
    redeemReconnectCode,
    markDisconnected,
    getRoom,
    getRoomOrThrow,
    cleanup,
    getStats,
  };
}
