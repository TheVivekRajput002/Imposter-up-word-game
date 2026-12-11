'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  Play,
  Plus,
  RotateCcw,
  Smartphone,
  Trash2,
  Users,
  VenetianMask,
} from 'lucide-react';
import foodPack from '@/data/words/food.json';
import animalsPack from '@/data/words/animals.json';
import placesPack from '@/data/words/places.json';
import everydayObjectsPack from '@/data/words/everyday-objects.json';
import sportsPack from '@/data/words/sports.json';
import jobsPack from '@/data/words/jobs.json';
import { RevealCard } from '@/components/RevealCard';
import { TimerBar } from '@/components/TimerBar';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  type DiscussionSeconds,
  type PrivateRoundInfo,
  type WordEntry,
  type WordPack,
} from '@/shared/types';

interface LocalWordPack extends WordPack {
  id: string;
}

const LOCAL_PACKS: LocalWordPack[] = [
  { id: 'food', ...(foodPack as WordPack) },
  { id: 'animals', ...(animalsPack as WordPack) },
  { id: 'places', ...(placesPack as WordPack) },
  { id: 'everyday-objects', ...(everydayObjectsPack as WordPack) },
  { id: 'sports', ...(sportsPack as WordPack) },
  { id: 'jobs', ...(jobsPack as WordPack) },
];

type LocalPhase = 'setup' | 'pass' | 'reveal' | 'discuss' | 'result';

interface LocalRound {
  word: WordEntry;
  category: string;
  imposterIndices: number[];
  startingPlayerIndex: number;
}

function browserRandomInt(max: number): number {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    const limit = Math.floor(0xffffffff / max) * max;
    let val = 0;
    do {
      window.crypto.getRandomValues(arr);
      val = arr[0];
    } while (val >= limit);
    return val % max;
  }
  return Math.floor(Math.random() * max);
}

