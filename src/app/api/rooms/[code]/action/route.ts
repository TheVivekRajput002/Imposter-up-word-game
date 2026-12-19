import { NextResponse } from 'next/server';
import {
  castVote,
  endDiscussion,
  kickPlayer,
  markPlayerReady,
  playAgain,
  reconcileRoom,
  removePlayer,
  startGame,
  submitClue,
  submitGuess,
  toPrivateView,
  toPublicView,
  toRoundResult,
  updateSettings,
} from '@/game/engine';
import {
  deleteRoom,
  getRoom,
  saveRoom,
  withRoomLock,
} from '@/lib/storage/roomRepository';
import {
  clueSubmitSchema,
  guessSubmitSchema,
  roomKickSchema,
  roomSettingsSchema,
  voteCastSchema,
} from '@/shared/schemas';

export const dynamic = 'force-dynamic';

type ActionName =
  | 'leave'
  | 'settings'
  | 'kick'
  | 'start'
  | 'ready'
  | 'clue'
  | 'discussionEnd'
  | 'vote'
  | 'guess'
  | 'playAgain';

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const code = rawCode.trim().toUpperCase();

  const playerId = request.headers.get('x-player-id');
  const token = request.headers.get('x-player-token');

  if (!playerId || !token) {
    return NextResponse.json(
      { ok: false, error: 'Missing player credentials' },
      { status: 401 }
    );
  }

  let body: { action?: ActionName; payload?: unknown };
  try {
    body = (await request.json()) as { action?: ActionName; payload?: unknown };
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid JSON body' },
      { status: 400 }
    );
  }

  const action = body.action;
  const payload = body.payload ?? {};

  const outcome = await withRoomLock(code, async () => {
    const room = await getRoom(code);
    if (!room) {
      return { status: 404, body: { ok: false, error: 'Room not found' } };
    }

    const player = room.players.find((p) => p.id === playerId);
    if (!player || player.token !== token) {
      return {
        status: 401,
        body: { ok: false, error: 'Invalid session credentials' },
      };
    }

    const now = Date.now();
    player.connected = true;
    player.lastSeenAt = now;
    reconcileRoom(room, now);

    let notice: string | null = null;

    switch (action) {
      case 'leave': {
        const { cancelledReason } = removePlayer(room, playerId, now);
        notice = cancelledReason;
        if (room.players.length === 0) {
          await deleteRoom(room.code);
          return {
            status: 200,
            body: { ok: true, data: { left: true } },
          };
        }
        await saveRoom(room);
        return {
          status: 200,
          body: { ok: true, data: { left: true } },
        };
      }

      case 'settings': {
        const parsed = roomSettingsSchema.safeParse(payload);
        if (!parsed.success) {
          return {
            status: 400,
            body: {
              ok: false,
              error: parsed.error.issues[0]?.message ?? 'Invalid settings',
            },
          };
        }
        const res = updateSettings(room, playerId, parsed.data, now);
        if (!res.ok) {
          return { status: 400, body: { ok: false, error: res.error } };
        }
        break;
      }

      case 'kick': {
        const parsed = roomKickSchema.safeParse(payload);
        if (!parsed.success) {
          return {
            status: 400,
            body: { ok: false, error: 'Invalid player ID' },
          };
        }
        const res = kickPlayer(room, playerId, parsed.data.playerId, now);
        if (!res.ok) {
          return { status: 400, body: { ok: false, error: res.error } };
        }
        break;
      }

      case 'start': {
        const res = startGame(room, playerId, now);
        if (!res.ok) {
          return { status: 400, body: { ok: false, error: res.error } };
        }
        break;
      }

      case 'ready': {
        const res = markPlayerReady(room, playerId, now);
        if (!res.ok) {
          return { status: 400, body: { ok: false, error: res.error } };
        }
        break;
      }

      case 'clue': {
        const parsed = clueSubmitSchema.safeParse(payload);
        if (!parsed.success) {
          return {
            status: 400,
            body: {
              ok: false,
              error: parsed.error.issues[0]?.message ?? 'Invalid clue',
            },
          };
        }
        const res = submitClue(room, playerId, parsed.data.text, now);
        if (!res.ok) {
          return { status: 400, body: { ok: false, error: res.error } };
        }
        break;
      }

      case 'discussionEnd': {
        const res = endDiscussion(room, playerId, now);
        if (!res.ok) {
          return { status: 400, body: { ok: false, error: res.error } };
        }
        break;
      }

      case 'vote': {
        const parsed = voteCastSchema.safeParse(payload);
        if (!parsed.success) {
          return {
            status: 400,
            body: {
              ok: false,
              error: parsed.error.issues[0]?.message ?? 'Invalid vote',
            },
          };
        }
        const res = castVote(room, playerId, parsed.data.suspectIds, now);
        if (!res.ok) {
          return { status: 400, body: { ok: false, error: res.error } };
        }
        break;
      }

      case 'guess': {
        const parsed = guessSubmitSchema.safeParse(payload);
        if (!parsed.success) {
          return {
            status: 400,
            body: {
              ok: false,
              error: parsed.error.issues[0]?.message ?? 'Invalid guess',
            },
          };
        }
        const res = submitGuess(room, playerId, parsed.data.text, now);
        if (!res.ok) {
          return { status: 400, body: { ok: false, error: res.error } };
        }
        break;
      }

      case 'playAgain': {
        const res = playAgain(room, playerId, now);
        if (!res.ok) {
          return { status: 400, body: { ok: false, error: res.error } };
        }
        break;
      }

      default:
        return {
          status: 400,
          body: { ok: false, error: 'Unknown action' },
        };
    }

    await saveRoom(room);

    return {
      status: 200,
      body: {
        ok: true,
        data: {
          state: toPublicView(room, now, notice),
          privateInfo: toPrivateView(room, playerId),
          result: toRoundResult(room),
        },
      },
    };
  });

  return NextResponse.json(outcome.body, {
    status: outcome.status,
    headers: { 'Cache-Control': 'no-store' },
  });
}
