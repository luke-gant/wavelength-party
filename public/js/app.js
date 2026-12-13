import { clampDial, PLAYER_COLORS } from '/shared/gameLogic.js';
import { WavelengthDial } from './dial.js';
import { PassAndPlayEngine } from './passAndPlay.js';
import { sound } from './sound.js';

const STORAGE_KEY = 'wl_mp_session';

const state = {
  mode: null, // null | 'multiplayer' | 'passplay'
  ws: null,
  playerId: null,
  reconnectToken: null,
  room: null,
  psychicPeek: true,
  lastRevealRound: null,
  localGuessValue: 50,
  guessSendTimer: null,
  localSetupPlayers: ['Player 1', 'Player 2']
};

const passPlay = new PassAndPlayEngine();

// DOM references
const screens = {
  home: document.getElementById('screen-home'),
  passplaySetup: document.getElementById('screen-passplay-setup'),
  lobby: document.getElementById('screen-lobby'),
  game: document.getElementById('screen-game'),
  gameover: document.getElementById('screen-gameover')
};

const elModePill = document.getElementById('mode-pill');
const elBtnLeave = document.getElementById('btn-leave');
const elBtnSound = document.getElementById('btn-sound');

// Dial instance
const dial = new WavelengthDial(document.getElementById('dial-container'), {
  onChange: (val) => {
    state.localGuessValue = val;
    document.getElementById('dial-value-text').textContent = String(Math.round(val));
    if (state.mode === 'multiplayer') {
      scheduleGuessSync(val);
    } else if (state.mode === 'passplay') {
      passPlay.updateCurrentGuess(val);
    }
  }
});

