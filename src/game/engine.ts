import { randomBytes, randomInt, randomUUID } from 'crypto';
import {
  DEFAULT_SETTINGS,
  FINAL_GUESS_SECONDS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  VOTING_SECONDS,
  type Player,
  type PrivateRoundInfo,
  type PublicRoomState,
  type Room,
  type Round,
  type RoundResultPayload,
  type Settings,
  type Winner,
} from '@/shared/types';
import {
  applyRoundScores,
  clueContainsSecretWord,
  isGuessCorrect,
} from './scoring';
import { areAllImpostersFound, tallyVotes } from './votes';
import { getValidCategoryIds, pickRandomWord } from './words';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type EngineResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function maxImpostersForPlayerCount(playerCount: number): number {
  return Math.max(1, Math.floor((playerCount - 1) / 3));
}

export function generateRoomCode(
  existingCodes: Set<string>,
  randomFn: (max: number) => number = (max) => randomInt(0, max)
): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += ROOM_CODE_ALPHABET[randomFn(ROOM_CODE_ALPHABET.length)];
    }
    if (!existingCodes.has(code)) {
      return code;
    }
  }
  throw new Error('Failed to generate unique room code');
}

export function shuffleWithRandomInt<T>(
  items: readonly T[],
  randomFn: (max: number) => number = (max) => randomInt(0, max)
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomFn(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createPlayer(
  name: string,
  socketId: string | null,
  now: number = Date.now()
): Player {
  return {
    id: randomUUID().slice(0, 12),
    token: randomBytes(24).toString('hex'),
    socketId,
    name,
    connected: socketId !== null,
    score: 0,
    joinedAt: now,
    lastSeenAt: now,
  };
}

export function createRoom(
  code: string,
  hostName: string,
  socketId: string | null,
  now: number = Date.now()
): { room: Room; host: Player } {
  const host = createPlayer(hostName, socketId, now);
  const room: Room = {
    code,
    hostId: host.id,
    phase: 'lobby',
    phaseEndsAt: null,
    settings: { ...DEFAULT_SETTINGS, categories: [] },
    players: [host],
    round: null,
    usedWordIds: [],
    lastActivityAt: now,
  };
  return { room, host };
}

export function joinRoom(
  room: Room,
  name: string,
  socketId: string | null,
  now: number = Date.now()
): EngineResult<Player> {
  if (room.phase !== 'lobby') {
    return { ok: false, error: 'Game in progress' };
  }
  if (room.players.length >= MAX_PLAYERS) {
    return { ok: false, error: `Room is full (max ${MAX_PLAYERS} players)` };
  }

  const normalized = name.toLowerCase();
  const duplicate = room.players.some(
    (p) => p.name.toLowerCase() === normalized
  );
  if (duplicate) {
    return { ok: false, error: 'That name is already taken in this room' };
  }

  const player = createPlayer(name, socketId, now);
  room.players.push(player);
  room.lastActivityAt = now;
  return { ok: true, data: player };
}

export function rejoinRoom(
  room: Room,
  playerId: string,
  token: string,
  socketId: string | null,
  now: number = Date.now()
): EngineResult<Player> {
  const player = room.players.find((p) => p.id === playerId);
  if (!player || player.token !== token) {
    return { ok: false, error: 'Invalid session credentials' };
  }
  player.socketId = socketId;
  player.connected = true;
  room.lastActivityAt = now;
  return { ok: true, data: player };
}

export function updateSettings(
  room: Room,
  actorId: string,
  patch: Partial<Settings>,
  now: number = Date.now()
): EngineResult<Settings> {
  if (room.hostId !== actorId) {
    return { ok: false, error: 'Only the host can change settings' };
  }
  if (room.phase !== 'lobby') {
    return { ok: false, error: 'Settings can only be changed in the lobby' };
  }

  const validCategoryIds = getValidCategoryIds();
  const nextCategories =
    patch.categories !== undefined
      ? patch.categories.filter((c) => validCategoryIds.has(c))
      : room.settings.categories;

  const maxImposters = maxImpostersForPlayerCount(
    Math.max(MIN_PLAYERS, room.players.length)
  );
  const rawImposterCount = patch.imposterCount ?? room.settings.imposterCount;
  const clampedImposterCount = Math.min(
    Math.max(1, rawImposterCount),
    maxImposters
  );

  room.settings = {
    imposterCount: clampedImposterCount,
    categories: nextCategories,
    imposterHint: patch.imposterHint ?? room.settings.imposterHint,
    clueStyle: patch.clueStyle ?? room.settings.clueStyle,
    turnSeconds: patch.turnSeconds ?? room.settings.turnSeconds,
    discussionSeconds:
      patch.discussionSeconds ?? room.settings.discussionSeconds,
    finalGuess: patch.finalGuess ?? room.settings.finalGuess,
  };
  room.lastActivityAt = now;
  return { ok: true, data: room.settings };
}

export function kickPlayer(
  room: Room,
  actorId: string,
  targetId: string,
  now: number = Date.now()
): EngineResult<Player> {
  if (room.hostId !== actorId) {
    return { ok: false, error: 'Only the host can kick players' };
  }
  if (room.phase !== 'lobby') {
    return { ok: false, error: 'Players can only be kicked in the lobby' };
  }
  if (actorId === targetId) {
    return { ok: false, error: 'You cannot kick yourself' };
  }
  const idx = room.players.findIndex((p) => p.id === targetId);
  if (idx === -1) {
    return { ok: false, error: 'Player not found' };
  }
  const [removed] = room.players.splice(idx, 1);
  clampImposterCountToRoom(room);
  room.lastActivityAt = now;
  return { ok: true, data: removed };
}

export function removePlayer(
  room: Room,
  playerId: string,
  now: number = Date.now()
): { removed: Player | null; cancelledReason: string | null } {
  const idx = room.players.findIndex((p) => p.id === playerId);
  if (idx === -1) {
    return { removed: null, cancelledReason: null };
  }
  const [removed] = room.players.splice(idx, 1);
  room.lastActivityAt = now;

  // Transfer host immediately if host explicitly left
  if (room.hostId === playerId && room.players.length > 0) {
    transferHost(room);
  }

  clampImposterCountToRoom(room);

  const cancelledReason = checkAndCancelRoundIfInvalid(room, now);
  return { removed, cancelledReason };
}

export function transferHost(room: Room): Player | null {
  const connectedOthers = room.players
    .filter((p) => p.connected && p.id !== room.hostId)
    .sort((a, b) => a.joinedAt - b.joinedAt);

  if (connectedOthers.length > 0) {
    room.hostId = connectedOthers[0].id;
    return connectedOthers[0];
  }

  const anyOthers = room.players
    .filter((p) => p.id !== room.hostId)
    .sort((a, b) => a.joinedAt - b.joinedAt);

  if (anyOthers.length > 0) {
    room.hostId = anyOthers[0].id;
    return anyOthers[0];
  }

  return null;
}

function clampImposterCountToRoom(room: Room): void {
  const maxImposters = maxImpostersForPlayerCount(
    Math.max(MIN_PLAYERS, room.players.length)
  );
  if (room.settings.imposterCount > maxImposters) {
    room.settings.imposterCount = maxImposters;
  }
}

export function checkAndCancelRoundIfInvalid(
  room: Room,
  now: number = Date.now()
): string | null {
  if (room.phase === 'lobby' || room.phase === 'result' || !room.round) {
    return null;
  }

  const remainingPlayerIds = new Set(room.players.map((p) => p.id));

  if (room.players.length < MIN_PLAYERS) {
    room.phase = 'lobby';
    room.round = null;
    room.phaseEndsAt = null;
    room.lastActivityAt = now;
    return 'Round cancelled: fewer than 3 players remain.';
  }

  const remainingImposters = room.round.imposterIds.filter((id) =>
    remainingPlayerIds.has(id)
  );
  if (remainingImposters.length === 0) {
    room.phase = 'lobby';
    room.round = null;
    room.phaseEndsAt = null;
    room.lastActivityAt = now;
    return 'Round cancelled: no imposters remain.';
  }

  return null;
}

export function startGame(
  room: Room,
  actorId: string,
  now: number = Date.now(),
  randomFn: (max: number) => number = (max) => randomInt(0, max)
): EngineResult<Round> {
  if (room.hostId !== actorId) {
    return { ok: false, error: 'Only the host can start the game' };
  }
  if (room.phase !== 'lobby') {
    return { ok: false, error: 'Game has already started' };
  }

  const connectedPlayers = room.players.filter((p) => p.connected);
  if (connectedPlayers.length < MIN_PLAYERS) {
    return {
      ok: false,
      error: `Need at least ${MIN_PLAYERS} connected players to start`,
    };
  }

  const maxImposters = maxImpostersForPlayerCount(connectedPlayers.length);
  const imposterCount = Math.min(
    Math.max(1, room.settings.imposterCount),
    maxImposters
  );
  room.settings.imposterCount = imposterCount;

  const picked = pickRandomWord(
    room.settings.categories,
    room.usedWordIds,
    randomFn
  );
  if (picked.resetUsedWords) {
    room.usedWordIds = [];
  }
  room.usedWordIds.push(picked.entry.id);

  const shuffledForImposters = shuffleWithRandomInt(connectedPlayers, randomFn);
  const imposterIds = shuffledForImposters
    .slice(0, imposterCount)
    .map((p) => p.id);

  const turnOrder = shuffleWithRandomInt(
    connectedPlayers.map((p) => p.id),
    randomFn
  );

  const round: Round = {
    wordId: picked.entry.id,
    word: picked.entry.word,
    aliases: picked.entry.aliases,
    category: picked.category,
    imposterIds,
    turnOrder,
    turnIndex: 0,
    ready: [],
    clues: [],
    votes: {},
    lockedAccused: [],
    revoteCandidates: null,
    guesses: {},
    winner: null,
    winReason: null,
  };

  room.round = round;
  room.phase = 'reveal';
  room.phaseEndsAt = null;
  room.lastActivityAt = now;

  return { ok: true, data: round };
}

export function markPlayerReady(
  room: Room,
  playerId: string,
  now: number = Date.now()
): EngineResult<{ advancedToClues: boolean }> {
  if (room.phase !== 'reveal' || !room.round) {
    return { ok: false, error: 'Not in reveal phase' };
  }
  if (!room.round.turnOrder.includes(playerId)) {
    return { ok: false, error: 'You are not in this round' };
  }

  if (!room.round.ready.includes(playerId)) {
    room.round.ready.push(playerId);
  }
  room.lastActivityAt = now;

  const activeParticipants = getConnectedParticipants(room);
  const allReady = activeParticipants.every((p) =>
    room.round!.ready.includes(p.id)
  );

  if (allReady && activeParticipants.length > 0) {
    room.phase = 'clues';
    room.round.turnIndex = 0;
    room.phaseEndsAt =
      room.settings.turnSeconds > 0
        ? now + room.settings.turnSeconds * 1000
        : null;
    return { ok: true, data: { advancedToClues: true } };
  }

  return { ok: true, data: { advancedToClues: false } };
}

export function submitClue(
  room: Room,
  playerId: string,
  text: string | undefined,
  now: number = Date.now()
): EngineResult<{ advancedToDiscussion: boolean }> {
  if (room.phase !== 'clues' || !room.round) {
    return { ok: false, error: 'Not in clues phase' };
  }

  const currentPlayerId = room.round.turnOrder[room.round.turnIndex];
  if (currentPlayerId !== playerId) {
    return { ok: false, error: 'It is not your turn' };
  }

  let clueText: string | null = null;
  if (room.settings.clueStyle === 'typed') {
    const trimmed = (text ?? '').trim();
    if (!trimmed) {
      return { ok: false, error: 'Please enter a clue' };
    }

    // Security rule: reject crew clues containing the secret word or alias.
    // NEVER apply this check to imposters (a rejection would reveal the word).
    const isImposter = room.round.imposterIds.includes(playerId);
    if (
      !isImposter &&
      clueContainsSecretWord(trimmed, room.round.word, room.round.aliases)
    ) {
      return {
        ok: false,
        error: 'Your clue cannot contain the secret word!',
      };
    }
    clueText = trimmed;
  }

  room.round.clues.push({ playerId, text: clueText });
  room.lastActivityAt = now;

  const advancedToDiscussion = advanceClueTurn(room, now);
  return { ok: true, data: { advancedToDiscussion } };
}

export function skipCurrentTurn(
  room: Room,
  now: number = Date.now()
): { skipped: boolean; advancedToDiscussion: boolean } {
  if (room.phase !== 'clues' || !room.round) {
    return { skipped: false, advancedToDiscussion: false };
  }
  const currentPlayerId = room.round.turnOrder[room.round.turnIndex];
  if (!currentPlayerId) {
    return { skipped: false, advancedToDiscussion: false };
  }

  room.round.clues.push({ playerId: currentPlayerId, text: null });
  room.lastActivityAt = now;

  const advancedToDiscussion = advanceClueTurn(room, now);
  return { skipped: true, advancedToDiscussion };
}

function advanceClueTurn(room: Room, now: number): boolean {
  if (!room.round) return false;

  room.round.turnIndex += 1;

  // Skip players who completely left the room
  const existingIds = new Set(room.players.map((p) => p.id));
  while (
    room.round.turnIndex < room.round.turnOrder.length &&
    !existingIds.has(room.round.turnOrder[room.round.turnIndex])
  ) {
    room.round.turnIndex += 1;
  }

  if (room.round.turnIndex >= room.round.turnOrder.length) {
    room.phase = 'discussion';
    room.phaseEndsAt = now + room.settings.discussionSeconds * 1000;
    return true;
  }

  room.phaseEndsAt =
    room.settings.turnSeconds > 0
      ? now + room.settings.turnSeconds * 1000
      : null;
  return false;
}

export function endDiscussion(
  room: Room,
  actorId: string | null, // null when triggered by server timer
  now: number = Date.now()
): EngineResult<undefined> {
  if (room.phase !== 'discussion' || !room.round) {
    return { ok: false, error: 'Not in discussion phase' };
  }
  if (actorId !== null && room.hostId !== actorId) {
    return { ok: false, error: 'Only the host can start voting early' };
  }

  room.phase = 'voting';
  room.round.votes = {};
  room.round.lockedAccused = [];
  room.round.revoteCandidates = null;
  room.phaseEndsAt = now + VOTING_SECONDS * 1000;
  room.lastActivityAt = now;
  return { ok: true, data: undefined };
}

export function castVote(
  room: Room,
  voterId: string,
  suspectIds: string[],
  now: number = Date.now()
): EngineResult<{ resolved: boolean }> {
  if (
    (room.phase !== 'voting' && room.phase !== 'revote') ||
    !room.round
  ) {
    return { ok: false, error: 'Not in voting phase' };
  }

  if (!room.round.turnOrder.includes(voterId)) {
    return { ok: false, error: 'You are not a participant in this round' };
  }

  if (room.round.votes[voterId]) {
    return { ok: false, error: 'You have already voted' };
  }

  const uniqueSuspects = Array.from(new Set(suspectIds));
  const spotsNeeded =
    room.round.imposterIds.length - room.round.lockedAccused.length;

  if (uniqueSuspects.length !== spotsNeeded) {
    return {
      ok: false,
      error: `Select exactly ${spotsNeeded} ${spotsNeeded === 1 ? 'suspect' : 'suspects'}`,
    };
  }

  if (uniqueSuspects.includes(voterId)) {
    return { ok: false, error: 'You cannot vote for yourself' };
  }

  const eligibleCandidates = getEligibleVoteCandidates(room);
  const eligibleSet = new Set(eligibleCandidates);
  for (const suspectId of uniqueSuspects) {
    if (!eligibleSet.has(suspectId)) {
      return { ok: false, error: 'Invalid suspect selection' };
    }
  }

  room.round.votes[voterId] = uniqueSuspects;
  room.lastActivityAt = now;

  const activeParticipants = getConnectedParticipants(room);
  const allVoted = activeParticipants.every((p) => Boolean(room.round!.votes[p.id]));

  if (allVoted && activeParticipants.length > 0) {
    resolveVoting(room, now);
    return { ok: true, data: { resolved: true } };
  }

  return { ok: true, data: { resolved: false } };
}

export function resolveVoting(
  room: Room,
  now: number = Date.now()
): { nextPhase: Room['phase'] } {
  if (
    (room.phase !== 'voting' && room.phase !== 'revote') ||
    !room.round
  ) {
    return { nextPhase: room.phase };
  }

  const round = room.round;
  const eligibleCandidates = getEligibleVoteCandidates(room);
  const spotsNeeded = round.imposterIds.length - round.lockedAccused.length;

  const tally = tallyVotes(
    round.votes,
    eligibleCandidates,
    spotsNeeded,
    round.lockedAccused
  );

  room.lastActivityAt = now;

  if (tally.status === 'tie') {
    if (room.phase === 'voting') {
      // First tie -> revote among tied candidates
      room.phase = 'revote';
      round.lockedAccused = tally.lockedAccusedIds;
      round.revoteCandidates = tally.tiedCandidateIds;
      round.votes = {};
      room.phaseEndsAt = now + VOTING_SECONDS * 1000;
      return { nextPhase: 'revote' };
    }

    // Second tie -> imposters win
    finishRound(
      room,
      'imposters',
      'Voting ended in a second tie — imposters escaped!'
    );
    return { nextPhase: 'result' };
  }

  // Resolved without tie
  const foundAll = areAllImpostersFound(tally.accusedIds, round.imposterIds);
  if (!foundAll) {
    finishRound(
      room,
      'imposters',
      'The crew failed to identify all imposters.'
    );
    return { nextPhase: 'result' };
  }

  if (room.settings.finalGuess) {
    room.phase = 'guess';
    round.guesses = {};
    room.phaseEndsAt = now + FINAL_GUESS_SECONDS * 1000;
    return { nextPhase: 'guess' };
  }

  finishRound(room, 'crew', 'All imposters were caught!');
  return { nextPhase: 'result' };
}

export function submitGuess(
  room: Room,
  playerId: string,
  text: string,
  now: number = Date.now()
): EngineResult<{ finished: boolean }> {
  if (room.phase !== 'guess' || !room.round) {
    return { ok: false, error: 'Not in final guess phase' };
  }

  if (!room.round.imposterIds.includes(playerId)) {
    return { ok: false, error: 'Only caught imposters can submit a guess' };
  }

  if (room.round.guesses[playerId] !== undefined) {
    return { ok: false, error: 'You have already submitted your guess' };
  }

  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a guess' };
  }

  room.round.guesses[playerId] = trimmed;
  room.lastActivityAt = now;

  if (isGuessCorrect(trimmed, room.round.word, room.round.aliases)) {
    finishRound(
      room,
      'imposters',
      'An imposter correctly guessed the secret word!'
    );
    return { ok: true, data: { finished: true } };
  }

  const connectedImposters = room.players.filter(
    (p) => p.connected && room.round!.imposterIds.includes(p.id)
  );
  const allImpostersGuessed = connectedImposters.every(
    (p) => room.round!.guesses[p.id] !== undefined
  );

  if (allImpostersGuessed) {
    finishRound(
      room,
      'crew',
      'Imposters failed to guess the secret word!'
    );
    return { ok: true, data: { finished: true } };
  }

  return { ok: true, data: { finished: false } };
}

export function resolveGuessTimeout(
  room: Room,
  now: number = Date.now()
): boolean {
  if (room.phase !== 'guess' || !room.round) {
    return false;
  }
  room.lastActivityAt = now;
  finishRound(room, 'crew', 'Time ran out for the final guess!');
  return true;
}

export function playAgain(
  room: Room,
  actorId: string,
  now: number = Date.now()
): EngineResult<undefined> {
  if (room.hostId !== actorId) {
    return { ok: false, error: 'Only the host can start a new round' };
  }
  if (room.phase !== 'result') {
    return { ok: false, error: 'Game is not finished yet' };
  }

  room.phase = 'lobby';
  room.round = null;
  room.phaseEndsAt = null;
  room.lastActivityAt = now;
  return { ok: true, data: undefined };
}

function finishRound(room: Room, winner: Winner, winReason: string): void {
  if (!room.round) return;
  room.round.winner = winner;
  room.round.winReason = winReason;
  applyRoundScores(room.players, room.round.imposterIds, winner);
  room.phase = 'result';
  room.phaseEndsAt = null;
}

function getConnectedParticipants(room: Room): Player[] {
  if (!room.round) return [];
  const participantSet = new Set(room.round.turnOrder);
  return room.players.filter((p) => p.connected && participantSet.has(p.id));
}

function getEligibleVoteCandidates(room: Room): string[] {
  if (!room.round) return [];
  if (room.phase === 'revote' && room.round.revoteCandidates) {
    return room.round.revoteCandidates;
  }
  const existingSet = new Set(room.players.map((p) => p.id));
  return room.round.turnOrder.filter((id) => existingSet.has(id));
}

/**
 * Reconciles serverless room state against the current timestamp:
 * - Marks players stale (> 15s without heartbeat) as disconnected
 * - Transfers host if disconnected > 30s (total > 45s since lastSeenAt)
 * - Advances expired phase timers (clues, discussion, voting/revote, guess)
 * - Skips disconnected player's turn in clues after 30s
 *
 * Returns true if the room state was mutated.
 */
export function reconcileRoom(
  room: Room,
  now: number = Date.now()
): { changed: boolean; notice: string | null } {
  let changed = false;
  let notice: string | null = null;

  const STALE_MS = 15_000;
  const HOST_TRANSFER_TOTAL_MS = 45_000; // 15s stale + 30s grace
  const TURN_DISCONNECT_SKIP_MS = 30_000;

  // 1. Update connection status based on heartbeat timestamps
  for (const player of room.players) {
    if (player.lastSeenAt === undefined) continue;
    const shouldBeConnected = now - player.lastSeenAt <= STALE_MS;
    if (player.connected !== shouldBeConnected) {
      player.connected = shouldBeConnected;
      changed = true;
    }
  }

  // 2. Host transfer if host has been offline > 30s
  const currentHost = room.players.find((p) => p.id === room.hostId);
  if (
    currentHost &&
    !currentHost.connected &&
    currentHost.lastSeenAt !== undefined &&
    now - currentHost.lastSeenAt >= HOST_TRANSFER_TOTAL_MS
  ) {
    const nextHost = transferHost(room);
    if (nextHost && nextHost.id !== currentHost.id) {
      changed = true;
      notice = `${nextHost.name} is now the host.`;
    }
  }

  // 3. Disconnected current turn skip in clues
  if (room.phase === 'clues' && room.round) {
    const currentId = room.round.turnOrder[room.round.turnIndex];
    const currentPlayer = room.players.find((p) => p.id === currentId);
    if (
      currentPlayer &&
      !currentPlayer.connected &&
      currentPlayer.lastSeenAt !== undefined &&
      now - currentPlayer.lastSeenAt >= STALE_MS + TURN_DISCONNECT_SKIP_MS
    ) {
      const { skipped } = skipCurrentTurn(room, now);
      if (skipped) changed = true;
    }
  }

  // 4. Phase timer expiration
  if (room.phaseEndsAt !== null && now >= room.phaseEndsAt) {
    if (room.phase === 'clues') {
      const { skipped } = skipCurrentTurn(room, now);
      if (skipped) changed = true;
    } else if (room.phase === 'discussion') {
      const res = endDiscussion(room, null, now);
      if (res.ok) changed = true;
    } else if (room.phase === 'voting' || room.phase === 'revote') {
      resolveVoting(room, now);
      changed = true;
    } else if (room.phase === 'guess') {
      if (resolveGuessTimeout(room, now)) changed = true;
    }
  }

  return { changed, notice };
}

/**
 * Explicit projection for `room:state`.
 * NEVER includes secret word, aliases, imposterIds, or player tokens/socketIds.
 */
export function toPublicView(
  room: Room,
  now: number = Date.now(),
  notice: string | null = null
): PublicRoomState {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    phaseEndsAt: room.phaseEndsAt,
    serverTime: now,
    settings: {
      ...room.settings,
      categories: [...room.settings.categories],
    },
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.connected,
      score: p.score,
      joinedAt: p.joinedAt,
    })),
    round: room.round
      ? {
          turnOrder: [...room.round.turnOrder],
          turnIndex: room.round.turnIndex,
          currentTurnPlayerId:
            room.phase === 'clues'
              ? (room.round.turnOrder[room.round.turnIndex] ?? null)
              : null,
          readyIds: [...room.round.ready],
          clues: room.round.clues.map((c) => ({ ...c })),
          votedIds: Object.keys(room.round.votes),
          votesNeeded:
            room.round.imposterIds.length - room.round.lockedAccused.length,
          lockedAccused: [...room.round.lockedAccused],
          revoteCandidates: room.round.revoteCandidates
            ? [...room.round.revoteCandidates]
            : null,
          guessedIds: Object.keys(room.round.guesses),
          imposterCount: room.round.imposterIds.length,
          categoryCount: room.settings.categories.length,
        }
      : null,
    notice,
  };
}

