'use client';

import { useTranslations } from 'next-intl';

/**
 * An on/off setting as two buttons side by side, On and Off, the chosen one raised: the same
 * look as the theme's System / Light / Dark, so every setting reads as a choice between words.
 */
export function OnOff({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  /** Names the pair for screen readers (the setting's own label). */
  label: string;
  disabled?: boolean;
}) {
  const t = useTranslations('Common');
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex shrink-0 rounded-xl bg-line/50 p-1 text-sm"
    >
      {[true, false].map((value) => (
        <button
          key={String(value)}
          type="button"
          role="radio"
          aria-checked={checked === value}
          disabled={disabled}
          onClick={() => checked !== value && onChange(value)}
          className={`min-w-[3.5rem] rounded-lg px-3 py-1 transition-colors disabled:opacity-50 ${
            checked === value ? 'bg-canvas text-ink shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          {value ? t('on') : t('off')}
        </button>
      ))}
    </div>
  );
}
