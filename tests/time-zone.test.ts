import { describe, expect, it } from 'vitest';

import { isTimeZone, pickTimeZone } from '../src/i18n/time-zone';

describe('the reader’s time zone', () => {
  it('knows real zones and nothing else', () => {
    expect(isTimeZone('Europe/Berlin')).toBe(true);
    expect(isTimeZone('America/Argentina/Buenos_Aires')).toBe(true);
    expect(isTimeZone('Mars/Olympus_Mons')).toBe(false);
    expect(isTimeZone('')).toBe(false);
    expect(isTimeZone(undefined)).toBe(false);
  });

  it('prefers what the browser reported, then the host’s guess, then UTC', () => {
    expect(pickTimeZone('Europe%2FBerlin', 'America/New_York')).toBe('Europe/Berlin');
    expect(pickTimeZone(undefined, 'America/New_York')).toBe('America/New_York');
    expect(pickTimeZone('nonsense', null)).toBe('UTC');
    expect(pickTimeZone('%E0%A4%A', null)).toBe('UTC'); // Not even decodable.
  });
});
