'use client';

import { Minus } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { type ReactNode, useState, useTransition } from 'react';

import { saveEmailSettings } from '@features/email/actions';
import type { EmailSettings } from '@features/email/queries';
import { setPushKinds } from '@features/push/actions';
import { PushDeviceSwitch } from '@features/push/device-settings';
import type { PUSH_GROUPS, PushKind } from '@features/push/kinds';
import { useFeature } from '@shared/ui/features';
import { OnOff } from '@shared/ui/on-off';

type Prefs = Pick<
  EmailSettings,
  'newPosts' | 'activity' | 'mentions' | 'digestFollowing' | 'digestTrending'
>;

/** One row per kind of thing that happens; the email column only where an email exists. */
const ROWS: Array<{
  label: (typeof PUSH_GROUPS)[number]['label'];
  email: keyof Prefs | null;
  push: PushKind[];
}> = [
  { label: 'comments', email: 'activity', push: ['comment', 'reply'] },
  { label: 'mentions', email: 'mentions', push: ['mention'] },
  { label: 'newPosts', email: 'newPosts', push: ['new_post'] },
  { label: 'followers', email: null, push: ['follow'] },
  { label: 'reposts', email: null, push: ['repost'] },
  { label: 'reactions', email: null, push: ['reaction', 'comment_like'] },
];

const boxClass = 'h-4 w-4 cursor-pointer accent-accent';

/**
 * Settings → Notifications: what happened down the side, Email and Push across. Every box saves
 * at once and goes back if that fails. Then the weekly digest, which is a summary rather than a
 * notification.
 */
export function NotificationPrefs({
  initial,
  email,
  pushKinds,
  publicKey,
}: {
  initial: EmailSettings;
  email: string | null;
  pushKinds: PushKind[];
  publicKey: string | null;
}) {
  const t = useTranslations('NotificationSettings');
  const tPush = useTranslations('Push');
  const tEmail = useTranslations('EmailSettings');
  const trending = useFeature('trending');
  const format = useFormatter();
  const [prefs, setPrefs] = useState<Prefs>(initial);
  const [kinds, setKinds] = useState<Set<PushKind>>(new Set(pushKinds));
  const [nextDigestAt, setNextDigestAt] = useState(initial.nextDigestAt);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const changeEmail = (patch: Partial<Prefs>) => {
    const previous = prefs;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setError(null);
    startTransition(async () => {
      const result = await saveEmailSettings(next);
      if (result.ok) setNextDigestAt(result.nextDigestAt);
      else {
        setPrefs(previous);
        setError(result.error);
      }
    });
  };

  const changePush = (group: PushKind[], value: boolean) => {
    const previous = kinds;
    const next = new Set(kinds);
    for (const kind of group) {
      if (value) next.add(kind);
      else next.delete(kind);
    }
    setKinds(next);
    setError(null);
    void setPushKinds([...next]).then((result) => {
      if (result.ok) return;
      setKinds(previous);
      setError(result.error);
    });
  };

  // Each half of the digest is an on/off setting, a row like every other in Settings.
  const digestRow = (key: 'digestFollowing' | 'digestTrending', label: string, hint: string) => (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className="mt-0.5 text-sm text-muted">{hint}</p>
      </div>
      <OnOff
        checked={prefs[key]}
        onChange={(value) => changeEmail({ [key]: value })}
        label={label}
      />
    </div>
  );

  return (
    <>
      <Part title={t('heading')}>
        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-line/25 text-[13px]">
                <th className="px-4 py-2.5 text-left font-medium text-muted">{t('what')}</th>
                <th className="w-16 px-2 py-2.5 text-center font-medium sm:w-20">{t('email')}</th>
                <th className="w-16 px-2 py-2.5 text-center font-medium sm:w-20">{t('push')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ROWS.map((row) => {
                const what = tPush(`groups.${row.label}`);
                const emailKey = row.email;
                return (
                  <tr key={row.label}>
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      {what}
                    </th>
                    <td className="px-2 py-3 text-center">
                      {emailKey ? (
                        <input
                          type="checkbox"
                          className={boxClass}
                          aria-label={t('byEmail', { what })}
                          checked={prefs[emailKey]}
                          onChange={(event) => changeEmail({ [emailKey]: event.target.checked })}
                        />
                      ) : (
                        <Minus
                          size={14}
                          role="img"
                          aria-label={t('noEmail', { what })}
                          className="mx-auto text-muted/60"
                        />
                      )}
                    </td>
                    <td className="px-2 py-3 text-center">
                      <input
                        type="checkbox"
                        className={boxClass}
                        aria-label={t('byPush', { what })}
                        checked={row.push.every((kind) => kinds.has(kind))}
                        onChange={(event) => changePush(row.push, event.target.checked)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="space-y-1.5 text-[13px] leading-snug text-muted">
          {email && <p>{tEmail('sentTo', { email })}</p>}
          <p>{tEmail('newPostsHint')}</p>
          <p>{t('dailyNote')}</p>
          <p>{t('pushNote')}</p>
          <p>{tPush('moderationAlways')}</p>
        </div>
        <div className="rounded-xl border border-line px-4 py-3">
          <PushDeviceSwitch publicKey={publicKey} />
        </div>
        {error && (
          <p role="alert" className="motion-reveal text-sm text-danger error-mark">
            {error}
          </p>
        )}
      </Part>
      <Part title={tEmail('digestHeading')}>
        <div className="divide-y divide-line rounded-xl border border-line">
          {digestRow('digestFollowing', tEmail('digestFollowing'), tEmail('digestFollowingHint'))}
          {trending &&
            digestRow('digestTrending', tEmail('digestTrending'), tEmail('digestTrendingHint'))}
        </div>
        {nextDigestAt && (prefs.digestFollowing || (trending && prefs.digestTrending)) && (
          <p className="text-sm text-muted">
            {tEmail('nextDigest', {
              date: format.dateTime(new Date(nextDigestAt), { dateStyle: 'full' }),
            })}
          </p>
        )}
      </Part>
    </>
  );
}

/** Same as the server's SettingsPart, for a client component that spans two parts. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}
