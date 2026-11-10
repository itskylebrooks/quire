import { Mail } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { YourData } from '@features/account/your-data';
import { getEmailSettings } from '@features/email/queries';
import { BlockedList } from '@features/moderation/blocked-list';
import { getBlockedProfiles } from '@features/moderation/queries';
import { getBlog } from '@features/posts/queries';
import type { Profile } from '@features/profiles/types';
import type { PushKind } from '@features/push/kinds';
import { ThemeSwitch } from '@features/shell/theme-switch';
import { LanguagePicker } from '@i18n/language-picker';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

import { NotificationPrefs } from './notification-prefs';
import type { MentionsFrom } from './actions';
import {
  LinksForm,
  MentionsFromChoice,
  OptionSwitch,
  ProfileForm,
  SectionsForm,
} from './settings-forms';
import { SettingsCard, SettingsPage, SettingsPart } from './settings-page';

// The six settings sections. Each loads only what it shows.

async function blogOf(viewer: Profile) {
  const blog = await getBlog(await createSupabaseServerClient(), viewer.handle);
  if (!blog) redirect('/');
  return blog;
}

export async function ProfileSettings({ viewer }: { viewer: Profile }) {
  const blog = await blogOf(viewer);
  return (
    <SettingsPage section="profile">
      <ProfileForm
        initial={{
          handle: blog.profile.handle,
          displayName: blog.profile.displayName,
          bio: blog.profile.bio,
          avatarUrl: blog.profile.avatarUrl ?? '',
        }}
      />
    </SettingsPage>
  );
}

export async function BlogSettings({ viewer }: { viewer: Profile }) {
  const [blog, t, tImport] = await Promise.all([
    blogOf(viewer),
    getTranslations('Settings'),
    getTranslations('Import'),
  ]);
  return (
    <SettingsPage section="blog">
      <SettingsPart title={t('sections.display')}>
        <SettingsCard>
          <OptionSwitch
            option="showSections"
            initial={blog.settings.showSections}
            label={t('showSections')}
          />
        </SettingsCard>
      </SettingsPart>
      <SettingsPart title={t('sections.sections')}>
        <SectionsForm sections={blog.sections} />
      </SettingsPart>
      <SettingsPart title={t('links')}>
        <LinksForm links={blog.settings.links} />
      </SettingsPart>
      {/* Importing has a page of its own, step by step. */}
      <SettingsPart title={t('sections.import')}>
        <p className="text-sm text-muted">{tImport('settingsIntro')}</p>
        <Link
          href="/import"
          className="mt-4 block w-full rounded-xl bg-line/50 px-5 py-2.5 text-center text-[15px] font-medium transition-colors hover:bg-line/80"
        >
          {tImport('open')}
        </Link>
      </SettingsPart>
    </SettingsPage>
  );
}

export async function NotificationSettings({ viewer }: { viewer: Profile }) {
  const supabase = await createSupabaseServerClient();
  const [blog, { data: pushPrefs }, email, t, { data: reading }] = await Promise.all([
    blogOf(viewer),
    supabase.from('profiles').select('push_kinds').eq('id', viewer.id).single(),
    getEmailSettings(supabase, viewer.id),
    getTranslations('Settings'),
    supabase
      .from('account_settings')
      .select('show_recommendations')
      .eq('user_id', viewer.id)
      .maybeSingle(),
  ]);
  return (
    <SettingsPage section="notifications">
      <NotificationPrefs
        initial={email}
        pushKinds={(pushPrefs?.push_kinds ?? []) as PushKind[]}
        publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null}
      />
      <SettingsPart title={t('sections.inQuire')}>
        <SettingsCard>
          <OptionSwitch
            option="notifyNewPosts"
            initial={blog.settings.notifyNewPosts}
            label={t('notifyNewPosts')}
            hint={t('notifyNewPostsHint')}
          />
          <OptionSwitch
            option="showRecommendations"
            initial={reading?.show_recommendations ?? true}
            label={t('showRecommendations')}
            hint={t('showRecommendationsHint')}
          />
        </SettingsCard>
      </SettingsPart>
    </SettingsPage>
  );
}

export async function PrivacySettings({ viewer }: { viewer: Profile }) {
  const supabase = await createSupabaseServerClient();
  const [blog, blocked, t, { data: mentions }] = await Promise.all([
    blogOf(viewer),
    getBlockedProfiles(supabase, viewer.id),
    getTranslations('Settings'),
    supabase
      .from('account_settings')
      .select('mentions_from')
      .eq('user_id', viewer.id)
      .maybeSingle(),
  ]);
  return (
    <SettingsPage section="privacy">
      <SettingsPart title={t('sections.visibility')}>
        <SettingsCard>
          <OptionSwitch
            option="searchable"
            initial={blog.settings.searchable}
            label={t('searchable')}
            hint={t('searchableNote')}
          />
          <OptionSwitch
            option="showFollows"
            initial={blog.settings.showFollows}
            label={t('showFollows')}
            hint={t('showFollowsNote')}
          />
        </SettingsCard>
      </SettingsPart>
      <SettingsPart title={t('sections.mentions')}>
        <SettingsCard>
          <MentionsFromChoice
            initial={(mentions?.mentions_from as MentionsFrom | undefined) ?? 'following'}
          />
        </SettingsCard>
      </SettingsPart>
      <SettingsPart title={t('sections.blocked')}>
        <BlockedList profiles={blocked} />
      </SettingsPart>
    </SettingsPage>
  );
}

export async function AppearanceSettings() {
  const t = await getTranslations('Settings');
  return (
    <SettingsPage section="appearance">
      <SettingsPart title={t('sections.theme')}>
        <p className="text-sm text-muted">{t('appearanceText')}</p>
        <ThemeSwitch />
      </SettingsPart>
      <SettingsPart title={t('sections.language')}>
        <p className="text-sm text-muted">{t('languageText')}</p>
        <LanguagePicker className="w-full" />
      </SettingsPart>
    </SettingsPage>
  );
}

export async function AccountSettings({ viewer }: { viewer: Profile }) {
  const supabase = await createSupabaseServerClient();
  const [{ data: auth }, t] = await Promise.all([
    supabase.auth.getUser(),
    getTranslations('Settings'),
  ]);
  const email = auth.user?.email;
  return (
    <SettingsPage section="account">
      {email && (
        <SettingsPart title={t('sections.email')}>
          {/* No box (it would look like the buttons below): the address beside an envelope, the
              note on the next line. */}
          <div className="space-y-1.5">
            <p className="flex min-w-0 items-center gap-2.5 text-[15px]">
              <Mail size={18} aria-hidden className="shrink-0 text-muted" />
              <span className="truncate">{email}</span>
            </p>
            <p className="text-sm text-muted">{t('emailHint')}</p>
          </div>
        </SettingsPart>
      )}
      <SettingsPart title={t('sections.data')}>
        <YourData handle={viewer.handle} />
      </SettingsPart>
    </SettingsPage>
  );
}
