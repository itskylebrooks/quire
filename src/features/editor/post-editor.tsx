'use client';

import TextAlign from '@tiptap/extension-text-align';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, type JSONContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Anchor,
  ArrowUp,
  Bold,
  Code,
  Eye,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  PaintBucket,
  Pilcrow,
  Strikethrough,
  Trash2,
  Underline,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import type { EditablePost, PostStatus, PublishSettings, Section } from '@features/posts/types';
import type { Topic } from '@features/topics/types';
import type { Profile } from '@features/profiles/types';
import { profileName } from '@features/profiles/types';
import { ANCHORED_BLOCKS, isAnchor, newAnchor } from '@features/posts/anchors';
import { isShortPost } from '@features/posts/short-post';
import { blogPath, editorPath, ownerListPath, postPath } from '@shared/lib/paths';
import { looksLikeImage, pickImageFile, uploadImage } from '@shared/lib/upload-image';

import { imageAttrs } from './block-commands';

import { PhotoComposer, type PhotoComposerHandle } from './photo-composer';
import { MIN_DESCRIPTION_CHARS, type Photo, joinPost, splitPost, textChars } from './photo-doc';
import { Avatar } from '@features/profiles/avatar';
import { Modal } from '@shared/ui/modal';
import { useDismiss } from '@shared/ui/use-dismiss';
import { PHONE, useMediaQuery } from '@shared/ui/use-media-query';
import { usePresence } from '@shared/ui/use-presence';
import { useTyping } from '@shared/ui/use-typing';

import { deletePost, saveDraft } from './actions';
import { parseEmbed } from '@features/embeds/providers';

import { applyTypography } from './apply-typography';
import { Callout } from './callout';
import { BlockAnchors } from './block-anchors';
import { EmbedNode } from './embed';
import { FigureImage } from './figure-image';
import { LinkPopover } from './link-popover';
import { KEYBOARD_MIN, TOP_BARS, useAboveKeyboard, useScrollingDown } from './phone-bars';
import { CALLOUT_COLORS, type CalloutColor } from './callout-colors';
import { PublishPanel } from './publish-panel';
import { BLOCK_ITEMS, type BlockId } from './slash-items';
import { SlashMenu, createSlashMenuStore } from './slash-menu';
import { SlashMenuPopup } from './slash-menu-popup';
import { TableOfContents } from './table-of-contents';
import { Popover } from '@shared/ui/popover';

type Props = {
  post: EditablePost;
  author: Profile;
  sections: Section[];
  topics: Topic[];
  /** Chooses this visit's placeholders (a different title and opening line each time). */
  seed?: number;
};

/** How many placeholders there are of each kind (Editor.*Placeholders.p1…, in every language). */
const PLACEHOLDERS = { title: 10, body: 10, description: 6 };

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const EMPTY_DOC: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

/**
 * ProseMirror builds node attrs as null-prototype objects, and server actions silently drop
 * non-plain objects from their arguments, losing heading levels and callout colors.
 * A JSON round trip turns the document into plain objects.
 */
const plainDocument = (doc: JSONContent): JSONContent => JSON.parse(JSON.stringify(doc));
/** Image files from a paste or drop, at most five at a time. */
const imageFiles = (list: FileList | null | undefined) =>
  Array.from(list ?? [])
    .filter(looksLikeImage)
    .slice(0, 5);

/**
 * A photo post's text is the photos' description, shown as plain text: it takes lists, but no
 * other blocks, and images go with the photos at the top.
 */
const DESCRIPTION_BLOCKS: BlockId[] = ['bulletList', 'orderedList'];

const AUTOSAVE_MS = 1000;
const RETRY_MS = 5000;

