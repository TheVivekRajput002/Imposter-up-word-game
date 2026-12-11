import type { Server, Socket } from 'socket.io';
import {
  castVote,
  createRoom,
  endDiscussion,
  generateRoomCode,
  joinRoom,
  kickPlayer,
  markPlayerReady,
  playAgain,
  rejoinRoom,
  removePlayer,
  resolveGuessTimeout,
  resolveVoting,
  skipCurrentTurn,
  startGame,
  submitClue,
  submitGuess,
  toPrivateView,
  toPublicView,
  toRoundResult,
  transferHost,
  updateSettings,
} from '@/game/engine';
import { CLIENT_EVENTS, SERVER_EVENTS } from '@/shared/events';
import {
  clueSubmitSchema,
  emptyPayloadSchema,
  guessSubmitSchema,
  roomCreateSchema,
  roomJoinSchema,
  roomKickSchema,
  roomRejoinSchema,
  roomSettingsSchema,
  voteCastSchema,
} from '@/shared/schemas';
import {
  DISCONNECT_SKIP_SECONDS,
  HOST_TRANSFER_SECONDS,
  type AckResponse,
  type Room,
} from '@/shared/types';
import { SlidingWindowLimiter } from './rateLimit';
import { RoomStore } from './roomStore';
import { RoomTimerManager } from './timers';

interface SocketSession {
  roomCode: string;
  playerId: string;
}

export interface SocketServerHandle {
  store: RoomStore;
  timers: RoomTimerManager;
  cleanup: () => void;
}

