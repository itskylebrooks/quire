import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';

import { LOCALE_COOKIE, isLocale, negotiateLocale } from '@i18n/locales';
import { isAiCrawler } from '@shared/lib/ai-crawlers';
import { getSupabaseConfig } from '@shared/lib/supabase/config';

/**
 * Refreshes the Supabase session cookie on every request so server components see it. On a
 * browser that hasn't picked a language yet, a signed-in person's saved language applies (and
 * someone who never chose gets their browser's language saved, for their emails).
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
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = withCsp(NextResponse.next({ request }));
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      },
    },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user && !isLocale(request.cookies.get(LOCALE_COOKIE)?.value)) {
    const { data } = await supabase
      .from('account_settings')
      .select('locale')
      .eq('user_id', user.id)
      .maybeSingle();
    let locale = data?.locale;
    if (!isLocale(locale)) {
      locale = negotiateLocale(request.headers.get('accept-language'));
      if (data) {
        await supabase.from('account_settings').update({ locale }).eq('user_id', user.id);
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
  return response;
}

const LOCALE_COOKIE_OPTIONS = { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' } as const;

/** Where embedded players come from (src/features/embeds/providers.ts). */
const EMBED_HOSTS = [
  'https://www.youtube-nocookie.com',
  'https://www.youtube.com',
  'https://player.vimeo.com',
  'https://platform.twitter.com',
  'https://t.me',
  'https://open.spotify.com',
];

/**
 * Only scripts Quire's own pages emit (each tagged with this request's nonce) may run; styles
 * may be inline (React sets some); images can come from anywhere over HTTPS (authors paste image
 * links); the browser talks only to Quire and its Supabase project; embeds come only from the
 * players above; and nothing may frame Quire. Development needs eval for hot reloading.
 */
function contentSecurityPolicy(nonce: string, supabaseUrl: string | undefined): string {
  const dev = process.env.NODE_ENV !== 'production';
  const supabase = supabaseUrl ? ` ${new URL(supabaseUrl).origin}` : '';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    // Images come from anywhere over HTTPS (authors link them), and from Supabase Storage, which
    // runs over plain HTTP on a developer's machine.
    `img-src 'self' data: blob: https:${supabase}`,
    "font-src 'self'",
    `connect-src 'self'${supabase}${dev ? ' ws: wss:' : ''}`,
    `frame-src ${EMBED_HOSTS.join(' ')}`,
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