/**
 * Explicit projection for `round:private`.
 * Never leaks the secret word to an imposter.
 */
export function toPrivateView(
  room: Room,
  playerId: string
): PrivateRoundInfo | null {
  if (!room.round) return null;
  if (!room.round.turnOrder.includes(playerId)) return null;

  const isImposter = room.round.imposterIds.includes(playerId);
  if (isImposter) {
    return room.settings.imposterHint
      ? { role: 'imposter', hint: room.round.category }
      : { role: 'imposter' };
  }

  return {
    role: 'crew',
    word: room.round.word,
    category: room.round.category,
  };
}

/**
 * Explicit projection for `round:result`.
 * Only returns a payload once the round has reached the `result` phase.
 */
export function toRoundResult(room: Room): RoundResultPayload | null {
  if (room.phase !== 'result' || !room.round || !room.round.winner) {
    return null;
  }

  const scores: Record<string, number> = {};
  for (const player of room.players) {
    scores[player.id] = player.score;
  }

  return {
    winner: room.round.winner,
    winReason: room.round.winReason ?? '',
    word: room.round.word,
    category: room.round.category,
    imposterIds: [...room.round.imposterIds],
    votes: { ...room.round.votes },
    guesses: { ...room.round.guesses },
    scores,
    clues: room.round.clues.map((c) => ({ ...c })),
  };
}
