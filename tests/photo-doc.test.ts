import { describe, expect, it } from 'vitest';

import {
  carouselRatio,
  frameStyle,
  docFromPhotoPost,
  joinPost,
  moveFocus,
  photoOverflow,
  photoPostFromDoc,
  plainText,
  splitPost,
} from '@features/editor/photo-doc';
import { photosFromDoc } from '@features/photos/photos';
import { imageSize, variantUrl, variantWidthsFor } from '@shared/lib/image-variants';

const photo = (src: string) => ({
  key: src,
  src,
  alt: `Alt for ${src}`,
  width: 2048,
  height: 1365,
  variants: [640, 1280],
});

/** Keys only keep photos apart while editing; they aren't stored. */
const withoutKey = (entry: { key: string }) => ({ ...entry, key: undefined });

describe('photo posts', () => {
  it('keep the photos in one gallery block before the text, and read back the same', () => {
    const post = {
      description: 'A morning at the harbour.\nCold, bright.\n\nThe boats came in late.',
      photos: [photo('https://x.test/a.jpg'), photo('https://x.test/b.jpg')],
    };
    const doc = docFromPhotoPost(post);
    expect(doc.content!.map((node) => node.type)).toEqual(['gallery', 'paragraph', 'paragraph']);
    expect(doc.content![1]!.content!.map((node) => node.type)).toEqual([
      'text',
      'hardBreak',
      'text',
    ]);
    const back = photoPostFromDoc(doc);
    expect(back.description).toBe(post.description);
    expect(back.photos.map(withoutKey)).toEqual(post.photos.map(withoutKey));
  });

  it('split a post into its photos and the text the editor holds, and join them again', () => {
    const body = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi.' }] }],
    };
    const joined = joinPost(body, [photo('https://x.test/a.jpg')]);
    const { photos, body: text } = splitPost(joined);
    expect(photos).toHaveLength(1);
    expect(text).toEqual(body);
    // No photos, no gallery block: an ordinary text post.
    expect(joinPost(body, [])).toEqual(body);
  });

  it('leave images inside an article’s text alone', () => {
    const { photos } = splitPost({
      type: 'doc',
      content: [{ type: 'image', attrs: { src: 'https://x.test/inline.jpg' } }],
    });
    expect(photos).toEqual([]);
  });

  it('read lists in feeds as bullets', () => {
    expect(
      plainText({
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Plans:' }] },
          {
            type: 'bulletList',
            content: [
              {
                type: 'listItem',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Walk' }] }],
              },
              {
                type: 'listItem',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Read' }] }],
              },
            ],
          },
        ],
      }),
    ).toBe('Plans:\n\n• Walk\n• Read');
  });

  it('keep an empty post a valid document', () => {
    expect(docFromPhotoPost({ description: '  ', photos: [] })).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph' }],
    });
  });

  it('ignore photos without an address and odd sizes', () => {
    const { photos } = splitPost({
      type: 'doc',
      content: [
        {
          type: 'gallery',
          attrs: {
            photos: [{ src: '' }, { src: 'https://x.test/c.png', width: -3, variants: ['x', 640] }],
          },
        },
      ],
    });
    expect(photos).toHaveLength(1);
    expect(photos[0]).toMatchObject({ width: null, variants: [640] });
  });

  it('give a carousel the first photo’s shape, between portrait (4:5) and wide (2:1)', () => {
    expect(carouselRatio({ width: 1500, height: 1000 })).toBe(1.5);
    expect(carouselRatio({ width: 1024, height: 1536 })).toBe(4 / 5);
    expect(carouselRatio({ width: 4000, height: 1000 })).toBe(2);
    expect(carouselRatio({ width: null, height: null })).toBeCloseTo(4 / 3);
  });

  it('give a carousel the shape chosen for the post, whatever the first photo’s', () => {
    expect(carouselRatio({ width: 4000, height: 1000 }, 'portrait')).toBe(4 / 5);
    expect(carouselRatio({ width: 1000, height: 3000 }, 'square')).toBe(1);
    expect(carouselRatio({ width: 1500, height: 1000 }, 'original')).toBe(1.5);
  });

  it('store a chosen frame, and where each photo sits only while the frame crops', () => {
    const body = { type: 'doc', content: [{ type: 'paragraph' }] };
    const placed = { ...photo('/media/a.jpg'), focus: { x: 20, y: 80 } };
    const square = joinPost(body, [placed], 'square');
    expect(square.content![0]!.attrs).toMatchObject({
      frame: 'square',
      photos: [{ focus: { x: 20, y: 80 } }],
    });
    expect(splitPost(square)).toMatchObject({
      frame: 'square',
      photos: [{ focus: { x: 20, y: 80 } }],
    });
    // Back to the photos' own shape: nothing about frames or focus is stored.
    const original = joinPost(body, [placed], 'original');
    expect(original.content![0]!.attrs).not.toHaveProperty('frame');
    expect(original.content![0]!.attrs!.photos[0]).not.toHaveProperty('focus');
    expect(splitPost(original).frame).toBe('original');
  });

  it('read only sensible frames, focus and previews back', () => {
    const { photos, frame } = splitPost({
      type: 'doc',
      content: [
        {
          type: 'gallery',
          attrs: {
            frame: 'panorama',
            photos: [
              {
                src: '/media/a.jpg',
                focus: { x: 140, y: -3 },
                preview: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAH',
              },
              { src: '/media/b.jpg', focus: { x: 'left' }, preview: 'javascript:alert(1)' },
              { src: '/media/c.jpg', preview: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
            ],
          },
        },
      ],
    });
    expect(frame).toBe('original');
    expect(photos[0]).toMatchObject({
      focus: { x: 100, y: 0 },
      preview: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAH',
    });
    expect(photos[1]).not.toHaveProperty('focus');
    expect(photos[1]).not.toHaveProperty('preview');
    expect(photos[2]).not.toHaveProperty('preview');
  });

  it('show a cropped post’s photos filling the frame, each where it sits (the middle at first)', () => {
    const doc = joinPost(
      { type: 'doc', content: [] },
      [{ ...photo('/media/a.jpg'), focus: { x: 10, y: 50 } }, photo('/media/b.jpg')],
      'portrait',
    );
    const shown = photosFromDoc(doc)!;
    expect(shown).toMatchObject({ ratio: 4 / 5, fill: true });
    expect(shown.items.map((item) => item.focus)).toEqual([
      { x: 10, y: 50 },
      { x: 50, y: 50 },
    ]);
    const whole = photosFromDoc(joinPost({ type: 'doc', content: [] }, [photo('/media/a.jpg')]))!;
    expect(whole.fill).toBe(false);
    expect(whole.items[0]).not.toHaveProperty('focus');
  });

  it('move a photo in its frame by as much as it reaches past it', () => {
    // A 3:2 photo in a square frame reaches half the frame's width past it, sideways only.
    expect(photoOverflow({ width: 1500, height: 1000 }, 1)).toEqual({ x: 0.5, y: 0 });
    expect(photoOverflow({ width: 1000, height: 2000 }, 4 / 5).y).toBeCloseTo(0.6);
    // Dragging right by a quarter of the frame shows more of its left: half of its reach.
    expect(moveFocus({ x: 50, y: 50 }, { dx: 0.25, dy: 0.3 }, { x: 0.5, y: 0 })).toEqual({
      x: 0,
      y: 50,
    });
    expect(moveFocus({ x: 50, y: 50 }, { dx: -0.1, dy: 0 }, { x: 0.5, y: 0 })).toEqual({
      x: 70,
      y: 50,
    });
  });

  it('keep the frame’s shape: full width, or narrower when the screen caps its height', () => {
    expect(frameStyle(4 / 5)).toEqual({
      aspectRatio: 4 / 5,
      width: '100%',
      maxWidth: 'calc(var(--photo-cap, 70vh) * 0.8)',
      marginInline: 'auto',
    });
  });
});

