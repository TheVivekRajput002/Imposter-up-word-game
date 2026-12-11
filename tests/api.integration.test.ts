import { describe, expect, it } from 'vitest';
import { POST as createRoomRoute } from '@/app/api/rooms/route';
import { GET as getRoomRoute } from '@/app/api/rooms/[code]/route';
import { POST as joinRoomRoute } from '@/app/api/rooms/[code]/join/route';
import { POST as actionRoute } from '@/app/api/rooms/[code]/action/route';
import type {
  PrivateRoundInfo,
  PublicRoomState,
  RoundResultPayload,
} from '@/shared/types';

function makeJsonRequest(
  url: string,
  method: string,
  body?: unknown,
  headers: Record<string, string> = {}
): Request {
  return new Request(url, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('Vercel HTTP API room flow & privacy', () => {
  it('runs a full 3-player round via Next.js Route Handlers without leaking the word to the imposter', async () => {
    // 1. Create room
    const createRes = await createRoomRoute(
      makeJsonRequest('http://localhost/api/rooms', 'POST', { name: 'Alice' })
    );
    const created = (await createRes.json()) as {
      ok: boolean;
      data: { code: string; playerId: string; token: string; state: PublicRoomState };
    };
    expect(created.ok).toBe(true);
    const { code } = created.data;

    const p1 = { id: created.data.playerId, token: created.data.token };

    // 2. Join 2 more players
    const join2Res = await joinRoomRoute(
      makeJsonRequest(`http://localhost/api/rooms/${code}/join`, 'POST', {
        name: 'Bob',
      }),
      { params: Promise.resolve({ code }) }
    );
    const j2 = (await join2Res.json()) as {
      ok: boolean;
      data: { playerId: string; token: string };
    };
    expect(j2.ok).toBe(true);
    const p2 = { id: j2.data.playerId, token: j2.data.token };

    const join3Res = await joinRoomRoute(
      makeJsonRequest(`http://localhost/api/rooms/${code}/join`, 'POST', {
        name: 'Cara',
      }),
      { params: Promise.resolve({ code }) }
    );
    const j3 = (await join3Res.json()) as {
      ok: boolean;
      data: { playerId: string; token: string };
    };
    expect(j3.ok).toBe(true);
    const p3 = { id: j3.data.playerId, token: j3.data.token };

    const players = [p1, p2, p3];

    const sendAction = async (
      player: { id: string; token: string },
      action: string,
      payload: unknown = {}
    ) => {
      const res = await actionRoute(
        makeJsonRequest(
          `http://localhost/api/rooms/${code}/action`,
          'POST',
          { action, payload },
          { 'x-player-id': player.id, 'x-player-token': player.token }
        ),
        { params: Promise.resolve({ code }) }
      );
      return (await res.json()) as {
        ok: boolean;
        error?: string;
        data?: {
          state: PublicRoomState;
          privateInfo: PrivateRoundInfo | null;
          result: RoundResultPayload | null;
        };
      };
    };

    const pollAs = async (player: { id: string; token: string }) => {
      const res = await getRoomRoute(
        makeJsonRequest(`http://localhost/api/rooms/${code}`, 'GET', undefined, {
          'x-player-id': player.id,
          'x-player-token': player.token,
        }),
        { params: Promise.resolve({ code }) }
      );
      return (await res.json()) as {
        ok: boolean;
        data: {
          state: PublicRoomState;
          privateInfo: PrivateRoundInfo | null;
          result: RoundResultPayload | null;
          authenticated: boolean;
        };
      };
    };

    // Disable final guess for direct crew win check
    expect((await sendAction(p1, 'settings', { finalGuess: false })).ok).toBe(true);

    // 3. Start game
    expect((await sendAction(p1, 'start')).ok).toBe(true);

    // Poll as each player to discover roles
    const polls = await Promise.all(players.map((p) => pollAs(p)));
    const imposterIdx = polls.findIndex(
      (p) => p.data.privateInfo?.role === 'imposter'
    );
    expect(imposterIdx).toBeGreaterThanOrEqual(0);

    const imposter = players[imposterIdx];
    const crew = players.filter((_, idx) => idx !== imposterIdx);
    const crewPoll = polls.find((p) => p.data.privateInfo?.role === 'crew')!;
    const secretWord =
      crewPoll.data.privateInfo?.role === 'crew'
        ? crewPoll.data.privateInfo.word
        : '';
    expect(secretWord.length).toBeGreaterThan(0);

    // PRIVACY: Imposter's poll response must NOT contain the secret word
    expect(JSON.stringify(polls[imposterIdx]).toLowerCase()).not.toContain(
      secretWord.toLowerCase()
    );

    // 4. Ready
    for (const p of players) {
      expect((await sendAction(p, 'ready')).ok).toBe(true);
    }

    const cluesPoll = await pollAs(p1);
    expect(cluesPoll.data.state.phase).toBe('clues');

    // 5. Clues
    for (const pid of cluesPoll.data.state.round!.turnOrder) {
      const actor = players.find((p) => p.id === pid)!;
      expect((await sendAction(actor, 'clue')).ok).toBe(true);
    }

    // 6. End discussion -> voting
    expect((await sendAction(p1, 'discussionEnd')).ok).toBe(true);

    // 7. Vote out imposter
    expect((await sendAction(crew[0], 'vote', { suspectIds: [imposter.id] })).ok).toBe(true);
    expect((await sendAction(crew[1], 'vote', { suspectIds: [imposter.id] })).ok).toBe(true);
    const finalVote = await sendAction(imposter, 'vote', { suspectIds: [crew[0].id] });
    expect(finalVote.ok).toBe(true);
    expect(finalVote.data?.state.phase).toBe('result');
    expect(finalVote.data?.result?.winner).toBe('crew');
    expect(finalVote.data?.result?.word).toBe(secretWord);
  });
});
