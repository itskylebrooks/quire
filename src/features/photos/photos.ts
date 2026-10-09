import type { JSONContent } from '@tiptap/core';

import { carouselRatio, photoPostFromDoc, splitPost } from '@features/editor/photo-doc';
import type { PostPhotos } from '@features/posts/types';
import { imageSize } from '@shared/lib/image-variants';

/** A photo post's photos and description as pages show them; null when it has no photos. */
export function photosFromDoc(doc: JSONContent): PostPhotos | null {
  const post = photoPostFromDoc(doc);
  const items = post.photos.flatMap((photo) => {
    if (!/^(https?:\/\/|\/media\/)/.test(photo.src)) return [];
    const size = imageSize(photo, photo.src);
    return [
      {
        src: photo.src,
        alt: photo.alt,
        width: size.width,
        height: size.height,
        srcSet: size.srcSet,
      },
    ];
  });
  if (items.length === 0) return null;
  return {
    items,
    ratio: carouselRatio(items[0]),
    description: post.description,
    body: splitPost(doc).body,
    count: items.length,
  };
}
