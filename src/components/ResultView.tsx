'use client';

import {
  ArrowRight,
  RotateCcw,
  ShieldCheck,
  Trophy,
  VenetianMask,
} from 'lucide-react';
import type { PublicRoomState, RoundResultPayload } from '@/shared/types';

interface ResultViewProps {
  room: PublicRoomState;
  playerId: string;
  result: RoundResultPayload;
  onPlayAgain: () => void;
  busy: boolean;
}

export function ResultView({
  room,
  playerId,
  result,
  onPlayAgain,
  busy,
}: ResultViewProps) {
  const isHost = room.hostId === playerId;
  const playersById = new Map(room.players.map((p) => [p.id, p]));
  const imposterSet = new Set(result.imposterIds);
  const crewWon = result.winner === 'crew';

  const sortedPlayers = [...room.players].sort((a, b) => b.score - a.score);
  const guessEntries = Object.entries(result.guesses);
  const voteEntries = Object.entries(result.votes);

  return (
    <div className="space-y-5">
      {/* Winner Banner */}
      <div
        className={`rounded-2xl border-2 p-5 text-center ${
          crewWon
            ? 'border-emerald-500/60 bg-gradient-to-b from-emerald-950/70 to-[#131a2a]'
            : 'border-rose-500/60 bg-gradient-to-b from-rose-950/70 to-[#131a2a]'
        }`}
      >
        <div
          className={`mx-auto mb-2.5 flex h-14 w-14 items-center justify-center rounded-full ${
            crewWon
              ? 'bg-emerald-500/20 text-emerald-400'
              : 'bg-rose-500/20 text-rose-400'
          }`}
        >
          {crewWon ? (
            <ShieldCheck className="h-8 w-8" />
          ) : (
            <VenetianMask className="h-8 w-8" />
          )}
        </div>
        <h2 className="text-2xl font-black tracking-tight text-white">
          {crewWon ? 'Crew Wins!' : 'Imposters Win!'}
        </h2>
        <p className="mt-1 text-sm text-slate-300">{result.winReason}</p>
      </div>

      {/* Secret Word & Imposters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-800 bg-[#131a2a] p-4">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
            Secret Word · {result.category}
          </p>
          <p className="mt-1 text-3xl font-black text-white">{result.word}</p>
        </div>

        <div className="border-t border-slate-800 pt-3">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-rose-400">
            {result.imposterIds.length === 1 ? 'The Imposter' : 'The Imposters'}
          </p>
          <div className="flex flex-wrap gap-2">
            {result.imposterIds.map((id) => (
              <span
                key={id}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-sm font-bold text-rose-200"
              >
                <VenetianMask className="h-4 w-4 text-rose-400" />
                {playersById.get(id)?.name ?? 'Left player'}
              </span>
            ))}
          </div>
        </div>

        {guessEntries.length > 0 && (
          <div className="border-t border-slate-800 pt-3">
            <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-amber-400">
              Final Guesses
            </p>
            <ul className="space-y-1 text-sm">
              {guessEntries.map(([id, text]) => (
                <li key={id} className="flex justify-between text-slate-200">
                  <span className="font-semibold">
                    {playersById.get(id)?.name ?? 'Imposter'}
                  </span>
                  <span className="font-mono text-amber-200">&ldquo;{text}&rdquo;</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Who Voted For Whom */}
      {voteEntries.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-[#131a2a] p-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">
            Votes
          </h3>
          <ul className="space-y-2 text-sm">
            {voteEntries.map(([voterId, suspectIds]) => (
              <li
                key={voterId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3 py-2"
              >
                <span className="font-semibold text-slate-200">
                  {playersById.get(voterId)?.name ?? 'Player'}
                </span>
                <span className="flex items-center gap-1.5 text-xs text-slate-300">
                  <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                  {suspectIds.map((sid) => {
                    const isImp = imposterSet.has(sid);
                    return (
                      <span
                        key={sid}
                        className={`rounded-md px-2 py-0.5 font-semibold ${
                          isImp
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {playersById.get(sid)?.name ?? 'Player'}
                      </span>
                    );
                  })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Scoreboard */}
      <section className="rounded-2xl border border-slate-800 bg-[#131a2a] p-4">
        <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
          <Trophy className="h-4 w-4 text-amber-400" />
          Room Scores
        </h3>
        <ul className="space-y-1.5">
          {sortedPlayers.map((p, idx) => (
            <li
              key={p.id}
              className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 text-sm"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-5 font-mono text-xs font-bold text-slate-500">
                  #{idx + 1}
                </span>
                <span className="font-semibold text-slate-100">
                  {p.name}
                  {p.id === playerId ? ' (You)' : ''}
                </span>
              </div>
              <span className="font-mono text-sm font-bold text-emerald-400">
                {result.scores[p.id] ?? p.score} pts
              </span>
            </li>
          ))}
        </ul>
      </section>

      {isHost ? (
        <button
          type="button"
          disabled={busy}
          onClick={onPlayAgain}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 text-base font-bold text-white shadow-lg shadow-indigo-950/50 transition hover:bg-indigo-500 disabled:opacity-50"
        >
          <RotateCcw className="h-5 w-5" />
          <span>Play Again</span>
        </button>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3.5 text-center text-sm text-slate-400">
          Waiting for the host to start another round…
        </div>
      )}
    </div>
  );
}
