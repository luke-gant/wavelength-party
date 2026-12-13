import { clampDial, PLAYER_COLORS } from '/shared/gameLogic.js';
import { WavelengthDial } from './dial.js';
import { sound } from './sound.js';

const STORAGE_KEY = 'wl_mp_session';

const state = {
  ws: null,
  playerId: null,
  myPlayerIds: [],
  deviceId: null,
  reconnectTokens: [],
  activeProfileId: null,
  isSharingPhone: false,
  sharedHomeNames: ['', ''],
  room: null,
  psychicPeek: true,
  lastRevealRound: null,
  lastPhaseKey: null,
  localGuessValue: 50,
  guessSendTimer: null
};

// DOM references
const screens = {
  home: document.getElementById('screen-home'),
  lobby: document.getElementById('screen-lobby'),
  game: document.getElementById('screen-game'),
  gameover: document.getElementById('screen-gameover')
};

const elModePill = document.getElementById('mode-pill');
const elBtnLeave = document.getElementById('btn-leave');
const elBtnSound = document.getElementById('btn-sound');

function getViewerId() {
  if (state.myPlayerIds.length >= 2) {
    return state.activeProfileId;
  }
  return state.myPlayerIds[0] || state.playerId;
}

// Dial instance
const dial = new WavelengthDial(document.getElementById('dial-container'), {
  onChange: (val) => {
    const actorId = getViewerId();
    if (!actorId) return;
    state.localGuessValue = val;
    document.getElementById('dial-value-text').textContent = String(Math.round(val));
    scheduleGuessSync(actorId, val);
  }
});

function showScreen(key) {
  for (const [k, node] of Object.entries(screens)) {
    node.classList.toggle('active', k === key);
  }
  const inGameOrLobby = key === 'lobby' || key === 'game' || key === 'gameover';
  elBtnLeave.classList.toggle('hidden', !inGameOrLobby);
  if (state.room) {
    const sharedTag = state.myPlayerIds.length >= 2 ? ` · ${state.myPlayerIds.length}👥` : '';
    elModePill.textContent = `Room ${state.room.code}${sharedTag}`;
    elModePill.classList.remove('hidden');
  } else {
    elModePill.classList.add('hidden');
  }
}

function toast(message, isError = false) {
  const wrap = document.getElementById('toast-container');
  const item = document.createElement('div');
  item.className = `toast${isError ? ' error' : ''}`;
  item.textContent = message;
  wrap.appendChild(item);
  setTimeout(() => {
    item.remove();
  }, 3200);
}

function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
});

// Sound toggle
function updateSoundButton() {
  elBtnSound.textContent = sound.muted ? '🔇' : '🔊';
}
updateSoundButton();
elBtnSound.addEventListener('click', () => {
  sound.toggleMute();
  updateSoundButton();
});

document.getElementById('btn-rules').addEventListener('click', () => openModal('modal-rules'));

// Home Tabs & Sharing Toggle
const tabJoin = document.getElementById('tab-join');
const tabCreate = document.getElementById('tab-create');
const formJoin = document.getElementById('form-join');
const formCreate = document.getElementById('form-create');
const shareSoloBtn = document.getElementById('share-mode-solo');
const shareSharedBtn = document.getElementById('share-mode-shared');

tabJoin.addEventListener('click', () => {
  tabJoin.classList.add('active');
  tabCreate.classList.remove('active');
  formJoin.classList.remove('hidden');
  formCreate.classList.add('hidden');
});

tabCreate.addEventListener('click', () => {
  tabCreate.classList.add('active');
  tabJoin.classList.remove('active');
  formCreate.classList.remove('hidden');
  formJoin.classList.add('hidden');
});

function setSharingMode(enabled) {
  state.isSharingPhone = enabled;
  shareSoloBtn.classList.toggle('active', !enabled);
  shareSharedBtn.classList.toggle('active', enabled);
  document.getElementById('solo-name-wrap').classList.toggle('hidden', enabled);
  document.getElementById('shared-names-wrap').classList.toggle('hidden', !enabled);

  if (enabled) {
    const soloVal = document.getElementById('solo-name').value.trim();
    if (soloVal && !state.sharedHomeNames[0]) {
      state.sharedHomeNames[0] = soloVal;
    }
    renderSharedHomeInputs();
  }
}

