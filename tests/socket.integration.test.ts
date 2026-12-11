import { createServer } from 'http';
import type { AddressInfo } from 'net';
import { Server } from 'socket.io';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { attachSocketHandlers, type SocketServerHandle } from '@/server/socketHandlers';
import { CLIENT_EVENTS, SERVER_EVENTS } from '@/shared/events';
import type {
  AckResponse,
  PrivateRoundInfo,
  PublicRoomState,
  RoundResultPayload,
} from '@/shared/types';

function emitAck<T>(
  socket: ClientSocket,
  event: string,
  payload: unknown
): Promise<AckResponse<T>> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: AckResponse<T>) => resolve(res));
  });
}

function connectClient(url: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const client = ioc(url, {
      transports: ['websocket'],
      forceNew: true,
    });
    client.on('connect', () => resolve(client));
    client.on('connect_error', reject);
  });
}

describe('Socket.IO integration & privacy', () => {
  let httpServer: ReturnType<typeof createServer>;
  let io: Server;
  let handle: SocketServerHandle;
  let baseUrl: string;

  beforeAll(async () => {
    httpServer = createServer();
    io = new Server(httpServer);
    handle = attachSocketHandlers(io);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    handle.cleanup();
    await new Promise<void>((resolve) => io.close(() => resolve()));
  });

  it('plays a complete 3-player round and never leaks the secret word to the imposter before result', async () => {
    const c1 = await connectClient(baseUrl);
    const c2 = await connectClient(baseUrl);
    const c3 = await connectClient(baseUrl);

    const receivedByClient = new Map<ClientSocket, { event: string; payload: unknown }[]>([
      [c1, []],
      [c2, []],
      [c3, []],
    ]);

    const privateByClient = new Map<ClientSocket, PrivateRoundInfo>();
    const latest: {
      state: PublicRoomState | null;
      result: RoundResultPayload | null;
    } = { state: null, result: null };

    for (const c of [c1, c2, c3]) {
      c.on(SERVER_EVENTS.ROOM_STATE, (state: PublicRoomState) => {
        latest.state = state;
        receivedByClient.get(c)!.push({ event: SERVER_EVENTS.ROOM_STATE, payload: state });
      });
      c.on(SERVER_EVENTS.ROUND_PRIVATE, (info: PrivateRoundInfo) => {
        privateByClient.set(c, info);
        receivedByClient.get(c)!.push({ event: SERVER_EVENTS.ROUND_PRIVATE, payload: info });
      });
      c.on(SERVER_EVENTS.ROUND_RESULT, (res: RoundResultPayload) => {
        latest.result = res;
      });
    }

    // 1. Create & join
    const createRes = await emitAck<{
      code: string;
      playerId: string;
      token: string;
      state: PublicRoomState;
    }>(c1, CLIENT_EVENTS.ROOM_CREATE, { name: 'Alice' });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;
    const code = createRes.data.code;

    // Cannot start with 1 player
    const failStart = await emitAck(c1, CLIENT_EVENTS.GAME_START, {});
    expect(failStart.ok).toBe(false);

    const join2 = await emitAck<{ playerId: string; token: string }>(
      c2,
      CLIENT_EVENTS.ROOM_JOIN,
      { code, name: 'Bob' }
    );
    const join3 = await emitAck<{ playerId: string; token: string }>(
      c3,
      CLIENT_EVENTS.ROOM_JOIN,
      { code, name: 'Cara' }
    );
    expect(join2.ok && join3.ok).toBe(true);
    if (!join2.ok || !join3.ok) return;

    // Non-host cannot update settings or start
    const badSettings = await emitAck(c2, CLIENT_EVENTS.ROOM_SETTINGS, {
      finalGuess: false,
    });
    expect(badSettings.ok).toBe(false);

    // Host disables final guess for quick crew win test
    const okSettings = await emitAck(c1, CLIENT_EVENTS.ROOM_SETTINGS, {
      finalGuess: false,
    });
    expect(okSettings.ok).toBe(true);

    // 2. Start game
    const startRes = await emitAck(c1, CLIENT_EVENTS.GAME_START, {});
    expect(startRes.ok).toBe(true);

    await new Promise((r) => setTimeout(r, 50));

    // Identify imposter & crew sockets
    const players = [
      { id: createRes.data.playerId, token: createRes.data.token, socket: c1 },
      { id: join2.data.playerId, token: join2.data.token, socket: c2 },
      { id: join3.data.playerId, token: join3.data.token, socket: c3 },
    ];

    const imposter = players.find(
      (p) => privateByClient.get(p.socket)?.role === 'imposter'
    );
    const crew = players.filter(
      (p) => privateByClient.get(p.socket)?.role === 'crew'
    );
    expect(imposter).toBeDefined();
    expect(crew.length).toBe(2);
    if (!imposter) return;

    const crewInfo = privateByClient.get(crew[0].socket);
    expect(crewInfo?.role).toBe('crew');
    const secretWord = crewInfo?.role === 'crew' ? crewInfo.word : '';
    expect(secretWord.length).toBeGreaterThan(0);

    // Test reconnect mid-round for crew[0]
    crew[0].socket.disconnect();
    await new Promise((r) => setTimeout(r, 30));
    const reconnected = await connectClient(baseUrl);
    const rejoinRes = await emitAck<{
      state: PublicRoomState;
      privateInfo: PrivateRoundInfo;
    }>(reconnected, CLIENT_EVENTS.ROOM_REJOIN, {
      code,
      playerId: crew[0].id,
      token: crew[0].token,
    });
    expect(rejoinRes.ok).toBe(true);
    if (rejoinRes.ok) {
      expect(rejoinRes.data.privateInfo.role).toBe('crew');
    }
    crew[0].socket = reconnected;
    reconnected.on(SERVER_EVENTS.ROOM_STATE, (state: PublicRoomState) => {
      latest.state = state;
    });
    reconnected.on(SERVER_EVENTS.ROUND_RESULT, (res: RoundResultPayload) => {
      latest.result = res;
    });

    // 3. Ready
    for (const p of players) {
      const r = await emitAck(p.socket, CLIENT_EVENTS.GAME_READY, {});
      expect(r.ok).toBe(true);
    }
    await new Promise((r) => setTimeout(r, 40));
    expect(latest.state?.phase).toBe('clues');

    // 4. Clues (in turn order)
    const turnOrder = latest.state?.round?.turnOrder ?? [];
    expect(turnOrder.length).toBe(3);

    // Wrong player cannot submit clue
    const notCurrent = players.find((p) => p.id !== turnOrder[0])!;
    const badTurn = await emitAck(notCurrent.socket, CLIENT_EVENTS.CLUE_SUBMIT, {});
    expect(badTurn.ok).toBe(false);

    for (const pid of turnOrder) {
      const p = players.find((x) => x.id === pid)!;
      const res = await emitAck(p.socket, CLIENT_EVENTS.CLUE_SUBMIT, {});
      expect(res.ok).toBe(true);
    }
    await new Promise((r) => setTimeout(r, 40));
    expect(latest.state?.phase).toBe('discussion');

    // 5. Host ends discussion -> voting
    const endRes = await emitAck(players[0].socket, CLIENT_EVENTS.DISCUSSION_END, {});
    expect(endRes.ok).toBe(true);

    // PRIVACY ASSERTION: Before result, NO message received by imposter contains the secret word!
    const imposterMessages = receivedByClient.get(imposter.socket) ?? [];
    const serialized = JSON.stringify(imposterMessages).toLowerCase();
    expect(serialized).not.toContain(secretWord.toLowerCase());

    // 6. Voting: both crew vote for imposter
    expect(
      (await emitAck(crew[0].socket, CLIENT_EVENTS.VOTE_CAST, { suspectIds: [imposter.id] })).ok
    ).toBe(true);
    expect(
      (await emitAck(crew[1].socket, CLIENT_EVENTS.VOTE_CAST, { suspectIds: [imposter.id] })).ok
    ).toBe(true);
    expect(
      (await emitAck(imposter.socket, CLIENT_EVENTS.VOTE_CAST, { suspectIds: [crew[0].id] })).ok
    ).toBe(true);

    await new Promise((r) => setTimeout(r, 50));
    expect(latest.state?.phase).toBe('result');
    expect(latest.result?.winner).toBe('crew');
    expect(latest.result?.word).toBe(secretWord);

    // 7. Play again
    const again = await emitAck(players[0].socket, CLIENT_EVENTS.GAME_PLAY_AGAIN, {});
    expect(again.ok).toBe(true);

    c1.disconnect();
    c2.disconnect();
    c3.disconnect();
    reconnected.disconnect();
  });
});
