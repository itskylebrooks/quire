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

import { loadUnreadCount } from '@features/notifications/actions';

export type HeaderPanelId = 'notifications' | 'account';

type ShellState = {
  signedIn: boolean;
  panel: HeaderPanelId | null;
  openPanel: (panel: HeaderPanelId) => void;
  togglePanel: (panel: HeaderPanelId) => void;
  closePanel: () => void;
  /** The search popup. */
  search: boolean;
  openSearch: () => void;
  closeSearch: () => void;
  unread: number;
  setUnread: (count: number) => void;
};

const ShellContext = createContext<ShellState | null>(null);

const POLL_MS = 60_000;

/**
 * App-wide UI state shared by the header and the left menu: which header panel is open and
 * the unread notification count, refreshed every minute and whenever the tab regains focus.
 */
export function ShellProvider({
  signedIn,
  initialUnread,
  children,
}: {
  signedIn: boolean;
  initialUnread: number;
  children: ReactNode;
}) {
  const [panel, setPanel] = useState<HeaderPanelId | null>(null);
  const [unread, setUnread] = useState(initialUnread);
  const [search, setSearch] = useState(false);
  const openSearch = useCallback(() => {
    setPanel(null);
    setSearch(true);
  }, []);
  const closeSearch = useCallback(() => setSearch(false), []);

  // A new server render (navigation, refresh) brings a fresh count.
  useEffect(() => setUnread(initialUnread), [initialUnread]);

  // Cmd/Ctrl+K: the search popup, from anywhere. The editor keeps it for links (it handles
  // it first).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      if (event.defaultPrevented || event.altKey || event.shiftKey) return;
      if ((event.target as HTMLElement | null)?.closest?.('.ProseMirror')) return;
      event.preventDefault();
      openSearch();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openSearch]);

  useEffect(() => {
    if (!signedIn) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void loadUnreadCount().then(setUnread);
    };
    const timer = setInterval(refresh, POLL_MS);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [signedIn]);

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
      search,
      openSearch,
      closeSearch,
      unread,
      setUnread,
    }),
    [signedIn, panel, openPanel, togglePanel, closePanel, search, openSearch, closeSearch, unread],
  );
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellState {
  const value = useContext(ShellContext);
  if (!value) throw new Error('useShell must be used inside ShellProvider');
  return value;
}