function renderSharedHomeInputs() {
  const wrap = document.getElementById('shared-name-inputs');
  wrap.innerHTML = '';
  state.sharedHomeNames.forEach((val, idx) => {
    const row = document.createElement('div');
    row.className = 'shared-name-row';

    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 20;
    input.placeholder = `Person ${idx + 1} name`;
    input.value = val;
    input.autocomplete = 'off';
    input.addEventListener('input', () => {
      state.sharedHomeNames[idx] = input.value;
    });
    row.appendChild(input);

    if (state.sharedHomeNames.length > 2) {
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'btn btn-ghost btn-xs';
      rm.textContent = '✕';
      rm.setAttribute('aria-label', 'Remove person');
      rm.addEventListener('click', () => {
        state.sharedHomeNames.splice(idx, 1);
        renderSharedHomeInputs();
      });
      row.appendChild(rm);
    }

    wrap.appendChild(row);
  });
}

shareSoloBtn.addEventListener('click', () => setSharingMode(false));
shareSharedBtn.addEventListener('click', () => setSharingMode(true));

document.getElementById('btn-add-home-person').addEventListener('click', () => {
  if (state.sharedHomeNames.length >= 10) {
    toast('Max 10 players per room.', true);
    return;
  }
  state.sharedHomeNames.push('');
  renderSharedHomeInputs();
});

document.getElementById('btn-quick-onephone').addEventListener('click', () => {
  tabCreate.click();
  setSharingMode(true);
  const firstInput = document.querySelector('#shared-name-inputs input');
  if (firstInput) firstInput.focus();
});

function collectHomePlayerNames() {
  if (!state.isSharingPhone) {
    const name = document.getElementById('solo-name').value.trim();
    if (!name) {
      toast('Please enter your name.', true);
      document.getElementById('solo-name').focus();
      return null;
    }
    localStorage.setItem('wl_last_name', name);
    return [name];
  }

  const names = state.sharedHomeNames.map((n) => n.trim()).filter(Boolean);
  if (names.length < 2) {
    toast('Enter at least 2 names when sharing a phone (or choose "Just Me").', true);
    return null;
  }
  localStorage.setItem('wl_last_name', names[0]);
  return names;
}

// WebSocket Connection
function connectWebSocket(onOpenPayload) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    if (onOpenPayload) state.ws.send(JSON.stringify(onOpenPayload));
    return;
  }

  if (state.ws) {
    try {
      state.ws.close();
    } catch {
      // ignore
    }
  }

  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  state.ws = ws;

  const wakeNoticeTimer = setTimeout(() => {
    if (ws.readyState === WebSocket.CONNECTING) {
      toast('Waking up game server, hang tight...');
    }
  }, 2500);

  ws.addEventListener('open', () => {
    clearTimeout(wakeNoticeTimer);
    if (onOpenPayload) {
      ws.send(JSON.stringify(onOpenPayload));
    }
  });

  ws.addEventListener('message', (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    if (msg.type === 'error') {
      toast(msg.message || 'Something went wrong.', true);
      return;
    }

    if (msg.type === 'joined') {
      state.playerId = msg.playerId;
      state.myPlayerIds = Array.isArray(msg.playerIds) ? msg.playerIds : [msg.playerId];
      state.deviceId = msg.deviceId || null;
      state.reconnectTokens = Array.isArray(msg.reconnectTokens)
        ? msg.reconnectTokens
        : [msg.reconnectToken].filter(Boolean);
      state.activeProfileId = null;
      state.room = msg.room;
      saveSession();
      renderCurrentState();
      return;
    }

    if (msg.type === 'shared_players_updated') {
      state.myPlayerIds = msg.playerIds || state.myPlayerIds;
      state.reconnectTokens = msg.reconnectTokens || state.reconnectTokens;
      saveSession();
      return;
    }

    if (msg.type === 'room_state') {
      state.room = msg.room;
      renderCurrentState();
      return;
    }

    if (msg.type === 'left_room') {
      clearSession();
      resetToHome();
    }
  });

  ws.addEventListener('close', () => {
    if (state.room && state.reconnectTokens.length > 0) {
      toast('Connection lost. Reconnecting...');
      setTimeout(() => {
        if (state.room && state.reconnectTokens.length > 0) {
          connectWebSocket({
            type: 'join_room',
            code: state.room.code,
            reconnectTokens: state.reconnectTokens
          });
        }
      }, 1600);
    }
  });
}

function sendWs(payload) {
  if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
    toast('Reconnecting to room...', true);
    return;
  }
  state.ws.send(JSON.stringify(payload));
}

function scheduleGuessSync(playerId, value) {
  clearTimeout(state.guessSendTimer);
  state.guessSendTimer = setTimeout(() => {
    sendWs({ type: 'update_guess', playerId, value });
  }, 90);
}

function saveSession() {
  if (!state.room || state.reconnectTokens.length === 0) return;
  sessionStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      code: state.room.code,
      reconnectTokens: state.reconnectTokens
    })
  );
}

function clearSession() {
  sessionStorage.removeItem(STORAGE_KEY);
}

