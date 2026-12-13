import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { scoreGuess, scoreRound, ZONE_RADII } from '../src/shared/gameLogic.js';
import { RoomManager } from '../src/roomManager.js';
import { createAppServer } from '../src/server.js';

test('scoreGuess maps distances accurately to Wavelength zones', () => {
  assert.deepEqual(scoreGuess(50, 50), { zone: 'bullseye', zonePoints: 4, distance: 0 });
  assert.deepEqual(scoreGuess(50, 50 + ZONE_RADII.bullseye), {
    zone: 'bullseye',
    zonePoints: 4,
    distance: ZONE_RADII.bullseye
  });
  assert.deepEqual(scoreGuess(50, 50 + ZONE_RADII.inner), {
    zone: 'inner',
    zonePoints: 3,
    distance: ZONE_RADII.inner
  });
  assert.deepEqual(scoreGuess(50, 50 - ZONE_RADII.outer), {
    zone: 'outer',
    zonePoints: 2,
    distance: ZONE_RADII.outer
  });
  assert.deepEqual(scoreGuess(50, 80), { zone: 'miss', zonePoints: 0, distance: 30 });
});

test('scoreRound awards zone points, closest bonus, and psychic score', () => {
  const result = scoreRound({
    target: 60,
    psychicId: 'p1',
    guesses: [
      { playerId: 'p2', value: 62 }, // dist 2 -> bullseye (4) + closest (1) = 5
      { playerId: 'p3', value: 70 }, // dist 10 -> inner (3)
      { playerId: 'p4', value: 15 }  // dist 45 -> miss (0)
    ],
    settings: { closestBonus: true, psychicScoring: true }
  });

  assert.equal(result.results[0].playerId, 'p2');
  assert.equal(result.results[0].isClosest, true);
  assert.equal(result.results[0].closestBonus, 1);
  assert.equal(result.results[0].totalPoints, 5);

  assert.equal(result.results[1].playerId, 'p3');
  assert.equal(result.results[1].isClosest, false);
  assert.equal(result.results[1].totalPoints, 3);

  assert.equal(result.results[2].playerId, 'p4');
  assert.equal(result.results[2].totalPoints, 0);

  // Avg zone points = (4 + 3 + 0) / 3 = 2.33 -> rounds to 2
  assert.equal(result.psychicPoints, 2);
});

test('RoomManager hides target and guesses until all guessers lock in', () => {
  const rm = new RoomManager();
  const { room, player: host } = rm.createRoom({
    hostName: 'Alex',
    settings: { targetScore: 10, maxSkipsPerRound: 1 }
  });
  const { player: sam } = rm.joinRoom({ code: room.code, playerName: 'Sam' });
  const { player: kai } = rm.joinRoom({ code: room.code, playerName: 'Kai' });

  rm.startGame(room.code, host.id);
  assert.equal(room.round.phase, 'clue');
  assert.equal(room.round.psychicId, host.id);

  // Skip card once allowed, second throws
  rm.skipCard(room.code, host.id);
  assert.throws(() => rm.skipCard(room.code, host.id), /No card skips remaining/);

  // Guessers cannot see target during clue phase
  const samClueView = rm.sanitizeRoomForPlayer(room, sam.id);
  const hostClueView = rm.sanitizeRoomForPlayer(room, host.id);
  assert.equal(samClueView.round.target, null);
  assert.equal(typeof hostClueView.round.target, 'number');

  // Psychic submits clue -> moves to guess phase
  rm.submitClue(room.code, host.id, 'Ice Cream');
  assert.equal(room.round.phase, 'guess');

  // Sam locks guess -> still guessing because Kai hasn't locked
  rm.updateGuess(room.code, sam.id, 30);
  rm.lockGuess(room.code, sam.id, 32);
  assert.equal(room.round.phase, 'guess');

  // Kai cannot see Sam's guess value in sanitized view
  const kaiGuessView = rm.sanitizeRoomForPlayer(room, kai.id);
  assert.equal(kaiGuessView.round.target, null);
  assert.equal(kaiGuessView.round.guessStatus[sam.id].locked, true);
  assert.equal(kaiGuessView.round.myGuess.value, 50);

  // Kai locks guess -> auto reveals!
  rm.lockGuess(room.code, kai.id, 75);
  assert.equal(room.round.phase, 'reveal');

  const revealView = rm.sanitizeRoomForPlayer(room, kai.id);
  assert.equal(typeof revealView.round.target, 'number');
  assert.equal(revealView.round.revealData.results.length, 2);

  // Next round rotates psychic to Sam
  rm.nextRound(room.code, host.id);
  if (room.status === 'playing') {
    assert.equal(room.round.psychicId, sam.id);
    assert.equal(room.round.roundNumber, 2);
  }
});

