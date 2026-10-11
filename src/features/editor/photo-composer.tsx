'use client';

import { ArrowLeft, ArrowRight, Captions, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type DragEvent, type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react';

import { PhotoSlide } from '@features/photos/photo-carousel';
import { variantUrl } from '@shared/lib/image-variants';
import { looksLikeImage, pickImageFiles, uploadImage } from '@shared/lib/upload-image';

import { takePendingPhotos } from './pending-photos';
import { MAX_PHOTOS, type Photo, carouselRatio, frameStyle, photoKey } from './photo-doc';

const MAX_ALT = 500;
/** Uploads running at once: fast enough, and gentle on a phone's connection. */
const PARALLEL = 3;
/** What a thumbnail carries while it's dragged to a new place. */
const DRAG_TYPE = 'application/x-quire-photo';

/** A smaller copy of a photo when one exists (thumbnails, the editor's preview). */
const copyOf = (photo: Photo, width: number) =>
  photo.variants.includes(width) ? variantUrl(photo.src, width) : photo.src;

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
};

/**
 * A photo post's photos, in the composer: until there are any, an "Add photos" button (photos can
 * be dropped on it too); then the chosen photo in the frame readers will see (the first photo's
 * shape), with what can be done to it on the photo itself, and below it all the photos as a strip
 * to pick from and reorder (by dragging, or with the arrows, which also work on touch screens).
 * The post's text is their description. Every change goes to `onChange`.
 */
export function PhotoComposer({
  initial,
  onChange,
  ref,
}: {
  initial: Photo[];
  onChange: (photos: Photo[]) => void;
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
  const [altOpen, setAltOpen] = useState(false);
  // The newest list, for uploads that finish after more edits.
  const latest = useRef(photos);

  const update = (next: Photo[]) => {
    latest.current = next;
    setPhotos(next);
    onChange(next);
  };
  // What's shown: the photos, then any still uploading (each keeps its key once it's up).
  const shown = [
    ...photos.map((photo) => ({ ...photo, url: copyOf(photo, 1280), pending: false })),
    ...uploading.map((item) => ({ ...item, alt: '', pending: true })),
  ];
  const index = Math.max(
    0,
    shown.findIndex((photo) => photo.key === selected),
  );
  const current = shown[index];
  const currentPhoto = current && !current.pending ? photos[index] : undefined;

  const moveTo = (key: string, to: number) => {
    const list = [...latest.current];
    const from = list.findIndex((photo) => photo.key === key);
    if (from < 0 || to < 0 || to >= list.length || from === to) return;
    const [photo] = list.splice(from, 1);
    list.splice(to, 0, photo!);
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
        const result = await uploadImage(chosen[at]!);
        if ('error' in result) failure = tErr(result.error);
        else {
          uploaded[at] = {
            key: previews[at]!.key,
            src: result.url,
            alt: '',
            width: result.width,
            height: result.height,
            variants: result.variants,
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
  useImperativeHandle(ref, () => ({ pick, add }));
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
  const altLabel = currentPhoto?.alt ? t('editAlt') : t('addAlt');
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
          {/* The frame readers get: the first photo decides its shape, so it holds still while
              moving between photos, and each photo shows whole inside it. */}
          <div
            className="relative overflow-hidden rounded-xl bg-line/40"
            style={frameStyle(carouselRatio(shown[0]))}
          >
            <div
              key={current.key}
              className="motion-appear absolute inset-0 flex items-center justify-center"
              style={current.pending ? blurred : undefined}
            >
              <PhotoSlide
                photo={{
                  src: current.url,
                  srcSet: undefined,
                  alt: current.alt,
                  width: current.width,
                  height: current.height,
                }}
                eager
                cover={current.pending}
              />
            </div>
            {current.pending && spinner(44)}
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-2.5 left-2.5 rounded-full bg-black/55 px-2 py-0.5 text-xs font-medium tabular-nums text-white"
            >
              {index + 1}/{shown.length}
            </span>
            {/* Nothing to do with a photo until it's up. */}
            {currentPhoto && (
              <div className="absolute bottom-2.5 right-2.5 flex items-center rounded-full bg-black/55 p-0.5 text-white backdrop-blur-sm">
                {photos.length > 1 && (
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
                <button
                  type="button"
                  className={`${tool} ${altOpen ? 'bg-white/20' : ''}`}
                  onClick={() => setAltOpen((open) => !open)}
                  aria-expanded={altOpen}
                  aria-label={altLabel}
                  title={altLabel}
                >
                  <Captions size={16} />
                  {/* A photo without a description for people who can't see it. */}
                  {!current.alt && (
                    <span
                      aria-hidden
                      className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-400"
                    />
                  )}
                </button>
                <button
                  type="button"
                  className={tool}
                  onClick={() => remove(current.key)}
                  aria-label={t('remove')}
                  title={t('remove')}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )}
          </div>
          {altOpen && currentPhoto && (
            <input
              autoFocus
              value={current.alt}
              maxLength={MAX_ALT}
              onChange={(event) =>
                update(
                  latest.current.map((photo) =>
                    photo.key === current.key ? { ...photo, alt: event.target.value } : photo,
                  ),
                )
              }
              onKeyDown={(event) => event.key === 'Enter' && setAltOpen(false)}
              placeholder={t('altPlaceholder')}
              aria-label={t('altLabel', { number: index + 1 })}
              className="motion-reveal w-full rounded-lg border border-line bg-transparent px-3 py-1.5 text-sm outline-none focus:border-accent"
            />
          )}

          {/* All photos in order: pick one, drag one to a new place. */}
          {/* Padded (and pulled back out by as much), so the chosen photo's ring isn't clipped. */}
          <ol className="-mx-1 flex gap-2 overflow-x-auto p-1" aria-label={t('order')}>
            {shown.map((photo, i) => (
              <li
                key={photo.key}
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
                  onClick={() => {
                    setSelected(photo.key);
                    setAltOpen(false);
                  }}
                  aria-current={photo.key === current.key ? 'true' : undefined}
                  aria-label={t('photoNumber', { number: i + 1, count: shown.length })}
                  aria-busy={photo.pending || undefined}
                  className={`relative block h-[72px] w-[72px] overflow-hidden rounded-lg ring-offset-2 ring-offset-canvas transition ${
                    photo.key === current.key ? 'ring-2 ring-accent' : 'hover:opacity-80'
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- uploads live on Supabase Storage */}
                  <img
                    src={photo.pending ? photo.url : copyOf(photos[i]!, 640)}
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
