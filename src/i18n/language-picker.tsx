'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';

import { Select } from '@shared/ui/select';

import { setLocale } from './actions';
import { LOCALES, LOCALE_NAMES } from './locales';

const OPTIONS = LOCALES.map((code) => ({ value: code, label: LOCALE_NAMES[code], lang: code }));

/** Settings → Language: the interface languages, each named in itself. */
export function LanguagePicker({ className = '' }: { className?: string }) {
  const t = useTranslations('Shell');
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  return (
    <Select
      value={locale}
      options={OPTIONS}
      label={t('language')}
      disabled={pending}
      className={className}
      onChange={(next) =>
        startTransition(async () => {
          await setLocale(next);
          // Every string on the page, its lang and its title change: load it afresh.
          window.location.reload();
        })
      }
    />
  );
}
