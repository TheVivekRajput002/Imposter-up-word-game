import type { Player, Winner } from '@/shared/types';

/**
 * Normalizes text for final guess comparison:
 * lowercases and removes all spaces and punctuation.
 */
export function normalizeForComparison(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .trim();
}

/**
 * Returns true if the guess matches the secret word or any of its aliases
 * after lowercasing and stripping spaces and punctuation.
 */
export function isGuessCorrect(
  guess: string,
  word: string,
  aliases: string[]
): boolean {
  const normalizedGuess = normalizeForComparison(guess);
  if (!normalizedGuess) return false;

  const targets = [word, ...aliases].map(normalizeForComparison).filter(Boolean);
  return targets.includes(normalizedGuess);
}

/**
 * Checks whether a crew member's typed clue contains the secret word or any alias.
 * Never call this on an imposter's clue (a rejection would leak the secret word).
 */
export function clueContainsSecretWord(
  clue: string,
  word: string,
  aliases: string[]
): boolean {
  const normalizedClueCompact = normalizeForComparison(clue);
  const clueLower = clue.toLowerCase();

  const targets = [word, ...aliases];
  for (const target of targets) {
    const normalizedTarget = normalizeForComparison(target);
    if (!normalizedTarget) continue;

    // Direct substring match in stripped form (catches "icecream", "ice-cream", "pizza!")
    if (normalizedTarget.length >= 3 && normalizedClueCompact.includes(normalizedTarget)) {
      return true;
    }

    // For short words (e.g. "DJ", "F1"), require word-boundary match to avoid false positives
    const escaped = target.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(clueLower)) {
      return true;
    }
  }

  return false;
}

/**
 * Applies round scores in place:
 * - Crew win: +1 to each crew member
 * - Imposter win: +2 to each imposter
 */
export function applyRoundScores(
  players: Player[],
  imposterIds: string[],
  winner: Winner
): Record<string, number> {
  const imposterSet = new Set(imposterIds);
  const scores: Record<string, number> = {};

  for (const player of players) {
    const isImposter = imposterSet.has(player.id);
    if (winner === 'crew' && !isImposter) {
      player.score += 1;
    } else if (winner === 'imposters' && isImposter) {
      player.score += 2;
    }
    scores[player.id] = player.score;
  }

  return scores;
}
