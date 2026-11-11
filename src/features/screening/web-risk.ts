import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import { reportError } from '@shared/lib/report-error';
import type { Database } from '@shared/lib/supabase/database.types';

const ENDPOINT = 'https://webrisk.googleapis.com/v1/uris:search';
const THREATS = ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE'] as const;
/** The free tier is 100,000 lookups a month; stay under it with room to spare. */
const DEFAULT_MONTHLY_LIMIT = 90_000;
/** A clean answer is trusted for a day; a threat until Google says it expires. */
const CLEAN_FOR_MS = 86_400_000;
const TIMEOUT_MS = 3_000;
/** At most this many new lookups per check, so a post full of links can't spend the month. */
const LOOKUPS_PER_CHECK = 10;

type Db = SupabaseClient<Database>;

/** Read once per call, so a key set or changed takes effect without a redeploy of this module. */
function settings() {
  const key = process.env.WEB_RISK_API_KEY?.trim();
  const limit = Number.parseInt(process.env.WEB_RISK_MONTHLY_LIMIT ?? '', 10);
  return { key, limit: Number.isFinite(limit) && limit >= 0 ? limit : DEFAULT_MONTHLY_LIMIT };
}

export const webRiskConfigured = () => !!settings().key;

type Answer = { threat?: { threatTypes?: string[]; expireTime?: string } };

/**
 * Which of these links Google Web Risk lists as phishing, malware or unwanted software. Answers
 * are kept (link_verdicts), so a link is looked up once; past this month's limit, or without
 * WEB_RISK_API_KEY, nothing is looked up and only the kept answers count. Only the address goes
 * to Google, never the text around it.
 */
export async function unsafeLinks(db: Db, links: readonly string[]): Promise<Set<string>> {
  const unsafe = new Set<string>();
  if (links.length === 0) return unsafe;
  const { data: kept } = await db
    .from('link_verdicts')
    .select('url, threat')
    .in('url', [...links])
    .gt('expires_at', new Date().toISOString());
  const known = new Set<string>();
  for (const row of kept ?? []) {
    known.add(row.url);
    if (row.threat) unsafe.add(row.url);
  }

  const { key, limit } = settings();
  if (!key) return unsafe;
  for (const url of links.filter((link) => !known.has(link)).slice(0, LOOKUPS_PER_CHECK)) {
    const { data: allowed } = await db.rpc('take_link_check', { p_limit: limit });
    if (!allowed) break;
    const answer = await lookUp(key, url);
    if (!answer) continue;
    const threat = (answer.threat?.threatTypes ?? []).join(',').slice(0, 200);
    const expires = Date.parse(answer.threat?.expireTime ?? '');
    await db.from('link_verdicts').upsert({
      url,
      threat,
      checked_at: new Date().toISOString(),
      expires_at: new Date(
        threat && Number.isFinite(expires) ? expires : Date.now() + CLEAN_FOR_MS,
      ).toISOString(),
    });
    if (threat) unsafe.add(url);
  }
  return unsafe;
}

/** One lookup; null when Google can't be asked right now (the rules still apply). */
async function lookUp(key: string, url: string): Promise<Answer | null> {
  const query = new URLSearchParams({ uri: url, key });
  for (const threat of THREATS) query.append('threatTypes', threat);
  try {
    const response = await fetch(`${ENDPOINT}?${query}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!response.ok) {
      reportError('web-risk', new Error(`Web Risk answered ${response.status}`));
      return null;
    }
    return (await response.json()) as Answer;
  } catch (error) {
    reportError('web-risk', error);
    return null;
  }
}
