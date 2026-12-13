import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { RoomManager } from './roomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function getLanUrls(port) {
  const interfaces = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${port}`);
      }
    }
  }
  return urls;
}

export function createAppServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const roomManager = new RoomManager();

  // Map<ws, { code: string, deviceId: string, playerIds: string[] }>
  const clientMeta = new Map();

  app.use(express.json());
  app.use('/shared', express.static(path.join(__dirname, 'shared')));
  app.use(express.static(path.join(ROOT_DIR, 'public')));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: roomManager.rooms.size });
  });

  app.get('/api/network-info', (req, res) => {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 3000;
    const hostHeader = req.headers.host;
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const currentOrigin = hostHeader ? `${protocol}://${hostHeader}` : `http://localhost:${port}`;
    const lanUrls = getLanUrls(port);
    res.json({
      currentOrigin,
      lanUrls,
      port
    });
  });

  app.get('/api/qr', async (req, res) => {
    const url = String(req.query.url || '').trim();
    if (!url || url.length > 500) {
      return res.status(400).json({ error: 'Invalid url parameter' });
    }
    try {
      const svg = await QRCode.toString(url, {
        type: 'svg',
        margin: 1,
        width: 240,
        color: {
          dark: '#0f172a',
          light: '#ffffff'
        }
      });
      res.setHeader('Content-Type', 'image/svg+xml');
      res.send(svg);
    } catch {
      res.status(500).json({ error: 'Failed to generate QR code' });
    }
  });

  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'public', 'index.html'));
  });

  function sendJson(ws, payload) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }

  function broadcastRoom(room) {
    if (!room) return;
    for (const [ws, meta] of clientMeta.entries()) {
      if (meta.code === room.code) {
        sendJson(ws, {
          type: 'room_state',
          room: roomManager.sanitizeRoomForPlayer(room, meta.playerIds)
        });
      }
    }
  }

  function resolveActor(meta, requestedId) {
    if (requestedId) {
      if (!meta.playerIds.includes(requestedId)) {
        throw new Error('Selected player is not on this device.');
      }
      return requestedId;
    }
    return meta.playerIds[0];
  }

  wss.on('connection', (ws) => {
    ws.isAlive = true;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        sendJson(ws, { type: 'error', message: 'Invalid JSON payload.' });
        return;
      }

      const { type } = msg;

      try {
        if (type === 'ping') {
          sendJson(ws, { type: 'pong' });
          return;
        }

        if (type === 'create_room') {
          const prev = clientMeta.get(ws);
          if (prev) {
            const oldRoom = roomManager.leaveRoom(prev.code, prev.playerIds);
            if (oldRoom) broadcastRoom(oldRoom);
          }

          const { room, players, deviceId } = roomManager.createRoom({
            hostName: msg.playerName,
            playerNames: msg.playerNames,
            settings: msg.settings
          });

          const playerIds = players.map((p) => p.id);
          const reconnectTokens = players.map((p) => p.reconnectToken);
          clientMeta.set(ws, { code: room.code, deviceId, playerIds });

          sendJson(ws, {
            type: 'joined',
            playerId: players[0].id,
            playerIds,
            deviceId,
            reconnectToken: reconnectTokens[0],
            reconnectTokens,
            room: roomManager.sanitizeRoomForPlayer(room, playerIds)
          });
          return;
        }

        if (type === 'join_room') {
          const prev = clientMeta.get(ws);
          if (prev && prev.code !== String(msg.code || '').trim().toUpperCase()) {
            const oldRoom = roomManager.leaveRoom(prev.code, prev.playerIds);
            if (oldRoom) broadcastRoom(oldRoom);
          }

          const { room, players, deviceId, reconnected } = roomManager.joinRoom({
            code: msg.code,
            playerName: msg.playerName,
            playerNames: msg.playerNames,
            reconnectToken: msg.reconnectToken,
            reconnectTokens: msg.reconnectTokens
          });

          const playerIds = players.map((p) => p.id);
          const reconnectTokens = players.map((p) => p.reconnectToken);
          clientMeta.set(ws, { code: room.code, deviceId, playerIds });

          sendJson(ws, {
            type: 'joined',
            playerId: players[0].id,
            playerIds,
            deviceId,
            reconnectToken: reconnectTokens[0],
            reconnectTokens,
            reconnected,
            room: roomManager.sanitizeRoomForPlayer(room, playerIds)
          });
          broadcastRoom(room);
          return;
        }

        const meta = clientMeta.get(ws);
        if (!meta) {
          throw new Error('You are not connected to a room.');
        }

        let room = null;
        switch (type) {
          case 'leave_room':
            room = roomManager.leaveRoom(meta.code, meta.playerIds);
            clientMeta.delete(ws);
            sendJson(ws, { type: 'left_room' });
            if (room) broadcastRoom(room);
            return;

          case 'add_shared_player': {
            const added = roomManager.addSharedPlayer(meta.code, meta.deviceId, msg.playerName);
            room = added.room;
            meta.playerIds.push(added.player.id);
            const devicePlayers = room.players.filter((p) => meta.playerIds.includes(p.id));
            sendJson(ws, {
              type: 'shared_players_updated',
              playerIds: meta.playerIds,
              reconnectTokens: devicePlayers.map((p) => p.reconnectToken)
            });
            break;
          }

          case 'remove_shared_player': {
            room = roomManager.removeSharedPlayer(meta.code, meta.deviceId, msg.playerId);
            meta.playerIds = meta.playerIds.filter((id) => id !== msg.playerId);
            const devicePlayers = room.players.filter((p) => meta.playerIds.includes(p.id));
            sendJson(ws, {
              type: 'shared_players_updated',
              playerIds: meta.playerIds,
              reconnectTokens: devicePlayers.map((p) => p.reconnectToken)
            });
            break;
          }

          case 'update_settings':
            room = roomManager.updateSettings(meta.code, meta.playerIds[0], msg.settings);
            break;

          case 'start_game':
            room = roomManager.startGame(meta.code, meta.playerIds[0]);
            break;

          case 'skip_card':
            room = roomManager.skipCard(meta.code, resolveActor(meta, msg.playerId));
            break;

          case 'custom_card':
            room = roomManager.setCustomCard(meta.code, resolveActor(meta, msg.playerId), {
              left: msg.left,
              right: msg.right
            });
            break;

          case 'submit_clue':
            room = roomManager.submitClue(
              meta.code,
              resolveActor(meta, msg.playerId),
              msg.clue
            );
            break;

          case 'update_guess': {
            const actorId = resolveActor(meta, msg.playerId);
            room = roomManager.updateGuess(meta.code, actorId, msg.value);
            sendJson(ws, {
              type: 'guess_updated',
              playerId: actorId,
              value: room.round.guesses[actorId]?.value
            });
            return;
          }

          case 'lock_guess':
            room = roomManager.lockGuess(
              meta.code,
              resolveActor(meta, msg.playerId),
              msg.value
            );
            break;

          case 'unlock_guess':
            room = roomManager.unlockGuess(meta.code, resolveActor(meta, msg.playerId));
            break;

          case 'force_reveal':
            room = roomManager.forceReveal(meta.code, meta.playerIds);
            break;

          case 'next_round':
            room = roomManager.nextRound(meta.code, meta.playerIds);
            break;

          case 'play_again':
            room = roomManager.playAgain(meta.code, meta.playerIds);
            break;

          default:
            throw new Error(`Unknown action: ${type}`);
        }

        if (room) {
          broadcastRoom(room);
        }
      } catch (err) {
        sendJson(ws, {
          type: 'error',
          message: err.message || 'Action failed.'
        });
      }
    });

    ws.on('close', () => {
      const meta = clientMeta.get(ws);
      clientMeta.delete(ws);
      if (meta) {
        const room = roomManager.setPlayerConnection(meta.code, meta.playerIds, false);
        if (room) broadcastRoom(room);
      }
    });
  });

  const heartbeatInterval = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
    roomManager.pruneInactiveRooms();
  }, 30000);
  heartbeatInterval.unref();

  const closeAll = () => {
    clearInterval(heartbeatInterval);
    wss.close();
    server.close();
  };

  return { app, server, wss, roomManager, closeAll };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  const port = Number(process.env.PORT) || 3000;
  const { server } = createAppServer();
  server.listen(port, '0.0.0.0', () => {
    const lanUrls = getLanUrls(port);
    console.log(`\n  Wavelength Party is running!`);
    console.log(`  Local:   http://localhost:${port}`);
    for (const url of lanUrls) {
      console.log(`  Phone:   ${url}`);
    }
    console.log('');
  });
}