function resetToHome() {
  if (state.ws) {
    try {
      state.ws.close();
    } catch {
      // ignore
    }
    state.ws = null;
  }
  state.playerId = null;
  state.myPlayerIds = [];
  state.deviceId = null;
  state.reconnectTokens = [];
  state.activeProfileId = null;
  state.room = null;
  state.lastRevealRound = null;
  state.lastPhaseKey = null;
  showScreen('home');
}

// Form Submit: Join & Create
formJoin.addEventListener('submit', (e) => {
  e.preventDefault();
  const playerNames = collectHomePlayerNames();
  if (!playerNames) return;
  const code = document.getElementById('join-code').value.trim().toUpperCase();
  if (!code) return;
  connectWebSocket({ type: 'join_room', code, playerNames });
});

formCreate.addEventListener('submit', (e) => {
  e.preventDefault();
  const playerNames = collectHomePlayerNames();
  if (!playerNames) return;
  connectWebSocket({ type: 'create_room', playerNames });
});

// Leave button
elBtnLeave.addEventListener('click', () => {
  sendWs({ type: 'leave_room' });
  clearSession();
  resetToHome();
});

// Lobby Controls
document.getElementById('form-lobby-add-shared').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('lobby-shared-name');
  const playerName = input.value.trim();
  if (!playerName) return;
  sendWs({ type: 'add_shared_player', playerName });
  input.value = '';
});

document.getElementById('btn-copy-link').addEventListener('click', async () => {
  if (!state.room) return;
  const url = `${location.origin}/?room=${state.room.code}`;
  try {
    await navigator.clipboard.writeText(url);
    toast('Invite link copied!');
  } catch {
    toast(`Share code: ${state.room.code}`);
  }
});

document.getElementById('btn-show-qr').addEventListener('click', async () => {
  if (!state.room) return;
  const code = state.room.code;
  document.getElementById('qr-room-code').textContent = code;
  const lanHint = document.getElementById('qr-lan-hint');
  lanHint.classList.add('hidden');

  let shareUrl = `${location.origin}/?room=${code}`;
  try {
    const res = await fetch('/api/network-info');
    if (res.ok) {
      const info = await res.json();
      if (
        (location.hostname === 'localhost' || location.hostname === '127.0.0.1') &&
        info.lanUrls &&
        info.lanUrls.length > 0
      ) {
        shareUrl = `${info.lanUrls[0]}/?room=${code}`;
        lanHint.textContent = 'Using your local Wi-Fi IP so phones on the same Wi-Fi can connect directly.';
        lanHint.classList.remove('hidden');
      }
    }
  } catch {
    // fallback
  }

  document.getElementById('qr-url-text').textContent = shareUrl;
  const wrap = document.getElementById('qr-image-wrap');
  wrap.innerHTML = '<span class="muted small">Loading QR...</span>';
  openModal('modal-qr');

  try {
    const qrRes = await fetch(`/api/qr?url=${encodeURIComponent(shareUrl)}`);
    if (qrRes.ok) {
      wrap.innerHTML = await qrRes.text();
    }
  } catch {
    wrap.innerHTML = '<span class="muted small">Could not load QR</span>';
  }
});

function bindLobbySettingControls() {
  const sendSettings = () => {
    sendWs({
      type: 'update_settings',
      settings: {
        closestBonus: document.getElementById('set-closest-bonus').checked,
        psychicScoring: document.getElementById('set-psychic-scoring').checked,
        allowCustomCards: document.getElementById('set-custom-cards').checked,
        maxSkipsPerRound: Number(document.getElementById('set-max-skips').value),
        targetScore: Number(document.getElementById('set-target-score').value)
      }
    });
  };

  ['set-closest-bonus', 'set-psychic-scoring', 'set-custom-cards', 'set-max-skips', 'set-target-score'].forEach(
    (id) => {
      document.getElementById(id).addEventListener('change', sendSettings);
    }
  );
}
bindLobbySettingControls();

document.getElementById('btn-start-game').addEventListener('click', () => {
  state.activeProfileId = null;
  sendWs({ type: 'start_game' });
});

// Active Game Controls
document.getElementById('btn-switch-profile').addEventListener('click', () => {
  state.activeProfileId = null;
  renderCurrentState();
});

document.getElementById('btn-toggle-peek').addEventListener('click', () => {
  state.psychicPeek = !state.psychicPeek;
  renderCurrentState();
});

document.getElementById('btn-skip-card').addEventListener('click', () => {
  sendWs({ type: 'skip_card', playerId: getViewerId() });
});

document.getElementById('btn-custom-card').addEventListener('click', () => {
  document.getElementById('custom-left').value = '';
  document.getElementById('custom-right').value = '';
  openModal('modal-custom-card');
});

