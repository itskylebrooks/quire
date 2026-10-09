'use server';

import { z } from 'zod';

import { fail } from '@i18n/fail';
import type { ActionResult } from '@shared/lib/action-result';
import { allow, clientAddress } from '@shared/lib/rate-limit';
import { getAdminClient } from '@shared/lib/supabase/admin';
import { getLocale } from 'next-intl/server';

import { verifyTurnstile } from '@features/turnstile/verify';

import { sendMail } from './send';
import { confirmEmail } from './templates';

/** The reader's language for the confirmation email; English outside a request (tests). */
async function localeOrEnglish(): Promise<string> {
  try {
    return await getLocale();
  } catch {
    return 'en';
  }
}

/** Blogs can have this many email-only subscribers (confirmed or waiting). */
const MAX_SUBSCRIBERS = 1000;

const Input = z.object({
  authorId: z.string().uuid(),
  email: z.string().trim().toLowerCase().email().max(254),
  /** From the bot check, when it's switched on. */
  token: z.string().max(2048).nullish(),
});

/**
 * Follow a blog by email without an account. Nothing is sent to the blog until the address is
 * confirmed from the email it gets (double opt-in), so nobody can sign up somebody else. The
 * bot check comes first: every address typed here makes Quire send an email, and a script
 * could use that to mail strangers by the thousand.
 */
export async function subscribeByEmail(input: unknown): Promise<ActionResult> {
  const parsed = Input.safeParse(input);
  if (!parsed.success) return fail('invalid');
  if (!(await verifyTurnstile(parsed.data.token, 'subscribe', await clientAddress()))) {
    return fail('botCheck');
  }
  if (!(await allow('subscribe', 5, 60 * 60_000))) return fail('rateLimited');
  const admin = getAdminClient();
  if (!admin) return fail('tryAgain');
  const { authorId, email } = parsed.data;

  const [{ data: author }, { count }] = await Promise.all([
    admin.from('profiles').select('handle, display_name').eq('id', authorId).maybeSingle(),
    admin
      .from('email_subscribers')
      .select('id', { count: 'exact', head: true })
      .eq('author_id', authorId),
  ]);
  if (!author) return fail('noSuchBlog');
  if ((count ?? 0) >= MAX_SUBSCRIBERS) return fail('subscribersFull');

  // Subscribing again (same address, same blog) sends the confirmation again; it never says
  // whether the address was already there.
  const { data: row, error } = await admin
    .from('email_subscribers')
    .upsert(
      { author_id: authorId, email, locale: await localeOrEnglish() },
      { onConflict: 'author_id,email', ignoreDuplicates: false },
    )
    .select('id, confirmed_at, locale')
    .single();
  if (error || !row) return fail('tryAgain');
  if (row.confirmed_at) return { ok: true };

  const mail = await confirmEmail(row.locale, row.id, {
    name: author.display_name || `@${author.handle}`,
    handle: author.handle,
  });
  const sent = await sendMail({ to: email, ...mail });
  return sent ? { ok: true } : fail('tryAgain');
}
