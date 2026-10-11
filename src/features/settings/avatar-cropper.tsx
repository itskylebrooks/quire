'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { Modal } from '@shared/ui/modal';

/** The square the photo is framed in, on screen, and the size it's saved at. */
const VIEW = 280;
const OUT = 512;
const MAX_ZOOM = 4;

type Frame = { zoom: number; x: number; y: number };

/**
 * Framing a new profile photo: the picture behind a circle, dragged (or moved with the arrow
 * keys) to place it, a slider (or the wheel) to zoom; it always fills the circle. "Use photo"
 * gives back the square inside it, as a file. The photo given in is already prepared (shrunk and
 * stripped of camera data, see upload-image.ts).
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
  const [frame, setFrame] = useState<Frame>({ zoom: 1, x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; frame: Frame } | null>(null);
  const element = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      setImage({ url, width: probe.naturalWidth, height: probe.naturalHeight });
      const cover = Math.max(VIEW / probe.naturalWidth, VIEW / probe.naturalHeight);
      setFrame({
        zoom: 1,
        x: (VIEW - probe.naturalWidth * cover) / 2,
        y: (VIEW - probe.naturalHeight * cover) / 2,
      });
    };
    probe.src = url;
    return () => {
      URL.revokeObjectURL(url);
      setImage(null);
    };
  }, [file]);

  const cover = image ? Math.max(VIEW / image.width, VIEW / image.height) : 1;
  /** Keep the picture covering the whole square. */
  const clamp = useCallback(
    (next: Frame): Frame => {
      if (!image) return next;
      const scale = cover * next.zoom;
      const minX = VIEW - image.width * scale;
      const minY = VIEW - image.height * scale;
      return {
        zoom: next.zoom,
        x: Math.min(0, Math.max(minX, next.x)),
        y: Math.min(0, Math.max(minY, next.y)),
      };
    },
    [image, cover],
  );
  /** Zoom around the middle of the square, so what's there stays there. */
  const zoomTo = (zoom: number) =>
    setFrame((current) => {
      const next = Math.min(MAX_ZOOM, Math.max(1, zoom));
      const ratio = next / current.zoom;
      const middle = VIEW / 2;
      return clamp({
        zoom: next,
        x: middle - (middle - current.x) * ratio,
        y: middle - (middle - current.y) * ratio,
      });
    });

  const save = async () => {
    if (!image || !element.current) return;
    const scale = cover * frame.zoom;
    const canvas = document.createElement('canvas');
    canvas.width = OUT;
    canvas.height = OUT;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(
      element.current,
      -frame.x / scale,
      -frame.y / scale,
      VIEW / scale,
      VIEW / scale,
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

  const scale = cover * frame.zoom;
  return (
    <Modal open={!!file} onClose={onCancel} labelledBy={titleId} className="max-w-sm">
      <div className="rounded-2xl border border-line bg-canvas p-6 shadow-2xl">
        <h2 id={titleId} className="text-lg font-semibold">
          {t('cropTitle')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('cropHint')}</p>
        <div
          role="group"
          aria-label={t('cropArea')}
          tabIndex={0}
          className="relative mx-auto mt-5 cursor-grab touch-none select-none overflow-hidden rounded-lg bg-line outline-none focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { x: event.clientX, y: event.clientY, frame };
          }}
          onPointerMove={(event) => {
            const start = drag.current;
            if (!start) return;
            setFrame(
              clamp({
                zoom: start.frame.zoom,
                x: start.frame.x + event.clientX - start.x,
                y: start.frame.y + event.clientY - start.y,
              }),
            );
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onWheel={(event) => zoomTo(frame.zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08))}
          onKeyDown={(event) => {
            const step = event.shiftKey ? 30 : 10;
            const moves: Record<string, [number, number]> = {
              ArrowLeft: [step, 0],
              ArrowRight: [-step, 0],
              ArrowUp: [0, step],
              ArrowDown: [0, -step],
            };
            const move = moves[event.key];
            if (!move) return;
            event.preventDefault();
            setFrame((current) =>
              clamp({ ...current, x: current.x + move[0], y: current.y + move[1] }),
            );
          }}
        >
          {image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={element}
              src={image.url}
              alt=""
              draggable={false}
              className="pointer-events-none absolute left-0 top-0 max-w-none"
              style={{
                width: image.width * scale,
                height: image.height * scale,
                transform: `translate(${frame.x}px, ${frame.y}px)`,
              }}
            />
          )}
          {/* What's outside the circle is dimmed: that's what won't show. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{ boxShadow: '0 0 0 999px rgb(0 0 0 / 0.55)' }}
          />
        </div>
        <label className="mt-5 flex items-center gap-3 text-sm">
          <span className="text-muted">{t('cropZoom')}</span>
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={frame.zoom}
            onChange={(event) => zoomTo(Number(event.target.value))}
            className="flex-1 accent-accent"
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
