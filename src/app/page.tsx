'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Plus,
  Smartphone,
  VenetianMask,
} from 'lucide-react';
import type { AckResponse, PublicRoomState } from '@/shared/types';
import {
  getSavedDisplayName,
  saveDisplayName,
  saveRoomSession,
} from '@/store/storage';
import { useGameStore } from '@/store/useGameStore';

interface CreateAckData {
  code: string;
  playerId: string;
  token: string;
  state: PublicRoomState;
}

export default function HomePage() {
  const router = useRouter();
  const { setPlayerId, setRoom, resetRoom } = useGameStore();

  const [name, setName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [showRules, setShowRules] = useState(false);

  useEffect(() => {
    setName(getSavedDisplayName());
  }, []);

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter your display name first.');
      return;
    }
    if (trimmed.length > 16) {
      setError('Name must be 16 characters or fewer.');
      return;
    }

    setError(null);
    setCreating(true);
    saveDisplayName(trimmed);
    resetRoom();

    try {
      const response = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      });
      const res = (await response.json()) as AckResponse<CreateAckData>;
      if (!res?.ok) {
        setError(res?.error ?? 'Could not create room.');
        setCreating(false);
        return;
      }
      saveRoomSession({
        code: res.data.code,
        playerId: res.data.playerId,
        token: res.data.token,
      });
      setPlayerId(res.data.playerId);
      setRoom(res.data.state);
      router.push(`/room/${res.data.code}`);
    } catch {
      setError('Network error — could not create room.');
      setCreating(false);
    }
  };

  const handleJoinByCode = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length !== 5) {
      setError('Enter a 5-character room code.');
      return;
    }
    if (name.trim()) {
      saveDisplayName(name.trim());
    }
    setError(null);
    router.push(`/room/${cleaned}`);
  };

  return (
    <main className="flex flex-1 flex-col justify-between gap-6 py-2">
      <div className="space-y-6">
        {/* Hero */}
        <header className="space-y-2.5 pt-2 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-600/30 to-rose-600/20 text-indigo-300 shadow-lg shadow-indigo-950/50">
            <VenetianMask className="h-9 w-9" />
          </div>
          <h1 className="text-3xl font-black tracking-tight text-white">
            Imposter
          </h1>
          <p className="mx-auto max-w-xs text-sm text-slate-400">
            Everyone gets the same secret word — except the imposter. Give
            clever clues, spot the bluff, and vote them out.
          </p>
        </header>

        {/* Create Room */}
        <form
          onSubmit={handleCreateRoom}
          className="space-y-3 rounded-2xl border border-slate-800 bg-[#131a2a] p-4"
        >
          <label
            htmlFor="display-name"
            className="block text-xs font-bold uppercase tracking-wider text-slate-400"
          >
            Your Name
          </label>
          <input
            id="display-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={16}
            placeholder="e.g. Alex"
            autoComplete="nickname"
            className="min-h-[48px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-base text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={creating}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-base font-bold text-white shadow-lg shadow-indigo-950/50 transition hover:bg-indigo-500 disabled:opacity-50"
          >
            <Plus className="h-5 w-5" />
            <span>{creating ? 'Creating room…' : 'Create Room'}</span>
          </button>
        </form>

        {/* Join by Code */}
        <form
          onSubmit={handleJoinByCode}
          className="space-y-3 rounded-2xl border border-slate-800 bg-[#131a2a] p-4"
        >
          <label
            htmlFor="room-code"
            className="block text-xs font-bold uppercase tracking-wider text-slate-400"
          >
            Join with Code
          </label>
          <div className="flex gap-2">
            <input
              id="room-code"
              type="text"
              value={joinCode}
              onChange={(e) =>
                setJoinCode(e.target.value.toUpperCase().slice(0, 5))
              }
              maxLength={5}
              placeholder="ABCDE"
              autoCapitalize="characters"
              autoCorrect="off"
              className="min-h-[48px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 font-mono text-lg font-bold tracking-[0.2em] text-white uppercase placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
            />
            <button
              type="submit"
              className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-5 text-sm font-bold text-white transition hover:bg-slate-700"
            >
              <span>Join</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-sm font-medium text-rose-200"
          >
            {error}
          </p>
        )}

        {/* Pass-and-Play */}
        <Link
          href="/local"
          className="flex min-h-[56px] w-full items-center justify-between rounded-2xl border border-slate-800 bg-[#131a2a] px-4 py-3 transition hover:border-indigo-500/50"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">Pass-and-Play</p>
              <p className="text-xs text-slate-400">
                Play together on one shared phone — works offline
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>

        {/* How to Play */}
        <section className="rounded-2xl border border-slate-800 bg-[#131a2a]">
          <button
            type="button"
            onClick={() => setShowRules((v) => !v)}
            className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-slate-200"
          >
            <span className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-indigo-400" />
              How to Play
            </span>
            {showRules ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>
          {showRules && (
            <ol className="space-y-2 border-t border-slate-800 px-4 py-3.5 text-xs leading-relaxed text-slate-300">
              <li>
                <strong className="text-white">1. Secret roles:</strong> 3–15
                players join. Everyone gets the same secret word except the
                imposter(s).
              </li>
              <li>
                <strong className="text-white">2. Clue circle:</strong> Take
                turns giving one clue about the word without naming it.
              </li>
              <li>
                <strong className="text-white">3. Discuss &amp; vote:</strong>{' '}
                Talk it out and vote for who you think is faking it.
              </li>
              <li>
                <strong className="text-white">4. Final guess:</strong> If
                caught, imposters get 30 seconds to guess the word and steal the
                win!
              </li>
            </ol>
          )}
        </section>
      </div>

      <footer className="text-center text-xs text-slate-500">
        3–15 players · No sign-up · Free &amp; browser-only
      </footer>
    </main>
  );
}
