import { NextResponse } from 'next/server';
import { createRoom, generateRoomCode, toPublicView } from '@/game/engine';
import { roomExists, saveRoom } from '@/lib/storage/roomRepository';
import { roomCreateSchema } from '@/shared/schemas';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid JSON body' },
      { status: 400 }
    );
  }

  const parsed = roomCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid name' },
      { status: 400 }
    );
  }

  // Generate a unique 5-char room code
  const tried = new Set<string>();
  let code = '';
  for (let i = 0; i < 20; i++) {
    const candidate = generateRoomCode(tried);
    tried.add(candidate);
    if (!(await roomExists(candidate))) {
      code = candidate;
      break;
    }
  }

  if (!code) {
    return NextResponse.json(
      { ok: false, error: 'Could not allocate room code. Please try again.' },
      { status: 503 }
    );
  }

  const now = Date.now();
  const { room, host } = createRoom(code, parsed.data.name, 'http', now);
  host.lastSeenAt = now;
  await saveRoom(room);

  return NextResponse.json(
    {
      ok: true,
      data: {
        code: room.code,
        playerId: host.id,
        token: host.token,
        state: toPublicView(room, now),
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
