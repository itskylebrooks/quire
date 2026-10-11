'use client';

import { Check, ChevronLeft, ChevronRight, FileArchive, X } from 'lucide-react';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { editorPath } from '@shared/lib/paths';

import { type ImportResult, importExported, importLink, importStatus } from './actions';
import { type ReadExport, readExport } from './exports';
import {
  type ExportPlatform,
  IMPORT_PLATFORMS,
  type ImportPlatform,
  classifyImportUrl,
  isExportPlatform,
} from './sources';

const NAMES: Record<ImportPlatform, string> = {
  substack: 'Substack',
  medium: 'Medium',
  telegraph: 'Telegraph',
  teletype: 'Teletype',
};
const EXAMPLES: Record<'telegraph' | 'teletype', string> = {
  telegraph: 'https://telegra.ph/My-Page-10-07',
  teletype: 'https://teletype.in/@you/post',
};
const MAX_LINKS = 20;

type Step = 'platform' | 'source' | 'choose' | 'import';
const STEPS: Step[] = ['platform', 'source', 'choose', 'import'];

/** A row to choose from: a post in an export, or a pasted link. */
type Item = {
  key: string;
  title: string;
  date: string | null;
  draft: boolean;
  /** What it's stored by once imported (a link's tidy address), to spot repeats. */
  importedAs: string;
  /** Why it can't be chosen. */
  blocked?: 'imported' | 'notLink';
};

/**
 * Bringing posts over, one step at a time: where they are now, getting them (an export file read
 * on this device, or links), choosing which, then importing them one by one as drafts, with
 * progress and a result for each.
 */
