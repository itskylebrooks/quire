import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { Suspense, type ReactNode } from 'react';

import { getUnreadConversations } from '@features/messages/queries';
import { getUnreadCount } from '@features/notifications/queries';
import { ShellProvider } from '@features/shell/shell-context';
import { features } from '@shared/lib/features-server';
import { createSupabaseServerClient, getViewerId } from '@shared/lib/supabase/server';
import { FeaturesProvider } from '@shared/ui/features';
import { isPlaceholderHandle } from '@features/profiles/handle';
import { getViewer } from '@features/profiles/viewer';
import { TermsUpdateNotice } from '@features/legal/terms-update-notice';
import { SuspensionNotice } from '@features/moderation/suspension-notice';
import { PushAsk } from '@features/push/push-ask';
import { InstallAsk } from '@features/pwa/install';
import { ServiceWorker } from '@features/pwa/service-worker';
import { NavigationProgress } from '@features/shell/navigation-progress';
import { TimeZoneSync } from '@features/shell/time-zone-sync';
import { InviteDialog } from '@features/invites/invite-dialog';
import { MobileNav } from '@features/shell/mobile-nav';
import { PageTransition } from '@shared/ui/view-transition';
import { PanelFromAddress } from '@features/shell/panel-from-address';
import { SiteHeader } from '@features/shell/site-header';
import { THEME_COOKIE, parseTheme } from '@features/shell/theme';

import './fonts.css';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Shell');
  return {
    metadataBase: new URL('https://quire.blog'),
    title: { default: 'Quire', template: '%s · Quire' },
    description: t('tagline'),
    applicationName: 'Quire',
    // A route of its own (app/manifest.webmanifest/route.ts), so it's linked here by hand.
    manifest: '/manifest.webmanifest',
    openGraph: { siteName: 'Quire', type: 'website' },
    appleWebApp: { capable: true, title: 'Quire', statusBarStyle: 'default' },
  };
}

/**
 * Safari on iPhone and iPad zooms the page into any text field smaller than 16px when it's
 * focused, and leaves it zoomed. maximum-scale=1 stops that; there it doesn't stop pinching to
 * zoom (Safari ignores it for that), but other browsers would obey it, so only Apple's get it.
 */
export async function generateViewport(): Promise<Viewport> {
  const agent = (await headers()).get('user-agent') ?? '';
  return {
    themeColor: [
      { media: '(prefers-color-scheme: light)', color: '#fbf9f5' },
      { media: '(prefers-color-scheme: dark)', color: '#1e1e1e' },
    ],
    ...(/\b(iPhone|iPad|iPod)\b/.test(agent) ? { maximumScale: 1 } : {}),
  };
}

/** The fonts nearly every page needs first; other subsets load on demand. */
const PRELOADED_FONTS = [
  '/fonts/literata-latin-opsz-normal.woff2',
  '/fonts/fraunces-latin-full-normal.woff2',
];

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The viewer's profile and the two unread counts in one trip to the database, not two in turn:
  // the counts need only who's asking, which the session cookie says (getViewerId checks it
  // here, no query), not the profile. This runs on every page and every preload of one.
  const supabase = await createSupabaseServerClient();
  const viewerId = await getViewerId();
  const [viewer, unread, unreadMessages, cookieStore, locale, switched] = await Promise.all([
    getViewer(),
    viewerId ? getUnreadCount(supabase) : 0,
    viewerId ? getUnreadConversations(supabase) : 0,
    cookies(),
    getLocale(),
    features(),
  ]);
  const theme = parseTheme(cookieStore.get(THEME_COOKIE)?.value);
  // A new account choosing its handle has nowhere else to go yet: no bar along the bottom.
  const settled = !!viewer && !isPlaceholderHandle(viewer.handle);
  return (
    <html lang={locale} data-theme={theme === 'system' ? undefined : theme}>
      <head>
        {PRELOADED_FONTS.map((href) => (
          <link key={href} rel="preload" href={href} as="font" type="font/woff2" crossOrigin="" />
        ))}
      </head>
      <body
        className={`font-sans text-base ${settled ? 'pb-[calc(6rem+env(safe-area-inset-bottom))] min-[1025px]:pb-0' : ''}`}
      >
        <NextIntlClientProvider>
          <FeaturesProvider value={switched}>
            <ShellProvider
              signedIn={!!viewer}
              initialUnread={unread}
              initialUnreadMessages={unreadMessages}
            >
              <ServiceWorker />
              {/* It reads the query, which a page made ahead of time doesn't have until it loads. */}
              <Suspense fallback={null}>
                <NavigationProgress />
              </Suspense>
              <TimeZoneSync />
              {viewer && <PanelFromAddress />}
              <SiteHeader />
              <SuspensionNotice />
              {viewer && settled && <TermsUpdateNotice />}
              <PageTransition>{children}</PageTransition>
              {viewer && settled && <MobileNav profile={viewer} />}
              {viewer && settled && !viewer.official && <InviteDialog />}
              {viewer && settled && (
                <PushAsk publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null} />
              )}
              {viewer && settled && <InstallAsk />}
            </ShellProvider>
          </FeaturesProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
