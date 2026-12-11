'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Lock, Vote } from 'lucide-react';
import type { PublicRoomState } from '@/shared/types';
import { TimerBar } from './TimerBar';

interface VoteGridProps {
  room: PublicRoomState;
  playerId: string;
  serverTimeOffsetMs: number;
  onCastVote: (suspectIds: string[]) => void;
  error: string | null;
  busy: boolean;
}

export function VoteGrid({
  room,
  playerId,
  serverTimeOffsetMs,
  onCastVote,
  error,
  busy,
}: VoteGridProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const round = room.round;

  // Clear local selection when transitioning between voting and revote
  useEffect(() => {
    setSelected([]);
  }, [room.phase]);

  if (!round) return null;

  const isRevote = room.phase === 'revote';
  const spotsNeeded = round.votesNeeded;
  const hasVoted = round.votedIds.includes(playerId);
  const connectedParticipants = room.players.filter(
    (p) => p.connected && round.turnOrder.includes(p.id)
  );
  const totalVoters = connectedParticipants.length;

  const candidateIds =
    isRevote && round.revoteCandidates
      ? round.revoteCandidates
      : round.turnOrder;
  const candidates = room.players.filter((p) => candidateIds.includes(p.id));
  const lockedPlayers = room.players.filter((p) =>
    round.lockedAccused.includes(p.id)
  );

  const toggleSuspect = (targetId: string) => {
    if (hasVoted || targetId === playerId) return;
    setSelected((prev) => {
      if (prev.includes(targetId)) {
        return prev.filter((id) => id !== targetId);
      }
      if (spotsNeeded === 1) {
        return [targetId];
      }
      if (prev.length >= spotsNeeded) {
        return [...prev.slice(1), targetId];
      }
      return [...prev, targetId];
    });
  };

  const canSubmit = !hasVoted && !busy && selected.length === spotsNeeded;

  return (
    <div className="space-y-4">
      <div className="space-y-1 text-center">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
          {isRevote ? 'Tiebreaker Revote' : 'Voting'}
        </p>
        <h2 className="text-2xl font-extrabold text-white">
          {isRevote
            ? 'Vote among the tied players'
            : `Select ${spotsNeeded} ${spotsNeeded === 1 ? 'suspect' : 'suspects'}`}
        </h2>
        <p className="text-sm text-slate-400">
          {isRevote
            ? 'A second tie means the imposters win!'
            : 'Votes stay secret until everyone locks in.'}
        </p>
      </div>

      <TimerBar
        endsAt={room.phaseEndsAt}
        serverTimeOffsetMs={serverTimeOffsetMs}
        label="Voting ends in"
      />

      {isRevote && lockedPlayers.length > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Already accused:{' '}
            <strong>{lockedPlayers.map((p) => p.name).join(', ')}</strong>
          </span>
        </div>
      )}

      {/* Progress */}
      <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#131a2a] px-4 py-2.5 text-sm">
        <span className="text-slate-400">Votes locked in</span>
        <span className="font-mono font-bold text-indigo-300">
          {round.votedIds.length} of {totalVoters} voted
        </span>
      </div>

      {/* Candidate Cards */}
      <div className="grid grid-cols-1 gap-2.5">
        {candidates.map((candidate) => {
          const isSelf = candidate.id === playerId;
          const isPicked = selected.includes(candidate.id);
          return (
            <button
              key={candidate.id}
              type="button"
              disabled={isSelf || hasVoted}
              onClick={() => toggleSuspect(candidate.id)}
              className={`flex min-h-[54px] w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition ${
                isPicked
                  ? 'border-rose-500 bg-rose-500/20 text-white shadow-md shadow-rose-950/40'
                  : isSelf
                  ? 'cursor-not-allowed border-slate-800/60 bg-slate-900/40 text-slate-500'
                  : 'border-slate-800 bg-[#131a2a] text-slate-100 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold ${
                    isPicked
                      ? 'border-rose-400 bg-rose-500 text-white'
                      : 'border-slate-600 bg-slate-900 text-transparent'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                </span>
                <span className="font-semibold">
                  {candidate.name}
                  {isSelf ? ' (You — cannot self-vote)' : ''}
                </span>
              </div>
              {isPicked && (
                <span className="rounded-full bg-rose-500/30 px-2.5 py-0.5 text-xs font-bold text-rose-200">
                  Suspect
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-sm font-medium text-rose-200"
        >
          {error}
        </p>
      )}

      {hasVoted ? (
        <div className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 px-4 text-sm font-bold text-emerald-300">
          <Lock className="h-4 w-4" />
          <span>Vote locked in! Waiting for others…</span>
        </div>
      ) : (
        <button
          type="button"
          disabled={!canSubmit}
          onClick={() => onCastVote(selected)}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 text-base font-bold text-white shadow-lg shadow-rose-950/50 transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
        >
          <Vote className="h-5 w-5" />
          <span>
            Lock In Vote ({selected.length}/{spotsNeeded})
          </span>
        </button>
      )}
    </div>
  );
}
