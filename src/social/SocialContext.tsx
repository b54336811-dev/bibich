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
  AdminOverviewData,
  DirectMessage,
  DirectMessageInvite,
  FriendSummary,
  IncomingFriendRequest,
  OutgoingFriendRequest,
  SocialComment,
  SocialFollowUser,
  SocialNotification,
  SocialPollEvent,
  SocialPost,
  SocialProfile,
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

interface SafeFetchResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

async function safeApiRequest<T extends { ok?: boolean; error?: string }>(
  url: string,
  init?: RequestInit,
  retries = 1
): Promise<SafeFetchResult<T>> {
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol;
    if (proto === 'file:' || proto === 'content:') {
      return {
        ok: false,
        status: 0,
        data: null,
        error: 'أنت تفتح ملفاً محلياً — يرجى فتح التطبيق من الرابط الرسمي أو تثبيته كتطبيق ويب لتعمل الحسابات والأونلاين.',
      };
    }
  }

  let lastErrMsg = 'تعذر الاتصال بالسيرفر حالياً، حاول مرة أخرى.';
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        credentials: 'include',
        ...init,
      });
      const rawText = await res.text();
      let parsed: T | null = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText) as T;
        } catch {
          parsed = null;
        }
      }

      if (parsed && typeof parsed === 'object') {
        if (!res.ok || parsed.ok === false) {
          if (res.status >= 502 && res.status <= 504 && attempt < retries) {
            await new Promise((r) => window.setTimeout(r, 600));
            continue;
          }
          return {
            ok: false,
            status: res.status,
            data: parsed,
            error: parsed.error || `حدث خطأ من السيرفر (${res.status}).`,
          };
        }
        return { ok: true, status: res.status, data: parsed };
      }

      if (res.status >= 502 && res.status <= 504 && attempt < retries) {
        await new Promise((r) => window.setTimeout(r, 600));
        continue;
      }

      return {
        ok: false,
        status: res.status,
        data: null,
        error:
          res.status >= 500
            ? `السيرفر قيد التحديث لحظياً (${res.status}) — أعد المحاولة بعد ثوانٍ.`
            : `استجابة غير متوقعة من السيرفر (${res.status}).`,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, status: 0, data: null, error: 'aborted' };
      }
      lastErrMsg =
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? 'لا يوجد اتصال بالإنترنت حالياً — تحقق من الشبكة.'
          : 'تعذر الوصول إلى السيرفر لحظياً، تأكد من الاتصال وحاول مجدداً.';
      if (attempt < retries) {
        await new Promise((r) => window.setTimeout(r, 600));
        continue;
      }
    }
  }

  return { ok: false, status: 0, data: null, error: lastErrMsg };
}

export interface UploadedMediaFile {
  url: string;
  kind: 'image' | 'video';
  size: number;
}

