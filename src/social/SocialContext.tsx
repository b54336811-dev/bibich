import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  DirectMessage,
  DirectMessageInvite,
  FriendSummary,
  IncomingFriendRequest,
  OutgoingFriendRequest,
  SocialPollEvent,
  SocialUser,
  UserSearchResult,
} from './types';

interface OverviewResponse {
  ok: boolean;
  token?: string;
  user?: SocialUser;
  friends?: FriendSummary[];
  incomingRequests?: IncomingFriendRequest[];
  outgoingRequests?: OutgoingFriendRequest[];
  error?: string;
}

interface SocialContextValue {
  user: SocialUser | null;
  friends: FriendSummary[];
  incomingRequests: IncomingFriendRequest[];
  outgoingRequests: OutgoingFriendRequest[];
  messagesByFriend: Record<string, DirectMessage[]>;
  totalUnread: number;
  authModalOpen: boolean;
  chatModalOpen: boolean;
  activeChatFriendId: string | null;
  socialToast: string | null;
  activeInviteContext: DirectMessageInvite | null;
  setActiveInviteContext: (invite: DirectMessageInvite | null) => void;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  openChatModal: (friendId?: string) => void;
  closeChatModal: () => void;
  login: (username: string, password: string) => Promise<string | null>;
  register: (username: string, displayName: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
  refreshOverview: () => Promise<void>;
  searchUsers: (query: string) => Promise<UserSearchResult[]>;
  sendFriendRequest: (targetUserId: string) => Promise<'requested' | 'accepted' | 'already_friends' | null>;
  respondFriendRequest: (fromUserId: string, action: 'accept' | 'decline') => Promise<void>;
  removeFriend: (friendId: string) => Promise<void>;
  loadMessages: (friendId: string) => Promise<void>;
  sendMessage: (toUserId: string, text: string, invite?: DirectMessageInvite) => Promise<boolean>;
  dismissToast: () => void;
}

const SocialContext = createContext<SocialContextValue | null>(null);

export function SocialProvider({ children }: { children: ReactNode }) {
  // Token kept strictly in React memory per security guidelines
  const [token, setToken] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;

  const [user, setUser] = useState<SocialUser | null>(null);
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<IncomingFriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<OutgoingFriendRequest[]>([]);
  const [messagesByFriend, setMessagesByFriend] = useState<Record<string, DirectMessage[]>>({});

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [chatModalOpen, setChatModalOpen] = useState(false);
  const [activeChatFriendId, setActiveChatFriendId] = useState<string | null>(null);
  const [socialToast, setSocialToast] = useState<string | null>(null);
  const [activeInviteContext, setActiveInviteContext] = useState<DirectMessageInvite | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const activeFriendRef = useRef<string | null>(null);
  activeFriendRef.current = chatModalOpen ? activeChatFriendId : null;

  const pushToast = useCallback((msg: string) => {
    setSocialToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setSocialToast(null), 4500);
  }, []);

