'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2, MessageSquare, Mic, Send } from 'lucide-react';
import {
  MAX_CLUE_LENGTH,
  type PrivateRoundInfo,
  type PublicRoomState,
} from '@/shared/types';
import { RevealCard } from './RevealCard';
import { TimerBar } from './TimerBar';

interface TurnListProps {
  room: PublicRoomState;
  playerId: string;
  privateInfo: PrivateRoundInfo | null;
  serverTimeOffsetMs: number;
  onSubmitClue: (text?: string) => void;
  error: string | null;
  busy: boolean;
}

export function TurnList({
  room,
  playerId,
  privateInfo,
  serverTimeOffsetMs,
  onSubmitClue,
  error,
  busy,
}: TurnListProps) {
  const [clueInput, setClueInput] = useState('');
  const round = room.round;
  if (!round) return null;

  const isMyTurn = round.currentTurnPlayerId === playerId;
  const currentPlayer = room.players.find(
    (p) => p.id === round.currentTurnPlayerId
  );
  const clueMap = new Map(round.clues.map((c) => [c.playerId, c.text]));
  const playersById = new Map(room.players.map((p) => [p.id, p]));

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isMyTurn || busy) return;
    if (room.settings.clueStyle === 'typed') {
      const trimmed = clueInput.trim();
      if (!trimmed) return;
      onSubmitClue(trimmed);
      setClueInput('');
    } else {
      onSubmitClue();
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1 text-center">
        <p className="text-xs font-bold uppercase tracking-widest text-indigo-400">
          Clue Circle · Turn {Math.min(round.turnIndex + 1, round.turnOrder.length)} of{' '}
          {round.turnOrder.length}
        </p>
        <h2 className="text-xl font-extrabold text-white">
          {isMyTurn
            ? 'Your turn to give a clue!'
            : `${currentPlayer?.name ?? 'Player'}'s turn`}
        </h2>
      </div>

      {room.phaseEndsAt && (
        <TimerBar
          endsAt={room.phaseEndsAt}
          serverTimeOffsetMs={serverTimeOffsetMs}
          label="Turn timer"
        />
      )}

      {/* Action Area for Current Player */}
      {isMyTurn && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-2xl border border-indigo-500/50 bg-indigo-950/30 p-4"
        >
          {room.settings.clueStyle === 'typed' ? (
            <>
              <label className="block text-sm font-semibold text-slate-200">
                Type a short clue (don&apos;t say the secret word)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={clueInput}
                  onChange={(e) => setClueInput(e.target.value)}
                  maxLength={MAX_CLUE_LENGTH}
                  placeholder="Enter your clue…"
                  autoFocus
                  className="min-h-[48px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !clueInput.trim()}
                  className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl bg-indigo-600 px-4 font-bold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                  aria-label="Submit clue"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
              <p className="text-right text-xs text-slate-400">
                {clueInput.length}/{MAX_CLUE_LENGTH}
              </p>
            </>
          ) : (
            <div className="space-y-3 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-300">
                <Mic className="h-5 w-5" />
              </div>
              <p className="text-sm text-slate-200">
                Say your clue out loud to the group, then tap Done.
              </p>
              <button
                type="submit"
                disabled={busy}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-base font-bold text-white transition hover:bg-indigo-500 disabled:opacity-50"
              >
                <CheckCircle2 className="h-5 w-5" />
                <span>Done</span>
              </button>
            </div>
          )}
        </form>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-sm font-medium text-rose-200"
        >
          {error}
        </p>
      )}

      {/* Hold to peek at my word */}
      {privateInfo && <RevealCard info={privateInfo} compact />}

      {/* Turn Order List */}
      <section className="rounded-2xl border border-slate-800 bg-[#131a2a] p-4">
        <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
          <MessageSquare className="h-3.5 w-3.5 text-indigo-400" />
          Turn Order
        </h3>
        <ol className="space-y-2">
          {round.turnOrder.map((pid, index) => {
            const p = playersById.get(pid);
            const isCurrent = index === round.turnIndex;
            const isDone = index < round.turnIndex;
            const clueText = clueMap.get(pid);

            return (
              <li
                key={pid}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm ${
                  isCurrent
                    ? 'border-indigo-500/60 bg-indigo-500/15 text-white'
                    : isDone
                    ? 'border-slate-800 bg-slate-900/40 text-slate-400'
                    : 'border-slate-800/70 bg-slate-900/70 text-slate-300'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      isCurrent
                        ? 'bg-indigo-500 text-white'
                        : isDone
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {index + 1}
                  </span>
                  <span className="truncate font-semibold">
                    {p?.name ?? 'Player'}
                    {pid === playerId ? ' (You)' : ''}
                  </span>
                </div>

                <div className="shrink-0 text-right text-xs">
                  {isCurrent ? (
                    <span className="rounded-full bg-indigo-500/30 px-2 py-0.5 font-semibold text-indigo-200">
                      Speaking…
                    </span>
                  ) : isDone ? (
                    room.settings.clueStyle === 'typed' && clueText ? (
                      <span className="max-w-[160px] truncate font-medium text-slate-200">
                        &ldquo;{clueText}&rdquo;
                      </span>
                    ) : (
                      <span className="text-emerald-400">Done</span>
                    )
                  ) : (
                    <span className="text-slate-500">Waiting</span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
