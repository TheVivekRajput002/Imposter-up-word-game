'use client';

import { create } from 'zustand';
import type {
  PrivateRoundInfo,
  PublicRoomState,
  RoundResultPayload,
} from '@/shared/types';

interface GameStoreState {
  connected: boolean;
  playerId: string | null;
  room: PublicRoomState | null;
  privateInfo: PrivateRoundInfo | null;
  result: RoundResultPayload | null;
  serverTimeOffsetMs: number;
  closedReason: string | null;
  kickedReason: string | null;
  notice: string | null;

  setConnected: (connected: boolean) => void;
  setPlayerId: (playerId: string | null) => void;
  setRoom: (room: PublicRoomState | null) => void;
  setPrivateInfo: (info: PrivateRoundInfo | null) => void;
  setResult: (result: RoundResultPayload | null) => void;
  setClosedReason: (reason: string | null) => void;
  setKickedReason: (reason: string | null) => void;
  clearNotice: () => void;
  resetRoom: () => void;
}

export const useGameStore = create<GameStoreState>((set) => ({
  connected: false,
  playerId: null,
  room: null,
  privateInfo: null,
  result: null,
  serverTimeOffsetMs: 0,
  closedReason: null,
  kickedReason: null,
  notice: null,

  setConnected: (connected) => set({ connected }),
  setPlayerId: (playerId) => set({ playerId }),

  setRoom: (room) =>
    set((state) => {
      if (!room) {
        return { room: null };
      }
      const offset = room.serverTime - Date.now();
      const clearedForLobby =
        room.phase === 'lobby'
          ? { privateInfo: null, result: null }
          : {};
      return {
        room,
        serverTimeOffsetMs: offset,
        notice: room.notice ?? state.notice,
        ...clearedForLobby,
      };
    }),

  setPrivateInfo: (privateInfo) => set({ privateInfo }),
  setResult: (result) => set({ result }),
  setClosedReason: (closedReason) => set({ closedReason }),
  setKickedReason: (kickedReason) => set({ kickedReason }),
  clearNotice: () => set({ notice: null }),

  resetRoom: () =>
    set({
      playerId: null,
      room: null,
      privateInfo: null,
      result: null,
      closedReason: null,
      kickedReason: null,
      notice: null,
    }),
}));
