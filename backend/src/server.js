import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import QRCode from 'qrcode';
import { Server } from 'socket.io';
import { loadConfig } from './config.js';
import {
  GameError,
  PHASES,
  acknowledgeInvestigate,
  acknowledgePeek,
  advanceFromVoteReveal,
  chancellorEnact,
  executeInvestigate,
  executeKill,
  executeSpecialElection,
  forceAdvanceFromReveal,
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
} from './engine.js';
import { getViewForPlayer } from './projection.js';
import { createRoomStore, normalizeRoomCode } from './roomStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');
const THEMES_DIR = path.join(ROOT_DIR, 'themes');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');

const config = loadConfig();
const store = createRoomStore(config);

function loadThemes() {
  const map = new Map();
  if (!existsSync(THEMES_DIR)) return map;

  for (const file of readdirSync(THEMES_DIR)) {
    if (!file.endsWith('.json')) continue;
    try {
      const raw = readFileSync(path.join(THEMES_DIR, file), 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.id === 'string' && /^[a-z0-9_-]+$/i.test(parsed.id)) {
        map.set(parsed.id, parsed);
      }
    } catch (err) {
      console.error(`[themes] Kon ${file} niet laden:`, err.message);
    }
  }
  return map;
}

const themes = loadThemes();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy ? 1 : false);
app.use(express.json({ limit: '16kb' }));

const startedAt = Date.now();

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    uptimeSec: Math.round((Date.now() - startedAt) / 1000),
    ...store.getStats(),
  });
});

app.get('/api/config', (_req, res) => {
  res.json({
    pinRequired: Boolean(config.hostPin),
    defaultTheme: themes.has(config.defaultTheme) ? config.defaultTheme : 'classic',
    themes: Array.from(themes.values()).map((t) => ({ id: t.id, name: t.name })),
  });
});

app.get('/api/themes', (_req, res) => {
  res.json(Array.from(themes.values()).map((t) => ({ id: t.id, name: t.name })));
});

app.get('/api/themes/:id', (req, res) => {
  const theme = themes.get(String(req.params.id ?? ''));
  if (!theme) {
    res.status(404).json({ error: 'Thema niet gevonden.' });
    return;
  }
  res.json(theme);
});

app.get('/api/rooms/:code/exists', (req, res) => {
  const room = store.getRoom(req.params.code);
  if (!room) {
    res.json({ exists: false });
    return;
  }
  res.json({
    exists: true,
    roomCode: room.roomCode,
    phase: room.state.phase,
    playerCount: room.state.players.length,
    paused: room.state.paused,
  });
});

app.get('/api/rooms/:code/qr.svg', async (req, res) => {
  const room = store.getRoom(req.params.code);
  if (!room) {
    res.status(404).send('Kamer niet gevonden');
    return;
  }
  const host = req.get('host');
  if (!host) {
    res.status(400).send('Host-header ontbreekt');
    return;
  }
  const protocol = req.protocol === 'https' ? 'https' : 'http';
  const viewParam = req.query.view === 'board' ? '&view=board' : '';
  const joinUrl = `${protocol}://${host}/?room=${encodeURIComponent(room.roomCode)}${viewParam}`;

  try {
    const svg = await QRCode.toString(joinUrl, {
      type: 'svg',
      margin: 1,
      width: 240,
      color: { dark: '#1F1C18', light: '#FAF3E4' },
    });
    res.setHeader('Cache-Control', 'no-store');
    res.type('image/svg+xml').send(svg);
  } catch (err) {
    console.error('[qr] Kon QR-code niet genereren:', err.message);
    res.status(500).send('QR-fout');
  }
});

if (existsSync(FRONTEND_DIR)) {
  app.use(express.static(FRONTEND_DIR));
}

// SPA-fallback (werkt in zowel Express 4 als 5 zonder wildcard-syntaxissues).
app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) return next();

  const indexPath = path.join(FRONTEND_DIR, 'index.html');
  if (existsSync(indexPath)) {
    res.sendFile(indexPath);
    return;
  }
  res.status(200).json({ ok: true, message: 'Secret Hitler backend draait (frontend volgt in Fase 3).' });
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  pingInterval: 20000,
  pingTimeout: 25000,
  maxHttpBufferSize: 16 * 1024,
});

