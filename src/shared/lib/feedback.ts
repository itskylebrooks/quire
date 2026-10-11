/** Feedback goes to Sentry, so it needs Sentry set up; without a DSN there's no button. */
export const feedbackAvailable = () => !!process.env.NEXT_PUBLIC_SENTRY_DSN;

// The form draws in its own shadow DOM, which still inherits the page's color tokens.
const LIGHT = {
  background: 'rgb(var(--color-canvas))',
  foreground: 'rgb(var(--color-ink))',
  accentBackground: 'rgb(var(--color-accent-fill))',
  accentForeground: 'rgb(var(--color-on-accent))',
  successColor: 'rgb(var(--color-accent))',
  errorColor: 'rgb(220 38 38)',
  boxShadow: '0 12px 40px rgb(0 0 0 / 0.16)',
  outline: '1px auto rgb(var(--color-accent))',
};
const DARK = {
  background: 'rgb(var(--color-canvas))',
  foreground: 'rgb(var(--color-ink))',
  accentBackground: 'rgb(var(--color-accent-fill))',
  accentForeground: 'rgb(var(--color-on-accent))',
  successColor: 'rgb(var(--color-accent))',
  errorColor: 'rgb(248 113 113)',
  boxShadow: '0 12px 40px rgb(0 0 0 / 0.5)',
  outline: '1px auto rgb(var(--color-accent))',
};

/**
 * Sentry's feedback form, set up once with Quire's colors: no floating button (it opens from the
 * account menu), no name or email fields (signed-in people are known by their account), no Sentry
 * branding. The words are passed in the reader's language each time it opens.
 */
export const feedbackOptions = {
  autoInject: false,
  showBranding: false,
  showName: false,
  showEmail: false,
  enableScreenshot: true,
  themeLight: LIGHT,
  themeDark: DARK,
};
