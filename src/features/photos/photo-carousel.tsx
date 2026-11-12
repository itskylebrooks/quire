'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';

import { frameStyle } from '@features/editor/photo-doc';
import type { CarouselPhoto } from '@features/posts/types';
import { QUICK_REACTION, useReactions } from '@features/reactions/reactions-state';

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

/** The frame's own shape as it's drawn (its height may be capped by the screen). */
const frameRatio = (img: HTMLImageElement) => {
  const box = img.parentElement?.getBoundingClientRect();
  return box && box.height > 0 ? box.width / box.height : 1;
};

/**
 * One photo, shown whole. The frame rounds the corners; a photo of another shape than the frame
 * as drawn (a later photo, or a tall one under the screen's height cap) leaves space beside it,
 * filled with the colors of its own edges (no blur), so it doesn't sit in empty bars. With
 * `cover` it fills the frame instead, cropped where its focus says (a post cropped to a shape).
 * Until it has loaded, its preview (a few of its pixels, blurred) holds its place, so a feed
 * never shows empty frames. Also the composer's preview, so writers see the frame readers will.
 */
export function PhotoSlide({
  photo,
  sizes,
  eager,
  cover = false,
  onLoaded,
}: {
  photo: CarouselPhoto;
  sizes?: string;
  eager: boolean;
  /** Fill the frame edge to edge (a cropped post, or the composer's preview while uploading). */
  cover?: boolean;
  /** Once the photo is in (to fetch the next one meanwhile). */
  onLoaded?: () => void;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [fill, setFill] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const done = (img: HTMLImageElement) => {
    setLoaded(true);
    if (!cover) setFill(edgeFill(img, frameRatio(img)));
    onLoaded?.();
  };
  // A photo that loaded before the page came alive missed its load event.
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.naturalWidth > 0) done(img);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mounting
  }, [cover]);
  return (
    <>
      {photo.preview && (
        <span
          aria-hidden
          className={`absolute inset-0 transition-opacity duration-300 ${loaded ? 'opacity-0' : 'opacity-100'}`}
          style={{
            backgroundImage: `url("${photo.preview}")`,
            backgroundSize: 'cover',
            backgroundPosition: photo.focus ? `${photo.focus.x}% ${photo.focus.y}%` : 'center',
            filter: 'blur(16px)',
            transform: 'scale(1.15)',
          }}
        />
      )}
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
        sizes={photo.srcSet && sizes ? sizes : undefined}
        width={photo.width ?? undefined}
        height={photo.height ?? undefined}
        alt={photo.alt}
        loading={eager ? 'eager' : 'lazy'}
        crossOrigin="anonymous"
        draggable={false}
        onLoad={(event) => done(event.currentTarget)}
        className="relative h-full w-full object-contain"
        // Also inline: a photo must never stretch, even with a stylesheet out of date.
        style={{
          objectFit: cover ? 'cover' : 'contain',
          objectPosition: cover && photo.focus ? `${photo.focus.x}% ${photo.focus.y}%` : undefined,
        }}
      />
    </>
  );
}

/** At most this many dots; past it the counter says enough. */
const MAX_DOTS = 10;

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Two taps this close together, in time (ms) and space (px), are a double tap. */
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_PX = 30;

/**
 * A photo post's photos side by side: swipe or scroll sideways (they snap into place), use the
 * arrows that appear on hover with a mouse, or the arrow keys. All share one frame, so its height
 * never changes while swiping; each photo shows whole inside it (see PhotoSlide). A tap does
 * nothing: photos are already whole, and a stray tap mid-swipe shouldn't open anything. A double
 * tap sends a like where the post takes reactions (inside a ReactionsProvider): never a heart,
 * which is chosen, and never taking the like back.
 */
export function PhotoCarousel({
  photos,
  ratio,
  fill = false,
  sizes,
  label,
  eager = false,
}: {
  photos: CarouselPhoto[];
  ratio: number;
  /** The photos fill the frame, each cropped where its focus says (a shape chosen for the post). */
  fill?: boolean;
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
  // The photos fetched so far, up to this one: the one in view and the next, so a swipe finds
  // it there. The first counts once it's in (lazy, it waits until the post is near).
  const [reach, setReach] = useState(0);
  const count = photos.length;
  const reactions = useReactions();
  const lastTap = useRef<{ at: number; x: number; y: number; scroll: number } | null>(null);
  // Counts the double taps, so each one plays the like again.
  const [burst, setBurst] = useState(0);
  // A swipe never ends in a pointerup (the browser takes the touch over and cancels it), and a
  // tap that moved the row isn't a tap.
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!reactions || event.button !== 0) return;
    const scroll = event.currentTarget.scrollLeft;
    const last = lastTap.current;
    if (
      last &&
      event.timeStamp - last.at < DOUBLE_TAP_MS &&
      Math.hypot(event.clientX - last.x, event.clientY - last.y) < DOUBLE_TAP_PX &&
      Math.abs(scroll - last.scroll) < 4
    ) {
      lastTap.current = null;
      if (reactions.quick()) setBurst((n) => n + 1);
      return;
    }
    lastTap.current = { at: event.timeStamp, x: event.clientX, y: event.clientY, scroll };
  };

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
    'absolute top-1/2 hidden h-8 w-8 -translate-y-1/2 items-center justify-center surface-float rounded-full border text-ink opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:hover)]:flex';

  return (
    <div
      role="region"
      aria-roledescription={t('carousel')}
      aria-label={label}
      className="group relative overflow-hidden rounded-xl"
      style={frameStyle(ratio)}
    >
      <div
        ref={track}
        tabIndex={count > 1 ? 0 : undefined}
        onKeyDown={onKeyDown}
        onPointerUp={onPointerUp}
        onScroll={(event) => {
          const el = event.currentTarget;
          const at = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
          setIndex(at);
          setReach((now) => Math.max(now, at + 1));
        }}
        // Pinned to the frame's edges rather than h-full: with the frame's height capped by the
        // screen, WebKit resolves a percentage height against the uncapped aspect-ratio height,
        // which pushed photos up. Absolute insets always follow the box as drawn.
        // Where a double tap likes, it mustn't zoom the page instead (pinching still does).
        // Sideways only: overflow-x alone makes the other axis scroll too.
        className={`absolute inset-0 flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          reactions ? 'touch-manipulation select-none' : ''
        }`}
      >
        {photos.map((photo, i) => (
          // Clipped: the loading preview is drawn a bit larger than its slide (to hide the blur's
          // soft edges), and unclipped it made the row scrollable past every photo, both ways.
          <div
            key={`${photo.src}-${i}`}
            className="relative flex h-full w-full shrink-0 snap-center snap-always items-center justify-center overflow-hidden"
          >
            <PhotoSlide
              photo={photo}
              sizes={sizes}
              eager={(eager && i === 0) || (i > 0 && i <= reach)}
              cover={fill}
              onLoaded={i === 0 ? () => setReach((now) => Math.max(now, 1)) : undefined}
            />
          </div>
        ))}
      </div>

      {burst > 0 && (
        <span
          key={burst}
          aria-hidden
          className="photo-burst pointer-events-none absolute inset-0 flex items-center justify-center text-[72px] leading-none"
        >
          {QUICK_REACTION}
        </span>
      )}
      {count > 1 && (
        <>
          <span
            aria-hidden
            className="pointer-events-none absolute right-2.5 top-2.5 surface-photo rounded-full px-2 py-0.5 text-xs font-medium tabular-nums text-white"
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
  );
}
