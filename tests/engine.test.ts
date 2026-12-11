import { describe, expect, it } from 'vitest';
import {
  castVote,
  createRoom,
  endDiscussion,
  generateRoomCode,
  joinRoom,
  markPlayerReady,
  maxImpostersForPlayerCount,
  playAgain,
  removePlayer,
  startGame,
  submitClue,
  submitGuess,
  toPrivateView,
  toPublicView,
  updateSettings,
} from '@/game/engine';
import {
  applyRoundScores,
  clueContainsSecretWord,
  isGuessCorrect,
} from '@/game/scoring';
import { areAllImpostersFound, tallyVotes } from '@/game/votes';
import { getCategoryInfos, getWordPacks } from '@/game/words';

describe('Word packs', () => {
  it('has at least 6 core categories with 50+ words each, 2000+ total words, and unique IDs', () => {
    const packs = getWordPacks();
    expect(packs.length).toBeGreaterThanOrEqual(6);

    const coreIds = ['food', 'animals', 'places', 'everyday-objects', 'sports', 'jobs'];
    for (const id of coreIds) {
      const pack = packs.find((p) => p.id === id);
      expect(pack).toBeDefined();
      expect(pack!.words.length).toBeGreaterThanOrEqual(50);
    }

    const seenIds = new Set<string>();
    for (const pack of packs) {
      expect(pack.words.length).toBeGreaterThan(0);
      for (const entry of pack.words) {
        expect(seenIds.has(entry.id)).toBe(false);
        seenIds.add(entry.id);
        expect(entry.word.trim().length).toBeGreaterThan(0);
      }
    }

    expect(seenIds.size).toBeGreaterThanOrEqual(2000);

    const infos = getCategoryInfos();
    expect(infos.length).toBe(packs.length);
  });
});

describe('Guess matching & clue filtering', () => {
  it('matches guesses ignoring case, spaces, and punctuation', () => {
    expect(isGuessCorrect('ice cream', 'Ice Cream', ['icecream', 'gelato'])).toBe(true);
    expect(isGuessCorrect('  ICE-CREAM! ', 'Ice Cream', ['icecream'])).toBe(true);
    expect(isGuessCorrect('Gelato.', 'Ice Cream', ['gelato'])).toBe(true);
    expect(isGuessCorrect('Pizza', 'Ice Cream', ['gelato'])).toBe(false);
  });

  it('detects secret word or alias in crew clues', () => {
    expect(clueContainsSecretWord('I love pizza!', 'Pizza', ['pizzas'])).toBe(true);
    expect(clueContainsSecretWord('Hot samosas are great', 'Samosa', ['samosas'])).toBe(true);
    expect(clueContainsSecretWord('Cheesy Italian slice', 'Pizza', ['pizzas'])).toBe(false);
  });
});

describe('Voting and ties', () => {
  it('resolves clear majority without tie', () => {
    const res = tallyVotes(
      { p1: ['p3'], p2: ['p3'], p3: ['p1'] },
      ['p1', 'p2', 'p3'],
      1
    );
    expect(res.status).toBe('resolved');
    expect(res.accusedIds).toEqual(['p3']);
    expect(areAllImpostersFound(res.accusedIds, ['p3'])).toBe(true);
  });

  it('detects tie for single imposter', () => {
    const res = tallyVotes(
      { p1: ['p2'], p2: ['p3'], p3: ['p1'] },
      ['p1', 'p2', 'p3'],
      1
    );
    expect(res.status).toBe('tie');
    expect(res.tiedCandidateIds.sort()).toEqual(['p1', 'p2', 'p3']);
  });

  it('locks strictly higher candidate and ties only remaining spot for 2 imposters', () => {
    const res = tallyVotes(
      {
        p1: ['p4', 'p2'],
        p2: ['p4', 'p3'],
        p3: ['p4', 'p2'],
        p4: ['p3', 'p1'],
      },
      ['p1', 'p2', 'p3', 'p4'],
      2
    );
    // p4 has 3 votes, p2 has 2, p3 has 2, p1 has 1 -> p4 locked, p2 & p3 tied for 2nd spot
    expect(res.status).toBe('tie');
    expect(res.lockedAccusedIds).toEqual(['p4']);
    expect(res.tiedCandidateIds.sort()).toEqual(['p2', 'p3']);
  });
});

describe('Scoring', () => {
  it('awards +1 to crew on crew win and +2 to imposters on imposter win', () => {
    const { room, host } = createRoom('ABCDE', 'Alice', 's1');
    const p2 = joinRoom(room, 'Bob', 's2');
    const p3 = joinRoom(room, 'Cara', 's3');
    expect(p2.ok && p3.ok).toBe(true);
    if (!p2.ok || !p3.ok) return;

    applyRoundScores(room.players, [p3.data.id], 'crew');
    expect(host.score).toBe(1);
    expect(p2.data.score).toBe(1);
    expect(p3.data.score).toBe(0);

    applyRoundScores(room.players, [p3.data.id], 'imposters');
    expect(host.score).toBe(1);
    expect(p2.data.score).toBe(1);
    expect(p3.data.score).toBe(2);
  });
});

