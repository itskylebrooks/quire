'use client';

import {
  ArrowUp,
  Ban,
  ChevronDown,
  CornerUpLeft,
  EyeOff,
  MoreHorizontal,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTimeZone, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useRef, useState, useTransition } from 'react';

import type { Comment, CommentSort } from '@features/posts/types';
import type { Profile } from '@features/profiles/types';
import { profileName } from '@features/profiles/types';
import {
  addComment,
  deleteComment,
  editComment,
  toggleCommentLike,
} from '@features/comments/actions';
import { formatPostDate } from '@shared/lib/format-date';
import { blogPath } from '@shared/lib/paths';
import { Avatar } from '@features/profiles/avatar';
import { useDismiss } from '@shared/ui/use-dismiss';

import { BlockDialog } from '@features/moderation/block-dialog';
import { moderateComment } from '@features/moderation/moderator-actions';
import { ModeratorDialog } from '@features/moderation/moderator-dialog';
import { ReportDialog } from '@features/moderation/report-dialog';

import { CommentBody } from './comment-body';
import { buildThreads, countComments } from './threads';
import { Popover } from '@shared/ui/popover';
import { useLoginHref } from '@shared/lib/use-login-href';

/** Threads shown at first, and added by each "Show more". */
const THREADS_PER_PAGE = 20;

/** Mirrors MAX_COMMENTS in queries.ts (a server-only module). */
const MAX_COMMENTS = 1000;

type Props = {
  postId: string;
  comments: Comment[];
  viewer: Profile | null;
  /** The post's author may delete any comment on it. */
  postAuthorId: string;
  open: boolean;
  /** Moderators can remove any comment from here. */
  moderator?: boolean;
  /** The post's address: liking comments on a post opened by its link needs it. */
};