function getClientIp(socket) {
  if (config.trustProxy) {
    const cfIp = socket.handshake.headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
    const xff = socket.handshake.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim();
    }
  }
  return socket.handshake.address || 'unknown';
}

function detachSocketFromCurrentRoom(socket) {
  const prevCode = socket.data.roomCode;
  if (!prevCode) return;

  socket.leave(prevCode);
  if (!socket.data.isBoard && socket.data.playerId) {
    const { room, changed } = store.markDisconnected(prevCode, socket.data.playerId, socket.id);
    if (room && changed) {
      broadcastRoom(room);
    }
  }
  socket.data.roomCode = null;
  socket.data.playerId = null;
  socket.data.isBoard = false;
}

function displaceOldSocket(oldSocketId, roomCode, eventName) {
  if (!oldSocketId) return;
  const oldSocket = io.sockets.sockets.get(oldSocketId);
  if (!oldSocket) return;
  oldSocket.emit(eventName, { roomCode });
  oldSocket.leave(roomCode);
  oldSocket.data.roomCode = null;
  oldSocket.data.playerId = null;
  oldSocket.data.isBoard = false;
}

function broadcastRoom(room) {
  const socketIds = io.sockets.adapter.rooms.get(room.roomCode);
  if (!socketIds) return;
  for (const sid of socketIds) {
    const s = io.sockets.sockets.get(sid);
    if (!s) continue;
    const isBoard = Boolean(s.data.isBoard);
    const viewerId = isBoard ? null : s.data.playerId ?? null;
    if (!isBoard && !viewerId) continue;
    s.emit('game:state', getViewForPlayer(room.state, viewerId));
  }
}

function wrapSocketHandler(ack, fn) {
  const reply = typeof ack === 'function' ? ack : () => {};
  try {
    const result = fn();
    reply({ ok: true, ...(result ?? {}) });
  } catch (err) {
    if (err instanceof GameError) {
      reply({ ok: false, error: { code: err.code, message: err.message } });
      return;
    }
    console.error('[socket] Onverwachte fout:', err);
    reply({ ok: false, error: { code: 'SERVER_ERROR', message: 'Er ging iets mis op de server.' } });
  }
}

function readData(payload) {
  return payload && typeof payload === 'object' ? payload : {};
}

function requirePlayerSession(socket) {
  if (socket.data.isBoard || !socket.data.roomCode || !socket.data.playerId) {
    throw new GameError('NOT_JOINED', 'Je bent niet als speler verbonden met een kamer.');
  }
  const room = store.getRoomOrThrow(socket.data.roomCode);
  return { room, playerId: socket.data.playerId };
}

