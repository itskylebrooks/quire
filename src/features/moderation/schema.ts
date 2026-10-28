import { z } from 'zod';

/**
 * Why something is reported (labels live in the Moderation.reasons messages). The same names
 * are the Content rules' sections, so a moderator's decision names the rule a report pointed at.
 */
export const REPORT_REASONS = [
  'spam',
  'harassment',
  'hate',
  'sexual',
  'violence',
  'impersonation',
  'illegal',
  'other',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];
export type ReportTarget = 'post' | 'comment' | 'profile' | 'message';

/** The rule a moderator's decision rests on: one of the Content rules' sections. */
export const CONTENT_RULES = REPORT_REASONS;
export type ContentRule = ReportReason;

/** A notice of illegal content has to say why (Digital Services Act, Art. 16 (2)). */
export const ILLEGAL_DETAILS_MIN = 10;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const ReportSchema = z
  .object({
    targetType: z.enum(['post', 'comment', 'profile', 'message']),
    targetId: z.string().max(64),
    reason: z.enum(REPORT_REASONS, {
      message: 'chooseReason',
    }),
    details: z.string().trim().max(1000, 'max1000').default(''),
    /** For illegal content: the reporter confirms the notice is accurate and made in good faith. */
    goodFaith: z.boolean().default(false),
  })
  .refine(
    (input) =>
      input.targetType === 'comment' || input.targetType === 'message'
        ? /^[1-9][0-9]{0,18}$/.test(input.targetId)
        : UUID.test(input.targetId),
    { message: 'unknownItem' },
  )
  .refine((input) => input.reason !== 'illegal' || input.details.length >= ILLEGAL_DETAILS_MIN, {
    message: 'illegalDetails',
  })
  .refine((input) => input.reason !== 'illegal' || input.goodFaith, { message: 'goodFaithNeeded' });

export type ReportInput = z.input<typeof ReportSchema>;
