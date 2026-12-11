import foodPack from '@/data/words/food.json';
import animalsPack from '@/data/words/animals.json';
import placesPack from '@/data/words/places.json';
import everydayObjectsPack from '@/data/words/everyday-objects.json';
import sportsPack from '@/data/words/sports.json';
import jobsPack from '@/data/words/jobs.json';
import nsfwPack from '@/data/words/nsfw.json';
import extendedBank from '@/data/words/extended-bank.json';
import type { WordEntry, WordPack } from '@/shared/types';

export interface IndexedWordPack extends WordPack {
  id: string;
}

interface ExtendedBankFile {
  categories: Record<string, string[]>;
}

const UPPERCASE_TOKENS = new Set([
  'suv',
  'ssd',
  'usb',
  'ram',
  'led',
  'tv',
  'dna',
  'rna',
  'vr',
  'ar',
  'dj',
  'f1',
]);

function slugifyCategory(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatSlugToTitle(raw: string): string {
  return raw
    .split('-')
    .map((part) => {
      const lower = part.toLowerCase();
      if (UPPERCASE_TOKENS.has(lower)) return lower.toUpperCase();
      if (lower === 'and' || lower === 'of' || lower === 'in' || lower === 'the') {
        return lower;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function normalizeWordKey(word: string): string {
  return word.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

// Map overlapping extended-bank categories into existing core packs
const CATEGORY_MERGE_MAP: Record<string, string> = {
  Animals: 'animals',
  Food: 'food',
  Places: 'places',
  Sports: 'sports',
  Professions: 'jobs',
  'Jobs & Roles': 'jobs',
  'Household Objects': 'everyday-objects',
  'Everyday Items': 'everyday-objects',
};

function buildStandardWordPacks(): IndexedWordPack[] {
  const packMap = new Map<string, IndexedWordPack>();
  const seenNormalizedWords = new Set<string>();

  const basePacks: IndexedWordPack[] = [
    { id: 'food', ...(foodPack as WordPack) },
    { id: 'animals', ...(animalsPack as WordPack) },
    { id: 'places', ...(placesPack as WordPack) },
    { id: 'everyday-objects', ...(everydayObjectsPack as WordPack) },
    { id: 'sports', ...(sportsPack as WordPack) },
    { id: 'jobs', ...(jobsPack as WordPack) },
  ];

  for (const pack of basePacks) {
    const clonedWords: WordEntry[] = [];
    for (const entry of pack.words) {
      const key = normalizeWordKey(entry.word);
      if (seenNormalizedWords.has(key)) continue;
      seenNormalizedWords.add(key);
      clonedWords.push({
        id: entry.id,
        word: entry.word,
        aliases: [...entry.aliases],
      });
    }
    packMap.set(pack.id, {
      id: pack.id,
      category: pack.category,
      words: clonedWords,
    });
  }

  const bank = extendedBank as ExtendedBankFile;
  let extCounter = 1;

  for (const [categoryName, rawWords] of Object.entries(bank.categories)) {
    const targetId =
      CATEGORY_MERGE_MAP[categoryName] ?? slugifyCategory(categoryName);

    let pack = packMap.get(targetId);
    if (!pack) {
      pack = {
        id: targetId,
        category: categoryName,
        words: [],
      };
      packMap.set(targetId, pack);
    }

    for (const raw of rawWords) {
      const formatted = formatSlugToTitle(raw);
      const key = normalizeWordKey(formatted);
      if (!key || seenNormalizedWords.has(key)) continue;
      seenNormalizedWords.add(key);

      const aliases: string[] = [];
      if (raw.includes('-')) {
        aliases.push(raw);
      }

      pack.words.push({
        id: `ext-${String(extCounter++).padStart(4, '0')}`,
        word: formatted,
        aliases,
      });
    }
  }

  return Array.from(packMap.values());
}

export const STANDARD_WORD_PACKS: IndexedWordPack[] = buildStandardWordPacks();

export const NSFW_WORD_PACK: IndexedWordPack = {
  id: 'nsfw',
  ...(nsfwPack as WordPack),
};
