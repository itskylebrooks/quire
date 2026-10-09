/**
 * Embeds from a fixed list of providers. A pasted link is parsed into a provider and an id
 * that must match the provider's id format; the frame address is always rebuilt from those
 * parts, never taken from the pasted text.
 */

export type EmbedProvider = 'youtube' | 'vimeo' | 'x' | 'telegram' | 'spotify';

export type Embed = {
  provider: EmbedProvider;
  id: string;
  /** Telegram channel, or Spotify item type. */
  extra?: string;
  /** YouTube start time in seconds. */
  start?: number;
};

export const PROVIDER_NAMES: Record<EmbedProvider, string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  x: 'X',
  telegram: 'Telegram',
  spotify: 'Spotify',
};

const SPOTIFY_TYPES = ['track', 'album', 'playlist', 'episode', 'show', 'artist'];

/** Telegram paths that are not channels (invites, stickers, sharing…). */
const TELEGRAM_RESERVED = new Set([
  'joinchat',
  'addstickers',
  'addemoji',
  'share',
  'proxy',
  'socks',
  'setlanguage',
  'login',
  'iv',
  'confirmphone',
  'contact',
]);

const ID = {
  youtube: /^[A-Za-z0-9_-]{11}$/,
  vimeo: /^\d{1,12}$/,
  x: /^\d{1,25}$/,
  telegramChannel: /^[A-Za-z][A-Za-z0-9_]{3,31}$/,
  telegramPost: /^\d{1,10}$/,
  spotify: /^[A-Za-z0-9]{22}$/,
};

function seconds(value: string | null): number | undefined {
  if (!value) return undefined;
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(value);
  if (!match) return undefined;
  const total = Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  return total > 0 && total < 86_400 ? total : undefined;
}

/** Parse a link into an embed, or null when it is not a supported, well-formed link. */
export function parseEmbed(input: string): Embed | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
  const parts = url.pathname.split('/').filter(Boolean);

  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id =
      parts[0] === 'watch'
        ? url.searchParams.get('v')
        : ['shorts', 'embed', 'live'].includes(parts[0] ?? '')
          ? parts[1]
          : null;
    if (id && ID.youtube.test(id))
      return {
        provider: 'youtube',
        id,
        start: seconds(url.searchParams.get('t') ?? url.searchParams.get('start')),
      };
  }
  if (host === 'youtu.be' && parts[0] && ID.youtube.test(parts[0])) {
    return { provider: 'youtube', id: parts[0], start: seconds(url.searchParams.get('t')) };
  }
  if (host === 'vimeo.com' && parts[0] && ID.vimeo.test(parts[0]))
    return { provider: 'vimeo', id: parts[0] };
  if (host === 'player.vimeo.com' && parts[0] === 'video' && parts[1] && ID.vimeo.test(parts[1])) {
    return { provider: 'vimeo', id: parts[1] };
  }
  if (
    (host === 'x.com' || host === 'twitter.com') &&
    parts[1] === 'status' &&
    parts[2] &&
    ID.x.test(parts[2])
  ) {
    return { provider: 'x', id: parts[2] };
  }
  if (
    host === 't.me' &&
    parts.length === 2 &&
    !TELEGRAM_RESERVED.has(parts[0]!.toLowerCase()) &&
    ID.telegramChannel.test(parts[0]!) &&
    ID.telegramPost.test(parts[1]!)
  ) {
    return { provider: 'telegram', id: parts[1]!, extra: parts[0]! };
  }
  if (host === 'open.spotify.com') {
    const [type, id] = parts[0]?.startsWith('intl-') ? parts.slice(1) : parts;
    if (type && id && SPOTIFY_TYPES.includes(type) && ID.spotify.test(id))
      return { provider: 'spotify', id, extra: type };
  }
  return null;
}