test('WebSocket multiplayer end-to-end round', async () => {
  const { server, closeAll } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  const connectClient = () =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const queue = [];
      const waiters = [];
      ws.on('message', (data) => {
        const parsed = JSON.parse(data.toString());
        if (waiters.length > 0) {
          const w = waiters.shift();
          w(parsed);
        } else {
          queue.push(parsed);
        }
      });
      const nextMsg = () =>
        queue.length > 0
          ? Promise.resolve(queue.shift())
          : new Promise((r) => waiters.push(r));
      ws.on('open', () => resolve({ ws, nextMsg }));
      ws.on('error', reject);
    });

  const c1 = await connectClient();
  const c2 = await connectClient();

  try {
    c1.ws.send(JSON.stringify({ type: 'create_room', playerName: 'Host' }));
    const created = await c1.nextMsg();
    assert.equal(created.type, 'joined');
    const code = created.room.code;

    c2.ws.send(JSON.stringify({ type: 'join_room', code, playerName: 'Guest' }));
    const joined2 = await c2.nextMsg();
    assert.equal(joined2.type, 'joined');
    await c1.nextMsg(); // room_state broadcast to c1
    await c2.nextMsg(); // room_state broadcast to c2

    c1.ws.send(JSON.stringify({ type: 'start_game' }));
    const s1 = await c1.nextMsg();
    const s2 = await c2.nextMsg();
    assert.equal(s1.room.round.phase, 'clue');
    assert.ok(s1.room.round.target !== null);
    assert.equal(s2.room.round.target, null);

    c1.ws.send(JSON.stringify({ type: 'submit_clue', clue: 'Espresso' }));
    await c1.nextMsg();
    const g2 = await c2.nextMsg();
    assert.equal(g2.room.round.phase, 'guess');
    assert.equal(g2.room.round.clue, 'Espresso');

    c2.ws.send(JSON.stringify({ type: 'lock_guess', value: 64 }));
    const rev1 = await c1.nextMsg();
    const rev2 = await c2.nextMsg();
    assert.equal(rev1.room.round.phase, 'reveal');
    assert.equal(rev2.room.round.phase, 'reveal');
    assert.equal(rev2.room.round.revealData.results[0].value, 64);
  } finally {
    c1.ws.close();
    c2.ws.close();
    closeAll();
  }
});

test('HTTP server serves frontend, shared modules, QR code, and health endpoint', async () => {
  const { server, closeAll } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await fetch(`${base}/api/health`).then((r) => r.json());
    assert.equal(health.ok, true);

    const net = await fetch(`${base}/api/network-info`).then((r) => r.json());
    assert.equal(net.port, port);
    assert.ok(Array.isArray(net.lanUrls));

    const qrRes = await fetch(`${base}/api/qr?url=${encodeURIComponent(`${base}/?room=ABCD`)}`);
    assert.equal(qrRes.status, 200);
    const qrSvg = await qrRes.text();
    assert.ok(qrSvg.includes('<svg'));

    const sharedRes = await fetch(`${base}/shared/gameLogic.js`);
    assert.equal(sharedRes.status, 200);

    const manifestRes = await fetch(`${base}/manifest.webmanifest`);
    assert.equal(manifestRes.status, 200);
  } finally {
    closeAll();
  }
});

