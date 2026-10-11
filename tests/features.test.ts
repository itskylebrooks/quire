import { describe, expect, it } from 'vitest';

import { FEATURE_DEFAULTS, applyFeatureCookie, envFeatures } from '@shared/lib/features';

describe('feature flags', () => {
  it('hides Topics, Trending, Explore and Stats at launch', () => {
    expect(FEATURE_DEFAULTS).toEqual({
      topics: false,
      trending: false,
      explore: false,
      stats: false,
    });
    expect(envFeatures({})).toEqual(FEATURE_DEFAULTS);
  });

  it('switches each on or off with FEATURE_<NAME>', () => {
    expect(envFeatures({ FEATURE_TOPICS: 'on', FEATURE_STATS: 'TRUE ' })).toEqual({
      topics: true,
      trending: false,
      explore: false,
      stats: true,
    });
    expect(envFeatures({ FEATURE_EXPLORE: '1', FEATURE_TRENDING: 'yes' })).toMatchObject({
      explore: true,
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
    expect(applyFeatureCookie(FEATURE_DEFAULTS, 'topics, explore')).toEqual({
      topics: true,
      trending: false,
      explore: true,
      stats: false,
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
