/** Feedback goes to Sentry, so it needs Sentry set up; without a DSN there's no button. */
export const feedbackAvailable = () => !!process.env.NEXT_PUBLIC_SENTRY_DSN;

const LIGHT = {
  background: 'rgb(255 255 255)',
  foreground: 'rgb(28 28 30)',
  accentBackground: 'rgb(28 78 158)',
  accentForeground: 'rgb(255 255 255)',
  successColor: 'rgb(28 78 158)',
  errorColor: 'rgb(220 38 38)',
  boxShadow: '0 12px 40px rgb(0 0 0 / 0.16)',
  outline: '1px auto rgb(28 78 158)',
};
const DARK = {
  background: 'rgb(30 30 30)',
  foreground: 'rgb(235 235 235)',
  accentBackground: 'rgb(66 122 214)',
  accentForeground: 'rgb(255 255 255)',
  successColor: 'rgb(66 122 214)',
  errorColor: 'rgb(248 113 113)',
  boxShadow: '0 12px 40px rgb(0 0 0 / 0.5)',
  outline: '1px auto rgb(66 122 214)',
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
