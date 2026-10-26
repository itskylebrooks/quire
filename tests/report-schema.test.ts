import { describe, expect, it } from 'vitest';

import { ReportSchema } from '@features/moderation/schema';

const post = '6f9c1d2e-3b4a-4c5d-8e7f-0a1b2c3d4e5f';

describe('ReportSchema', () => {
  it('accepts posts and profiles by uuid, comments by id', () => {
    expect(
      ReportSchema.safeParse({ targetType: 'post', targetId: post, reason: 'spam' }).success,
    ).toBe(true);
    expect(
      ReportSchema.safeParse({ targetType: 'comment', targetId: '42', reason: 'hate' }).success,
    ).toBe(true);
  });

  it('rejects ids of the wrong shape', () => {
    for (const [targetType, targetId] of [
      ['post', '42'],
      ['profile', 'not-a-uuid'],
      ['comment', post],
      ['comment', '0'],
      ['comment', '-1'],
      ['comment', '1e3'],
      ['post', `${post}' or 1=1`],
    ] as const) {
      expect(ReportSchema.safeParse({ targetType, targetId, reason: 'spam' }).success).toBe(false);
    }
  });

  it('needs a known reason and keeps details short', () => {
    expect(ReportSchema.safeParse({ targetType: 'post', targetId: post }).success).toBe(false);
    expect(
      ReportSchema.safeParse({ targetType: 'post', targetId: post, reason: 'boring' }).success,
    ).toBe(false);
    expect(
      ReportSchema.safeParse({
        targetType: 'post',
        targetId: post,
        reason: 'other',
        details: 'x'.repeat(1001),
      }).success,
    ).toBe(false);
    const parsed = ReportSchema.parse({
      targetType: 'post',
      targetId: post,
      reason: 'other',
      details: '  spaced  ',
    });
    expect(parsed.details).toBe('spaced');
  });

  it('a notice of illegal content says why, in good faith', () => {
    const report = (extra: object) =>
      ReportSchema.safeParse({ targetType: 'post', targetId: post, reason: 'illegal', ...extra });
    const firstIssue = (extra: object) => {
      const result = report(extra);
      return result.success ? null : result.error.issues[0]?.message;
    };
    expect(firstIssue({})).toBe('illegalDetails');
    expect(firstIssue({ details: 'short', goodFaith: true })).toBe('illegalDetails');
    expect(firstIssue({ details: 'Copies my whole essay' })).toBe('goodFaithNeeded');
    expect(report({ details: 'Copies my whole essay', goodFaith: true }).success).toBe(true);
    // Other reasons need neither.
    expect(
      ReportSchema.safeParse({ targetType: 'post', targetId: post, reason: 'spam' }).success,
    ).toBe(true);
  });
});
