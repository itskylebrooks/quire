import { z } from 'zod';

/** Why something is reported (labels live in the Moderation.reasons messages). */
export const REPORT_REASONS = [
  'spam',
  'harassment',
  'hate',
  'sexual',
  'violence',
  'impersonation',
  'other',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];
export type ReportTarget = 'post' | 'comment' | 'profile';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const ReportSchema = z
  .object({
    targetType: z.enum(['post', 'comment', 'profile']),
    targetId: z.string().max(64),
    reason: z.enum(REPORT_REASONS, {
      message: 'chooseReason',
    }),
    details: z.string().trim().max(1000, 'max1000').default(''),
  })
  .refine(
    (input) =>
      input.targetType === 'comment'
        ? /^[1-9][0-9]{0,18}$/.test(input.targetId)
        : UUID.test(input.targetId),
    { message: 'unknownItem' },
  );

export type ReportInput = z.input<typeof ReportSchema>;
