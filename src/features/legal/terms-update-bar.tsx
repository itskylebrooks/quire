'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { acceptTerms } from './actions';

/** The bar under the header: the Terms changed; read them, accept them. */
export function TermsUpdateBar({
  text,
  read,
  accept,
  accepting,
}: {
  text: string;
  read: string;
  accept: string;
  accepting: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div role="status" className="border-b border-line bg-line/30 px-5 py-3 text-sm">
      <div className="mx-auto flex max-w-[760px] flex-wrap items-center gap-x-4 gap-y-2">
        <span className="min-w-0 flex-1">{error ?? text}</span>
        <Link href="/terms" className="underline hover:text-ink">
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
          className="rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-canvas disabled:opacity-60"
        >
          {pending ? accepting : accept}
        </button>
      </div>
    </div>
  );
}
