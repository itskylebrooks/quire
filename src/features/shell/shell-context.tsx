'use client';

import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useRouter } from 'next/navigation';

import { loadUnreadCounts } from '@features/notifications/actions';
import { EXPLORE_FIELD_ID } from '@features/search/query';
import { useFeature } from '@shared/ui/features';

export type HeaderPanelId = 'notifications' | 'account';

type ShellState = {
  signedIn: boolean;
  panel: HeaderPanelId | null;
  openPanel: (panel: HeaderPanelId) => void;
  togglePanel: (panel: HeaderPanelId) => void;
  closePanel: () => void;
  unread: number;
  setUnread: (count: number) => void;
  /** Conversations with something new in them: the dot by Messages. */
  unreadMessages: number;
  /** Ask the server for both counts now (after reading a conversation, say). */
  refreshUnread: () => void;
  /** The invite dialog (features/invites), opened from the account pop-up, the blog or home. */
  inviting: boolean;
  setInviting: (open: boolean) => void;
};

const ShellContext = createContext<ShellState | null>(null);

const POLL_MS = 60_000;

/**
 * App-wide UI state shared by the header and the left menu: which header panel is open and
 * the unread counts (the bell's, and conversations with new messages), refreshed every minute
 * and whenever the tab regains focus.
 */
export function ShellProvider({
  signedIn,
  initialUnread,
  initialUnreadMessages = 0,
  children,
}: {
  signedIn: boolean;
  initialUnread: number;
  initialUnreadMessages?: number;
  children: ReactNode;
}) {
  const [panel, setPanel] = useState<HeaderPanelId | null>(null);
  const [unread, setUnread] = useState(initialUnread);
  const [unreadMessages, setUnreadMessages] = useState(initialUnreadMessages);
  const [inviting, setInviting] = useState(false);
  const router = useRouter();
  const explore = useFeature('explore');

  // A new server render (navigation, refresh) brings fresh counts.
  useEffect(() => setUnread(initialUnread), [initialUnread]);
  useEffect(() => setUnreadMessages(initialUnreadMessages), [initialUnreadMessages]);

  const refreshUnread = useCallback(() => {
    // Offline or a hiccup: keep the last counts rather than fail loudly every minute.
    loadUnreadCounts().then(
      (counts) => {
        setUnread(counts.notifications);
        setUnreadMessages(counts.messages);
      },
      () => undefined,
    );
  }, []);

  // Cmd/Ctrl+K: search, from anywhere: Explore, or its field when already there. The editor
  // keeps it for links (it handles it first). Nothing while Explore is hidden.
  useEffect(() => {
    if (!explore) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      if (event.defaultPrevented || event.altKey || event.shiftKey) return;
      if ((event.target as HTMLElement | null)?.closest?.('.ProseMirror')) return;
      event.preventDefault();
      setPanel(null);
      const field = document.getElementById(EXPLORE_FIELD_ID);
      if (field) field.focus();
      else router.push('/explore');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [router, explore]);

  useEffect(() => {
    if (!signedIn) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') refreshUnread();
    };
    const timer = setInterval(refresh, POLL_MS);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [signedIn, refreshUnread]);

  const openPanel = useCallback((id: HeaderPanelId) => setPanel(id), []);
  const togglePanel = useCallback(
    (id: HeaderPanelId) => setPanel((current) => (current === id ? null : id)),
    [],
  );
  const closePanel = useCallback(() => setPanel(null), []);

  const value = useMemo(
    () => ({
      signedIn,
      panel,
      openPanel,
      togglePanel,
      closePanel,
      unread,
      setUnread,
      unreadMessages,
      refreshUnread,
      inviting,
      setInviting,
    }),
    [
      signedIn,
      panel,
      openPanel,
      togglePanel,
      closePanel,
      unread,
      unreadMessages,
      refreshUnread,
      inviting,
    ],
  );
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellState {
  const value = useContext(ShellContext);
  if (!value) throw new Error('useShell must be used inside ShellProvider');
  return value;
}
