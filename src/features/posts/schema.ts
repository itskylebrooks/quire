import { z } from 'zod';

import { MEDIA_PREFIX, isMediaPath } from '@shared/lib/media-path';

/** Post URL slugs; the database enforces the same pattern. */
export const SLUG_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

/**
 * A card or share image: a web address, or one of the writer's own uploads at its Quire address
 * (/media/…, which upload-image.ts hands back and follows the post's audience).
 */
export const isImageAddress = (value: string) =>
  /^https?:\/\//.test(value) ||
  (value.startsWith(MEDIA_PREFIX) && isMediaPath(value.slice(MEDIA_PREFIX.length)));

const optionalUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => value === '' || isImageAddress(value), 'linkHttp')
  .transform((value) => value || null)
  .nullable();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable();

/**
 * Publish settings as the editor sends them; the server validates with the same schema. Publishing
 * publishes: now, or at a set time. A draft is simply a post that hasn't been published yet.
 */
export const PublishSettingsSchema = z
  .object({
    status: z.enum(['published', 'scheduled']),
    audience: z.enum(['public', 'friends']),
    scheduledAt: z.string().datetime({ offset: true }).nullable(),
    slug: z.string().regex(SLUG_PATTERN, 'slugInvalid'),
    previewImageUrl: optionalUrl,
    previewDescription: optionalText(300),
    socialImageUrl: optionalUrl,
    socialTitle: optionalText(200),
    socialDescription: optionalText(300),
    sectionIds: z.array(z.string().uuid()).max(10),
    topics: z.array(z.string().regex(/^[a-z0-9-]{2,40}$/)).max(3, 'topicsMax'),
    pinned: z.boolean(),
    pinColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .nullable(),
    commentsEnabled: z.boolean(),
    reactionsEnabled: z.boolean(),
  })
  .refine(
    (s) => s.status !== 'scheduled' || (s.scheduledAt && Date.parse(s.scheduledAt) > Date.now()),
    { message: 'futureTime', path: ['scheduledAt'] },
  );

export type PublishSettings = z.input<typeof PublishSettingsSchema>;
