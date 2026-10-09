'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';

import type { CarouselPhoto } from '@features/posts/types';

import { PhotoViewer } from './photo-viewer';

/**
 * The colors along a photo's edges, as a gradient for the space beside it: left to right for a
 * photo narrower than the frame, top to bottom for a wider one. Null when it fills the frame,
 * or its pixels can't be read.
 */
function edgeFill(img: HTMLImageElement, frame: number): string | null {
  const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
  if (!img.naturalWidth || Math.abs(ratio - frame) < 0.02) return null;
  try {
    const size = 16;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(img, 0, 0, size, size);
    const { data } = context.getImageData(0, 0, size, size);
    const average = (pick: (x: number, y: number) => boolean) => {
      const sum = [0, 0, 0];
      let n = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (!pick(x, y)) continue;
          const at = (y * size + x) * 4;
          sum[0] += data[at]!;
          sum[1] += data[at + 1]!;
          sum[2] += data[at + 2]!;
          n++;
        }
      }
      return `rgb(${sum.map((value) => Math.round(value / n)).join(' ')})`;
    };
    return ratio < frame
      ? `linear-gradient(to right, ${average((x) => x < 2)}, ${average((x) => x >= size - 2)})`
      : `linear-gradient(to bottom, ${average((_, y) => y < 2)}, ${average((_, y) => y >= size - 2)})`;
  } catch {
    // A host that doesn't allow reading pixels: the plain backdrop stays.
    return null;
  }
}

/**
 * One photo, shown whole. The frame rounds the corners; a photo of another shape than the frame
 * leaves space beside it, filled with the colors of its own edges (no blur), so it doesn't sit
 * in empty bars.
 */
function Slide({
  photo,
  ratio,
  sizes,
  eager,
}: {
  photo: CarouselPhoto;
  ratio: number;
  sizes: string;
  eager: boolean;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [fill, setFill] = useState<string | null>(null);
  // A photo of the frame's shape fills it edge to edge, no backdrop at all. Another shape is
  // sized from its own proportions to touch two sides exactly.
  const own = photo.width && photo.height ? photo.width / photo.height : null;
  const fits = !own || Math.abs(own - ratio) < 0.02;
  const box = fits
    ? 'h-full w-full object-cover'
    : own < ratio
      ? 'h-full w-auto max-w-full'
      : 'h-auto w-full max-h-full';
  // A photo that loaded before the page came alive missed its load event.
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && !fits) setFill(edgeFill(img, ratio));
  }, [ratio, fits]);
  return (
    <>
      <span
        aria-hidden
        className={`absolute inset-0 transition-opacity duration-300 ${fill ? 'opacity-100' : 'opacity-0'}`}
        style={fill ? { backgroundImage: fill } : undefined}
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- uploads live on Supabase Storage */}
      <img
        ref={ref}
        src={photo.src}
        srcSet={photo.srcSet}
        sizes={photo.srcSet ? sizes : undefined}
        width={photo.width ?? undefined}
        height={photo.height ?? undefined}
        alt={photo.alt}
        loading={eager ? 'eager' : 'lazy'}
        crossOrigin="anonymous"
        draggable={false}
        onLoad={(event) => !fits && setFill(edgeFill(event.currentTarget, ratio))}
        className={`relative ${box}`}
        style={fits ? undefined : { aspectRatio: own! }}
      />
    </>
  );
}

/** At most this many dots; past it the counter says enough. */
const MAX_DOTS = 10;

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A photo post's photos side by side: swipe or scroll sideways (they snap into place), use the
 * arrows that appear on hover with a mouse, or the arrow keys. All share one frame, so its height
 * never changes while swiping; each photo shows whole inside it (see Slide). Tapping a photo
 * opens it in the full-screen viewer.
 */
export function PhotoCarousel({
  photos,
  ratio,
  sizes,
  label,
  eager = false,
}: {
  photos: CarouselPhoto[];
  ratio: number;
  /** How wide the carousel shows, for picking each photo's copy. */
  sizes: string;
  /** Names the carousel (the post's name). */
  label: string;
  /** Load the first photo right away (the top of a post page). */
  eager?: boolean;
}) {
  const t = useTranslations('Photos');
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  // Which photo the viewer opened on. Kept while it closes, so the closing fade shows the
  // same photo instead of jumping back to the first.
  const [viewerAt, setViewerAt] = useState(0);
  const [open, setOpen] = useState(false);
  const count = photos.length;

  const go = (to: number) => {
    const el = track.current;
    if (!el) return;
    const target = Math.max(0, Math.min(count - 1, to));
    el.scrollTo({ left: target * el.clientWidth, behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowRight') go(index + 1);
    else if (event.key === 'ArrowLeft') go(index - 1);
    else return;
    event.preventDefault();
  };
  const arrow =
    'absolute top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-canvas/90 text-ink shadow-md opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:hover)]:flex';

  return (
    <>
      <div
        role="region"
        aria-roledescription={t('carousel')}
        aria-label={label}
        className="group relative overflow-hidden rounded-xl"
        style={{ aspectRatio: ratio }}
      >
        <div
          ref={track}
          tabIndex={count > 1 ? 0 : undefined}
          onKeyDown={onKeyDown}
          onScroll={(event) => {
            const el = event.currentTarget;
            setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
          }}
          className="flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {photos.map((photo, i) => (
            <button
              key={`${photo.src}-${i}`}
              type="button"
              onClick={() => {
                setViewerAt(i);
                setOpen(true);
              }}
              aria-label={t('open', { number: i + 1, count })}
              className="relative flex h-full w-full shrink-0 snap-center snap-always items-center justify-center"
            >
              <Slide photo={photo} ratio={ratio} sizes={sizes} eager={eager && i === 0} />
            </button>
          ))}
        </div>

        {count > 1 && (
          <>
            <span
              aria-hidden
              className="pointer-events-none absolute right-2.5 top-2.5 rounded-full bg-black/55 px-2 py-0.5 text-xs font-medium tabular-nums text-white"
            >
              {index + 1}/{count}
            </span>
            {count <= MAX_DOTS && (
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center gap-1.5"
              >
                {photos.map((photo, i) => (
                  <span
                    key={`${photo.src}-${i}`}
                    className={`h-1.5 w-1.5 rounded-full shadow transition-colors ${i === index ? 'bg-white' : 'bg-white/50'}`}
                  />
                ))}
              </span>
            )}
            {index > 0 && (
              <button
                type="button"
                onClick={() => go(index - 1)}
                aria-label={t('previous')}
                className={`${arrow} left-2.5`}
              >
                <ChevronLeft size={18} />
              </button>
            )}
            {index < count - 1 && (
              <button
                type="button"
                onClick={() => go(index + 1)}
                aria-label={t('next')}
                className={`${arrow} right-2.5`}
              >
                <ChevronRight size={18} />
              </button>
            )}
            <span className="sr-only" aria-live="polite">
              {t('position', { number: index + 1, count })}
            </span>
          </>
        )}
      </div>
      <PhotoViewer
        photos={photos}
        start={viewerAt}
        open={open}
        onClose={(at) => {
          setOpen(false);
          // Come back to the photo the viewer ended on.
          const el = track.current;
          if (el) el.scrollLeft = at * el.clientWidth;
        }}
      />
    </>
  );
}
