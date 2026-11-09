import type { Profile } from '@features/profiles/types';
import { isStoredAvatar } from '@shared/lib/media-path';

const HUES = [262, 210, 150, 28, 340, 190];

function hueFor(handle: string): number {
  let hash = 0;
  for (const char of handle) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return HUES[hash % HUES.length] ?? HUES[0]!;
}

/** First character of the name (whole emoji or accented letter), else of the handle. */
function initial(profile: Profile): string {
  const source = profile.displayName.trim() || profile.handle;
  const [first = '?'] = Array.from(new Intl.Segmenter().segment(source), (s) => s.segment);
  return first.toUpperCase();
}

export function Avatar({ profile, size = 40 }: { profile: Profile; size?: number }) {
  // Only a photo uploaded to Quire: an address set some other way (straight through the API)
  // could point anywhere, and that host would learn who looked.
  if (profile.avatarUrl && isStoredAvatar(profile.avatarUrl, profile.id)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={profile.avatarUrl}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        backgroundColor: `hsl(${hueFor(profile.handle)} 45% 45%)`,
      }}
    >
      {initial(profile)}
    </span>
  );
}
