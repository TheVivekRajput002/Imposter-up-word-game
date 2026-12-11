'use client';

import { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Play,
  Share2,
  SlidersHorizontal,
  UserX,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  MIN_PLAYERS,
  type CategoryInfo,
  type PublicRoomState,
  type Settings,
} from '@/shared/types';

interface LobbyProps {
  room: PublicRoomState;
  playerId: string;
  categories: CategoryInfo[];
  onUpdateSettings: (patch: Partial<Settings>) => void;
  onKick: (targetId: string) => void;
  onStart: () => void;
  error: string | null;
  busy: boolean;
}

export function Lobby({
  room,
  playerId,
  categories,
  onUpdateSettings,
  onKick,
  onStart,
  error,
  busy,
}: LobbyProps) {
  const [copied, setCopied] = useState(false);
  const isHost = room.hostId === playerId;
  const connectedCount = room.players.filter((p) => p.connected).length;
  const maxImposters = Math.max(1, Math.floor((Math.max(MIN_PLAYERS, room.players.length) - 1) / 3));
  const canStart = connectedCount >= MIN_PLAYERS && !busy;

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/room/${room.code}`
      : `/room/${room.code}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Join my Imposter game!',
          text: `Join room ${room.code} to play Imposter Word Game`,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    await handleCopyLink();
  };

  const toggleCategory = (catId: string) => {
    if (!isHost) return;
    const current = room.settings.categories;
    if (current.length === 0) {
      // Switching from "All" to specifically selecting this one
      onUpdateSettings({ categories: [catId] });
      return;
    }
    if (current.includes(catId)) {
      const next = current.filter((c) => c !== catId);
      onUpdateSettings({ categories: next }); // empty = all
    } else {
      const next = [...current, catId];
      // If all categories selected, normalize to empty (= all)
      onUpdateSettings({
        categories: next.length >= categories.length ? [] : next,
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Room Code Card */}
      <div className="rounded-2xl border border-slate-800 bg-[#131a2a] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Room Code
            </p>
            <p className="mt-0.5 font-mono text-3xl font-black tracking-[0.2em] text-white">
              {room.code}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-700"
              aria-label="Copy invite link"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" />
                  <span className="text-emerald-300">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-indigo-400" />
                  <span>Copy</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleNativeShare}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-indigo-600 px-3 text-white transition hover:bg-indigo-500"
              aria-label="Share invite link"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Players List */}
      <section className="rounded-2xl border border-slate-800 bg-[#131a2a] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-300">
            <Users className="h-4 w-4 text-indigo-400" />
            Players ({room.players.length}/15)
          </h2>
          {connectedCount < MIN_PLAYERS && (
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
              Need {MIN_PLAYERS - connectedCount} more
            </span>
          )}
        </div>

        <ul className="space-y-2">
          {room.players.map((p) => {
            const isPlayerHost = p.id === room.hostId;
            const isMe = p.id === playerId;
            return (
              <li
                key={p.id}
                className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3 py-2 ${
                  isMe
                    ? 'border-indigo-500/40 bg-indigo-500/10'
                    : 'border-slate-800 bg-slate-900/60'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="truncate font-semibold text-slate-100">
                    {p.name}
                  </span>
                  {isMe && (
                    <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-300">
                      You
                    </span>
                  )}
                  {isPlayerHost && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300">
                      <Crown className="h-3 w-3" />
                      Host
                    </span>
                  )}
                  {!p.connected && (
                    <span className="inline-flex items-center gap-1 rounded bg-slate-700/70 px-1.5 py-0.5 text-[11px] font-medium text-slate-400">
                      <WifiOff className="h-3 w-3" />
                      Offline
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {p.score > 0 && (
                    <span className="font-mono text-xs font-bold text-emerald-400">
                      {p.score} pts
                    </span>
                  )}
                  {isHost && !isMe && (
                    <button
                      type="button"
                      onClick={() => onKick(p.id)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-400"
                      aria-label={`Kick ${p.name}`}
                      title={`Kick ${p.name}`}
                    >
                      <UserX className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Settings */}
      <section className="space-y-4 rounded-2xl border border-slate-800 bg-[#131a2a] p-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-300">
            <SlidersHorizontal className="h-4 w-4 text-indigo-400" />
            Game Settings
          </h2>
          {!isHost && (
            <span className="text-xs text-slate-400">Host controls</span>
          )}
        </div>

        {/* Imposters count */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-slate-100">Imposters</p>
            <p className="text-xs text-slate-400">Max {maxImposters} for current group</p>
          </div>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4].map((count) => {
              if (count > maxImposters && count !== room.settings.imposterCount) {
                return null;
              }
              const active = room.settings.imposterCount === count;
              return (
                <button
                  key={count}
                  type="button"
                  disabled={!isHost || count > maxImposters}
                  onClick={() => onUpdateSettings({ imposterCount: count })}
                  className={`min-h-[44px] min-w-[44px] rounded-xl text-sm font-bold transition ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-50'
                  }`}
                >
                  {count}
                </button>
              );
            })}
          </div>
        </div>

        {/* Categories */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-100">Categories</p>
            {isHost && room.settings.categories.length > 0 && (
              <button
                type="button"
                onClick={() => onUpdateSettings({ categories: [] })}
                className="text-xs font-semibold text-indigo-400 hover:text-indigo-300"
              >
                Select all
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!isHost}
              onClick={() => onUpdateSettings({ categories: [] })}
              className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold transition ${
                room.settings.categories.length === 0
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-60'
              }`}
            >
              All Categories
            </button>
            {categories.map((cat) => {
              const selected = room.settings.categories.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  disabled={!isHost}
                  onClick={() => toggleCategory(cat.id)}
                  className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold transition ${
                    selected
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-60'
                  }`}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Clue style */}
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-100">Clue style</p>
          <div className="grid grid-cols-2 gap-1.5">
            {(['spoken', 'typed'] as const).map((style) => (
              <button
                key={style}
                type="button"
                disabled={!isHost}
                onClick={() => onUpdateSettings({ clueStyle: style })}
                className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold capitalize transition ${
                  room.settings.clueStyle === style
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-60'
                }`}
              >
                {style}
              </button>
            ))}
          </div>
        </div>

        {/* Turn timer */}
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-100">Turn timer</p>
          <div className="flex gap-1.5">
            {([0, 30, 60] as const).map((sec) => (
              <button
                key={sec}
                type="button"
                disabled={!isHost}
                onClick={() => onUpdateSettings({ turnSeconds: sec })}
                className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold transition ${
                  room.settings.turnSeconds === sec
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-60'
                }`}
              >
                {sec === 0 ? 'Off' : `${sec}s`}
              </button>
            ))}
          </div>
        </div>

        {/* Discussion timer */}
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-100">Discussion</p>
          <div className="flex gap-1.5">
            {([60, 180, 300] as const).map((sec) => (
              <button
                key={sec}
                type="button"
                disabled={!isHost}
                onClick={() => onUpdateSettings({ discussionSeconds: sec })}
                className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold transition ${
                  room.settings.discussionSeconds === sec
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-60'
                }`}
              >
                {sec / 60}m
              </button>
            ))}
          </div>
        </div>

        {/* Toggles */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            disabled={!isHost}
            onClick={() =>
              onUpdateSettings({ imposterHint: !room.settings.imposterHint })
            }
            className="flex min-h-[48px] w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2 text-left transition hover:border-slate-700 disabled:opacity-75"
          >
            <div>
              <p className="text-sm font-semibold text-slate-100">Imposter hint</p>
              <p className="text-xs text-slate-400">Show category name to imposters</p>
            </div>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                room.settings.imposterHint
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {room.settings.imposterHint ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            disabled={!isHost}
            onClick={() =>
              onUpdateSettings({ finalGuess: !room.settings.finalGuess })
            }
            className="flex min-h-[48px] w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2 text-left transition hover:border-slate-700 disabled:opacity-75"
          >
            <div>
              <p className="text-sm font-semibold text-slate-100">Final guess</p>
              <p className="text-xs text-slate-400">Caught imposters get 30s to guess the word</p>
            </div>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                room.settings.finalGuess
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {room.settings.finalGuess ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>
      </section>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-sm font-medium text-rose-200"
        >
          {error}
        </p>
      )}

      {/* Start Button */}
      {isHost ? (
        <button
          type="button"
          disabled={!canStart}
          onClick={onStart}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 text-base font-bold text-white shadow-lg shadow-indigo-950/50 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
        >
          <Play className="h-5 w-5 fill-current" />
          <span>
            {connectedCount < MIN_PLAYERS
              ? `Waiting for ${MIN_PLAYERS}+ players`
              : 'Start Game'}
          </span>
        </button>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3.5 text-center text-sm text-slate-400">
          Waiting for the host to start the game…
        </div>
      )}
    </div>
  );
}