export function ImportWizard({ draftsHref }: { draftsHref: string }) {
  const t = useTranslations('Import');
  const format = useFormatter();
  const [step, setStep] = useState<Step>('platform');
  const [platform, setPlatform] = useState<ImportPlatform>('substack');
  const [items, setItems] = useState<Item[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [room, setRoom] = useState<number | null>(null);
  const [results, setResults] = useState<ImportResult[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [links, setLinks] = useState('');
  const exported = useRef<ReadExport | null>(null);
  const stop = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  // Each step starts at its heading, for keyboards and screen readers too.
  useEffect(() => heading.current?.focus(), [step]);
  // Leaving mid-import would stop it: ask first.
  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  const go = (next: Step) => {
    setError(null);
    setStep(next);
  };

  /** On to choosing: mark what's already here, and how many more fit today. */
  const toChoose = async (found: Item[]) => {
    setBusy(true);
    const status = await importStatus(found.map((item) => item.importedAs));
    setBusy(false);
    if (!status.ok) {
      setError(status.error);
      return;
    }
    const imported = new Set(status.imported);
    const marked = found.map((item) =>
      item.blocked || !imported.has(item.importedAs)
        ? item
        : { ...item, blocked: 'imported' as const },
    );
    setItems(marked);
    setRoom(status.remainingToday);
    // Published posts to start with; drafts are there to add.
    setChosen(
      new Set(marked.filter((item) => !item.blocked && !item.draft).map((item) => item.key)),
    );
    go('choose');
  };

  const readFile = async (file: File | undefined) => {
    if (!file || !isExportPlatform(platform)) return;
    setError(null);
    setBusy(true);
    const read = readExport(platform, new Uint8Array(await file.arrayBuffer()));
    setBusy(false);
    if (!read) {
      setError(t('source.notExport', { platform: NAMES[platform] }));
      return;
    }
    if (read.posts.length === 0) {
      setError(t('source.empty'));
      return;
    }
    exported.current = read;
    await toChoose(read.posts.map((post) => ({ ...post, importedAs: post.key })));
  };

  const readLinks = async () => {
    const lines = [...new Set(links.split(/\s+/).filter(Boolean))];
    if (lines.length > MAX_LINKS) {
      setError(t('source.tooMany', { count: MAX_LINKS }));
      return;
    }
    await toChoose(
      lines.map((line) => {
        const source = classifyImportUrl(line);
        return {
          key: line,
          title: line,
          date: null,
          draft: false,
          importedAs: source?.canonical ?? line,
          ...(source && source.kind === platform ? {} : { blocked: 'notLink' as const }),
        };
      }),
    );
  };

  const run = async () => {
    const queue = items.filter((item) => chosen.has(item.key));
    setResults([]);
    stop.current = false;
    setRunning(true);
    go('import');
    for (const item of queue) {
      if (stop.current) break;
      const html = exported.current?.html.get(item.key) ?? '';
      const result = isExportPlatform(platform)
        ? await importExported(platform as ExportPlatform, {
            key: item.key,
            title: item.title,
            html,
          })
        : await importLink(item.key);
      setResults((done) => [...done, result]);
    }
    setRunning(false);
  };

  const restart = () => {
    exported.current = null;
    setItems([]);
    setResults([]);
    setLinks('');
    go('platform');
  };

  const choosable = items.filter((item) => !item.blocked);
  const count = chosen.size;
  const over = room !== null && count > room;
  const titleOf = (key: string) => {
    const item = items.find((entry) => entry.key === key);
    return item?.title || t('untitled');
  };
  const date = (value: string | null) => {
    const parsed = value ? new Date(value) : null;
    return parsed && !Number.isNaN(parsed.getTime())
      ? format.dateTime(parsed, { dateStyle: 'medium' })
      : null;
  };
  const imported = results.filter((result) => result.ok);
  const total = items.filter((item) => chosen.has(item.key)).length;

  return (
    <div>
      <Steps current={step} />

      {step !== 'platform' && step !== 'import' && (
        <button
          type="button"
          onClick={() => go(step === 'choose' ? 'source' : 'platform')}
          className="mt-6 inline-flex items-center gap-0.5 text-sm text-muted hover:text-ink"
        >
          <ChevronLeft size={16} aria-hidden /> {t('back')}
        </button>
      )}

      {step === 'platform' && (
        <section className="mt-8">
          <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
            {t('platform.heading')}
          </h2>
          <ul className="mt-4 divide-y divide-line overflow-hidden rounded-xl border border-line">
            {IMPORT_PLATFORMS.map((value) => (
              <li key={value}>
                <button
                  type="button"
                  onClick={() => {
                    setPlatform(value);
                    go('source');
                  }}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-line/40"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{NAMES[value]}</span>
                    <span className="mt-0.5 block text-sm text-muted">
                      {t(`platform.hints.${value}`)}
                    </span>
                  </span>
                  <ChevronRight size={18} aria-hidden className="shrink-0 text-muted" />
                </button>
              </li>
            ))}
          </ul>
          <ul className="mt-6 space-y-2 text-sm text-muted">
            {(['drafts', 'images', 'yours'] as const).map((promise) => (
              <li key={promise} className="flex gap-2">
                <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-accent" />
                {t(`promises.${promise}`)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {step === 'source' && isExportPlatform(platform) && (
        <section className="mt-4">
          <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
            {t('source.exportHeading', { platform: NAMES[platform] })}
          </h2>
          <ol className="mt-4 space-y-3">
            {([1, 2, 3] as const).map((number) => (
              <li key={number} className="flex gap-3 text-[15px]">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-line text-xs font-semibold">
                  {number}
                </span>
                <span className="pt-0.5">{t(`source.${platform}.${number}`)}</span>
              </li>
            ))}
          </ol>
          <label
            className={`mt-6 flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-line px-4 py-8 text-center transition-colors hover:border-accent ${busy ? 'pointer-events-none opacity-60' : ''}`}
          >
            <FileArchive size={26} aria-hidden className="text-muted" />
            <span className="font-medium text-accent">
              {busy ? t('source.reading') : t('source.chooseFile')}
            </span>
            <input
              type="file"
              accept=".zip,application/zip"
              className="sr-only"
              onChange={(event) => {
                void readFile(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </label>
          <p className="mt-3 text-sm text-muted">{t('source.local')}</p>
        </section>
      )}

      {step === 'source' && !isExportPlatform(platform) && (
        <section className="mt-4">
          <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
            {t('source.linksHeading', { platform: NAMES[platform] })}
          </h2>
          <p className="mt-2 text-sm text-muted">{t('source.linksHint', { count: MAX_LINKS })}</p>
          <textarea
            value={links}
            onChange={(event) => setLinks(event.target.value)}
            rows={6}
            placeholder={EXAMPLES[platform]}
            aria-label={t('source.linksLabel')}
            className="mt-4 w-full rounded-lg border border-line bg-transparent px-3 py-2 font-mono text-[13px] outline-none focus:border-accent"
          />
          <button
            type="button"
            disabled={busy || !links.trim()}
            onClick={() => void readLinks()}
            className="mt-4 rounded-lg bg-accent-fill px-6 py-2.5 text-[15px] font-medium text-on-accent disabled:opacity-60"
          >
            {t('continue')}
          </button>
        </section>
      )}

      {step === 'choose' && (
        <section className="mt-4">
          <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
            {t('choose.heading')}
          </h2>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="text-sm text-muted">
              {t('choose.found', {
                count: items.length,
                drafts: items.filter((item) => item.draft).length,
              })}
            </p>
            {choosable.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setChosen(
                    count === choosable.length
                      ? new Set()
                      : new Set(choosable.map((item) => item.key)),
                  )
                }
                className="text-sm text-accent"
              >
                {count === choosable.length ? t('choose.none') : t('choose.all')}
              </button>
            )}
          </div>
          <ul className="mt-3 max-h-[55vh] divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {items.map((item) => {
              const when = date(item.date);
              return (
                <li key={item.key}>
                  <label
                    className={`flex items-start gap-3 px-4 py-3 ${item.blocked ? 'text-muted' : 'cursor-pointer'}`}
                  >
                    <input
                      type="checkbox"
                      checked={chosen.has(item.key)}
                      disabled={!!item.blocked}
                      onChange={(event) =>
                        setChosen((current) => {
                          const next = new Set(current);
                          if (event.target.checked) next.add(item.key);
                          else next.delete(item.key);
                          return next;
                        })
                      }
                      className="mt-1 h-4 w-4 shrink-0 accent-accent-fill"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-medium">
                        {item.title || t('untitled')}
                      </span>
                      <span className="mt-0.5 block text-sm text-muted">
                        {[
                          when,
                          item.draft && t('choose.draft'),
                          item.blocked === 'imported' && t('choose.imported'),
                          item.blocked === 'notLink' &&
                            t('choose.notLink', { platform: NAMES[platform] }),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {over && (
            <p className="mt-3 text-sm text-danger error-mark">
              {t('choose.limit', { count: room })}
            </p>
          )}
          <button
            type="button"
            disabled={count === 0 || over}
            onClick={() => void run()}
            className="mt-5 rounded-lg bg-accent-fill px-6 py-2.5 text-[15px] font-medium text-on-accent disabled:opacity-60"
          >
            {t('choose.submit', { count })}
          </button>
        </section>
      )}

      {step === 'import' && (
        <section className="mt-8">
          <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
            {running ? t('progress.heading') : t('progress.done')}
          </h2>
          <div className="mt-4" role="status">
            <div className="flex items-baseline justify-between text-sm text-muted">
              <span>{t('progress.count', { done: results.length, total })}</span>
              {running && (
                <button
                  type="button"
                  onClick={() => (stop.current = true)}
                  className="text-sm text-muted hover:text-ink"
                >
                  {t('progress.stop')}
                </button>
              )}
            </div>
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={results.length}
            >
              <div
                className="h-full rounded-full bg-accent-fill transition-[width] duration-300"
                style={{ width: `${total ? (results.length / total) * 100 : 0}%` }}
              />
            </div>
            {running && <p className="mt-3 text-sm text-muted">{t('progress.stay')}</p>}
            {!running && (
              <p className="mt-4 text-[15px]">
                {t('progress.summary', { count: imported.length })}
              </p>
            )}
          </div>
          <ul className="mt-4 space-y-2 text-sm">
            {results.map((result) => (
              <li key={result.key} className="flex gap-2 break-words">
                {result.ok ? (
                  <>
                    <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-accent" />
                    <span className="sr-only">{t('ok')}</span>
                    <span>
                      <Link
                        href={editorPath(result.postId)}
                        className="font-medium hover:underline"
                      >
                        {result.title || t('untitled')}
                      </Link>
                      {result.imagesSkipped > 0 && (
                        <span className="text-muted">
                          {' '}
                          {t('imagesSkipped', { count: result.imagesSkipped })}
                        </span>
                      )}
                    </span>
                  </>
                ) : (
                  <>
                    <X size={16} aria-hidden className="mt-0.5 shrink-0 text-danger" />
                    <span className="sr-only">{t('failed')}</span>
                    <span className="text-muted">
                      {titleOf(result.key)}: <span className="text-danger">{result.error}</span>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
          {!running && (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {imported.length > 0 && (
                <Link
                  href={draftsHref}
                  className="rounded-lg bg-accent-fill px-6 py-2.5 text-[15px] font-medium text-on-accent"
                >
                  {t('progress.openDrafts')}
                </Link>
              )}
              <button
                type="button"
                onClick={restart}
                className="rounded-lg border border-line px-4 py-2.5 text-sm font-medium hover:border-ink/70"
              >
                {t('progress.more')}
              </button>
            </div>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-danger error-mark">
          {error}
        </p>
      )}
    </div>
  );
}

/** Where you are: four numbered steps, the ones behind ticked. */
function Steps({ current }: { current: Step }) {
  const t = useTranslations('Import');
  const at = STEPS.indexOf(current);
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label={t('stepOf', { number: at + 1 })}>
      {STEPS.map((step, index) => {
        const done = index < at;
        const here = index === at;
        return (
          <li
            key={step}
            aria-current={here ? 'step' : undefined}
            className="flex min-w-0 items-center gap-2"
          >
            {index > 0 && <span aria-hidden className="h-px w-4 shrink-0 bg-line sm:w-8" />}
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                here
                  ? 'bg-accent-fill text-on-accent'
                  : done
                    ? 'bg-accent-soft text-accent'
                    : 'bg-line text-muted'
              }`}
            >
              {done ? <Check size={13} aria-hidden /> : index + 1}
            </span>
            <span
              className={`truncate ${here ? 'font-medium text-ink' : 'hidden text-muted sm:inline'}`}
            >
              {t(`steps.${step}`)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
