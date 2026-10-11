import { describe, expect, it } from 'vitest';

import { HandleSchema, handleChangeError, isPlaceholderHandle } from '@features/profiles/handle';

describe('HandleSchema', () => {
  it('normalizes what people type', () => {
    expect(HandleSchema.parse('  @Mira_Writes ')).toBe('mira_writes');
  });
  it('rejects bad shapes', () => {
    for (const value of ['ab', 'a'.repeat(33), 'mira sokol', 'мира', 'mira!']) {
      expect(HandleSchema.safeParse(value).success).toBe(false);
    }
  });
});

describe('isPlaceholderHandle', () => {
  it('recognizes sign-up handles only', () => {
    expect(isPlaceholderHandle('user-0123456789abcdef')).toBe(true);
    expect(isPlaceholderHandle('user-mira')).toBe(false);
    expect(isPlaceholderHandle('user-0123456789ABCDEF')).toBe(false);
  });
});

describe('handleChangeError', () => {
  it('explains each refusal', () => {
    expect(handleChangeError({ code: '23505', message: '' })).toEqual({ key: 'handleTaken' });
    expect(handleChangeError({ hint: 'handle_taken', message: '' })).toEqual({
      key: 'handleTaken',
    });
    expect(handleChangeError({ hint: 'handle_reserved', message: '' })).toEqual({
      key: 'handleReserved',
    });
    expect(
      handleChangeError({
        hint: 'handle_rate',
        message: 'Next handle change on 2026-11-06 07:08:32+00',
      }),
    ).toEqual({ key: 'handleRateUntil', values: { date: new Date('2026-11-06T07:08:32Z') } });
    expect(handleChangeError({ hint: 'handle_rate', message: 'garbled' })).toEqual({
      key: 'handleRate',
    });
    expect(handleChangeError({ code: 'XX000', message: 'boom' })).toBeNull();
  });
});