document.getElementById('form-custom-card').addEventListener('submit', (e) => {
  e.preventDefault();
  const left = document.getElementById('custom-left').value.trim();
  const right = document.getElementById('custom-right').value.trim();
  if (!left || !right) return;
  sendWs({ type: 'custom_card', playerId: getViewerId(), left, right });
  closeModal('modal-custom-card');
});

document.getElementById('form-submit-clue').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('input-clue');
  const clue = input.value.trim();
  if (!clue) return;

  const actorId = getViewerId();
  sound.playLock();
  if (state.myPlayerIds.length >= 2) {
    state.activeProfileId = null; // Hide target immediately on shared phone
  }
  sendWs({ type: 'submit_clue', playerId: actorId, clue });
  input.value = '';
});

function nudgeDial(delta) {
  const actorId = getViewerId();
  if (!actorId) return;
  const next = clampDial(state.localGuessValue + delta);
  state.localGuessValue = next;
  document.getElementById('dial-value-text').textContent = String(Math.round(next));
  dial.update({ value: next });
  sound.playDialTick(next);
  scheduleGuessSync(actorId, next);
}

document.getElementById('btn-nudge-left').addEventListener('click', () => nudgeDial(-1));
document.getElementById('btn-nudge-right').addEventListener('click', () => nudgeDial(1));

document.getElementById('btn-lock-guess').addEventListener('click', () => {
  const actorId = getViewerId();
  if (!actorId) return;
  sound.playLock();
  if (state.myPlayerIds.length >= 2) {
    state.activeProfileId = null; // Immediately return to Netflix profile picker
  }
  sendWs({ type: 'lock_guess', playerId: actorId, value: state.localGuessValue });
});

document.getElementById('btn-unlock-guess').addEventListener('click', () => {
  const actorId = getViewerId();
  if (!actorId) return;
  sendWs({ type: 'unlock_guess', playerId: actorId });
});

document.getElementById('btn-force-reveal').addEventListener('click', () => {
  sendWs({ type: 'force_reveal' });
});

document.getElementById('btn-picker-force-reveal').addEventListener('click', () => {
  sendWs({ type: 'force_reveal' });
});

document.getElementById('btn-next-round').addEventListener('click', () => {
  state.psychicPeek = true;
  state.activeProfileId = null;
  sendWs({ type: 'next_round' });
});

document.getElementById('btn-play-again').addEventListener('click', () => {
  state.lastRevealRound = null;
  state.activeProfileId = null;
  sendWs({ type: 'play_again' });
});

document.getElementById('btn-gameover-home').addEventListener('click', () => {
  sendWs({ type: 'leave_room' });
  clearSession();
  resetToHome();
});

document.getElementById('btn-scoreboard').addEventListener('click', () => {
  if (!state.room) return;
  renderScoreList(document.getElementById('modal-score-list'), state.room.players);
  openModal('modal-scoreboard');
});

// Master Render
function renderCurrentState() {
  const room = state.room;
  if (!room) {
    showScreen('home');
    return;
  }

  if (room.status === 'lobby') {
    renderLobby(room);
    showScreen('lobby');
    return;
  }

  if (room.status === 'gameover') {
    renderGameOver(room);
    showScreen('gameover');
    return;
  }

  if (room.status === 'playing' && room.round) {
    renderGame(room);
    showScreen('game');
  }
}

