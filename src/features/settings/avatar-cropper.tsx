'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { Modal } from '@shared/ui/modal';

/** The most room the whole photo gets on screen, and the size the result is saved at. */
const MAX_WIDTH = 320;
const MAX_HEIGHT = 360;
const OUT = 512;
/** The smallest circle, as a share of the largest that fits. */
const MIN_SHARE = 0.25;

type Circle = { x: number; y: number; size: number };

/**
 * Framing a new profile photo: the whole photo, in its own shape, with a circle over it. Drag the
 * circle (or move it with the arrow keys) to choose the part; the slider (or the wheel) makes it
 * bigger or smaller. "Use photo" gives back the square under the circle, as a file. The photo
 * given in is already prepared (shrunk and stripped of camera data, see upload-image.ts).
 */
export function AvatarCropper({
  file,
  onCancel,
  onDone,
}: {
  file: File | null;
  onCancel: () => void;
  onDone: (cropped: File) => void;
}) {
  const t = useTranslations('Settings');
  const titleId = useId();
  const [image, setImage] = useState<{ url: string; width: number; height: number } | null>(null);
  const [circle, setCircle] = useState<Circle>({ x: 0, y: 0, size: 0 });
  const drag = useRef<{ x: number; y: number; circle: Circle } | null>(null);
  const element = useRef<HTMLImageElement>(null);

  // The photo shown whole, as large as fits.
  const scale = image ? Math.min(MAX_WIDTH / image.width, MAX_HEIGHT / image.height) : 1;
  const stage = image
    ? { width: Math.round(image.width * scale), height: Math.round(image.height * scale) }
    : { width: MAX_WIDTH, height: MAX_WIDTH };
  const largest = Math.min(stage.width, stage.height);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      const width = probe.naturalWidth;
      const height = probe.naturalHeight;
      const fit = Math.min(MAX_WIDTH / width, MAX_HEIGHT / height);
      const size = Math.round(Math.min(width, height) * fit);
      setImage({ url, width, height });
      // The biggest circle, in the middle.
      setCircle({
        size,
        x: Math.round((width * fit - size) / 2),
        y: Math.round((height * fit - size) / 2),
      });
    };
    probe.src = url;
    return () => {
      URL.revokeObjectURL(url);
      setImage(null);
    };
  }, [file]);

  /** Keep the circle on the photo. */
  const clamp = (next: Circle): Circle => {
    const size = Math.min(largest, Math.max(largest * MIN_SHARE, next.size));
    return {
      size,
      x: Math.min(stage.width - size, Math.max(0, next.x)),
      y: Math.min(stage.height - size, Math.max(0, next.y)),
    };
  };
  /** Resize around the circle's middle, so it stays over the same spot. */
  const resize = (size: number) =>
    setCircle((current) => {
      const middleX = current.x + current.size / 2;
      const middleY = current.y + current.size / 2;
      return clamp({ size, x: middleX - size / 2, y: middleY - size / 2 });
    });

  // The slider's place, and how far along it is (for its filled part).
  const zoomValue = largest + largest * MIN_SHARE - circle.size;
  const zoomShare =
    largest > 0 ? (zoomValue - largest * MIN_SHARE) / (largest * (1 - MIN_SHARE)) : 0;

  const save = async () => {
    if (!image || !element.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = OUT;
    canvas.height = OUT;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(
      element.current,
      circle.x / scale,
      circle.y / scale,
      circle.size / scale,
      circle.size / scale,
      0,
      0,
      OUT,
      OUT,
    );
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9),
    );
    if (blob) onDone(new File([blob], 'avatar.jpg', { type: 'image/jpeg' }));
  };

  return (
    <Modal open={!!file} onClose={onCancel} labelledBy={titleId} className="max-w-sm">
      <div className="rounded-2xl border border-line bg-canvas p-6 shadow-2xl">
        <h2 id={titleId} className="text-lg font-semibold">
          {t('cropTitle')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('cropHint')}</p>
        <div
          className="relative mx-auto mt-5 select-none overflow-hidden rounded-lg bg-line"
          style={{ width: stage.width, height: stage.height }}
        >
          {image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={element}
              src={image.url}
              alt=""
              draggable={false}
              className="pointer-events-none block h-full w-full"
            />
          )}
          {image && (
            // The circle: what's outside it is dimmed, since that won't show.
            <div
              role="group"
              aria-label={t('cropArea')}
              tabIndex={0}
              className="absolute cursor-grab touch-none rounded-full outline-none ring-2 ring-white/80 focus-visible:ring-accent active:cursor-grabbing"
              style={{
                left: circle.x,
                top: circle.y,
                width: circle.size,
                height: circle.size,
                boxShadow: '0 0 0 999px rgb(0 0 0 / 0.55)',
              }}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { x: event.clientX, y: event.clientY, circle };
              }}
              onPointerMove={(event) => {
                const start = drag.current;
                if (!start) return;
                setCircle(
                  clamp({
                    size: start.circle.size,
                    x: start.circle.x + event.clientX - start.x,
                    y: start.circle.y + event.clientY - start.y,
                  }),
                );
              }}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
              onWheel={(event) => resize(circle.size * (event.deltaY < 0 ? 1.06 : 1 / 1.06))}
              onKeyDown={(event) => {
                const step = event.shiftKey ? 20 : 6;
                const moves: Record<string, [number, number]> = {
                  ArrowLeft: [-step, 0],
                  ArrowRight: [step, 0],
                  ArrowUp: [0, -step],
                  ArrowDown: [0, step],
                };
                const move = moves[event.key];
                if (!move) return;
                event.preventDefault();
                setCircle((current) =>
                  clamp({ ...current, x: current.x + move[0], y: current.y + move[1] }),
                );
              }}
            />
          )}
        </div>
        <label className="mt-5 flex items-center gap-3 text-sm">
          <span className="text-muted">{t('cropZoom')}</span>
          <input
            type="range"
            min={Math.round(largest * MIN_SHARE)}
            max={largest}
            step={1}
            // Bigger to the right means a closer crop: the slider runs the other way to the size.
            value={zoomValue}
            onChange={(event) => resize(largest + largest * MIN_SHARE - Number(event.target.value))}
            className="range flex-1"
            style={{ '--fill': `${zoomShare * 100}%` } as React.CSSProperties}
          />
        </label>
        <div className="mt-6 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-line px-4 py-2.5 text-sm font-medium hover:border-ink/70"
          >
            {t('cropCancel')}
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!image}
            className="rounded-lg bg-accent-fill px-4 py-2.5 text-sm font-medium text-on-accent disabled:opacity-60"
          >
            {t('cropUse')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
