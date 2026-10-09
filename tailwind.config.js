/** The interface: the device's own font (San Francisco, Segoe UI, Roboto…). */
const UI_FONT = [
  'system-ui',
  '-apple-system',
  'BlinkMacSystemFont',
  'Segoe UI',
  'Roboto',
  'Helvetica Neue',
  'Arial',
  'sans-serif',
];
/** Reading text: posts, excerpts and comments. */
const TEXT_FONT = ['Literata', 'Iowan Old Style', 'Georgia', 'serif'];

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // Interface in the system font (`sans`, the default), reading text in Literata Light (`serif`),
      // titles and headings in Fraunces (`display`), which falls back to Literata for Cyrillic.
      fontFamily: {
        sans: UI_FONT,
        serif: TEXT_FONT,
        display: ['Fraunces', ...TEXT_FONT],
      },
      colors: {
        canvas: 'rgb(var(--color-canvas) / <alpha-value>)',
        ink: 'rgb(var(--color-ink) / <alpha-value>)',
        muted: 'rgb(var(--color-muted) / <alpha-value>)',
        line: 'rgb(var(--color-line) / <alpha-value>)',
        accent: 'rgb(var(--color-accent) / <alpha-value>)',
      },
      maxWidth: {
        // 700px of text plus the 16px gutters.
        column: '732px',
      },
    },
  },
  plugins: [],
};