export function PostEditor({ post, author, sections, topics, seed = 0 }: Props) {
  const t = useTranslations('Editor');
  const tErr = useTranslations('Errors');
  const router = useRouter();
  const [menuStore] = useState(createSlashMenuStore);
  const postId = post.id;
  // The type was chosen when the post was started and never changes. A photo post's photos (a
  // gallery block) are kept apart from the text the editor holds, and joined again when saving;
  // an essay's images sit in its text.
  const photoPost = post.format === 'photo';
  // Something to play with while the page is empty: an example title, and an opening line.
  const titlePlaceholder = `titlePlaceholders.p${1 + (seed % PLACEHOLDERS.title)}` as const;
  const bodyPlaceholder = photoPost
    ? (`descriptionPlaceholders.p${1 + (Math.floor(seed / 10) % PLACEHOLDERS.description)}` as const)
    : (`bodyPlaceholders.p${1 + (Math.floor(seed / 10) % PLACEHOLDERS.body)}` as const);
  const [parts] = useState(() => splitPost(post.content));
  const photosRef = useRef<Photo[]>(parts.photos);
  const composerRef = useRef<PhotoComposerHandle>(null);
  const [title, setTitle] = useState(post.title);
  const [status, setStatus] = useState<PostStatus>(post.status);
  const [settings, setSettings] = useState<PublishSettings>(post.settings);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [longPost, setLongPost] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  // On a phone the formatting goes to a bar at the bottom, above the keyboard, and the bars at
  // the top and bottom step aside together while the writer scrolls down (globals.css).
  const phone = useMediaQuery(PHONE);
  const typing = useTyping();
  const scrollingDown = useScrollingDown(phone);
  const toolsRef = useRef<HTMLDivElement>(null);
  useInVisibleArea(barRef, !phone);
  const [deleting, setDeleting] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);

  // Autosave bookkeeping lives in refs so saves never overlap and the latest edit always wins.
  const titleValue = useRef(title);
  const dirty = useRef(false);
  const inFlight = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const version = useRef(post.version);
  const statusRef = useRef<PostStatus>(post.status);
  // Set once another tab or device saved newer content; autosave stops so nothing is overwritten.
  const [conflict, setConflict] = useState(false);
  const conflictRef = useRef(false);
  // Whether a live post has unpublished edits. Latched, so the notice does not flicker.
  const [editingLive, setEditingLive] = useState(post.hasPendingEdits);

  const pickImage = useCallback(async () => {
    const file = await pickImageFile();
    if (!file) return null;
    setMessage(t('uploading'));
    const result = await uploadImage(file);
    setMessage('error' in result ? tErr(result.error) : null);
    return 'url' in result ? imageAttrs({ ...result, src: result.url }) : null;
  }, [t, tErr]);

  // Paste and drop upload images; kept in a ref so the editor's handlers always see the latest.
  const insertImagesRef = useRef<(files: File[], at?: number) => Promise<void>>(async () => {});
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);

  const editor = useEditor({
    immediatelyRender: false,
    content: parts.body.content?.length ? parts.body : EMPTY_DOC,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: { openOnClick: false, protocols: ['https', 'http', 'mailto'] },
      }),
      FigureImage,
      EmbedNode,
      BlockAnchors,
      Callout,
      TableOfContents,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({
        placeholder: t(bodyPlaceholder as 'bodyPlaceholders.p1'),
      }),
      SlashMenu.configure({
        store: menuStore,
        pickImage,
        blocks: () => (photoPost ? DESCRIPTION_BLOCKS : null),
        titles: Object.fromEntries(
          BLOCK_ITEMS.map((item) => [item.id, t(`blocks.${item.id}.title`)]),
        ),
      }),
    ],
    editorProps: {
      // The line being written stays clear of the header and the formatting bar above it (on an
      // iPhone with the keyboard up, the bar alone) rather than scrolling in under them.
      // On a phone, clear of the formatting bar at the bottom instead.
      scrollThreshold: { top: TOP_BARS, bottom: PHONE_TOOLS, left: 0, right: 0 },
      scrollMargin: { top: TOP_BARS + 16, bottom: PHONE_TOOLS + 16, left: 0, right: 0 },
      handleKeyDown: (_view, event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
          event.preventDefault();
          setLinkOpen(true);
          return true;
        }
        return false;
      },
      handlePaste: (view, event) => {
        // A supported link pasted on an empty line becomes an embed.
        const text = event.clipboardData?.getData('text/plain').trim() ?? '';
        const { $from, empty } = view.state.selection;
        const onEmptyLine =
          empty &&
          $from.depth === 1 &&
          $from.parent.type.name === 'paragraph' &&
          $from.parent.content.size === 0;
        const embed = !photoPost && onEmptyLine && !/\s/.test(text) ? parseEmbed(text) : null;
        if (embed) {
          event.preventDefault();
          // Replace the empty line in one step; deleting it first would leave a neighboring
          // block selected, and the insert would then overwrite that block.
          editorRef.current
            ?.chain()
            .focus()
            .insertContentAt({ from: $from.before(), to: $from.after() }, [
              { type: 'embed', attrs: { ...embed } },
              { type: 'paragraph' },
            ])
            .run();
          return true;
        }
        const files = imageFiles(event.clipboardData?.files);
        if (files.length === 0) return false;
        event.preventDefault();
        if (photoPost) void composerRef.current?.add(files);
        else void insertImagesRef.current(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = moved ? [] : imageFiles(event.dataTransfer?.files);
        if (files.length === 0) return false;
        event.preventDefault();
        if (photoPost) {
          void composerRef.current?.add(files);
          return true;
        }
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void insertImagesRef.current(files, at);
        return true;
      },
      // A photo post's description is short, and its counter sits right under it.
      attributes: {
        class: `prose-post ${photoPost ? 'min-h-[4rem]' : 'min-h-[50vh]'} outline-none`,
        'aria-label': t('bodyLabel'),
      },
    },
  });

  editorRef.current = editor;
  useAboveKeyboard(toolsRef, phone && !!editor);
  // The formatting stays while typing: it's what the keyboard is up for.
  const toolsHidden = scrollingDown && !typing;
  useEffect(() => {
    const root = document.documentElement;
    if (scrollingDown) root.dataset.editorBars = 'hidden';
    else delete root.dataset.editorBars;
    return () => {
      delete root.dataset.editorBars;
    };
  }, [scrollingDown]);
  // While writing, the page doesn't bounce when pulled past its top or end (globals.css).
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.writing = '';
    return () => {
      delete root.dataset.writing;
    };
  }, []);
  // How much a photo post's description has, for the count of what it still needs to go out.
  const [descriptionChars, setDescriptionChars] = useState(() => textChars(parts.body));
  useEffect(() => {
    if (!editor || !photoPost) return;
    const count = () => setDescriptionChars(textChars(editor.getJSON()));
    editor.on('update', count);
    return () => {
      editor.off('update', count);
    };
  }, [editor, photoPost]);

  const save = useCallback(async () => {
    if (conflictRef.current) return;
    const editor = editorRef.current;
    // The editor is created just after the page appears; a title typed before that waits for it.
    if (!editor) {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void saveRef.current(), AUTOSAVE_MS);
      return;
    }
    // Wait for a save already running, then save again only if something changed since.
    while (inFlight.current) await inFlight.current;
    if (!dirty.current || conflictRef.current) return;
    dirty.current = false;
    // Snapshot now: on unmount the editor may be gone by the time the request is sent.
    const snapshot = {
      title: titleValue.current,
      content: joinPost(plainDocument(editor.getJSON()), photosRef.current),
    };
    setSaveState('saving');
    const run = (async () => {
      try {
        const result = await saveDraft({ id: postId, ...snapshot, version: version.current });
        if (result.ok) {
          version.current = result.version;
          if (statusRef.current !== 'draft') setEditingLive(true);
          setSaveState('saved');
          setMessage(null);
          return;
        }
        setSaveState('error');
        setMessage(result.error);
        if ('conflict' in result) {
          conflictRef.current = true;
          setConflict(true);
        } else {
          dirty.current = true;
        }
      } catch {
        // Offline or the server failed: keep the edits and try again shortly.
        dirty.current = true;
        setSaveState('error');
        setMessage(t('retrying'));
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void saveRef.current(), RETRY_MS);
      }
    })();
    inFlight.current = run;
    try {
      await run;
    } finally {
      inFlight.current = null;
    }
  }, [postId, t]);

  // Lets the retry timer call the latest save without a dependency cycle.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  const scheduleSave = useCallback(() => {
    dirty.current = true;
    if (conflictRef.current) return;
    setSaveState('idle');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), AUTOSAVE_MS);
  }, [save]);

  useEffect(() => {
    if (!editor) return;
    editor.on('update', scheduleSave);
    return () => {
      editor.off('update', scheduleSave);
    };
  }, [editor, scheduleSave]);

  // Leaving: warn on a full page unload, and flush unsaved edits on in-app navigation
  // (the server action finishes even after this component unmounts).
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current || inFlight.current) {
        void save();
        event.preventDefault();
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      clearTimeout(timer.current);
      if (dirty.current) void save();
    };
  }, [save]);

  // Grow the title field with its content, or with the example title while it's empty (a long
  // one wraps on a phone), and again when the window changes width.
  const growTitle = useCallback(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const empty = !el.value;
    if (empty) el.value = el.placeholder;
    el.style.height = `${el.scrollHeight}px`;
    if (empty) el.value = '';
  }, []);
  useEffect(growTitle, [title, growTitle]);
  useEffect(() => {
    window.addEventListener('resize', growTitle);
    // Measured before the display font arrives, the field fits the fallback font's narrower
    // lines and clips the real ones; once more when the fonts are in.
    void document.fonts?.ready.then(growTitle);
    return () => window.removeEventListener('resize', growTitle);
  }, [growTitle]);

  insertImagesRef.current = async (files, at) => {
    if (!editor) return;
    let position = at;
    for (const [index, file] of files.entries()) {
      setMessage(
        files.length > 1
          ? t('uploadingMany', { index: index + 1, count: files.length })
          : t('uploading'),
      );
      const result = await uploadImage(file);
      if ('error' in result) {
        setMessage(tErr(result.error));
        continue;
      }
      if (editor.isDestroyed) return;
      const pos = Math.min(position ?? editor.state.selection.from, editor.state.doc.content.size);
      editor
        .chain()
        .focus()
        .insertContentAt(pos, [
          { type: 'image', attrs: imageAttrs({ ...result, src: result.url }) },
          { type: 'paragraph' },
        ])
        .run();
      position = editor.state.selection.from;
      setMessage(null);
    }
  };

  // An essay's image, from the toolbar: uploaded and placed at the cursor.
  const addImage = async () => {
    const file = await pickImageFile();
    if (file) await insertImagesRef.current([file]);
  };

  const changePhotos = (next: Photo[]) => {
    photosRef.current = next;
    scheduleSave();
  };

  const openPanel = async () => {
    clearTimeout(timer.current);
    dirty.current = true; // Make sure the latest content is stored before publishing.
    await save();
    // A photo post or a short one is shown whole in feeds: no link or previews to set up.
    const doc = editorRef.current?.getJSON();
    setLongPost(!photoPost && !!doc && !isShortPost(doc));
    // Publishing works from the stored copy, so only continue once it holds the latest edits.
    if (!conflictRef.current && !dirty.current) setPanelOpen(true);
  };

  // Cmd/Ctrl+Enter anywhere in the editor opens the publish panel (where it confirms).
  const openPanelRef = useRef(openPanel);
  openPanelRef.current = openPanel;
  const shortcutsLive = !panelOpen && !confirmDelete;
  useEffect(() => {
    if (!shortcutsLive) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !event.repeat) {
        event.preventDefault();
        void openPanelRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shortcutsLive]);

  // Opens the tab right away (so pop-up blockers allow it), then points it at the preview once
  // the latest edits are stored.
  const openPreview = async () => {
    const tab = window.open('', '_blank');
    clearTimeout(timer.current);
    await save();
    const url = `${editorPath(postId)}/preview`;
    if (tab) tab.location.href = url;
    else window.location.href = url;
  };

  const remove = async () => {
    if (deleting) return;
    setDeleting(true);
    const result = await deletePost(postId);
    if (!result.ok) {
      setDeleting(false);
      setMessage(result.error);
      setConfirmDelete(false);
      return;
    }
    router.push(
      status === 'draft' ? ownerListPath(author.handle, 'drafts') : blogPath(author.handle),
    );
    router.refresh();
  };

  const live = status !== 'draft';
  const statusText =
    saveState === 'saving'
      ? t('saving')
      : saveState === 'error'
        ? (message ?? t('notSaved'))
        : saveState === 'saved'
          ? live
            ? t('changesSaved')
            : t('draftSaved')
          : message;

  return (
    <div>
      <div
        ref={barRef}
        className="editor-actions sticky top-[50px] z-40 border-b border-line bg-canvas"
      >
        {/* Formatting on the left, what to do with the post on the right; no words, only icons. */}
        {/* As wide as the post's column, so publishing lines up with the text's right edge. */}
        <div className="mx-auto flex max-w-column flex-wrap items-center gap-1 px-4 py-2">
          {/* Formatting, always at hand. In a photo post, only what its description shows; images
              go in an essay's text, a photo post's photos above it. On a phone it's in the bar at
              the bottom instead. */}
          {editor && !phone && (
            <div className="relative min-w-0 flex-1 sm:flex-none">
              <EditorToolbar
                editor={editor}
                linkOpen={linkOpen}
                setLinkOpen={setLinkOpen}
                publicPath={postPath(author.handle, settings.slug)}
                live={status !== 'draft'}
                onMessage={setMessage}
                photoPost={photoPost}
                onAddImage={photoPost ? undefined : addImage}
              />
            </div>
          )}
          <span className="ml-auto" />
          <IconButton title={t('preview')} onClick={openPreview}>
            <Eye size={18} />
          </IconButton>
          <IconButton title={t('deletePost')} onClick={() => setConfirmDelete(true)}>
            <Trash2 size={18} />
          </IconButton>
          {/* A named pill, not a lone arrow: it says what it does. */}
          <button
            type="button"
            onClick={openPanel}
            disabled={!editor || saveState === 'saving'}
            title={t('publishShortcut')}
            className="ml-1 flex h-8 items-center gap-1 rounded-full bg-accent-fill pl-3 pr-2.5 text-sm font-medium text-on-accent disabled:opacity-60"
          >
            {t('publish')}
            <ArrowUp size={16} aria-hidden />
          </button>
        </div>
      </div>

      {/* On a phone the formatting floats at the bottom, under the thumbs, in a capsule like the
          bottom bar's and in its place (the bar steps aside while writing), with buttons a thumb
          can hit; above the keyboard while it's up. One row that scrolls sideways; the link and
          color pop-ups open upward from it. */}
      {editor && phone && (
        <div
          ref={toolsRef}
          inert={toolsHidden}
          data-hidden={toolsHidden || undefined}
          className="editor-tools pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom)+12px)]"
        >
          <div
            className="pointer-events-auto relative min-w-0 max-w-full rounded-full border px-1 py-0.5"
            style={GLASS}
          >
            <EditorToolbar
              editor={editor}
              linkOpen={linkOpen}
              setLinkOpen={setLinkOpen}
              publicPath={postPath(author.handle, settings.slug)}
              live={status !== 'draft'}
              onMessage={setMessage}
              photoPost={photoPost}
              onAddImage={photoPost ? undefined : addImage}
              upward
            />
          </div>
        </div>
      )}

      <main className="mx-auto max-w-column px-4 pb-32 pt-10">
        {/* Saving, saved, uploading…: said quietly beside the writer's name. */}
        <div className="mb-6 flex items-center gap-3">
          <Avatar profile={author} size={40} />
          <span className="shrink-0 font-semibold">{profileName(author)}</span>
          <span className="min-w-0 truncate text-sm text-muted" role="status" aria-live="polite">
            {statusText}
          </span>
        </div>
        {conflict ? (
          <p
            role="alert"
            className="mb-6 flex items-center gap-3 rounded-lg border border-danger/40 px-4 py-2 text-sm"
          >
            <span className="flex-1">{t('conflict')}</span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="font-medium text-accent"
            >
              {t('reload')}
            </button>
          </p>
        ) : live && editingLive ? (
          <p className="motion-reveal mb-6 rounded-lg bg-line/50 px-4 py-2 text-sm text-muted">
            {t('editingLive')}
          </p>
        ) : null}
        <textarea
          ref={titleRef}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            titleValue.current = event.target.value;
            scheduleSave();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              editor?.commands.focus('start');
            }
          }}
          placeholder={t(titlePlaceholder as 'titlePlaceholders.p1')}
          rows={1}
          aria-label={t('title')}
          maxLength={300}
          className="post-title mb-5 w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted/60"
          // Room below the last line: with the title's tight leading, descenders (g, y) reach past
          // it and the hidden overflow would cut them.
          style={{ paddingBottom: '0.15em' }}
        />
        {photoPost && (
          <PhotoComposer ref={composerRef} initial={parts.photos} onChange={changePhotos} />
        )}
        <EditorContent editor={editor} />
        {/* Only once writing has begun: before that, the placeholder already asks. */}
        {photoPost && editor && (
          <DescriptionNudge
            chars={descriptionChars}
            show={descriptionChars > 0 && descriptionChars < MIN_DESCRIPTION_CHARS}
          />
        )}
      </main>
      <SlashMenuPopup store={menuStore} />

      <PublishPanel
        open={panelOpen}
        postId={postId}
        currentStatus={status}
        initial={settings}
        defaultSlug={post.settings.slug}
        handle={author.handle}
        sections={sections}
        topics={topics}
        longPost={longPost}
        photos={photoPost ? photosRef.current : undefined}
        onAlt={(key, alt) => composerRef.current?.setAlt(key, alt)}
        flush={async () => {
          clearTimeout(timer.current);
          await save();
          return !dirty.current && !conflictRef.current;
        }}
        onClose={() => setPanelOpen(false)}
        onDone={({ status: next, url, version: nextVersion, settings: saved }) => {
          setPanelOpen(false);
          setSettings(saved);
          setStatus(next);
          statusRef.current = next;
          version.current = nextVersion;
          setEditingLive(false);
          setSaveState('idle');
          if (url) {
            router.push(url);
            router.refresh();
          } else {
            setMessage(next === 'scheduled' ? t('scheduled') : t('unscheduled'));
          }
        }}
      />

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        labelledBy="delete-title"
        role="alertdialog"
        className="max-w-sm"
      >
        <div className="rounded-2xl border border-line bg-canvas p-6 shadow-2xl">
          <h2 id="delete-title" className="text-lg font-semibold">
            {t('deleteTitle')}
          </h2>
          <p className="mt-2 text-sm text-muted">{t('deleteText')}</p>
          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              data-autofocus
              onClick={() => setConfirmDelete(false)}
              className="rounded-lg px-4 py-2 text-sm hover:bg-line/50"
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              onClick={remove}
              disabled={deleting}
              className="rounded-lg bg-danger px-4 py-2 text-sm font-medium text-on-danger disabled:opacity-60"
            >
              <Trash2 size={15} aria-hidden className="mr-2 inline align-[-3px]" />
              {t('delete')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

/** The formatting bar at the bottom on a phone, with a little room (px). */
const PHONE_TOOLS = 56;

/**
 * Keeps a bar at the top of what's actually on screen (a tablet's; a phone's formatting is at the
 * bottom). With the keyboard up, Safari moves the visible area down the page instead of shrinking
 * the page, and a sticky bar stays behind at the page's top, out of sight: the formatting was out
 * of reach while typing. This moves it down by as much, and back when the keyboard goes. Browsers disagree on whether
 * positions are measured from the page's top or from what's visible, so a fixed marker at the
 * page's top says which.
 *
 * Only while a keyboard is up: without one the bar's own stickiness holds it. Safari also moves
 * the visible area when the page is pulled past its end (the bounce), and following that dropped
 * the bar below the header with a gap above it, where it stayed.
 */

function useInVisibleArea(ref: React.RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const view = window.visualViewport;
    const el = ref.current;
    if (!enabled || !view || !el) return;
    const marker = document.createElement('div');
    marker.setAttribute('aria-hidden', 'true');
    marker.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;pointer-events:none';
    document.body.append(marker);
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const shift = Number(el.dataset.shift ?? 0);
        // A keyboard takes a good part of the screen; a browser toolbar sliding away doesn't.
        const keyboard = window.innerHeight - view.height > KEYBOARD_MIN;
        // How far the visible area sits down the page, kept within the page's end.
        const room = document.documentElement.scrollHeight - window.scrollY - view.height;
        const offset = Math.min(Math.max(0, view.offsetTop), Math.max(0, room));
        const visibleTop = marker.getBoundingClientRect().top + offset;
        const top = el.getBoundingClientRect().top - shift;
        const next = keyboard ? Math.max(0, Math.round(visibleTop - top)) : 0;
        if (next === shift) return;
        el.dataset.shift = String(next);
        el.style.transform = next ? `translateY(${next}px)` : '';
      });
    };
    view.addEventListener('resize', place);
    view.addEventListener('scroll', place);
    window.addEventListener('scroll', place, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      marker.remove();
      delete el.dataset.shift;
      el.style.transform = '';
      view.removeEventListener('resize', place);
      view.removeEventListener('scroll', place);
      window.removeEventListener('scroll', place);
    };
  }, [ref, enabled]);
}

