'use client';

import { ArrowLeft, ArrowRight, Check, ImagePlus, Move, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { PhotoSlide } from '@features/photos/photo-carousel';
import { looksLikeImage, pickImageFiles, uploadImage } from '@shared/lib/upload-image';

import { takePendingPhotos } from './pending-photos';
import {
  MAX_PHOTOS,
  PHOTO_FRAMES,
  type Photo,
  type PhotoFrame,
  carouselRatio,
  smallerCopy,
  frameStyle,
  moveFocus,
  photoOverflow,
  photoKey,
} from './photo-doc';

/** Uploads running at once: fast enough, and gentle on a phone's connection. */
const PARALLEL = 3;
/** What a thumbnail carries while it's dragged to a new place. */
const DRAG_TYPE = 'application/x-quire-photo';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A picked photo still uploading: shown at once from the device's copy, with a spinner. */
type Uploading = { key: string; url: string; width: number | null; height: number | null };

/** A picked file's size, read from the device's copy (null if the browser can't show it). */
const sizeOf = (url: string) =>
  new Promise<{ width: number; height: number } | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = url;
  });

/** What the editor can ask of the composer (its "Add photos" button sits in the top bar). */
export type PhotoComposerHandle = {
  /** Choose photos from the device. */
  pick: () => Promise<void>;
  /** Upload and add image files (pasted or dropped into the text). */
  add: (files: File[]) => Promise<void>;
  /** A photo's alt text, set in the publish panel. */
  setAlt: (key: string, alt: string) => void;
};

/**
 * A photo post's photos, in the composer: until there are any, an "Add photos" button (photos can
 * be dropped on it too); then the photos in the frame readers will see (the first photo's shape),
 * to swipe between, with what can be done to the one in view on the photo itself, and below it
 * all the photos as a strip to pick from and reorder (by dragging, or with the arrows, which also
 * work on touch screens).
 * The frame's shape is the first photo's, or one chosen for the post (4:5 or square), which every
 * photo fills; then "Choose what shows" lets the writer drag the photo in view to where it sits.
 * The post's text is their description; alt text is set in the publish panel. Every change goes
 * to `onChange` (the frame to `onFrameChange`).
 */
