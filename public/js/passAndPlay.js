import {
  PLAYER_COLORS,
  DEFAULT_SETTINGS,
  clampDial,
  createRoundState,
  scoreRound,
  findGameWinners
} from '/shared/gameLogic.js';
import { drawRandomCard } from '/shared/cards.js';

export class PassAndPlayEngine {
  constructor() {
    this.reset();
  }

  reset() {
    this.players = [];
    this.settings = { ...DEFAULT_SETTINGS };
    this.usedCardIds = new Set();
    this.psychicIndex = 0;
    this.status = 'setup'; // 'setup' | 'playing' | 'gameover'
    this.round = null;
    this.guesserQueue = [];
    this.activeGuesserIdx = 0;
    this.privacyGate = null;
    this.winners = [];
  }

  startGame({ playerNames, settings }) {
    const cleanNames = playerNames
      .map((n) => String(n || '').trim().slice(0, 20))
      .filter(Boolean);

    if (cleanNames.length < 2) {
      throw new Error('Add at least 2 players to start.');
    }

    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.players = cleanNames.map((name, i) => ({
      id: `local_${i + 1}`,
      name,
      color: PLAYER_COLORS[i % PLAYER_COLORS.length],
      score: 0,
      isHost: i === 0,
      connected: true
    }));

    this.usedCardIds = new Set();
    this.psychicIndex = 0;
    this.status = 'playing';
    this.winners = [];
    this._startRound(1);
  }

  _startRound(roundNumber) {
    const psychic = this.players[this.psychicIndex % this.players.length];
    this.round = createRoundState({
      roundNumber,
      psychicId: psychic.id,
      usedCardIds: this.usedCardIds
    });

    this.guesserQueue = this.players
      .filter((p) => p.id !== psychic.id)
      .map((p) => p.id);
    this.activeGuesserIdx = 0;

    this.privacyGate = {
      active: true,
      playerId: psychic.id,
      title: `Pass phone to ${psychic.name}`,
      desc: 'You are the Psychic! Tap below once nobody else can see the screen.'
    };
  }

  dismissPrivacyGate() {
    if (this.privacyGate) {
      this.privacyGate = null;
    }
  }

  skipCard() {
    if (!this.round || this.round.phase !== 'clue') return;
    if (this.round.skipsUsed >= this.settings.maxSkipsPerRound) {
      throw new Error('No card skips remaining this round.');
    }
    const nextCard = drawRandomCard(this.usedCardIds);
    this.usedCardIds.add(nextCard.id);
    this.round.card = nextCard;
    this.round.skipsUsed += 1;
  }

  setCustomCard({ left, right }) {
    if (!this.round || this.round.phase !== 'clue') return;
    const cleanLeft = String(left || '').trim().slice(0, 32);
    const cleanRight = String(right || '').trim().slice(0, 32);
    if (!cleanLeft || !cleanRight) {
      throw new Error('Both left and right sides are required.');
    }
    this.round.card = {
      id: `custom_${Date.now()}`,
      left: cleanLeft,
      right: cleanRight,
      category: 'Custom'
    };
  }

  submitClue(clueText) {
    if (!this.round || this.round.phase !== 'clue') return;
    const clean = String(clueText || '').trim().slice(0, 60);
    if (!clean) {
      throw new Error('Enter a hint word or phrase first.');
    }
    this.round.clue = clean;
    this.round.phase = 'guess';
    this.round.guesses = {};
    for (const pid of this.guesserQueue) {
      this.round.guesses[pid] = { value: 50, locked: false };
    }
    this.activeGuesserIdx = 0;
    this._promptCurrentGuesser();
  }

  _promptCurrentGuesser() {
    const pid = this.guesserQueue[this.activeGuesserIdx];
    const player = this.players.find((p) => p.id === pid);
    this.privacyGate = {
      active: true,
      playerId: pid,
      title: `Pass phone to ${player.name}`,
      desc: 'Everyone else look away! Tap below to aim your secret needle.'
    };
  }

  updateCurrentGuess(value) {
    if (!this.round || this.round.phase !== 'guess') return;
    const pid = this.guesserQueue[this.activeGuesserIdx];
    this.round.guesses[pid] = {
      value: clampDial(value),
      locked: false
    };
  }

  lockCurrentGuess(value) {
    if (!this.round || this.round.phase !== 'guess') return;
    const pid = this.guesserQueue[this.activeGuesserIdx];
    const prev = this.round.guesses[pid];
    this.round.guesses[pid] = {
      value: value !== undefined ? clampDial(value) : prev ? prev.value : 50,
      locked: true
    };

    if (this.activeGuesserIdx + 1 < this.guesserQueue.length) {
      this.activeGuesserIdx += 1;
      this._promptCurrentGuesser();
    } else {
      this._revealRound();
    }
  }

  _revealRound() {
    this.privacyGate = null;
    const guessList = this.guesserQueue.map((pid) => ({
      playerId: pid,
      value: this.round.guesses[pid].value
    }));

    const revealData = scoreRound({
      target: this.round.target,
      guesses: guessList,
      psychicId: this.round.psychicId,
      settings: this.settings
    });

    for (const res of revealData.results) {
      const p = this.players.find((pl) => pl.id === res.playerId);
      if (p) p.score += res.totalPoints;
    }
    const psychic = this.players.find((pl) => pl.id === this.round.psychicId);
    if (psychic) psychic.score += revealData.psychicPoints;

    this.round.phase = 'reveal';
    this.round.revealData = revealData;
  }

  nextRound() {
    if (!this.round || this.round.phase !== 'reveal') return;
    const winners = findGameWinners(this.players, this.settings.targetScore);
    if (winners.length > 0) {
      this.status = 'gameover';
      this.winners = winners.map((w) => w.id);
      return;
    }
    this.psychicIndex = (this.psychicIndex + 1) % this.players.length;
    this._startRound(this.round.roundNumber + 1);
  }

  playAgain() {
    const names = this.players.map((p) => p.name);
    this.startGame({ playerNames: names, settings: this.settings });
  }

  getActiveViewerId() {
    if (!this.round) return this.players[0]?.id || null;
    if (this.round.phase === 'clue') return this.round.psychicId;
    if (this.round.phase === 'guess') return this.guesserQueue[this.activeGuesserIdx];
    return this.players[0]?.id || null;
  }

  toRoomView() {
    const viewerId = this.getActiveViewerId();
    const guessStatus = {};
    if (this.round) {
      for (const pid of this.guesserQueue) {
        const g = this.round.guesses[pid];
        guessStatus[pid] = { locked: Boolean(g && g.locked) };
      }
    }

    return {
      code: 'LOCAL',
      status: this.status,
      settings: this.settings,
      players: this.players,
      winners: this.winners,
      privacyGate: this.privacyGate,
      viewerId,
      round: this.round
        ? {
            roundNumber: this.round.roundNumber,
            phase: this.round.phase,
            psychicId: this.round.psychicId,
            card: this.round.card,
            skipsUsed: this.round.skipsUsed,
            clue: this.round.clue,
            target:
              this.round.phase === 'clue' || this.round.phase === 'reveal'
                ? this.round.target
                : null,
            myGuess: this.round.guesses[viewerId] || null,
            guessStatus,
            revealData: this.round.phase === 'reveal' ? this.round.revealData : null
          }
        : null
    };
  }
}