  const authFetch = useCallback(async (url: string, init?: RequestInit) => {
    const t = tokenRef.current;
    const headers = new Headers(init?.headers ?? {});
    if (t) headers.set('Authorization', `Bearer ${t}`);
    if (init?.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(url, { ...init, headers });
  }, []);

  const applyOverview = useCallback((data: OverviewResponse) => {
    if (data.user) setUser(data.user);
    if (Array.isArray(data.friends)) setFriends(data.friends);
    if (Array.isArray(data.incomingRequests)) setIncomingRequests(data.incomingRequests);
    if (Array.isArray(data.outgoingRequests)) setOutgoingRequests(data.outgoingRequests);
  }, []);

  const refreshOverview = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const res = await authFetch('/api/auth/me');
      if (!res.ok) return;
      const data = (await res.json()) as OverviewResponse;
      if (data.ok) applyOverview(data);
    } catch {
      // Ignore transient refresh error
    }
  }, [authFetch, applyOverview]);

  const loadMessages = useCallback(
    async (friendId: string) => {
      if (!tokenRef.current) return;
      try {
        const res = await authFetch(`/api/dm/messages?friendId=${encodeURIComponent(friendId)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { ok: boolean; messages?: DirectMessage[] };
        if (data.ok && Array.isArray(data.messages)) {
          setMessagesByFriend((prev) => ({ ...prev, [friendId]: data.messages! }));
          setFriends((prev) =>
            prev.map((f) => (f.id === friendId ? { ...f, unreadCount: 0 } : f))
          );
        }
      } catch {
        // Ignore transient network error
      }
    },
    [authFetch]
  );

  // Real-time long-poll listener while signed in
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let abortCtrl: AbortController | null = null;

    const runPoll = async () => {
      while (!cancelled && tokenRef.current) {
        abortCtrl = new AbortController();
        try {
          const res = await authFetch('/api/social/poll', { signal: abortCtrl.signal });
          if (res.status === 401) break;
          if (res.ok) {
            const data = (await res.json()) as { ok: boolean; events?: SocialPollEvent[] };
            if (Array.isArray(data.events) && data.events.length > 0) {
              for (const ev of data.events) {
                if (ev.type === 'dm:new') {
                  const friendId = ev.from.id;
                  const isOpenHere = activeFriendRef.current === friendId;
                  setMessagesByFriend((prev) => {
                    const list = prev[friendId] ?? [];
                    if (list.some((m) => m.id === ev.message.id)) return prev;
                    return { ...prev, [friendId]: [...list, ev.message] };
                  });
                  setFriends((prev) => {
                    const exists = prev.some((f) => f.id === friendId);
                    const nextUnread = isOpenHere ? 0 : 1;
                    if (!exists) {
                      return [
                        {
                          ...ev.from,
                          lastMessage: ev.message,
                          unreadCount: nextUnread,
                        },
                        ...prev,
                      ];
                    }
                    return prev
                      .map((f) =>
                        f.id === friendId
                          ? {
                              ...f,
                              online: true,
                              lastMessage: ev.message,
                              unreadCount: isOpenHere ? 0 : f.unreadCount + 1,
                            }
                          : f
                      )
                      .sort((a, b) => (b.lastMessage?.createdAt ?? 0) - (a.lastMessage?.createdAt ?? 0));
                  });
                  if (isOpenHere) {
                    void loadMessages(friendId);
                  } else {
                    pushToast(`رسالة جديدة من ${ev.from.displayName}: ${ev.message.text}`);
                  }
                } else if (ev.type === 'friend:request') {
                  pushToast(`لديك طلب صداقة جديد من ${ev.from.displayName}`);
                  void refreshOverview();
                } else if (ev.type === 'friend:accepted') {
                  pushToast(`وافق ${ev.by.displayName} على طلب الصداقة! يمكنك مراسلته الآن.`);
                  void refreshOverview();
                } else if (ev.type === 'friend:removed') {
                  void refreshOverview();
                }
              }
            }
          }
        } catch {
          if (cancelled) break;
          await new Promise((r) => window.setTimeout(r, 1200));
        }
      }
    };

    void runPoll();
    const onlineRefresh = window.setInterval(() => {
      void refreshOverview();
    }, 25000);

    return () => {
      cancelled = true;
      abortCtrl?.abort();
      window.clearInterval(onlineRefresh);
    };
  }, [token, authFetch, loadMessages, pushToast, refreshOverview]);

  const login = async (username: string, password: string): Promise<string | null> => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as OverviewResponse;
      if (!res.ok || !data.ok || !data.token) {
        return data.error ?? 'تعذر تسجيل الدخول.';
      }
      tokenRef.current = data.token;
      setToken(data.token);
      applyOverview(data);
      setAuthModalOpen(false);
      pushToast(`مرحباً بعودتك يا ${data.user?.displayName ?? username}!`);
      return null;
    } catch {
      return 'تعذر الاتصال بالسيرفر حالياً.';
    }
  };

  const register = async (
    username: string,
    displayName: string,
    password: string
  ): Promise<string | null> => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, displayName, password }),
      });
      const data = (await res.json()) as OverviewResponse;
      if (!res.ok || !data.ok || !data.token) {
        return data.error ?? 'تعذر إنشاء الحساب.';
      }
      tokenRef.current = data.token;
      setToken(data.token);
      applyOverview(data);
      setAuthModalOpen(false);
      pushToast(`تم إنشاء حسابك بنجاح يا ${data.user?.displayName ?? displayName}!`);
      return null;
    } catch {
      return 'تعذر الاتصال بالسيرفر حالياً.';
    }
  };

  const logout = async () => {
    try {
      await authFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
    tokenRef.current = null;
    setToken(null);
    setUser(null);
    setFriends([]);
    setIncomingRequests([]);
    setOutgoingRequests([]);
    setMessagesByFriend({});
    setActiveChatFriendId(null);
    setChatModalOpen(false);
  };

  const searchUsers = async (query: string): Promise<UserSearchResult[]> => {
    if (!tokenRef.current) return [];
    try {
      const res = await authFetch(`/api/users/search?q=${encodeURIComponent(query)}`);
      if (!res.ok) return [];
      const data = (await res.json()) as { ok: boolean; results?: UserSearchResult[] };
      return data.ok && Array.isArray(data.results) ? data.results : [];
    } catch {
      return [];
    }
  };

  const sendFriendRequest = async (
    targetUserId: string
  ): Promise<'requested' | 'accepted' | 'already_friends' | null> => {
    if (!tokenRef.current) {
      setAuthModalOpen(true);
      return null;
    }
    try {
      const res = await authFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        ok: boolean;
        status?: 'requested' | 'accepted' | 'already_friends';
      };
      if (data.status === 'accepted') {
        pushToast('أصبحتما صديقين الآن!');
      } else if (data.status === 'requested') {
        pushToast('تم إرسال طلب الصداقة.');
      }
      await refreshOverview();
      return data.status ?? null;
    } catch {
      return null;
    }
  };

  const respondFriendRequest = async (fromUserId: string, action: 'accept' | 'decline') => {
    try {
      const res = await authFetch('/api/friends/respond', {
        method: 'POST',
        body: JSON.stringify({ fromUserId, action }),
      });
      const data = (await res.json()) as OverviewResponse;
      if (res.ok && data.ok) {
        applyOverview(data);
        if (action === 'accept') {
          pushToast('تم قبول طلب الصداقة! يمكنك الدردشة واللعب معاً الآن.');
        }
      }
    } catch {
      // Ignore error
    }
  };

  const removeFriend = async (friendId: string) => {
    try {
      const res = await authFetch(`/api/friends/${encodeURIComponent(friendId)}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as OverviewResponse;
      if (res.ok && data.ok) {
        applyOverview(data);
        if (activeChatFriendId === friendId) {
          setActiveChatFriendId(null);
        }
      }
    } catch {
      // Ignore error
    }
  };

  const sendMessage = async (
    toUserId: string,
    text: string,
    invite?: DirectMessageInvite
  ): Promise<boolean> => {
    if (!tokenRef.current) return false;
    try {
      const res = await authFetch('/api/dm/send', {
        method: 'POST',
        body: JSON.stringify({ toUserId, text, invite }),
      });
      const data = (await res.json()) as { ok: boolean; message?: DirectMessage };
      if (!res.ok || !data.ok || !data.message) return false;
      const msg = data.message;
      setMessagesByFriend((prev) => ({
        ...prev,
        [toUserId]: [...(prev[toUserId] ?? []), msg],
      }));
      setFriends((prev) =>
        prev
          .map((f) => (f.id === toUserId ? { ...f, lastMessage: msg } : f))
          .sort((a, b) => (b.lastMessage?.createdAt ?? 0) - (a.lastMessage?.createdAt ?? 0))
      );
      return true;
    } catch {
      return false;
    }
  };

  const openChatModal = (friendId?: string) => {
    if (!tokenRef.current) {
      setAuthModalOpen(true);
      return;
    }
    if (friendId) {
      setActiveChatFriendId(friendId);
      void loadMessages(friendId);
    } else if (!activeChatFriendId && friends.length > 0) {
      setActiveChatFriendId(friends[0].id);
      void loadMessages(friends[0].id);
    }
    setChatModalOpen(true);
  };

  const totalUnread = useMemo(
    () =>
      friends.reduce((acc, f) => acc + f.unreadCount, 0) + incomingRequests.length,
    [friends, incomingRequests]
  );

  return (
    <SocialContext.Provider
      value={{
        user,
        friends,
        incomingRequests,
        outgoingRequests,
        messagesByFriend,
        totalUnread,
        authModalOpen,
        chatModalOpen,
        activeChatFriendId,
        socialToast,
        activeInviteContext,
        setActiveInviteContext,
        openAuthModal: () => setAuthModalOpen(true),
        closeAuthModal: () => setAuthModalOpen(false),
        openChatModal,
        closeChatModal: () => setChatModalOpen(false),
        login,
        register,
        logout,
        refreshOverview,
        searchUsers,
        sendFriendRequest,
        respondFriendRequest,
        removeFriend,
        loadMessages,
        sendMessage,
        dismissToast: () => setSocialToast(null),
      }}
    >
      {children}
    </SocialContext.Provider>
  );
}

export function useSocial() {
  const ctx = useContext(SocialContext);
  if (!ctx) {
    throw new Error('useSocial must be used within SocialProvider');
  }
  return ctx;
}
