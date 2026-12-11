import type { Room } from '@/shared/types';

export const EMPTY_ROOM_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const IDLE_ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export class RoomStore {
  private rooms = new Map<string, Room>();
  private emptySince = new Map<string, number>();

  get(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  has(code: string): boolean {
    return this.rooms.has(code.toUpperCase());
  }

  set(room: Room): void {
    this.rooms.set(room.code, room);
    this.updateEmptyTracking(room);
  }

  delete(code: string): boolean {
    this.emptySince.delete(code);
    return this.rooms.delete(code);
  }

  codes(): Set<string> {
    return new Set(this.rooms.keys());
  }

  size(): number {
    return this.rooms.size;
  }

  values(): IterableIterator<Room> {
    return this.rooms.values();
  }

  updateEmptyTracking(room: Room, now: number = Date.now()): void {
    const anyConnected = room.players.some((p) => p.connected);
    if (!anyConnected) {
      if (!this.emptySince.has(room.code)) {
        this.emptySince.set(room.code, now);
      }
    } else {
      this.emptySince.delete(room.code);
    }
  }

  findExpiredRooms(now: number = Date.now()): { code: string; reason: string }[] {
    const expired: { code: string; reason: string }[] = [];

    for (const room of this.rooms.values()) {
      const emptyAt = this.emptySince.get(room.code);
      if (emptyAt !== undefined && now - emptyAt >= EMPTY_ROOM_TTL_MS) {
        expired.push({
          code: room.code,
          reason: 'Room closed after being empty for 10 minutes.',
        });
        continue;
      }

      if (now - room.lastActivityAt >= IDLE_ROOM_TTL_MS) {
        expired.push({
          code: room.code,
          reason: 'Room closed after 2 hours of inactivity.',
        });
      }
    }

    return expired;
  }
}