test('Shared phone allows multiple players on one device with per-player locking', async () => {
  const { server, closeAll } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  const connectClient = () =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const queue = [];
      const waiters = [];
      ws.on('message', (data) => {
        const parsed = JSON.parse(data.toString());
        if (waiters.length > 0) waiters.shift()(parsed);
        else queue.push(parsed);
      });
      const nextMsg = () =>
        queue.length > 0 ? Promise.resolve(queue.shift()) : new Promise((r) => waiters.push(r));
      ws.on('open', () => resolve({ ws, nextMsg }));
      ws.on('error', reject);
    });

  const phone1 = await connectClient();
  const phone2 = await connectClient();

  try {
    // Phone 1 hosts with 2 people sharing (Mia & Leo)
    phone1.ws.send(JSON.stringify({ type: 'create_room', playerNames: ['Mia', 'Leo'] }));
    const created = await phone1.nextMsg();
    assert.equal(created.playerIds.length, 2);
    const [miaId, leoId] = created.playerIds;
    const code = created.room.code;

    // Phone 2 joins solo as Sam
    phone2.ws.send(JSON.stringify({ type: 'join_room', code, playerNames: ['Sam'] }));
    const joined2 = await phone2.nextMsg();
    const samId = joined2.playerIds[0];
    await phone1.nextMsg(); // room_state
    await phone2.nextMsg(); // room_state

    // Add a 3rd person on Phone 2 in lobby
    phone2.ws.send(JSON.stringify({ type: 'add_shared_player', playerName: 'Kai' }));
    const sharedUpd = await phone2.nextMsg();
    assert.equal(sharedUpd.playerIds.length, 2);
    const kaiId = sharedUpd.playerIds[1];
    await phone1.nextMsg(); // room_state
    await phone2.nextMsg(); // room_state

    // Start game: Mia (phone 1) is Psychic
    phone1.ws.send(JSON.stringify({ type: 'start_game' }));
    const s1 = await phone1.nextMsg();
    const s2 = await phone2.nextMsg();
    assert.equal(s1.room.round.psychicId, miaId);
    assert.equal(typeof s1.room.round.target, 'number');
    assert.equal(s2.room.round.target, null);

    // Mia submits clue -> move to guess phase; target must now be hidden even on Phone 1 because Leo hasn't guessed!
    phone1.ws.send(JSON.stringify({ type: 'submit_clue', playerId: miaId, clue: 'Sunset' }));
    const g1 = await phone1.nextMsg();
    const g2 = await phone2.nextMsg();
    assert.equal(g1.room.round.phase, 'guess');
    assert.equal(g1.room.round.target, null);
    assert.equal(g2.room.round.target, null);

    // Phone 1 cannot impersonate Sam
    phone1.ws.send(JSON.stringify({ type: 'lock_guess', playerId: samId, value: 10 }));
    const errMsg = await phone1.nextMsg();
    assert.equal(errMsg.type, 'error');

    // Leo (phone 1), Sam (phone 2), Kai (phone 2) each lock their own answers
    phone1.ws.send(JSON.stringify({ type: 'lock_guess', playerId: leoId, value: 40 }));
    await phone1.nextMsg();
    await phone2.nextMsg();

    phone2.ws.send(JSON.stringify({ type: 'lock_guess', playerId: samId, value: 65 }));
    await phone1.nextMsg();
    await phone2.nextMsg();

    phone2.ws.send(JSON.stringify({ type: 'lock_guess', playerId: kaiId, value: 80 }));
    const rev1 = await phone1.nextMsg();
    const rev2 = await phone2.nextMsg();
    assert.equal(rev1.room.round.phase, 'reveal');
    assert.equal(rev2.room.round.phase, 'reveal');
    assert.equal(rev1.room.round.revealData.results.length, 3);
  } finally {
    phone1.ws.close();
    phone2.ws.close();
    closeAll();
  }
});