function renderLobby(room) {
  document.getElementById('lobby-code').textContent = room.code;
  document.getElementById('lobby-player-count').textContent = String(room.players.length);

  const mySet = new Set(state.myPlayerIds);
  const amHost = room.players.some((p) => mySet.has(p.id) && p.isHost);

  const ul = document.getElementById('lobby-players');
  ul.innerHTML = '';
  for (const p of room.players) {
    const li = document.createElement('li');
    li.className = 'player-row';

    const left = document.createElement('div');
    left.className = 'player-left';
    const dot = document.createElement('span');
    dot.className = 'player-dot';
    dot.style.background = p.color;
    const name = document.createElement('span');
    name.className = 'player-name';
    const isMine = mySet.has(p.id);
    name.textContent = isMine
      ? state.myPlayerIds.length > 1
        ? `${p.name} (This Phone)`
        : `${p.name} (You)`
      : p.name;
    left.append(dot, name);

    const tags = document.createElement('div');
    tags.className = 'row-gap';
    if (p.isHost) {
      const tag = document.createElement('span');
      tag.className = 'badge-tag host';
      tag.textContent = 'Host';
      tags.appendChild(tag);
    }
    if (!p.connected) {
      const tag = document.createElement('span');
      tag.className = 'badge-tag offline';
      tag.textContent = 'Offline';
      tags.appendChild(tag);
    }
    if (isMine && state.myPlayerIds.length > 1) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'btn btn-ghost btn-xs';
      rmBtn.textContent = '✕';
      rmBtn.setAttribute('aria-label', `Remove ${p.name}`);
      rmBtn.addEventListener('click', () => {
        sendWs({ type: 'remove_shared_player', playerId: p.id });
      });
      tags.appendChild(rmBtn);
    }

    li.append(left, tags);
    ul.appendChild(li);
  }

  document.getElementById('set-closest-bonus').checked = room.settings.closestBonus;
  document.getElementById('set-psychic-scoring').checked = room.settings.psychicScoring;
  document.getElementById('set-custom-cards').checked = room.settings.allowCustomCards;
  document.getElementById('set-max-skips').value = String(room.settings.maxSkipsPerRound);
  document.getElementById('set-target-score').value = String(room.settings.targetScore);

  ['set-closest-bonus', 'set-psychic-scoring', 'set-custom-cards', 'set-max-skips', 'set-target-score'].forEach(
    (id) => {
      document.getElementById(id).disabled = !amHost;
    }
  );

  const startBtn = document.getElementById('btn-start-game');
  const waitMsg = document.getElementById('lobby-wait-msg');
  startBtn.classList.toggle('hidden', !amHost);
  startBtn.disabled = room.players.length < 2;
  startBtn.textContent =
    room.players.length < 2 ? 'Need 2+ Players to Start' : `Start Game (${room.players.length} Players)`;
  waitMsg.classList.toggle('hidden', amHost);
}

function renderNetflixPicker(room, round) {
  const pickerEl = document.getElementById('netflix-picker');
  const grid = document.getElementById('picker-grid');
  const psychic = room.players.find((p) => p.id === round.psychicId);
  const myPlayers = room.players.filter((p) => state.myPlayerIds.includes(p.id));
  const amHostOnPhone = myPlayers.some((p) => p.isHost);
  const amPsychicOnPhone = myPlayers.some((p) => p.id === round.psychicId);

  pickerEl.classList.remove('hidden');

  const cluePreview = document.getElementById('picker-clue-preview');
  if (round.phase === 'clue') {
    document.getElementById('picker-phase-eyebrow').textContent = 'Psychic Turn';
    document.getElementById('picker-title').textContent = amPsychicOnPhone
      ? `${psychic ? psychic.name : 'Psychic'}, grab the phone!`
      : `Waiting for ${psychic ? psychic.name : 'Psychic'}`;
    document.getElementById('picker-subtitle').textContent = amPsychicOnPhone
      ? 'Tap your profile below once nobody else can see your screen.'
      : 'They are choosing a hint word on their phone...';
    cluePreview.classList.add('hidden');
  } else {
    document.getElementById('picker-phase-eyebrow').textContent = 'Secret Guessing';
    document.getElementById('picker-title').textContent = 'Who’s holding the phone?';
    document.getElementById('picker-subtitle').textContent =
      'Tap your profile to set your secret answer without the other person seeing.';
    cluePreview.classList.remove('hidden');
    document.getElementById('picker-clue-author').textContent = `${psychic ? psychic.name : 'Psychic'}’s Hint`;
    document.getElementById('picker-clue-word').textContent = round.clue;
  }

  grid.innerHTML = '';
  for (const p of myPlayers) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'picker-tile';

    const avatar = document.createElement('div');
    avatar.className = 'picker-avatar';
    avatar.style.background = p.color;
    avatar.textContent = p.name.trim().slice(0, 2).toUpperCase();

    const nameEl = document.createElement('div');
    nameEl.className = 'picker-name';
    nameEl.textContent = p.name;

    const status = document.createElement('span');
    status.className = 'picker-status';

    const isPsychic = p.id === round.psychicId;

    if (round.phase === 'clue') {
      if (isPsychic) {
        tile.classList.add('ready');
        status.classList.add('psychic');
        status.textContent = '🔮 Tap to Give Hint';
        tile.addEventListener('click', () => {
          state.activeProfileId = p.id;
          renderCurrentState();
        });
      } else {
        tile.disabled = true;
        status.textContent = 'Waiting for hint';
      }
    } else if (round.phase === 'guess') {
      if (isPsychic) {
        tile.disabled = true;
        status.classList.add('psychic');
        status.textContent = '🔮 Gave Hint';
      } else {
        const st = round.guessStatus[p.id] || { locked: false };
        if (st.locked) {
          tile.classList.add('locked');
          status.classList.add('done');
          status.textContent = '✓ Locked (Tap to edit)';
        } else {
          tile.classList.add('ready');
          status.classList.add('action');
          status.textContent = '🎯 Tap to Answer';
        }
        tile.addEventListener('click', () => {
          state.activeProfileId = p.id;
          renderCurrentState();
        });
      }
    }

    tile.append(avatar, nameEl, status);
    grid.appendChild(tile);
  }

  // Wait box during guess phase
  const waitBox = document.getElementById('picker-wait-box');
  if (round.phase === 'guess') {
    waitBox.classList.remove('hidden');
    renderLockChips(document.getElementById('picker-lock-chips'), room, round);
    document
      .getElementById('btn-picker-force-reveal')
      .classList.toggle('hidden', !(amHostOnPhone || amPsychicOnPhone));
  } else {
    waitBox.classList.add('hidden');
  }
}