describe('Engine full round & edge cases', () => {
  it('generates valid 5-char room codes without 0/O/1/I', () => {
    const existing = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const code = generateRoomCode(existing);
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
      existing.add(code);
    }
  });

  it('computes maxImpostersForPlayerCount accurately', () => {
    expect(maxImpostersForPlayerCount(3)).toBe(1);
    expect(maxImpostersForPlayerCount(6)).toBe(1);
    expect(maxImpostersForPlayerCount(7)).toBe(2);
    expect(maxImpostersForPlayerCount(10)).toBe(3);
    expect(maxImpostersForPlayerCount(15)).toBe(4);
  });

  it('runs a full round with typed clues, revote, final guess, and privacy', () => {
    const { room, host } = createRoom('QWERT', 'Alice', 's1');
    const p2 = joinRoom(room, 'Bob', 's2');
    const p3 = joinRoom(room, 'Cara', 's3');
    expect(p2.ok && p3.ok).toBe(true);
    if (!p2.ok || !p3.ok) return;

    // Duplicate name rejected
    const dup = joinRoom(room, 'alice', 's4');
    expect(dup.ok).toBe(false);

    // Enable typed clues + final guess + hint
    const setRes = updateSettings(room, host.id, {
      clueStyle: 'typed',
      finalGuess: true,
      imposterHint: true,
    });
    expect(setRes.ok).toBe(true);

    // Deterministic start
    const started = startGame(room, host.id, 1000, () => 0);
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const round = started.data;
    const imposterId = round.imposterIds[0];
    const crewIds = room.players
      .map((p) => p.id)
      .filter((id) => id !== imposterId);

    // Privacy check on public & private views
    const pubJson = JSON.stringify(toPublicView(room));
    expect(pubJson).not.toContain(round.word);
    expect(pubJson).not.toContain(host.token);

    const impPrivate = toPrivateView(room, imposterId);
    expect(impPrivate).toEqual({ role: 'imposter', hint: round.category });
    const crewPrivate = toPrivateView(room, crewIds[0]);
    expect(crewPrivate).toEqual({
      role: 'crew',
      word: round.word,
      category: round.category,
    });

    // Everyone marks ready -> clues
    for (const p of room.players) {
      expect(markPlayerReady(room, p.id).ok).toBe(true);
    }
    expect(room.phase).toBe('clues');

    // Submit clues in turn order
    for (const turnPlayerId of [...round.turnOrder]) {
      if (turnPlayerId !== imposterId) {
        // Crew cannot submit the secret word
        const leaked = submitClue(room, turnPlayerId, `It is ${round.word}`);
        expect(leaked.ok).toBe(false);
        expect(submitClue(room, turnPlayerId, 'Clever hint').ok).toBe(true);
      } else {
        // Imposter is NOT blocked if they accidentally type the word
        expect(submitClue(room, turnPlayerId, round.word).ok).toBe(true);
      }
    }
    expect(room.phase).toBe('discussion');

    // Host ends discussion -> voting
    expect(endDiscussion(room, crewIds[0] === host.id ? host.id : host.id).ok).toBe(true);
    expect(room.phase).toBe('voting');

    // Self-vote rejected
    expect(castVote(room, host.id, [host.id]).ok).toBe(false);

    // Trigger 3-way tie -> revote
    expect(castVote(room, room.players[0].id, [room.players[1].id]).ok).toBe(true);
    expect(castVote(room, room.players[1].id, [room.players[2].id]).ok).toBe(true);
    expect(castVote(room, room.players[2].id, [room.players[0].id]).ok).toBe(true);
    expect(room.phase).toBe('revote');

    // In revote, crew catches the imposter
    expect(castVote(room, crewIds[0], [imposterId]).ok).toBe(true);
    expect(castVote(room, crewIds[1], [imposterId]).ok).toBe(true);
    expect(castVote(room, imposterId, [crewIds[0]]).ok).toBe(true);
    expect(room.phase).toBe('guess');

    // Imposter guesses correctly -> imposters win
    expect(submitGuess(room, imposterId, `  ${round.word.toLowerCase()}! `).ok).toBe(true);
    expect(room.phase).toBe('result');
    expect(room.round?.winner).toBe('imposters');

    // Play again returns to lobby
    expect(playAgain(room, host.id).ok).toBe(true);
    expect(room.phase).toBe('lobby');
  });

  it('cancels round and returns to lobby if fewer than 3 players remain', () => {
    const { room, host } = createRoom('ZXCVB', 'Alice', 's1');
    const p2 = joinRoom(room, 'Bob', 's2');
    const p3 = joinRoom(room, 'Cara', 's3');
    if (!p2.ok || !p3.ok) return;

    startGame(room, host.id);
    expect(room.phase).toBe('reveal');

    const { cancelledReason } = removePlayer(room, p3.data.id);
    expect(cancelledReason).toContain('fewer than 3 players');
    expect(room.phase).toBe('lobby');
  });
});
