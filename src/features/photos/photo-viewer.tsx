'use client';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import type { CarouselPhoto } from '@features/posts/types';
import { Modal } from '@shared/ui/modal';

/**
 * A photo opened on its own: the whole photo, as large as the screen allows, with rounded
 * corners, on a dark backdrop. Swipe, the arrows or the arrow keys move between the post's
 * photos; Escape, the close button or a tap beside the photo close it.
 */
export function PhotoViewer({
  photos,
  start,
  open,
  onClose,
}: {
  photos: CarouselPhoto[];
  start: number;
  open: boolean;
  /** With the photo it ended on. */
  onClose: (at: number) => void;
}) {
  const t = useTranslations('Photos');
  const titleId = useId();
  return (
    <Modal open={open} onClose={() => onClose(start)} labelledBy={titleId} fullscreen>
      <ViewerBody photos={photos} start={start} titleId={titleId} onClose={onClose} t={t} />
    </Modal>
  );
}

function ViewerBody({
  photos,
  start,
  titleId,
  onClose,
  t,
}: {
  photos: CarouselPhoto[];
  start: number;
  titleId: string;
  onClose: (at: number) => void;
  t: ReturnType<typeof useTranslations<'Photos'>>;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(start);
  // Whether it shows the chosen photo yet. The dialog opens after this mounts, so wait until it
  // has a size, jump there, and only then answer to keys.
  const [ready, setReady] = useState(false);
  const count = photos.length;

  useEffect(() => {
    let frame = 0;
    const place = () => {
      const el = track.current;
      if (!el || el.clientWidth === 0) {
        frame = requestAnimationFrame(place);
        return;
      }
      el.scrollLeft = start * el.clientWidth;
      setReady(true);
    };
    frame = requestAnimationFrame(place);
    return () => cancelAnimationFrame(frame);
  }, [start]);

  const go = (to: number) => {
    const el = track.current;
    if (!el) return;
    const target = Math.max(0, Math.min(count - 1, to));
    el.scrollTo({ left: target * el.clientWidth, behavior: 'smooth' });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!ready) return;
      if (event.key === 'ArrowRight') go(index + 1);
      else if (event.key === 'ArrowLeft') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const round =
    'flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25';

  return (
    <div className="relative h-full w-full">
      <h2 id={titleId} className="sr-only">
        {t('viewer')}
      </h2>
      <div
        ref={track}
        onScroll={(event) => {
          const el = event.currentTarget;
          setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
        className="flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {photos.map((photo, i) => (
          <div
            key={`${photo.src}-${i}`}
            onClick={(event) => event.target === event.currentTarget && onClose(index)}
            className="flex h-full w-full shrink-0 snap-center snap-always items-center justify-center px-3 py-16 sm:px-16"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- uploads live on Supabase Storage */}
            <img
              src={photo.src}
              srcSet={photo.srcSet}
              sizes={photo.srcSet ? '100vw' : undefined}
              width={photo.width ?? undefined}
              height={photo.height ?? undefined}
              alt={photo.alt}
              loading={Math.abs(i - start) <= 1 ? 'eager' : 'lazy'}
              crossOrigin="anonymous"
              draggable={false}
              className="h-auto max-h-full w-auto max-w-full rounded-xl object-contain"
            />
          </div>
        ))}
      </div>
      {ready && count > 1 && (
        <span
          className="absolute left-4 top-4 rounded-full bg-white/15 px-2.5 py-1 text-sm tabular-nums text-white"
          aria-live="polite"
        >
          {t('position', { number: index + 1, count })}
        </span>
      )}
      <button
        type="button"
        onClick={() => onClose(index)}
        aria-label={t('close')}
        className={`${round} absolute right-4 top-4`}
      >
        <X size={20} />
      </button>
      {count > 1 && index > 0 && (
        <button
          type="button"
          onClick={() => go(index - 1)}
          aria-label={t('previous')}
          className={`${round} absolute left-4 top-1/2 hidden -translate-y-1/2 [@media(hover:hover)]:flex`}
        >
          <ChevronLeft size={22} />
        </button>
      )}
      {count > 1 && index < count - 1 && (
        <button
          type="button"
          onClick={() => go(index + 1)}
          aria-label={t('next')}
          className={`${round} absolute right-4 top-1/2 hidden -translate-y-1/2 [@media(hover:hover)]:flex`}
        >
          <ChevronRight size={22} />
        </button>
      )}
    </div>
  );
}