function showScreen(key) {
  for (const [k, node] of Object.entries(screens)) {
    node.classList.toggle('active', k === key);
  }
  const inGameOrLobby = key === 'lobby' || key === 'game' || key === 'gameover';
  elBtnLeave.classList.toggle('hidden', !inGameOrLobby);
  if (state.mode === 'multiplayer' && state.room) {
    elModePill.textContent = `Room ${state.room.code}`;
    elModePill.classList.remove('hidden');
  } else if (state.mode === 'passplay') {
    elModePill.textContent = 'Pass & Play';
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

// Home Tabs
const tabJoin = document.getElementById('tab-join');
const tabCreate = document.getElementById('tab-create');
const formJoin = document.getElementById('form-join');
const formCreate = document.getElementById('form-create');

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
      state.mode = 'multiplayer';
      state.playerId = msg.playerId;
      state.reconnectToken = msg.reconnectToken;
      state.room = msg.room;
      saveSession();
      renderCurrentState();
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
    if (state.mode === 'multiplayer' && state.room) {
      toast('Connection lost. Reconnecting...');
      setTimeout(() => {
        if (state.mode === 'multiplayer' && state.room && state.reconnectToken) {
          connectWebSocket({
            type: 'join_room',
            code: state.room.code,
            reconnectToken: state.reconnectToken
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

function scheduleGuessSync(value) {
  clearTimeout(state.guessSendTimer);
  state.guessSendTimer = setTimeout(() => {
    sendWs({ type: 'update_guess', value });
  }, 90);
}

function saveSession() {
  if (!state.room || !state.reconnectToken) return;
  sessionStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      code: state.room.code,
      playerId: state.playerId,
      reconnectToken: state.reconnectToken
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
  state.mode = null;
  state.playerId = null;
  state.reconnectToken = null;
  state.room = null;
  state.lastRevealRound = null;
  passPlay.reset();
  showScreen('home');
}

// Form Submit: Join & Create
formJoin.addEventListener('submit', (e) => {
  e.preventDefault();
  const playerName = document.getElementById('join-name').value.trim();
  const code = document.getElementById('join-code').value.trim().toUpperCase();
  if (!playerName || !code) return;
  localStorage.setItem('wl_last_name', playerName);
  connectWebSocket({ type: 'join_room', code, playerName });
});

formCreate.addEventListener('submit', (e) => {
  e.preventDefault();
  const playerName = document.getElementById('create-name').value.trim();
  if (!playerName) return;
  localStorage.setItem('wl_last_name', playerName);
  connectWebSocket({ type: 'create_room', playerName });
});

// Leave button
elBtnLeave.addEventListener('click', () => {
  if (state.mode === 'multiplayer') {
    sendWs({ type: 'leave_room' });
    clearSession();
  }
  resetToHome();
});

// Pass & Play Setup
document.getElementById('btn-open-passplay').addEventListener('click', () => {
  renderLocalSetupPlayers();
  showScreen('passplaySetup');
});

document.getElementById('btn-pp-back').addEventListener('click', () => showScreen('home'));

document.getElementById('form-add-local-player').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('local-player-name');
  const name = input.value.trim().slice(0, 20);
  if (!name) return;
  if (state.localSetupPlayers.length >= 10) {
    toast('Max 10 players allowed.', true);
    return;
  }
  state.localSetupPlayers.push(name);
  input.value = '';
  renderLocalSetupPlayers();
});

function renderLocalSetupPlayers() {
  const ul = document.getElementById('local-players-list');
  ul.innerHTML = '';
  state.localSetupPlayers.forEach((name, idx) => {
    const li = document.createElement('li');
    li.className = 'player-row';
    const left = document.createElement('div');
    left.className = 'player-left';
    const dot = document.createElement('span');
    dot.className = 'player-dot';
    dot.style.background = PLAYER_COLORS[idx % PLAYER_COLORS.length];
    const span = document.createElement('span');
    span.className = 'player-name';
    span.textContent = name;
    left.append(dot, span);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-ghost btn-xs';
    removeBtn.textContent = 'Remove';
    removeBtn.disabled = state.localSetupPlayers.length <= 2;
    removeBtn.addEventListener('click', () => {
      state.localSetupPlayers.splice(idx, 1);
      renderLocalSetupPlayers();
    });

    li.append(left, removeBtn);
    ul.appendChild(li);
  });
}

document.getElementById('btn-pp-start').addEventListener('click', () => {
  try {
    const settings = {
      closestBonus: document.getElementById('pp-closest-bonus').checked,
      psychicScoring: document.getElementById('pp-psychic-scoring').checked,
      targetScore: Number(document.getElementById('pp-target-score').value)
    };
    passPlay.startGame({
      playerNames: state.localSetupPlayers,
      settings
    });
    state.mode = 'passplay';
    state.lastRevealRound = null;
    syncPassPlayView();
  } catch (err) {
    toast(err.message, true);
  }
});

function syncPassPlayView() {
  const view = passPlay.toRoomView();
  state.room = view;
  state.playerId = view.viewerId;
  renderCurrentState();
}

// Lobby Controls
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
    // fallback to location.origin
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
    if (state.mode !== 'multiplayer') return;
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
  sendWs({ type: 'start_game' });
});

// Active Game Controls
document.getElementById('btn-privacy-ready').addEventListener('click', () => {
  if (state.mode === 'passplay') {
    passPlay.dismissPrivacyGate();
    syncPassPlayView();
  }
});

document.getElementById('btn-toggle-peek').addEventListener('click', () => {
  state.psychicPeek = !state.psychicPeek;
  renderCurrentState();
});

document.getElementById('btn-skip-card').addEventListener('click', () => {
  if (state.mode === 'multiplayer') {
    sendWs({ type: 'skip_card' });
  } else if (state.mode === 'passplay') {
    try {
      passPlay.skipCard();
      syncPassPlayView();
    } catch (err) {
      toast(err.message, true);
    }
  }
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

  if (state.mode === 'multiplayer') {
    sendWs({ type: 'custom_card', left, right });
  } else if (state.mode === 'passplay') {
    passPlay.setCustomCard({ left, right });
    syncPassPlayView();
  }
  closeModal('modal-custom-card');
});

document.getElementById('form-submit-clue').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('input-clue');
  const clue = input.value.trim();
  if (!clue) return;

  sound.playLock();
  if (state.mode === 'multiplayer') {
    sendWs({ type: 'submit_clue', clue });
  } else if (state.mode === 'passplay') {
    passPlay.submitClue(clue);
    syncPassPlayView();
  }
  input.value = '';
});

function nudgeDial(delta) {
  const next = clampDial(state.localGuessValue + delta);
  state.localGuessValue = next;
  document.getElementById('dial-value-text').textContent = String(Math.round(next));
  dial.update({ value: next });
  sound.playDialTick(next);
  if (state.mode === 'multiplayer') {
    scheduleGuessSync(next);
  } else if (state.mode === 'passplay') {
    passPlay.updateCurrentGuess(next);
  }
}

document.getElementById('btn-nudge-left').addEventListener('click', () => nudgeDial(-1));
document.getElementById('btn-nudge-right').addEventListener('click', () => nudgeDial(1));

document.getElementById('btn-lock-guess').addEventListener('click', () => {
  sound.playLock();
  if (state.mode === 'multiplayer') {
    sendWs({ type: 'lock_guess', value: state.localGuessValue });
  } else if (state.mode === 'passplay') {
    passPlay.lockCurrentGuess(state.localGuessValue);
    syncPassPlayView();
  }
});

document.getElementById('btn-unlock-guess').addEventListener('click', () => {
  if (state.mode === 'multiplayer') {
    sendWs({ type: 'unlock_guess' });
  }
});

document.getElementById('btn-force-reveal').addEventListener('click', () => {
  if (state.mode === 'multiplayer') {
    sendWs({ type: 'force_reveal' });
  }
});

document.getElementById('btn-next-round').addEventListener('click', () => {
  state.psychicPeek = true;
  if (state.mode === 'multiplayer') {
    sendWs({ type: 'next_round' });
  } else if (state.mode === 'passplay') {
    passPlay.nextRound();
    syncPassPlayView();
  }
});

document.getElementById('btn-play-again').addEventListener('click', () => {
  state.lastRevealRound = null;
  if (state.mode === 'multiplayer') {
    sendWs({ type: 'play_again' });
  } else if (state.mode === 'passplay') {
    passPlay.playAgain();
    syncPassPlayView();
  }
});

document.getElementById('btn-gameover-home').addEventListener('click', () => {
  if (state.mode === 'multiplayer') {
    sendWs({ type: 'leave_room' });
    clearSession();
  }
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

  const me = room.players.find((p) => p.id === state.playerId);
  const amHost = Boolean(me && me.isHost);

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
    name.textContent = p.id === state.playerId ? `${p.name} (You)` : p.name;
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

    li.append(left, tags);
    ul.appendChild(li);
  }

  // Sync settings UI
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

function renderGame(room) {
  const round = room.round;
  const me = room.players.find((p) => p.id === state.playerId) || room.players[0];
  const psychic = room.players.find((p) => p.id === round.psychicId);
  const amPsychic = round.psychicId === state.playerId;
  const amHost = Boolean(me && me.isHost);

  document.getElementById('game-round-num').textContent = String(round.roundNumber);
  document.getElementById('my-score-pill').textContent = String(me ? me.score : 0);

  const roleBanner = document.getElementById('game-role-banner');
  roleBanner.classList.toggle('psychic', amPsychic);
  if (round.phase === 'reveal') {
    roleBanner.textContent = `Psychic: ${psychic ? psychic.name : '?'}`;
  } else if (amPsychic) {
    roleBanner.textContent = '🔮 You are Psychic';
  } else {
    roleBanner.textContent = `🔮 ${psychic ? psychic.name : 'Psychic'}’s Clue`;
  }

  // Pass-and-Play privacy gate
  const gate = document.getElementById('privacy-gate');
  const stage = document.getElementById('game-stage');
  if (room.privacyGate && room.privacyGate.active) {
    document.getElementById('privacy-title').textContent = room.privacyGate.title;
    document.getElementById('privacy-desc').textContent = room.privacyGate.desc;
    gate.classList.remove('hidden');
    stage.classList.add('hidden');
    return;
  }
  gate.classList.add('hidden');
  stage.classList.remove('hidden');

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
    const myGuess = round.myGuess;
    const isLocked = Boolean(myGuess && myGuess.locked);

    if (!amPsychic) {
      if (myGuess && typeof myGuess.value === 'number') {
        state.localGuessValue = myGuess.value;
      } else {
        state.localGuessValue = 50;
      }

      document.getElementById('dial-value-text').textContent = String(
        Math.round(state.localGuessValue)
      );

      dialControls.classList.toggle('hidden', isLocked);
      panelGuesser.classList.remove('hidden');
      document.getElementById('btn-lock-guess').classList.toggle('hidden', isLocked);

      const unlockBtn = document.getElementById('btn-unlock-guess');
      // In Pass-and-Play we move right to the next person on lock, so unlock isn't shown
      unlockBtn.classList.toggle('hidden', !isLocked || state.mode === 'passplay');
      document.getElementById('guesser-instruction').textContent = isLocked
        ? 'Waiting for everyone else to lock in their needles...'
        : `${me ? me.name : 'Your'} turn: drag the needle to where the hint lands!`;

      dial.update({
        target: null,
        showTarget: false,
        interactive: !isLocked,
        myColor: me ? me.color : '#ff5e7e',
        value: state.localGuessValue,
        showMyNeedle: true,
        revealNeedles: []
      });
    } else {
      dial.update({
        target: round.target,
        showTarget: true,
        interactive: false,
        showMyNeedle: false,
        revealNeedles: []
      });
    }

    // Lock status strip (multiplayer)
    if (state.mode === 'multiplayer') {
      panelLockStatus.classList.remove('hidden');
      const chipsWrap = document.getElementById('lock-chips');
      chipsWrap.innerHTML = '';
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
        chipsWrap.appendChild(chip);
      }

      const forceBtn = document.getElementById('btn-force-reveal');
      forceBtn.classList.toggle('hidden', !(amHost || amPsychic));
    }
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

    const canAdvance = state.mode === 'passplay' || amHost || amPsychic;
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

  const me = room.players.find((p) => p.id === state.playerId);
  const canRestart = state.mode === 'passplay' || (me && me.isHost);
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
    document.getElementById('join-name').value = savedName;
    document.getElementById('create-name').value = savedName;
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
      if (sess.code && sess.reconnectToken) {
        state.mode = 'multiplayer';
        connectWebSocket({
          type: 'join_room',
          code: sess.code,
          reconnectToken: sess.reconnectToken
        });
      }
    } catch {
      clearSession();
    }
  }
})();
