import { afterEach, describe, expect, it, vi } from 'vitest';

import { lastAudience, rememberAudience } from '@features/editor/last-audience';

/** An in-memory stand-in for the browser's localStorage. */
function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('the last audience per kind of post', () => {
  it('is nothing before the first post, then the last one published', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    expect(lastAudience('photos')).toBeNull();
    rememberAudience('photos', 'friends');
    expect(lastAudience('photos')).toBe('friends');
    rememberAudience('photos', 'public');
    expect(lastAudience('photos')).toBe('public');
  });

  it('keeps photos and writing apart', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    rememberAudience('photos', 'friends');
    expect(lastAudience('writing')).toBeNull();
    rememberAudience('writing', 'public');
    expect(lastAudience('photos')).toBe('friends');
  });

  it('ignores a stray stored value', () => {
    const storage = memoryStorage();
    storage.setItem('quire-audience-writing', 'everyone');
    vi.stubGlobal('localStorage', storage);
    expect(lastAudience('writing')).toBeNull();
  });

  it('changes nothing when storage is blocked', () => {
    const blocked = () => {
      throw new Error('SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    expect(() => rememberAudience('photos', 'friends')).not.toThrow();
    expect(lastAudience('photos')).toBeNull();
  });
});
