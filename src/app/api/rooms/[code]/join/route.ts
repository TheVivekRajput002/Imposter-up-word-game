import { NextResponse } from 'next/server';
import { joinRoom, reconcileRoom, toPublicView } from '@/game/engine';
import { getRoom, saveRoom, withRoomLock } from '@/lib/storage/roomRepository';
import { playerNameSchema } from '@/shared/schemas';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code: rawCode } = await context.params;
  const code = rawCode.trim().toUpperCase();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid JSON body' },
      { status: 400 }
    );
  }

  const nameParsed = playerNameSchema.safeParse(
    (body as { name?: unknown })?.name
  );
  if (!nameParsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: nameParsed.error.issues[0]?.message ?? 'Invalid name',
      },
      { status: 400 }
    );
  }

  const outcome = await withRoomLock(code, async () => {
    const room = await getRoom(code);
    if (!room) {
      return { status: 404, body: { ok: false, error: 'Room not found' } };
    }

    const now = Date.now();
    reconcileRoom(room, now);

    const joined = joinRoom(room, nameParsed.data, 'http', now);
    if (!joined.ok) {
      return { status: 400, body: { ok: false, error: joined.error } };
    }

    joined.data.lastSeenAt = now;
    await saveRoom(room);

    return {
      status: 200,
      body: {
        ok: true,
        data: {
          code: room.code,
          playerId: joined.data.id,
          token: joined.data.token,
          state: toPublicView(room, now),
        },
      },
    };
  });

  return NextResponse.json(outcome.body, {
    status: outcome.status,
    headers: { 'Cache-Control': 'no-store' },
  });
}
