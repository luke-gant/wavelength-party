import { drawRandomCard } from './cards.js';

export const PLAYER_COLORS = [
  '#FF5E7E', // Coral Pink
  '#38BDF8', // Sky Blue
  '#FBBF24', // Amber Gold
  '#34D399', // Mint Emerald
  '#A78BFA', // Violet
  '#FB923C', // Tangerine
  '#2DD4BF', // Teal
  '#F472B6', // Rose
  '#60A5FA', // Cobalt
  '#A3E635'  // Lime
];

export const ZONE_RADII = {
  bullseye: 4.5, // 4 pts
  inner: 11.5,   // 3 pts
  outer: 19.5    // 2 pts
};

export const DEFAULT_SETTINGS = {
  closestBonus: true,
  psychicScoring: true,
  maxSkipsPerRound: 2,
  targetScore: 20, // 0 = endless / free play
  allowCustomCards: true
};

/**
 * Clamp a dial value to [0, 100].
 */
export function clampDial(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 50;
  return Math.max(0, Math.min(100, Math.round(num * 10) / 10));
}

/**
 * Generate a random secret target position on the 0..100 spectrum.
 * Kept within [8, 92] so the target zone remains visibly legible inside the semicircle.
 */
export function generateTargetPosition(rng = Math.random) {
  return Math.round((8 + rng() * 84) * 10) / 10;
}

/**
 * Compute zone points and distance for a single guess against a target.
 */
export function scoreGuess(target, guess) {
  const cleanTarget = clampDial(target);
  const cleanGuess = clampDial(guess);
  const distance = Math.round(Math.abs(cleanTarget - cleanGuess) * 10) / 10;

  if (distance <= ZONE_RADII.bullseye) {
    return { zone: 'bullseye', zonePoints: 4, distance };
  }
  if (distance <= ZONE_RADII.inner) {
    return { zone: 'inner', zonePoints: 3, distance };
  }
  if (distance <= ZONE_RADII.outer) {
    return { zone: 'outer', zonePoints: 2, distance };
  }
  return { zone: 'miss', zonePoints: 0, distance };
}

/**
 * Score an entire round across all submitted guesses.
 * @param {Object} params
 * @param {number} params.target - Target dial value (0..100)
 * @param {Array<{playerId: string, value: number}>} params.guesses - Guesser submissions
 * @param {string} params.psychicId - Current psychic playerId
 * @param {Object} [params.settings] - Scoring settings
 */
export function scoreRound({ target, guesses, psychicId, settings = DEFAULT_SETTINGS }) {
  const mergedSettings = { ...DEFAULT_SETTINGS, ...settings };
  const evaluated = guesses.map((g) => {
    const res = scoreGuess(target, g.value);
    return {
      playerId: g.playerId,
      value: clampDial(g.value),
      distance: res.distance,
      zone: res.zone,
      zonePoints: res.zonePoints,
      closestBonus: 0,
      totalPoints: res.zonePoints,
      isClosest: false
    };
  });

  if (evaluated.length > 0) {
    const minDist = Math.min(...evaluated.map((e) => e.distance));
    // Within 0.05 tolerance for floating point equality
    const closestEntries = evaluated.filter((e) => Math.abs(e.distance - minDist) < 0.05);
    for (const entry of closestEntries) {
      entry.isClosest = true;
      if (mergedSettings.closestBonus && evaluated.length >= 2) {
        entry.closestBonus = 1;
        entry.totalPoints += 1;
      }
    }
  }

  // Sort results from closest to farthest
  evaluated.sort((a, b) => a.distance - b.distance);

  let psychicPoints = 0;
  if (mergedSettings.psychicScoring && evaluated.length > 0) {
    const avgZone =
      evaluated.reduce((sum, e) => sum + e.zonePoints, 0) / evaluated.length;
    psychicPoints = Math.round(avgZone);
  }

  return {
    target: clampDial(target),
    psychicId,
    psychicPoints,
    results: evaluated
  };
}

/**
 * Create a fresh initial round object for a room or pass-and-play session.
 */
export function createRoundState({
  roundNumber,
  psychicId,
  usedCardIds = new Set(),
  rng = Math.random
}) {
  const card = drawRandomCard(usedCardIds);
  usedCardIds.add(card.id);
  return {
    roundNumber,
    phase: 'clue', // 'clue' | 'guess' | 'reveal'
    psychicId,
    card,
    skipsUsed: 0,
    target: generateTargetPosition(rng),
    clue: '',
    guesses: {}, // playerId -> { value, locked, updatedAt }
    revealData: null
  };
}

/**
 * Check if any player has reached the targetScore.
 */
export function findGameWinners(players, targetScore) {
  if (!targetScore || targetScore <= 0) return [];
  const eligible = players.filter((p) => p.score >= targetScore);
  if (eligible.length === 0) return [];
  const topScore = Math.max(...eligible.map((p) => p.score));
  return eligible.filter((p) => p.score === topScore);
}
