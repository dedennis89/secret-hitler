import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomStore } from '../backend/src/roomStore.js';
import { PHASES } from '../backend/src/engine.js';

function makeStore(overrides = {}) {
  return createRoomStore({
    hostPin: '4321',
    maxRooms: 2,
    maxPlayersPerRoom: 20,
    roomTtlMs: 6 * 60 * 60 * 1000,
    lobbyTtlMs: 30 * 60 * 1000,
    pinMaxAttempts: 3,
    pinWindowMs: 10 * 60 * 1000,
    pinLockMs: 15 * 60 * 1000,
    reconnectCodeTtlMs: 10 * 60 * 1000,
    defaultTheme: 'classic',
    ...overrides,
  });
}

test('Kamercode heeft 5 tekens zonder verwarrende karakters (I, O, 0, 1)', () => {
  const store = makeStore({ maxRooms: 50 });
  for (let i = 0; i < 30; i += 1) {
    const { room } = store.createRoom({ hostName: `Host${i}`, pin: '4321', now: 1000 });
    assert.match(room.roomCode, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/);
  }
});

test('PIN-controle blokkeert IP tijdelijk na te veel foute pogingen', () => {
  const store = makeStore();
  for (let i = 0; i < 3; i += 1) {
    assert.throws(
      () => store.createRoom({ hostName: 'H', pin: '0000', clientIp: '1.2.3.4', now: 1000 + i }),
      /Ongeldige pincode/
    );
  }

  assert.throws(
    () => store.createRoom({ hostName: 'H', pin: '4321', clientIp: '1.2.3.4', now: 2000 }),
    /Te veel foute pincodes/
  );

  // Een ander IP wordt niet geblokkeerd.
  const ok = store.createRoom({ hostName: 'H', pin: '4321', clientIp: '5.6.7.8', now: 2000 });
  assert.ok(ok.room.roomCode);
});

test('Max aantal kamers wordt afgedwongen', () => {
  const store = makeStore({ maxRooms: 2 });
  store.createRoom({ hostName: 'H1', pin: '4321', now: 1000 });
  store.createRoom({ hostName: 'H2', pin: '4321', now: 1000 });
  assert.throws(
    () => store.createRoom({ hostName: 'H3', pin: '4321', now: 1000 }),
    /maximum aantal actieve kamers/
  );
});

test('Reconnect via token werkt en vervangt actieve socket', () => {
  const store = makeStore();
  const { room, playerId, sessionToken } = store.createRoom({
    hostName: 'Dennis',
    pin: '4321',
    socketId: 'sock-1',
    now: 1000,
  });

  store.markDisconnected(room.roomCode, playerId, 'sock-1', 2000);
  assert.equal(room.state.players[0].connected, false);

  const re = store.reconnect({
    roomCode: room.roomCode,
    sessionToken,
    socketId: 'sock-2',
    now: 3000,
  });
  assert.equal(re.playerId, playerId);
  assert.equal(room.state.players[0].connected, true);

  // Oude disconnect-event na netwerkwissel mag speler niet offline zetten.
  const lateDisconnect = store.markDisconnected(room.roomCode, playerId, 'sock-1', 3100);
  assert.equal(lateDisconnect.changed, false);
  assert.equal(room.state.players[0].connected, true);

  assert.throws(
    () => store.reconnect({ roomCode: room.roomCode, sessionToken: 'fout', socketId: 'sock-3' }),
    /verlopen of ongeldig/
  );
});

test('Eenmalige herkoppel-code roteert token en is niet opnieuw bruikbaar', () => {
  const store = makeStore();
  const { room, playerId: hostId } = store.createRoom({ hostName: 'Host', pin: '4321', now: 1000 });
  const { playerId: p2, sessionToken: oldToken } = store.joinRoom({
    roomCode: room.roomCode,
    playerName: 'Speler2',
    now: 1100,
  });

  const { code } = store.generateReconnectCode({
    roomCode: room.roomCode,
    actorId: hostId,
    targetId: p2,
    now: 1200,
  });

  const redeemed = store.redeemReconnectCode({
    roomCode: room.roomCode,
    reconnectCode: code,
    socketId: 'new-sock',
    now: 1300,
  });
  assert.equal(redeemed.playerId, p2);
  assert.notEqual(redeemed.sessionToken, oldToken);

  assert.throws(
    () => store.reconnect({ roomCode: room.roomCode, sessionToken: oldToken, now: 1400 }),
    /verlopen of ongeldig/
  );
  assert.throws(
    () => store.redeemReconnectCode({ roomCode: room.roomCode, reconnectCode: code, now: 1400 }),
    /ongeldig of al gebruikt/
  );
});

test('Cleanup ruimt lege verlopen lobby en inactieve kamer op', () => {
  const store = makeStore({ lobbyTtlMs: 30_000, roomTtlMs: 60_000 });
  const r1 = store.createRoom({ hostName: 'EmptyLobby', pin: '4321', socketId: 's1', now: 1000 });
  store.markDisconnected(r1.room.roomCode, r1.playerId, 's1', 2000);

  const r2 = store.createRoom({ hostName: 'ActiveGame', pin: '4321', socketId: 's2', now: 1000 });
  r2.room.state.phase = PHASES.NOMINATION;

  // Na 35s: r1 weg, r2 nog aanwezig.
  const first = store.cleanup(35_000);
  assert.equal(first.removedRooms, 1);
  assert.equal(store.getRoom(r1.room.roomCode), null);
  assert.ok(store.getRoom(r2.room.roomCode));

  // Na 65s inactiviteit: r2 ook weg.
  const second = store.cleanup(65_000);
  assert.equal(second.removedRooms, 1);
  assert.equal(store.getRoom(r2.room.roomCode), null);
});

test('leaveLobby draagt hostrol over en verwijdert lege lobby', () => {
  const store = makeStore();
  const { room, playerId: hostId } = store.createRoom({ hostName: 'Host', pin: '4321', socketId: 's1', now: 1000 });
  const { playerId: p2 } = store.joinRoom({ roomCode: room.roomCode, playerName: 'Speler2', socketId: 's2', now: 1100 });

  const left1 = store.leaveLobby(room.roomCode, hostId, 1200);
  assert.equal(left1.removed, true);
  assert.equal(left1.roomDeleted, false);
  assert.equal(left1.hostTransferredTo, p2);
  assert.equal(room.state.hostId, p2);
  assert.equal(room.state.players.length, 1);

  const left2 = store.leaveLobby(room.roomCode, p2, 1300);
  assert.equal(left2.removed, true);
  assert.equal(left2.roomDeleted, true);
  assert.equal(store.getRoom(room.roomCode), null);
});

test('loadConfig zet trustProxy standaard uit (veilige default zonder proxy)', async () => {
  const { loadConfig } = await import('../backend/src/config.js');
  assert.equal(loadConfig({}).trustProxy, false);
  assert.equal(loadConfig({ TRUST_PROXY: '1' }).trustProxy, true);
});
