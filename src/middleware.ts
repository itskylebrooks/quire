import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';

import { isPlaceholderHandle } from '@features/profiles/handle';
import { LOCALE_COOKIE, isLocale, negotiateLocale } from '@i18n/locales';
import { isAiCrawler } from '@shared/lib/ai-crawlers';
import { SECURE_COOKIES } from '@shared/lib/cookies';
import { getSupabaseConfig } from '@shared/lib/supabase/config';

/**
 * Refreshes the Supabase session cookie on every request so server components see it. On a
 * browser that hasn't picked a language yet, a signed-in person's saved language applies (and
 * someone who never chose gets their browser's language saved, for their emails). A new account
 * that hasn't chosen its handle yet is sent to /welcome from every page: that step can't be
 * skipped (the database refuses anything done under a temporary handle, too).
 */
export async function middleware(request: NextRequest) {
  // AI crawlers get nothing, whatever robots.txt they read (see ai-crawlers.ts).
  if (isAiCrawler(request.headers.get('user-agent'))) {
    return new NextResponse('AI crawlers are not allowed on Quire.\n', {
      status: 403,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  const config = getSupabaseConfig();
  // The content security policy travels on the request (Next.js reads the nonce from it for its
  // own scripts) and on the response (the browser enforces it).
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const csp = contentSecurityPolicy(nonce, config?.url);
  request.headers.set('content-security-policy', csp);
  const withCsp = (res: NextResponse) => {
    res.headers.set('content-security-policy', csp);
    return res;
  };
  let response = withCsp(NextResponse.next({ request }));
  if (!config) return response;

  const supabase = createServerClient(config.url, config.anonKey, {
    cookieOptions: { secure: SECURE_COOKIES },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = withCsp(NextResponse.next({ request }));
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      },
    },
  });
  // Who is signed in, from the session's token: checked against the project's signing key
  // without a round trip to Auth when the key is asymmetric (docs/deploying.md §1), by asking Auth
  // otherwise. Either way an expired session is refreshed here, for every page after.
  const { data: session } = await supabase.auth.getClaims();
  const userId = session?.claims.sub ?? null;
  if (userId && !isLocale(request.cookies.get(LOCALE_COOKIE)?.value)) {
    const { data } = await supabase
      .from('account_settings')
      .select('locale')
      .eq('user_id', userId)
      .maybeSingle();
    let locale = data?.locale;
    if (!isLocale(locale)) {
      locale = negotiateLocale(request.headers.get('accept-language'));
      if (data) {
        await supabase.from('account_settings').update({ locale }).eq('user_id', userId);
        await supabase.auth.updateUser({ data: { locale } });
      }
    }
    // This request already renders in it; keep any session cookies refreshed above.
    request.cookies.set(LOCALE_COOKIE, locale);
    const refreshed = response.cookies.getAll();
    response = withCsp(NextResponse.next({ request }));
    for (const cookie of refreshed) response.cookies.set(cookie);
    response.cookies.set(LOCALE_COOKIE, locale, LOCALE_COOKIE_OPTIONS);
  }
  // Has this account chosen its handle? Asked once per account and browser, then remembered (a
  // forged cookie only skips this redirect: the database still refuses everything).
  const { pathname, search } = request.nextUrl;
  if (
    userId &&
    request.cookies.get(HANDLE_COOKIE)?.value !== userId &&
    !BEFORE_HANDLE.some((path) => pathname === path || pathname.startsWith(`${path}/`))
  ) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('handle')
      .eq('id', userId)
      .maybeSingle();
    if (profile && isPlaceholderHandle(profile.handle)) {
      const welcome = request.nextUrl.clone();
      welcome.pathname = '/welcome';
      welcome.search = `?next=${encodeURIComponent(pathname + search)}`;
      const redirect = withCsp(NextResponse.redirect(welcome));
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      return redirect;
    }
    if (profile) response.cookies.set(HANDLE_COOKIE, userId, HANDLE_COOKIE_OPTIONS);
  }
  return response;
}

/** Set once the signed-in account has a real handle (its value: the account's id). */
const HANDLE_COOKIE = 'quire-handle';
const HANDLE_COOKIE_OPTIONS = {
  path: '/',
  maxAge: 60 * 60 * 24 * 365,
  sameSite: 'lax',
  httpOnly: true,
  secure: SECURE_COOKIES,
} as const;

/** What an account can open before it has a handle: the welcome step, signing in and out, the
 * About page and the legal pages (the Impressum among them), links from emails, and what pages load (APIs, photos, the app's
 * own files). */
const BEFORE_HANDLE = [
  '/welcome',
  '/login',
  '/auth',
  '/about',
  '/terms',
  '/privacy',
  '/rules',
  '/impressum',
  '/contact',
  '/invite',
  '/email',
  '/api',
  '/media',
  '/offline',
  '/sw.js',
  '/manifest.webmanifest',
  '/robots.txt',
  '/sitemap.xml',
];

const LOCALE_COOKIE_OPTIONS = {
  path: '/',
  maxAge: 60 * 60 * 24 * 365,
  sameSite: 'lax',
  secure: SECURE_COOKIES,
} as const;

/** Where embedded players come from (src/features/embeds/providers.ts). */
const EMBED_HOSTS = [
  'https://www.youtube-nocookie.com',
  'https://www.youtube.com',
  'https://player.vimeo.com',
  'https://platform.twitter.com',
  'https://t.me',
  'https://open.spotify.com',
];

/** Cloudflare's bot check (src/features/turnstile): its script, and the frame it draws in. */
const TURNSTILE = 'https://challenges.cloudflare.com';

/**
 * Only scripts Quire's own pages emit (each tagged with this request's nonce) may run, and what
 * they load (the bot check); styles
 * may be inline (React sets some); images can come from anywhere over HTTPS (authors paste image
 * links); the browser talks only to Quire and its Supabase project; embeds come only from the
 * players above; and nothing may frame Quire. Development needs eval for hot reloading.
 */
function contentSecurityPolicy(nonce: string, supabaseUrl: string | undefined): string {
  const dev = process.env.NODE_ENV !== 'production';
  const supabase = supabaseUrl ? ` ${new URL(supabaseUrl).origin}` : '';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${TURNSTILE}${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    // Images come from anywhere over HTTPS (authors link them), and from Supabase Storage, which
    // runs over plain HTTP on a developer's machine.
    `img-src 'self' data: blob: https:${supabase}`,
    "font-src 'self'",
    `connect-src 'self'${supabase}${dev ? ' ws: wss:' : ''}`,
    `frame-src ${EMBED_HOSTS.join(' ')} ${TURNSTILE}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "media-src 'self' https:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    // Only where the site itself is on HTTPS: a local production build talks to Supabase over
    // plain HTTP (photo addresses redirect there).
    ...(!dev && process.env.NEXT_PUBLIC_SITE_URL?.startsWith('https:')
      ? ['upgrade-insecure-requests']
      : []),
  ].join('; ');
}

export const config = {
  // Skip static files: fonts, images and Next's own assets never need a session.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|fonts/|monitoring|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2|txt)$).*)',
  ],
};
