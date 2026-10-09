'use client';

import { ArrowUp, Check, Globe, ImageUp, MessageSquare, Smile, Users, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useState, useTransition } from 'react';

import { SLUG_PATTERN } from '@features/posts/schema';
import type { PostStatus, PublishSettings, Section } from '@features/posts/types';
import { MAX_POST_TOPICS, sortTopics, type Topic, useTopicName } from '@features/topics/types';
import { addSection } from '@features/settings/actions';
import { pickImageFile, uploadImage } from '@shared/lib/upload-image';
import { Modal } from '@shared/ui/modal';

import { checkSlug, publishPost, unschedulePost } from './actions';

type Props = {
  open: boolean;
  postId: string;
  currentStatus: PostStatus;
  initial: PublishSettings;
  defaultSlug: string;
  handle: string;
  sections: Section[];
  topics: Topic[];
  /** Whether the feed and social previews are worth setting (not for photo or short posts). */
  previews: boolean;
  onClose: () => void;
  onDone: (result: {
    status: PostStatus;
    url: string | null;
    version: string;
    settings: PublishSettings;
  }) => void;
};

/** Publishing publishes: now, or at a set time. Until then a post is simply a draft. */
const WHEN: Array<PublishSettings['status']> = ['published', 'scheduled'];

const PIN_COLORS = ['#1c4e9e', '#2f7d6d', '#b0552c', '#b8922a', '#a33a6b'];

/** "2026-10-07T09:30" for a datetime-local input, in local time. */
const toLocalInput = (iso: string | null) => {
  const date = iso ? new Date(iso) : new Date(Date.now() + 3_600_000);
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 16);
};

/** Post settings for publishing, as a modal dialog. */
export function PublishPanel({ open, ...props }: Props) {
  const titleId = useId();
  return (
    <Modal open={open} onClose={props.onClose} labelledBy={titleId} className="max-w-[560px]">
      <PublishForm {...props} titleId={titleId} />
    </Modal>
  );
}

