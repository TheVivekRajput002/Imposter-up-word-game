import { randomInt } from 'crypto';
import foodPack from '@/data/words/food.json';
import animalsPack from '@/data/words/animals.json';
import placesPack from '@/data/words/places.json';
import everydayObjectsPack from '@/data/words/everyday-objects.json';
import sportsPack from '@/data/words/sports.json';
import jobsPack from '@/data/words/jobs.json';
import type { CategoryInfo, WordEntry, WordPack } from '@/shared/types';

export interface IndexedWordPack extends WordPack {
  id: string;
}

const ALL_WORD_PACKS: IndexedWordPack[] = [
  { id: 'food', ...(foodPack as WordPack) },
  { id: 'animals', ...(animalsPack as WordPack) },
  { id: 'places', ...(placesPack as WordPack) },
  { id: 'everyday-objects', ...(everydayObjectsPack as WordPack) },
  { id: 'sports', ...(sportsPack as WordPack) },
  { id: 'jobs', ...(jobsPack as WordPack) },
];

export function getWordPacks(): IndexedWordPack[] {
  return ALL_WORD_PACKS;
}

export function getCategoryInfos(): CategoryInfo[] {
  return ALL_WORD_PACKS.map((pack) => ({
    id: pack.id,
    name: pack.category,
    count: pack.words.length,
  }));
}

export function getValidCategoryIds(): Set<string> {
  return new Set(ALL_WORD_PACKS.map((p) => p.id));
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
      ? ALL_WORD_PACKS.filter(
          (p) =>
            selectedCategories.includes(p.id) ||
            selectedCategories.includes(p.category)
        )
      : ALL_WORD_PACKS;

  const activePacks = packs.length > 0 ? packs : ALL_WORD_PACKS;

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