/** Re-check stored embed attributes (documents come from clients). */
export function validEmbed(value: unknown): Embed | null {
  if (!value || typeof value !== 'object') return null;
  const { provider, id, extra, start } = value as Record<string, unknown>;
  if (typeof id !== 'string') return null;
  const startOk =
    start === undefined ||
    start === null ||
    (typeof start === 'number' && Number.isInteger(start) && start > 0 && start < 86_400);
  if (!startOk) return null;
  switch (provider) {
    case 'youtube':
      return ID.youtube.test(id)
        ? { provider, id, start: (start as number | null) ?? undefined }
        : null;
    case 'vimeo':
      return ID.vimeo.test(id) ? { provider, id } : null;
    case 'x':
      return ID.x.test(id) ? { provider, id } : null;
    case 'telegram':
      return ID.telegramPost.test(id) &&
        typeof extra === 'string' &&
        ID.telegramChannel.test(extra) &&
        !TELEGRAM_RESERVED.has(extra.toLowerCase())
        ? { provider, id, extra }
        : null;
    case 'spotify':
      return ID.spotify.test(id) && typeof extra === 'string' && SPOTIFY_TYPES.includes(extra)
        ? { provider, id, extra }
        : null;
    default:
      return null;
  }
}

/** The frame address, built only from validated parts. Privacy-friendly variants where offered. */
export function embedSrc(embed: Embed): string {
  switch (embed.provider) {
    case 'youtube':
      return `https://www.youtube-nocookie.com/embed/${embed.id}${embed.start ? `?start=${embed.start}` : ''}`;
    case 'vimeo':
      return `https://player.vimeo.com/video/${embed.id}?dnt=1`;
    case 'x':
      return `https://platform.twitter.com/embed/Tweet.html?id=${embed.id}&dnt=true`;
    case 'telegram':
      return `https://t.me/${embed.extra}/${embed.id}?embed=1`;
    case 'spotify':
      return `https://open.spotify.com/embed/${embed.extra}/${embed.id}`;
  }
}

/** The original page, for "open on …" links. */
export function embedPageUrl(embed: Embed): string {
  switch (embed.provider) {
    case 'youtube':
      return `https://www.youtube.com/watch?v=${embed.id}`;
    case 'vimeo':
      return `https://vimeo.com/${embed.id}`;
    case 'x':
      return `https://x.com/i/status/${embed.id}`;
    case 'telegram':
      return `https://t.me/${embed.extra}/${embed.id}`;
    case 'spotify':
      return `https://open.spotify.com/${embed.extra}/${embed.id}`;
  }
}

/** Frame size: videos keep 16:9; others have a fixed height (their sites set no size). */
export function embedFrame(embed: Embed): { aspect?: string; height?: number } {
  switch (embed.provider) {
    case 'youtube':
    case 'vimeo':
      return { aspect: '16 / 9' };
    case 'x':
      return { height: 560 };
    case 'telegram':
      return { height: 460 };
    case 'spotify':
      return { height: embed.extra === 'track' || embed.extra === 'episode' ? 152 : 352 };
  }
}

const RESIZE_ORIGINS: Partial<Record<EmbedProvider, string>> = {
  x: 'https://platform.twitter.com',
  telegram: 'https://t.me',
};

/**
 * The height an X or Telegram frame asks for in a resize message, or null when the message is
 * anything else. Only the provider's own origin is trusted, and the height is clamped.
 */
export function embedHeightFromMessage(
  provider: EmbedProvider,
  origin: string,
  data: unknown,
): number | null {
  if (RESIZE_ORIGINS[provider] !== origin) return null;
  let message = data;
  if (typeof message === 'string') {
    if (message.length > 10_000) return null;
    try {
      message = JSON.parse(message);
    } catch {
      return null;
    }
  }
  if (typeof message !== 'object' || message === null) return null;
  let height: unknown;
  if (provider === 'telegram') {
    const m = message as { event?: unknown; height?: unknown };
    if (m.event === 'resize') height = m.height;
  } else {
    const m = (message as Record<string, unknown>)['twttr.embed'] as
      { method?: unknown; params?: unknown } | undefined;
    if (m?.method === 'twttr.private.resize' && Array.isArray(m.params)) {
      height = (m.params[0] as { height?: unknown } | undefined)?.height;
    }
  }
  if (typeof height !== 'number' || !Number.isFinite(height)) return null;
  return Math.round(Math.min(Math.max(height, 80), 3000));
}