/** The form itself; mounted fresh each time the dialog opens. */
function PublishForm(props: Omit<Props, 'open'> & { titleId: string }) {
  const {
    postId,
    currentStatus,
    initial,
    defaultSlug,
    handle,
    previews,
    onClose,
    onDone,
    titleId,
  } = props;
  const t = useTranslations('Publish');
  const tFriends = useTranslations('Friends');
  const topicName = useTopicName();
  const locale = useLocale();
  const [topics] = useState(() => sortTopics(props.topics, topicName, locale));
  const [s, setS] = useState<PublishSettings>(initial);
  // A post that's out stays out (Update changes it); only one not out yet picks a time.
  const notOutYet = currentStatus !== 'published';
  const [sections, setSections] = useState(props.sections);
  const [newSection, setNewSection] = useState('');
  const [slugState, setSlugState] = useState<'ok' | 'taken' | 'invalid' | 'checking'>('ok');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const set = <K extends keyof PublishSettings>(key: K, value: PublishSettings[K]) =>
    setS((current) => ({ ...current, [key]: value }));

  // Live slug check, debounced.
  useEffect(() => {
    if (!SLUG_PATTERN.test(s.slug)) {
      setSlugState('invalid');
      return;
    }
    if (s.slug === initial.slug) {
      setSlugState('ok');
      return;
    }
    setSlugState('checking');
    const timer = setTimeout(async () => {
      setSlugState((await checkSlug(s.slug, postId)) ? 'ok' : 'taken');
    }, 400);
    return () => clearTimeout(timer);
  }, [s.slug, initial.slug, postId]);

  const canSubmit =
    !pending && slugState !== 'taken' && slugState !== 'invalid' && slugState !== 'checking';

  const submit = () =>
    startTransition(async () => {
      setError(null);
      const result = await publishPost(postId, s);
      if (!result.ok) setError(result.error);
      else onDone({ status: s.status, url: result.url, version: result.version, settings: s });
    });

  // A scheduled post can go back to the drafts instead (the other settings stay as they were).
  const unschedule = () =>
    startTransition(async () => {
      setError(null);
      const result = await unschedulePost(postId);
      if (!result.ok) setError(result.error);
      else {
        onDone({
          status: 'draft',
          url: null,
          version: result.version,
          settings: {
            ...initial,
            status: 'published',
            scheduledAt: null,
            pinned: false,
            pinColor: null,
          },
        });
      }
    });

  const createSection = () =>
    startTransition(async () => {
      const title = newSection.trim();
      if (!title) return;
      const result = await addSection(title);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSections((list) => [...list, { id: result.id, slug: '', title }]);
      set('sectionIds', [...s.sectionIds, result.id]);
      setNewSection('');
    });

  const submitLabel =
    s.status === 'scheduled' ? t('schedule') : notOutYet ? t('publishNow') : t('update');

  const chooseWhen = (value: PublishSettings['status']) => {
    set('status', value);
    // The time input shows a default (an hour from now); store it so Schedule works.
    if (value === 'scheduled' && !s.scheduledAt) {
      set('scheduledAt', new Date(Date.now() + 3_600_000).toISOString());
    }
  };

  return (
    <div
      className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-line bg-canvas shadow-2xl"
      onKeyDown={(event) => {
        // Cmd/Ctrl+Enter confirms, from any field in the panel.
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
          event.preventDefault();
          if (canSubmit) submit();
        }
      }}
    >
      <div className="flex shrink-0 items-center justify-between border-b border-line py-2 pl-6 pr-3">
        <h2 id={titleId} className="text-[15px] font-semibold">
          {t('title')}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('close')}
          className="rounded-md p-1.5 text-muted hover:bg-line/50 hover:text-ink"
        >
          <X size={18} />
        </button>
      </div>

      <div className="flex-1 space-y-7 overflow-y-auto px-6 py-5">
        <Group title={tFriends('audience')}>
          <div
            role="radiogroup"
            aria-label={tFriends('audience')}
            className="grid grid-cols-2 gap-2"
          >
            <Choice
              selected={s.audience === 'public'}
              onSelect={() => set('audience', 'public')}
              icon={<Globe size={15} aria-hidden />}
              label={tFriends('public')}
              hint={tFriends('publicHint')}
            />
            <Choice
              selected={s.audience === 'friends'}
              onSelect={() => set('audience', 'friends')}
              icon={<Users size={15} aria-hidden />}
              label={tFriends('friends')}
              hint={tFriends('friendsHint')}
            />
          </div>
        </Group>

        {notOutYet && (
          <Group title={t('when')}>
            <div role="radiogroup" aria-label={t('when')} className="grid grid-cols-2 gap-2">
              {WHEN.map((value) => (
                <Choice
                  key={value}
                  selected={s.status === value}
                  onSelect={() => chooseWhen(value)}
                  label={t(`statuses.${value}.label`)}
                  hint={t(`statuses.${value}.hint`)}
                />
              ))}
            </div>
            {s.status === 'scheduled' && (
              <input
                type="datetime-local"
                value={toLocalInput(s.scheduledAt)}
                onChange={(event) =>
                  set(
                    'scheduledAt',
                    event.target.value ? new Date(event.target.value).toISOString() : null,
                  )
                }
                aria-label={t('publishAt')}
                className="w-full rounded-lg border border-line bg-transparent px-3 py-2 text-sm"
              />
            )}
            {currentStatus === 'scheduled' && (
              <button
                type="button"
                onClick={unschedule}
                disabled={pending}
                className="text-sm text-muted underline-offset-2 hover:text-ink hover:underline disabled:opacity-50"
              >
                {t('unschedule')}
              </button>
            )}
          </Group>
        )}

        <Group title={t('link')}>
          <p className="text-xs text-muted">quire.blog/@{handle}/</p>
          <div className="flex items-center gap-2">
            <input
              value={s.slug}
              onChange={(event) => set('slug', event.target.value.trim())}
              aria-label={t('postLink')}
              aria-invalid={slugState === 'taken' || slugState === 'invalid'}
              className="flex-1 rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
            />
            {s.slug !== defaultSlug && (
              <button
                type="button"
                onClick={() => set('slug', defaultSlug)}
                className="text-xs text-muted hover:text-ink"
              >
                {t('useDefault')}
              </button>
            )}
          </div>
          <p className="text-xs text-muted" role="status">
            {slugState === 'taken' && <span className="text-red-500">{t('slugTaken')}</span>}
            {slugState === 'invalid' && <span className="text-red-500">{t('slugInvalid')}</span>}
            {slugState === 'checking' && t('checking')}
            {slugState === 'ok' && s.slug !== initial.slug && currentStatus !== 'draft' && (
              <span>{t('slugChanged')}</span>
            )}
          </p>
        </Group>

        {/* A photo post or a short post is shown whole: its card and link preview need no setup. */}
        {previews && (
          <>
            <Group title={t('feedPreview')} hint={t('feedPreviewHint')}>
              <ImageField
                value={s.previewImageUrl}
                onChange={(url) => set('previewImageUrl', url)}
                onError={setError}
                kind="card"
              />
              <textarea
                value={s.previewDescription ?? ''}
                onChange={(event) => set('previewDescription', event.target.value)}
                placeholder={t('cardDescription')}
                aria-label={t('cardDescriptionLabel')}
                rows={2}
                maxLength={300}
                className="w-full resize-none rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
              />
            </Group>

            <Group title={t('socialPreview')} hint={t('socialPreviewHint')}>
              <ImageField
                value={s.socialImageUrl}
                onChange={(url) => set('socialImageUrl', url)}
                onError={setError}
                kind="share"
              />
              <input
                value={s.socialTitle ?? ''}
                onChange={(event) => set('socialTitle', event.target.value)}
                placeholder={t('shareTitle')}
                aria-label={t('shareTitleLabel')}
                maxLength={200}
                className="w-full rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
              />
              <input
                value={s.socialDescription ?? ''}
                onChange={(event) => set('socialDescription', event.target.value)}
                placeholder={t('shareDescription')}
                aria-label={t('shareDescriptionLabel')}
                maxLength={300}
                className="w-full rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
              />
            </Group>
          </>
        )}

        <Group title={t('topics')}>
          <p className="-mt-1 text-sm text-muted">{t('topicsHint', { count: MAX_POST_TOPICS })}</p>
          <div className="flex flex-wrap gap-2">
            {topics.map((topic) => {
              const on = s.topics.includes(topic.slug);
              const full = !on && s.topics.length >= MAX_POST_TOPICS;
              return (
                <button
                  key={topic.slug}
                  type="button"
                  aria-pressed={on}
                  disabled={full}
                  onClick={() =>
                    set(
                      'topics',
                      on
                        ? s.topics.filter((slug) => slug !== topic.slug)
                        : [...s.topics, topic.slug],
                    )
                  }
                  className={`rounded-full border px-3 py-1 text-sm disabled:opacity-40 ${on ? 'border-accent text-accent' : 'border-line text-muted hover:text-ink'}`}
                >
                  {topicName(topic)}
                </button>
              );
            })}
          </div>
        </Group>

        {/* Sections are the blog's own shelves: a list, unlike the topics' pills. */}
        <Group title={t('sections')}>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
            {sections.map((section) => {
              const on = s.sectionIds.includes(section.id);
              return (
                <li key={section.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      set(
                        'sectionIds',
                        on
                          ? s.sectionIds.filter((id) => id !== section.id)
                          : [...s.sectionIds, section.id],
                      )
                    }
                    className={`flex w-full items-center justify-between px-4 py-2.5 text-left text-sm transition-colors hover:bg-line/30 ${on ? 'text-ink' : 'text-muted'}`}
                  >
                    {section.title}
                    {on && <Check size={16} className="text-accent" aria-hidden />}
                  </button>
                </li>
              );
            })}
            <li className="flex items-center gap-2 py-1.5 pl-4 pr-1.5">
              <input
                value={newSection}
                onChange={(event) => setNewSection(event.target.value)}
                onKeyDown={(event) => event.key === 'Enter' && createSection()}
                placeholder={t('newSection')}
                aria-label={t('newSectionLabel')}
                maxLength={60}
                className="min-w-0 flex-1 bg-transparent py-1 text-sm outline-none placeholder:text-muted"
              />
              <button
                type="button"
                onClick={createSection}
                disabled={!newSection.trim() || pending}
                className="rounded-lg px-3 py-1 text-sm text-accent hover:bg-line/40 disabled:text-muted disabled:opacity-50"
              >
                {t('create')}
              </button>
            </li>
          </ul>
        </Group>

        <Group title={t('pin')}>
          <Toggle
            checked={s.pinned}
            onChange={(value) => set('pinned', value)}
            label={t('pinLabel')}
          />
          <p className="pl-12 text-xs text-muted">{t('pinHint')}</p>
          {s.pinned && (
            <div className="flex gap-2 pl-12" role="radiogroup" aria-label={t('pinColor')}>
              {[null, ...PIN_COLORS].map((color) => (
                <button
                  key={color ?? 'none'}
                  type="button"
                  role="radio"
                  aria-checked={s.pinColor === color}
                  aria-label={color ?? t('noColor')}
                  onClick={() => set('pinColor', color)}
                  className={`h-6 w-6 rounded-full border-2 ${s.pinColor === color ? 'border-ink' : 'border-transparent'}`}
                  style={{
                    background: color ?? 'transparent',
                    boxShadow: color ? undefined : 'inset 0 0 0 1px rgb(var(--color-line))',
                  }}
                />
              ))}
            </div>
          )}
        </Group>

        <Group title={t('community')}>
          <div className="grid grid-cols-2 gap-2">
            <Choice
              role="switch"
              selected={s.commentsEnabled}
              onSelect={() => set('commentsEnabled', !s.commentsEnabled)}
              icon={<MessageSquare size={15} aria-hidden />}
              label={t('allowComments')}
            />
            <Choice
              role="switch"
              selected={s.reactionsEnabled}
              onSelect={() => set('reactionsEnabled', !s.reactionsEnabled)}
              icon={<Smile size={15} aria-hidden />}
              label={t('allowReactions')}
            />
          </div>
        </Group>
      </div>

      <div className="flex shrink-0 items-center gap-3 border-t border-line px-6 py-3">
        {error && (
          <p role="alert" className="min-w-0 flex-1 text-sm text-red-500">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={!canSubmit}
          title={`${submitLabel} (⌘↵)`}
          className="ml-auto flex shrink-0 items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {pending ? t('saving') : submitLabel}
          <ArrowUp size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-[15px] font-semibold">{title}</h3>
      {hint && <p className="-mt-1.5 text-xs text-muted">{hint}</p>}
      {children}
    </section>
  );
}

