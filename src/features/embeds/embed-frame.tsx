'use client';

import { Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import {
  type Embed,
  PROVIDER_NAMES,
  embedFrame,
  embedHeightFromMessage,
  embedSrc,
} from './providers';

/**
 * A provider's player, loaded only when the reader asks. Until then the provider learns nothing
 * about the reader (no address, no cookies), which is what keeps Quire free of a consent banner;
 * the placeholder says so. X and Telegram frames report their content height, so they fit it.
 */
export function EmbedFrame({ embed, title }: { embed: Embed; title: string }) {
  const t = useTranslations('PostBody');
  const ref = useRef<HTMLIFrameElement>(null);
  const frame = embedFrame(embed);
  const [height, setHeight] = useState(frame.height);
  const [loaded, setLoaded] = useState(false);
  const name = PROVIDER_NAMES[embed.provider];

  useEffect(() => {
    if (!loaded) return;
    const onMessage = (event: MessageEvent) => {
      // Only messages from this very frame count, not other embeds of the same provider.
      if (event.source !== ref.current?.contentWindow) return;
      const next = embedHeightFromMessage(embed.provider, event.origin, event.data);
      if (next !== null) setHeight(next);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [embed.provider, loaded]);

  const size = frame.aspect ? { aspectRatio: frame.aspect } : { height };

  if (!loaded) {
    return (
      <button
        type="button"
        onClick={() => setLoaded(true)}
        aria-label={title}
        className="embed-placeholder"
        style={size}
      >
        <span className="embed-placeholder-button">
          <Play size={18} aria-hidden fill="currentColor" />
          {t('loadEmbed', { name })}
        </span>
        <span className="embed-placeholder-note">{t('embedNote', { name })}</span>
      </button>
    );
  }

  return (
    <iframe
      ref={ref}
      src={embedSrc(embed)}
      title={title}
      // Scripts run in the provider's own origin, isolated from Quire.
      sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
      allow="accelerometer; encrypted-media; fullscreen; gyroscope; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin"
      style={size}
    />
  );
}
