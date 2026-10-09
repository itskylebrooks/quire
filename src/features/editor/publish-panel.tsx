'use client';

import { ArrowUp, ImageUp, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useState, useTransition } from 'react';

import { SLUG_PATTERN } from '@features/posts/schema';
import type { PostStatus, PublishSettings, Section } from '@features/posts/types';
import { MAX_POST_TOPICS, type Topic, useTopicName } from '@features/topics/types';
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
    <Modal open={open} onClose={props.onClose} labelledBy={titleId} className="max-w-[760px]">
      <PublishForm {...props} titleId={titleId} />
    </Modal>
  );
}

/** The form itself; mounted fresh each time the dialog opens. */
function PublishForm(props: Omit<Props, 'open'> & { titleId: string }) {
  const { postId, currentStatus, initial, defaultSlug, handle, onClose, onDone, titleId } = props;
  const t = useTranslations('Publish');
  const topicName = useTopicName();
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

  return (
    <div
      className="relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-line bg-canvas shadow-2xl sm:flex-row"
      onKeyDown={(event) => {
        // Cmd/Ctrl+Enter confirms, from any field in the panel.
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
          event.preventDefault();
          if (canSubmit) submit();
        }
      }}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label={t('close')}
        className="absolute right-3 top-3 rounded-md p-1.5 text-muted hover:bg-line/50 hover:text-ink"
      >
        <X size={18} />
      </button>
      <div className="flex-1 space-y-8 overflow-y-auto p-6">
        <h2 id={titleId} className="text-sm font-medium text-muted">
          {t('title')}
        </h2>

        {notOutYet && (
          <Group title={t('when')}>
            {WHEN.map((value) => (
              <label key={value} className="flex cursor-pointer gap-3 py-1.5">
                <input
                  type="radio"
                  name="visibility"
                  checked={s.status === value}
                  onChange={() => {
                    set('status', value);
                    // The time input shows a default (an hour from now); store it so Schedule works.
                    if (value === 'scheduled' && !s.scheduledAt) {
                      set('scheduledAt', new Date(Date.now() + 3_600_000).toISOString());
                    }
                  }}
                  className="mt-1 accent-[rgb(var(--color-accent))]"
                />
                <span>
                  <span className="block text-sm">{t(`statuses.${value}.label`)}</span>
                  <span className="block text-xs text-muted">{t(`statuses.${value}.hint`)}</span>
                </span>
              </label>
            ))}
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
                className="ml-7 mt-1 rounded-lg border border-line bg-transparent px-3 py-1.5 text-sm"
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

        <Group title={t('topics')}>
          <p className="-mt-1 text-sm text-muted">{t('topicsHint', { count: MAX_POST_TOPICS })}</p>
          <div className="flex flex-wrap gap-2">
            {props.topics.map((topic) => {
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

        <Group title={t('sections')}>
          <div className="flex flex-wrap gap-2">
            {sections.map((section) => {
              const on = s.sectionIds.includes(section.id);
              return (
                <button
                  key={section.id}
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
                  className={`rounded-full border px-3 py-1 text-sm ${on ? 'border-accent text-accent' : 'border-line text-muted hover:text-ink'}`}
                >
                  {section.title}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <input
              value={newSection}
              onChange={(event) => setNewSection(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && createSection()}
              placeholder={t('newSection')}
              aria-label={t('newSectionLabel')}
              maxLength={60}
              className="flex-1 rounded-lg border border-line bg-transparent px-3 py-1.5 text-sm outline-none focus:border-accent"
            />
            <button
              type="button"
              onClick={createSection}
              disabled={!newSection.trim() || pending}
              className="rounded-lg border border-line px-3 text-sm disabled:opacity-40"
            >
              {t('create')}
            </button>
          </div>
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
          <Toggle
            checked={s.commentsEnabled}
            onChange={(v) => set('commentsEnabled', v)}
            label={t('allowComments')}
          />
          <Toggle
            checked={s.reactionsEnabled}
            onChange={(v) => set('reactionsEnabled', v)}
            label={t('allowReactions')}
          />
        </Group>
      </div>

      <div className="flex shrink-0 flex-col items-center justify-center gap-3 border-t border-line p-6 sm:w-[200px] sm:border-l sm:border-t-0">
        <button
          type="button"
          onClick={submit}
          disabled={!canSubmit}
          aria-label={submitLabel}
          title={`${submitLabel} (⌘↵)`}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white disabled:opacity-50"
        >
          <ArrowUp size={24} />
        </button>
        <span className="text-sm font-medium text-accent">
          {pending ? t('saving') : submitLabel}
        </span>
        {error && <p className="text-center text-sm text-red-500">{error}</p>}
      </div>
    </div>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xl font-bold">{title}</h3>
      {hint && <p className="text-xs text-muted">{hint}</p>}
      {children}
    </section>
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
