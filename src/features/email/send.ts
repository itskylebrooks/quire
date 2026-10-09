import 'server-only';

import nodemailer, { type Transporter } from 'nodemailer';

import { secureSmtpUrl } from './smtp-url';

let transport: Transporter | null | undefined;

/**
 * The SMTP connection (SMTP_URL, e.g. smtps://user:pass@smtp.example.com:465), or null if unset.
 * In production it's always encrypted (smtp-url.ts).
 */
export function mailer(): Transporter | null {
  if (transport === undefined) {
    const url = process.env.SMTP_URL;
    transport = url
      ? nodemailer.createTransport(secureSmtpUrl(url, process.env.NODE_ENV === 'production'))
      : null;
  }
  return transport;
}

export type Mail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** The page an "Unsubscribe" link opens, and the one-click (RFC 8058) address. */
  unsubscribe: { page: string; oneClick: string };
};

/** Send one email. False (and logged) if it didn't go. */
export async function sendMail(mail: Mail): Promise<boolean> {
  const transporter = mailer();
  if (!transporter) return false;
  try {
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || 'Quire <hello@quire.blog>',
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      list: { unsubscribe: { url: mail.unsubscribe.oneClick, comment: 'Unsubscribe' } },
      headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    });
    return true;
  } catch (error) {
    console.error('Email failed', error);
    return false;
  }
}
