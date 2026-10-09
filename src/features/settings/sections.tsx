import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { YourData } from '@features/account/your-data';
import { getEmailSettings } from '@features/email/queries';
import { ImportForm } from '@features/import/import-form';
import { FriendButton } from '@features/friends/friend-button';
import { getFriends } from '@features/friends/queries';
import { BlockedList } from '@features/moderation/blocked-list';
import { Avatar } from '@features/profiles/avatar';
import { getBlockedProfiles } from '@features/moderation/queries';
import { getBlog } from '@features/posts/queries';
import { type Profile, profileName } from '@features/profiles/types';
import { InstallApp } from '@features/push/device-settings';
import type { PushKind } from '@features/push/kinds';
import { ThemeSwitch } from '@features/shell/theme-switch';
import { LanguagePicker } from '@i18n/language-picker';
import { blogPath, ownerListPath } from '@shared/lib/paths';
import { createSupabaseServerClient } from '@shared/lib/supabase/server';

import { NotificationPrefs } from './notification-prefs';
import { LinksForm, OptionSwitch, ProfileForm, SectionsForm } from './settings-forms';
import { SettingsPage, SettingsPart } from './settings-page';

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
          website: blog.settings.website ?? '',
          avatarUrl: blog.profile.avatarUrl ?? '',
        }}
      />
    </SettingsPage>
  );
}

export async function BlogSettings({ viewer }: { viewer: Profile }) {
  const [blog, t] = await Promise.all([blogOf(viewer), getTranslations('Settings')]);
  return (
    <SettingsPage section="blog">
      <SettingsPart title={t('sections.display')}>
        <div>
          <OptionSwitch
            option="showAuthor"
            initial={blog.settings.showAuthor}
            label={t('showAuthor')}
          />
          <OptionSwitch
            option="showSections"
            initial={blog.settings.showSections}
            label={t('showSections')}
          />
        </div>
      </SettingsPart>
      <SettingsPart title={t('sections.sections')}>
        <SectionsForm sections={blog.sections} />
      </SettingsPart>
      <SettingsPart title={t('sections.navigation')}>
        <LinksForm links={blog.links} />
      </SettingsPart>
      <SettingsPart title={t('sections.import')}>
        <ImportForm draftsHref={ownerListPath(blog.profile.handle, 'drafts')} />
      </SettingsPart>
    </SettingsPage>
  );
}

export async function NotificationSettings({ viewer }: { viewer: Profile }) {
  const supabase = await createSupabaseServerClient();
  const [blog, { data: pushPrefs }, email, { data: auth }, t, { data: reading }] =
    await Promise.all([
      blogOf(viewer),
      supabase.from('profiles').select('push_kinds').eq('id', viewer.id).single(),
      getEmailSettings(supabase, viewer.id),
      supabase.auth.getUser(),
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
        email={auth.user?.email ?? null}
        pushKinds={(pushPrefs?.push_kinds ?? []) as PushKind[]}
        publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null}
      />
      <SettingsPart title={t('sections.inQuire')}>
        <div>
          <OptionSwitch
            option="notifyNewPosts"
            initial={blog.settings.notifyNewPosts}
            label={t('notifyNewPosts')}
          />
          <OptionSwitch
            option="showRecommendations"
            initial={reading?.show_recommendations ?? true}
            label={t('showRecommendations')}
          />
        </div>
      </SettingsPart>
      <SettingsPart title={t('sections.app')}>
        <InstallApp />
      </SettingsPart>
    </SettingsPage>
  );
}

export async function PrivacySettings({ viewer }: { viewer: Profile }) {
  const supabase = await createSupabaseServerClient();
  const [blog, blocked, friends, t, tFriends] = await Promise.all([
    blogOf(viewer),
    getBlockedProfiles(supabase, viewer.id),
    getFriends(supabase, viewer.id),
    getTranslations('Settings'),
    getTranslations('Friends'),
  ]);
  return (
    <SettingsPage section="privacy">
      <SettingsPart title={t('sections.interactions')}>
        <div>
          <OptionSwitch
            option="allowComments"
            initial={blog.settings.allowComments}
            label={t('allowComments')}
          />
          <OptionSwitch
            option="allowReactions"
            initial={blog.settings.allowReactions}
            label={t('allowReactions')}
          />
        </div>
      </SettingsPart>
      <SettingsPart title={t('sections.friends')}>
        <p className="text-sm text-muted">{tFriends('listIntro')}</p>
        {friends.length === 0 ? (
          <p className="text-sm text-muted">{tFriends('empty')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {friends.map((friend) => (
              <li key={friend.id} className="flex items-center gap-3 py-2.5">
                <Avatar profile={friend} size={32} />
                <Link
                  href={blogPath(friend.handle)}
                  className="min-w-0 flex-1 truncate text-sm font-medium"
                >
                  {profileName(friend)}
                </Link>
                <FriendButton profileId={friend.id} initiallyFriend size="sm" />
              </li>
            ))}
          </ul>
        )}
      </SettingsPart>
      <SettingsPart title={t('sections.search')}>
        <OptionSwitch
          option="searchable"
          initial={blog.settings.searchable}
          label={t('searchable')}
        />
        <p className="text-sm text-muted">{t('searchableNote')}</p>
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
        <LanguagePicker className="max-w-xs" />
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
      {email && <p className="text-[15px]">{t('signedInAs', { email })}</p>}
      <SettingsPart title={t('sections.data')}>
        <YourData handle={viewer.handle} />
      </SettingsPart>
    </SettingsPage>
  );
}
