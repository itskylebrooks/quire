import { beforeAll, describe, expect, it } from 'vitest';

import { isInviteToken } from '@features/invites/invite';
import {
  hashInviteToken,
  newInviteToken,
  openInviteToken,
  sealInviteToken,
} from '@features/invites/token';

describe('invite tokens', () => {
  beforeAll(() => {
    process.env.EMAIL_SECRET = 'a-test-secret';
  });

  it('are 128 random bits, base64url', () => {
    const token = newInviteToken();
    expect(token).toHaveLength(22);
    expect(isInviteToken(token)).toBe(true);
    expect(newInviteToken()).not.toBe(token);
    expect(isInviteToken('short')).toBe(false);
    expect(isInviteToken('x'.repeat(22) + '/')).toBe(false);
  });

  it('hash the same way every time, and differently for different tokens', () => {
    const token = newInviteToken();
    expect(hashInviteToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashInviteToken(token)).toBe(hashInviteToken(token));
    expect(hashInviteToken(token)).not.toBe(hashInviteToken(newInviteToken()));
  });

  it('seal and open with the server secret only', () => {
    const token = newInviteToken();
    const sealed = sealInviteToken(token)!;
    expect(sealed).not.toContain(token);
    expect(sealed.length).toBeLessThanOrEqual(200);
    expect(openInviteToken(sealed)).toBe(token);
    expect(openInviteToken(`${sealed}x`)).toBeNull();
    expect(openInviteToken('garbage')).toBeNull();
    process.env.EMAIL_SECRET = 'another-secret';
    expect(openInviteToken(sealed)).toBeNull();
    process.env.EMAIL_SECRET = 'a-test-secret';
  });
});
