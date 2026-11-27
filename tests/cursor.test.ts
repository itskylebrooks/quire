import { describe, expect, it } from 'vitest';

import {
  decodeFeedCursor,
  decodeKeyset,
  decodeOffset,
  encodeFeedCursor,
  encodeKeyset,
  encodeOffset,
} from '@shared/lib/cursor';

const id = '5b81a3fc-8b17-4a3f-8bf9-c504aa15cbda';

describe('paging cursors', () => {
  it('round-trips keyset and offset cursors', () => {
    const at = '2026-10-06T19:36:52.538Z';
    expect(decodeKeyset(encodeKeyset({ at, id }))).toEqual({ at, id });
    expect(decodeOffset(encodeOffset(40))).toBe(40);
  });

  it('rejects tampered or foreign values', () => {
    const inject = btoa('k|2026-10-06T00:00:00Z),or(id.neq.x|' + id);
    for (const bad of [
      inject,
      'nope',
      '',
      btoa('k|yesterday|' + id),
      btoa('k|2026-10-06T00:00:00Z|1 or 1=1'),
      42,
      null,
    ]) {
      expect(decodeKeyset(bad)).toBeNull();
    }
    for (const bad of [btoa('o|-1'), btoa('o|1.5'), btoa('o|99999'), btoa('k|x|y'), 'zzz']) {
      expect(decodeOffset(bad)).toBeNull();
    }
  });
});

describe('feed cursors', () => {
  const at = '2026-10-07T10:00:00.000Z';
  it('round-trip posts and recommendations', () => {
    for (const key of ['p6f9c1d2e-3b4a-4c5d-8e7f-0a1b2c3d4e5f', 'r0000000000000000042']) {
      expect(decodeFeedCursor(encodeFeedCursor({ at, key }))).toEqual({ at, key });
    }
  });
  it('reject anything else', () => {
    expect(decodeFeedCursor(encodeFeedCursor({ at, key: 'r42' }))).toBeNull();
    expect(decodeFeedCursor(encodeFeedCursor({ at, key: "p' or 1=1" }))).toBeNull();
    expect(
      decodeFeedCursor(encodeKeyset({ at, id: '6f9c1d2e-3b4a-4c5d-8e7f-0a1b2c3d4e5f' })),
    ).toBeNull();
    expect(decodeFeedCursor('garbage')).toBeNull();
  });
});
