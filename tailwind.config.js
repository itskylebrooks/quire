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
  // `hover:` only where something can hover (a mouse, a trackpad). A phone keeps a tapped button
  // "hovered" until the next tap elsewhere, which left a highlight on it that read as selected.
  future: { hoverOnlyWhenSupported: true },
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
        // The accent and its two companions: set in globals.css, nowhere else.
        accent: 'rgb(var(--color-accent) / <alpha-value>)',
        'accent-fill': 'rgb(var(--color-accent-fill) / <alpha-value>)',
        'on-accent': 'rgb(var(--color-on-accent) / <alpha-value>)',
        'accent-soft': 'rgb(var(--color-accent-soft) / <alpha-value>)',
        // Errors and destructive actions (orange-red, apart from the accent).
        danger: 'rgb(var(--color-danger) / <alpha-value>)',
        'danger-fill': 'rgb(var(--color-danger-fill) / <alpha-value>)',
        'on-danger': 'rgb(var(--color-on-danger) / <alpha-value>)',
      },
      // Every page takes one of these five widths (docs/spec.md, "Page widths"). A new page picks
      // the one its kind of content has; nothing else sets a page's width.
      maxWidth: {
        // One task in the middle of the screen: sign-in, welcome, an invite, errors.
        narrow: '400px',
        // A column of posts or people, hairlines either side: Home's middle, Read later, Explore,
        // a topic. Rows bring their own 24px gutters.
        feed: '600px',
        // Reading and writing, and the single-column tools: 700px of text plus the 16px gutters.
        column: '732px',
        // A page with a column at its side, or a dashboard: a writer's page, Settings, Stats, About.
        wide: '960px',
        // The header's row and the two panes of Messages on a wide screen: as wide as Home's three
        // columns ever reach (the 600px feed, 220px of menu beside it and 340px of aside, from the
        // middle out), so the header ends where Home does and nothing stretches across a big screen.
        shell: '1280px',
      },
    },
  },
  plugins: [],
};