export default function PassAndPlayPage() {
  const [phase, setPhase] = useState<LocalPhase>('setup');
  const [players, setPlayers] = useState<string[]>(['Player 1', 'Player 2', 'Player 3']);
  const [newName, setNewName] = useState('');
  const [imposterCount, setImposterCount] = useState(1);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [imposterHint, setImposterHint] = useState(false);
  const [discussionSeconds, setDiscussionSeconds] =
    useState<DiscussionSeconds>(180);
  const [usedWordIds, setUsedWordIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [round, setRound] = useState<LocalRound | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [hasPeeked, setHasPeeked] = useState(false);
  const [discussionEndsAt, setDiscussionEndsAt] = useState<number | null>(null);

  const maxImposters = Math.max(1, Math.floor((Math.max(MIN_PLAYERS, players.length) - 1) / 3));

  const handleAddPlayer = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    if (trimmed.length > 16) {
      setError('Name must be 16 characters or fewer.');
      return;
    }
    if (players.length >= MAX_PLAYERS) {
      setError(`Maximum ${MAX_PLAYERS} players.`);
      return;
    }
    if (players.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      setError('That name is already in the list.');
      return;
    }
    setPlayers([...players, trimmed]);
    setNewName('');
    setError(null);
  };

  const handleRemovePlayer = (idx: number) => {
    const next = players.filter((_, i) => i !== idx);
    setPlayers(next);
    const nextMax = Math.max(1, Math.floor((Math.max(MIN_PLAYERS, next.length) - 1) / 3));
    if (imposterCount > nextMax) {
      setImposterCount(nextMax);
    }
  };

  const toggleCategory = (id: string) => {
    setSelectedCategories((prev) => {
      if (prev.length === 0) return [id];
      if (prev.includes(id)) return prev.filter((c) => c !== id);
      const next = [...prev, id];
      return next.length >= LOCAL_PACKS.length ? [] : next;
    });
  };

  const startLocalRound = () => {
    if (players.length < MIN_PLAYERS) {
      setError(`Add at least ${MIN_PLAYERS} players to start.`);
      return;
    }
    setError(null);

    const activePacks =
      selectedCategories.length > 0
        ? LOCAL_PACKS.filter((p) => selectedCategories.includes(p.id))
        : LOCAL_PACKS;

    const allWords: { word: WordEntry; category: string }[] = [];
    for (const pack of activePacks) {
      for (const word of pack.words) {
        allWords.push({ word, category: pack.category });
      }
    }

    const usedSet = new Set(usedWordIds);
    let pool = allWords.filter((item) => !usedSet.has(item.word.id));
    let nextUsed = [...usedWordIds];
    if (pool.length === 0) {
      pool = allWords;
      nextUsed = [];
    }

    const picked = pool[browserRandomInt(pool.length)];
    nextUsed.push(picked.word.id);
    setUsedWordIds(nextUsed);

    const effectiveImposters = Math.min(imposterCount, maxImposters);
    const indices = players.map((_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = browserRandomInt(i + 1);
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    const imposterIndices = indices.slice(0, effectiveImposters);
    const startingPlayerIndex = browserRandomInt(players.length);

    setRound({
      word: picked.word,
      category: picked.category,
      imposterIndices,
      startingPlayerIndex,
    });
    setCurrentIdx(0);
    setHasPeeked(false);
    setPhase('pass');
  };

  const getPrivateInfoForIndex = (idx: number): PrivateRoundInfo => {
    if (!round) return { role: 'imposter' };
    if (round.imposterIndices.includes(idx)) {
      return imposterHint
        ? { role: 'imposter', hint: round.category }
        : { role: 'imposter' };
    }
    return { role: 'crew', word: round.word.word, category: round.category };
  };

  const handleNextPlayer = () => {
    if (currentIdx + 1 < players.length) {
      setCurrentIdx(currentIdx + 1);
      setHasPeeked(false);
      setPhase('pass');
    } else {
      setDiscussionEndsAt(Date.now() + discussionSeconds * 1000);
      setPhase('discuss');
    }
  };

  return (
    <main className="flex flex-1 flex-col gap-5">
      <header className="flex items-center justify-between border-b border-slate-800/80 pb-3">
        <Link
          href="/"
          className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 text-xs font-semibold text-slate-300 transition hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Home</span>
        </Link>
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
          <Smartphone className="h-3.5 w-3.5" />
          Pass-and-Play
        </span>
      </header>

      {phase === 'setup' && (
        <div className="space-y-5">
          <div className="space-y-1 text-center">
            <h1 className="text-2xl font-black text-white">One-Phone Setup</h1>
            <p className="text-sm text-slate-400">
              Add everyone&apos;s names, then pass the phone around to reveal
              secret roles.
            </p>
          </div>

          {/* Players */}
          <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#131a2a] p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Users className="h-4 w-4 text-emerald-400" />
                Players ({players.length}/{MAX_PLAYERS})
              </h2>
            </div>

            <form onSubmit={handleAddPlayer} className="flex gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={16}
                placeholder="Add player name…"
                className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
              />
              <button
                type="submit"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-indigo-600 px-3.5 text-white transition hover:bg-indigo-500"
                aria-label="Add player"
              >
                <Plus className="h-5 w-5" />
              </button>
            </form>

            <ul className="space-y-2">
              {players.map((p, idx) => (
                <li
                  key={`${p}-${idx}`}
                  className="flex min-h-[44px] items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-sm"
                >
                  <span className="font-semibold text-slate-100">{p}</span>
                  <button
                    type="button"
                    onClick={() => handleRemovePlayer(idx)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                    aria-label={`Remove ${p}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {/* Local Settings */}
          <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#131a2a] p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-100">
                Imposters
              </span>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4]
                  .filter((c) => c <= maxImposters)
                  .map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setImposterCount(c)}
                      className={`min-h-[44px] min-w-[44px] rounded-xl text-sm font-bold ${
                        imposterCount === c
                          ? 'bg-indigo-600 text-white'
                          : 'border border-slate-700 bg-slate-900 text-slate-300'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-sm font-semibold text-slate-100">
                Categories
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCategories([])}
                  className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold ${
                    selectedCategories.length === 0
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  All
                </button>
                {LOCAL_PACKS.map((pack) => (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => toggleCategory(pack.id)}
                    className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold ${
                      selectedCategories.includes(pack.id)
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {pack.category}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-100">
                Discussion timer
              </span>
              <div className="flex gap-1.5">
                {([60, 180, 300] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setDiscussionSeconds(sec)}
                    className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold ${
                      discussionSeconds === sec
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {sec / 60}m
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setImposterHint((v) => !v)}
              className="flex min-h-[48px] w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2 text-left"
            >
              <div>
                <p className="text-sm font-semibold text-slate-100">
                  Imposter hint
                </p>
                <p className="text-xs text-slate-400">
                  Show category name to imposters
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                  imposterHint
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {imposterHint ? 'ON' : 'OFF'}
              </span>
            </button>
          </section>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-sm font-medium text-rose-200"
            >
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={players.length < MIN_PLAYERS}
            onClick={startLocalRound}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 text-base font-bold text-white shadow-lg shadow-indigo-950/50 transition hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500"
          >
            <Play className="h-5 w-5 fill-current" />
            <span>Start Round</span>
          </button>
        </div>
      )}

      {phase === 'pass' && round && (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-400">
              Player {currentIdx + 1} of {players.length}
            </p>
            <h2 className="text-3xl font-black text-white">
              Pass phone to {players[currentIdx]}
            </h2>
            <p className="text-sm text-slate-400">
              Make sure nobody else is peeking at the screen.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPhase('reveal')}
            className="flex min-h-[52px] w-full max-w-xs items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 text-base font-bold text-white transition hover:bg-indigo-500"
          >
            <span>I&apos;m {players[currentIdx]}</span>
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>
      )}

      {phase === 'reveal' && round && (
        <div className="flex flex-1 flex-col justify-center gap-5">
          <div className="space-y-1 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-400">
              {players[currentIdx]}
            </p>
            <h2 className="text-2xl font-extrabold text-white">
              Hold to see your role
            </h2>
          </div>

          <RevealCard
            info={getPrivateInfoForIndex(currentIdx)}
            onFirstReveal={() => setHasPeeked(true)}
          />

          <button
            type="button"
            disabled={!hasPeeked}
            onClick={handleNextPlayer}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 text-base font-bold text-white transition hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500"
          >
            <span>
              {currentIdx + 1 < players.length
                ? `Hide & Pass to ${players[currentIdx + 1]}`
                : 'Hide & Start Clues'}
            </span>
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>
      )}

      {phase === 'discuss' && round && (
        <div className="flex flex-1 flex-col justify-center gap-5 text-center">
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Everyone has seen their role!
            </p>
            <h2 className="text-2xl font-black text-white">
              {players[round.startingPlayerIndex]} goes first
            </h2>
            <p className="text-sm text-slate-400">
              Go around the circle giving one clue each, then discuss and vote
              out loud.
            </p>
          </div>

          <TimerBar endsAt={discussionEndsAt} label="Discussion timer" />

          <button
            type="button"
            onClick={() => setPhase('result')}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 text-base font-bold text-white transition hover:bg-rose-500"
          >
            <Eye className="h-5 w-5" />
            <span>Reveal Imposter &amp; Word</span>
          </button>
        </div>
      )}

      {phase === 'result' && round && (
        <div className="flex flex-1 flex-col justify-center gap-5">
          <div className="space-y-4 rounded-2xl border border-rose-500/40 bg-[#131a2a] p-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
              <VenetianMask className="h-8 w-8" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                Secret Word · {round.category}
              </p>
              <p className="mt-1 text-3xl font-black text-white">
                {round.word.word}
              </p>
            </div>
            <div className="border-t border-slate-800 pt-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-rose-400">
                {round.imposterIndices.length === 1
                  ? 'The Imposter was'
                  : 'The Imposters were'}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {round.imposterIndices.map((idx) => (
                  <span
                    key={idx}
                    className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-1.5 text-base font-bold text-rose-200"
                  >
                    {players[idx]}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={startLocalRound}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 text-base font-bold text-white transition hover:bg-indigo-500"
          >
            <RotateCcw className="h-5 w-5" />
            <span>Play Another Round</span>
          </button>

          <button
            type="button"
            onClick={() => setPhase('setup')}
            className="min-h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900 text-sm font-semibold text-slate-300 hover:text-white"
          >
            Edit Players &amp; Settings
          </button>
        </div>
      )}
    </main>
  );
}