interface SocialContextValue {
  user: SocialUser | null;
  friends: FriendSummary[];
  incomingRequests: IncomingFriendRequest[];
  outgoingRequests: OutgoingFriendRequest[];
  messagesByFriend: Record<string, DirectMessage[]>;
  notifications: SocialNotification[];
  unreadNotificationsCount: number;
  totalUnread: number;
  authModalOpen: boolean;
  chatModalOpen: boolean;
  activeChatFriendId: string | null;
  socialToast: string | null;
  chatError: string | null;
  activeInviteContext: DirectMessageInvite | null;
  setActiveInviteContext: (invite: DirectMessageInvite | null) => void;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  openChatModal: (friendId?: string) => void;
  closeChatModal: () => void;
  showToast: (msg: string) => void;
  login: (username: string, password: string) => Promise<string | null>;
  register: (username: string, displayName: string, password: string) => Promise<string | null>;
  registerEmail: (email: string, displayName: string, password: string, username?: string) => Promise<string | null>;
  requestPhoneOtp: (phone: string) => Promise<{ ok: boolean; phone?: string; previewOtp?: string; error?: string }>;
  verifyPhoneOtp: (phone: string, code: string, displayName?: string) => Promise<string | null>;
  connectProvider: (provider: 'google' | 'facebook', email: string, displayName?: string) => Promise<string | null>;
  getOAuthStartUrl: (provider: 'google' | 'facebook') => Promise<{ configured: boolean; url?: string }>;
  logout: () => Promise<void>;
  refreshOverview: () => Promise<void>;
  searchUsers: (query: string) => Promise<UserSearchResult[]>;
  sendFriendRequest: (targetUserId: string) => Promise<'requested' | 'accepted' | 'already_friends' | null>;
  respondFriendRequest: (fromUserId: string, action: 'accept' | 'decline') => Promise<void>;
  removeFriend: (friendId: string) => Promise<void>;
  loadMessages: (friendId: string) => Promise<void>;
  sendMessage: (toUserId: string, text: string, invite?: DirectMessageInvite) => Promise<boolean>;
  startDirectChatWithUser: (targetUser: SocialUser) => void;
  // BIBICH SOCIAL network endpoints
  uploadMediaFiles: (files: File[]) => Promise<{ files: UploadedMediaFile[]; error?: string }>;
  fetchSocialFeed: (params: {
    sort?: 'latest' | 'popular';
    kind?: 'all' | 'post' | 'video';
    authorId?: string;
    q?: string;
    offset?: number;
    limit?: number;
  }) => Promise<{ posts: SocialPost[]; total: number; hasMore: boolean; error?: string }>;
  createSocialPost: (payload: {
    kind: 'post' | 'video';
    title?: string;
    text?: string;
    caption?: string;
    images?: string[];
    videoUrl?: string;
    thumbnailUrl?: string;
    durationSec?: number;
  }) => Promise<{ post?: SocialPost; error?: string }>;
  updateSocialPost: (
    postId: string,
    payload: { title?: string; text?: string; caption?: string }
  ) => Promise<{ post?: SocialPost; error?: string }>;
  deleteSocialPost: (postId: string, adminToken?: string) => Promise<string | null>;
  toggleLikePost: (postId: string) => Promise<{ liked: boolean; likesCount: number } | null>;
  addCommentToPost: (
    postId: string,
    text: string,
    parentId?: string
  ) => Promise<{ comment?: SocialComment; commentsCount?: number; error?: string }>;
  recordPostView: (postId: string) => Promise<number | null>;
  recordPostShare: (postId: string) => Promise<number | null>;
  fetchUserProfile: (userId: string) => Promise<{ profile: SocialProfile; posts: SocialPost[] } | null>;
  updateMyProfile: (payload: {
    displayName?: string;
    bio?: string;
    avatarUrl?: string;
    coverUrl?: string;
    coverTheme?: string;
  }) => Promise<string | null>;
  toggleFollowUser: (userId: string) => Promise<{ following: boolean; followersCount: number } | null>;
  toggleBlockUser: (userId: string) => Promise<boolean | null>;
  fetchFollowsOverview: () => Promise<{
    followers: SocialFollowUser[];
    following: SocialFollowUser[];
    discover: SocialFollowUser[];
  }>;
  fetchNotifications: () => Promise<void>;
  markNotificationsRead: () => Promise<void>;
  submitReport: (targetType: 'post' | 'user', targetId: string, reason: string) => Promise<string | null>;
  getAdminStatus: (adminToken?: string) => Promise<{ configuredViaEnv: boolean; claimed: boolean; isAdmin: boolean }>;
  claimAdminPasscode: (passcode: string) => Promise<{ adminToken?: string; error?: string }>;
  loginAdminPasscode: (passcode: string) => Promise<{ adminToken?: string; error?: string }>;
  fetchAdminOverview: (adminToken: string) => Promise<{ data?: AdminOverviewData; error?: string }>;
  resolveAdminReport: (
    adminToken: string,
    reportId: string,
    action: 'delete_post' | 'ban_user' | 'dismiss'
  ) => Promise<string | null>;
  toggleBanUserAdmin: (adminToken: string, userId: string) => Promise<{ banned?: boolean; error?: string }>;
  dismissToast: () => void;
  clearChatError: () => void;
}

const SocialContext = createContext<SocialContextValue | null>(null);

