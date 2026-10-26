'use client';

import { ScrollText } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { acceptTerms } from './actions';

/**
 * The bar under the header: the Terms changed; read them, accept them. On a phone the words get
 * the full width and the two answers sit below as equal halves; wider, it's one line.
 */
export function TermsUpdateBar({
  title,
  text,
  read,
  accept,
  accepting,
}: {
  title: string;
  text: string;
  read: string;
  accept: string;
  accepting: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div role="status" className="border-b border-line bg-line/30">
      <div className="mx-auto flex max-w-[760px] flex-col gap-5 px-5 py-5 sm:flex-row sm:items-center sm:gap-8 sm:py-4">
        <div className="flex min-w-0 flex-1 gap-3">
          <ScrollText size={20} aria-hidden className="mt-0.5 shrink-0 text-accent" />
          <div className="min-w-0 text-[15px] leading-normal">
            <p className="font-semibold">{title}</p>
            <p className={`mt-1 text-sm ${error ? 'text-danger' : 'text-muted'}`}>
              {error ?? text}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:flex sm:shrink-0">
          <Link
            href="/terms"
            className="rounded-lg border border-line px-4 py-2.5 text-center text-sm font-medium hover:border-ink/70"
          >
            {read}
          </Link>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await acceptTerms();
                if (result.ok) router.refresh();
                else setError(result.error);
              })
            }
            className="rounded-lg bg-accent-fill px-4 py-2.5 text-sm font-medium text-on-accent disabled:opacity-60"
          >
            {pending ? accepting : accept}
          </button>
        </div>
      </div>
    </div>
  );
}
