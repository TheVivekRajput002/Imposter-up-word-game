'use client';

import { useRef, useState, type FormEvent, type PointerEvent } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  Flame,
  GripVertical,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserX,
  Users,
  VenetianMask,
} from 'lucide-react';
import foodPack from '@/data/words/food.json';
import animalsPack from '@/data/words/animals.json';
import placesPack from '@/data/words/places.json';
import everydayObjectsPack from '@/data/words/everyday-objects.json';
import sportsPack from '@/data/words/sports.json';
import jobsPack from '@/data/words/jobs.json';
import nsfwPack from '@/data/words/nsfw.json';
import { CircularTimer } from '@/components/CircularTimer';
import { RevealCard } from '@/components/RevealCard';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  type DiscussionSeconds,
  type PrivateRoundInfo,
  type WordEntry,
  type WordPack,
} from '@/shared/types';

const STANDARD_PACKS: WordPack[] = [
  foodPack as WordPack,
  animalsPack as WordPack,
  placesPack as WordPack,
  everydayObjectsPack as WordPack,
  sportsPack as WordPack,
  jobsPack as WordPack,
];

const NSFW_PACK: WordPack = nsfwPack as WordPack;

type LocalPhase = 'setup' | 'pass' | 'reveal' | 'discuss' | 'kick-reveal' | 'result';

interface LocalRound {
  word: WordEntry;
  category: string;
  imposterIndices: number[];
  startingPlayerIndex: number;
  kickedIndices: number[];
  lastKickedIndex: number | null;
  winner: 'crew' | 'imposters' | null;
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
  const [includeNsfw, setIncludeNsfw] = useState(false);
  const [imposterHint, setImposterHint] = useState(false);
  const [discussionSeconds, setDiscussionSeconds] =
    useState<DiscussionSeconds>(180);
  const [usedWordIds, setUsedWordIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Drag-and-drop state (works on both touch and mouse)
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const draggingIdxRef = useRef<number | null>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);

  const [round, setRound] = useState<LocalRound | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [hasPeeked, setHasPeeked] = useState(false);
  const [selectedKickIdx, setSelectedKickIdx] = useState<number | null>(null);
  const [timerKey, setTimerKey] = useState(0);