export function PhotoComposer({
  initial,
  onChange,
  initialFrame = 'original',
  onFrameChange,
  uploadsPrivate,
  ref,
}: {
  initial: Photo[];
  onChange: (photos: Photo[]) => void;
  initialFrame?: PhotoFrame;
  onFrameChange?: (frame: PhotoFrame) => void;
  /** Whether new photos go straight to the private bucket (a post for friends). */
  uploadsPrivate?: () => boolean;
  ref?: Ref<PhotoComposerHandle>;
}) {
  const t = useTranslations('PhotoPost');
  const tErr = useTranslations('Errors');
  const [photos, setPhotos] = useState(initial);
  const [selected, setSelected] = useState<string | null>(initial[0]?.key ?? null);
  const [uploading, setUploading] = useState<Uploading[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fileOver, setFileOver] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);
  const [frame, setFrame] = useState<PhotoFrame>(initialFrame);
  // Choosing what shows of the photo in view (a cropped frame): swiping stops, dragging moves it.
  const [adjusting, setAdjusting] = useState(false);
  // Where the photo sits while it's dragged; stored when it's let go.
  const [dragFocus, setDragFocus] = useState<{ x: number; y: number } | null>(null);
  const dragStart = useRef<{ x: number; y: number; focus: { x: number; y: number } } | null>(null);
  // The newest list, for uploads that finish after more edits.
  const latest = useRef(photos);

  const update = (next: Photo[]) => {
    latest.current = next;
    setPhotos(next);
    onChange(next);
  };
  // What's shown: the photos, then any still uploading (each keeps its key once it's up).
  const shown = [
    ...photos.map((photo) => ({ ...photo, url: smallerCopy(photo, 1280), pending: false })),
    ...uploading.map((item) => ({ ...item, alt: '', pending: true })),
  ];
  const index = Math.max(
    0,
    shown.findIndex((photo) => photo.key === selected),
  );
  const current = shown[index];
  const currentPhoto = current && !current.pending ? photos[index] : undefined;
  const cropped = frame !== 'original';
  const ratio = carouselRatio(shown[0], frame);
  const focusOf = (photo: { key: string; focus?: { x: number; y: number } }) =>
    (adjusting && photo.key === current?.key && dragFocus) || photo.focus || { x: 50, y: 50 };

  const chooseFrame = (next: PhotoFrame) => {
    if (next === frame) return;
    setFrame(next);
    setAdjusting(false);
    onFrameChange?.(next);
    // Stored again, so where each photo sits goes in (or out) with the frame.
    onChange(latest.current);
  };
  const setFocus = (key: string, focus: { x: number; y: number }) =>
    update(latest.current.map((photo) => (photo.key === key ? { ...photo, focus } : photo)));
  const reach = currentPhoto ? photoOverflow(currentPhoto, ratio) : { x: 0, y: 0 };
  const onAdjustDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!adjusting || !currentPhoto) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { x: event.clientX, y: event.clientY, focus: focusOf(currentPhoto) };
  };
  const onAdjustMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragStart.current;
    if (!start) return;
    const box = event.currentTarget.getBoundingClientRect();
    setDragFocus(
      moveFocus(
        start.focus,
        {
          dx: (event.clientX - start.x) / Math.max(1, box.width),
          dy: (event.clientY - start.y) / Math.max(1, box.height),
        },
        reach,
      ),
    );
  };
  const onAdjustUp = () => {
    if (!dragStart.current) return;
    dragStart.current = null;
    if (currentPhoto && dragFocus) setFocus(currentPhoto.key, dragFocus);
    setDragFocus(null);
  };
  // The arrow keys move it too, a step at a time; Escape or Enter is done.
  const onAdjustKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!adjusting || !currentPhoto) return;
    const step = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[
      event.key
    ];
    if (step) {
      event.preventDefault();
      setFocus(
        currentPhoto.key,
        moveFocus(focusOf(currentPhoto), { dx: step[0]! * 0.05, dy: step[1]! * 0.05 }, reach),
      );
    } else if (event.key === 'Escape' || event.key === 'Enter') {
      event.preventDefault();
      setAdjusting(false);
    }
  };

  // The chosen photo in view: slid in when it's picked in the strip, at once on opening, when it's
  // moved (it stays put on screen; its thumbnail shows the move) and under "reduce motion". One
  // chosen by swiping is already there, so nothing moves then; and while a photo slides in, the
  // ones it passes on the way don't count as chosen. Before paint, so a move never flashes the
  // photo that took its place.
  const rowRef = useRef<HTMLDivElement>(null);
  const order = shown.map((photo) => photo.key).join();
  const placed = useRef(false);
  const moved = useRef(false);
  const swiped = useRef(false);
  const sliding = useRef<{ to: number; until: number } | null>(null);
  // Until when a slide started here may still be moving (onSwipe can clear `sliding` sooner).
  const slideEnds = useRef(0);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const wasMoved = moved.current;
    const still = !placed.current || wasMoved || reducedMotion();
    placed.current = true;
    moved.current = false;
    if (swiped.current) {
      swiped.current = false;
      return;
    }
    const left = index * row.clientWidth;
    // A slide that's still going is headed for the photo chosen before: steer it here instead.
    // Leaving it (scrollLeft can still read where it started) let it land on the old photo and
    // choose that one, and an instant scroll doesn't reliably stop it, leaving the frame stuck
    // between two photos.
    const slideGoing = Date.now() < slideEnds.current;
    // After a move, placed again even when the chosen photo's place didn't change (a drag onto
    // the photo in view): left alone, the browser re-snaps the row to the photo that was in view,
    // now somewhere else, and onSwipe takes that for a swipe and chooses it.
    if (!slideGoing && !wasMoved && Math.abs(row.scrollLeft - left) < 2) return;
    const smooth = slideGoing || !still;
    sliding.current = smooth ? { to: index, until: Date.now() + 800 } : null;
    slideEnds.current = smooth ? Date.now() + 800 : 0;
    row.scrollTo({ left, behavior: smooth ? 'smooth' : 'instant' });
  }, [index, shown.length, order]);
  // Thumbnails glide to their new places when the order changes (a move, a drag, a removal),
  // from where each one was drawn before.
  const stripRef = useRef<HTMLOListElement>(null);
  const thumbLefts = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const strip = stripRef.current;
    const lefts = new Map<string, number>();
    if (!strip) {
      thumbLefts.current = lefts;
      return;
    }
    const still = reducedMotion();
    for (const item of strip.querySelectorAll<HTMLElement>('li[data-key]')) {
      const key = item.dataset.key!;
      const left = item.offsetLeft;
      lefts.set(key, left);
      const before = thumbLefts.current.get(key);
      if (still || before === undefined || before === left) continue;
      item.animate([{ transform: `translateX(${before - left}px)` }, { transform: 'none' }], {
        duration: 260,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      });
    }
    thumbLefts.current = lefts;
  }, [order]);

  const onSwipe = (row: HTMLDivElement) => {
    const at = Math.round(row.scrollLeft / Math.max(1, row.clientWidth));
    const slide = sliding.current;
    if (slide && Date.now() < slide.until) {
      if (at === slide.to) sliding.current = null;
      return;
    }
    sliding.current = null;
    const key = shown[at]?.key;
    if (!key || key === current?.key) return;
    swiped.current = true;
    setSelected(key);
  };

  const moveTo = (key: string, to: number) => {
    const list = [...latest.current];
    const from = list.findIndex((photo) => photo.key === key);
    if (from < 0 || to < 0 || to >= list.length || from === to) return;
    const [photo] = list.splice(from, 1);
    list.splice(to, 0, photo!);
    moved.current = true;
    update(list);
  };
  const remove = (key: string) => {
    const list = latest.current;
    const at = list.findIndex((photo) => photo.key === key);
    const rest = list.filter((photo) => photo.key !== key);
    setSelected(rest[Math.min(at, rest.length - 1)]?.key ?? null);
    update(rest);
  };

  const add = async (files: File[]) => {
    const room = MAX_PHOTOS - latest.current.length - uploading.length;
    const chosen = files.filter(looksLikeImage).slice(0, Math.max(0, room));
    setError(files.length > room ? t('tooMany', { max: MAX_PHOTOS }) : null);
    if (chosen.length === 0) return;
    // Show them right away, from the device's own copies, while they upload: the title and
    // description can be written meanwhile. Each keeps its key when it's up.
    const previews = await Promise.all(
      chosen.map(async (file) => {
        const url = URL.createObjectURL(file);
        const size = await sizeOf(url);
        return { key: photoKey(), url, width: size?.width ?? null, height: size?.height ?? null };
      }),
    );
    setUploading((list) => [...list, ...previews]);
    setSelected((now) => now ?? previews[0]!.key);
    const uploaded: Array<Photo | null> = new Array(chosen.length).fill(null);
    let next = 0;
    let failure: string | null = null;
    const worker = async () => {
      while (next < chosen.length) {
        const at = next++;
        const result = await uploadImage(chosen[at]!, { private: uploadsPrivate?.() });
        if ('error' in result) failure = tErr(result.error);
        else {
          uploaded[at] = {
            key: previews[at]!.key,
            src: result.url,
            alt: '',
            width: result.width,
            height: result.height,
            variants: result.variants,
            ...(result.preview ? { preview: result.preview } : {}),
          };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, chosen.length) }, worker));
    if (failure) setError(failure);
    const added = uploaded.filter((photo): photo is Photo => photo !== null);
    if (added.length > 0) update([...latest.current, ...added]);
    const done = new Set(previews.map((item) => item.key));
    setUploading((list) => list.filter((item) => !done.has(item.key)));
    // A photo that didn't make it was showing: move to one that did.
    setSelected((now) =>
      now && done.has(now) && !added.some((photo) => photo.key === now)
        ? (added[0]?.key ?? latest.current[0]?.key ?? null)
        : now,
    );
    for (const item of previews) URL.revokeObjectURL(item.url);
  };

  const pick = async () => add(await pickImageFiles({ multiple: true }));
  const setAlt = (key: string, alt: string) =>
    update(latest.current.map((photo) => (photo.key === key ? { ...photo, alt } : photo)));
  useImperativeHandle(ref, () => ({ pick, add, setAlt }));
  // Photos picked with the camera button before this post opened.
  useEffect(() => {
    const files = takePendingPhotos();
    if (files.length > 0) void add(files);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
  }, []);
  const hasFiles = (event: DragEvent) => [...event.dataTransfer.types].includes('Files');
  const busy = uploading.length > 0;
  const full = shown.length >= MAX_PHOTOS;

  // Icon buttons on the photo, on a dark pill so they read on any picture.
  const tool =
    'relative flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/15 disabled:opacity-35 disabled:hover:bg-transparent';
  // A photo still uploading: blurred (on the photo itself), under a clear turning ring. Both are
  // styled inline, with the ring's keyframes alongside, so they never wait on a stylesheet.
  const blurred = { filter: 'blur(14px)', transform: 'scale(1.08)' } as const;
  const spinner = (size: number) => (
    <span className="absolute inset-0 flex items-center justify-center bg-black/20">
      <span
        aria-hidden
        className="block rounded-full"
        style={{
          width: size,
          height: size,
          border: `${Math.max(2, Math.round(size / 11))}px solid rgb(255 255 255 / 0.35)`,
          borderTopColor: 'rgb(255 255 255)',
          animation: 'quire-upload-spin 0.8s linear infinite',
        }}
      />
    </span>
  );

  return (
    <div
      className="mb-6 space-y-4"
      onDragOver={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setFileOver(true);
      }}
      onDragLeave={() => setFileOver(false)}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setFileOver(false);
        void add([...event.dataTransfer.files]);
      }}
    >
      {busy && (
        // Turning under "reduce motion" too, only slower: it's what says the upload is going.
        <style>{`@keyframes quire-upload-spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){[style*="quire-upload-spin"]{animation-duration:2.4s!important}}`}</style>
      )}
      {!current ? (
        // Before any photos: the frame they'll fill, as wide as the column (photos can be dropped
        // here too).
        <button
          type="button"
          onClick={pick}
          disabled={busy}
          className={`flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed transition-colors disabled:opacity-60 ${
            fileOver
              ? 'border-accent bg-accent-soft text-accent'
              : 'border-line bg-line/20 text-muted hover:border-ink/40 hover:text-ink'
          }`}
          // Nothing to fit yet: the whole column, as tall as a frame can be.
          style={{ aspectRatio: 4 / 3, width: '100%', maxHeight: 'var(--photo-cap, 70vh)' }}
        >
          <ImagePlus size={32} strokeWidth={1.5} aria-hidden />
          <span className="text-[15px] font-medium">{t('addPhotos')}</span>
          <span className="text-sm text-muted">{t('dropHint')}</span>
        </button>
      ) : (
        <section aria-label={t('photos')} className="space-y-3">
          {/* The frame readers get: the first photo decides its shape (or the one chosen), so it
              holds still while moving between photos, and each photo shows whole inside it (or
              fills it, cropped where it sits). */}
          <div className="relative overflow-hidden rounded-xl bg-line/40" style={frameStyle(ratio)}>
            {/* All the photos side by side, to swipe between like a reader does (they snap into
                place); the one in view is the chosen one, and choosing one in the strip slides
                it in. Pinned to the frame's edges, as in the reader's carousel. */}
            <div
              ref={rowRef}
              onScroll={(event) => onSwipe(event.currentTarget)}
              className={`absolute inset-0 flex snap-x snap-mandatory overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                adjusting ? 'overflow-x-hidden' : 'overflow-x-auto'
              }`}
            >
              {shown.map((photo) => (
                <div
                  key={photo.key}
                  className="relative h-full w-full shrink-0 snap-center snap-always overflow-hidden"
                >
                  <div
                    className={`absolute inset-0 flex items-center justify-center ${
                      adjusting && photo.key === current.key
                        ? 'cursor-move touch-none select-none outline-none'
                        : ''
                    }`}
                    style={photo.pending ? blurred : undefined}
                    {...(adjusting && photo.key === current.key
                      ? {
                          role: 'application',
                          'aria-label': t('adjustHint'),
                          tabIndex: 0,
                          onPointerDown: onAdjustDown,
                          onPointerMove: onAdjustMove,
                          onPointerUp: onAdjustUp,
                          onPointerCancel: onAdjustUp,
                          onKeyDown: onAdjustKey,
                        }
                      : {})}
                  >
                    <PhotoSlide
                      photo={{
                        src: photo.url,
                        srcSet: undefined,
                        alt: photo.alt,
                        width: photo.width,
                        height: photo.height,
                        ...(cropped ? { focus: focusOf(photo) } : {}),
                      }}
                      eager={photo.key === current.key}
                      cover={photo.pending || cropped}
                    />
                  </div>
                  {photo.pending && spinner(44)}
                </div>
              ))}
            </div>
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-2.5 left-2.5 surface-photo rounded-full px-2 py-0.5 text-xs font-medium tabular-nums text-white"
            >
              {index + 1}/{shown.length}
            </span>
            {/* The frame's shape, for the whole post; while choosing what shows, what to do. */}
            {adjusting ? (
              <span className="pointer-events-none absolute left-2.5 top-2.5 surface-photo rounded-full px-2.5 py-1 text-xs font-medium text-white">
                {t('adjustHint')}
              </span>
            ) : (
              photos.length > 0 && (
                <div
                  role="radiogroup"
                  aria-label={t('frame')}
                  className="absolute left-2.5 top-2.5 surface-photo flex items-center rounded-full p-0.5 text-white"
                >
                  {PHOTO_FRAMES.map((option) => {
                    const name = {
                      original: 'frameOriginal',
                      portrait: 'framePortrait',
                      square: 'frameSquare',
                    } as const;
                    return (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={frame === option}
                        title={t(`${name[option]}Title`)}
                        onClick={() => chooseFrame(option)}
                        className={`rounded-full px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                          frame === option ? 'bg-white/90 text-black' : 'hover:bg-white/15'
                        }`}
                      >
                        {t(name[option])}
                      </button>
                    );
                  })}
                </div>
              )
            )}
            {/* Nothing to do with a photo until it's up. */}
            {currentPhoto && (
              <div className="absolute bottom-2.5 right-2.5 surface-photo flex items-center rounded-full p-0.5 text-white">
                {photos.length > 1 && !adjusting && (
                  <>
                    <button
                      type="button"
                      className={tool}
                      onClick={() => moveTo(current.key, index - 1)}
                      disabled={index === 0}
                      aria-label={t('moveLeft')}
                      title={t('moveLeft')}
                    >
                      <ArrowLeft size={16} />
                    </button>
                    <button
                      type="button"
                      className={tool}
                      onClick={() => moveTo(current.key, index + 1)}
                      disabled={index >= photos.length - 1}
                      aria-label={t('moveRight')}
                      title={t('moveRight')}
                    >
                      <ArrowRight size={16} />
                    </button>
                    <span aria-hidden className="mx-0.5 h-4 w-px bg-white/30" />
                  </>
                )}
                {cropped && (
                  <>
                    <button
                      type="button"
                      className={tool}
                      onClick={() => setAdjusting((now) => !now)}
                      aria-pressed={adjusting}
                      aria-label={adjusting ? t('adjustDone') : t('adjust')}
                      title={adjusting ? t('adjustDone') : t('adjust')}
                    >
                      {adjusting ? <Check size={16} /> : <Move size={16} />}
                    </button>
                    {!adjusting && <span aria-hidden className="mx-0.5 h-4 w-px bg-white/30" />}
                  </>
                )}
                {!adjusting && (
                  <button
                    type="button"
                    className={tool}
                    onClick={() => remove(current.key)}
                    aria-label={t('remove')}
                    title={t('remove')}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            )}
          </div>
          {/* All photos in order: pick one, drag one to a new place. */}
          {/* Padded (and pulled back out by as much), so the chosen photo's ring isn't clipped. */}
          <ol
            ref={stripRef}
            className="-mx-1 flex gap-2 overflow-x-auto p-1"
            aria-label={t('order')}
          >
            {shown.map((photo, i) => (
              <li
                key={photo.key}
                data-key={photo.key}
                draggable={!photo.pending}
                onDragStart={(event) => {
                  event.dataTransfer.setData(DRAG_TYPE, photo.key);
                  event.dataTransfer.effectAllowed = 'move';
                  setDragged(photo.key);
                }}
                onDragEnd={() => setDragged(null)}
                onDragOver={(event) => {
                  if (![...event.dataTransfer.types].includes(DRAG_TYPE)) return;
                  event.preventDefault();
                  event.stopPropagation();
                }}
                onDrop={(event) => {
                  const key = event.dataTransfer.getData(DRAG_TYPE);
                  if (!key) return;
                  event.preventDefault();
                  event.stopPropagation();
                  moveTo(key, i);
                  setSelected(key);
                  setDragged(null);
                }}
                className={`shrink-0 ${dragged === photo.key ? 'opacity-40' : ''}`}
              >
                <button
                  type="button"
                  onClick={() => setSelected(photo.key)}
                  aria-current={photo.key === current.key ? 'true' : undefined}
                  aria-label={t('photoNumber', { number: i + 1, count: shown.length })}
                  aria-busy={photo.pending || undefined}
                  className={`relative block h-[72px] w-[72px] overflow-hidden rounded-lg ring-offset-2 ring-offset-canvas transition ${
                    photo.key === current.key ? 'ring-2 ring-accent' : 'hover:opacity-80'
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- uploads live on Supabase Storage */}
                  <img
                    src={photo.pending ? photo.url : smallerCopy(photos[i]!, 640)}
                    alt=""
                    draggable={false}
                    className="h-full w-full object-cover"
                    style={photo.pending ? blurred : undefined}
                  />
                  {photo.pending && spinner(24)}
                </button>
              </li>
            ))}
            {!full && (
              <li className="shrink-0">
                <button
                  type="button"
                  onClick={pick}
                  disabled={busy}
                  aria-label={t('addMore')}
                  title={t('addMore')}
                  className={`flex h-[72px] w-[72px] items-center justify-center rounded-lg border border-dashed text-muted transition-colors hover:text-ink disabled:opacity-60 ${
                    fileOver ? 'border-accent bg-accent-soft' : 'border-line'
                  }`}
                >
                  <Plus size={20} />
                </button>
              </li>
            )}
          </ol>
        </section>
      )}

      {error && (
        <p role="status" className="motion-reveal text-sm text-danger error-mark">
          {error}
        </p>
      )}
    </div>
  );
}
