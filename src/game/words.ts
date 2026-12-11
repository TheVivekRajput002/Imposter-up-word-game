import { randomInt } from 'crypto';
import {
  STANDARD_WORD_PACKS,
  type IndexedWordPack,
} from '@/data/wordBank';
import type { CategoryInfo, WordEntry } from '@/shared/types';

export type { IndexedWordPack };

export function getWordPacks(): IndexedWordPack[] {
  return STANDARD_WORD_PACKS;
}

export function getCategoryInfos(): CategoryInfo[] {
  return STANDARD_WORD_PACKS.map((pack) => ({
    id: pack.id,
    name: pack.category,
    count: pack.words.length,
  }));
}

export function getValidCategoryIds(): Set<string> {
  return new Set(STANDARD_WORD_PACKS.map((p) => p.id));
}

export interface PickedWord {
  entry: WordEntry;
  category: string;
  resetUsedWords: boolean;
}

/**
 * Picks a random word using crypto.randomInt from the selected categories
 * (or all categories when selectedCategories is empty), avoiding usedWordIds
 * until the pool is exhausted.
 */
export function pickRandomWord(
  selectedCategories: string[],
  usedWordIds: string[],
  randomFn: (max: number) => number = (max) => randomInt(0, max)
): PickedWord {
  const packs =
    selectedCategories.length > 0
      ? STANDARD_WORD_PACKS.filter(
          (p) =>
            selectedCategories.includes(p.id) ||
            selectedCategories.includes(p.category)
        )
      : STANDARD_WORD_PACKS;

  const activePacks = packs.length > 0 ? packs : STANDARD_WORD_PACKS;

  const allCandidates: { entry: WordEntry; category: string }[] = [];
  for (const pack of activePacks) {
    for (const entry of pack.words) {
      allCandidates.push({ entry, category: pack.category });
    }
  }

  const usedSet = new Set(usedWordIds);
  let pool = allCandidates.filter((c) => !usedSet.has(c.entry.id));
  let resetUsedWords = false;

  if (pool.length === 0) {
    pool = allCandidates;
    resetUsedWords = true;
  }

  const picked = pool[randomFn(pool.length)];
  return {
    entry: picked.entry,
    category: picked.category,
    resetUsedWords,
  };
}