/** The floating capsule's frosted glass, as the bottom bar's (mobile-nav.tsx). */
const GLASS = {
  backgroundColor: 'color-mix(in srgb, rgb(var(--color-ink)) 5%, rgb(var(--color-canvas) / 0.82))',
  borderColor: 'rgb(var(--color-line) / 0.6)',
  boxShadow: '0 10px 30px rgb(0 0 0 / 0.14)',
  WebkitBackdropFilter: 'blur(12px)',
  backdropFilter: 'blur(12px)',
} as const;

/** Thumb-sized buttons (44pt), in the phone's formatting capsule. */
const LargeButtons = createContext(false);

function IconButton({
  title,
  onClick,
  active = false,
  disabled = false,
  children,
}: {
  title: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  const large = useContext(LargeButtons);
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()} // Keep the editor selection.
      onClick={onClick}
      className={`hover:bg-line/50 hover:text-ink disabled:opacity-40 ${active ? 'text-ink' : 'text-muted'} ${
        large ? 'shrink-0 rounded-full p-3 [&_svg]:h-5 [&_svg]:w-5' : 'rounded-md p-2'
      }`}
    >
      {children}
    </button>
  );
}

function EditorToolbar({
  editor,
  linkOpen,
  setLinkOpen,
  publicPath,
  live,
  onMessage,
  photoPost,
  onAddImage,
  upward = false,
}: {
  editor: NonNullable<ReturnType<typeof useEditor>>;
  linkOpen: boolean;
  setLinkOpen: (open: boolean) => void;
  /** Where the post lives (or will), for block links. */
  publicPath: string;
  live: boolean;
  onMessage: (message: string) => void;
  /** A photo post's description: marks only, no block tools. */
  photoPost: boolean;
  /** Puts an image in the text (essays only). */
  onAddImage?: () => void;
  /** At the bottom of the screen: pop-ups open upward. */
  upward?: boolean;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      link: e.isActive('link'),
      heading2: e.isActive('heading', { level: 2 }),
      heading3: e.isActive('heading', { level: 3 }),
      align: e.isActive({ textAlign: 'center' })
        ? 'center'
        : e.isActive({ textAlign: 'right' })
          ? 'right'
          : 'left',
      inCallout: e.isActive('callout'),
      calloutColor: e.getAttributes('callout').color as CalloutColor | undefined,
    }),
  });
  const t = useTranslations('Editor');
  const [colorsOpen, setColorsOpen] = useState(false);
  const colorsRef = useRef<HTMLDivElement>(null);
  const closeColors = useCallback(() => setColorsOpen(false), []);
  useDismiss(colorsRef, colorsOpen, closeColors);

  const chain = () => editor.chain().focus();
  // Copy a link to the top-level block holding the cursor, giving it an anchor if it has none.
  const copyBlockLink = async () => {
    const { $from } = editor.state.selection;
    if ($from.depth < 1) return;
    const pos = $from.before(1);
    const node = editor.state.doc.nodeAt(pos);
    if (!node || !ANCHORED_BLOCKS.includes(node.type.name)) {
      onMessage(t('cannotLink'));
      return;
    }
    let anchor = node.attrs.anchor as unknown;
    const fresh = !isAnchor(anchor);
    if (!isAnchor(anchor)) {
      const taken = new Set<string>();
      editor.state.doc.forEach((block) => {
        if (isAnchor(block.attrs.anchor)) taken.add(block.attrs.anchor);
      });
      anchor = newAnchor(taken);
      editor.view.dispatch(
        editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, anchor }),
      );
    }
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}${publicPath}#${anchor as string}`,
      );
      onMessage(!live ? t('linkCopiedDraft') : fresh ? t('linkCopiedUpdate') : t('linkCopied'));
    } catch {
      onMessage(t('clipboardBlocked'));
    }
  };

  const linkRef = useRef<HTMLDivElement>(null);
  const closeLink = useCallback(() => setLinkOpen(false), [setLinkOpen]);
  useDismiss(linkRef, linkOpen, closeLink);
  const nextAlign = state.align === 'left' ? 'center' : state.align === 'center' ? 'right' : 'left';
  const AlignIcon =
    state.align === 'center' ? AlignCenter : state.align === 'right' ? AlignRight : AlignLeft;

  return (
    <>
      {/* On a phone one row that scrolls sideways, fading out at the edge so it's clear there's
          more (an essay's tools don't fit); the tools' own wrappers are positioned only on wider
          screens (see the bar). */}
      <LargeButtons.Provider value={upward}>
        <div
          className={`flex items-center overflow-x-auto [scrollbar-width:none] sm:flex-wrap sm:overflow-visible sm:pr-0 ${
            upward
              ? photoPost
                ? ''
                : 'pr-6 [mask-image:linear-gradient(to_right,#000_calc(100%-32px),transparent)]'
              : 'pr-6'
          }`}
        >
          <IconButton
            title={t('bold')}
            active={state.bold}
            onClick={() => chain().toggleBold().run()}
          >
            <Bold size={18} />
          </IconButton>
          <IconButton
            title={t('italic')}
            active={state.italic}
            onClick={() => chain().toggleItalic().run()}
          >
            <Italic size={18} />
          </IconButton>
          <IconButton
            title={t('underline')}
            active={state.underline}
            onClick={() => chain().toggleUnderline().run()}
          >
            <Underline size={18} />
          </IconButton>
          <IconButton
            title={t('strike')}
            active={state.strike}
            onClick={() => chain().toggleStrike().run()}
          >
            <Strikethrough size={18} />
          </IconButton>
          <IconButton
            title={t('code')}
            active={state.code}
            onClick={() => chain().toggleCode().run()}
          >
            <Code size={18} />
          </IconButton>
          <div ref={linkRef} className="sm:relative">
            <IconButton
              title={t('link')}
              active={state.link || linkOpen}
              onClick={() => setLinkOpen(!linkOpen)}
            >
              <Link2 size={18} />
            </IconButton>
            <LinkPopover
              editor={editor}
              open={linkOpen}
              onClose={closeLink}
              placement={upward ? 'top-start' : 'bottom-start'}
            />
          </div>
          {!photoPost && (
            <>
              <span className="mx-1 h-5 w-px shrink-0 bg-line" aria-hidden />
              <IconButton
                title={t('blocks.heading2.title')}
                active={state.heading2}
                onClick={() => chain().toggleHeading({ level: 2 }).run()}
              >
                <Heading2 size={18} />
              </IconButton>
              <IconButton
                title={t('blocks.heading3.title')}
                active={state.heading3}
                onClick={() => chain().toggleHeading({ level: 3 }).run()}
              >
                <Heading3 size={18} />
              </IconButton>
              <IconButton
                title={t(`align.${nextAlign}`)}
                onClick={() => chain().setTextAlign(nextAlign).run()}
              >
                <AlignIcon size={18} />
              </IconButton>
              <div ref={colorsRef} className="sm:relative">
                <IconButton
                  title={t('calloutColor')}
                  active={state.inCallout}
                  onClick={() =>
                    state.inCallout ? setColorsOpen((open) => !open) : chain().setCallout().run()
                  }
                >
                  <PaintBucket size={18} />
                </IconButton>
                <Popover
                  open={colorsOpen}
                  placement={upward ? 'top-start' : 'bottom-start'}
                  className="z-50 w-[220px] p-3"
                >
                  <p className="mb-2 text-xs text-muted">{t('calloutColor')}</p>
                  <div className="grid grid-cols-5 gap-2">
                    {CALLOUT_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        title={t(`colors.${color}`)}
                        aria-label={t('colorCallout', { color: t(`colors.${color}`) })}
                        aria-pressed={state.calloutColor === color}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          chain().setCallout(color).run();
                          setColorsOpen(false);
                        }}
                        className={`callout-${color} h-7 w-7 rounded-full border-2 ${state.calloutColor === color ? 'border-ink' : 'border-line'}`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      chain().unsetCallout().run();
                      setColorsOpen(false);
                    }}
                    className="mt-3 text-xs text-muted hover:text-ink"
                  >
                    {t('removeCallout')}
                  </button>
                </Popover>
              </div>
              {onAddImage && (
                <IconButton title={t('insertImage')} onClick={onAddImage}>
                  <ImagePlus size={18} />
                </IconButton>
              )}
              <IconButton title={t('blockLink')} onClick={copyBlockLink}>
                <Anchor size={18} />
              </IconButton>
            </>
          )}
          <IconButton title={t('typography')} onClick={() => applyTypography(editor)}>
            <Pilcrow size={18} />
          </IconButton>
        </div>
      </LargeButtons.Provider>
      {!upward && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-canvas sm:hidden"
        />
      )}
    </>
  );
}

