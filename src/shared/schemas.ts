import { z } from 'zod';
import { MAX_CLUE_LENGTH } from './types';

export const playerNameSchema = z
  .string()
  .transform((val) => val.trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(1, 'Name must be at least 1 character')
      .max(16, 'Name must be at most 16 characters')
  );

export const roomCodeSchema = z
  .string()
  .transform((val) => val.trim().toUpperCase())
  .pipe(
    z
      .string()
      .length(5, 'Room code must be 5 characters')
      .regex(/^[A-HJ-NP-Z2-9]{5}$/, 'Invalid room code format')
  );

export const roomCreateSchema = z.object({
  name: playerNameSchema,
});

export const roomJoinSchema = z.object({
  code: roomCodeSchema,
  name: playerNameSchema,
});

export const roomRejoinSchema = z.object({
  code: roomCodeSchema,
  playerId: z.string().min(1).max(64),
  token: z.string().min(1).max(128),
});

export const roomSettingsSchema = z
  .object({
    imposterCount: z.number().int().min(1).max(5).optional(),
    categories: z.array(z.string().min(1).max(64)).max(20).optional(),
    imposterHint: z.boolean().optional(),
    clueStyle: z.enum(['spoken', 'typed']).optional(),
    turnSeconds: z.union([z.literal(0), z.literal(30), z.literal(60)]).optional(),
    discussionSeconds: z
      .union([z.literal(60), z.literal(180), z.literal(300)])
      .optional(),
    finalGuess: z.boolean().optional(),
  })
  .strict();

export const roomKickSchema = z.object({
  playerId: z.string().min(1).max(64),
});

export const emptyPayloadSchema = z.object({}).optional().default({});

export const clueSubmitSchema = z.object({
  text: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().max(MAX_CLUE_LENGTH, `Clue must be at most ${MAX_CLUE_LENGTH} characters`))
    .optional(),
});

export const voteCastSchema = z.object({
  suspectIds: z.array(z.string().min(1).max(64)).min(1).max(5),
});

export const guessSubmitSchema = z.object({
  text: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().min(1, 'Enter a guess').max(64, 'Guess is too long')),
});
