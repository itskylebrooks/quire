import 'server-only';

import { getTranslations } from 'next-intl/server';

import { handleChangeError } from '@features/profiles/handle';
import { limitError } from '@shared/lib/limit-error';

import type en from '../../messages/en.json';

export type ErrorKey = keyof (typeof en)['Errors'];
type Values = Record<string, string | number | Date>;

/** A failed action's result, in the reader's language. */
export async function fail(key: ErrorKey, values?: Values): Promise<{ ok: false; error: string }> {
  const t = (await getTranslations('Errors')) as unknown as (
    key: string,
    values?: Values,
  ) => string;
  return { ok: false, error: t(key, values) };
}

/** Schemas carry an Errors key as each issue's message; anything else reads as "invalid". */
export async function failIssue(issues: Array<{ message: string }>) {
  const t = await getTranslations('Errors');
  const key = issues[0]?.message ?? '';
  return fail(t.has(key as ErrorKey) ? (key as ErrorKey) : 'invalid');
}

/** An error message (not a result) for code that builds its own. */
export async function errorText(key: ErrorKey, values?: Values): Promise<string> {
  return (await fail(key, values)).error;
}

/** A database refusal: suspended or rate-limited if so, else the given message. */
export async function failDb(error: { hint?: string } | null, fallback: ErrorKey) {
  return fail(limitError(error) ?? fallback);
}

/** A failed handle change, explained. */
export async function failHandle(
  error: { code?: string; hint?: string; message: string },
  fallback: ErrorKey,
) {
  const handle = handleChangeError(error);
  if (handle) return fail(handle.key, 'values' in handle ? handle.values : undefined);
  return failDb(error, fallback);
}
