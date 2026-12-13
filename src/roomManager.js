import crypto from 'node:crypto';
import {
  PLAYER_COLORS,
  DEFAULT_SETTINGS,
  clampDial,
  createRoundState,
  scoreRound,
  findGameWinners
} from './shared/gameLogic.js';
import { drawRandomCard } from './shared/cards.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(existingCodes) {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!existingCodes.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

function generateId(prefix = 'p') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function normalizeNames(playerNames, singleName) {
  const raw = Array.isArray(playerNames) && playerNames.length > 0 ? playerNames : [singleName];
  const cleaned = raw.map((n) => String(n || '').trim().slice(0, 20)).filter(Boolean);
  const seen = new Set();
  const unique = [];
  for (const name of cleaned) {
    const key = name.toLowerCase();
    if (seen.has(key)) {
      throw new Error(`Duplicate name "${name}" on this phone.`);
    }
    seen.add(key);
    unique.push(name);
  }
  return unique;
}

export class RoomManager {
  constructor() {
    this.rooms = new Map();
  }

  createRoom({ hostName, playerNames, settings = {} }) {
    const names = normalizeNames(playerNames, hostName);
    if (names.length === 0) {
      throw new Error('Please enter at least one player name.');
    }
    if (names.length > 10) {
      throw new Error('Maximum 10 players per room.');
    }

    const code = generateRoomCode(this.rooms);
    const deviceId = generateId('dev');

    const players = names.map((name, idx) => ({
      id: generateId('p'),
      deviceId,
      name,
      color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
      score: 0,
      isHost: idx === 0,
      connected: true,
      reconnectToken: generateId('tok')
    }));

    const room = {
      code,
      status: 'lobby', // 'lobby' | 'playing' | 'gameover'
      settings: { ...DEFAULT_SETTINGS, ...settings },
      players,
      usedCardIds: new Set(),
      psychicIndex: 0,
      round: null,
      history: [],
      winners: [],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    this.rooms.set(code, room);
    return { room, player: players[0], players, deviceId };
  }

  joinRoom({ code, playerName, playerNames, reconnectToken, reconnectTokens }) {
    const cleanCode = String(code || '').trim().toUpperCase();
    const room = this.rooms.get(cleanCode);
    if (!room) {
      throw new Error(`Room "${cleanCode}" was not found.`);
    }

    // Check reconnect tokens (single or array for shared phone)
    const tokens = Array.isArray(reconnectTokens)
      ? reconnectTokens.filter(Boolean)
      : reconnectToken
        ? [reconnectToken]
        : [];

    if (tokens.length > 0) {
      const matched = room.players.filter((p) => tokens.includes(p.reconnectToken));
      if (matched.length > 0) {
        for (const p of matched) {
          p.connected = true;
        }
        room.updatedAt = Date.now();
        return {
          room,
          player: matched[0],
          players: matched,
          deviceId: matched[0].deviceId,
          reconnected: true
        };
      }
    }

    const names = normalizeNames(playerNames, playerName);
    if (names.length === 0) {
      throw new Error('Please enter at least one player name.');
    }

    // Single-player name reconnect fallback if disconnected
    if (names.length === 1) {
      const nameMatch = room.players.find(
        (p) => p.name.toLowerCase() === names[0].toLowerCase()
      );
      if (nameMatch) {
        if (!nameMatch.connected) {
          nameMatch.connected = true;
          room.updatedAt = Date.now();
          return {
            room,
            player: nameMatch,
            players: [nameMatch],
            deviceId: nameMatch.deviceId,
            reconnected: true
          };
        }
        throw new Error(`The name "${names[0]}" is already taken in this room.`);
      }
    } else {
      for (const name of names) {
        const dup = room.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
        if (dup) {
          throw new Error(`The name "${name}" is already taken in this room.`);
        }
      }
    }

    if (room.players.length + names.length > 10) {
      throw new Error(`Room only has space for ${10 - room.players.length} more player(s).`);
    }

    const deviceId = generateId('dev');
    const createdPlayers = [];

    for (const name of names) {
      const usedColors = new Set(room.players.map((p) => p.color));
      const nextColor =
        PLAYER_COLORS.find((c) => !usedColors.has(c)) ||
        PLAYER_COLORS[room.players.length % PLAYER_COLORS.length];

      const player = {
        id: generateId('p'),
        deviceId,
        name,
        color: nextColor,
        score: 0,
        isHost: false,
        connected: true,
        reconnectToken: generateId('tok')
      };

      room.players.push(player);
      createdPlayers.push(player);

      if (room.status === 'playing' && room.round && room.round.phase === 'guess') {
        room.round.guesses[player.id] = {
          value: 50,
          locked: false,
          updatedAt: Date.now()
        };
      }
    }

    room.updatedAt = Date.now();
    return {
      room,
      player: createdPlayers[0],
      players: createdPlayers,
      deviceId,
      reconnected: false
    };
  }

  addSharedPlayer(code, deviceId, newName) {
    const room = this._requireRoom(code);
    if (room.status !== 'lobby') {
      throw new Error('Can only add shared players while in the lobby.');
    }
    const cleanName = String(newName || '').trim().slice(0, 20);
    if (!cleanName) {
      throw new Error('Please enter a player name.');
    }
    if (room.players.length >= 10) {
      throw new Error('Room is full (max 10 players).');
    }
    const dup = room.players.find((p) => p.name.toLowerCase() === cleanName.toLowerCase());
    if (dup) {
      throw new Error(`The name "${cleanName}" is already in this room.`);
    }

    const usedColors = new Set(room.players.map((p) => p.color));
    const nextColor =
      PLAYER_COLORS.find((c) => !usedColors.has(c)) ||
      PLAYER_COLORS[room.players.length % PLAYER_COLORS.length];

    const player = {
      id: generateId('p'),
      deviceId,
      name: cleanName,
      color: nextColor,
      score: 0,
      isHost: false,
      connected: true,
      reconnectToken: generateId('tok')
    };

    room.players.push(player);
    room.updatedAt = Date.now();
    return { room, player };
  }

  removeSharedPlayer(code, deviceId, targetPlayerId) {
    const room = this._requireRoom(code);
    if (room.status !== 'lobby') {
      throw new Error('Can only remove players while in the lobby.');
    }
    const sameDevicePlayers = room.players.filter((p) => p.deviceId === deviceId);
    if (sameDevicePlayers.length <= 1) {
      throw new Error('Keep at least one player on this phone.');
    }
    const target = room.players.find((p) => p.id === targetPlayerId && p.deviceId === deviceId);
    if (!target) {
      throw new Error('Player not found on this phone.');
    }
    return this.leaveRoom(code, targetPlayerId);
  }

  setPlayerConnection(code, playerIdOrIds, connected) {
    const room = this.rooms.get(code);
    if (!room) return null;
    const ids = Array.isArray(playerIdOrIds) ? playerIdOrIds : [playerIdOrIds];
    let changed = false;
    for (const p of room.players) {
      if (ids.includes(p.id)) {
        p.connected = connected;
        changed = true;
      }
    }
    if (changed) room.updatedAt = Date.now();
    return changed ? room : null;
  }

  leaveRoom(code, playerIdOrIds) {
    const room = this.rooms.get(code);
    if (!room) return null;
    const ids = Array.isArray(playerIdOrIds) ? playerIdOrIds : [playerIdOrIds];

    let updatedRoom = room;
    for (const pid of ids) {
      updatedRoom = this._removeSinglePlayer(updatedRoom, pid);
      if (!updatedRoom) return null;
    }
    return updatedRoom;
  }

  _removeSinglePlayer(room, playerId) {
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return room;

    const [removed] = room.players.splice(idx, 1);
    if (room.players.length === 0) {
      this.rooms.delete(room.code);
      return null;
    }

    if (removed.isHost) {
      const nextHost = room.players.find((p) => p.connected) || room.players[0];
      nextHost.isHost = true;
    }

    if (room.psychicIndex >= room.players.length) {
      room.psychicIndex = 0;
    }

    if (room.round && room.round.guesses[playerId]) {
      delete room.round.guesses[playerId];
      if (room.round.phase === 'guess') {
        this._maybeAutoReveal(room);
      }
    }

    if (
      room.status === 'playing' &&
      room.round &&
      room.round.psychicId === playerId &&
      room.round.phase !== 'reveal'
    ) {
      if (room.players.length >= 2) {
        const nextPsychic = room.players[room.psychicIndex % room.players.length];
        room.round = createRoundState({
          roundNumber: room.round.roundNumber,
          psychicId: nextPsychic.id,
          usedCardIds: room.usedCardIds
        });
      } else {
        room.status = 'lobby';
        room.round = null;
      }
    }

    room.updatedAt = Date.now();
    return room;
  }

  updateSettings(code, playerId, newSettings) {
    const room = this._requireRoom(code);
    this._requireHost(room, playerId);

    const s = newSettings || {};
    if (typeof s.closestBonus === 'boolean') {
      room.settings.closestBonus = s.closestBonus;
    }
    if (typeof s.psychicScoring === 'boolean') {
      room.settings.psychicScoring = s.psychicScoring;
    }
    if (typeof s.allowCustomCards === 'boolean') {
      room.settings.allowCustomCards = s.allowCustomCards;
    }
    if (s.maxSkipsPerRound !== undefined) {
      const val = Number(s.maxSkipsPerRound);
      if (Number.isFinite(val)) {
        room.settings.maxSkipsPerRound = Math.max(0, Math.min(10, Math.round(val)));
      }
    }
    if (s.targetScore !== undefined) {
      const val = Number(s.targetScore);
      if (Number.isFinite(val)) {
        room.settings.targetScore = Math.max(0, Math.min(100, Math.round(val)));
      }
    }

    room.updatedAt = Date.now();
    return room;
  }

  startGame(code, playerId) {
    const room = this._requireRoom(code);
    this._requireHost(room, playerId);

    if (room.players.length < 2) {
      throw new Error('Need at least 2 players to start.');
    }

    for (const p of room.players) {
      p.score = 0;
    }
    room.status = 'playing';
    room.psychicIndex = 0;
    room.history = [];
    room.winners = [];
    room.usedCardIds.clear();

    room.round = createRoundState({
      roundNumber: 1,
      psychicId: room.players[0].id,
      usedCardIds: room.usedCardIds
    });

    room.updatedAt = Date.now();
    return room;
  }

  skipCard(code, playerId) {
    const room = this._requirePlayingRound(code, 'clue');
    this._requirePsychic(room, playerId);

    if (room.round.skipsUsed >= room.settings.maxSkipsPerRound) {
      throw new Error('No card skips remaining this round.');
    }

    const nextCard = drawRandomCard(room.usedCardIds);
    room.usedCardIds.add(nextCard.id);
    room.round.card = nextCard;
    room.round.skipsUsed += 1;
    room.updatedAt = Date.now();
    return room;
  }

  setCustomCard(code, playerId, { left, right }) {
    const room = this._requirePlayingRound(code, 'clue');
    this._requirePsychic(room, playerId);

    if (!room.settings.allowCustomCards) {
      throw new Error('Custom cards are disabled in room settings.');
    }

    const cleanLeft = String(left || '').trim().slice(0, 32);
    const cleanRight = String(right || '').trim().slice(0, 32);
    if (!cleanLeft || !cleanRight) {
      throw new Error('Both left and right spectrum sides are required.');
    }

    room.round.card = {
      id: generateId('custom'),
      left: cleanLeft,
      right: cleanRight,
      category: 'Custom'
    };
    room.updatedAt = Date.now();
    return room;
  }

  submitClue(code, playerId, clueText) {
    const room = this._requirePlayingRound(code, 'clue');
    this._requirePsychic(room, playerId);

    const cleanClue = String(clueText || '').trim().slice(0, 60);
    if (!cleanClue) {
      throw new Error('Enter a hint word or phrase before locking in.');
    }

    room.round.clue = cleanClue;
    room.round.phase = 'guess';
    room.round.guesses = {};

    for (const p of room.players) {
      if (p.id !== room.round.psychicId) {
        room.round.guesses[p.id] = {
          value: 50,
          locked: false,
          updatedAt: Date.now()
        };
      }
    }

    room.updatedAt = Date.now();
    return room;
  }

  updateGuess(code, playerId, value) {
    const room = this._requirePlayingRound(code, 'guess');
    if (playerId === room.round.psychicId) {
      throw new Error('The Psychic cannot guess on their own clue.');
    }

    const existing = room.round.guesses[playerId];
    if (existing && existing.locked) {
      throw new Error('Your guess is already locked in.');
    }

    room.round.guesses[playerId] = {
      value: clampDial(value),
      locked: false,
      updatedAt: Date.now()
    };

    room.updatedAt = Date.now();
    return room;
  }

  lockGuess(code, playerId, value) {
    const room = this._requirePlayingRound(code, 'guess');
    if (playerId === room.round.psychicId) {
      throw new Error('The Psychic cannot guess on their own clue.');
    }

    const prev = room.round.guesses[playerId];
    const finalValue =
      value !== undefined ? clampDial(value) : prev ? prev.value : 50;

    room.round.guesses[playerId] = {
      value: finalValue,
      locked: true,
      updatedAt: Date.now()
    };

    this._maybeAutoReveal(room);
    room.updatedAt = Date.now();
    return room;
  }

  unlockGuess(code, playerId) {
    const room = this._requirePlayingRound(code, 'guess');
    if (playerId === room.round.psychicId) return room;
    const entry = room.round.guesses[playerId];
    if (entry && entry.locked) {
      entry.locked = false;
      entry.updatedAt = Date.now();
    }
    room.updatedAt = Date.now();
    return room;
  }

  forceReveal(code, playerIdOrIds) {
    const room = this._requirePlayingRound(code, 'guess');
    const ids = Array.isArray(playerIdOrIds) ? playerIdOrIds : [playerIdOrIds];
    const allowed = ids.some((pid) => {
      const player = room.players.find((p) => p.id === pid);
      return player && (player.isHost || player.id === room.round.psychicId);
    });
    if (!allowed) {
      throw new Error('Only the host or Psychic can force reveal.');
    }

    this._performReveal(room);
    room.updatedAt = Date.now();
    return room;
  }

  nextRound(code, playerIdOrIds) {
    const room = this._requirePlayingRound(code, 'reveal');
    const ids = Array.isArray(playerIdOrIds) ? playerIdOrIds : [playerIdOrIds];
    const allowed = ids.some((pid) => {
      const player = room.players.find((p) => p.id === pid);
      return player && (player.isHost || player.id === room.round.psychicId);
    });
    if (!allowed) {
      throw new Error('Only the host or Psychic can start the next round.');
    }

    const winners = findGameWinners(room.players, room.settings.targetScore);
    if (winners.length > 0) {
      room.status = 'gameover';
      room.winners = winners.map((w) => w.id);
      room.updatedAt = Date.now();
      return room;
    }

    room.psychicIndex = (room.psychicIndex + 1) % room.players.length;
    const nextPsychic = room.players[room.psychicIndex];

    room.round = createRoundState({
      roundNumber: room.round.roundNumber + 1,
      psychicId: nextPsychic.id,
      usedCardIds: room.usedCardIds
    });

    room.updatedAt = Date.now();
    return room;
  }

  playAgain(code, playerIdOrIds) {
    const room = this._requireRoom(code);
    const ids = Array.isArray(playerIdOrIds) ? playerIdOrIds : [playerIdOrIds];
    const hostId = ids.find((pid) => {
      const p = room.players.find((pl) => pl.id === pid);
      return p && p.isHost;
    });
    if (!hostId) {
      throw new Error('Only the room host can do that.');
    }
    return this.startGame(code, hostId);
  }

  _maybeAutoReveal(room) {
    if (!room.round || room.round.phase !== 'guess') return;
    const activeGuessers = room.players.filter(
      (p) => p.id !== room.round.psychicId && p.connected
    );
    const guessersToCheck =
      activeGuessers.length > 0
        ? activeGuessers
        : room.players.filter((p) => p.id !== room.round.psychicId);

    if (guessersToCheck.length === 0) return;

    const allLocked = guessersToCheck.every(
      (p) => room.round.guesses[p.id] && room.round.guesses[p.id].locked
    );

    if (allLocked) {
      this._performReveal(room);
    }
  }

  _performReveal(room) {
    const round = room.round;
    const guessList = Object.entries(round.guesses)
      .filter(([pid, g]) => {
        const playerExists = room.players.some((p) => p.id === pid);
        return playerExists && (g.locked || g.value !== undefined);
      })
      .map(([pid, g]) => ({
        playerId: pid,
        value: g.value
      }));

    const revealData = scoreRound({
      target: round.target,
      guesses: guessList,
      psychicId: round.psychicId,
      settings: room.settings
    });

    for (const res of revealData.results) {
      const p = room.players.find((pl) => pl.id === res.playerId);
      if (p) p.score += res.totalPoints;
    }
    const psychic = room.players.find((pl) => pl.id === round.psychicId);
    if (psychic) {
      psychic.score += revealData.psychicPoints;
    }

    round.phase = 'reveal';
    round.revealData = revealData;

    room.history.push({
      roundNumber: round.roundNumber,
      card: round.card,
      clue: round.clue,
      psychicId: round.psychicId,
      revealData
    });
  }

  /**
   * Produce a device-safe view of the room so hidden targets and unrevealed
   * guesses are never leaked to other devices.
   * @param {Object} room
   * @param {string|string[]} viewerOrIds
   */
  sanitizeRoomForPlayer(room, viewerOrIds) {
    const myIds = Array.isArray(viewerOrIds) ? viewerOrIds : [viewerOrIds];
    const mySet = new Set(myIds);
    const hasPsychicOnDevice = Boolean(room.round && mySet.has(room.round.psychicId));
    const hasGuesserOnDevice = Boolean(
      room.round &&
        room.players.some((p) => mySet.has(p.id) && p.id !== room.round.psychicId)
    );
    const phase = room.round ? room.round.phase : null;

    let sanitizedRound = null;
    if (room.round) {
      // Reveal target during reveal, OR during clue if Psychic is on this device,
      // OR during guess ONLY if Psychic is on this device without an unrevealed co-guesser.
      const showTarget =
        phase === 'reveal' ||
        (phase === 'clue' && hasPsychicOnDevice) ||
        (phase === 'guess' && hasPsychicOnDevice && !hasGuesserOnDevice);

      const guessStatus = {};
      for (const p of room.players) {
        if (p.id === room.round.psychicId) continue;
        const g = room.round.guesses[p.id];
        guessStatus[p.id] = {
          locked: Boolean(g && g.locked)
        };
      }

      const myGuesses = {};
      for (const pid of myIds) {
        if (room.round.guesses[pid]) {
          myGuesses[pid] = room.round.guesses[pid];
        }
      }

      sanitizedRound = {
        roundNumber: room.round.roundNumber,
        phase,
        psychicId: room.round.psychicId,
        card: room.round.card,
        skipsUsed: room.round.skipsUsed,
        clue: room.round.clue,
        target: showTarget ? room.round.target : null,
        myGuess: myIds.length === 1 ? room.round.guesses[myIds[0]] || null : null,
        myGuesses,
        guessStatus,
        revealData: phase === 'reveal' ? room.round.revealData : null
      };
    }

    return {
      code: room.code,
      status: room.status,
      settings: room.settings,
      players: room.players.map((p) => ({
        id: p.id,
        deviceId: p.deviceId,
        name: p.name,
        color: p.color,
        score: p.score,
        isHost: p.isHost,
        connected: p.connected
      })),
      round: sanitizedRound,
      winners: room.winners,
      historyCount: room.history.length
    };
  }

  pruneInactiveRooms(maxAgeMs = 1000 * 60 * 60 * 6) {
    const cutoff = Date.now() - maxAgeMs;
    for (const [code, room] of this.rooms.entries()) {
      if (room.updatedAt < cutoff) {
        this.rooms.delete(code);
      }
    }
  }

  _requireRoom(code) {
    const room = this.rooms.get(String(code || '').trim().toUpperCase());
    if (!room) throw new Error('Room not found.');
    return room;
  }

  _requireHost(room, playerId) {
    const p = room.players.find((pl) => pl.id === playerId);
    if (!p || !p.isHost) {
      throw new Error('Only the room host can do that.');
    }
  }

  _requirePsychic(room, playerId) {
    if (!room.round || room.round.psychicId !== playerId) {
      throw new Error('Only the current Psychic can do that.');
    }
  }

  _requirePlayingRound(code, expectedPhase) {
    const room = this._requireRoom(code);
    if (room.status !== 'playing' || !room.round) {
      throw new Error('Game is not currently in an active round.');
    }
    if (expectedPhase && room.round.phase !== expectedPhase) {
      throw new Error(`Action not valid during "${room.round.phase}" phase.`);
    }
    return room;
  }
}
