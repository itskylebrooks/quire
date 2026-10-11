import { describe, expect, it } from 'vitest';

import { browserCookieSecure } from '@shared/lib/cookies';

describe('browserCookieSecure', () => {
  it('adds nothing outside a browser', () => {
    expect(browserCookieSecure()).toBe('');
  });
});