/** One of two side by side: a choice (radio) or an on/off setting (switch). */
function Choice({
  selected,
  onSelect,
  label,
  hint,
  icon,
  role = 'radio',
}: {
  selected: boolean;
  onSelect: () => void;
  label: string;
  hint?: string;
  icon?: ReactNode;
  role?: 'radio' | 'switch';
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      onClick={onSelect}
      className={`relative flex flex-col items-start gap-0.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
        selected ? 'border-accent bg-accent/5' : 'border-line hover:border-ink/40'
      }`}
    >
      <span
        className={`flex items-center gap-2 pr-5 text-sm font-medium ${selected ? 'text-ink' : 'text-muted'}`}
      >
        {icon}
        {label}
      </span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
      {selected && <Check size={15} aria-hidden className="absolute right-3 top-3 text-accent" />}
    </button>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 py-1 text-sm">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition ${checked ? 'bg-accent' : 'bg-line'}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${checked ? 'left-[18px]' : 'left-0.5'}`}
        />
      </button>
      {label}
    </label>
  );
}

function ImageField({
  value,
  onChange,
  onError,
  kind,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  onError: (message: string) => void;
  kind: 'card' | 'share';
}) {
  const t = useTranslations('Publish');
  const tErr = useTranslations('Errors');
  const label = t(`images.${kind}.name`);
  const [uploading, setUploading] = useState(false);
  const upload = async () => {
    const file = await pickImageFile();
    if (!file) return;
    setUploading(true);
    const result = await uploadImage(file, { sizes: false });
    setUploading(false);
    if ('error' in result) onError(tErr(result.error));
    else onChange(result.url);
  };
  return value ? (
    <div className="relative">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={value} alt={label} className="max-h-48 w-full rounded-xl object-cover" />
      <button
        type="button"
        onClick={() => onChange(null)}
        aria-label={t(`images.${kind}.remove`)}
        className="absolute right-2 top-2 rounded-md bg-black/60 p-1 text-white"
      >
        <X size={16} />
      </button>
    </div>
  ) : (
    <button
      type="button"
      onClick={upload}
      disabled={uploading}
      className="flex h-24 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-line text-sm text-muted hover:text-ink"
    >
      <ImageUp size={18} aria-hidden /> {uploading ? t('uploading') : t(`images.${kind}.upload`)}
    </button>
  );
}
