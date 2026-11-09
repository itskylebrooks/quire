'use client';

import {
  ArrowUp,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Globe,
  ImageUp,
  Lock,
  MessageSquare,
  Smile,
  Users,
  X,
} from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useId, useRef, useState, useTransition } from 'react';

import { SLUG_PATTERN } from '@features/posts/schema';
import type { PostStatus, PublishSettings, Section } from '@features/posts/types';
import { MAX_POST_TOPICS, sortTopics, type Topic, useTopicName } from '@features/topics/types';
import { useFeature } from '@shared/ui/features';
import { addSection } from '@features/settings/actions';
import { pickImageFile, uploadImage } from '@shared/lib/upload-image';
import { Modal } from '@shared/ui/modal';
import { OnOff } from '@shared/ui/on-off';
import { usePresence } from '@shared/ui/use-presence';

import { checkSlug, publishPost, unschedulePost } from './actions';
import { type PostKind, lastAudience, rememberAudience } from './last-audience';
import { MAX_ALT, type Photo, copyOf } from './photo-doc';

type Props = {
  open: boolean;
  postId: string;
  currentStatus: PostStatus;
  initial: PublishSettings;
  defaultSlug: string;
  handle: string;
  sections: Section[];
  topics: Topic[];
  /**
   * A long essay: it gets its own link, feed and social previews to set. Photo posts and short
   * ones are shown whole, so they keep the link they were given and need no previews.
   */
  longPost: boolean;
  /** A photo post's photos, for their alt text (the last group, folded away). */
  photos?: Photo[];
  /** A photo's alt text changed. */
  onAlt?: (key: string, alt: string) => void;
  /** Stores the editor's latest (the alt text) before publishing; false if it couldn't. */
  flush?: () => Promise<boolean>;
  /**
   * Set for a draft: it starts on the audience the last post of its kind went out to, and
   * publishing it remembers its own. A post that's out (or scheduled) already has its audience.
   */
  remember?: PostKind;
  onClose: () => void;
  onDone: (result: {
    status: PostStatus;
    url: string | null;
    version: string;
    settings: PublishSettings;
  }) => void;
};

