import { Redis } from '@upstash/redis';
import type { Room } from '@/shared/types';

const ROOM_TTL_SECONDS = 2 * 60 * 60; // 2 hours
const ROOM_KEY_PREFIX = 'imposter:room:';
const LOCK_KEY_PREFIX = 'imposter:lock:';

interface GlobalMemoryStore {
  __imposterRooms?: Map<string, Room>;
}

function getRedisClient(): Redis | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

  if (!url || !token) {
    return null;
  }

  return new Redis({ url, token });
}

function getMemoryMap(): Map<string, Room> {
  const g = globalThis as unknown as GlobalMemoryStore;
  if (!g.__imposterRooms) {
    g.__imposterRooms = new Map<string, Room>();
  }
  return g.__imposterRooms;
}

export function isUsingRedis(): boolean {
  return Boolean(
    (process.env.UPSTASH_REDIS_REST_URL &&
      process.env.UPSTASH_REDIS_REST_TOKEN) ||
      (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN)
  );
}

export async function getRoom(code: string): Promise<Room | null> {
  const normalized = code.toUpperCase();
  const redis = getRedisClient();

  if (redis) {
    const data = await redis.get<Room>(`${ROOM_KEY_PREFIX}${normalized}`);
    return data ?? null;
  }

  const room = getMemoryMap().get(normalized);
  if (!room) return null;

  // Enforce 2h idle TTL in memory mode too
  if (Date.now() - room.lastActivityAt >= ROOM_TTL_SECONDS * 1000) {
    getMemoryMap().delete(normalized);
    return null;
  }
  return room;
}

export async function saveRoom(room: Room): Promise<void> {
  const normalized = room.code.toUpperCase();
  const redis = getRedisClient();

  if (redis) {
    await redis.set(`${ROOM_KEY_PREFIX}${normalized}`, room, {
      ex: ROOM_TTL_SECONDS,
    });
    return;
  }

  getMemoryMap().set(normalized, room);
}

export async function deleteRoom(code: string): Promise<void> {
  const normalized = code.toUpperCase();
  const redis = getRedisClient();

  if (redis) {
    await redis.del(`${ROOM_KEY_PREFIX}${normalized}`);
    return;
  }

  getMemoryMap().delete(normalized);
}

export async function roomExists(code: string): Promise<boolean> {
  const room = await getRoom(code);
  return room !== null;
}

/**
 * Runs a read-modify-write callback under a short per-room lock when Redis is enabled,
 * preventing race conditions when multiple players vote or submit simultaneously.
 */
export async function withRoomLock<T>(
  code: string,
  fn: () => Promise<T>
): Promise<T> {
  const redis = getRedisClient();
  if (!redis) {
    return fn();
  }

  const lockKey = `${LOCK_KEY_PREFIX}${code.toUpperCase()}`;
  let acquired = false;

  for (let attempt = 0; attempt < 15; attempt++) {
    const res = await redis.set(lockKey, '1', { nx: true, px: 3000 });
    if (res === 'OK') {
      acquired = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 60));
  }

  try {
    return await fn();
  } finally {
    if (acquired) {
      await redis.del(lockKey).catch(() => {});
    }
  }
}
