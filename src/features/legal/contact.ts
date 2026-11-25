'use server';

import { withinRateLimit, clientAddress } from '@shared/lib/rate-limit';
import type { ActionResult } from '@shared/lib/action-result';
import { fail, failIssue } from '@i18n/fail';

import { mailer } from '@features/email/send';
import { verifyTurnstile } from '@features/turnstile/verify';

import { ContactSchema, type ContactInput } from './contact-schema';
import { OPERATOR } from './operator';

/** How many messages one address may send an hour; a person writes one, a script hundreds. */
const PER_HOUR = 5;

/**
 * The contact form: the message goes as an email to the Impressum's address, with the sender's
 * address as reply-to, and nothing is kept in Quire. Guarded by the honeypot field, the bot
 * check (when its secret is set) and a rate limit per address.
 */
export async function sendContactMessage(input: ContactInput): Promise<ActionResult> {
  const parsed = ContactSchema.safeParse(input);
  if (!parsed.success) return await failIssue(parsed.error.issues);
  const { name, email, message, turnstileToken } = parsed.data;
  if (!OPERATOR.email) return await fail('contactUnavailable');
  if (!(await withinRateLimit('contact', PER_HOUR, 3_600_000))) return await fail('contactLimit');
  if (!(await verifyTurnstile(turnstileToken, await clientAddress()))) {
    return await fail('contactBotCheck');
  }
  const transporter = mailer();
  if (!transporter) return await fail('contactUnavailable');
  // Header values can't carry line breaks; the name is one line of text.
  const safeName = name.replace(/[\r\n"<>]/g, ' ').trim() || 'Someone';
  try {
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || 'Quire <hello@quire.blog>',
      to: OPERATOR.email,
      replyTo: `"${safeName}" <${email}>`,
      subject: `Quire contact form: ${safeName}`,
      text: `From: ${safeName} <${email}>\n\n${message}\n`,
    });
  } catch (error) {
    const { code, responseCode } = (error ?? {}) as { code?: unknown; responseCode?: unknown };
    console.error('Contact message failed', { code, responseCode });
    return await fail('contactFailed');
  }
  return { ok: true };
}