const PIN_COLORS = ['#6e2a33', '#2f7d6d', '#b0552c', '#b8922a', '#a33a6b'];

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
    longPost,
    photos = [],
    onAlt,
    flush,
    remember,
    onClose,
    onDone,
    titleId,
  } = props;
  const t = useTranslations('Publish');
  const tPhoto = useTranslations('PhotoPost');
  const tEditor = useTranslations('Editor');
  const tFriends = useTranslations('Friends');
  const topicName = useTopicName();
  const showTopics = useFeature('topics');
  const locale = useLocale();
  const [topics] = useState(() => sortTopics(props.topics, topicName, locale));
  // The form mounts when the dialog opens, in the browser, so storage can be read right here.
  const [s, setS] = useState<PublishSettings>(() => {
    const audience = remember && lastAudience(remember);
    return audience ? { ...initial, audience } : initial;
  });
  // A post that's out stays out (Update changes it); only one not out yet picks a time.
  const notOutYet = currentStatus !== 'published';
  const [sections, setSections] = useState(props.sections);
  const [newSection, setNewSection] = useState('');
  const [slugState, setSlugState] = useState<'ok' | 'taken' | 'invalid' | 'checking'>('ok');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [alts, setAlts] = useState(() => new Map(photos.map((photo) => [photo.key, photo.alt])));
  const [altsOpen, setAltsOpen] = useState(false);
  const altsRef = useRef<HTMLElement>(null);
  // Opened at the panel's foot, the photos would land out of sight: bring them up.
  useEffect(() => {
    if (altsOpen) altsRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [altsOpen]);
  // Alt text lives in the post itself, so a change has to be stored before publishing it.
  const altsChanged = useRef(false);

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
    let current = true;
    const timer = setTimeout(() => {
      checkSlug(s.slug, postId)
        // A check that couldn't run (offline, a server error) doesn't hold publishing up: the
        // server checks again on publish and says if the slug is taken.
        .then((free) => current && setSlugState(free ? 'ok' : 'taken'))
        .catch(() => current && setSlugState('ok'));
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [s.slug, initial.slug, postId]);

  const canSubmit =
    !pending && slugState !== 'taken' && slugState !== 'invalid' && slugState !== 'checking';

  const submit = () =>
    startTransition(async () => {
      setError(null);
      if (altsChanged.current && flush && !(await flush())) {
        setError(tEditor('notSaved'));
        return;
      }
      const result = await publishPost(postId, s);
      if (!result.ok) setError(result.error);
      else {
        // Only what went out counts: trying Friends and closing the panel changes nothing.
        if (remember) rememberAudience(remember, s.audience);
        onDone({ status: s.status, url: result.url, version: result.version, settings: s });
      }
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
      setSections((list) => [...list, { id: result.id, slug: '', title, audience: 'public' }]);
      set('sectionIds', [...s.sectionIds, result.id]);
      setNewSection('');
    });

  const submitLabel =
    s.status === 'scheduled' ? t('schedule') : notOutYet ? t('publishNow') : t('update');

  // Publishing publishes: now, or at a set time. Until then a post is simply a draft.
  const scheduling = notOutYet && s.status === 'scheduled';
  const chooseWhen = (value: PublishSettings['status']) => {
    set('status', value);
    // The time input shows a default (an hour from now); store it so Schedule works.
    if (value === 'scheduled' && !s.scheduledAt) {
      set('scheduledAt', new Date(Date.now() + 3_600_000).toISOString());
    }
  };

  return (
    <div
      className="relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-line bg-canvas shadow-2xl"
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

        {/* A short post or a photo post keeps the link it was given: one thing fewer to decide. */}
        {longPost && (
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
              {slugState === 'taken' && (
                <span className="text-danger error-mark">{t('slugTaken')}</span>
              )}
              {slugState === 'invalid' && (
                <span className="text-danger error-mark">{t('slugInvalid')}</span>
              )}
              {slugState === 'checking' && t('checking')}
              {slugState === 'ok' && s.slug !== initial.slug && currentStatus !== 'draft' && (
                <span>{t('slugChanged')}</span>
              )}
            </p>
          </Group>
        )}

        {/* A photo post or a short post is shown whole: its card and link preview need no setup. */}
        {longPost && (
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

        {/* Hidden with the Topics feature; a post's topics stay as they were. */}
        {showTopics && (
          <Group title={t('topics')}>
            <p className="-mt-1 text-sm text-muted">
              {t('topicsHint', { count: MAX_POST_TOPICS })}
            </p>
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
        )}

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
                    <span className="inline-flex items-center gap-1.5">
                      {section.title}
                      {section.audience === 'friends' && (
                        <Lock size={12} aria-label={t('friendsSection')} className="shrink-0" />
                      )}
                    </span>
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

        {/* One setting, so no heading over it to say "Pin" twice. */}
        <Group>
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[15px] font-semibold">{t('pinLabel')}</p>
              <p className="text-xs text-muted">{t('pinHint')}</p>
            </div>
            <OnOff
              checked={s.pinned}
              onChange={(value) => set('pinned', value)}
              label={t('pinLabel')}
            />
          </div>
          {s.pinned && (
            <div className="flex gap-2" role="radiogroup" aria-label={t('pinColor')}>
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

        {/* Alt text, last and folded away: for the few who write it, out of everyone else's way.
            Without it a photo is passed over, and a screen reader goes on to the description. */}
        {photos.length > 0 && (
          <section ref={altsRef}>
            <button
              type="button"
              aria-expanded={altsOpen}
              onClick={() => setAltsOpen((open) => !open)}
              className="flex w-full items-center justify-between text-left text-[15px] font-semibold"
            >
              {t('altText')}
              <ChevronDown
                size={16}
                aria-hidden
                className={`text-muted transition-transform ${altsOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {altsOpen && (
              <div className="motion-reveal mt-2.5 space-y-2.5">
                <p className="text-xs text-muted">{t('altTextHint')}</p>
                {photos.map((photo, i) => (
                  <div key={photo.key} className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element -- uploads live on Supabase Storage */}
                    <img
                      src={copyOf(photo, 640)}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-lg object-cover"
                    />
                    <input
                      value={alts.get(photo.key) ?? ''}
                      maxLength={MAX_ALT}
                      onChange={(event) => {
                        const alt = event.target.value;
                        setAlts((map) => new Map(map).set(photo.key, alt));
                        altsChanged.current = true;
                        onAlt?.(photo.key, alt);
                      }}
                      placeholder={tPhoto('altPlaceholder')}
                      aria-label={tPhoto('altLabel', { number: i + 1 })}
                      className="min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent"
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* When it goes out, at the bottom beside the button: Schedule on the left (a picker rises
          from it, so the panel keeps its shape), Publish now on the right. */}
      <div className="shrink-0 space-y-3 border-t border-line px-6 py-3">
        {error && (
          <p role="alert" className="text-sm text-danger error-mark">
            {error}
          </p>
        )}
        <div className="flex items-center gap-3">
          {notOutYet && (
            <WhenPicker
              scheduledAt={scheduling ? s.scheduledAt : null}
              onSchedule={(at) =>
                setS((current) => ({ ...current, status: 'scheduled', scheduledAt: at }))
              }
              onNow={() => chooseWhen('published')}
              onUnschedule={currentStatus === 'scheduled' ? unschedule : null}
              pending={pending}
            />
          )}
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit}
            title={`${submitLabel} (⌘↵)`}
            className="ml-auto flex shrink-0 items-center gap-2 rounded-full bg-accent-fill px-5 py-2.5 text-sm font-medium text-on-accent disabled:opacity-50"
          >
            {pending ? t('saving') : submitLabel}
            <ArrowUp size={16} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

/** Today (or a later day) at a given hour, local time. */
function at(daysAhead: number, hour: number): Date {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  date.setHours(hour, 0, 0, 0);
  return date;
}

/** The quick choices: this evening (while it's still afternoon), tomorrow and Monday morning. */
function quickTimes(): Array<{
  key: 'thisEvening' | 'tomorrowMorning' | 'mondayMorning';
  when: Date;
}> {
  const now = new Date();
  const toMonday = (8 - now.getDay()) % 7 || 7;
  return [
    ...(now.getHours() < 18 ? [{ key: 'thisEvening' as const, when: at(0, 19) }] : []),
    { key: 'tomorrowMorning' as const, when: at(1, 9) },
    ...(toMonday > 1 ? [{ key: 'mondayMorning' as const, when: at(toMonday, 9) }] : []),
  ];
}

/** Midnight of a day, local time. */
const dayOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
/** A day at a time of day, local time. */
const atTime = (day: Date, hour: number, minute: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute);
/** What to start from without a time yet: an hour from now, on the next quarter hour. */
const soon = () => {
  const date = new Date(Date.now() + 3_600_000);
  date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15, 0, 0);
  return date;
};

/**
 * Schedule: a sheet rising from the bottom of the post settings (which blur behind it), with a
 * few likely times, then any day on Quire's own calendar and a time. Once a time is set the
 * button shows it (press it to change), and the main button turns into Schedule. Escape or a
 * press outside closes the sheet, not the panel.
 */
function WhenPicker({
  scheduledAt,
  onSchedule,
  onNow,
  onUnschedule,
  pending,
}: {
  scheduledAt: string | null;
  onSchedule: (at: string) => void;
  onNow: () => void;
  /** Back to drafts, for a post that's already scheduled. */
  onUnschedule: (() => void) | null;
  pending: boolean;
}) {
  const t = useTranslations('Publish');
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const { mounted, state } = usePresence(open, 200);
  // The day and time being picked, before they're set.
  const [draft, setDraft] = useState(() => (scheduledAt ? new Date(scheduledAt) : soon()));
  const [month, setMonth] = useState(() => dayOf(draft));
  // In the writer's own time zone (the app formats in UTC elsewhere), like the times offered.
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const show = (date: Date | string) =>
    format.dateTime(new Date(date), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    });
  const showShort = (date: Date) =>
    format.dateTime(date, { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone });

  const openSheet = () => {
    const start = scheduledAt ? new Date(scheduledAt) : soon();
    setDraft(start);
    setMonth(new Date(start.getFullYear(), start.getMonth(), 1));
    setOpen(true);
  };
  const pick = (date: Date) => {
    onSchedule(date.toISOString());
    setOpen(false);
  };
  const today = dayOf(new Date());
  const firstOfMonth = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (firstOfMonth.getDay() + 6) % 7; // Weeks start on Monday.
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const canGoBack = firstOfMonth > today;
  const stepMonth = (by: number) =>
    setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const stepTime = (minutes: number) =>
    setDraft((now) => {
      const next = new Date(now.getTime() + minutes * 60_000);
      // Stay on the chosen day: the time wraps around midnight instead.
      return atTime(dayOf(now), next.getHours(), next.getMinutes());
    });
  const draftOk = draft.getTime() > Date.now() + 60_000;

  const item =
    'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-line/50';
  const round =
    'flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-line/50 hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent';

  return (
    <>
      <button
        type="button"
        onClick={openSheet}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={scheduledAt ? t('scheduledFor', { when: show(scheduledAt) }) : undefined}
        className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-medium transition-colors hover:bg-line/40 ${
          scheduledAt ? 'border-accent/50 text-accent' : 'border-line'
        }`}
      >
        <CalendarClock size={16} aria-hidden />
        {scheduledAt ? show(scheduledAt) : t('schedule')}
      </button>
      {mounted && (
        <div
          data-state={state}
          className="absolute inset-0 z-20 flex items-end justify-center rounded-2xl bg-canvas/40"
          style={{
            opacity: state === 'open' ? 1 : 0,
            transition: 'opacity 200ms ease-out',
            backdropFilter: 'blur(3px)',
            WebkitBackdropFilter: 'blur(3px)',
          }}
          onMouseDown={(event) => event.target === event.currentTarget && setOpen(false)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-label={t('whenQuestion')}
            data-state={state}
            className="motion-panel mb-3 max-h-[calc(100%-1.5rem)] w-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl border border-line bg-canvas p-2 shadow-2xl"
          >
            <p className="px-3 pb-1 pt-2 text-xs font-medium text-muted">{t('whenQuestion')}</p>
            {quickTimes().map(({ key, when }, i) => (
              <button
                key={key}
                type="button"
                onClick={() => pick(when)}
                className={item}
                autoFocus={i === 0}
              >
                <span className="truncate">{t(key)}</span>
                <span className="shrink-0 text-muted">{showShort(when)}</span>
              </button>
            ))}

            {/* Any day: Quire's own calendar, weeks from Monday; days gone by can't be picked. */}
            <div
              className="mt-1 border-t border-line px-3 pt-3"
              role="group"
              aria-label={t('publishAt')}
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">
                  {format.dateTime(firstOfMonth, { month: 'long', year: 'numeric', timeZone })}
                </p>
                <div className="flex">
                  <button
                    type="button"
                    onClick={() => stepMonth(-1)}
                    disabled={!canGoBack}
                    aria-label={t('previousMonth')}
                    className={round}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepMonth(1)}
                    aria-label={t('nextMonth')}
                    className={round}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-7 text-center text-[11px] text-muted">
                {Array.from({ length: 7 }, (_, i) => (
                  <span key={i} aria-hidden>
                    {format.dateTime(new Date(2024, 0, 1 + i), { weekday: 'narrow', timeZone })}
                  </span>
                ))}
              </div>
              <div className="mt-1 grid grid-cols-7 gap-y-0.5">
                {Array.from({ length: lead }, (_, i) => (
                  <span key={`lead-${i}`} />
                ))}
                {Array.from({ length: daysInMonth }, (_, i) => {
                  const day = new Date(month.getFullYear(), month.getMonth(), i + 1);
                  const chosen = day.getTime() === dayOf(draft).getTime();
                  const isToday = day.getTime() === today.getTime();
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={day < today}
                      aria-pressed={chosen}
                      aria-label={format.dateTime(day, { dateStyle: 'full', timeZone })}
                      onClick={() =>
                        setDraft((now) => atTime(day, now.getHours(), now.getMinutes()))
                      }
                      className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-sm tabular-nums transition-colors disabled:text-muted/40 ${
                        chosen
                          ? 'bg-accent-fill font-medium text-on-accent'
                          : isToday
                            ? 'text-accent hover:bg-line/50'
                            : 'hover:bg-line/50 disabled:hover:bg-transparent'
                      }`}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>

              {/* The time: an hour, or five minutes, at a time. */}
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-sm text-muted">{t('time')}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => stepTime(-60)}
                    aria-label={t('hourEarlier')}
                    className={round}
                  >
                    <ChevronsLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepTime(-5)}
                    aria-label={t('minutesEarlier')}
                    className={round}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="min-w-[5.5rem] text-center text-sm font-medium tabular-nums">
                    {format.dateTime(draft, { hour: '2-digit', minute: '2-digit', timeZone })}
                  </span>
                  <button
                    type="button"
                    onClick={() => stepTime(5)}
                    aria-label={t('minutesLater')}
                    className={round}
                  >
                    <ChevronRight size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepTime(60)}
                    aria-label={t('hourLater')}
                    className={round}
                  >
                    <ChevronsRight size={16} />
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-2 border-t border-line px-1 pt-2">
              {scheduledAt && (
                <button
                  type="button"
                  onClick={() => {
                    onNow();
                    setOpen(false);
                  }}
                  className="rounded-lg px-2 py-1.5 text-sm text-muted transition-colors hover:bg-line/50 hover:text-ink"
                >
                  {t('publishNowInstead')}
                </button>
              )}
              {onUnschedule && (
                <button
                  type="button"
                  onClick={onUnschedule}
                  disabled={pending}
                  className="rounded-lg px-2 py-1.5 text-sm text-muted transition-colors hover:bg-line/50 hover:text-ink disabled:opacity-50"
                >
                  {t('unschedule')}
                </button>
              )}
              <button
                type="button"
                onClick={() => pick(draft)}
                disabled={!draftOk}
                className="ml-auto rounded-full bg-accent-fill px-4 py-2 text-sm font-medium text-on-accent disabled:opacity-50"
              >
                {t('setTime', { when: show(draft) })}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Group({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      {title && <h3 className="text-[15px] font-semibold">{title}</h3>}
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
        selected ? 'border-accent bg-accent-soft' : 'border-line hover:border-ink/40'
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
