import { promises as fs } from 'fs';
import path from 'path';
import { Redis } from '@upstash/redis';
import type { Room } from '@/shared/types';

const ROOM_TTL_SECONDS = 2 * 60 * 60; // 2 hours
const ROOM_KEY_PREFIX = 'imposter:room:';
const LOCK_KEY_PREFIX = 'imposter:lock:';

/**
 * Local fallback persistence directory. Used when Redis is not configured
 * so rooms survive dev-server restarts and are visible to every process
 * on the same machine (fixes "room not found" when joining from another
 * device while developing locally).
 */
const DATA_DIR =
  process.env.IMPOSTER_DATA_DIR ||
  path.join(process.cwd(), '.data', 'rooms');

function roomFilePath(code: string): string {
  return path.join(DATA_DIR, `${code.toUpperCase()}.json`);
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

export function isUsingRedis(): boolean {
  return getRedisClient() !== null;
}

function isExpired(room: Room): boolean {
  return Date.now() - room.lastActivityAt >= ROOM_TTL_SECONDS * 1000;
}

export async function getRoom(code: string): Promise<Room | null> {
  const normalized = code.toUpperCase();
  const redis = getRedisClient();

  if (redis) {
    const data = await redis.get<Room>(`${ROOM_KEY_PREFIX}${normalized}`);
    return data ?? null;
  }

  // File-based fallback: read from disk so every process sees the same data
  try {
    const raw = await fs.readFile(roomFilePath(normalized), 'utf8');
    const room = JSON.parse(raw) as Room;
    if (isExpired(room)) {
      await fs.unlink(roomFilePath(normalized)).catch(() => {});
      return null;
    }
    return room;
  } catch {
    return null;
  }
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

  await fs.mkdir(DATA_DIR, { recursive: true });
  const target = roomFilePath(normalized);
  const tmp = `${target}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(room));
  await fs.rename(tmp, target);
}

export async function deleteRoom(code: string): Promise<void> {
  const normalized = code.toUpperCase();
  const redis = getRedisClient();

  if (redis) {
    await redis.del(`${ROOM_KEY_PREFIX}${normalized}`);
    return;
  }

  await fs.unlink(roomFilePath(normalized)).catch(() => {});
}

export async function roomExists(code: string): Promise<boolean> {
  const room = await getRoom(code);
  return room !== null;
}

/**
 * Per-room async mutex for the local (file-based) mode. Without Redis there
 * was previously NO locking, so two simultaneous player actions (e.g. two
 * votes arriving together) could interleave at await points and one would
 * overwrite the other. A promise chain guarantees serial read-modify-write
 * per room code within this process.
 */
const localLocks = new Map<string, Promise<unknown>>();

/**
 * Runs a read-modify-write callback under a short per-room lock:
 * - Redis mode: distributed lock via SET NX
 * - Local mode: in-process promise-chain mutex
 */
export async function withRoomLock<T>(
  code: string,
  fn: () => Promise<T>
): Promise<T> {
  const redis = getRedisClient();
  if (!redis) {
    const key = code.toUpperCase();
    const previous = localLocks.get(key) ?? Promise.resolve();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    localLocks.set(
      key,
      previous.then(() => gate)
    );
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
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
