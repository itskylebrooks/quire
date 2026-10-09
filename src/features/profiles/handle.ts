import { z } from 'zod';

/** Handles: 3–32 lower-case letters, digits, - and _. Case-insensitive in the database. */
export const HandleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((value) => value.replace(/^@/, ''))
  .pipe(z.string().regex(/^[a-z0-9_-]{3,32}$/, 'handleInvalid'));

/** The temporary handle every account gets at sign-up, until its owner picks one. */
export function isPlaceholderHandle(handle: string): boolean {
  return /^user-[0-9a-f]{16}$/.test(handle);
}

export type HandleStatus = 'available' | 'taken' | 'reserved' | 'held' | 'invalid';

/** The Errors message key for each handle status but "available". */
export const HANDLE_STATUS_ERROR = {
  taken: 'handleTaken',
  reserved: 'handleReserved',
  held: 'handleHeld',
  invalid: 'handleInvalid',
} as const;

type HandleError =
  | { key: 'handleTaken' | 'handleReserved' | 'handleRate' | 'handleHeldSoon' | 'ageNeeded' }
  | { key: 'handleHeldUntil'; values: { date: Date } };

/** What went wrong with a failed handle change (database errors carry a hint), or null. */
export function handleChangeError(error: {
  code?: string;
  hint?: string;
  message: string;
}): HandleError | null {
  if (error.code === '23505') return { key: 'handleTaken' };
  if (error.hint === 'handle_reserved') return { key: 'handleReserved' };
  if (error.hint === 'handle_on_hold') {
    // "Handle on hold until <timestamp>": the database knows when it frees up.
    const until = new Date(error.message.replace(/^Handle on hold until /, ''));
    return Number.isNaN(until.getTime())
      ? { key: 'handleHeldSoon' }
      : { key: 'handleHeldUntil', values: { date: until } };
  }
  if (error.hint === 'handle_rate') return { key: 'handleRate' };
  if (error.hint === 'age_needed') return { key: 'ageNeeded' };
  return null;
}
