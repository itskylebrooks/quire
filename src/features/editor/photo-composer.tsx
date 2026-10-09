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
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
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
  const index = Math.max(
    0,
    photos.findIndex((photo) => photo.key === selected),
  );
  const current = photos[index];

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
    const room = MAX_PHOTOS - latest.current.length;
    const chosen = files.filter(looksLikeImage).slice(0, Math.max(0, room));
    setError(files.length > room ? t('tooMany', { max: MAX_PHOTOS }) : null);
    if (chosen.length === 0) return;
    setProgress({ done: 0, total: chosen.length });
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
            key: photoKey(),
            src: result.url,
            alt: '',
            width: result.width,
            height: result.height,
            variants: result.variants,
          };
        }
        setProgress((now) => now && { ...now, done: now.done + 1 });
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, chosen.length) }, worker));
    setProgress(null);
    if (failure) setError(failure);
    const added = uploaded.filter((photo): photo is Photo => photo !== null);
    if (added.length > 0) {
      update([...latest.current, ...added]);
      setSelected(added[0]!.key);
    }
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
  const busy = progress !== null;
  const full = photos.length >= MAX_PHOTOS;

  // Icon buttons on the photo, on a dark pill so they read on any picture.
  const tool =
    'relative flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/15 disabled:opacity-35 disabled:hover:bg-transparent';
  const altLabel = current?.alt ? t('editAlt') : t('addAlt');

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
      {!current ? (
        <button
          type="button"
          onClick={pick}
          disabled={busy}
          className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors disabled:opacity-60 ${
            fileOver ? 'border-accent bg-accent/5 text-accent' : 'border-line hover:border-ink/60'
          }`}
        >
          <ImagePlus size={16} aria-hidden /> {t('addPhotos')}
        </button>
      ) : (
        <section aria-label={t('photos')} className="space-y-3">
          {/* The frame readers get: the first photo decides its shape, so it holds still while
              moving between photos, and each photo shows whole inside it. */}
          <div
            className="relative overflow-hidden rounded-xl bg-line/40"
            style={frameStyle(carouselRatio(photos[0]))}
          >
            <div
              key={current.key}
              className="motion-appear relative flex h-full w-full items-center justify-center"
            >
              <PhotoSlide
                photo={{
                  src: copyOf(current, 1280),
                  srcSet: undefined,
                  alt: current.alt,
                  width: current.width,
                  height: current.height,
                }}
                ratio={carouselRatio(photos[0])}
                eager
              />
            </div>
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-2.5 left-2.5 rounded-full bg-black/55 px-2 py-0.5 text-xs font-medium tabular-nums text-white"
            >
              {index + 1}/{photos.length}
            </span>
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
                    disabled={index === photos.length - 1}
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
          </div>
          {altOpen && (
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
            {photos.map((photo, i) => (
              <li
                key={photo.key}
                draggable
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
                  aria-label={t('photoNumber', { number: i + 1, count: photos.length })}
                  className={`block h-[72px] w-[72px] overflow-hidden rounded-lg ring-offset-2 ring-offset-canvas transition ${
                    photo.key === current.key ? 'ring-2 ring-accent' : 'hover:opacity-80'
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- uploads live on Supabase Storage */}
                  <img
                    src={copyOf(photo, 640)}
                    alt=""
                    draggable={false}
                    className="h-full w-full object-cover"
                  />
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
                    fileOver ? 'border-accent bg-accent/5' : 'border-line'
                  }`}
                >
                  <Plus size={20} />
                </button>
              </li>
            )}
          </ol>
        </section>
      )}

      {(progress || error) && (
        <p
          role="status"
          className={`motion-reveal text-sm ${error && !progress ? 'text-red-500' : 'text-muted'}`}
        >
          {progress ? t('uploading', { done: progress.done, total: progress.total }) : error}
        </p>
      )}
    </div>
  );
}
