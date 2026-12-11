export type Phase =
  | 'lobby'
  | 'reveal'
  | 'clues'
  | 'discussion'
  | 'voting'
  | 'revote'
  | 'guess'
  | 'result';

export type ClueStyle = 'spoken' | 'typed';
export type TurnSeconds = 0 | 30 | 60;
export type DiscussionSeconds = 60 | 180 | 300;
export type Winner = 'crew' | 'imposters';

export interface Settings {
  imposterCount: number;
  categories: string[]; // empty = all
  imposterHint: boolean;
  clueStyle: ClueStyle;
  turnSeconds: TurnSeconds;
  discussionSeconds: DiscussionSeconds;
  finalGuess: boolean;
}

export interface Player {
  id: string; // public
  token: string; // secret, used to reconnect
  socketId: string | null;
  name: string;
  connected: boolean;
  score: number;
  joinedAt: number;
  lastSeenAt?: number;
}

export interface ClueEntry {
  playerId: string;
  text: string | null;
}

export interface Round {
  wordId: string;
  word: string;
  aliases: string[];
  category: string;
  imposterIds: string[];
  turnOrder: string[];
  turnIndex: number;
  ready: string[];
  clues: ClueEntry[];
  votes: Record<string, string[]>; // voter -> suspects
  lockedAccused: string[]; // suspects already locked in before a revote
  revoteCandidates: string[] | null;
  guesses: Record<string, string>;
  winner: Winner | null;
  winReason: string | null;
}

export interface Room {
  code: string; // 5 characters, no 0/O/1/I
  hostId: string;
  phase: Phase;
  phaseEndsAt: number | null; // server time, ms
  settings: Settings;
  players: Player[];
  round: Round | null;
  usedWordIds: string[]; // avoids repeats
  lastActivityAt: number;
}

export interface WordEntry {
  id: string;
  word: string;
  aliases: string[];
}

export interface WordPack {
  category: string;
  words: WordEntry[];
}

export interface CategoryInfo {
  id: string;
  name: string;
  count: number;
}

export interface PublicPlayer {
  id: string;
  name: string;
  connected: boolean;
  score: number;
  joinedAt: number;
}

export interface PublicRoundState {
  turnOrder: string[];
  turnIndex: number;
  currentTurnPlayerId: string | null;
  readyIds: string[];
  clues: ClueEntry[];
  votedIds: string[];
  votesNeeded: number;
  lockedAccused: string[];
  revoteCandidates: string[] | null;
  guessedIds: string[];
  imposterCount: number;
  categoryCount: number;
}

export interface PublicRoomState {
  code: string;
  hostId: string;
  phase: Phase;
  phaseEndsAt: number | null;
  serverTime: number;
  settings: Settings;
  players: PublicPlayer[];
  round: PublicRoundState | null;
  notice?: string | null;
}

export type PrivateRoundInfo =
  | { role: 'crew'; word: string; category: string }
  | { role: 'imposter'; hint?: string };

export interface RoundResultPayload {
  winner: Winner;
  winReason: string;
  word: string;
  category: string;
  imposterIds: string[];
  votes: Record<string, string[]>;
  guesses: Record<string, string>;
  scores: Record<string, number>;
  clues: ClueEntry[];
}

export type AckResponse<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface SessionCredentials {
  code: string;
  playerId: string;
  token: string;
}

export const DEFAULT_SETTINGS: Settings = {
  imposterCount: 1,
  categories: [],
  imposterHint: false,
  clueStyle: 'spoken',
  turnSeconds: 60,
  discussionSeconds: 180,
  finalGuess: true,
};

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 15;
export const MAX_CLUE_LENGTH = 40;
export const VOTING_SECONDS = 60;
export const FINAL_GUESS_SECONDS = 30;
export const DISCONNECT_SKIP_SECONDS = 30;
export const HOST_TRANSFER_SECONDS = 30;
