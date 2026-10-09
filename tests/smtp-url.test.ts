import nodemailer from 'nodemailer';
import { describe, expect, it } from 'vitest';

import { secureSmtpUrl } from '../src/features/email/smtp-url';

/** The options nodemailer would connect with. */
const options = (url: string) =>
  (nodemailer.createTransport(url) as unknown as { options: Record<string, unknown> }).options;

describe('the SMTP connection in production', () => {
  it('requires TLS for plain smtp:// to another machine', () => {
    const url = secureSmtpUrl('smtp://resend:key@smtp.resend.com:587', true);
    expect(options(url)).toMatchObject({ host: 'smtp.resend.com', port: 587, requireTLS: true });
  });

  it('drops an ignoreTLS that would send in the clear', () => {
    const url = secureSmtpUrl('smtp://u:p@mail.example.com:25?ignoreTLS=true', true);
    expect(options(url).ignoreTLS).toBeUndefined();
    expect(options(url).requireTLS).toBe(true);
  });

  it('leaves smtps://, local servers and development as they are', () => {
    const tls = 'smtps://resend:key@smtp.resend.com:465';
    expect(secureSmtpUrl(tls, true)).toBe(tls);
    expect(options(tls).secure).toBe(true);
    const mailpit = 'smtp://127.0.0.1:54325';
    expect(secureSmtpUrl(mailpit, true)).toBe(mailpit);
    const dev = 'smtp://u:p@mail.example.com:25';
    expect(secureSmtpUrl(dev, false)).toBe(dev);
  });

  it('keeps the credentials intact', () => {
    const url = secureSmtpUrl('smtp://resend:re_a%2Fb@smtp.resend.com:587', true);
    expect(options(url).auth).toEqual({ user: 'resend', pass: 're_a/b' });
  });
});