function renderLockChips(container, room, round) {
  container.innerHTML = '';
  for (const p of room.players) {
    if (p.id === round.psychicId) continue;
    const st = round.guessStatus[p.id] || { locked: false };
    const chip = document.createElement('span');
    chip.className = `lock-chip${st.locked ? ' locked' : ''}`;
    const dot = document.createElement('span');
    dot.className = 'player-dot';
    dot.style.width = '10px';
    dot.style.height = '10px';
    dot.style.background = p.color;
    const txt = document.createElement('span');
    txt.textContent = `${p.name} ${st.locked ? '✓' : '...'}`;
    chip.append(dot, txt);
    container.appendChild(chip);
  }
}

function renderGame(room) {
  const round = room.round;
  const phaseKey = `${round.roundNumber}:${round.phase}`;
  if (state.lastPhaseKey !== phaseKey) {
    state.lastPhaseKey = phaseKey;
    state.activeProfileId = null;
  }

  const isSharedPhone = state.myPlayerIds.length >= 2;
  const myPlayers = room.players.filter((p) => state.myPlayerIds.includes(p.id));
  const amHostOnPhone = myPlayers.some((p) => p.isHost);
  const amPsychicOnPhone = myPlayers.some((p) => p.id === round.psychicId);
  const psychic = room.players.find((p) => p.id === round.psychicId);

  if (state.activeProfileId && !state.myPlayerIds.includes(state.activeProfileId)) {
    state.activeProfileId = null;
  }

  const viewerId = isSharedPhone ? state.activeProfileId : state.myPlayerIds[0];
  const viewer = room.players.find((p) => p.id === viewerId) || myPlayers[0] || room.players[0];
  const amPsychic = Boolean(viewerId && round.psychicId === viewerId);

  document.getElementById('game-round-num').textContent = String(round.roundNumber);
  const topScore = myPlayers.length > 0 ? Math.max(...myPlayers.map((p) => p.score)) : 0;
  document.getElementById('my-score-pill').textContent = String(
    viewerId && viewer ? viewer.score : topScore
  );

  const roleBanner = document.getElementById('game-role-banner');
  roleBanner.classList.toggle('psychic', amPsychic);
  if (round.phase === 'reveal') {
    roleBanner.textContent = `Psychic: ${psychic ? psychic.name : '?'}`;
  } else if (amPsychic) {
    roleBanner.textContent = '🔮 You are Psychic';
  } else {
    roleBanner.textContent = `🔮 ${psychic ? psychic.name : 'Psychic'}’s Clue`;
  }

  const pickerEl = document.getElementById('netflix-picker');
  const stageEl = document.getElementById('game-stage');
  const profileBar = document.getElementById('active-profile-bar');

  // Show Netflix Profile Picker when sharing a phone during hidden phases (clue/guess)
  if (isSharedPhone && round.phase !== 'reveal' && !state.activeProfileId) {
    profileBar.classList.add('hidden');
    stageEl.classList.add('hidden');
    renderNetflixPicker(room, round);
    return;
  }

  pickerEl.classList.add('hidden');
  stageEl.classList.remove('hidden');

  if (isSharedPhone && round.phase !== 'reveal' && viewer) {
    profileBar.classList.remove('hidden');
    document.getElementById('active-profile-dot').style.background = viewer.color;
    document.getElementById('active-profile-name').textContent = viewer.name;
  } else {
    profileBar.classList.add('hidden');
  }

  // Spectrum Card
  document.getElementById('card-left').textContent = round.card.left;
  document.getElementById('card-right').textContent = round.card.right;
  document.getElementById('card-category').textContent = round.card.category || 'Card';

  // Clue Display
  const clueBox = document.getElementById('clue-display-box');
  if (round.phase === 'clue') {
    clueBox.classList.add('hidden');
  } else {
    clueBox.classList.remove('hidden');
    document.getElementById('clue-author-label').textContent = `${psychic ? psychic.name : 'Psychic'}’s Hint`;
    document.getElementById('clue-display-text').textContent = round.clue;
  }

  // Panels visibility
  const panelPsychic = document.getElementById('panel-psychic-clue');
  const panelGuesser = document.getElementById('panel-guesser-action');
  const panelLockStatus = document.getElementById('panel-lock-status');
  const panelReveal = document.getElementById('panel-reveal');
  const dialControls = document.getElementById('dial-controls');

  panelPsychic.classList.add('hidden');
  panelGuesser.classList.add('hidden');
  panelLockStatus.classList.add('hidden');
  panelReveal.classList.add('hidden');
  dialControls.classList.add('hidden');

  // PHASE 1: CLUE
  if (round.phase === 'clue') {
    if (amPsychic) {
      panelPsychic.classList.remove('hidden');
      const skipsLeft = Math.max(0, room.settings.maxSkipsPerRound - round.skipsUsed);
      document.getElementById('skips-left').textContent = String(skipsLeft);
      document.getElementById('btn-skip-card').disabled = skipsLeft <= 0;
      document
        .getElementById('btn-custom-card')
        .classList.toggle('hidden', !room.settings.allowCustomCards);
      document.getElementById('btn-toggle-peek').textContent = state.psychicPeek
        ? '🙈 Hide Target'
        : '👁️ Peek Target';

      dial.update({
        target: round.target,
        showTarget: state.psychicPeek,
        interactive: false,
        showMyNeedle: false,
        revealNeedles: []
      });
    } else {
      panelLockStatus.classList.remove('hidden');
      document.getElementById('btn-force-reveal').classList.add('hidden');
      document.getElementById('lock-chips').innerHTML = `<span class="muted small">${
        psychic ? psychic.name : 'Psychic'
      } is picking a hint word...</span>`;
      dial.update({
        target: null,
        showTarget: false,
        interactive: false,
        showMyNeedle: false,
        revealNeedles: []
      });
    }
    return;
  }

  // PHASE 2: GUESS
  if (round.phase === 'guess') {
    const myGuess =
      (round.myGuesses && viewerId && round.myGuesses[viewerId]) || round.myGuess;
    const isLocked = Boolean(myGuess && myGuess.locked);

    if (!amPsychic) {
      state.localGuessValue =
        myGuess && typeof myGuess.value === 'number' ? myGuess.value : 50;

      document.getElementById('dial-value-text').textContent = String(
        Math.round(state.localGuessValue)
      );

      dialControls.classList.toggle('hidden', isLocked);
      panelGuesser.classList.remove('hidden');
      document.getElementById('btn-lock-guess').classList.toggle('hidden', isLocked);
      document.getElementById('btn-unlock-guess').classList.toggle('hidden', !isLocked);

      document.getElementById('guesser-instruction').textContent = isLocked
        ? 'Waiting for everyone else to lock in their needles...'
        : `${viewer ? viewer.name : 'Your'} turn: drag the needle to where the hint lands!`;

      dial.update({
        target: null,
        showTarget: false,
        interactive: !isLocked,
        myColor: viewer ? viewer.color : '#ff5e7e',
        value: state.localGuessValue,
        showMyNeedle: true,
        revealNeedles: []
      });
    } else {
      dial.update({
        target: round.target,
        showTarget: round.target !== null,
        interactive: false,
        showMyNeedle: false,
        revealNeedles: []
      });
    }

    panelLockStatus.classList.remove('hidden');
    renderLockChips(document.getElementById('lock-chips'), room, round);
    document
      .getElementById('btn-force-reveal')
      .classList.toggle('hidden', !(amHostOnPhone || amPsychicOnPhone));
    return;
  }

  // PHASE 3: REVEAL
  if (round.phase === 'reveal' && round.revealData) {
    if (state.lastRevealRound !== round.roundNumber) {
      state.lastRevealRound = round.roundNumber;
      sound.playReveal();
    }

    const reveal = round.revealData;
    const needles = reveal.results.map((r) => {
      const p = room.players.find((pl) => pl.id === r.playerId);
      return {
        playerId: r.playerId,
        name: p ? p.name : '?',
        color: p ? p.color : '#ffffff',
        value: r.value,
        isClosest: r.isClosest
      };
    });

    dial.update({
      target: reveal.target,
      showTarget: true,
      interactive: false,
      showMyNeedle: false,
      revealNeedles: needles
    });

    panelReveal.classList.remove('hidden');
    document.getElementById('reveal-target-badge').textContent = `Target: ${Math.round(reveal.target)}`;

    const closestWinners = reveal.results.filter((r) => r.isClosest);
    if (closestWinners.length === 1) {
      const w = room.players.find((pl) => pl.id === closestWinners[0].playerId);
      document.getElementById('reveal-headline').textContent = `👑 ${w ? w.name : 'Winner'} was closest!`;
    } else if (closestWinners.length > 1) {
      document.getElementById('reveal-headline').textContent = '👑 Tied for Closest!';
    } else {
      document.getElementById('reveal-headline').textContent = 'Round Results';
    }

    const list = document.getElementById('reveal-results-list');
    list.innerHTML = '';
    for (const r of reveal.results) {
      const p = room.players.find((pl) => pl.id === r.playerId);
      const li = document.createElement('li');
      li.className = `reveal-item${r.isClosest ? ' closest' : ''}`;

      const left = document.createElement('div');
      left.className = 'player-left';
      const dot = document.createElement('span');
      dot.className = 'player-dot';
      dot.style.background = p ? p.color : '#fff';

      const info = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'player-name';
      title.textContent = `${r.isClosest ? '👑 ' : ''}${p ? p.name : 'Player'}`;
      const sub = document.createElement('div');
      sub.className = 'muted tiny';
      const zoneLabel =
        r.zone === 'bullseye'
          ? 'Bullseye (4)'
          : r.zone === 'inner'
            ? 'Inner (3)'
            : r.zone === 'outer'
              ? 'Outer (2)'
              : 'Miss (0)';
      sub.textContent = `Guessed ${Math.round(r.value)} · Off by ${r.distance} · ${zoneLabel}`;
      info.append(title, sub);
      left.append(dot, info);

      const pts = document.createElement('div');
      pts.className = 'reveal-pts';
      pts.textContent = `+${r.totalPoints} pt${r.totalPoints === 1 ? '' : 's'}`;

      li.append(left, pts);
      list.appendChild(li);
    }

    const psychicRow = document.getElementById('reveal-psychic-row');
    psychicRow.innerHTML = `<span>🔮 Psychic (${psychic ? psychic.name : '?'})</span><strong>+${
      reveal.psychicPoints
    } pts</strong>`;

    const canAdvance = amHostOnPhone || amPsychicOnPhone;
    document.getElementById('btn-next-round').classList.toggle('hidden', !canAdvance);
    document.getElementById('reveal-wait-msg').classList.toggle('hidden', canAdvance);
  }
}

