import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { isStoredAvatar } from '@shared/lib/media-path';

const BASE = 'https://ref.supabase.co';
const OWNER = '0b6c3a1e-5a2f-4c1d-9e8b-7f6a5d4c3b2a';
const stored = (path: string) => `${BASE}/storage/v1/object/public/images/${path}`;

describe('isStoredAvatar', () => {
  let before: string | undefined;
  beforeEach(() => {
    before = process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = BASE;
  });
  afterEach(() => {
    if (before === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = before;
  });

  it('takes a photo uploaded to Quire, in its owner folder', () => {
    expect(isStoredAvatar(stored(`${OWNER}/m1x2y3-1a2b3c4d.jpg`))).toBe(true);
    expect(isStoredAvatar(stored(`${OWNER}/m1x2y3-1a2b3c4d.jpg`), OWNER)).toBe(true);
  });

  it('refuses another person folder, other hosts and odd paths', () => {
    const other = '1b6c3a1e-5a2f-4c1d-9e8b-7f6a5d4c3b2a';
    expect(isStoredAvatar(stored(`${other}/a.jpg`), OWNER)).toBe(false);
    expect(
      isStoredAvatar(`https://tracker.example/storage/v1/object/public/images/${OWNER}/a.jpg`),
    ).toBe(false);
    expect(
      isStoredAvatar(`${BASE}.evil.example/storage/v1/object/public/images/${OWNER}/a.jpg`),
    ).toBe(false);
    expect(isStoredAvatar(stored(`${OWNER}/../x/a.jpg`))).toBe(false);
    expect(isStoredAvatar(stored(`${OWNER}/a.jpg?track=1`))).toBe(false);
  });

  it('takes nothing without a configured Supabase', () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(isStoredAvatar(stored(`${OWNER}/a.jpg`))).toBe(false);
  });
});
