import { describe, expect, it } from 'vitest';

import { safeNextPath } from '@shared/lib/safe-next';

describe('safeNextPath', () => {
  it('keeps same-site paths', () => {
    expect(safeNextPath('/write')).toBe('/write');
    expect(safeNextPath('/@mira/river-stairs?x=1#c_2')).toBe('/@mira/river-stairs?x=1#c_2');
  });

  it('rejects other hosts and tricks', () => {
    for (const bad of [
      '//evil.example',
      '/\\evil.example',
      '/\\/evil',
      'https://evil.example',
      'evil',
      '/ok\nx',
      '',
    ]) {
      expect(safeNextPath(bad)).toBe('/');
    }
    expect(safeNextPath(['/a', '/b'])).toBe('/');
    expect(safeNextPath(undefined)).toBe('/');
  });
});
