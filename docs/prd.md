# Imposter Word Game: Product Requirements Document

Version 1.0 · 11 December 2026

## 1. Overview

A mobile-first party game website for 3 to 15 players. Everyone gets the same secret word except one or more imposters. Players take turns saying something about the word without naming it. After one full circle they discuss, vote, and try to find the imposter.

### Goals

- Start a game in under 60 seconds, with no sign-up and no app install.
- Support play on each person's own phone, and pass-and-play on one phone.
- Run as one Next.js app with its own backend and no database.

Not in version 1: accounts, public matchmaking, built-in voice or video, payments, permanent leaderboards.

## 2. Existing apps

| Product | What it offers | What we take |
| --- | --- | --- |
| [Guess the Imposter](https://imposter.app/) | Pass-the-phone and online rooms, up to 20 players, categories, custom words, optional hint, timer | Both play modes, final guess for a caught imposter |
| [Find the Imposter](https://imposter-app.com/) | Join by code, in-app voting, points per round, several imposters | Voting on each player's own screen, round scores |
| [dev-rjav/Imposter](https://github.com/dev-rjav/Imposter) (open source) | Browser game, room codes, state held in server memory, WebSockets | Proof that no database is needed |

Our version stays small: free, browser only, no ads, no accounts.

## 3. Game rules

### 3.1 Setup (chosen by the host)

| Setting | Options | Default |
| --- | --- | --- |
| Players | 3 to 15 | n/a |
| Imposters | 1 to `max(1, floor((players − 1) / 3))` | 1 |
| Category | One, several, or all | All |
| Imposter hint | Off / category name only | Off |
| Clue style | Spoken / typed | Spoken |
| Turn timer | Off, 30 s, 60 s | 60 s |
| Discussion timer | 1, 3, 5 minutes | 3 minutes |
| Final guess | On / off | On |

### 3.2 Round flow

```mermaid
flowchart TD
  A[Lobby] -->|Host starts| B[Role reveal]
  B -->|Everyone is ready| C[Clue circle: one turn each]
  C --> D[Discussion]
  D --> E[Voting]
  E -->|Tie, first time| F[Revote among tied players]
  F --> G{All imposters found?}
  E -->|No tie| G
  G -->|No| I[Imposters win]
  G -->|Yes, final guess on| H[Imposters guess the word]
  G -->|Yes, final guess off| J[Crew wins]
  H -->|Correct| I
  H -->|Wrong or time up| J
  I --> K[Result screen]
  J --> K
  K -->|Play again| A
```

### 3.3 Detailed rules

- The server picks a random word and random imposters.
- Crew members see the word. Imposters see only "You are the imposter", plus the category if the hint is on.
- No one is told who the imposters are. With several imposters, they do not know each other.
- The server sets a random turn order. Each player gives one clue without saying the word.
- After the circle, everyone discusses, in person or on their own call.
- Each player selects as many suspects as there are imposters. Self-votes are not allowed. Votes stay hidden until all are in or time runs out.
- The most-voted players are the accused. The crew succeeds only if every accused player is an imposter.
- A tie for the last accused place triggers one revote among the tied players. A second tie means the imposters win.
- With the final guess on, each caught imposter gets one guess (30 s). Any correct guess wins for the imposters.
- Scoring: each crew member gets 1 point for a crew win. Each imposter gets 2 points for an imposter win. Scores last only while the room exists.

## 4. Features and screens

### 4.1 Priorities

| Priority | Features |
| --- | --- |
| Must have | Create and join room, lobby, role reveal, turns, discussion timer, voting, result, play again, reconnect |
| Should have | Pass-and-play mode, categories, imposter hint, several imposters, final guess, scores |
| Could have | QR code invite, custom words, sounds, Hindi and other languages, installable PWA |

### 4.2 Screens

| Screen | Route | Contents |
| --- | --- | --- |
| Home | `/` | Create room, join by code, pass-and-play, how to play |
| Join | `/room/[code]` (no session) | Name field, join button |
| Lobby | `/room/[code]` | Code, share link, player list, settings (host edits), start button |
| Reveal | same | Hold-to-reveal card, "I'm ready" button |
| Clues | same | Turn order, current player, timer, clue input or "Done" button, "My word" button |
| Discussion | same | Timer, clue history (typed mode), host "Start voting" button |
| Voting | same | Player cards, lock-in button, "x of y voted" |
| Final guess | same | Text input for caught imposters, waiting screen for others |
| Result | same | Winner, word, imposters, who voted for whom, scores, play again |
| Pass-and-play | `/local` | Add names, pass phone, private reveal, timer, reveal imposter |

The room uses one URL. The screen shown follows the server's current phase.

### 4.3 Acceptance criteria

- A player joins from a shared link by entering only a name.
- The game cannot start with fewer than 3 connected players.
- Names are 1 to 16 characters and unique within a room.
- An imposter's browser never receives the word before the result, including in network traffic.
- Refreshing the page returns the player to the same seat and role.
- The word is hidden unless the player is holding the reveal card.
- Pass-and-play works without any server call once the page and word list have loaded.

## 5. Tech stack

| Layer | Choice | Reason |
| --- | --- | --- |
| Framework | Next.js (latest stable), App Router | Requested; pages and backend in one project |
| Language | TypeScript, strict mode | Shared types between client and server |
| Backend | Node.js [custom server](https://nextjs.org/docs/13/pages/building-your-application/configuring/custom-server) running Next.js | Holds live connections and room state |
| Realtime | Socket.IO | Rooms, acknowledgements, automatic reconnect |
| Styling | Tailwind CSS | Fast mobile-first UI |
| Client state | Zustand | Small store for the room snapshot |
| Validation | Zod | Checks every incoming event |
| Testing | Vitest, Playwright | Game logic and multi-player flows |
| Database | None | Rooms live in memory; words live in JSON files |

### 5.1 Architecture

```mermaid
flowchart LR
  P[Player browsers]
  subgraph S[One Node.js process]
    N[Next.js pages and assets]
    W[Socket.IO gateway]
    G[Game engine]
    M[(In-memory room Map)]
    L[Word pack JSON files]
  end
  P -->|HTTPS| N
  P <-->|WebSocket| W
  W --> G
  G <--> M
  L --> G
```

### Design rules

- The server is the only authority. Clients send intentions; the server validates and broadcasts.
- The game engine is pure TypeScript with no Socket.IO or React imports, so it is easy to test.
- Only the Socket.IO layer touches the room Map. Do not read it from Next.js route handlers, which are bundled separately.
- Run exactly one server instance. Two instances would not see each other's rooms.

## 6. Data model

No database. All data is held in a `Map<string, Room>` and is lost on restart.

```ts
type Phase =
  | 'lobby'
  | 'reveal'
  | 'clues'
  | 'discussion'
  | 'voting'
  | 'revote'
  | 'guess'
  | 'result';

interface Settings {
  imposterCount: number;
  categories: string[]; // empty = all
  imposterHint: boolean;
  clueStyle: 'spoken' | 'typed';
  turnSeconds: 0 | 30 | 60;
  discussionSeconds: 60 | 180 | 300;
  finalGuess: boolean;
}

interface Player {
  id: string; // public
  token: string; // secret, used to reconnect
  socketId: string | null;
  name: string;
  connected: boolean;
  score: number;
  joinedAt: number;
}

interface Round {
  wordId: string;
  word: string;
  aliases: string[];
  category: string;
  imposterIds: string[];
  turnOrder: string[];
  turnIndex: number;
  ready: string[];
  clues: { playerId: string; text: string | null }[];
  votes: Record<string, string[]>; // voter -> suspects
  revoteCandidates: string[] | null;
  guesses: Record<string, string>;
  winner: 'crew' | 'imposters' | null;
}

interface Room {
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
```

### 6.1 Word packs

Stored in `src/data/words/<category>.json`.

```json
{
  "category": "Food",
  "words": [
    { "id": "food-001", "word": "Pizza", "aliases": [] },
    { "id": "food-002", "word": "Samosa", "aliases": ["samosas"] }
  ]
}
```

Launch with at least 6 categories of 50 words each: Food, Animals, Places, Everyday objects, Sports, Jobs.

### 6.2 What the browser stores

`localStorage` keeps the display name and, per room code, the `playerId` and `token`. Nothing else is saved.

## 7. Backend interface

### 7.1 HTTP

| Method | Path | Returns |
| --- | --- | --- |
| `GET` | `/api/health` | `{ "ok": true }` |
| `GET` | `/api/categories` | Category names and word counts, never the words |

Pass-and-play loads the word JSON into the browser, which is acceptable because one shared phone runs the whole game.

### 7.2 Client to server events

Every event gets an acknowledgement: `{ ok: true, data }` or `{ ok: false, error }`.

| Event | Payload | Allowed |
| --- | --- | --- |
| `room:create` | `{ name }` | Anyone |
| `room:join` | `{ code, name }` | Anyone, in lobby |
| `room:rejoin` | `{ code, playerId, token }` | Existing player |
| `room:leave` | `{}` | Any player |
| `room:settings` | `Partial<Settings>` | Host, in lobby |
| `room:kick` | `{ playerId }` | Host, in lobby |
| `game:start` | `{}` | Host, in lobby |
| `game:ready` | `{}` | Players, in reveal |
| `clue:submit` | `{ text? }` | Current player |
| `discussion:end` | `{}` | Host |
| `vote:cast` | `{ suspectIds }` | Players, in voting or revote |
| `guess:submit` | `{ text }` | Caught imposters |
| `game:playAgain` | `{}` | Host, in result |

### 7.3 Server to client events

| Event | Sent to | Content |
| --- | --- | --- |
| `room:state` | Each player | Public snapshot: phase, players, settings, turn, timer, clues, vote count |
| `round:private` | One player | `{ role: 'crew', word }` or `{ role: 'imposter', hint? }` |
| `round:result` | Whole room | Winner, word, imposters, votes, guesses, scores |
| `room:closed` | Whole room | Reason |
| `room:kicked` | One player | Reason |

Build `room:state` with an explicit function such as `toPublicView(room)`. Never send the `Room` object itself.

## 8. Security, edge cases and quality

### 8.1 Security

- Pick words and imposters with `crypto.randomInt`.
- Validate every payload with Zod and check the sender's role and the current phase.
- Limit room creation and join attempts per IP address, and events per socket.
- Render names and clues as plain text. Cap clues at 40 characters.
- In typed mode, reject a crew member's clue that contains the word or an alias. Do not apply this check to imposters, because a rejection would reveal the word to them.
- Compare final guesses after lowercasing and removing spaces and punctuation.

### 8.2 Edge cases

| Case | Behaviour |
| --- | --- |
| Player disconnects | Seat is held; they can rejoin with their token |
| Disconnected on their turn | Skip after 30 s |
| Host disconnects for 30 s | Longest-present connected player becomes host |
| Imposter leaves and none remain | Round is cancelled; return to lobby |
| Fewer than 3 players remain | Round is cancelled; return to lobby |
| Someone joins mid-round | Shown "Game in progress"; can join at the next lobby |
| Player does not vote in time | Counts as no vote |
| Room empty for 10 minutes or idle for 2 hours | Deleted |
| Server restarts | Rooms are gone; show "Room expired" with a create button |

### 8.3 Non-functional requirements

- Updates reach other players within 500 ms on a normal connection.
- Works from 360 px screen width on current Chrome and Safari.
- Supports 50 rooms of 10 players on one small instance (verify by load test).
- Buttons are at least 44 px high. Do not rely on colour alone.
- No personal data is collected beyond a temporary display name.

## 9. Project structure

```text
imposter-game/
├── server.ts                  # Next.js + Socket.IO on one port
├── src/
│   ├── app/
│   │   ├── page.tsx           # Home
│   │   ├── local/page.tsx     # Pass-and-play
│   │   ├── room/[code]/page.tsx
│   │   └── api/
│   │       ├── health/route.ts
│   │       └── categories/route.ts
│   ├── components/            # Lobby, RevealCard, TurnList, VoteGrid, Result
│   ├── game/                  # Pure logic: engine, scoring, votes
│   ├── server/                # socket handlers, room store, timers, rate limit
│   ├── shared/                # types, event names, Zod schemas
│   ├── store/                 # Zustand store
│   └── data/words/            # JSON word packs
├── tests/
└── package.json
```

Scripts:

```json
{
  "dev": "tsx watch server.ts",
  "build": "next build",
  "start": "NODE_ENV=production tsx server.ts",
  "test": "vitest run"
}
```

Keep `tsx` under `dependencies`, since the production server runs with it. The only required environment variable is `PORT`.

## 10. Deployment

- Host on a service that runs a long-lived Node process, such as Render, Railway or Fly.io.
- Vercel is not suited to this design. It supports WebSockets, but [reconnections may reach a different instance](https://vercel.com/docs/functions/websockets), so rooms would need an external store such as Redis.
- Free tier caveat: a free Render service [sleeps after 15 minutes without HTTP or WebSocket traffic](https://render.com/changelog/free-web-services-now-remain-active-while-receiving-websocket-messages). The next visitor waits while it wakes. A paid instance avoids this.
- Render settings: build command `npm ci && npm run build`, start command `npm start`, health check `/api/health`, one instance.

## 11. Milestones

Estimates assume one developer.

| Stage | Work | Estimate | Done when |
| --- | --- | --- | --- |
| 1 | Project setup, custom server, create and join, lobby | 2 days | Three phones see the same lobby |
| 2 | Game engine, reveal, clue turns | 3 days | A full circle completes |
| 3 | Discussion, voting, guess, result | 3 days | A full game can be replayed |
| 4 | Reconnect, host transfer, timers, cleanup | 2 days | Refreshing never breaks a game |
| 5 | Pass-and-play, word packs, polish | 2 days | Both modes are usable on a phone |
| 6 | Tests and deployment | 2 days | Live public URL |

## 12. Testing

- **Unit:** imposter selection, vote counting, ties, scoring, guess matching.
- **Integration:** each socket event, including wrong player and wrong phase.
- **End to end:** three browser contexts play a complete round.
- **Privacy:** assert that no message to an imposter contains the word before the result.
- **Manual:** screen lock, network switch and refresh on real phones.
