import { NextResponse } from 'next/server';
import {
  reconcileRoom,
  toPrivateView,
  toPublicView,
  toRoundResult,
} from '@/game/engine';
import { getRoom, saveRoom, withRoomLock } from '@/lib/storage/roomRepository';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const code = rawCode.trim().toUpperCase();

  const playerId = request.headers.get('x-player-id');
  const token = request.headers.get('x-player-token');

  const responsePayload = await withRoomLock(code, async () => {
    const room = await getRoom(code);
    if (!room) {
      return { notFound: true as const };
    }

    const now = Date.now();
    let dirty = false;
    let authenticatedPlayerId: string | null = null;
    let kicked = false;

    if (playerId && token) {
      const player = room.players.find((p) => p.id === playerId);
      if (!player) {
        // Player had credentials for this room but is no longer in it (kicked or left)
        kicked = true;
      } else if (player.token === token) {
        authenticatedPlayerId = player.id;
        const wasDisconnected = !player.connected;
        const lastSeen = player.lastSeenAt ?? 0;
        // Refresh heartbeat at most every 4s (or immediately if reconnecting) to minimize writes
        if (wasDisconnected || now - lastSeen >= 4000) {
          player.connected = true;
          player.lastSeenAt = now;
          dirty = true;
        }
      }
    }

    const { changed, notice } = reconcileRoom(room, now);
    if (dirty || changed) {
      await saveRoom(room);
    }

    const state = toPublicView(room, now, notice);
    const privateInfo = authenticatedPlayerId
      ? toPrivateView(room, authenticatedPlayerId)
      : null;
    const result = toRoundResult(room);

    return {
      notFound: false as const,
      data: {
        state,
        privateInfo,
        result,
        kicked,
        authenticated: authenticatedPlayerId !== null,
      },
    };
  });

  if (responsePayload.notFound) {
    return NextResponse.json(
      { ok: false, error: 'Room not found' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(
    { ok: true, data: responsePayload.data },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
