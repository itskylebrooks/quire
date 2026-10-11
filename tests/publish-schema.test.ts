import { describe, expect, it } from 'vitest';

import { PublishSettingsSchema, isImageAddress } from '@features/posts/schema';

const valid = {
  status: 'published',
  audience: 'public',
  scheduledAt: null,
  slug: 'river-stairs',
  previewImageUrl: null,
  previewDescription: null,
  socialImageUrl: null,
  socialTitle: null,
  socialDescription: null,
  sectionIds: [],
  topics: [],
  pinned: false,
  pinColor: null,
  commentsEnabled: true,
  reactionsEnabled: true,
} as const;

describe('isImageAddress', () => {
  it("takes web addresses and the writer's own uploads", () => {
    expect(isImageAddress('https://example.com/a.jpg')).toBe(true);
    expect(isImageAddress('/media/0f3c7a1e-2b4d-4e5f-8a9b-0c1d2e3f4a5b/photo.jpg')).toBe(true);
  });

  it('refuses anything else', () => {
    for (const bad of [
      'javascript:alert(1)',
      '/media/../x.jpg',
      '/media/not-a-uuid/photo.jpg',
      '/images/photo.jpg',
      'data:image/png;base64,AAAA',
      '',
    ]) {
      expect(isImageAddress(bad)).toBe(false);
    }
  });
});

describe('PublishSettingsSchema', () => {
  it('publishes with a card image uploaded to Quire', () => {
    const settings = {
      ...valid,
      previewImageUrl: '/media/0f3c7a1e-2b4d-4e5f-8a9b-0c1d2e3f4a5b/card.jpg',
      socialImageUrl: 'https://example.com/share.png',
    };
    const parsed = PublishSettingsSchema.safeParse(settings);
    expect(parsed.success).toBe(true);
  });

  it('refuses an image that is neither a web address nor an upload', () => {
    const parsed = PublishSettingsSchema.safeParse({ ...valid, previewImageUrl: 'card.jpg' });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe('linkHttp');
  });
});
