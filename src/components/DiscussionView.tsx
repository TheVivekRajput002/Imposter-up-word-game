'use client';

import { MessageCircle, Vote } from 'lucide-react';
import type { PrivateRoundInfo, PublicRoomState } from '@/shared/types';
import { RevealCard } from './RevealCard';
import { TimerBar } from './TimerBar';

interface DiscussionViewProps {
  room: PublicRoomState;
  playerId: string;
  privateInfo: PrivateRoundInfo | null;
  serverTimeOffsetMs: number;
  onStartVoting: () => void;
  busy: boolean;
}

export function DiscussionView({
  room,
  playerId,
  privateInfo,
  serverTimeOffsetMs,
  onStartVoting,
  busy,
}: DiscussionViewProps) {
  const isHost = room.hostId === playerId;
  const round = room.round;
  if (!round) return null;

  const playersById = new Map(room.players.map((p) => [p.id, p]));

  return (
    <div className="space-y-5">
      <div className="space-y-1 text-center">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-300">
          <MessageCircle className="h-6 w-6" />
        </div>
        <p className="text-xs font-bold uppercase tracking-widest text-indigo-400">
          Discussion
        </p>
        <h2 className="text-2xl font-extrabold text-white">
          Who is the imposter?
        </h2>
        <p className="text-sm text-slate-400">
          Discuss the clues and figure out who doesn&apos;t know the word.
        </p>
      </div>

      <TimerBar
        endsAt={room.phaseEndsAt}
        serverTimeOffsetMs={serverTimeOffsetMs}
        label="Discussion time"
      />

      {/* Clue history in typed mode */}
      {room.settings.clueStyle === 'typed' && round.clues.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-[#131a2a] p-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">
            Clue History
          </h3>
          <ul className="space-y-2">
            {round.clues.map((entry, idx) => {
              const p = playersById.get(entry.playerId);
              return (
                <li
                  key={`${entry.playerId}-${idx}`}
                  className="flex items-baseline justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2 text-sm"
                >
                  <span className="shrink-0 font-semibold text-slate-300">
                    {p?.name ?? 'Player'}
                  </span>
                  <span className="text-right font-medium text-white">
                    {entry.text ? `"${entry.text}"` : '(skipped)'}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {privateInfo && <RevealCard info={privateInfo} compact />}

      {isHost ? (
        <button
          type="button"
          disabled={busy}
          onClick={onStartVoting}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 text-base font-bold text-white shadow-lg shadow-indigo-950/50 transition hover:bg-indigo-500 disabled:opacity-50"
        >
          <Vote className="h-5 w-5" />
          <span>Start Voting Now</span>
        </button>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3.5 text-center text-sm text-slate-400">
          Host can start voting early, or wait for the timer.
        </div>
      )}
    </div>
  );
}
