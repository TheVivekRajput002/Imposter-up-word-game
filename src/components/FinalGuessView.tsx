'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2, Hourglass, Send, VenetianMask } from 'lucide-react';
import type { PrivateRoundInfo, PublicRoomState } from '@/shared/types';
import { TimerBar } from './TimerBar';

interface FinalGuessViewProps {
  room: PublicRoomState;
  playerId: string;
  privateInfo: PrivateRoundInfo | null;
  serverTimeOffsetMs: number;
  onSubmitGuess: (text: string) => void;
  error: string | null;
  busy: boolean;
}

export function FinalGuessView({
  room,
  playerId,
  privateInfo,
  serverTimeOffsetMs,
  onSubmitGuess,
  error,
  busy,
}: FinalGuessViewProps) {
  const [guess, setGuess] = useState('');
  const round = room.round;
  if (!round) return null;

  const isImposter = privateInfo?.role === 'imposter';
  const hasGuessed = round.guessedIds.includes(playerId);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = guess.trim();
    if (!trimmed || busy || hasGuessed) return;
    onSubmitGuess(trimmed);
    setGuess('');
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
          {isImposter ? (
            <VenetianMask className="h-7 w-7" />
          ) : (
            <Hourglass className="h-7 w-7 animate-pulse text-amber-400" />
          )}
        </div>
        <p className="text-xs font-bold uppercase tracking-widest text-rose-400">
          Final Guess
        </p>
        <h2 className="text-2xl font-extrabold text-white">
          {isImposter
            ? "You were caught! Last chance!"
            : 'Imposters caught!'}
        </h2>
        <p className="text-sm text-slate-400">
          {isImposter
            ? 'Guess the secret word correctly to steal the win.'
            : 'Waiting for the caught imposter to make their final guess…'}
        </p>
      </div>

      <TimerBar
        endsAt={room.phaseEndsAt}
        serverTimeOffsetMs={serverTimeOffsetMs}
        label="Final guess timer"
      />

      {isImposter ? (
        hasGuessed ? (
          <div className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-800/70 px-4 text-sm font-semibold text-slate-200">
            <CheckCircle2 className="h-5 w-5 text-indigo-400" />
            <span>Guess submitted! Waiting for result…</span>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="space-y-3 rounded-2xl border border-rose-500/50 bg-rose-950/30 p-4"
          >
            <label
              htmlFor="final-guess-input"
              className="block text-sm font-semibold text-rose-100"
            >
              What is the secret word?
            </label>
            <input
              id="final-guess-input"
              type="text"
              value={guess}
              onChange={(e) => setGuess(e.target.value)}
              maxLength={64}
              placeholder="Type your guess…"
              autoFocus
              className="min-h-[48px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-base text-white placeholder:text-slate-500 focus:border-rose-400 focus:outline-none"
            />
            {error && (
              <p role="alert" className="text-xs font-medium text-rose-300">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || !guess.trim()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-base font-bold text-white transition hover:bg-rose-500 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span>Submit Final Guess</span>
            </button>
          </form>
        )
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-[#131a2a] p-6 text-center">
          <p className="text-sm text-slate-300">
            Keep quiet! Don&apos;t accidentally give away the word before the
            timer runs out.
          </p>
        </div>
      )}
    </div>
  );
}
