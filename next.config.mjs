import { withSentryConfig } from '@sentry/nextjs/config';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/** @type {import('next').NextConfig} */
/**
 * Security headers on every response: no framing (clickjacking), no MIME sniffing, HTTPS only
 * (ignored on plain http, so local development is unaffected), less in the Referer, and no
 * access to device features Quire doesn't use. The Content-Security-Policy is set per request
 * in src/middleware.ts, since its script rule carries a fresh nonce.
 */
const SECURITY_HEADERS = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  },
];

const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Animated page changes (React's ViewTransition; see src/shared/ui/view-transition.tsx).
    viewTransition: true,
    // A page visited in the last 30 seconds opens again at once, from the browser, instead of
    // waiting on the server (about half a second each time): switching between Home, Read later
    // and My blog. Pages preloaded in full (the bottom bar's and the menu's, prefetch) keep for a
    // minute. Saving or publishing refreshes them (router.refresh), so nothing of one's own is
    // stale; others' new posts can take that long to show.
    staleTimes: { dynamic: 30, static: 60 },
  },
  // Don't advertise the framework and version.
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      // Fonts and icons never change in place (a changed one gets a new name): kept for a year,
      // so a cold open of the installed app asks the server for none of them. Served as
      // max-age=0 before, every one was asked about again on each cold open, and the manifest
      // and app icon on every page change.
      {
        source: '/fonts/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/icons/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/manifest.webmanifest',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }],
      },
      {
        // The service worker must never be cached, or updates to it wouldn't reach people.
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        ],
      },
    ];
  },
  async rewrites() {
    // Pretty blog URLs. Folders starting with "@" are parallel-route slots in Next.js,
    // so /@handle/... is served by /u/handle/...
    return [
      { source: '/@:handle', destination: '/u/:handle' },
      { source: '/@:handle/s/:section', destination: '/u/:handle/s/:section' },
      { source: '/@:handle/my/:list', destination: '/u/:handle/my/:list' },
      { source: '/@:handle/followers', destination: '/u/:handle/followers' },
      { source: '/@:handle/following', destination: '/u/:handle/following' },
      { source: '/@:handle/recommended', destination: '/u/:handle/recommended' },
      { source: '/@:handle/rss', destination: '/u/:handle/rss' },
      { source: '/@:handle/:slug', destination: '/u/:handle/p/:slug' },
    ];
  },
};

/**
 * Sentry (docs/launch.md): browser reports go through /monitoring on Quire's own domain. With
 * SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT set, production builds upload source maps
 * (so errors point at real lines); without them that step is skipped.
 */
const uploadSourceMaps = !!process.env.SENTRY_AUTH_TOKEN;

export default withSentryConfig(withNextIntl(nextConfig), {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  tunnelRoute: '/monitoring',
  silent: !process.env.CI,
  telemetry: false,
  sourcemaps: { disable: !uploadSourceMaps, deleteSourcemapsAfterUpload: true },
});