export function CommentsSection({
  postId,
  comments,
  viewer,
  postAuthorId,
  open,
  moderator = false,
}: Props) {
  const t = useTranslations('Comments');
  const [sort, setSort] = useState<CommentSort>('date');
  const loginHref = useLoginHref();
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);
  const closeSort = useCallback(() => setSortOpen(false), []);
  useDismiss(sortRef, sortOpen, closeSort);

  const [shown, setShown] = useState(THREADS_PER_PAGE);
  const threads = useMemo(() => buildThreads(comments, sort), [comments, sort]);
  const visible = threads.slice(0, shown);
  const hidden = threads.length - visible.length;
  const total = countComments(threads);
  const heading = total === 0 ? t('leaveComment') : t('count', { count: total });

  return (
    <section id="comments" className="mt-8 border-t border-line pt-6" aria-label={t('label')}>
      <div ref={sortRef} className="relative mb-4 inline-block">
        <button
          type="button"
          onClick={() => total > 1 && setSortOpen((value) => !value)}
          className="flex items-center gap-1 text-2xl font-bold"
          aria-expanded={sortOpen}
        >
          {heading}
          {total > 1 && (
            <ChevronDown
              size={18}
              aria-hidden
              className={`transition-transform duration-200 ${sortOpen ? 'rotate-180' : ''}`}
            />
          )}
        </button>
        <Popover open={sortOpen} placement="bottom-start" className="w-36 p-1 text-sm">
          {(['date', 'likes'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setSort(option);
                setSortOpen(false);
              }}
              className={`block w-full rounded-md px-3 py-1.5 text-left hover:bg-line/50 ${sort === option ? 'font-medium' : 'text-muted'}`}
            >
              {option === 'date' ? t('byDate') : t('byLikes')}
            </button>
          ))}
        </Popover>
      </div>

      <ul className="space-y-1">
        {visible.map((thread) => (
          <li key={thread.id}>
            <CommentItem
              comment={thread}
              postId={postId}
              viewer={viewer}
              postAuthorId={postAuthorId}
              moderator={moderator}
              canReply={open}
              replyToId={thread.id}
            />
            {thread.replies.length > 0 && (
              <ul className="ml-4 space-y-1 border-l border-dashed border-line pl-4">
                {thread.replies.map((reply) => (
                  <li key={reply.id}>
                    <CommentItem
                      comment={reply}
                      postId={postId}
                      viewer={viewer}
                      postAuthorId={postAuthorId}
                      moderator={moderator}
                      canReply={open && !thread.deleted && thread.moderation === 'visible'}
                      replyToId={thread.id}
                      replyingTo={thread.author}
                    />
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>

      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setShown((count) => count + THREADS_PER_PAGE)}
          className="mt-2 w-full rounded-lg border border-line py-2 text-sm text-muted transition-colors hover:border-muted hover:text-ink"
        >
          {t('showMore', { count: Math.min(hidden, THREADS_PER_PAGE) })}
        </button>
      )}
      {comments.length >= MAX_COMMENTS && (
        <p className="mt-2 text-center text-sm text-muted">
          {t('showingFirst', { count: MAX_COMMENTS })}
        </p>
      )}

      <div className="mt-4">
        {!open ? (
          <p className="text-sm text-muted">{t('closed')}</p>
        ) : viewer ? (
          <CommentForm
            postId={postId}
            parentId={null}
            viewer={viewer}
            // Your new comment goes to the end: show every thread so it is on screen.
            onPosted={() => setShown(Number.MAX_SAFE_INTEGER)}
          />
        ) : (
          <p className="rounded-xl border border-line px-4 py-5 text-center text-sm text-muted">
            {t.rich('signIn', {
              link: (chunks) => (
                <Link href={loginHref} className="text-accent">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        )}
      </div>
    </section>
  );
}

type ItemProps = {
  comment: Comment;
  postId: string;
  viewer: Profile | null;
  postAuthorId: string;
  canReply: boolean;
  replyToId: number;
  replyingTo?: Profile;
  moderator: boolean;
};

function CommentItem({
  comment,
  postId,
  viewer,
  postAuthorId,
  moderator,
  canReply,
  replyToId,
  replyingTo,
}: ItemProps) {
  const t = useTranslations('Comments');
  const locale = useLocale();
  const timeZone = useTimeZone();
  const router = useRouter();
  const loginHref = useLoginHref();
  const [mode, setMode] = useState<'view' | 'edit' | 'reply' | 'confirm-delete'>('view');
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<'report' | 'block' | 'moderate' | null>(null);
  const [liked, setLiked] = useState(comment.likedByViewer);
  const [likes, setLikes] = useState(comment.likeCount);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const menuRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useDismiss(menuRef, menuOpen, closeMenu);

  // Placeholder author of a comment whose account was deleted (see comments/queries.ts).
  const deletedAuthor = comment.author.id === 'deleted';
  const isAuthor = viewer?.id === comment.author.id;
  const canDelete = isAuthor || viewer?.id === postAuthorId;
  // Others' comments can be reported, and their authors blocked.
  const canReport = !!viewer && !isAuthor && !deletedAuthor;
  const canModerate = moderator && !isAuthor;
  // Comments shown without their words, and why.
  const hiddenNote = comment.deleted
    ? t('deleted')
    : comment.moderation === 'removed'
      ? t('removed')
      : comment.moderation === 'pending'
        ? t('pending')
        : comment.authorSuspended
          ? t('authorSuspended')
          : comment.blockedAuthor
            ? t('blocked')
            : null;

  const like = () => {
    if (!viewer) {
      router.push(loginHref);
      return;
    }
    // A second tap before the first answers would undo it with stale numbers.
    if (pending) return;
    setLiked(!liked);
    setLikes(likes + (liked ? -1 : 1));
    startTransition(async () => {
      const result = await toggleCommentLike(comment.id);
      if (!result.ok || result.liked === liked) {
        // Failed, or another tab already had it the other way: show the server's state.
        setLiked(liked);
        setLikes(likes);
        if (result.ok) router.refresh();
      }
    });
  };

  const remove = () =>
    startTransition(async () => {
      const result = await deleteComment(comment.id);
      if (result.ok) {
        setMode('view');
        router.refresh();
      } else setError(result.error);
    });

  const actionClass = 'rounded-md px-2 py-1 text-[13px] text-muted hover:bg-line/50 hover:text-ink';

  return (
    <div id={`c_${comment.id}`} className="scroll-mt-20 rounded-xl px-2 py-3 target:bg-line/40">
      <div className="flex items-center gap-2.5">
        {deletedAuthor ? (
          <Avatar profile={comment.author} size={32} />
        ) : (
          <Link href={blogPath(comment.author.handle)}>
            <Avatar profile={comment.author} size={32} />
          </Link>
        )}
        <div className="min-w-0 text-sm">
          {deletedAuthor ? (
            <span className="font-semibold text-muted">{t('deletedAccount')}</span>
          ) : (
            <Link href={blogPath(comment.author.handle)} className="font-semibold">
              {profileName(comment.author)}
            </Link>
          )}
          {replyingTo && (
            <span className="ml-2 inline-flex items-center gap-1 text-muted">
              <CornerUpLeft size={12} aria-hidden /> {profileName(replyingTo)}
            </span>
          )}
          <a
            href={`#c_${comment.id}`}
            className="block text-xs text-muted"
            suppressHydrationWarning
          >
            {formatPostDate(new Date(comment.createdAt), { locale, timeZone })}
            {comment.edited && ` · ${t('edited')}`}
          </a>
        </div>
      </div>

      {mode === 'edit' && viewer ? (
        <div className="mt-2">
          <CommentForm
            postId={postId}
            parentId={null}
            viewer={viewer}
            editing={{ id: comment.id, body: comment.body }}
            onDone={() => setMode('view')}
          />
        </div>
      ) : hiddenNote ? (
        <p className="mt-2 text-[15px] italic text-muted">{hiddenNote}</p>
      ) : (
        <CommentBody body={comment.body} mentions={comment.mentions} />
      )}

      {mode !== 'edit' && !hiddenNote && (
        <div className="mt-1 flex items-center gap-1">
          {canReply && (
            <button
              type="button"
              className={actionClass}
              onClick={() =>
                viewer ? setMode(mode === 'reply' ? 'view' : 'reply') : router.push(loginHref)
              }
            >
              {t('reply')}
            </button>
          )}
          <button
            type="button"
            className={`${actionClass} ${liked ? 'text-accent' : ''}`}
            aria-pressed={liked}
            onClick={like}
          >
            {likes > 0 ? t('likes', { count: likes }) : t('like')}
          </button>
          {(isAuthor || canDelete || canReport || canModerate) && (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                className={actionClass}
                aria-label={t('moreActions')}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((value) => !value)}
              >
                <MoreHorizontal size={16} />
              </button>
              <Popover open={menuOpen} placement="bottom-start" className="w-44 p-1 text-sm">
                {isAuthor && (
                  <button
                    type="button"
                    className="block w-full rounded-md px-3 py-1.5 text-left hover:bg-line/50"
                    onClick={() => {
                      setMenuOpen(false);
                      setMode('edit');
                    }}
                  >
                    {t('edit')}
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    className="block w-full rounded-md px-3 py-1.5 text-left text-danger hover:bg-line/50"
                    onClick={() => {
                      setMenuOpen(false);
                      setMode('confirm-delete');
                    }}
                  >
                    <Trash2 size={15} aria-hidden className="mr-2 inline align-[-3px]" />
                    {t('delete')}
                  </button>
                )}
                {canModerate && (
                  <button
                    type="button"
                    className="block w-full rounded-md px-3 py-1.5 text-left text-danger hover:bg-line/50"
                    onClick={() => {
                      setMenuOpen(false);
                      setDialog('moderate');
                    }}
                  >
                    <EyeOff size={15} aria-hidden className="mr-2 inline align-[-3px]" />
                    {t('removeAsModerator')}
                  </button>
                )}
                {canReport && (
                  <>
                    <button
                      type="button"
                      className="block w-full rounded-md px-3 py-1.5 text-left hover:bg-line/50"
                      onClick={() => {
                        setMenuOpen(false);
                        setDialog('report');
                      }}
                    >
                      {t('report')}
                    </button>
                    <button
                      type="button"
                      className="block w-full truncate rounded-md px-3 py-1.5 text-left text-danger hover:bg-line/50"
                      onClick={() => {
                        setMenuOpen(false);
                        setDialog('block');
                      }}
                    >
                      <Ban size={15} aria-hidden className="mr-2 inline align-[-3px]" />
                      {t('block', { handle: comment.author.handle })}
                    </button>
                  </>
                )}
              </Popover>
              {canModerate && (
                <ModeratorDialog
                  open={dialog === 'moderate'}
                  onClose={() => setDialog(null)}
                  onDone={() => router.refresh()}
                  danger
                  withRule
                  title={t('removeTitle')}
                  description={t('removeDescription')}
                  confirmLabel={t('removeConfirm')}
                  onConfirm={(reason, _days, _comments, rule) =>
                    moderateComment(comment.id, true, reason, rule)
                  }
                />
              )}
              {canReport && (
                <>
                  <ReportDialog
                    open={dialog === 'report'}
                    onClose={() => setDialog(null)}
                    target={{ type: 'comment', id: String(comment.id) }}
                    subject={t('thisComment')}
                  />
                  <BlockDialog
                    open={dialog === 'block'}
                    onClose={() => setDialog(null)}
                    profile={comment.author}
                    blocked={false}
                  />
                </>
              )}
            </div>
          )}
        </div>
      )}

      {mode === 'confirm-delete' && !comment.deleted && (
        <div className="mt-2 flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm">
          <span className="flex-1">{t('confirmDelete')}</span>
          <button
            type="button"
            className="text-muted hover:text-ink"
            onClick={() => setMode('view')}
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            disabled={pending}
            className="font-medium text-danger"
            onClick={remove}
          >
            <Trash2 size={14} aria-hidden className="mr-1 inline align-[-3px]" />
            {t('delete')}
          </button>
        </div>
      )}
      {error && <p className="mt-1 text-sm text-danger error-mark">{error}</p>}

      {mode === 'reply' && viewer && (
        <div className="motion-reveal mt-2">
          <CommentForm
            postId={postId}
            parentId={replyToId}
            viewer={viewer}
            autoFocus
            onDone={() => setMode('view')}
          />
        </div>
      )}
    </div>
  );
}

type FormProps = {
  onPosted?: () => void;
  postId: string;
  parentId: number | null;
  viewer: Profile;
  editing?: { id: number; body: string };
  autoFocus?: boolean;
  onDone?: () => void;
};

function CommentForm({
  postId,
  parentId,
  viewer,
  editing,
  autoFocus,
  onDone,
  onPosted,
}: FormProps) {
  const t = useTranslations('Comments');
  const router = useRouter();
  const [body, setBody] = useState(editing?.body ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      setError(null);
      const result = editing
        ? await editComment(editing.id, body)
        : await addComment(postId, body, parentId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setBody('');
      onDone?.();
      onPosted?.();
      router.refresh();
      if (!editing && 'id' in result) {
        // Bring the new comment into view once the refreshed list renders.
        setTimeout(
          () => document.getElementById(`c_${result.id}`)?.scrollIntoView({ block: 'center' }),
          300,
        );
      }
    });

  return (
    <div>
      <div className="flex gap-3 rounded-xl border border-line p-3 focus-within:border-muted">
        <Avatar profile={viewer} size={32} />
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              (event.metaKey || event.ctrlKey) &&
              !pending &&
              body.trim()
            ) {
              submit();
            }
          }}
          autoFocus={autoFocus || !!editing}
          rows={editing ? 3 : 2}
          placeholder={parentId ? t('replyPlaceholder') : t('newPlaceholder')}
          aria-label={editing ? t('editLabel') : parentId ? t('reply') : t('newLabel')}
          className="min-h-[56px] flex-1 resize-y bg-transparent py-1 text-[15px] outline-none placeholder:text-muted"
        />
        <button
          type="button"
          onClick={submit}
          disabled={pending || !body.trim()}
          aria-label={editing ? t('save') : t('send')}
          className="self-end rounded-full bg-accent-fill p-2 text-on-accent disabled:opacity-40"
        >
          <ArrowUp size={16} />
        </button>
      </div>
      <div className="mt-1 flex items-center gap-3 text-sm">
        {onDone && (
          <button type="button" onClick={onDone} className="text-muted hover:text-ink">
            {t('cancel')}
          </button>
        )}
        {error && <span className="text-danger error-mark">{error}</span>}
      </div>
    </div>
  );
}