function renderGameOver(room) {
  const sorted = [...room.players].sort((a, b) => b.score - a.score);
  const winners = sorted.filter((p) => room.winners.includes(p.id));
  const title =
    winners.length > 1
      ? `${winners.map((w) => w.name).join(' & ')} Win!`
      : `${winners[0] ? winners[0].name : sorted[0].name} Wins!`;

  document.getElementById('gameover-winner-title').textContent = title;
  renderScoreList(document.getElementById('gameover-leaderboard'), sorted);

  const mySet = new Set(state.myPlayerIds);
  const canRestart = room.players.some((p) => mySet.has(p.id) && p.isHost);
  document.getElementById('btn-play-again').classList.toggle('hidden', !canRestart);
}

function renderScoreList(ul, players) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  ul.innerHTML = '';
  sorted.forEach((p, idx) => {
    const li = document.createElement('li');
    li.className = `reveal-item${idx === 0 ? ' closest' : ''}`;
    const left = document.createElement('div');
    left.className = 'player-left';
    const dot = document.createElement('span');
    dot.className = 'player-dot';
    dot.style.background = p.color;
    const name = document.createElement('span');
    name.className = 'player-name';
    name.textContent = `${idx === 0 ? '🏆 ' : `${idx + 1}. `}${p.name}`;
    left.append(dot, name);

    const pts = document.createElement('div');
    pts.className = 'reveal-pts';
    pts.textContent = `${p.score} pts`;
    li.append(left, pts);
    ul.appendChild(li);
  });
}

// Startup: prefill name, check ?room=CODE, or restore session
(function init() {
  const savedName = localStorage.getItem('wl_last_name') || '';
  if (savedName) {
    document.getElementById('solo-name').value = savedName;
    state.sharedHomeNames[0] = savedName;
  }

  const params = new URLSearchParams(location.search);
  const roomParam = params.get('room');
  if (roomParam) {
    document.getElementById('join-code').value = roomParam.toUpperCase().slice(0, 6);
    tabJoin.click();
    return;
  }

  const rawSession = sessionStorage.getItem(STORAGE_KEY);
  if (rawSession) {
    try {
      const sess = JSON.parse(rawSession);
      const tokens = Array.isArray(sess.reconnectTokens)
        ? sess.reconnectTokens
        : sess.reconnectToken
          ? [sess.reconnectToken]
          : [];
      if (sess.code && tokens.length > 0) {
        connectWebSocket({
          type: 'join_room',
          code: sess.code,
          reconnectTokens: tokens
        });
      }
    } catch {
      clearSession();
    }
  }
})();
