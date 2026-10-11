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

export type HandleStatus = 'available' | 'taken' | 'reserved' | 'invalid';

/** The Errors message key for each handle status but "available". */
export const HANDLE_STATUS_ERROR = {
  taken: 'handleTaken',
  reserved: 'handleReserved',
  invalid: 'handleInvalid',
} as const;

type HandleError =
  | { key: 'handleTaken' | 'handleReserved' | 'handleRate' | 'ageNeeded' }
  | { key: 'handleRateUntil'; values: { date: Date } };

/** What went wrong with a failed handle change (database errors carry a hint), or null. */
export function handleChangeError(error: {
  code?: string;
  hint?: string;
  message: string;
}): HandleError | null {
  // Someone's current handle (the unique index) or one of their old ones (kept for them).
  if (error.code === '23505' || error.hint === 'handle_taken') return { key: 'handleTaken' };
  if (error.hint === 'handle_reserved') return { key: 'handleReserved' };
  if (error.hint === 'handle_rate') {
    // "Next handle change on <timestamp>": once every 30 days, and the database knows when.
    const next = new Date(error.message.replace(/^Next handle change on /, ''));
    return Number.isNaN(next.getTime())
      ? { key: 'handleRate' }
      : { key: 'handleRateUntil', values: { date: next } };
  }
  if (error.hint === 'age_needed') return { key: 'ageNeeded' };
  return null;
}