export function attachSocketHandlers(io: Server): SocketServerHandle {
  const store = new RoomStore();
  const timers = new RoomTimerManager();
  const socketSessions = new Map<string, SocketSession>();

  // Rate limiters:
  // - Per IP: max 20 room create/join attempts per minute
  // - Per socket: max 30 events per 10 seconds
  const ipJoinLimiter = new SlidingWindowLimiter(20, 60_000);
  const socketEventLimiter = new SlidingWindowLimiter(30, 10_000);

  function safeAck<T>(
    ack: unknown,
    response: AckResponse<T>
  ): void {
    if (typeof ack === 'function') {
      (ack as (res: AckResponse<T>) => void)(response);
    }
  }

  function getClientIp(socket: Socket): string {
    const forwarded = socket.handshake.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.length > 0) {
      return forwarded.split(',')[0].trim();
    }
    return socket.handshake.address || 'unknown';
  }

  function broadcastRoomState(room: Room, notice: string | null = null): void {
    const publicState = toPublicView(room, Date.now(), notice);
    io.to(room.code).emit(SERVER_EVENTS.ROOM_STATE, publicState);
  }

  function broadcastRoundResult(room: Room): void {
    const result = toRoundResult(room);
    if (result) {
      io.to(room.code).emit(SERVER_EVENTS.ROUND_RESULT, result);
    }
  }

  function sendPrivateRoles(room: Room): void {
    for (const player of room.players) {
      if (!player.socketId) continue;
      const privateInfo = toPrivateView(room, player.id);
      if (privateInfo) {
        io.to(player.socketId).emit(SERVER_EVENTS.ROUND_PRIVATE, privateInfo);
      }
    }
  }

  function syncTimersForRoom(room: Room): void {
    timers.clearPhaseTimer(room.code);
    timers.clearDisconnectTurnTimer(room.code);

    if (room.phaseEndsAt !== null) {
      const delayMs = Math.max(0, room.phaseEndsAt - Date.now());
      timers.setPhaseTimer(room.code, delayMs, () => {
        handlePhaseTimeout(room.code);
      });
    }

    // If it's a disconnected player's turn in clues, schedule 30s skip
    if (room.phase === 'clues' && room.round) {
      const currentId = room.round.turnOrder[room.round.turnIndex];
      const currentPlayer = room.players.find((p) => p.id === currentId);
      if (currentPlayer && !currentPlayer.connected) {
        timers.setDisconnectTurnTimer(
          room.code,
          DISCONNECT_SKIP_SECONDS * 1000,
          () => {
            handleDisconnectedTurnSkip(room.code, currentId);
          }
        );
      }
    }
  }

  function handlePhaseTimeout(code: string): void {
    const room = store.get(code);
    if (!room) return;

    if (room.phase === 'clues') {
      const { skipped } = skipCurrentTurn(room);
      if (skipped) {
        syncTimersForRoom(room);
        broadcastRoomState(room);
      }
      return;
    }

    if (room.phase === 'discussion') {
      const res = endDiscussion(room, null);
      if (res.ok) {
        syncTimersForRoom(room);
        broadcastRoomState(room);
      }
      return;
    }

    if (room.phase === 'voting' || room.phase === 'revote') {
      const { nextPhase } = resolveVoting(room);
      syncTimersForRoom(room);
      broadcastRoomState(room);
      if (nextPhase === 'result') {
        broadcastRoundResult(room);
      }
      return;
    }

    if (room.phase === 'guess') {
      if (resolveGuessTimeout(room)) {
        syncTimersForRoom(room);
        broadcastRoomState(room);
        broadcastRoundResult(room);
      }
    }
  }

  function handleDisconnectedTurnSkip(code: string, playerId: string): void {
    const room = store.get(code);
    if (!room || room.phase !== 'clues' || !room.round) return;

    const currentId = room.round.turnOrder[room.round.turnIndex];
    if (currentId !== playerId) return;

    const player = room.players.find((p) => p.id === playerId);
    if (player && player.connected) return;

    skipCurrentTurn(room);
    syncTimersForRoom(room);
    broadcastRoomState(room);
  }

  function detachSocketFromCurrentRoom(socket: Socket, explicitLeave: boolean): void {
    const session = socketSessions.get(socket.id);
    if (!session) return;
    socketSessions.delete(socket.id);

    const room = store.get(session.roomCode);
    if (!room) return;

    socket.leave(room.code);

    if (explicitLeave) {
      const { removed, cancelledReason } = removePlayer(room, session.playerId);
      if (removed) {
        if (room.players.length === 0) {
          timers.clearAllForRoom(room.code);
          store.updateEmptyTracking(room);
        } else {
          if (cancelledReason) {
            timers.clearAllForRoom(room.code);
          } else {
            syncTimersForRoom(room);
          }
          store.updateEmptyTracking(room);
          broadcastRoomState(room, cancelledReason);
        }
      }
      return;
    }

    // Disconnected (hold seat for reconnect)
    const player = room.players.find((p) => p.id === session.playerId);
    if (!player || player.socketId !== socket.id) return;

    player.connected = false;
    player.socketId = null;
    store.updateEmptyTracking(room);

    // If host disconnected, transfer host after 30s
    if (room.hostId === player.id) {
      timers.setHostTransferTimer(
        room.code,
        HOST_TRANSFER_SECONDS * 1000,
        () => {
          const currentRoom = store.get(room.code);
          if (!currentRoom) return;
          const host = currentRoom.players.find(
            (p) => p.id === currentRoom.hostId
          );
          if (host && !host.connected) {
            const nextHost = transferHost(currentRoom);
            if (nextHost) {
              broadcastRoomState(
                currentRoom,
                `${nextHost.name} is now the host.`
              );
            }
          }
        }
      );
    }

    // If disconnected on their turn in clues, skip after 30s
    if (room.phase === 'clues' && room.round) {
      const currentId = room.round.turnOrder[room.round.turnIndex];
      if (currentId === player.id) {
        timers.setDisconnectTurnTimer(
          room.code,
          DISCONNECT_SKIP_SECONDS * 1000,
          () => {
            handleDisconnectedTurnSkip(room.code, player.id);
          }
        );
      }
    }

    broadcastRoomState(room);
  }

  // Periodic room cleanup & rate limiter pruning (every 60s)
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    const expired = store.findExpiredRooms(now);
    for (const { code, reason } of expired) {
      timers.clearAllForRoom(code);
      io.to(code).emit(SERVER_EVENTS.ROOM_CLOSED, { reason });
      store.delete(code);
    }
    ipJoinLimiter.prune(now);
    socketEventLimiter.prune(now);
  }, 60_000);

  io.on('connection', (socket: Socket) => {
    function checkSocketRate(ack: unknown): boolean {
      if (!socketEventLimiter.allow(socket.id)) {
        safeAck(ack, { ok: false, error: 'Too many requests. Please slow down.' });
        return false;
      }
      return true;
    }

    socket.on(CLIENT_EVENTS.ROOM_CREATE, (rawPayload: unknown, ack?: unknown) => {
      if (!checkSocketRate(ack)) return;
      if (!ipJoinLimiter.allow(getClientIp(socket))) {
        safeAck(ack, { ok: false, error: 'Too many room attempts. Try again shortly.' });
        return;
      }

      const parsed = roomCreateSchema.safeParse(rawPayload);
      if (!parsed.success) {
        safeAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid payload',
        });
        return;
      }

      detachSocketFromCurrentRoom(socket, false);

      const code = generateRoomCode(store.codes());
      const { room, host } = createRoom(code, parsed.data.name, socket.id);
      store.set(room);

      socket.join(room.code);
      socketSessions.set(socket.id, { roomCode: room.code, playerId: host.id });

      const publicState = toPublicView(room);
      safeAck(ack, {
        ok: true,
        data: {
          code: room.code,
          playerId: host.id,
          token: host.token,
          state: publicState,
        },
      });
      broadcastRoomState(room);
    });

    socket.on(CLIENT_EVENTS.ROOM_JOIN, (rawPayload: unknown, ack?: unknown) => {
      if (!checkSocketRate(ack)) return;
      if (!ipJoinLimiter.allow(getClientIp(socket))) {
        safeAck(ack, { ok: false, error: 'Too many join attempts. Try again shortly.' });
        return;
      }

      const parsed = roomJoinSchema.safeParse(rawPayload);
      if (!parsed.success) {
        safeAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid payload',
        });
        return;
      }

      const room = store.get(parsed.data.code);
      if (!room) {
        safeAck(ack, { ok: false, error: 'Room expired' });
        return;
      }

      detachSocketFromCurrentRoom(socket, false);

      const joined = joinRoom(room, parsed.data.name, socket.id);
      if (!joined.ok) {
        safeAck(ack, { ok: false, error: joined.error });
        return;
      }

      store.updateEmptyTracking(room);
      socket.join(room.code);
      socketSessions.set(socket.id, {
        roomCode: room.code,
        playerId: joined.data.id,
      });

      const publicState = toPublicView(room);
      safeAck(ack, {
        ok: true,
        data: {
          code: room.code,
          playerId: joined.data.id,
          token: joined.data.token,
          state: publicState,
        },
      });
      broadcastRoomState(room);
    });

    socket.on(CLIENT_EVENTS.ROOM_REJOIN, (rawPayload: unknown, ack?: unknown) => {
      if (!checkSocketRate(ack)) return;

      const parsed = roomRejoinSchema.safeParse(rawPayload);
      if (!parsed.success) {
        safeAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid payload',
        });
        return;
      }

      const room = store.get(parsed.data.code);
      if (!room) {
        safeAck(ack, { ok: false, error: 'Room expired' });
        return;
      }

      const result = rejoinRoom(
        room,
        parsed.data.playerId,
        parsed.data.token,
        socket.id
      );
      if (!result.ok) {
        safeAck(ack, { ok: false, error: result.error });
        return;
      }

      // If player was host and reconnected in time, cancel host transfer
      if (room.hostId === result.data.id) {
        timers.clearHostTransferTimer(room.code);
      }

      // If it's currently their turn in clues, cancel disconnect skip timer
      if (
        room.phase === 'clues' &&
        room.round &&
        room.round.turnOrder[room.round.turnIndex] === result.data.id
      ) {
        timers.clearDisconnectTurnTimer(room.code);
      }

      store.updateEmptyTracking(room);
      socket.join(room.code);
      socketSessions.set(socket.id, {
        roomCode: room.code,
        playerId: result.data.id,
      });

      const publicState = toPublicView(room);
      const privateInfo = toPrivateView(room, result.data.id);
      const roundResult = toRoundResult(room);

      safeAck(ack, {
        ok: true,
        data: {
          code: room.code,
          playerId: result.data.id,
          token: result.data.token,
          state: publicState,
          privateInfo,
          result: roundResult,
        },
      });

      if (privateInfo) {
        socket.emit(SERVER_EVENTS.ROUND_PRIVATE, privateInfo);
      }
      if (roundResult) {
        socket.emit(SERVER_EVENTS.ROUND_RESULT, roundResult);
      }
      broadcastRoomState(room);
    });

    socket.on(CLIENT_EVENTS.ROOM_LEAVE, (rawPayload: unknown, ack?: unknown) => {
      if (!checkSocketRate(ack)) return;
      emptyPayloadSchema.safeParse(rawPayload);
      detachSocketFromCurrentRoom(socket, true);
      safeAck(ack, { ok: true, data: undefined });
    });

    socket.on(CLIENT_EVENTS.ROOM_SETTINGS, (rawPayload: unknown, ack?: unknown) => {
      if (!checkSocketRate(ack)) return;
      const session = socketSessions.get(socket.id);
      if (!session) {
        safeAck(ack, { ok: false, error: 'Not in a room' });
        return;
      }
      const room = store.get(session.roomCode);
      if (!room) {
        safeAck(ack, { ok: false, error: 'Room expired' });
        return;
      }

      const parsed = roomSettingsSchema.safeParse(rawPayload);
      if (!parsed.success) {
        safeAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid settings',
        });
        return;
      }

      const res = updateSettings(room, session.playerId, parsed.data);
      if (!res.ok) {
        safeAck(ack, { ok: false, error: res.error });
        return;
      }

      safeAck(ack, { ok: true, data: res.data });
      broadcastRoomState(room);
    });

    socket.on(CLIENT_EVENTS.ROOM_KICK, (rawPayload: unknown, ack?: unknown) => {
      if (!checkSocketRate(ack)) return;
      const session = socketSessions.get(socket.id);
      if (!session) {
        safeAck(ack, { ok: false, error: 'Not in a room' });
        return;
      }
      const room = store.get(session.roomCode);
      if (!room) {
        safeAck(ack, { ok: false, error: 'Room expired' });
        return;
      }

      const parsed = roomKickSchema.safeParse(rawPayload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Invalid player ID' });
        return;
      }

      const res = kickPlayer(room, session.playerId, parsed.data.playerId);
      if (!res.ok) {
        safeAck(ack, { ok: false, error: res.error });
        return;
      }

      const kicked = res.data;
      if (kicked.socketId) {
        const kickedSocket = io.sockets.sockets.get(kicked.socketId);
        if (kickedSocket) {
          kickedSocket.emit(SERVER_EVENTS.ROOM_KICKED, {
            reason: 'You were removed by the host.',
          });
          kickedSocket.leave(room.code);
          socketSessions.delete(kicked.socketId);
        }
      }

      safeAck(ack, { ok: true, data: undefined });
      broadcastRoomState(room);
    });

    socket.on(CLIENT_EVENTS.GAME_START, (rawPayload: unknown, ack?: unknown) => {
      if (!checkSocketRate(ack)) return;
      emptyPayloadSchema.safeParse(rawPayload);

      const session = socketSessions.get(socket.id);
      if (!session) {
        safeAck(ack, { ok: false, error: 'Not in a room' });
        return;
      }
      const room = store.get(session.roomCode);
      if (!room) {
        safeAck(ack, { ok: false, error: 'Room expired' });
        return;
      }

      const res = startGame(room, session.playerId);
      if (!res.ok) {
        safeAck(ack, { ok: false, error: res.error });
        return;
      }

      syncTimersForRoom(room);
      sendPrivateRoles(room);
      broadcastRoomState(room);
      safeAck(ack, { ok: true, data: undefined });
    });

    socket.on(CLIENT_EVENTS.GAME_READY, (rawPayload: unknown, ack?: unknown) => {
      if (!checkSocketRate(ack)) return;
      emptyPayloadSchema.safeParse(rawPayload);

      const session = socketSessions.get(socket.id);
      if (!session) {
        safeAck(ack, { ok: false, error: 'Not in a room' });
        return;
      }
      const room = store.get(session.roomCode);
      if (!room) {
        safeAck(ack, { ok: false, error: 'Room expired' });
        return;
      }

      const res = markPlayerReady(room, session.playerId);
      if (!res.ok) {
        safeAck(ack, { ok: false, error: res.error });
        return;
      }

      if (res.data.advancedToClues) {
        syncTimersForRoom(room);
      }
      broadcastRoomState(room);
      safeAck(ack, { ok: true, data: undefined });
    });

    socket.on(CLIENT_EVENTS.CLUE_SUBMIT, (rawPayload: unknown, ack?: unknown) => {
      if (!checkSocketRate(ack)) return;

      const session = socketSessions.get(socket.id);
      if (!session) {
        safeAck(ack, { ok: false, error: 'Not in a room' });
        return;
      }
      const room = store.get(session.roomCode);
      if (!room) {
        safeAck(ack, { ok: false, error: 'Room expired' });
        return;
      }

      const parsed = clueSubmitSchema.safeParse(rawPayload ?? {});
      if (!parsed.success) {
        safeAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid clue',
        });
        return;
      }

      const res = submitClue(room, session.playerId, parsed.data.text);
      if (!res.ok) {
        safeAck(ack, { ok: false, error: res.error });
        return;
      }

      syncTimersForRoom(room);
      broadcastRoomState(room);
      safeAck(ack, { ok: true, data: undefined });
    });

    socket.on(
      CLIENT_EVENTS.DISCUSSION_END,
      (rawPayload: unknown, ack?: unknown) => {
        if (!checkSocketRate(ack)) return;
        emptyPayloadSchema.safeParse(rawPayload);

        const session = socketSessions.get(socket.id);
        if (!session) {
          safeAck(ack, { ok: false, error: 'Not in a room' });
          return;
        }
        const room = store.get(session.roomCode);
        if (!room) {
          safeAck(ack, { ok: false, error: 'Room expired' });
          return;
        }

        const res = endDiscussion(room, session.playerId);
        if (!res.ok) {
          safeAck(ack, { ok: false, error: res.error });
          return;
        }

        syncTimersForRoom(room);
        broadcastRoomState(room);
        safeAck(ack, { ok: true, data: undefined });
      }
    );

    socket.on(CLIENT_EVENTS.VOTE_CAST, (rawPayload: unknown, ack?: unknown) => {
      if (!checkSocketRate(ack)) return;

      const session = socketSessions.get(socket.id);
      if (!session) {
        safeAck(ack, { ok: false, error: 'Not in a room' });
        return;
      }
      const room = store.get(session.roomCode);
      if (!room) {
        safeAck(ack, { ok: false, error: 'Room expired' });
        return;
      }

      const parsed = voteCastSchema.safeParse(rawPayload);
      if (!parsed.success) {
        safeAck(ack, {
          ok: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid vote',
        });
        return;
      }

      const res = castVote(room, session.playerId, parsed.data.suspectIds);
      if (!res.ok) {
        safeAck(ack, { ok: false, error: res.error });
        return;
      }

      if (res.data.resolved) {
        syncTimersForRoom(room);
      }
      broadcastRoomState(room);
      if (room.phase === 'result') {
        broadcastRoundResult(room);
      }
      safeAck(ack, { ok: true, data: undefined });
    });

    socket.on(
      CLIENT_EVENTS.GUESS_SUBMIT,
      (rawPayload: unknown, ack?: unknown) => {
        if (!checkSocketRate(ack)) return;

        const session = socketSessions.get(socket.id);
        if (!session) {
          safeAck(ack, { ok: false, error: 'Not in a room' });
          return;
        }
        const room = store.get(session.roomCode);
        if (!room) {
          safeAck(ack, { ok: false, error: 'Room expired' });
          return;
        }

        const parsed = guessSubmitSchema.safeParse(rawPayload);
        if (!parsed.success) {
          safeAck(ack, {
            ok: false,
            error: parsed.error.issues[0]?.message ?? 'Invalid guess',
          });
          return;
        }

        const res = submitGuess(room, session.playerId, parsed.data.text);
        if (!res.ok) {
          safeAck(ack, { ok: false, error: res.error });
          return;
        }

        if (res.data.finished) {
          syncTimersForRoom(room);
        }
        broadcastRoomState(room);
        if (room.phase === 'result') {
          broadcastRoundResult(room);
        }
        safeAck(ack, { ok: true, data: undefined });
      }
    );

    socket.on(
      CLIENT_EVENTS.GAME_PLAY_AGAIN,
      (rawPayload: unknown, ack?: unknown) => {
        if (!checkSocketRate(ack)) return;
        emptyPayloadSchema.safeParse(rawPayload);

        const session = socketSessions.get(socket.id);
        if (!session) {
          safeAck(ack, { ok: false, error: 'Not in a room' });
          return;
        }
        const room = store.get(session.roomCode);
        if (!room) {
          safeAck(ack, { ok: false, error: 'Room expired' });
          return;
        }

        const res = playAgain(room, session.playerId);
        if (!res.ok) {
          safeAck(ack, { ok: false, error: res.error });
          return;
        }

        syncTimersForRoom(room);
        broadcastRoomState(room);
        safeAck(ack, { ok: true, data: undefined });
      }
    );

    socket.on('disconnect', () => {
      socketEventLimiter.delete(socket.id);
      detachSocketFromCurrentRoom(socket, false);
    });
  });

  return {
    store,
    timers,
    cleanup: () => {
      clearInterval(cleanupInterval);
      timers.clearAll();
    },
  };
}
