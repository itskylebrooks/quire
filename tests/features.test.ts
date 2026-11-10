import { describe, expect, it } from 'vitest';

import { FEATURE_DEFAULTS, applyFeatureCookie, envFeatures } from '@shared/lib/features';

describe('feature flags', () => {
  it('shows Topics, Explore and Stats, and hides Trending', () => {
    expect(FEATURE_DEFAULTS).toEqual({
      topics: true,
      trending: false,
      explore: true,
      stats: true,
    });
    expect(envFeatures({})).toEqual(FEATURE_DEFAULTS);
  });

  it('switches each on or off with FEATURE_<NAME>', () => {
    expect(envFeatures({ FEATURE_TOPICS: 'off', FEATURE_TRENDING: 'TRUE ' })).toEqual({
      topics: false,
      trending: true,
      explore: true,
      stats: true,
    });
    expect(envFeatures({ FEATURE_EXPLORE: '0', FEATURE_TRENDING: 'yes' })).toMatchObject({
      explore: false,
      trending: true,
    });
    // Anything unclear leaves the default alone.
    expect(envFeatures({ FEATURE_TOPICS: 'maybe', FEATURE_EXPLORE: '' })).toEqual(FEATURE_DEFAULTS);
  });

  it('lets the test cookie switch features both ways, and ignores the rest', () => {
    const all = envFeatures({
      FEATURE_TOPICS: 'on',
      FEATURE_TRENDING: 'on',
      FEATURE_EXPLORE: 'on',
      FEATURE_STATS: 'on',
    });
    expect(applyFeatureCookie(FEATURE_DEFAULTS, 'trending, !explore')).toEqual({
      topics: true,
      trending: true,
      explore: false,
      stats: true,
    });
    expect(applyFeatureCookie(all, '!stats,!trending,admin,')).toEqual({
      topics: true,
      trending: false,
      explore: true,
      stats: false,
    });
    expect(applyFeatureCookie(FEATURE_DEFAULTS, undefined)).toEqual(FEATURE_DEFAULTS);
  });
});
