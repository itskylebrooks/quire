import { describe, expect, it } from 'vitest';

import { ContactSchema } from '@features/legal/contact-schema';

const message = { name: 'Mira', email: 'mira@example.com', message: 'Hello from the river.' };

describe('ContactSchema', () => {
  it('takes a name, an address and a few words', () => {
    expect(ContactSchema.safeParse(message).success).toBe(true);
    expect(ContactSchema.parse({ ...message, name: '  Mira  ' }).name).toBe('Mira');
    expect(ContactSchema.parse(message).turnstileToken).toBeNull();
  });

  it('names what is missing', () => {
    const first = (extra: object) => {
      const result = ContactSchema.safeParse({ ...message, ...extra });
      return result.success ? null : result.error.issues[0]?.message;
    };
    expect(first({ name: '' })).toBe('contactName');
    expect(first({ email: 'not-an-address' })).toBe('contactEmail');
    expect(first({ message: 'hi' })).toBe('contactMessage');
    expect(first({ message: 'x'.repeat(5001) })).toBe('contactMessageLong');
  });

  it('refuses anything that filled the hidden field', () => {
    expect(ContactSchema.safeParse({ ...message, website: 'https://spam.example' }).success).toBe(
      false,
    );
  });
});
