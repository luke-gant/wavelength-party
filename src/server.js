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

  // Map<ws, { code: string, playerId: string }>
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

  // Fallback to index.html for SPA routes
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
          room: roomManager.sanitizeRoomForPlayer(room, meta.playerId)
        });
      }
    }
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
            const oldRoom = roomManager.leaveRoom(prev.code, prev.playerId);
            if (oldRoom) broadcastRoom(oldRoom);
          }

          const { room, player } = roomManager.createRoom({
            hostName: msg.playerName,
            settings: msg.settings
          });

          clientMeta.set(ws, { code: room.code, playerId: player.id });
          sendJson(ws, {
            type: 'joined',
            playerId: player.id,
            reconnectToken: player.reconnectToken,
            room: roomManager.sanitizeRoomForPlayer(room, player.id)
          });
          return;
        }

        if (type === 'join_room') {
          const prev = clientMeta.get(ws);
          if (prev && prev.code !== String(msg.code || '').trim().toUpperCase()) {
            const oldRoom = roomManager.leaveRoom(prev.code, prev.playerId);
            if (oldRoom) broadcastRoom(oldRoom);
          }

          const { room, player, reconnected } = roomManager.joinRoom({
            code: msg.code,
            playerName: msg.playerName,
            reconnectToken: msg.reconnectToken
          });

          clientMeta.set(ws, { code: room.code, playerId: player.id });
          sendJson(ws, {
            type: 'joined',
            playerId: player.id,
            reconnectToken: player.reconnectToken,
            reconnected,
            room: roomManager.sanitizeRoomForPlayer(room, player.id)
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
            room = roomManager.leaveRoom(meta.code, meta.playerId);
            clientMeta.delete(ws);
            sendJson(ws, { type: 'left_room' });
            if (room) broadcastRoom(room);
            return;

          case 'update_settings':
            room = roomManager.updateSettings(meta.code, meta.playerId, msg.settings);
            break;

          case 'start_game':
            room = roomManager.startGame(meta.code, meta.playerId);
            break;

          case 'skip_card':
            room = roomManager.skipCard(meta.code, meta.playerId);
            break;

          case 'custom_card':
            room = roomManager.setCustomCard(meta.code, meta.playerId, {
              left: msg.left,
              right: msg.right
            });
            break;

          case 'submit_clue':
            room = roomManager.submitClue(meta.code, meta.playerId, msg.clue);
            break;

          case 'update_guess':
            room = roomManager.updateGuess(meta.code, meta.playerId, msg.value);
            // Only ack the sender so other players don't receive unnecessary broadcasts on every drag tick
            sendJson(ws, {
              type: 'guess_updated',
              value: room.round.guesses[meta.playerId]?.value
            });
            return;

          case 'lock_guess':
            room = roomManager.lockGuess(meta.code, meta.playerId, msg.value);
            break;

          case 'unlock_guess':
            room = roomManager.unlockGuess(meta.code, meta.playerId);
            break;

          case 'force_reveal':
            room = roomManager.forceReveal(meta.code, meta.playerId);
            break;

          case 'next_round':
            room = roomManager.nextRound(meta.code, meta.playerId);
            break;

          case 'play_again':
            room = roomManager.playAgain(meta.code, meta.playerId);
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
        const room = roomManager.setPlayerConnection(meta.code, meta.playerId, false);
        if (room) broadcastRoom(room);
      }
    });
  });

  // Heartbeat and room cleanup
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

// Start server when run directly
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