describe('image sizes', () => {
  it('name smaller copies next to the original', () => {
    expect(variantUrl('https://s.test/u/abc.jpg', 640)).toBe('https://s.test/u/abc-640w.jpg');
    expect(variantWidthsFor(2048)).toEqual([640, 1280]);
    expect(variantWidthsFor(900)).toEqual([640]);
    expect(variantWidthsFor(500)).toEqual([]);
  });

  it('build a srcset only from sensible attributes', () => {
    expect(
      imageSize({ width: 2048, height: 1000, variants: [640, 1280] }, 'https://s.test/a.jpg')
        .srcSet,
    ).toBe(
      'https://s.test/a-640w.jpg 640w, https://s.test/a-1280w.jpg 1280w, https://s.test/a.jpg 2048w',
    );
    expect(imageSize({ width: 2048, variants: [] }, 'https://s.test/a.jpg').srcSet).toBeUndefined();
    expect(imageSize({ width: '2048', variants: [640] }, 'https://s.test/a.jpg')).toEqual({
      width: null,
      height: null,
      srcSet: undefined,
    });
    // Copies wider than the image itself are ignored.
    expect(
      imageSize({ width: 800, height: 600, variants: [640, 1280] }, 'https://s.test/a.jpg').srcSet,
    ).toBe('https://s.test/a-640w.jpg 640w, https://s.test/a.jpg 800w');
  });
});