io.on('connection', (socket) => {
  socket.on('room:create', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      detachSocketFromCurrentRoom(socket);

      const requestedTheme = String(data.themeId ?? '').trim();
      const themeId = themes.has(requestedTheme)
        ? requestedTheme
        : themes.has(config.defaultTheme)
          ? config.defaultTheme
          : 'classic';

      const { room, playerId, sessionToken } = store.createRoom({
        hostName: data.hostName,
        pin: data.pin,
        themeId,
        clientIp: getClientIp(socket),
        socketId: socket.id,
      });

      socket.data.roomCode = room.roomCode;
      socket.data.playerId = playerId;
      socket.data.isBoard = false;
      socket.join(room.roomCode);
      broadcastRoom(room);

      return { roomCode: room.roomCode, playerId, sessionToken };
    });
  });

  socket.on('room:join', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      detachSocketFromCurrentRoom(socket);

      const { room, playerId, sessionToken } = store.joinRoom({
        roomCode: data.roomCode,
        playerName: data.playerName,
        socketId: socket.id,
      });

      socket.data.roomCode = room.roomCode;
      socket.data.playerId = playerId;
      socket.data.isBoard = false;
      socket.join(room.roomCode);
      broadcastRoom(room);

      return { roomCode: room.roomCode, playerId, sessionToken };
    });
  });

  socket.on('room:reconnect', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      detachSocketFromCurrentRoom(socket);

      const { room, playerId, oldSocketId } = store.reconnect({
        roomCode: data.roomCode,
        sessionToken: data.sessionToken,
        socketId: socket.id,
      });

      if (oldSocketId && oldSocketId !== socket.id) {
        displaceOldSocket(oldSocketId, room.roomCode, 'room:session_replaced');
      }

      socket.data.roomCode = room.roomCode;
      socket.data.playerId = playerId;
      socket.data.isBoard = false;
      socket.join(room.roomCode);
      broadcastRoom(room);

      return { roomCode: room.roomCode, playerId };
    });
  });

  socket.on('room:redeem_code', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      detachSocketFromCurrentRoom(socket);

      const { room, playerId, sessionToken, oldSocketId } = store.redeemReconnectCode({
        roomCode: data.roomCode,
        reconnectCode: data.reconnectCode,
        socketId: socket.id,
      });

      if (oldSocketId && oldSocketId !== socket.id) {
        displaceOldSocket(oldSocketId, room.roomCode, 'room:session_replaced');
      }

      socket.data.roomCode = room.roomCode;
      socket.data.playerId = playerId;
      socket.data.isBoard = false;
      socket.join(room.roomCode);
      broadcastRoom(room);

      return { roomCode: room.roomCode, playerId, sessionToken };
    });
  });

  socket.on('room:watch_board', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      detachSocketFromCurrentRoom(socket);

      const room = store.getRoomOrThrow(normalizeRoomCode(data.roomCode));
      socket.data.roomCode = room.roomCode;
      socket.data.playerId = null;
      socket.data.isBoard = true;
      socket.join(room.roomCode);
      socket.emit('game:state', getViewForPlayer(room.state, null));

      return { roomCode: room.roomCode };
    });
  });

  socket.on('room:leave', (_payload, ack) => {
    wrapSocketHandler(ack, () => {
      if (!socket.data.roomCode) return;

      if (!socket.data.isBoard && socket.data.playerId) {
        const room = store.getRoom(socket.data.roomCode);
        if (
          room &&
          room.state.phase === PHASES.LOBBY &&
          socket.data.playerId !== room.state.hostId
        ) {
          const { oldSocketId } = store.kickPlayer(
            room.roomCode,
            room.state.hostId,
            socket.data.playerId
          );
          if (oldSocketId === socket.id) {
            socket.leave(room.roomCode);
            socket.data.roomCode = null;
            socket.data.playerId = null;
            socket.data.isBoard = false;
          }
          broadcastRoom(room);
          return;
        }
      }

      detachSocketFromCurrentRoom(socket);
    });
  });

  // --- Host-acties ---
  socket.on('host:kick', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      const { oldSocketId } = store.kickPlayer(room.roomCode, playerId, String(data.targetId ?? ''));
      displaceOldSocket(oldSocketId, room.roomCode, 'room:kicked');
      broadcastRoom(room);
    });
  });

  socket.on('host:reorder', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      reorderPlayers(room.state, playerId, data.orderedIds);
      broadcastRoom(room);
    });
  });

  socket.on('host:set_config', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      updateConfigOverride(room.state, playerId, data.override ?? null);
      broadcastRoom(room);
    });
  });

  socket.on('host:start', (_payload, ack) => {
    wrapSocketHandler(ack, () => {
      const { room, playerId } = requirePlayerSession(socket);
      startGame(room.state, playerId);
      broadcastRoom(room);
    });
  });

  socket.on('host:pause', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      const paused = typeof data.paused === 'boolean' ? data.paused : null;
      togglePause(room.state, playerId, paused);
      broadcastRoom(room);
    });
  });

  socket.on('host:force_reveal_done', (_payload, ack) => {
    wrapSocketHandler(ack, () => {
      const { room, playerId } = requirePlayerSession(socket);
      forceAdvanceFromReveal(room.state, playerId);
      broadcastRoom(room);
    });
  });

  socket.on('host:reset_to_lobby', (_payload, ack) => {
    wrapSocketHandler(ack, () => {
      const { room, playerId } = requirePlayerSession(socket);
      resetToLobby(room.state, playerId);
      broadcastRoom(room);
    });
  });

  socket.on('host:generate_reconnect_code', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      return store.generateReconnectCode({
        roomCode: room.roomCode,
        actorId: playerId,
        targetId: String(data.targetId ?? ''),
      });
    });
  });

  // --- Spelacties ---
  socket.on('game:reveal_ready', (_payload, ack) => {
    wrapSocketHandler(ack, () => {
      const { room, playerId } = requirePlayerSession(socket);
      markRevealReady(room.state, playerId);
      broadcastRoom(room);
    });
  });

  socket.on('game:nominate', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      nominateChancellor(room.state, playerId, String(data.targetId ?? ''));
      broadcastRoom(room);
    });
  });

  socket.on('game:vote', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      submitVote(room.state, playerId, data.vote);
      broadcastRoom(room);
    });
  });

  socket.on('game:advance_vote_reveal', (_payload, ack) => {
    wrapSocketHandler(ack, () => {
      const { room, playerId } = requirePlayerSession(socket);
      advanceFromVoteReveal(room.state, playerId);
      broadcastRoom(room);
    });
  });

  socket.on('game:president_discard', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      presidentDiscard(room.state, playerId, data.cardIndex);
      broadcastRoom(room);
    });
  });

  socket.on('game:chancellor_enact', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      chancellorEnact(room.state, playerId, data.cardIndex);
      broadcastRoom(room);
    });
  });

  socket.on('game:request_veto', (_payload, ack) => {
    wrapSocketHandler(ack, () => {
      const { room, playerId } = requirePlayerSession(socket);
      requestVeto(room.state, playerId);
      broadcastRoom(room);
    });
  });

  socket.on('game:respond_veto', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      respondToVeto(room.state, playerId, Boolean(data.approved));
      broadcastRoom(room);
    });
  });

  socket.on('game:investigate', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      executeInvestigate(room.state, playerId, String(data.targetId ?? ''));
      broadcastRoom(room);
    });
  });

  socket.on('game:ack_investigate', (_payload, ack) => {
    wrapSocketHandler(ack, () => {
      const { room, playerId } = requirePlayerSession(socket);
      acknowledgeInvestigate(room.state, playerId);
      broadcastRoom(room);
    });
  });

  socket.on('game:ack_peek', (_payload, ack) => {
    wrapSocketHandler(ack, () => {
      const { room, playerId } = requirePlayerSession(socket);
      acknowledgePeek(room.state, playerId);
      broadcastRoom(room);
    });
  });

  socket.on('game:special_election', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      executeSpecialElection(room.state, playerId, String(data.targetId ?? ''));
      broadcastRoom(room);
    });
  });

  socket.on('game:execute', (payload, ack) => {
    wrapSocketHandler(ack, () => {
      const data = readData(payload);
      const { room, playerId } = requirePlayerSession(socket);
      executeKill(room.state, playerId, String(data.targetId ?? ''));
      broadcastRoom(room);
    });
  });

  socket.on('disconnect', () => {
    if (!socket.data.roomCode || socket.data.isBoard || !socket.data.playerId) return;
    const { room, changed } = store.markDisconnected(
      socket.data.roomCode,
      socket.data.playerId,
      socket.id
    );
    if (room && changed) {
      broadcastRoom(room);
    }
  });
});

const cleanupTimer = setInterval(() => {
  const result = store.cleanup();
  if (result.removedRooms > 0) {
    console.log(`[cleanup] ${result.removedRooms} verlopen kamer(s) verwijderd. Actief: ${result.activeRooms}`);
  }
}, config.cleanupIntervalMs);
cleanupTimer.unref();

httpServer.listen(config.port, () => {
  console.log(
    `Secret Hitler backend luistert op poort ${config.port} | themes: ${Array.from(themes.keys()).join(', ') || 'geen'} | PIN: ${config.hostPin ? 'aan' : 'uit'}`
  );
  if (config.trustProxy && !config.hostPin) {
    console.warn(
      '[security] WAARSCHUWING: TRUST_PROXY staat aan maar HOST_PIN is leeg. Stel HOST_PIN in via Portainer Environment variables voordat je de server publiek openzet.'
    );
  }
});

function shutdown(signal) {
  console.log(`[server] ${signal} ontvangen, netjes afsluiten...`);
  clearInterval(cleanupTimer);
  io.close(() => {
    httpServer.close(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