export function SocialProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;

  const [user, setUser] = useState<SocialUser | null>(null);
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<IncomingFriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<OutgoingFriendRequest[]>([]);
  const [messagesByFriend, setMessagesByFriend] = useState<Record<string, DirectMessage[]>>({});
  const [notifications, setNotifications] = useState<SocialNotification[]>([]);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [chatModalOpen, setChatModalOpen] = useState(false);
  const [activeChatFriendId, setActiveChatFriendId] = useState<string | null>(null);
  const [socialToast, setSocialToast] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [activeInviteContext, setActiveInviteContext] = useState<DirectMessageInvite | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const activeFriendRef = useRef<string | null>(null);
  activeFriendRef.current = chatModalOpen ? activeChatFriendId : null;

  const pushToast = useCallback((msg: string) => {
    setSocialToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setSocialToast(null), 4500);
  }, []);

  const authApiCall = useCallback(
    async <T extends { ok?: boolean; error?: string }>(
      url: string,
      init?: RequestInit,
      retries = 1
    ) => {
      const t = tokenRef.current;
      const headers = new Headers(init?.headers ?? {});
      if (t) headers.set('Authorization', `Bearer ${t}`);
      if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return safeApiRequest<T>(url, { ...init, headers }, retries);
    },
    []
  );

  const applyOverview = useCallback((data: OverviewResponse) => {
    if (data.token) {
      tokenRef.current = data.token;
      setToken(data.token);
    }
    if (data.user) setUser(data.user);
    if (Array.isArray(data.friends)) setFriends(data.friends);
    if (Array.isArray(data.incomingRequests)) setIncomingRequests(data.incomingRequests);
    if (Array.isArray(data.outgoingRequests)) setOutgoingRequests(data.outgoingRequests);
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!tokenRef.current) return;
    const res = await authApiCall<{ ok: boolean; error?: string; notifications?: SocialNotification[] }>(
      '/api/social/notifications',
      undefined,
      0
    );
    if (res.ok && res.data && Array.isArray(res.data.notifications)) {
      setNotifications(res.data.notifications);
    }
  }, [authApiCall]);

  useEffect(() => {
    let cancelled = false;
    const restoreSession = async () => {
      const res = await safeApiRequest<OverviewResponse>('/api/auth/me', undefined, 0);
      if (!cancelled && res.ok && res.data) {
        applyOverview(res.data);
        void fetchNotifications();
      }
    };
    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, [applyOverview, fetchNotifications]);

  const refreshOverview = useCallback(async () => {
    if (!tokenRef.current) return;
    const res = await authApiCall<OverviewResponse>('/api/auth/me', undefined, 0);
    if (res.ok && res.data) {
      applyOverview(res.data);
    }
  }, [authApiCall, applyOverview]);

  const loadMessages = useCallback(
    async (friendId: string) => {
      if (!tokenRef.current || !friendId) return;
      const res = await authApiCall<{ ok: boolean; error?: string; messages?: DirectMessage[] }>(
        `/api/dm/messages?friendId=${encodeURIComponent(friendId)}`,
        undefined,
        0
      );
      if (res.ok && res.data && Array.isArray(res.data.messages)) {
        const serverMsgs = res.data.messages;
        setMessagesByFriend((prev) => ({ ...prev, [friendId]: serverMsgs }));
        setFriends((prev) =>
          prev.map((f) =>
            f.id === friendId
              ? {
                  ...f,
                  unreadCount: 0,
                  lastMessage: serverMsgs.length > 0 ? serverMsgs[serverMsgs.length - 1] : f.lastMessage,
                }
              : f
          )
        );
      }
    },
    [authApiCall]
  );

  // Real-time long-poll listener while signed in
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let abortCtrl: AbortController | null = null;
    void fetchNotifications();

    const runPoll = async () => {
      while (!cancelled && tokenRef.current) {
        abortCtrl = new AbortController();
        const res = await authApiCall<{ ok: boolean; error?: string; events?: SocialPollEvent[] }>(
          '/api/social/poll',
          { signal: abortCtrl.signal },
          0
        );
        if (cancelled) break;
        if (res.status === 401) break;
        if (res.ok && res.data && Array.isArray(res.data.events) && res.data.events.length > 0) {
          for (const ev of res.data.events) {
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
            } else if (ev.type === 'notification:new') {
              setNotifications((prev) => [ev.notification, ...prev].slice(0, 60));
            }
          }
        } else if (!res.ok) {
          await new Promise((r) => window.setTimeout(r, 1500));
        }
      }
    };

    void runPoll();
    const bgSync = window.setInterval(() => {
      void refreshOverview();
    }, 15000);

    return () => {
      cancelled = true;
      abortCtrl?.abort();
      window.clearInterval(bgSync);
    };
  }, [token, authApiCall, loadMessages, pushToast, refreshOverview, fetchNotifications]);

  // Guaranteed fast fallback sync whenever chat modal is open
  useEffect(() => {
    if (!token || !chatModalOpen) return;
    void refreshOverview();
    if (activeChatFriendId) {
      void loadMessages(activeChatFriendId);
    }
    const overviewTimer = window.setInterval(() => {
      void refreshOverview();
    }, 4500);
    const msgTimer = window.setInterval(() => {
      if (activeFriendRef.current) {
        void loadMessages(activeFriendRef.current);
      }
    }, 2500);

    return () => {
      window.clearInterval(overviewTimer);
      window.clearInterval(msgTimer);
    };
  }, [token, chatModalOpen, activeChatFriendId, refreshOverview, loadMessages]);

  const login = async (username: string, password: string): Promise<string | null> => {
    const cleanUser = username.replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '').trim();
    const res = await safeApiRequest<OverviewResponse>(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      },
      1
    );
    if (!res.ok || !res.data || !res.data.token) {
      return res.error ?? 'تعذر تسجيل الدخول.';
    }
    applyOverview(res.data);
    setAuthModalOpen(false);
    pushToast(`مرحباً بعودتك يا ${res.data.user?.displayName ?? cleanUser}!`);
    return null;
  };

  const register = async (
    username: string,
    displayName: string,
    password: string
  ): Promise<string | null> => {
    const cleanUser = username.replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '').trim().replace(/\s+/g, '_');
    const cleanDisplay = (displayName || username).trim();
    const res = await safeApiRequest<OverviewResponse>(
      '/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, displayName: cleanDisplay, password }),
      },
      1
    );
    if (!res.ok || !res.data || !res.data.token) {
      return res.error ?? 'تعذر إنشاء الحساب.';
    }
    applyOverview(res.data);
    setAuthModalOpen(false);
    pushToast(`تم إنشاء حسابك بنجاح يا ${res.data.user?.displayName ?? cleanDisplay}!`);
    return null;
  };

  const registerEmail = async (
    email: string,
    displayName: string,
    password: string,
    username?: string
  ): Promise<string | null> => {
    const res = await safeApiRequest<OverviewResponse>(
      '/api/auth/register-email',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, displayName, password, username }),
      },
      1
    );
    if (!res.ok || !res.data || !res.data.token) {
      return res.error ?? 'تعذر إنشاء الحساب بالبريد.';
    }
    applyOverview(res.data);
    setAuthModalOpen(false);
    pushToast(`أهلاً بك في BIBICH يا ${res.data.user?.displayName ?? displayName}!`);
    return null;
  };

  const requestPhoneOtp = async (phone: string) => {
    const res = await safeApiRequest<{
      ok: boolean;
      phone?: string;
      previewOtp?: string;
      error?: string;
    }>(
      '/api/auth/phone/request-otp',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      },
      1
    );
    if (!res.ok || !res.data) {
      return { ok: false, error: res.error ?? 'تعذر إرسال رمز التحقق.' };
    }
    return {
      ok: true,
      phone: res.data.phone,
      previewOtp: res.data.previewOtp,
    };
  };

  const verifyPhoneOtp = async (
    phone: string,
    code: string,
    displayName?: string
  ): Promise<string | null> => {
    const res = await safeApiRequest<OverviewResponse>(
      '/api/auth/phone/verify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, code, displayName }),
      },
      1
    );
    if (!res.ok || !res.data || !res.data.token) {
      return res.error ?? 'تعذر التحقق من الرمز.';
    }
    applyOverview(res.data);
    setAuthModalOpen(false);
    pushToast(`مرحباً بك يا ${res.data.user?.displayName ?? 'عضو BIBICH'}!`);
    return null;
  };

  const connectProvider = async (
    provider: 'google' | 'facebook',
    email: string,
    displayName?: string
  ): Promise<string | null> => {
    const res = await safeApiRequest<OverviewResponse>(
      '/api/auth/provider-connect',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, email, displayName }),
      },
      1
    );
    if (!res.ok || !res.data || !res.data.token) {
      return res.error ?? 'تعذر ربط الحساب.';
    }
    applyOverview(res.data);
    setAuthModalOpen(false);
    pushToast(`تم الدخول بنجاح عبر ${provider === 'google' ? 'Google' : 'Facebook'}!`);
    return null;
  };

  const getOAuthStartUrl = async (provider: 'google' | 'facebook') => {
    const res = await safeApiRequest<{
      ok: boolean;
      configured?: boolean;
      url?: string;
    }>(`/api/oauth/${provider}/url`, undefined, 0);
    if (!res.ok || !res.data) return { configured: false };
    return {
      configured: Boolean(res.data.configured && res.data.url),
      url: res.data.url,
    };
  };

  const logout = async () => {
    await authApiCall<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, 0);
    tokenRef.current = null;
    setToken(null);
    setUser(null);
    setFriends([]);
    setIncomingRequests([]);
    setOutgoingRequests([]);
    setMessagesByFriend({});
    setNotifications([]);
    setActiveChatFriendId(null);
    setChatError(null);
    setChatModalOpen(false);
  };

  const searchUsers = useCallback(
    async (query: string): Promise<UserSearchResult[]> => {
      if (!tokenRef.current) return [];
      const res = await authApiCall<{ ok: boolean; error?: string; results?: UserSearchResult[] }>(
        `/api/users/search?q=${encodeURIComponent(query)}`,
        undefined,
        0
      );
      return res.ok && res.data && Array.isArray(res.data.results) ? res.data.results : [];
    },
    [authApiCall]
  );

  const sendFriendRequest = async (
    targetUserId: string
  ): Promise<'requested' | 'accepted' | 'already_friends' | null> => {
    if (!tokenRef.current) {
      setAuthModalOpen(true);
      return null;
    }
    const res = await authApiCall<{
      ok: boolean;
      error?: string;
      status?: 'requested' | 'accepted' | 'already_friends';
    }>(
      '/api/friends/request',
      {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      },
      1
    );
    if (!res.ok || !res.data) {
      if (res.error) setChatError(res.error);
      return null;
    }
    if (res.data.status === 'accepted') {
      pushToast('أصبحتما صديقين الآن!');
    } else if (res.data.status === 'requested') {
      pushToast('تم إرسال طلب الصداقة.');
    }
    await refreshOverview();
    return res.data.status ?? null;
  };

  const respondFriendRequest = async (fromUserId: string, action: 'accept' | 'decline') => {
    const res = await authApiCall<OverviewResponse>(
      '/api/friends/respond',
      {
        method: 'POST',
        body: JSON.stringify({ fromUserId, action }),
      },
      1
    );
    if (res.ok && res.data) {
      applyOverview(res.data);
      if (action === 'accept') {
        setActiveChatFriendId(fromUserId);
        void loadMessages(fromUserId);
        pushToast('تم قبول طلب الصداقة! يمكنك الدردشة واللعب معاً الآن.');
      }
    } else if (res.error) {
      setChatError(res.error);
    }
  };

  const removeFriend = async (friendId: string) => {
    const res = await authApiCall<OverviewResponse>(
      `/api/friends/${encodeURIComponent(friendId)}`,
      { method: 'DELETE' },
      0
    );
    if (res.ok && res.data) {
      applyOverview(res.data);
      if (activeChatFriendId === friendId) {
        setActiveChatFriendId(null);
      }
    }
  };

  const sendMessage = async (
    toUserId: string,
    text: string,
    invite?: DirectMessageInvite
  ): Promise<boolean> => {
    if (!tokenRef.current) return false;
    setChatError(null);
    const res = await authApiCall<{ ok: boolean; error?: string; message?: DirectMessage }>(
      '/api/dm/send',
      {
        method: 'POST',
        body: JSON.stringify({ toUserId, text, invite }),
      },
      1
    );
    if (!res.ok || !res.data || !res.data.message) {
      setChatError(res.error ?? 'تعذر إرسال الرسالة، حاول مرة أخرى.');
      return false;
    }
    const msg = res.data.message;
    setMessagesByFriend((prev) => {
      const existing = prev[toUserId] ?? [];
      if (existing.some((m) => m.id === msg.id)) return prev;
      return { ...prev, [toUserId]: [...existing, msg] };
    });
    setFriends((prev) =>
      prev
        .map((f) => (f.id === toUserId ? { ...f, lastMessage: msg } : f))
        .sort((a, b) => (b.lastMessage?.createdAt ?? 0) - (a.lastMessage?.createdAt ?? 0))
    );
    return true;
  };

  const startDirectChatWithUser = useCallback(
    (targetUser: SocialUser) => {
      if (!tokenRef.current) {
        setAuthModalOpen(true);
        return;
      }
      setFriends((prev) => {
        if (prev.some((f) => f.id === targetUser.id)) return prev;
        return [{ ...targetUser, lastMessage: null, unreadCount: 0 }, ...prev];
      });
      setActiveChatFriendId(targetUser.id);
      void loadMessages(targetUser.id);
    },
    [loadMessages]
  );

  const openChatModal = (friendId?: string) => {
    if (!tokenRef.current) {
      setAuthModalOpen(true);
      return;
    }
    setChatError(null);
    if (friendId === '') {
      setActiveChatFriendId(null);
    } else if (friendId) {
      setActiveChatFriendId(friendId);
      void loadMessages(friendId);
    }
    setChatModalOpen(true);
  };

  // =========================================================================
  // BIBICH SOCIAL Content & Interaction Actions
  // =========================================================================

  const uploadMediaFiles = useCallback(
    async (files: File[]): Promise<{ files: UploadedMediaFile[]; error?: string }> => {
      if (!tokenRef.current) {
        setAuthModalOpen(true);
        return { files: [], error: 'سجّل دخولك أولاً لرفع الملفات.' };
      }
      const fd = new FormData();
      for (const f of files) fd.append('files', f);
      const res = await authApiCall<{ ok: boolean; files?: UploadedMediaFile[]; error?: string }>(
        '/api/social/upload',
        { method: 'POST', body: fd },
        0
      );
      if (!res.ok || !res.data || !Array.isArray(res.data.files)) {
        return { files: [], error: res.error ?? 'تعذر رفع الملف.' };
      }
      return { files: res.data.files };
    },
    [authApiCall]
  );

  const fetchSocialFeed = useCallback(
    async (params: {
      sort?: 'latest' | 'popular';
      kind?: 'all' | 'post' | 'video';
      authorId?: string;
      q?: string;
      offset?: number;
      limit?: number;
    }) => {
      const qs = new URLSearchParams();
      if (params.sort) qs.set('sort', params.sort);
      if (params.kind) qs.set('kind', params.kind);
      if (params.authorId) qs.set('authorId', params.authorId);
      if (params.q) qs.set('q', params.q);
      if (typeof params.offset === 'number') qs.set('offset', String(params.offset));
      if (typeof params.limit === 'number') qs.set('limit', String(params.limit));
      const res = await authApiCall<{
        ok: boolean;
        posts?: SocialPost[];
        total?: number;
        hasMore?: boolean;
        error?: string;
      }>(`/api/social/feed?${qs.toString()}`, undefined, 0);
      if (!res.ok || !res.data) {
        return { posts: [], total: 0, hasMore: false, error: res.error };
      }
      return {
        posts: res.data.posts ?? [],
        total: res.data.total ?? 0,
        hasMore: Boolean(res.data.hasMore),
      };
    },
    [authApiCall]
  );

  const createSocialPost = useCallback(
    async (payload: {
      kind: 'post' | 'video';
      title?: string;
      text?: string;
      caption?: string;
      images?: string[];
      videoUrl?: string;
      thumbnailUrl?: string;
      durationSec?: number;
    }) => {
      if (!tokenRef.current) {
        setAuthModalOpen(true);
        return { error: 'سجّل دخولك أولاً للنشر.' };
      }
      const res = await authApiCall<{ ok: boolean; post?: SocialPost; error?: string }>(
        '/api/social/posts',
        { method: 'POST', body: JSON.stringify(payload) },
        0
      );
      if (!res.ok || !res.data?.post) {
        return { error: res.error ?? 'تعذر نشر المحتوى.' };
      }
      pushToast(payload.kind === 'video' ? 'تم نشر الفيديو بنجاح!' : 'تم نشر منشورك بنجاح!');
      return { post: res.data.post };
    },
    [authApiCall, pushToast]
  );

  const updateSocialPost = useCallback(
    async (postId: string, payload: { title?: string; text?: string; caption?: string }) => {
      const res = await authApiCall<{ ok: boolean; post?: SocialPost; error?: string }>(
        `/api/social/posts/${encodeURIComponent(postId)}`,
        { method: 'PATCH', body: JSON.stringify(payload) },
        0
      );
      if (!res.ok || !res.data?.post) {
        return { error: res.error ?? 'تعذر تعديل المنشور.' };
      }
      pushToast('تم حفظ التعديلات.');
      return { post: res.data.post };
    },
    [authApiCall, pushToast]
  );

  const deleteSocialPost = useCallback(
    async (postId: string, adminToken?: string): Promise<string | null> => {
      const headers: Record<string, string> = {};
      if (adminToken) headers['X-Admin-Token'] = adminToken;
      const res = await authApiCall<{ ok: boolean; error?: string }>(
        `/api/social/posts/${encodeURIComponent(postId)}`,
        { method: 'DELETE', headers },
        0
      );
      if (!res.ok) return res.error ?? 'تعذر حذف المنشور.';
      pushToast('تم حذف المحتوى.');
      return null;
    },
    [authApiCall, pushToast]
  );

  const toggleLikePost = useCallback(
    async (postId: string) => {
      if (!tokenRef.current) {
        setAuthModalOpen(true);
        return null;
      }
      const res = await authApiCall<{
        ok: boolean;
        liked?: boolean;
        likesCount?: number;
      }>(`/api/social/posts/${encodeURIComponent(postId)}/like`, { method: 'POST' }, 0);
      if (!res.ok || !res.data) return null;
      return {
        liked: Boolean(res.data.liked),
        likesCount: res.data.likesCount ?? 0,
      };
    },
    [authApiCall]
  );

  const addCommentToPost = useCallback(
    async (postId: string, text: string, parentId?: string) => {
      if (!tokenRef.current) {
        setAuthModalOpen(true);
        return { error: 'سجّل دخولك للتعليق.' };
      }
      const res = await authApiCall<{
        ok: boolean;
        comment?: SocialComment;
        commentsCount?: number;
        error?: string;
      }>(
        `/api/social/posts/${encodeURIComponent(postId)}/comments`,
        { method: 'POST', body: JSON.stringify({ text, parentId }) },
        0
      );
      if (!res.ok || !res.data?.comment) {
        return { error: res.error ?? 'تعذر إرسال التعليق.' };
      }
      return { comment: res.data.comment, commentsCount: res.data.commentsCount };
    },
    [authApiCall]
  );

  const recordPostView = useCallback(
    async (postId: string) => {
      const res = await authApiCall<{ ok: boolean; views?: number }>(
        `/api/social/posts/${encodeURIComponent(postId)}/view`,
        { method: 'POST' },
        0
      );
      return res.ok && res.data && typeof res.data.views === 'number' ? res.data.views : null;
    },
    [authApiCall]
  );

  const recordPostShare = useCallback(
    async (postId: string) => {
      const res = await authApiCall<{ ok: boolean; shares?: number }>(
        `/api/social/posts/${encodeURIComponent(postId)}/share`,
        { method: 'POST' },
        0
      );
      return res.ok && res.data && typeof res.data.shares === 'number' ? res.data.shares : null;
    },
    [authApiCall]
  );

  const fetchUserProfile = useCallback(
    async (userId: string) => {
      const res = await authApiCall<{
        ok: boolean;
        profile?: SocialProfile;
        posts?: SocialPost[];
      }>(`/api/social/users/${encodeURIComponent(userId)}`, undefined, 0);
      if (!res.ok || !res.data?.profile) return null;
      return { profile: res.data.profile, posts: res.data.posts ?? [] };
    },
    [authApiCall]
  );

  const updateMyProfile = useCallback(
    async (payload: {
      displayName?: string;
      bio?: string;
      avatarUrl?: string;
      coverUrl?: string;
      coverTheme?: string;
    }) => {
      const res = await authApiCall<{ ok: boolean; user?: SocialUser; error?: string }>(
        '/api/social/profile',
        { method: 'PATCH', body: JSON.stringify(payload) },
        0
      );
      if (!res.ok || !res.data?.user) {
        return res.error ?? 'تعذر تحديث الملف الشخصي.';
      }
      setUser(res.data.user);
      pushToast('تم تحديث ملفك الشخصي بنجاح.');
      return null;
    },
    [authApiCall, pushToast]
  );

  const toggleFollowUser = useCallback(
    async (userId: string) => {
      if (!tokenRef.current) {
        setAuthModalOpen(true);
        return null;
      }
      const res = await authApiCall<{
        ok: boolean;
        following?: boolean;
        followersCount?: number;
      }>(`/api/social/users/${encodeURIComponent(userId)}/follow`, { method: 'POST' }, 0);
      if (!res.ok || !res.data) return null;
      return {
        following: Boolean(res.data.following),
        followersCount: res.data.followersCount ?? 0,
      };
    },
    [authApiCall]
  );

  const toggleBlockUser = useCallback(
    async (userId: string) => {
      if (!tokenRef.current) {
        setAuthModalOpen(true);
        return null;
      }
      const res = await authApiCall<{ ok: boolean; blocked?: boolean }>(
        `/api/social/users/${encodeURIComponent(userId)}/block`,
        { method: 'POST' },
        0
      );
      if (!res.ok || !res.data) return null;
      pushToast(res.data.blocked ? 'تم حظر المستخدم بنجاح.' : 'تم إلغاء الحظر.');
      return Boolean(res.data.blocked);
    },
    [authApiCall, pushToast]
  );

  const fetchFollowsOverview = useCallback(async () => {
    const res = await authApiCall<{
      ok: boolean;
      followers?: SocialFollowUser[];
      following?: SocialFollowUser[];
      discover?: SocialFollowUser[];
    }>('/api/social/follows', undefined, 0);
    if (!res.ok || !res.data) {
      return { followers: [], following: [], discover: [] };
    }
    return {
      followers: res.data.followers ?? [],
      following: res.data.following ?? [],
      discover: res.data.discover ?? [],
    };
  }, [authApiCall]);

  const markNotificationsRead = useCallback(async () => {
    if (!tokenRef.current) return;
    await authApiCall<{ ok: boolean }>('/api/social/notifications/read', { method: 'POST' }, 0);
    setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? Date.now() })));
  }, [authApiCall]);

  const submitReport = useCallback(
    async (targetType: 'post' | 'user', targetId: string, reason: string) => {
      if (!tokenRef.current) {
        setAuthModalOpen(true);
        return 'سجّل دخولك للإبلاغ.';
      }
      const res = await authApiCall<{ ok: boolean; error?: string }>(
        '/api/social/report',
        { method: 'POST', body: JSON.stringify({ targetType, targetId, reason }) },
        0
      );
      if (!res.ok) return res.error ?? 'تعذر إرسال البلاغ.';
      pushToast('تم إرسال البلاغ لفريق الإشراف بنجاح.');
      return null;
    },
    [authApiCall, pushToast]
  );

  const getAdminStatus = useCallback(
    async (adminToken?: string) => {
      const headers: Record<string, string> = {};
      if (adminToken) headers['X-Admin-Token'] = adminToken;
      const res = await safeApiRequest<{
        ok: boolean;
        configuredViaEnv?: boolean;
        claimed?: boolean;
        isAdmin?: boolean;
      }>('/api/social/admin/status', { headers }, 0);
      return {
        configuredViaEnv: Boolean(res.data?.configuredViaEnv),
        claimed: Boolean(res.data?.claimed),
        isAdmin: Boolean(res.data?.isAdmin),
      };
    },
    []
  );

  const claimAdminPasscode = useCallback(async (passcode: string) => {
    const res = await safeApiRequest<{ ok: boolean; adminToken?: string; error?: string }>(
      '/api/social/admin/claim',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      },
      0
    );
    if (!res.ok || !res.data?.adminToken) {
      return { error: res.error ?? 'تعذر تفعيل رمز المشرف.' };
    }
    return { adminToken: res.data.adminToken };
  }, []);

  const loginAdminPasscode = useCallback(async (passcode: string) => {
    const res = await safeApiRequest<{ ok: boolean; adminToken?: string; error?: string }>(
      '/api/social/admin/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      },
      0
    );
    if (!res.ok || !res.data?.adminToken) {
      return { error: res.error ?? 'رمز المشرف غير صحيح.' };
    }
    return { adminToken: res.data.adminToken };
  }, []);

  const fetchAdminOverview = useCallback(async (adminToken: string) => {
    const res = await safeApiRequest<{
      ok: boolean;
      stats?: AdminOverviewData['stats'];
      reports?: AdminOverviewData['reports'];
      users?: AdminOverviewData['users'];
      error?: string;
    }>(
      '/api/social/admin/overview',
      { headers: { 'X-Admin-Token': adminToken } },
      0
    );
    if (!res.ok || !res.data?.stats) {
      return { error: res.error ?? 'تعذر تحميل لوحة المشرف.' };
    }
    return {
      data: {
        stats: res.data.stats,
        reports: res.data.reports ?? [],
        users: res.data.users ?? [],
      },
    };
  }, []);

  const resolveAdminReport = useCallback(
    async (
      adminToken: string,
      reportId: string,
      action: 'delete_post' | 'ban_user' | 'dismiss'
    ) => {
      const res = await safeApiRequest<{ ok: boolean; error?: string }>(
        `/api/social/admin/reports/${encodeURIComponent(reportId)}/resolve`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Admin-Token': adminToken },
          body: JSON.stringify({ action }),
        },
        0
      );
      return res.ok ? null : res.error ?? 'تعذر تنفيذ الإجراء.';
    },
    []
  );

  const toggleBanUserAdmin = useCallback(async (adminToken: string, userId: string) => {
    const res = await safeApiRequest<{ ok: boolean; banned?: boolean; error?: string }>(
      `/api/social/admin/users/${encodeURIComponent(userId)}/ban`,
      {
        method: 'POST',
        headers: { 'X-Admin-Token': adminToken },
      },
      0
    );
    if (!res.ok) return { error: res.error ?? 'تعذر تغيير حالة الحساب.' };
    return { banned: Boolean(res.data?.banned) };
  }, []);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => n.readAt === null).length,
    [notifications]
  );

  const totalUnread = useMemo(
    () => friends.reduce((acc, f) => acc + f.unreadCount, 0) + incomingRequests.length,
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
        notifications,
        unreadNotificationsCount,
        totalUnread,
        authModalOpen,
        chatModalOpen,
        activeChatFriendId,
        socialToast,
        chatError,
        activeInviteContext,
        setActiveInviteContext,
        openAuthModal: () => setAuthModalOpen(true),
        closeAuthModal: () => setAuthModalOpen(false),
        openChatModal,
        closeChatModal: () => setChatModalOpen(false),
        showToast: pushToast,
        login,
        register,
        registerEmail,
        requestPhoneOtp,
        verifyPhoneOtp,
        connectProvider,
        getOAuthStartUrl,
        logout,
        refreshOverview,
        searchUsers,
        sendFriendRequest,
        respondFriendRequest,
        removeFriend,
        loadMessages,
        sendMessage,
        startDirectChatWithUser,
        uploadMediaFiles,
        fetchSocialFeed,
        createSocialPost,
        updateSocialPost,
        deleteSocialPost,
        toggleLikePost,
        addCommentToPost,
        recordPostView,
        recordPostShare,
        fetchUserProfile,
        updateMyProfile,
        toggleFollowUser,
        toggleBlockUser,
        fetchFollowsOverview,
        fetchNotifications,
        markNotificationsRead,
        submitReport,
        getAdminStatus,
        claimAdminPasscode,
        loginAdminPasscode,
        fetchAdminOverview,
        resolveAdminReport,
        toggleBanUserAdmin,
        dismissToast: () => setSocialToast(null),
        clearChatError: () => setChatError(null),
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