  const maxImposters = Math.max(
    1,
    Math.floor((Math.max(MIN_PLAYERS, players.length) - 1) / 3)
  );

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
    const nextMax = Math.max(
      1,
      Math.floor((Math.max(MIN_PLAYERS, next.length) - 1) / 3)
    );
    if (imposterCount > nextMax) {
      setImposterCount(nextMax);
    }
  };

  const handleDragStart = (idx: number, e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingIdxRef.current = idx;
    setDraggingIdx(idx);
  };

  const handleDragMove = (e: PointerEvent<HTMLButtonElement>) => {
    const currentDrag = draggingIdxRef.current;
    if (currentDrag === null) return;

    const pointerY = e.clientY;
    for (let i = 0; i < players.length; i++) {
      if (i === currentDrag) continue;
      const el = itemRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;

      if (
        (i < currentDrag && pointerY < midY) ||
        (i > currentDrag && pointerY > midY)
      ) {
        setPlayers((prev) => {
          const updated = [...prev];
          const [moved] = updated.splice(currentDrag, 1);
          updated.splice(i, 0, moved);
          return updated;
        });
        draggingIdxRef.current = i;
        setDraggingIdx(i);
        break;
      }
    }
  };

  const handleDragEnd = () => {
    draggingIdxRef.current = null;
    setDraggingIdx(null);
  };

  const startLocalRound = () => {
    if (players.length < MIN_PLAYERS) {
      setError(`Add at least ${MIN_PLAYERS} players to start.`);
      return;
    }
    setError(null);

    const activePacks = includeNsfw
      ? [...STANDARD_PACKS, NSFW_PACK]
      : STANDARD_PACKS;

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
      kickedIndices: [],
      lastKickedIndex: null,
      winner: null,
    });
    setCurrentIdx(0);
    setHasPeeked(false);
    setSelectedKickIdx(null);
    setTimerKey((k) => k + 1);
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
      setTimerKey((k) => k + 1);
      setSelectedKickIdx(null);
      setPhase('discuss');
    }
  };

  const handleKickSelected = () => {
    if (!round || selectedKickIdx === null) return;
    if (round.kickedIndices.includes(selectedKickIdx)) return;

    const nextKicked = [...round.kickedIndices, selectedKickIdx];
    const remainingImposters = round.imposterIndices.filter(
      (idx) => !nextKicked.includes(idx)
    );
    const remainingCrew = players
      .map((_, i) => i)
      .filter(
        (i) => !nextKicked.includes(i) && !round.imposterIndices.includes(i)
      );

    let winner: 'crew' | 'imposters' | null = null;
    if (remainingImposters.length === 0) {
      winner = 'crew';
    } else if (remainingCrew.length === 0) {
      winner = 'imposters';
    }

    setRound({
      ...round,
      kickedIndices: nextKicked,
      lastKickedIndex: selectedKickIdx,
      winner,
    });
    setSelectedKickIdx(null);
    setPhase('kick-reveal');
  };

  const handleContinueAfterKick = () => {
    setSelectedKickIdx(null);
    setPhase('discuss');
  };

  const remainingIndices = round
    ? players
        .map((_, idx) => idx)
        .filter((idx) => !round.kickedIndices.includes(idx))
    : [];

  const remainingImposterCount = round
    ? round.imposterIndices.filter((idx) => !round.kickedIndices.includes(idx))
        .length
    : 0;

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
              Add players and drag them to match your seating order.
            </p>
          </div>

          {/* Draggable Players List */}
          <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#131a2a] p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Users className="h-4 w-4 text-emerald-400" />
                Players ({players.length}/{MAX_PLAYERS})
              </h2>
              <span className="text-[11px] text-slate-500">
                Drag to reorder seats
              </span>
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
              {players.map((p, idx) => {
                const isDragging = draggingIdx === idx;
                return (
                  <li
                    key={p}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    className={`flex min-h-[48px] items-center justify-between rounded-xl border px-2 py-1.5 text-sm transition-all ${
                      isDragging
                        ? 'scale-[1.02] border-indigo-500 bg-indigo-500/20 shadow-lg shadow-indigo-950/50'
                        : 'border-slate-800 bg-slate-900/60'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <button
                        type="button"
                        onPointerDown={(e) => handleDragStart(idx, e)}
                        onPointerMove={handleDragMove}
                        onPointerUp={handleDragEnd}
                        onPointerCancel={handleDragEnd}
                        className="flex h-9 w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-800 hover:text-slate-200 active:cursor-grabbing"
                        aria-label={`Drag to reorder ${p}`}
                      >
                        <GripVertical className="h-4 w-4" />
                      </button>
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-800 font-mono text-xs font-bold text-slate-400">
                        {idx + 1}
                      </span>
                      <span className="truncate font-semibold text-slate-100">
                        {p}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemovePlayer(idx)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                      aria-label={`Remove ${p}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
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

            {/* NSFW Toggle */}
            <button
              type="button"
              onClick={() => setIncludeNsfw((v) => !v)}
              className={`flex min-h-[52px] w-full items-center justify-between rounded-xl border px-3.5 py-2 text-left transition ${
                includeNsfw
                  ? 'border-rose-500/50 bg-rose-500/10'
                  : 'border-slate-800 bg-slate-900/70'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Flame
                  className={`h-4 w-4 shrink-0 ${
                    includeNsfw ? 'text-rose-400' : 'text-slate-500'
                  }`}
                />
                <div>
                  <p className="text-sm font-semibold text-slate-100">
                    NSFW Words (18+)
                  </p>
                  <p className="text-xs text-slate-400">
                    Mix spicy adult words into the word pool
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                  includeNsfw
                    ? 'bg-rose-500/25 text-rose-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {includeNsfw ? 'ON' : 'OFF'}
              </span>
            </button>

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
                  Show topic hint to imposters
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
                : 'Hide & Start Discussion'}
            </span>
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>
      )}

      {phase === 'discuss' && round && (
        <div className="space-y-5">
          <div className="space-y-1 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              {round.kickedIndices.length === 0
                ? `${players[round.startingPlayerIndex]} goes first`
                : `${remainingImposterCount} ${
                    remainingImposterCount === 1 ? 'imposter' : 'imposters'
                  } still hiding`}
            </p>
            <h2 className="text-2xl font-black text-white">
              Discuss &amp; Kick a Suspect
            </h2>
            <p className="text-xs text-slate-400">
              Give clues, debate, then vote out who you think is the imposter.
            </p>
          </div>

          {/* Circular Countdown Timer */}
          <div className="rounded-2xl border border-slate-800 bg-[#131a2a] py-5">
            <CircularTimer
              key={timerKey}
              totalSeconds={discussionSeconds}
              label="Discussion"
            />
          </div>

          {/* Kick a Suspect */}
          <section className="space-y-3 rounded-2xl border border-slate-800 bg-[#131a2a] p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                <UserX className="h-4 w-4 text-rose-400" />
                Select Player to Kick
              </h3>
              <span className="text-xs text-slate-400">
                {remainingIndices.length} remaining
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {remainingIndices.map((idx) => {
                const isSelected = selectedKickIdx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setSelectedKickIdx(isSelected ? null : idx)
                    }
                    className={`flex min-h-[48px] w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                      isSelected
                        ? 'border-rose-500 bg-rose-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                          isSelected
                            ? 'border-rose-400 bg-rose-500 text-white'
                            : 'border-slate-600 bg-slate-900 text-transparent'
                        }`}
                      >
                        <Check className="h-3 w-3" />
                      </span>
                      <span className="font-semibold">{players[idx]}</span>
                    </div>
                    {isSelected && (
                      <span className="rounded-full bg-rose-500/30 px-2.5 py-0.5 text-[11px] font-bold text-rose-200">
                        Selected
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={selectedKickIdx === null}
              onClick={handleKickSelected}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-base font-bold text-white shadow-lg shadow-rose-950/40 transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
            >
              <UserX className="h-5 w-5" />
              <span>
                {selectedKickIdx !== null
                  ? `Kick ${players[selectedKickIdx]}`
                  : 'Tap a player to kick'}
              </span>
            </button>
          </section>

          {/* Previously Kicked Players */}
          {round.kickedIndices.length > 0 && (
            <section className="rounded-2xl border border-slate-800/80 bg-slate-900/50 p-3.5">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Eliminated so far
              </p>
              <div className="flex flex-wrap gap-2">
                {round.kickedIndices.map((idx) => {
                  const wasImposter = round.imposterIndices.includes(idx);
                  return (
                    <span
                      key={idx}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        wasImposter
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {wasImposter ? (
                        <VenetianMask className="h-3.5 w-3.5" />
                      ) : (
                        <ShieldCheck className="h-3.5 w-3.5" />
                      )}
                      {players[idx]} ({wasImposter ? 'Imposter' : 'Crew'})
                    </span>
                  );
                })}
              </div>
            </section>
          )}

          <button
            type="button"
            onClick={() => setPhase('result')}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-4 text-xs font-semibold text-slate-400 transition hover:border-slate-700 hover:text-slate-200"
          >
            <Eye className="h-4 w-4" />
            <span>Reveal Imposter &amp; End Round</span>
          </button>
        </div>
      )}

      {phase === 'kick-reveal' && round && round.lastKickedIndex !== null && (
        <div className="flex flex-1 flex-col justify-center gap-5">
          {(() => {
            const kickedIdx = round.lastKickedIndex;
            const kickedName = players[kickedIdx];
            const wasImposter = round.imposterIndices.includes(kickedIdx);

            if (round.winner === 'crew') {
              return (
                <>
                  <div className="space-y-4 rounded-2xl border-2 border-emerald-500/60 bg-gradient-to-b from-emerald-950/70 to-[#131a2a] p-6 text-center">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                      <ShieldCheck className="h-9 w-9" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                        Crew Wins!
                      </p>
                      <h2 className="text-2xl font-black text-white">
                        {kickedName} was the Imposter!
                      </h2>
                      <p className="text-sm text-slate-300">
                        You caught{' '}
                        {round.imposterIndices.length === 1
                          ? 'the imposter'
                          : 'all the imposters'}
                        !
                      </p>
                    </div>
                    <div className="border-t border-slate-800 pt-4">
                      <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                        Secret Word · {round.category}
                      </p>
                      <p className="mt-1 text-3xl font-black text-white">
                        {round.word.word}
                      </p>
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
                </>
              );
            }

            if (round.winner === 'imposters') {
              return (
                <>
                  <div className="space-y-4 rounded-2xl border-2 border-rose-500/60 bg-gradient-to-b from-rose-950/70 to-[#131a2a] p-6 text-center">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
                      <VenetianMask className="h-9 w-9" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-bold uppercase tracking-widest text-rose-400">
                        Imposters Win!
                      </p>
                      <h2 className="text-2xl font-black text-white">
                        {kickedName} was NOT an imposter!
                      </h2>
                      <p className="text-sm text-slate-300">
                        No crew members remain.
                      </p>
                    </div>
                    <div className="border-t border-slate-800 pt-4">
                      <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                        Secret Word · {round.category}
                      </p>
                      <p className="mt-1 text-3xl font-black text-white">
                        {round.word.word}
                      </p>
                    </div>
                    <div className="border-t border-slate-800 pt-3">
                      <p className="mb-2 text-xs font-bold uppercase tracking-wider text-rose-400">
                        Real Imposter{round.imposterIndices.length > 1 ? 's' : ''}
                      </p>
                      <div className="flex flex-wrap justify-center gap-2">
                        {round.imposterIndices.map((idx) => (
                          <span
                            key={idx}
                            className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-sm font-bold text-rose-200"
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
                </>
              );
            }

            return (
              <>
                <div
                  className={`space-y-4 rounded-2xl border-2 p-6 text-center ${
                    wasImposter
                      ? 'border-emerald-500/50 bg-gradient-to-b from-emerald-950/60 to-[#131a2a]'
                      : 'border-amber-500/50 bg-gradient-to-b from-amber-950/50 to-[#131a2a]'
                  }`}
                >
                  <div
                    className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${
                      wasImposter
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-amber-500/20 text-amber-400'
                    }`}
                  >
                    {wasImposter ? (
                      <VenetianMask className="h-9 w-9" />
                    ) : (
                      <ShieldCheck className="h-9 w-9" />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <p
                      className={`text-xs font-bold uppercase tracking-widest ${
                        wasImposter ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {wasImposter ? 'Imposter Caught!' : 'Wrong Guess!'}
                    </p>
                    <h2 className="text-2xl font-black text-white">
                      {wasImposter
                        ? `${kickedName} WAS an Imposter!`
                        : `${kickedName} was NOT the Imposter!`}
                    </h2>
                    <p className="text-sm text-slate-300">
                      {wasImposter
                        ? `Great catch! ${remainingImposterCount} more ${
                            remainingImposterCount === 1
                              ? 'imposter is'
                              : 'imposters are'
                          } still hiding.`
                        : `${kickedName} was innocent crew. Keep playing and find the real imposter!`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleContinueAfterKick}
                  className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 text-base font-bold text-white transition hover:bg-indigo-500"
                >
                  <span>Continue Game</span>
                  <ArrowRight className="h-5 w-5" />
                </button>
              </>
            );
          })()}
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
