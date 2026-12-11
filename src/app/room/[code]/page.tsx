'use client';

import { use, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  LogOut,
  Plus,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { DiscussionView } from '@/components/DiscussionView';
import { FinalGuessView } from '@/components/FinalGuessView';
import { Lobby } from '@/components/Lobby';
import { ResultView } from '@/components/ResultView';
import { RevealCard } from '@/components/RevealCard';
import { TurnList } from '@/components/TurnList';
import { VoteGrid } from '@/components/VoteGrid';
import type {
  AckResponse,
  CategoryInfo,
  PrivateRoundInfo,
  PublicRoomState,
  RoundResultPayload,
  Settings,
} from '@/shared/types';
import {
  clearRoomSession,
  getRoomSession,
  getSavedDisplayName,
  saveDisplayName,
  saveRoomSession,
} from '@/store/storage';
import { useGameStore } from '@/store/useGameStore';

interface PollData {
  state: PublicRoomState;
  privateInfo: PrivateRoundInfo | null;
  result: RoundResultPayload | null;
  kicked: boolean;
  authenticated: boolean;
}

interface JoinData {
  code: string;
  playerId: string;
  token: string;
  state: PublicRoomState;
}

interface ActionData {
  state?: PublicRoomState;
  privateInfo?: PrivateRoundInfo | null;
  result?: RoundResultPayload | null;
  left?: boolean;
}

export default function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code: rawCode } = use(params);
  const code = rawCode.toUpperCase();
  const router = useRouter();

  const {
    connected,
    playerId,
    room,
    privateInfo,
    result,
    serverTimeOffsetMs,
    closedReason,
    kickedReason,
    notice,
    setConnected,
    setPlayerId,
    setRoom,
    setPrivateInfo,
    setResult,
    setKickedReason,
    clearNotice,
    resetRoom,
  } = useGameStore();

  const [joinName, setJoinName] = useState('');
  const [categories, setCategories] = useState<CategoryInfo[]>([]);
  const [checkingSession, setCheckingSession] = useState(true);
  const [roomExpired, setRoomExpired] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pollingRef = useRef(false);

  useEffect(() => {
    setJoinName(getSavedDisplayName());
  }, []);

  // Load categories (names and counts only)
  useEffect(() => {
    fetch('/api/categories')
      .then((res) => res.json())
      .then((data: { categories?: CategoryInfo[] }) => {
        if (Array.isArray(data.categories)) {
          setCategories(data.categories);
        }
      })
      .catch(() => {
        // Non-fatal
      });
  }, []);

  const fetchRoomState = useCallback(async () => {
    if (pollingRef.current) return;
    pollingRef.current = true;

    const saved = getRoomSession(code);
    const headers: Record<string, string> = {};
    if (saved) {
      headers['x-player-id'] = saved.playerId;
      headers['x-player-token'] = saved.token;
    }

    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(code)}`, {
        method: 'GET',
        headers,
        cache: 'no-store',
      });

      if (response.status === 404) {
        clearRoomSession(code);
        setRoomExpired(true);
        setCheckingSession(false);
        setConnected(true);
        return;
      }

      const json = (await response.json()) as AckResponse<PollData>;
      setConnected(true);

      if (!json.ok) {
        setCheckingSession(false);
        return;
      }

      const data = json.data;
      setRoomExpired(false);

      if (saved && data.kicked) {
        clearRoomSession(code);
        setKickedReason('You were removed from the room.');
        setCheckingSession(false);
        return;
      }

      if (saved && data.authenticated) {
        setPlayerId(saved.playerId);
      } else if (saved && !data.authenticated) {
        clearRoomSession(code);
        setPlayerId(null);
      }

      setRoom(data.state);
      if (data.privateInfo) {
        setPrivateInfo(data.privateInfo);
      }
      if (data.result) {
        setResult(data.result);
      }
      setCheckingSession(false);
    } catch {
      setConnected(false);
      setCheckingSession(false);
    } finally {
      pollingRef.current = false;
    }
  }, [
    code,
    setConnected,
    setKickedReason,
    setPlayerId,
    setPrivateInfo,
    setResult,
    setRoom,
  ]);

  // Poll room state every 1s (pauses in background tabs, refreshes immediately on focus)
  useEffect(() => {
    fetchRoomState();

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchRoomState();
    }, 1000);

    const onVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || !document.hidden) {
        fetchRoomState();
      }
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [fetchRoomState]);

  const sendAction = async (action: string, payload: unknown = {}) => {
    const saved = getRoomSession(code);
    if (!saved) {
      setActionError('Session expired. Please rejoin.');
      return;
    }

    setBusy(true);
    setActionError(null);

    try {
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/action`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-player-id': saved.playerId,
            'x-player-token': saved.token,
          },
          body: JSON.stringify({ action, payload }),
        }
      );

      const res = (await response.json()) as AckResponse<ActionData>;
      setBusy(false);

      if (!res?.ok) {
        if (response.status === 404) {
          clearRoomSession(code);
          setRoomExpired(true);
          return;
        }
        setActionError(res?.error ?? 'Action failed.');
        return;
      }

      if (res.data?.left) {
        clearRoomSession(code);
        resetRoom();
        router.push('/');
        return;
      }

      if (res.data?.state) {
        setRoom(res.data.state);
      }
      if (res.data?.privateInfo !== undefined) {
        setPrivateInfo(res.data.privateInfo);
      }
      if (res.data?.result !== undefined) {
        setResult(res.data.result);
      }
    } catch {
      setBusy(false);
      setActionError('Network error. Please try again.');
    }
  };

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = joinName.trim();
    if (!trimmed) {
      setActionError('Enter your name to join.');
      return;
    }
    saveDisplayName(trimmed);
    setBusy(true);
    setActionError(null);

    try {
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(code)}/join`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: trimmed }),
        }
      );
      const res = (await response.json()) as AckResponse<JoinData>;
      setBusy(false);

      if (!res?.ok) {
        if (response.status === 404 || res?.error === 'Room expired') {
          setRoomExpired(true);
        } else {
          setActionError(res?.error ?? 'Could not join room.');
        }
        return;
      }

      setRoomExpired(false);
      saveRoomSession({
        code: res.data.code,
        playerId: res.data.playerId,
        token: res.data.token,
      });
      setPlayerId(res.data.playerId);
      setRoom(res.data.state);
    } catch {
      setBusy(false);
      setActionError('Network error — could not join room.');
    }
  };

  // Room expired / closed / kicked states
  if (roomExpired || closedReason || kickedReason) {
    const title = kickedReason
      ? 'Removed from Room'
      : closedReason
      ? 'Room Closed'
      : 'Room Expired';
    const message =
      kickedReason ||
      closedReason ||
      'This room no longer exists or has expired.';

    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
          <AlertCircle className="h-7 w-7" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-2xl font-extrabold text-white">{title}</h1>
          <p className="max-w-xs text-sm text-slate-400">{message}</p>
        </div>
        <Link
          href="/"
          onClick={() => resetRoom()}
          className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 text-sm font-bold text-white transition hover:bg-indigo-500"
        >
          <Plus className="h-4 w-4" />
          <span>Create a New Room</span>
        </Link>
      </main>
    );
  }

  // Loading saved session
  if (checkingSession) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
        <p className="text-sm text-slate-400">Connecting to room {code}…</p>
      </main>
    );
  }

  // Not yet joined -> Join screen (name field + join button)
  if (!room || room.code !== code || !playerId) {
    return (
      <main className="flex flex-1 flex-col justify-center gap-6">
        <div className="space-y-2 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-400">
            Join Room
          </p>
          <h1 className="font-mono text-4xl font-black tracking-[0.2em] text-white">
            {code}
          </h1>
          <p className="text-sm text-slate-400">
            Enter your name to join the game.
          </p>
        </div>

        <form
          onSubmit={handleJoin}
          className="space-y-3 rounded-2xl border border-slate-800 bg-[#131a2a] p-4"
        >
          <label
            htmlFor="join-name"
            className="block text-xs font-bold uppercase tracking-wider text-slate-400"
          >
            Display Name
          </label>
          <input
            id="join-name"
            type="text"
            value={joinName}
            onChange={(e) => setJoinName(e.target.value)}
            maxLength={16}
            placeholder="Your name (1–16 chars)"
            autoFocus
            autoComplete="nickname"
            className="min-h-[48px] w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-base text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
          />

          {actionError && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-sm font-medium text-rose-200"
            >
              {actionError === 'Game in progress'
                ? 'Game in progress — you can join when the next lobby opens.'
                : actionError}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || !joinName.trim()}
            className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-indigo-600 px-4 text-base font-bold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {busy ? 'Joining…' : 'Join Room'}
          </button>
        </form>

        <Link
          href="/"
          className="text-center text-sm font-medium text-slate-400 hover:text-slate-200"
        >
          Back to Home
        </Link>
      </main>
    );
  }

  const isReady = room.round?.readyIds.includes(playerId) ?? false;
  const connectedParticipants = room.round
    ? room.players.filter(
        (p) => p.connected && room.round!.turnOrder.includes(p.id)
      ).length
    : 0;

  return (
    <main className="flex flex-1 flex-col gap-4">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-slate-800 px-2.5 py-1 font-mono text-sm font-bold tracking-widest text-white">
            {room.code}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              connected
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-rose-500/15 text-rose-300'
            }`}
          >
            {connected ? (
              <>
                <Wifi className="h-3 w-3" /> Live
              </>
            ) : (
              <>
                <WifiOff className="h-3 w-3" /> Reconnecting…
              </>
            )}
          </span>
        </div>

        <button
          type="button"
          onClick={() => sendAction('leave')}
          className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 text-xs font-semibold text-slate-300 transition hover:border-rose-500/40 hover:text-rose-300"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Leave</span>
        </button>
      </header>

      {/* Transient Notice Banner */}
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2.5 text-xs font-medium text-amber-200">
          <span>{notice}</span>
          <button
            type="button"
            onClick={clearNotice}
            aria-label="Dismiss notice"
            className="rounded p-1 hover:bg-amber-500/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Phase Router */}
      {room.phase === 'lobby' && (
        <Lobby
          room={room}
          playerId={playerId}
          categories={categories}
          onUpdateSettings={(patch: Partial<Settings>) =>
            sendAction('settings', patch)
          }
          onKick={(targetId: string) =>
            sendAction('kick', { playerId: targetId })
          }
          onStart={() => sendAction('start')}
          error={actionError}
          busy={busy}
        />
      )}

      {room.phase === 'reveal' && (
        <div className="space-y-5">
          <div className="space-y-1 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-400">
              Role Reveal
            </p>
            <h2 className="text-2xl font-extrabold text-white">
              Check your secret role
            </h2>
            <p className="text-sm text-slate-400">
              Hold the card below to peek. Tap ready when you&apos;ve got it.
            </p>
          </div>

          {privateInfo ? (
            <RevealCard info={privateInfo} />
          ) : (
            <div className="flex min-h-[220px] items-center justify-center rounded-2xl border border-slate-800 bg-[#131a2a] text-sm text-slate-400">
              Loading your role…
            </div>
          )}

          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#131a2a] px-4 py-2.5 text-sm">
            <span className="text-slate-400">Players ready</span>
            <span className="font-mono font-bold text-indigo-300">
              {room.round?.readyIds.length ?? 0} / {connectedParticipants}
            </span>
          </div>

          {isReady ? (
            <div className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/15 px-4 text-sm font-bold text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
              <span>Ready! Waiting for everyone else…</span>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => sendAction('ready')}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 text-base font-bold text-white shadow-lg shadow-indigo-950/50 transition hover:bg-indigo-500 disabled:opacity-50"
            >
              <CheckCircle2 className="h-5 w-5" />
              <span>I&apos;m Ready</span>
            </button>
          )}
        </div>
      )}

      {room.phase === 'clues' && (
        <TurnList
          room={room}
          playerId={playerId}
          privateInfo={privateInfo}
          serverTimeOffsetMs={serverTimeOffsetMs}
          onSubmitClue={(text) =>
            sendAction('clue', text !== undefined ? { text } : {})
          }
          error={actionError}
          busy={busy}
        />
      )}

      {room.phase === 'discussion' && (
        <DiscussionView
          room={room}
          playerId={playerId}
          privateInfo={privateInfo}
          serverTimeOffsetMs={serverTimeOffsetMs}
          onStartVoting={() => sendAction('discussionEnd')}
          busy={busy}
        />
      )}

      {(room.phase === 'voting' || room.phase === 'revote') && (
        <VoteGrid
          room={room}
          playerId={playerId}
          serverTimeOffsetMs={serverTimeOffsetMs}
          onCastVote={(suspectIds) => sendAction('vote', { suspectIds })}
          error={actionError}
          busy={busy}
        />
      )}

      {room.phase === 'guess' && (
        <FinalGuessView
          room={room}
          playerId={playerId}
          privateInfo={privateInfo}
          serverTimeOffsetMs={serverTimeOffsetMs}
          onSubmitGuess={(text) => sendAction('guess', { text })}
          error={actionError}
          busy={busy}
        />
      )}

      {room.phase === 'result' && result && (
        <ResultView
          room={room}
          playerId={playerId}
          result={result}
          onPlayAgain={() => sendAction('playAgain')}
          busy={busy}
        />
      )}
    </main>
  );
}
