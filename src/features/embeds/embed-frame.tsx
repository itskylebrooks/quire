'use client';

import { useEffect, useRef, useState } from 'react';

import { type Embed, embedFrame, embedHeightFromMessage, embedSrc } from './providers';

/** A provider's player. X and Telegram frames report their content height, so they fit it. */
export function EmbedFrame({ embed, title }: { embed: Embed; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const frame = embedFrame(embed);
  const [height, setHeight] = useState(frame.height);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // Only messages from this very frame count, not other embeds of the same provider.
      if (event.source !== ref.current?.contentWindow) return;
      const next = embedHeightFromMessage(embed.provider, event.origin, event.data);
      if (next !== null) setHeight(next);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [embed.provider]);

  return (
    <iframe
      ref={ref}
      src={embedSrc(embed)}
      title={title}
      loading="lazy"
      // Scripts run in the provider's own origin, isolated from Quire.
      sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
      allow="accelerometer; encrypted-media; fullscreen; gyroscope; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin"
      style={frame.aspect ? { aspectRatio: frame.aspect } : { height }}
    />
  );
}
