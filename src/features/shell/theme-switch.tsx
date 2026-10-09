'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { applyTheme, currentTheme, type Theme } from './theme';

const OPTIONS: Array<{ value: Theme; Icon: typeof Sun }> = [
  { value: 'system', Icon: Monitor },
  { value: 'light', Icon: Sun },
  { value: 'dark', Icon: Moon },
];

function useTheme(): [Theme | null, (theme: Theme) => void] {
  // Unknown until mounted: the server rendered the page, the browser holds the choice.
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => setTheme(currentTheme()), []);
  return [
    theme,
    (next) => {
      applyTheme(next);
      setTheme(next);
    },
  ];
}

/** System / Light / Dark, in Settings → Appearance. */
export function ThemeSwitch() {
  const t = useTranslations('Theme');
  const [theme, setTheme] = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label={t('label')}
      className="flex rounded-xl bg-line/50 p-1 text-sm"
    >
      {OPTIONS.map(({ value, Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          onClick={() => setTheme(value)}
          className={`flex flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 transition-colors sm:flex-row sm:gap-1.5 ${
            theme === value ? 'bg-canvas text-ink shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          <Icon size={15} aria-hidden /> {t(value)}
        </button>
      ))}
    </div>
  );
}
