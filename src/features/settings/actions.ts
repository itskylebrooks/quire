'use server';

import { z } from 'zod';
import { fail, failHandle, failIssue } from '@i18n/fail';

import { HandleSchema } from '@features/profiles/handle';
import type { ActionResult } from '@shared/lib/action-result';
import { signedInClient } from '@shared/lib/supabase/server';

type Supabase = Awaited<ReturnType<typeof signedInClient>>['supabase'];

/** New sections go to the end of the owner's list. */
async function nextPosition(supabase: Supabase, table: 'sections', ownerId: string) {
  const { data } = await supabase
    .from(table)
    .select('position')
    .eq('owner_id', ownerId)
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? data.position + 1 : 0;
}

const ProfileInput = z.object({
  handle: HandleSchema,
  displayName: z.string().trim().max(80),
  bio: z.string().trim().max(300),
  // Where else to find the writer. Blank rows are dropped, repeats kept once, and an address
  // typed without its start (`instagram.com/mira`) gets https:// in front.
  links: z
    .array(z.string())
    .transform((links) => [
      ...new Set(
        links
          .map((link) => link.trim())
          .filter(Boolean)
          .map((link) => (/^https?:\/\//i.test(link) ? link : `https://${link}`)),
      ),
    ])
    .pipe(
      z
        .array(
          z
            .string()
            .max(300, 'linkHttp')
            .regex(/^https?:\/\/[^\s/.]+\.\S+$/i, 'linkHttp'),
        )
        .max(5, 'linksMax'),
    ),
  avatarUrl: z
    .string()
    .trim()
    .refine((value) => value === '' || /^https?:\/\/\S+$/.test(value), 'avatarLink')
    .transform((value) => value || null),
});

export type ProfileInput = z.input<typeof ProfileInput>;

export async function updateProfile(
  input: ProfileInput,
): Promise<ActionResult<{ handle: string }>> {
  const parsed = ProfileInput.safeParse(input);
  if (!parsed.success) return await failIssue(parsed.error.issues);
  const { supabase, userId } = await signedInClient();
  if (!userId) return fail('signIn');
  const p = parsed.data;
  const { error } = await supabase
    .from('profiles')
    .update({
      handle: p.handle,
      display_name: p.displayName,
      bio: p.bio,
      links: p.links,
      avatar_url: p.avatarUrl,
    })
    .eq('id', userId);
  if (error) return failHandle(error, 'profileFailed');
  return { ok: true, handle: p.handle };
}

/**
 * On/off settings, saved the moment they're switched. Most are profile columns; reading
 * preferences live in the private account settings (nobody else needs to know them).
 */
const OPTION_COLUMNS = {
  allowComments: 'allow_comments',
  allowReactions: 'allow_reactions',
  showAuthor: 'show_author',
  showSections: 'show_sections',
  notifyNewPosts: 'notify_new_posts',
  searchable: 'searchable',
  showFollows: 'show_follows',
} as const;
const ACCOUNT_OPTION_COLUMNS = {
  showRecommendations: 'show_recommendations',
} as const;

export type ProfileOption = keyof typeof OPTION_COLUMNS | keyof typeof ACCOUNT_OPTION_COLUMNS;

export async function updateOption(option: ProfileOption, value: boolean): Promise<ActionResult> {
  const parsed = z
    .object({
      option: z.enum([...Object.keys(OPTION_COLUMNS), ...Object.keys(ACCOUNT_OPTION_COLUMNS)] as [
        ProfileOption,
      ]),
      value: z.boolean(),
    })
    .safeParse({ option, value });
  if (!parsed.success) return await fail('invalid');
  const { supabase, userId } = await signedInClient();
  if (!userId) return await fail('signIn');
  const key = parsed.data.option;
  const { error } =
    key in ACCOUNT_OPTION_COLUMNS
      ? await supabase
          .from('account_settings')
          .update({
            [ACCOUNT_OPTION_COLUMNS[key as keyof typeof ACCOUNT_OPTION_COLUMNS]]: parsed.data.value,
          } as Partial<
            Record<(typeof ACCOUNT_OPTION_COLUMNS)[keyof typeof ACCOUNT_OPTION_COLUMNS], boolean>
          >)
          .eq('user_id', userId)
      : await supabase
          .from('profiles')
          .update({
            [OPTION_COLUMNS[key as keyof typeof OPTION_COLUMNS]]: parsed.data.value,
          } as Partial<Record<(typeof OPTION_COLUMNS)[keyof typeof OPTION_COLUMNS], boolean>>)
          .eq('id', userId);
  return error ? await fail('saveFailed') : { ok: true };
}

const slugify = (title: string) =>
  title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Mark}+/gu, '')
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

export async function addSection(title: string): Promise<ActionResult<{ id: string }>> {
  const clean = title.trim();
  if (!clean || clean.length > 60) return fail('sectionName');
  const { supabase, userId } = await signedInClient();
  if (!userId) return fail('signIn');
  const slug = slugify(clean) || `section-${Date.now().toString(36)}`;
  const { data, error } = await supabase
    .from('sections')
    .insert({
      owner_id: userId,
      title: clean,
      slug,
      position: await nextPosition(supabase, 'sections', userId),
    })
    .select('id')
    .single();
  if (error || !data) {
    return fail(
      error?.message.includes('at most 10')
        ? 'sectionsMax'
        : error?.code === '23505'
          ? 'sectionExists'
          : 'sectionAddFailed',
    );
  }
  return { ok: true, id: data.id };
}

/** Who sees a section: everyone, or the writer's friends. */
export async function setSectionAudience(
  id: string,
  audience: 'public' | 'friends',
): Promise<ActionResult> {
  const { supabase, userId } = await signedInClient();
  if (!userId) return fail('signIn');
  const { count } = await supabase
    .from('sections')
    .update({ audience }, { count: 'exact' })
    .eq('id', id)
    .eq('owner_id', userId);
  return count ? { ok: true } : await fail('saveThatFailed');
}

export async function removeSection(id: string): Promise<ActionResult> {
  const { supabase, userId } = await signedInClient();
  if (!userId) return fail('signIn');
  const { count } = await supabase
    .from('sections')
    .delete({ count: 'exact' })
    .eq('id', id)
    .eq('owner_id', userId);
  return count ? { ok: true } : await fail('sectionRemoveFailed');
}
