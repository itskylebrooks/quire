import { Camera, PenLine } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { LatestDraft } from '@features/posts/queries';
import { editorPath } from '@shared/lib/paths';

/**
 * Beside the home feed: back to the drafts the writer touched last, up to three, each a single
 * row in its own frame: its type (the header's icons: a pen for a post, a camera for photos) and
 * its title.
 * Nothing without one.
 */
export function ContinueWriting({ drafts }: { drafts: LatestDraft[] }) {
  const t = useTranslations('Home');
  const tCard = useTranslations('PostCard');
  if (drafts.length === 0) return null;
  return (
    <section className="mt-8 first:mt-0">
      <h2 className="text-lg font-bold">{t('continueWriting')}</h2>
      <ul className="mt-3 space-y-2">
        {drafts.map((draft) => {
          const Icon = draft.format === 'photo' ? Camera : PenLine;
          return (
            <li key={draft.id}>
              <Link
                href={editorPath(draft.id)}
                className="flex items-center gap-3 rounded-xl border border-line px-3.5 py-3 transition-colors hover:border-ink/40"
              >
                <Icon size={16} className="shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 truncate font-display text-[15px] font-semibold">
                  {draft.title || tCard('untitled')}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
