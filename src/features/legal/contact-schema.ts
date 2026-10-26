import { z } from 'zod';

/** A message through the contact form: who, how to answer, and what. */
export const ContactSchema = z.object({
  name: z.string().trim().min(1, 'contactName').max(120, 'contactName'),
  email: z.string().trim().email('contactEmail').max(254, 'contactEmail'),
  message: z.string().trim().min(10, 'contactMessage').max(5000, 'contactMessageLong'),
  /** A field people never see; a script that fills every field fills this one too. */
  website: z.string().max(0, 'contactFailed').default(''),
  turnstileToken: z.string().max(4096).nullable().default(null),
});

export type ContactInput = z.input<typeof ContactSchema>;
