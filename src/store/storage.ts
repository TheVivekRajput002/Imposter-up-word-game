'use client';

import type { SessionCredentials } from '@/shared/types';

const NAME_KEY = 'imposter:name';
const SESSION_PREFIX = 'imposter:room:';

export function getSavedDisplayName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveDisplayName(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NAME_KEY, name.trim());
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function getRoomSession(code: string): SessionCredentials | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(
      `${SESSION_PREFIX}${code.toUpperCase()}`
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionCredentials>;
    if (
      typeof parsed.playerId === 'string' &&
      typeof parsed.token === 'string'
    ) {
      return {
        code: code.toUpperCase(),
        playerId: parsed.playerId,
        token: parsed.token,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveRoomSession(creds: SessionCredentials): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${SESSION_PREFIX}${creds.code.toUpperCase()}`,
      JSON.stringify({
        playerId: creds.playerId,
        token: creds.token,
      })
    );
  } catch {
    // Ignore storage errors
  }
}

export function clearRoomSession(code: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${SESSION_PREFIX}${code.toUpperCase()}`);
  } catch {
    // Ignore storage errors
  }
}
