'use client';

import { use, useCallback, useEffect, useState, type FormEvent } from 'react';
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
import { CLIENT_EVENTS, SERVER_EVENTS } from '@/shared/events';
import type {
  AckResponse,
  CategoryInfo,
  PrivateRoundInfo,
  PublicRoomState,
  RoundResultPayload,
  Settings,
} from '@/shared/types';
import { getSocket } from '@/store/socket';
import {
  clearRoomSession,
  getRoomSession,
  getSavedDisplayName,
  saveDisplayName,
  saveRoomSession,
} from '@/store/storage';
import { useGameStore } from '@/store/useGameStore';

interface JoinAckData {
  code: string;
  playerId: string;
  token: string;
  state: PublicRoomState;
  privateInfo?: PrivateRoundInfo | null;
  result?: RoundResultPayload | null;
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
    setClosedReason,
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

  useEffect(() => {
    setJoinName(getSavedDisplayName());
  }, []);

  // Load categories from API (names and counts only)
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

  const attemptRejoin = useCallback(() => {
    const saved = getRoomSession(code);
    if (!saved) {
      setCheckingSession(false);
      return;
    }

    const socket = getSocket();
    socket.emit(
      CLIENT_EVENTS.ROOM_REJOIN,
      {
        code: saved.code,
        playerId: saved.playerId,
        token: saved.token,
      },
      (res: AckResponse<JoinAckData>) => {
        setCheckingSession(false);
        if (!res?.ok) {
          if (res?.error === 'Room expired') {
            clearRoomSession(code);
            setRoomExpired(true);
          } else {
            clearRoomSession(code);
          }
          return;
        }
        setRoomExpired(false);
        setPlayerId(res.data.playerId);
        setRoom(res.data.state);
        if (res.data.privateInfo) {
          setPrivateInfo(res.data.privateInfo);
        }
        if (res.data.result) {
          setResult(res.data.result);
        }
      }
    );
  }, [code, setPlayerId, setPrivateInfo, setResult, setRoom]);

  // Wire Socket.IO listeners & auto-rejoin
  useEffect(() => {
    const socket = getSocket();
    setConnected(socket.connected);

    const onConnect = () => {
      setConnected(true);
      attemptRejoin();
    };

    const onDisconnect = () => {
      setConnected(false);
    };

    const onRoomState = (nextState: PublicRoomState) => {
      if (nextState.code === code) {
        setRoom(nextState);
        setActionError(null);
      }
    };

    const onRoundPrivate = (info: PrivateRoundInfo) => {
      setPrivateInfo(info);
    };

    const onRoundResult = (payload: RoundResultPayload) => {
      setResult(payload);
    };

    const onRoomClosed = (payload: { reason?: string }) => {
      clearRoomSession(code);
      setClosedReason(payload?.reason ?? 'Room closed.');
    };

    const onRoomKicked = (payload: { reason?: string }) => {
      clearRoomSession(code);
      setKickedReason(payload?.reason ?? 'You were removed from the room.');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on(SERVER_EVENTS.ROOM_STATE, onRoomState);
    socket.on(SERVER_EVENTS.ROUND_PRIVATE, onRoundPrivate);
    socket.on(SERVER_EVENTS.ROUND_RESULT, onRoundResult);
    socket.on(SERVER_EVENTS.ROOM_CLOSED, onRoomClosed);
    socket.on(SERVER_EVENTS.ROOM_KICKED, onRoomKicked);

    if (socket.connected) {
      // If we already have matching room state from create, no need to block
      if (room?.code === code && playerId) {
        setCheckingSession(false);
      } else {
        attemptRejoin();
      }
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off(SERVER_EVENTS.ROOM_STATE, onRoomState);
      socket.off(SERVER_EVENTS.ROUND_PRIVATE, onRoundPrivate);
      socket.off(SERVER_EVENTS.ROUND_RESULT, onRoundResult);
      socket.off(SERVER_EVENTS.ROOM_CLOSED, onRoomClosed);
      socket.off(SERVER_EVENTS.ROOM_KICKED, onRoomKicked);
    };
  }, [
    attemptRejoin,
    code,
    playerId,
    room?.code,
    setClosedReason,
    setConnected,
    setKickedReason,
    setPrivateInfo,
    setResult,
    setRoom,
  ]);

  const emitAction = <T = undefined>(
    event: string,
    payload: unknown,
    onSuccess?: (data: T) => void
  ) => {
    setBusy(true);
    setActionError(null);
    const socket = getSocket();
    socket.emit(event, payload, (res: AckResponse<T>) => {
      setBusy(false);
      if (!res?.ok) {
        setActionError(res?.error ?? 'Action failed.');
        return;
      }
      onSuccess?.(res.data);
    });
  };

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = joinName.trim();
    if (!trimmed) {
      setActionError('Enter your name to join.');
      return;
    }
    saveDisplayName(trimmed);
    setBusy(true);
    setActionError(null);

    const socket = getSocket();
    socket.emit(
      CLIENT_EVENTS.ROOM_JOIN,
      { code, name: trimmed },
      (res: AckResponse<JoinAckData>) => {
        setBusy(false);
        if (!res?.ok) {
          if (res?.error === 'Room expired') {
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
      }
    );
  };

  const handleLeave = () => {
    const socket = getSocket();
    socket.emit(CLIENT_EVENTS.ROOM_LEAVE, {}, () => {
      clearRoomSession(code);
      resetRoom();
      router.push('/');
    });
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
      'This room no longer exists or the server restarted.';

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
          onClick={handleLeave}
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
            emitAction(CLIENT_EVENTS.ROOM_SETTINGS, patch)
          }
          onKick={(targetId: string) =>
            emitAction(CLIENT_EVENTS.ROOM_KICK, { playerId: targetId })
          }
          onStart={() => emitAction(CLIENT_EVENTS.GAME_START, {})}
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
              onClick={() => emitAction(CLIENT_EVENTS.GAME_READY, {})}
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
            emitAction(CLIENT_EVENTS.CLUE_SUBMIT, text !== undefined ? { text } : {})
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
          onStartVoting={() => emitAction(CLIENT_EVENTS.DISCUSSION_END, {})}
          busy={busy}
        />
      )}

      {(room.phase === 'voting' || room.phase === 'revote') && (
        <VoteGrid
          room={room}
          playerId={playerId}
          serverTimeOffsetMs={serverTimeOffsetMs}
          onCastVote={(suspectIds) =>
            emitAction(CLIENT_EVENTS.VOTE_CAST, { suspectIds })
          }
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
          onSubmitGuess={(text) =>
            emitAction(CLIENT_EVENTS.GUESS_SUBMIT, { text })
          }
          error={actionError}
          busy={busy}
        />
      )}

      {room.phase === 'result' && result && (
        <ResultView
          room={room}
          playerId={playerId}
          result={result}
          onPlayAgain={() => emitAction(CLIENT_EVENTS.GAME_PLAY_AGAIN, {})}
          busy={busy}
        />
      )}
    </main>
  );
}
