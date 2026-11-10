'use client';

import { ImageUp, Lock, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { type ReactNode, useLayoutEffect, useRef, useState, useTransition } from 'react';

import type { Section } from '@features/posts/types';
import { shortAddress } from '@shared/lib/short-address';
import { pickImageFile, prepareImage, uploadImage } from '@shared/lib/upload-image';
import { OnOff } from '@shared/ui/on-off';

import {
  type MentionsFrom,
  type ProfileInput,
  type ProfileOption,
  addLink,
  addSection,
  removeLink,
  removeSection,
  setSectionAudience,
  updateMentionsFrom,
  updateOption,
  updateProfile,
} from './actions';
import { AvatarCropper } from './avatar-cropper';

const inputClass =
  'w-full rounded-lg border border-line bg-transparent px-3 py-2 text-sm outline-none focus:border-accent';

/** A field drawn as a line, no box: the Profile form's style. */
const lineClass =
  'w-full border-b border-line bg-transparent py-2 outline-none transition-colors placeholder:text-muted focus:border-accent';

function Line({
  label,
  aside,
  children,
}: {
  label: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-3 text-xs text-muted">
        <span>{label}</span>
        {aside}
      </span>
      {children}
    </label>
  );
}

/**
 * An on/off setting as a row: what it is (and what it means) on the left, On | Off on the right.
 * It saves as soon as it's switched, and switches back if that fails. Rows sit in a SettingsCard.
 */
export function OptionSwitch({
  option,
  initial,
  label,
  hint,
}: {
  option: ProfileOption;
  initial: boolean;
  label: string;
  hint?: string;
}) {
  const router = useRouter();
  const [checked, setChecked] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const change = (value: boolean) => {
    setChecked(value);
    setError(null);
    startTransition(async () => {
      const result = await updateOption(option, value);
      if (result.ok) router.refresh();
      else {
        setChecked(!value);
        setError(result.error);
      }
    });
  };
  return (
    <div className="py-3">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium">{label}</p>
          {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
        </div>
        <OnOff checked={checked} onChange={change} label={label} />
      </div>
      {error && (
        <p role="alert" className="motion-reveal mt-1 text-sm text-danger error-mark">
          {error}
        </p>
      )}
    </div>
  );
}

const MENTIONS_FROM: MentionsFrom[] = ['everyone', 'following', 'nobody'];

/**
 * Who can mention me, as a row with the three choices beneath (Everyone, People I follow,
 * Nobody), saved the moment one is picked. It decides only whether a mention notifies.
 */
export function MentionsFromChoice({ initial }: { initial: MentionsFrom }) {
  const t = useTranslations('Settings');
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const change = (next: MentionsFrom) => {
    const previous = value;
    setValue(next);
    setError(null);
    startTransition(async () => {
      const result = await updateMentionsFrom(next);
      if (result.ok) router.refresh();
      else {
        setValue(previous);
        setError(result.error);
      }
    });
  };
  return (
    <div className="py-3">
      <p className="text-sm font-medium">{t('mentionsFrom')}</p>
      <p className="mt-0.5 text-sm text-muted">{t('mentionsFromNote')}</p>
      <div
        role="radiogroup"
        aria-label={t('mentionsFrom')}
        className="mt-3 flex rounded-xl bg-line/50 p-1 text-sm"
      >
        {MENTIONS_FROM.map((choice) => (
          <button
            key={choice}
            type="button"
            role="radio"
            aria-checked={value === choice}
            onClick={() => value !== choice && change(choice)}
            className={`flex-1 rounded-lg px-2 py-1 transition-colors ${
              value === choice ? 'bg-canvas text-ink shadow-sm' : 'text-muted hover:text-ink'
            }`}
          >
            {t(`mentionsFromChoice.${choice}`)}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="motion-reveal mt-1 text-sm text-danger error-mark">
          {error}
        </p>
      )}
    </div>
  );
}

export function ProfileForm({ initial }: { initial: ProfileInput }) {
  const t = useTranslations('Settings');
  const tErr = useTranslations('Errors');
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof ProfileInput>(key: K, value: ProfileInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  // About is one line to start and grows with what's written, its line moving down with it.
  const about = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const field = about.current;
    if (!field) return;
    const fit = () => {
      field.style.height = 'auto';
      field.style.height = `${field.scrollHeight}px`;
    };
    fit();
    // A narrower window wraps it onto more lines.
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [form.bio]);

  // A new photo is framed first (AvatarCropper), then only that square is uploaded.
  const [cropping, setCropping] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const uploadAvatar = async () => {
    const file = await pickImageFile();
    if (!file) return;
    const prepared = await prepareImage(file, { sizes: false });
    if ('error' in prepared) setNotice({ ok: false, text: tErr(prepared.error) });
    else setCropping(prepared.file);
  };
  const saveCropped = async (cropped: File) => {
    setCropping(null);
    setUploading(true);
    const result = await uploadImage(cropped, { sizes: false, avatar: true });
    setUploading(false);
    if ('error' in result) setNotice({ ok: false, text: tErr(result.error) });
    else set('avatarUrl', result.url);
  };

  const submit = () =>
    startTransition(async () => {
      const result = await updateProfile(form);
      setNotice(result.ok ? { ok: true, text: t('saved') } : { ok: false, text: result.error });
      if (result.ok) router.refresh();
    });

  return (
    // Two columns: the photo large on the left, the words on the right (stacked on phones).
    <>
      <div className="space-y-6">
        <div className="grid gap-x-10 gap-y-6 sm:grid-cols-[132px_minmax(0,1fr)]">
          <div className="flex flex-col items-center gap-2">
            {/* The circle is the button: tap it to pick a photo, or a new one. */}
            <button
              type="button"
              onClick={uploadAvatar}
              aria-label={t('uploadPhoto')}
              title={t('uploadPhoto')}
              disabled={uploading}
              className="group relative flex h-[132px] w-[132px] shrink-0 items-center disabled:opacity-60 justify-center overflow-hidden rounded-full bg-line text-muted outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
            >
              {form.avatarUrl ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={form.avatarUrl} alt="" className="h-full w-full object-cover" />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    <ImageUp size={26} aria-hidden />
                  </span>
                </>
              ) : (
                <ImageUp size={26} aria-hidden />
              )}
            </button>
            {form.avatarUrl && (
              <button
                type="button"
                onClick={() => set('avatarUrl', '')}
                className="text-sm text-muted hover:text-ink"
              >
                {t('removePhoto')}
              </button>
            )}
          </div>
          <div className="space-y-5">
            <Line label={t('displayName')}>
              <input
                value={form.displayName}
                onChange={(e) => set('displayName', e.target.value)}
                placeholder={t('displayNamePlaceholder')}
                maxLength={80}
                className={`${lineClass} text-[17px] font-medium`}
              />
            </Line>
            <Line label={t('handle')}>
              <div className="flex items-baseline border-b border-line transition-colors focus-within:border-accent">
                <span className="text-[15px] text-muted">quire.blog/@</span>
                <input
                  value={form.handle}
                  onChange={(event) => set('handle', event.target.value)}
                  className="w-full bg-transparent py-2 text-[15px] outline-none"
                />
              </div>
              {form.handle.trim().toLowerCase() !== initial.handle.toLowerCase() && (
                <p className="mt-1.5 text-xs text-muted">
                  {t('handleRedirect', { handle: initial.handle })}
                </p>
              )}
            </Line>
            <Line
              label={t('about')}
              aside={
                // How much of the 300 is used (the field itself stops at 300; not part of its name).
                <span className="tabular-nums" aria-hidden>
                  {form.bio.length} / 300
                </span>
              }
            >
              <textarea
                value={form.bio}
                onChange={(e) => set('bio', e.target.value)}
                placeholder={t('aboutPlaceholder')}
                maxLength={300}
                rows={1}
                ref={about}
                className={`${lineClass} resize-none overflow-hidden text-[15px] leading-relaxed`}
              />
            </Line>
          </div>
        </div>
        {/* The form's one action sits at the right, what came of it just before. */}
        <div className="flex items-center justify-end gap-4">
          {notice && !pending && (
            <span
              className={`motion-reveal text-right text-sm ${notice.ok ? 'text-muted' : 'text-danger error-mark'}`}
            >
              {notice.text}
            </span>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={pending}
            className="shrink-0 rounded-lg bg-accent-fill px-6 py-2.5 text-[15px] font-medium text-on-accent disabled:opacity-60"
          >
            {pending ? t('saving') : t('save')}
          </button>
        </div>
      </div>
      {/* Outside the spaced column: its spacing would push the dialog off center. */}
      <AvatarCropper
        file={cropping}
        onCancel={() => setCropping(null)}
        onDone={(cropped) => void saveCropped(cropped)}
      />
    </>
  );
}

export function SectionsForm({ sections }: { sections: Section[] }) {
  const t = useTranslations('Settings');
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) setError(result.error ?? t('somethingWrong'));
      else router.refresh();
    });

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('sectionsIntro')}</p>
      <p className="text-sm text-muted">{t('sectionsFriendsHint')}</p>
      <ul className="space-y-1">
        {sections.map((section) => (
          <li
            key={section.id}
            className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm"
          >
            <span className="min-w-0 flex-1 truncate">{section.title}</span>
            {/* Friends only: the section, its name and its page are kept from everyone else. */}
            <button
              type="button"
              aria-pressed={section.audience === 'friends'}
              aria-label={t('sectionFriendsOnlyFor', { name: section.title })}
              title={t('sectionFriendsOnly')}
              disabled={pending}
              onClick={() =>
                run(() =>
                  setSectionAudience(
                    section.id,
                    section.audience === 'friends' ? 'public' : 'friends',
                  ),
                )
              }
              className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition-colors ${
                section.audience === 'friends'
                  ? 'border-accent/60 text-accent'
                  : 'border-line text-muted hover:text-ink'
              }`}
            >
              <Lock size={12} aria-hidden /> {t('sectionFriendsOnly')}
            </button>
            <button
              type="button"
              aria-label={t('remove', { name: section.title })}
              disabled={pending}
              onClick={() => run(() => removeSection(section.id))}
              className="text-muted hover:text-ink"
            >
              <X size={16} />
            </button>
          </li>
        ))}
      </ul>
      {sections.length < 10 && (
        <div className="flex gap-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('newSection')}
            maxLength={60}
            className={inputClass}
          />
          <button
            type="button"
            disabled={pending || !title.trim()}
            onClick={() =>
              run(async () => {
                const result = await addSection(title);
                if (result.ok) setTitle('');
                return result;
              })
            }
            className="rounded-lg border border-line px-4 text-sm disabled:opacity-40"
          >
            {t('add')}
          </button>
        </div>
      )}
      {error && <p className="text-sm text-danger error-mark">{error}</p>}
    </div>
  );
}

/** Where else to find you, under the bio: managed like sections, each change saved at once. */
export function LinksForm({ links }: { links: string[] }) {
  const t = useTranslations('Settings');
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) setError(result.error ?? t('somethingWrong'));
      else router.refresh();
    });

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">{t('linksIntro')}</p>
      <ul className="space-y-1">
        {links.map((link) => (
          <li
            key={link}
            className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm"
          >
            <span className="min-w-0 flex-1 truncate">{shortAddress(link)}</span>
            <button
              type="button"
              aria-label={t('remove', { name: shortAddress(link) })}
              disabled={pending}
              onClick={() => run(() => removeLink(link))}
              className="text-muted hover:text-ink"
            >
              <X size={16} />
            </button>
          </li>
        ))}
      </ul>
      {links.length < 5 && (
        <div className="flex gap-2">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-label={t('newLink')}
            placeholder={t('newLink')}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={300}
            className={inputClass}
          />
          <button
            type="button"
            disabled={pending || !url.trim()}
            onClick={() =>
              run(async () => {
                const result = await addLink(url);
                if (result.ok) setUrl('');
                return result;
              })
            }
            className="rounded-lg border border-line px-4 text-sm disabled:opacity-40"
          >
            {t('add')}
          </button>
        </div>
      )}
      {error && <p className="text-sm text-danger error-mark">{error}</p>}
    </div>
  );
}
