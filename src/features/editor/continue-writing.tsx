import { ArrowRight, Camera, PenLine } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { LatestDraft } from '@features/posts/queries';
import { editorPath, ownerListPath } from '@shared/lib/paths';

/**
 * Beside the home feed: back to the drafts the writer touched last, up to three, as plain rows
 * (its type, with the header's icons: a pen for a post, a camera for photos; and its title), then
 * the way to all of them on the writer's blog. Nothing without a draft.
 */
export function ContinueWriting({ drafts, handle }: { drafts: LatestDraft[]; handle: string }) {
  const t = useTranslations('Home');
  const tCard = useTranslations('PostCard');
  if (drafts.length === 0) return null;
  return (
    <section className="mt-8 first:mt-0">
      <h2 className="text-lg font-bold">{t('continueWriting')}</h2>
      <ul className="mt-2">
        {drafts.map((draft) => {
          const Icon = draft.format === 'photo' ? Camera : PenLine;
          return (
            <li key={draft.id}>
              <Link href={editorPath(draft.id)} className="group flex items-center gap-3 py-1.5">
                <Icon size={16} className="shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 truncate font-display text-[15px] font-semibold group-hover:underline">
                  {draft.title || tCard('untitled')}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link
        href={ownerListPath(handle, 'drafts')}
        className="mt-2 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
      >
        {t('allDrafts')} <ArrowRight size={14} aria-hidden />
      </Link>
    </section>
  );
}
