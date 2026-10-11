import { browserCookieSecure } from '@shared/lib/cookies';

/** The reader's color theme. "system" follows the device; the others override it. */
export type Theme = 'system' | 'light' | 'dark';

export const THEME_COOKIE = 'theme';

/** The theme stored in the cookie, for the server to render the page in it from the start. */
export function parseTheme(value: string | undefined): Theme {
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** Apply a theme now and remember it for a year (client only). */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === 'system') {
    delete root.dataset.theme;
    document.cookie = `${THEME_COOKIE}=; path=/; max-age=0; samesite=lax${browserCookieSecure()}`;
  } else {
    root.dataset.theme = theme;
    document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax${browserCookieSecure()}`;
  }
}

export function currentTheme(): Theme {
  return parseTheme(document.documentElement.dataset.theme);
}