/** How many prompts there are (Editor.descriptionPrompts.p1…p12, in every language). */
const PROMPTS = 12;

/**
 * Under a photo post's description until it says enough to go out: a ring that fills as it's
 * written, and a playful nudge (a different one each time, picked once rather than on every key).
 * Only on the device, so the server never renders a different nudge to disagree with.
 */
function DescriptionNudge({ chars, show }: { chars: number; show: boolean }) {
  const t = useTranslations('Editor');
  // Picked once for the visit, so it stays the same each time it comes back.
  const [prompt] = useState(() => 1 + Math.floor(Math.random() * PROMPTS));
  // Fades in once writing begins, and out when there's enough (or the text is cleared).
  const { mounted, state } = usePresence(show, 200);
  if (!mounted) return null;
  const share = Math.min(1, chars / MIN_DESCRIPTION_CHARS);
  const radius = 7;
  const around = 2 * Math.PI * radius;
  return (
    <p
      data-state={state}
      className="mt-3 flex items-start gap-2 text-sm text-muted"
      // Inline, so the fade never waits on a stylesheet.
      style={{ opacity: state === 'open' ? 1 : 0, transition: 'opacity 200ms ease-out' }}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 18 18"
        role="progressbar"
        aria-label={t('descriptionProgress')}
        aria-valuemin={0}
        aria-valuemax={MIN_DESCRIPTION_CHARS}
        aria-valuenow={Math.min(chars, MIN_DESCRIPTION_CHARS)}
        className="mt-px shrink-0 -rotate-90"
      >
        <circle cx="9" cy="9" r={radius} fill="none" strokeWidth="2" className="stroke-line" />
        <circle
          cx="9"
          cy="9"
          r={radius}
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={around}
          strokeDashoffset={around * (1 - share)}
          className="stroke-accent transition-[stroke-dashoffset] duration-200"
        />
      </svg>
      <span className="text-ink/80">
        {t(`descriptionPrompts.p${prompt}` as 'descriptionPrompts.p1')}
      </span>
    </p>
  );
}
