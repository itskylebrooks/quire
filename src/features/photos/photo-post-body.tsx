import type { PostPhotos } from '@features/posts/types';

import { PhotoCarousel } from './photo-carousel';
import { PhotoDescription } from './photo-description';

/** How wide the post page's carousel shows: the post's own column. */
const PAGE_SIZES = '(min-width: 760px) 680px, 100vw';

/** A photo post on its own page: the carousel, as wide as the text, then the words. */
export function PhotoPostBody({ photos, label }: { photos: PostPhotos; label: string }) {
  return (
    <div>
      <div>
        <PhotoCarousel
          photos={photos.items}
          ratio={photos.ratio}
          fill={photos.fill}
          sizes={PAGE_SIZES}
          label={label}
          eager
        />
      </div>
      {photos.description && (
        <div className="mt-6">
          <PhotoDescription body={photos.body} />
        </div>
      )}
    </div>
  );
}
