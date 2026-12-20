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
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  BLUEPRINT_LIMITS,
  db,
  deterministicPairId,
  googleProvider,
  handleFirestoreError,
  logFirestoreError,
  OperationType,
  validateSafeMediaUrl,
} from '../firebase/config';
import type {
  AdminOverviewData,
  AdminReportView,
  AdminUserView,
  DirectMessage,
  DirectMessageInvite,
  FriendSummary,
  IncomingFriendRequest,
  OutgoingFriendRequest,
  SocialComment,
  SocialFollowUser,
  SocialNotification,
  SocialPost,
  SocialProfile,
  SocialUser,
  UserSearchResult,
} from './types';

export interface UploadedMediaFile {
  url: string;
  kind: 'image' | 'video';
  size: number;
}

const AVATAR_PALETTE = [
  '#8B5CF6',
  '#3B82F6',
  '#06B6D4',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#F43F5E',
];

function pickAvatarColor(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function makeUsernameFromFirebase(fbUser: FirebaseUser): string {
  const base = (fbUser.email?.split('@')[0] || fbUser.displayName || 'bibich_user')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 18);
  const suffix = fbUser.uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 5).toLowerCase();
  const raw = `${base.length >= 3 ? base : 'player'}_${suffix}`;
  return raw.slice(0, BLUEPRINT_LIMITS.usernameMax);
}

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function randomId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

interface ProfileDocData {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarUrl?: string;
  coverUrl?: string;
  coverTheme?: string;
  bio?: string;
  verified?: boolean;
  banned?: boolean;
  online?: boolean;
  followersCount?: number;
  followingCount?: number;
  postsCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

function profileDocToUser(d: ProfileDocData): SocialUser {
  return {
    id: d.id,
    username: d.username,
    displayName: d.displayName,
    avatarColor: d.avatarColor || '#8B5CF6',
    online: Boolean(d.online),
    bio: d.bio || '',
    avatarUrl: d.avatarUrl || undefined,
    coverUrl: d.coverUrl || undefined,
    coverTheme: d.coverTheme || 'cosmic-violet',
    verified: Boolean(d.verified),
    banned: Boolean(d.banned),
    authProvider: 'google',
  };
}

interface PostDocData {
  authorId: string;
  authorDisplayName: string;
  authorUsername: string;
  authorAvatarColor: string;
  authorAvatarUrl?: string;
  authorVerified?: boolean;
  kind: 'post' | 'video';
  title?: string;
  text: string;
  caption?: string;
  images?: string[];
  videoUrl?: string;
  thumbnailUrl?: string;
  durationSec?: number;
  likesCount?: number;
  views?: number;
  shares?: number;
  commentsCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface CommentDocData {
  authorId: string;
  authorDisplayName: string;
  authorUsername: string;
  authorAvatarColor: string;
  authorAvatarUrl?: string;
  parentId?: string;
  text: string;
  createdAt?: unknown;
}

interface SafeFetchResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

const LOCAL_TOKEN_STORAGE_KEY = 'bibich_session_token';

function readStoredLocalToken(): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(LOCAL_TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

function writeStoredLocalToken(token: string | null) {
  try {
    if (typeof window === 'undefined') return;
    if (token) window.localStorage.setItem(LOCAL_TOKEN_STORAGE_KEY, token);
    else window.localStorage.removeItem(LOCAL_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

async function safeLocalFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<SafeFetchResult<T>> {
  try {
    const headers = new Headers(options.headers);
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const res = await fetch(path, {
      ...options,
      headers,
      credentials: 'include',
    });
    const text = await res.text();
    let parsed: (T & { ok?: boolean; error?: string }) | null = null;
    if (text) {
      try {
        parsed = JSON.parse(text) as T & { ok?: boolean; error?: string };
      } catch {
        parsed = null;
      }
    }
    if (!res.ok || (parsed && parsed.ok === false)) {
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: parsed?.error || 'تعذر إتمام الطلب الآن. حاول مرة أخرى.',
      };
    }
    return { ok: true, status: res.status, data: parsed };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'تعذر الاتصال بالخادم. تحقق من اتصالك وأعد المحاولة.',
    };
  }
}

async function uploadToLocalMediaEndpoint(
  files: File[],
  token?: string | null
): Promise<SafeFetchResult<{ ok: boolean; files?: UploadedMediaFile[]; error?: string }>> {
  try {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch('/api/social/upload', {
      method: 'POST',
      body: fd,
      headers,
      credentials: 'include',
    });
    const text = await res.text();
    let parsed: { ok: boolean; files?: UploadedMediaFile[]; error?: string } | null = null;
    if (text) {
      try {
        parsed = JSON.parse(text) as { ok: boolean; files?: UploadedMediaFile[]; error?: string };
      } catch {
        parsed = null;
      }
    }
    if (!res.ok || !parsed || parsed.ok === false) {
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: parsed?.error || 'تعذر رفع الملف إلى الخادم المؤقت. يمكنك لصق رابط صورة أو فيديو خارجي (https://).',
      };
    }
    return { ok: true, status: res.status, data: parsed };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'تعذر الوصول إلى نقطة رفع الملفات. يمكنك لصق رابط مباشر (https://) للنشر السحابي الدائم.',
    };
  }
}

interface SocialContextValue {
  user: SocialUser | null;
  firebaseReady: boolean;
  isCloudSignedIn: boolean;
  isCloudAdmin: boolean;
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
  loginWithGoogle: () => Promise<string | null>;
  login: (username: string, password: string) => Promise<string | null>;
  register: (
    username: string,
    displayName: string,
    password: string,
    extra?: { age?: number; bio?: string; avatarColor?: string; avatarFile?: File | null }
  ) => Promise<string | null>;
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
    age?: number | null;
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
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [localToken, setLocalToken] = useState<string | null>(() => readStoredLocalToken());
  const localTokenRef = useRef<string | null>(localToken);
  localTokenRef.current = localToken;
  const [user, setUser] = useState<SocialUser | null>(null);
  const userRef = useRef<SocialUser | null>(null);
  userRef.current = user;

  const isLocalMode = useCallback(() => Boolean(localTokenRef.current && !auth.currentUser), []);

  const applyLocalOverview = useCallback((data: Record<string, unknown>) => {
    if (data.user && typeof data.user === 'object') {
      setUser(data.user as SocialUser);
    }
    if (Array.isArray(data.friends)) {
      setFriends(data.friends as FriendSummary[]);
      setFriendIds(new Set((data.friends as FriendSummary[]).map((f) => f.id)));
    }
    if (Array.isArray(data.incomingRequests)) {
      setIncomingRequests(data.incomingRequests as IncomingFriendRequest[]);
    }
    if (Array.isArray(data.outgoingRequests)) {
      setOutgoingRequests(data.outgoingRequests as OutgoingFriendRequest[]);
    }
  }, []);

  const [isCloudAdmin, setIsCloudAdmin] = useState(false);
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<IncomingFriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<OutgoingFriendRequest[]>([]);
  const [messagesByFriend, setMessagesByFriend] = useState<Record<string, DirectMessage[]>>({});
  const [notifications, setNotifications] = useState<SocialNotification[]>([]);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());
  const [knownThreads, setKnownThreads] = useState<Map<string, { peerId: string; lastText: string; lastSenderId: string; updatedAt: number }>>(new Map());
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());

  const profileCacheRef = useRef<Map<string, SocialUser>>(new Map());

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [chatModalOpen, setChatModalOpen] = useState(false);
  const [activeChatFriendId, setActiveChatFriendId] = useState<string | null>(null);
  const [socialToast, setSocialToast] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [activeInviteContext, setActiveInviteContext] = useState<DirectMessageInvite | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const initialNotifLoadRef = useRef(true);

  const pushToast = useCallback((msg: string) => {
    setSocialToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setSocialToast(null), 4500);
  }, []);

  const getCachedProfile = useCallback(async (uid: string): Promise<SocialUser | null> => {
    const cached = profileCacheRef.current.get(uid);
    if (cached) return cached;
    try {
      const snap = await getDoc(doc(db, 'publicProfiles', uid));
      if (!snap.exists()) return null;
      const su = profileDocToUser(snap.data() as ProfileDocData);
      profileCacheRef.current.set(uid, su);
      return su;
    } catch (err) {
      logFirestoreError(err, OperationType.GET, `publicProfiles/${uid}`);
      return null;
    }
  }, []);

  const ensureCloudProfile = useCallback(async (u: FirebaseUser): Promise<SocialUser | null> => {
    const profRef = doc(db, 'publicProfiles', u.uid);
    const privRef = doc(db, 'users', u.uid, 'private', 'info');
    try {
      const existing = await getDoc(profRef);
      let socialUser: SocialUser;
      if (!existing.exists()) {
        const displayName = (u.displayName || u.email?.split('@')[0] || 'لاعب BIBICH')
          .trim()
          .slice(0, BLUEPRINT_LIMITS.displayNameMax);
        const username = makeUsernameFromFirebase(u);
        const avatarColor = pickAvatarColor(u.uid);
        const safeAvatar = validateSafeMediaUrl(u.photoURL);
        const payload: Record<string, unknown> = {
          id: u.uid,
          username,
          displayName,
          avatarColor,
          coverTheme: 'cosmic-violet',
          bio: '',
          verified: false,
          banned: false,
          online: true,
          followersCount: 0,
          followingCount: 0,
          postsCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (safeAvatar) payload.avatarUrl = safeAvatar;
        await setDoc(profRef, payload);
        socialUser = {
          id: u.uid,
          username,
          displayName,
          avatarColor,
          online: true,
          bio: '',
          avatarUrl: safeAvatar,
          coverTheme: 'cosmic-violet',
          verified: false,
          banned: false,
          authProvider: 'google',
        };
      } else {
        const data = existing.data() as ProfileDocData;
        socialUser = profileDocToUser({ ...data, online: true });
        try {
          await updateDoc(profRef, { online: true, updatedAt: serverTimestamp() });
        } catch {
          // Non-fatal presence update
        }
      }

      if (u.email) {
        const privSnap = await getDoc(privRef);
        if (!privSnap.exists()) {
          await setDoc(privRef, {
            uid: u.uid,
            email: u.email.slice(0, 160),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      profileCacheRef.current.set(u.uid, socialUser);
      return socialUser;
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `publicProfiles/${u.uid}`);
      return null;
    }
  }, []);

  // Firebase Auth Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setFbUser(nextUser);
      initialNotifLoadRef.current = true;
      seenNotifIdsRef.current.clear();

      if (!nextUser) {
        if (!localTokenRef.current) {
          setUser(null);
          setIsCloudAdmin(false);
          setFriends([]);
          setIncomingRequests([]);
          setOutgoingRequests([]);
          setMessagesByFriend({});
          setNotifications([]);
          setFollowingIds(new Set());
          setBlockedIds(new Set());
          setFriendIds(new Set());
          setKnownThreads(new Map());
        }
        setFirebaseReady(true);
        return;
      }

      if (localTokenRef.current) {
        localTokenRef.current = null;
        setLocalToken(null);
        writeStoredLocalToken(null);
      }

      const adminClaim = Boolean(nextUser.emailVerified && nextUser.email === ADMIN_EMAIL);
      setIsCloudAdmin(adminClaim);
      setAuthModalOpen(false);

      const loaded = await ensureCloudProfile(nextUser);
      if (loaded) {
        setUser(loaded);
      }
      setFirebaseReady(true);
    });
    return () => unsub();
  }, [ensureCloudProfile]);

  // Restore direct account session (username/password) when not signed in via Google
  useEffect(() => {
    if (!firebaseReady || fbUser || !localToken) return;
    let cancelled = false;
    void (async () => {
      const res = await safeLocalFetch<Record<string, unknown>>('/api/auth/me', {}, localToken);
      if (cancelled) return;
      if (!res.ok || !res.data) {
        if (res.status === 401) {
          localTokenRef.current = null;
          setLocalToken(null);
          writeStoredLocalToken(null);
          setUser(null);
        }
        return;
      }
      if (typeof res.data.token === 'string') {
        localTokenRef.current = res.data.token;
        setLocalToken(res.data.token);
        writeStoredLocalToken(res.data.token);
      }
      applyLocalOverview(res.data);
      const nRes = await safeLocalFetch<{ notifications?: SocialNotification[] }>(
        '/api/social/notifications',
        {},
        typeof res.data.token === 'string' ? res.data.token : localToken
      );
      if (!cancelled && nRes.ok && Array.isArray(nRes.data?.notifications)) {
        setNotifications(nRes.data.notifications);
      }
    })();

    const timer = window.setInterval(() => {
      if (cancelled || !localTokenRef.current || auth.currentUser) return;
      void safeLocalFetch<{ notifications?: SocialNotification[] }>(
        '/api/social/notifications',
        {},
        localTokenRef.current
      ).then((nRes) => {
        if (!cancelled && nRes.ok && Array.isArray(nRes.data?.notifications)) {
          setNotifications(nRes.data.notifications);
        }
      });
    }, 15000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [firebaseReady, fbUser, localToken, applyLocalOverview]);

  // Real-time cloud listeners gated on firebaseReady && fbUser
  useEffect(() => {
    if (!firebaseReady || !fbUser) return;
    const uid = fbUser.uid;
    const unsubs: Array<() => void> = [];

    // 1. Notifications live stream
    const notifQ = query(collection(db, 'notifications'), where('userId', '==', uid), limit(60));
    unsubs.push(
      onSnapshot(
        notifQ,
        (snap) => {
          const items: SocialNotification[] = snap.docs
            .map((d) => {
              const data = d.data() as Record<string, unknown>;
              const fromUserId = String(data.fromUserId || '');
              const fromDisplayName = String(data.fromDisplayName || 'عضو BIBICH');
              const fromAvatarColor = String(data.fromAvatarColor || '#8B5CF6');
              const fromAvatarUrl = typeof data.fromAvatarUrl === 'string' ? data.fromAvatarUrl : undefined;
              return {
                id: d.id,
                userId: uid,
                fromUserId,
                type: (data.type as SocialNotification['type']) || 'like',
                postId: typeof data.postId === 'string' ? data.postId : undefined,
                text: String(data.text || ''),
                readAt: data.read ? tsToMs(data.createdAt) : null,
                createdAt: tsToMs(data.createdAt),
                fromUser: {
                  id: fromUserId,
                  username: fromUserId.slice(0, 8),
                  displayName: fromDisplayName,
                  avatarColor: fromAvatarColor,
                  avatarUrl: fromAvatarUrl,
                  online: true,
                },
              };
            })
            .sort((a, b) => b.createdAt - a.createdAt);

          if (!initialNotifLoadRef.current) {
            for (const item of items) {
              if (!seenNotifIdsRef.current.has(item.id) && item.readAt === null) {
                pushToast(item.text);
              }
            }
          }
          for (const item of items) seenNotifIdsRef.current.add(item.id);
          initialNotifLoadRef.current = false;
          setNotifications(items);
        },
        (err) => logFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    // 2. Incoming & Outgoing Friend Requests
    const inReqQ = query(collection(db, 'friendRequests'), where('toId', '==', uid), limit(40));
    unsubs.push(
      onSnapshot(
        inReqQ,
        async (snap) => {
          const pending = snap.docs.filter((d) => d.data().status === 'pending');
          const resolved: IncomingFriendRequest[] = [];
          for (const d of pending) {
            const fromId = String(d.data().fromId || '');
            const prof = await getCachedProfile(fromId);
            if (prof) {
              resolved.push({ from: prof, createdAt: tsToMs(d.data().createdAt) });
            }
          }
          setIncomingRequests(resolved);
        },
        (err) => logFirestoreError(err, OperationType.LIST, 'friendRequests')
      )
    );

    const outReqQ = query(collection(db, 'friendRequests'), where('fromId', '==', uid), limit(40));
    unsubs.push(
      onSnapshot(
        outReqQ,
        async (snap) => {
          const pending = snap.docs.filter((d) => d.data().status === 'pending');
          const resolved: OutgoingFriendRequest[] = [];
          for (const d of pending) {
            const toId = String(d.data().toId || '');
            const prof = await getCachedProfile(toId);
            if (prof) {
              resolved.push({ to: prof, createdAt: tsToMs(d.data().createdAt) });
            }
          }
          setOutgoingRequests(resolved);
        },
        (err) => logFirestoreError(err, OperationType.LIST, 'friendRequests')
      )
    );

    // 3. Friendships (both sides)
    const friendsA = new Set<string>();
    const friendsB = new Set<string>();
    const syncFriendsSet = () => {
      setFriendIds(new Set([...friendsA, ...friendsB]));
    };

    unsubs.push(
      onSnapshot(
        query(collection(db, 'friendships'), where('userA', '==', uid), limit(80)),
        (snap) => {
          friendsA.clear();
          snap.docs.forEach((d) => {
            const b = String(d.data().userB || '');
            if (b) friendsA.add(b);
          });
          syncFriendsSet();
        },
        (err) => logFirestoreError(err, OperationType.LIST, 'friendships')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'friendships'), where('userB', '==', uid), limit(80)),
        (snap) => {
          friendsB.clear();
          snap.docs.forEach((d) => {
            const a = String(d.data().userA || '');
            if (a) friendsB.add(a);
          });
          syncFriendsSet();
        },
        (err) => logFirestoreError(err, OperationType.LIST, 'friendships')
      )
    );

    // 4. DM Threads (both sides)
    const threadsA = new Map<string, { peerId: string; lastText: string; lastSenderId: string; updatedAt: number }>();
    const threadsB = new Map<string, { peerId: string; lastText: string; lastSenderId: string; updatedAt: number }>();
    const syncThreads = () => {
      const merged = new Map<string, { peerId: string; lastText: string; lastSenderId: string; updatedAt: number }>();
      threadsA.forEach((v, k) => merged.set(k, v));
      threadsB.forEach((v, k) => merged.set(k, v));
      setKnownThreads(merged);
    };

    unsubs.push(
      onSnapshot(
        query(collection(db, 'dmThreads'), where('userA', '==', uid), limit(80)),
        (snap) => {
          threadsA.clear();
          snap.docs.forEach((d) => {
            const data = d.data();
            const peerId = String(data.userB || '');
            if (peerId) {
              threadsA.set(d.id, {
                peerId,
                lastText: String(data.lastMessageText || ''),
                lastSenderId: String(data.lastSenderId || ''),
                updatedAt: tsToMs(data.updatedAt),
              });
            }
          });
          syncThreads();
        },
        (err) => logFirestoreError(err, OperationType.LIST, 'dmThreads')
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'dmThreads'), where('userB', '==', uid), limit(80)),
        (snap) => {
          threadsB.clear();
          snap.docs.forEach((d) => {
            const data = d.data();
            const peerId = String(data.userA || '');
            if (peerId) {
              threadsB.set(d.id, {
                peerId,
                lastText: String(data.lastMessageText || ''),
                lastSenderId: String(data.lastSenderId || ''),
                updatedAt: tsToMs(data.updatedAt),
              });
            }
          });
          syncThreads();
        },
        (err) => logFirestoreError(err, OperationType.LIST, 'dmThreads')
      )
    );

    // 5. Following & Blocks lists
    unsubs.push(
      onSnapshot(
        query(collection(db, 'follows'), where('followerId', '==', uid), limit(200)),
        (snap) => {
          const next = new Set<string>();
          snap.docs.forEach((d) => next.add(String(d.data().followingId || '')));
          setFollowingIds(next);
        },
        (err) => logFirestoreError(err, OperationType.LIST, 'follows')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'blocks'), where('blockerId', '==', uid), limit(100)),
        (snap) => {
          const next = new Set<string>();
          snap.docs.forEach((d) => next.add(String(d.data().blockedId || '')));
          setBlockedIds(next);
        },
        (err) => logFirestoreError(err, OperationType.LIST, 'blocks')
      )
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [firebaseReady, fbUser, getCachedProfile, pushToast]);

  // Materialize combined friends + DM threads sidebar
  useEffect(() => {
    if (!fbUser) return;
    let cancelled = false;
    const allPeerIds = new Set<string>(friendIds);
    knownThreads.forEach((t) => allPeerIds.add(t.peerId));

    void (async () => {
      const summaries: FriendSummary[] = [];
      for (const peerId of allPeerIds) {
        const prof = await getCachedProfile(peerId);
        if (!prof) continue;
        const pairId = deterministicPairId(fbUser.uid, peerId);
        const threadMeta = knownThreads.get(pairId);
        const lastMessage: DirectMessage | null =
          threadMeta && threadMeta.lastText
            ? {
                id: `meta_${pairId}`,
                fromId: threadMeta.lastSenderId,
                toId: threadMeta.lastSenderId === fbUser.uid ? peerId : fbUser.uid,
                text: threadMeta.lastText,
                createdAt: threadMeta.updatedAt,
                readAt: null,
              }
            : null;
        summaries.push({
          ...prof,
          lastMessage,
          unreadCount: 0,
        });
      }
      summaries.sort((a, b) => (b.lastMessage?.createdAt ?? 0) - (a.lastMessage?.createdAt ?? 0));
      if (!cancelled) {
        setFriends((prev) => {
          const prevOnly = prev.filter((p) => !allPeerIds.has(p.id));
          return [...summaries, ...prevOnly];
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fbUser, friendIds, knownThreads, getCachedProfile]);

  // Live real-time DM messages subscription for the active chat thread
  useEffect(() => {
    if (!firebaseReady || !fbUser || !activeChatFriendId) return;
    const pairId = deterministicPairId(fbUser.uid, activeChatFriendId);
    if (!knownThreads.has(pairId)) {
      return;
    }

    const msgsQ = query(
      collection(db, 'dmThreads', pairId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(120)
    );
    const unsub = onSnapshot(
      msgsQ,
      (snap) => {
        const msgs: DirectMessage[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const inviteGame = data.inviteGame;
          const inviteRoomCode = data.inviteRoomCode;
          const invite: DirectMessageInvite | undefined =
            (inviteGame === 'bunny' || inviteGame === 'horror') &&
            typeof inviteRoomCode === 'string' &&
            inviteRoomCode
              ? { game: inviteGame, roomCode: inviteRoomCode }
              : undefined;
          return {
            id: d.id,
            fromId: String(data.fromId || ''),
            toId: String(data.toId || ''),
            text: String(data.text || ''),
            invite,
            createdAt: tsToMs(data.createdAt),
            readAt: data.read ? tsToMs(data.createdAt) : null,
          };
        });
        setMessagesByFriend((prev) => ({ ...prev, [activeChatFriendId]: msgs }));

        // Mark incoming unread messages as read
        const unreadIncoming = snap.docs.filter(
          (d) => d.data().toId === fbUser.uid && d.data().read === false
        );
        if (unreadIncoming.length > 0) {
          const batch = writeBatch(db);
          unreadIncoming.slice(0, 20).forEach((d) => batch.update(d.ref, { read: true }));
          void batch.commit().catch(() => {});
        }
      },
      (err) => logFirestoreError(err, OperationType.LIST, `dmThreads/${pairId}/messages`)
    );

    return () => unsub();
  }, [firebaseReady, fbUser, activeChatFriendId, knownThreads]);

  const loginWithGoogle = useCallback(async (): Promise<string | null> => {
    let signedInUser = null;
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      signedInUser = cred.user;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code) {
        console.warn('Google sign-in unavailable:', code);
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return null;
      }
      if (code === 'auth/popup-blocked') {
        return 'قام المتصفح بحظر نافذة تسجيل الدخول. اسمح بالنوافذ المنبثقة لهذا الموقع ثم أعد المحاولة.';
      }
      if (code === 'auth/unauthorized-domain') {
        return 'تسجيل الدخول عبر Google متاح حالياً عبر الرابط الرسمي للموقع فقط.';
      }
      if (code === 'auth/network-request-failed') {
        return 'تعذر إكمال الاتصال بخدمة Google الآن. تأكد من اتصالك بالإنترنت أو افتح الموقع في متصفح مستقل وأعد المحاولة.';
      }
      if (code === 'auth/web-storage-unsupported') {
        return 'المتصفح يمنع حفظ الجلسة الحالية. افتح الموقع في متصفح Chrome أو Safari مستقل وأعد المحاولة.';
      }
      if (code === 'auth/operation-not-allowed') {
        return 'تسجيل الدخول عبر Google غير متاح مؤقتاً. يرجى المحاولة لاحقاً.';
      }
      if (code === 'auth/internal-error') {
        return 'حدث تعثر مؤقت أثناء تسجيل الدخول. افتح الموقع في متصفح مستقل وأعد المحاولة.';
      }
      return 'تعذر تسجيل الدخول حالياً. تأكد من اتصالك بالإنترنت وأعد المحاولة.';
    }

    try {
      const profile = await ensureCloudProfile(signedInUser);
      if (profile) {
        setUser(profile);
        setIsCloudAdmin(Boolean(signedInUser.emailVerified && signedInUser.email === ADMIN_EMAIL));
      }
      setAuthModalOpen(false);
      pushToast(`أهلاً بك يا ${profile?.displayName ?? signedInUser.displayName ?? 'صديقي'} — حسابك متصل بالسحابة الدائمة!`);
      return null;
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `publicProfiles/${signedInUser.uid}`);
      setAuthModalOpen(false);
      pushToast('تم تسجيل الدخول عبر Google، وجارٍ مزامنة ملفك الشخصي مع السحابة.');
      return null;
    }
  }, [ensureCloudProfile, pushToast]);

  const login = async (username: string, password: string): Promise<string | null> => {
    const res = await safeLocalFetch<Record<string, unknown>>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: username.trim(), password }),
    });
    if (!res.ok || !res.data || typeof res.data.token !== 'string') {
      return res.error || 'اسم المستخدم أو كلمة المرور غير صحيحة.';
    }
    const token = res.data.token;
    localTokenRef.current = token;
    setLocalToken(token);
    writeStoredLocalToken(token);
    applyLocalOverview(res.data);
    setAuthModalOpen(false);
    const displayName = (res.data.user as SocialUser | undefined)?.displayName ?? username;
    pushToast(`أهلاً بعودتك يا ${displayName}!`);
    return null;
  };

  const register = async (
    username: string,
    displayName: string,
    password: string,
    extra?: { age?: number; bio?: string; avatarColor?: string; avatarFile?: File | null }
  ): Promise<string | null> => {
    const res = await safeLocalFetch<Record<string, unknown>>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: username.trim(),
        displayName: displayName.trim(),
        password,
        ...(extra?.age !== undefined ? { age: extra.age } : {}),
        ...(extra?.bio ? { bio: extra.bio.trim() } : {}),
        ...(extra?.avatarColor ? { avatarColor: extra.avatarColor } : {}),
      }),
    });
    if (!res.ok || !res.data || typeof res.data.token !== 'string') {
      return res.error || 'تعذر إنشاء الحساب الآن. تأكد من البيانات وحاول مجدداً.';
    }
    const token = res.data.token;
    localTokenRef.current = token;
    setLocalToken(token);
    writeStoredLocalToken(token);
    applyLocalOverview(res.data);

    // Optional instant avatar upload during signup
    if (extra?.avatarFile) {
      const up = await uploadToLocalMediaEndpoint([extra.avatarFile], token);
      const uploadedUrl = up.data?.files?.[0]?.url;
      if (up.ok && uploadedUrl) {
        const patch = await safeLocalFetch<{ user?: SocialUser }>(
          '/api/social/profile',
          {
            method: 'PATCH',
            body: JSON.stringify({ avatarUrl: uploadedUrl }),
          },
          token
        );
        if (patch.ok && patch.data?.user) {
          setUser(patch.data.user);
        }
      }
    }

    setAuthModalOpen(false);
    pushToast(`تم إنشاء حسابك يا ${displayName.trim() || username}! يمكنك النشر والدردشة الآن.`);
    return null;
  };

  const registerEmail = async (): Promise<string | null> => {
    return 'يمكنك إنشاء حساب مباشر بالاسم والعمر والصورة فوراً بدون بريد إلكتروني.';
  };

  const requestPhoneOtp = async () => ({
    ok: false,
    error: 'الدخول برقم الهاتف غير متاح حالياً — استخدم إنشاء الحساب السريع أو Google.',
  });

  const verifyPhoneOtp = async () =>
    'الدخول برقم الهاتف غير متاح حالياً — استخدم إنشاء الحساب السريع أو Google.';

  const connectProvider = async (provider: 'google' | 'facebook') => {
    if (provider === 'google') return loginWithGoogle();
    return 'المتابعة عبر Facebook غير متاحة حالياً — استخدم إنشاء الحساب السريع أو Google.';
  };

  const getOAuthStartUrl = async () => ({ configured: false });

  const logout = async () => {
    if (localTokenRef.current) {
      const tok = localTokenRef.current;
      localTokenRef.current = null;
      setLocalToken(null);
      writeStoredLocalToken(null);
      void safeLocalFetch('/api/auth/logout', { method: 'POST' }, tok);
    }
    if (auth.currentUser) {
      try {
        await updateDoc(doc(db, 'publicProfiles', auth.currentUser.uid), {
          online: false,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal
      }
      await firebaseSignOut(auth);
    }
    setUser(null);
    setFriends([]);
    setIncomingRequests([]);
    setOutgoingRequests([]);
    setMessagesByFriend({});
    setNotifications([]);
    setFollowingIds(new Set());
    setBlockedIds(new Set());
    setFriendIds(new Set());
    setChatModalOpen(false);
    setActiveChatFriendId(null);
    setChatError(null);
    pushToast('تم تسجيل الخروج بنجاح.');
  };

  const refreshOverview = useCallback(async () => {
    if (localTokenRef.current && !auth.currentUser) {
      const res = await safeLocalFetch<Record<string, unknown>>('/api/auth/me', {}, localTokenRef.current);
      if (res.ok && res.data) applyLocalOverview(res.data);
      return;
    }
    if (!auth.currentUser) return;
    profileCacheRef.current.clear();
    const prof = await getCachedProfile(auth.currentUser.uid);
    if (prof) setUser(prof);
  }, [applyLocalOverview, getCachedProfile]);

  const searchUsers = useCallback(
    async (rawQuery: string): Promise<UserSearchResult[]> => {
      if (isLocalMode()) {
        const res = await safeLocalFetch<{ results?: UserSearchResult[] }>(
          `/api/users/search?q=${encodeURIComponent(rawQuery.trim())}`,
          {},
          localTokenRef.current
        );
        return res.ok && Array.isArray(res.data?.results) ? res.data.results : [];
      }
      const qText = rawQuery.trim().toLowerCase();
      try {
        const snap = await getDocs(
          query(collection(db, 'publicProfiles'), where('banned', '==', false), limit(60))
        );
        const selfId = auth.currentUser?.uid ?? '';
        const incomingIds = new Set(incomingRequests.map((r) => r.from.id));
        const outgoingIds = new Set(outgoingRequests.map((r) => r.to.id));

        return snap.docs
          .map((d) => profileDocToUser(d.data() as ProfileDocData))
          .filter((u) => u.id !== selfId && !blockedIds.has(u.id))
          .filter((u) => {
            if (!qText) return true;
            return (
              u.displayName.toLowerCase().includes(qText) ||
              u.username.toLowerCase().includes(qText)
            );
          })
          .map((u) => {
            let relation: UserSearchResult['relation'] = 'none';
            if (friendIds.has(u.id)) relation = 'friend';
            else if (incomingIds.has(u.id)) relation = 'incoming';
            else if (outgoingIds.has(u.id)) relation = 'outgoing';
            return { ...u, relation };
          });
      } catch (err) {
        logFirestoreError(err, OperationType.LIST, 'publicProfiles');
        return [];
      }
    },
    [isLocalMode, incomingRequests, outgoingRequests, friendIds, blockedIds]
  );

  const sendFriendRequest = useCallback(
    async (targetUserId: string): Promise<'requested' | 'accepted' | 'already_friends' | null> => {
      if (isLocalMode()) {
        const res = await safeLocalFetch<{ status?: 'requested' | 'accepted' | 'already_friends' }>(
          '/api/friends/request',
          { method: 'POST', body: JSON.stringify({ targetUserId }) },
          localTokenRef.current
        );
        if (res.ok && res.data?.status) {
          pushToast(
            res.data.status === 'accepted'
              ? 'أصبحتما صديقين الآن!'
              : res.data.status === 'already_friends'
                ? 'أنتما صديقان بالفعل.'
                : 'تم إرسال طلب الصداقة.'
          );
          void refreshOverview();
          return res.data.status;
        }
        return null;
      }
      const me = auth.currentUser;
      if (!me) {
        setAuthModalOpen(true);
        return null;
      }
      if (targetUserId === me.uid) return null;
      if (friendIds.has(targetUserId)) return 'already_friends';

      const reqId = `${me.uid}_${targetUserId}`;
      const reverseId = `${targetUserId}_${me.uid}`;
      try {
        const revSnap = await getDoc(doc(db, 'friendRequests', reverseId));
        if (revSnap.exists() && revSnap.data().status === 'pending') {
          const pairId = deterministicPairId(me.uid, targetUserId);
          const batch = writeBatch(db);
          batch.update(doc(db, 'friendRequests', reverseId), {
            status: 'accepted',
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'friendships', pairId), {
            userA: me.uid < targetUserId ? me.uid : targetUserId,
            userB: me.uid < targetUserId ? targetUserId : me.uid,
            createdAt: serverTimestamp(),
          });
          await batch.commit();
          pushToast('أصبحتما صديقين الآن!');
          return 'accepted';
        }

        await setDoc(doc(db, 'friendRequests', reqId), {
          fromId: me.uid,
          toId: targetUserId,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast('تم إرسال طلب الصداقة.');
        return 'requested';
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, `friendRequests/${reqId}`);
        setChatError('تعذر إرسال طلب الصداقة الآن.');
        return null;
      }
    },
    [isLocalMode, refreshOverview, friendIds, pushToast]
  );

  const respondFriendRequest = useCallback(
    async (fromUserId: string, action: 'accept' | 'decline') => {
      if (isLocalMode()) {
        const res = await safeLocalFetch<Record<string, unknown>>(
          '/api/friends/respond',
          { method: 'POST', body: JSON.stringify({ fromUserId, action }) },
          localTokenRef.current
        );
        if (res.ok && res.data) {
          applyLocalOverview(res.data);
          if (action === 'accept') {
            setActiveChatFriendId(fromUserId);
            pushToast('تم قبول طلب الصداقة! يمكنك الدردشة واللعب معاً الآن.');
          }
        }
        return;
      }
      const me = auth.currentUser;
      if (!me) return;
      const reqId = `${fromUserId}_${me.uid}`;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'friendRequests', reqId), {
          status: action === 'accept' ? 'accepted' : 'declined',
          updatedAt: serverTimestamp(),
        });
        if (action === 'accept') {
          const pairId = deterministicPairId(me.uid, fromUserId);
          batch.set(doc(db, 'friendships', pairId), {
            userA: me.uid < fromUserId ? me.uid : fromUserId,
            userB: me.uid < fromUserId ? fromUserId : me.uid,
            createdAt: serverTimestamp(),
          });
        }
        await batch.commit();
        if (action === 'accept') {
          setActiveChatFriendId(fromUserId);
          pushToast('تم قبول طلب الصداقة! يمكنك الدردشة واللعب معاً الآن.');
        }
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `friendRequests/${reqId}`);
        setChatError('تعذر تحديث طلب الصداقة.');
      }
    },
    [isLocalMode, applyLocalOverview, pushToast]
  );

  const removeFriend = useCallback(
    async (friendId: string) => {
      if (isLocalMode()) {
        const res = await safeLocalFetch<Record<string, unknown>>(
          `/api/friends/${encodeURIComponent(friendId)}`,
          { method: 'DELETE' },
          localTokenRef.current
        );
        if (res.ok && res.data) {
          applyLocalOverview(res.data);
          if (activeChatFriendId === friendId) setActiveChatFriendId(null);
          pushToast('تمت إزالة الصديق.');
        }
        return;
      }
      const me = auth.currentUser;
      if (!me) return;
      const pairId = deterministicPairId(me.uid, friendId);
      try {
        await deleteDoc(doc(db, 'friendships', pairId));
        if (activeChatFriendId === friendId) setActiveChatFriendId(null);
        pushToast('تمت إزالة الصديق.');
      } catch (err) {
        logFirestoreError(err, OperationType.DELETE, `friendships/${pairId}`);
      }
    },
    [isLocalMode, applyLocalOverview, activeChatFriendId, pushToast]
  );

  const loadMessages = useCallback(async (friendId: string) => {
    if (isLocalMode()) {
      const res = await safeLocalFetch<{ messages?: DirectMessage[] }>(
        `/api/dm/messages?friendId=${encodeURIComponent(friendId)}`,
        {},
        localTokenRef.current
      );
      if (res.ok && Array.isArray(res.data?.messages)) {
        setMessagesByFriend((prev) => ({ ...prev, [friendId]: res.data!.messages! }));
      }
      return;
    }
    const me = auth.currentUser;
    if (!me || !friendId) return;
    const pairId = deterministicPairId(me.uid, friendId);
    try {
      const threadSnap = await getDoc(doc(db, 'dmThreads', pairId));
      if (!threadSnap.exists()) {
        setMessagesByFriend((prev) => ({ ...prev, [friendId]: prev[friendId] ?? [] }));
        return;
      }
      const snap = await getDocs(
        query(collection(db, 'dmThreads', pairId, 'messages'), orderBy('createdAt', 'asc'), limit(120))
      );
      const msgs: DirectMessage[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const inviteGame = data.inviteGame;
        const inviteRoomCode = data.inviteRoomCode;
        const invite: DirectMessageInvite | undefined =
          (inviteGame === 'bunny' || inviteGame === 'horror') &&
          typeof inviteRoomCode === 'string' &&
          inviteRoomCode
            ? { game: inviteGame, roomCode: inviteRoomCode }
            : undefined;
        return {
          id: d.id,
          fromId: String(data.fromId || ''),
          toId: String(data.toId || ''),
          text: String(data.text || ''),
          invite,
          createdAt: tsToMs(data.createdAt),
          readAt: data.read ? tsToMs(data.createdAt) : null,
        };
      });
      setMessagesByFriend((prev) => ({ ...prev, [friendId]: msgs }));
    } catch (err) {
      logFirestoreError(err, OperationType.LIST, `dmThreads/${pairId}/messages`);
    }
  }, [isLocalMode]);

  const sendMessage = useCallback(
    async (toUserId: string, text: string, invite?: DirectMessageInvite): Promise<boolean> => {
      if (isLocalMode()) {
        const res = await safeLocalFetch<{ message?: DirectMessage }>(
          '/api/dm/send',
          { method: 'POST', body: JSON.stringify({ toUserId, text: text.trim(), invite }) },
          localTokenRef.current
        );
        if (res.ok && res.data?.message) {
          setMessagesByFriend((prev) => ({
            ...prev,
            [toUserId]: [...(prev[toUserId] ?? []), res.data!.message!],
          }));
          return true;
        }
        setChatError(res.error || 'تعذر إرسال الرسالة الآن.');
        return false;
      }
      const me = auth.currentUser;
      const myProfile = userRef.current;
      if (!me || !myProfile) {
        setAuthModalOpen(true);
        return false;
      }
      const clean = text.trim().slice(0, BLUEPRINT_LIMITS.dmTextMax);
      if (!clean || toUserId === me.uid) return false;
      setChatError(null);

      const pairId = deterministicPairId(me.uid, toUserId);
      const userA = me.uid < toUserId ? me.uid : toUserId;
      const userB = me.uid < toUserId ? toUserId : me.uid;
      const msgId = randomId('m');
      const threadRef = doc(db, 'dmThreads', pairId);
      const msgRef = doc(db, 'dmThreads', pairId, 'messages', msgId);

      try {
        const threadSnap = await getDoc(threadRef);
        const batch = writeBatch(db);
        if (!threadSnap.exists()) {
          batch.set(threadRef, {
            userA,
            userB,
            lastMessageText: clean,
            lastSenderId: me.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.update(threadRef, {
            lastMessageText: clean,
            lastSenderId: me.uid,
            updatedAt: serverTimestamp(),
          });
        }

        const msgPayload: Record<string, unknown> = {
          fromId: me.uid,
          toId: toUserId,
          text: clean,
          read: false,
          createdAt: serverTimestamp(),
        };
        if (invite) {
          msgPayload.inviteGame = invite.game;
          msgPayload.inviteRoomCode = invite.roomCode.slice(0, 12);
        }
        batch.set(msgRef, msgPayload);

        // Send real-time notification
        const notifRef = doc(db, 'notifications', randomId('n'));
        batch.set(notifRef, {
          userId: toUserId,
          fromUserId: me.uid,
          fromDisplayName: myProfile.displayName.slice(0, 40),
          fromAvatarColor: myProfile.avatarColor,
          ...(myProfile.avatarUrl ? { fromAvatarUrl: myProfile.avatarUrl } : {}),
          type: 'dm',
          text: `رسالة جديدة من ${myProfile.displayName}: ${clean}`.slice(0, 240),
          read: false,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        return true;
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, `dmThreads/${pairId}/messages/${msgId}`);
        setChatError('تعذر إرسال الرسالة إلى السحابة. تأكد من اتصالك ثم أعد المحاولة.');
        return false;
      }
    },
    [isLocalMode]
  );

  const startDirectChatWithUser = useCallback(
    (targetUser: SocialUser) => {
      if (!auth.currentUser && !localTokenRef.current) {
        setAuthModalOpen(true);
        return;
      }
      profileCacheRef.current.set(targetUser.id, targetUser);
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
    if (!auth.currentUser && !localTokenRef.current) {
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
  // BIBICH SOCIAL Content & Interaction (Cloud Firestore + Direct Local API)
  // =========================================================================

  const uploadMediaFiles = useCallback(
    async (files: File[]): Promise<{ files: UploadedMediaFile[]; error?: string }> => {
      if (!auth.currentUser && !localTokenRef.current) {
        setAuthModalOpen(true);
        return { files: [], error: 'سجّل دخولك أولاً لرفع الملفات.' };
      }
      const res = await uploadToLocalMediaEndpoint(files, localTokenRef.current);
      if (!res.ok || !res.data || !Array.isArray(res.data.files)) {
        return { files: [], error: res.error ?? 'تعذر رفع الملف.' };
      }
      return { files: res.data.files };
    },
    []
  );

  const hydratePosts = useCallback(
    async (docsSnap: Array<{ id: string; data: PostDocData }>): Promise<SocialPost[]> => {
      const uid = auth.currentUser?.uid ?? null;
      const results: SocialPost[] = [];

      for (const entry of docsSnap) {
        const d = entry.data;
        if (blockedIds.has(d.authorId)) continue;

        let likedByMe = false;
        if (uid) {
          try {
            const likeSnap = await getDoc(doc(db, 'posts', entry.id, 'likes', uid));
            likedByMe = likeSnap.exists();
          } catch {
            // Non-fatal
          }
        }

        let comments: SocialComment[] = [];
        if ((d.commentsCount ?? 0) > 0) {
          try {
            const cSnap = await getDocs(
              query(collection(db, 'posts', entry.id, 'comments'), orderBy('createdAt', 'asc'), limit(25))
            );
            comments = cSnap.docs.map((cd) => {
              const c = cd.data() as CommentDocData;
              return {
                id: cd.id,
                authorId: c.authorId,
                parentId: c.parentId,
                text: c.text,
                createdAt: tsToMs(c.createdAt),
                author: {
                  id: c.authorId,
                  username: c.authorUsername,
                  displayName: c.authorDisplayName,
                  avatarColor: c.authorAvatarColor,
                  avatarUrl: c.authorAvatarUrl,
                  online: true,
                },
              };
            });
          } catch {
            // Non-fatal
          }
        }

        results.push({
          id: entry.id,
          authorId: d.authorId,
          kind: d.kind,
          title: d.title || '',
          text: d.text || '',
          caption: d.caption || '',
          images: Array.isArray(d.images) ? d.images : [],
          videoUrl: d.videoUrl || null,
          thumbnailUrl: d.thumbnailUrl || null,
          durationSec: typeof d.durationSec === 'number' ? d.durationSec : null,
          likesCount: d.likesCount ?? 0,
          likedByMe,
          views: d.views ?? 0,
          shares: d.shares ?? 0,
          commentsCount: d.commentsCount ?? comments.length,
          comments,
          createdAt: tsToMs(d.createdAt),
          updatedAt: d.updatedAt ? tsToMs(d.updatedAt) : null,
          author: {
            id: d.authorId,
            username: d.authorUsername,
            displayName: d.authorDisplayName,
            avatarColor: d.authorAvatarColor,
            avatarUrl: d.authorAvatarUrl,
            verified: Boolean(d.authorVerified),
            online: true,
            followersCount: 0,
            isFollowing: followingIds.has(d.authorId),
          },
        });
      }

      return results;
    },
    [blockedIds, followingIds]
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
      if (isLocalMode()) {
        const qs = new URLSearchParams();
        if (params.sort) qs.set('sort', params.sort);
        if (params.kind) qs.set('kind', params.kind);
        if (params.authorId) qs.set('authorId', params.authorId);
        if (params.q) qs.set('q', params.q);
        if (typeof params.offset === 'number') qs.set('offset', String(params.offset));
        if (typeof params.limit === 'number') qs.set('limit', String(params.limit));
        const res = await safeLocalFetch<{ posts?: SocialPost[]; total?: number; hasMore?: boolean }>(
          `/api/social/feed?${qs.toString()}`,
          {},
          localTokenRef.current
        );
        if (!res.ok || !res.data) {
          return { posts: [], total: 0, hasMore: false, error: res.error };
        }
        return {
          posts: Array.isArray(res.data.posts) ? res.data.posts : [],
          total: typeof res.data.total === 'number' ? res.data.total : 0,
          hasMore: Boolean(res.data.hasMore),
        };
      }
      try {
        const kindFilter =
          params.kind === 'post' || params.kind === 'video'
            ? where('kind', '==', params.kind)
            : where('kind', 'in', ['post', 'video']);

        const snap = await getDocs(query(collection(db, 'posts'), kindFilter, limit(80)));
        let rows = snap.docs.map((d) => ({ id: d.id, data: d.data() as PostDocData }));

        if (params.authorId) {
          rows = rows.filter((r) => r.data.authorId === params.authorId);
        }
        if (params.q?.trim()) {
          const qLower = params.q.trim().toLowerCase();
          rows = rows.filter(
            (r) =>
              (r.data.text || '').toLowerCase().includes(qLower) ||
              (r.data.title || '').toLowerCase().includes(qLower) ||
              (r.data.caption || '').toLowerCase().includes(qLower) ||
              (r.data.authorDisplayName || '').toLowerCase().includes(qLower)
          );
        }

        if (params.sort === 'popular') {
          rows.sort(
            (a, b) =>
              (b.data.likesCount ?? 0) * 3 +
              (b.data.commentsCount ?? 0) * 2 +
              (b.data.views ?? 0) -
              ((a.data.likesCount ?? 0) * 3 +
                (a.data.commentsCount ?? 0) * 2 +
                (a.data.views ?? 0))
          );
        } else {
          rows.sort((a, b) => tsToMs(b.data.createdAt) - tsToMs(a.data.createdAt));
        }

        const total = rows.length;
        const offset = params.offset ?? 0;
        const lim = params.limit ?? 20;
        const slice = rows.slice(offset, offset + lim);
        const hydrated = await hydratePosts(slice);

        return {
          posts: hydrated,
          total,
          hasMore: offset + lim < total,
        };
      } catch (err) {
        const info = logFirestoreError(err, OperationType.LIST, 'posts');
        return { posts: [], total: 0, hasMore: false, error: info.error };
      }
    },
    [isLocalMode, hydratePosts]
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
      if (isLocalMode()) {
        const res = await safeLocalFetch<{ post?: SocialPost }>(
          '/api/social/posts',
          { method: 'POST', body: JSON.stringify(payload) },
          localTokenRef.current
        );
        if (!res.ok || !res.data?.post) {
          return { error: res.error || 'تعذر نشر المحتوى الآن.' };
        }
        pushToast(payload.kind === 'video' ? 'تم نشر الفيديو بنجاح!' : 'تم نشر منشورك بنجاح!');
        return { post: res.data.post };
      }
      const me = auth.currentUser;
      const myProfile = userRef.current;
      if (!me || !myProfile) {
        setAuthModalOpen(true);
        return { error: 'سجّل دخولك أولاً للنشر.' };
      }

      const safeImages = (payload.images ?? [])
        .map((url) => validateSafeMediaUrl(url))
        .filter((u): u is string => Boolean(u))
        .slice(0, BLUEPRINT_LIMITS.postImagesMax);
      const safeVideo = validateSafeMediaUrl(payload.videoUrl);
      const safeThumb = validateSafeMediaUrl(payload.thumbnailUrl);

      const postId = randomId('p');
      const docData: Record<string, unknown> = {
        authorId: me.uid,
        authorDisplayName: myProfile.displayName.slice(0, 40),
        authorUsername: myProfile.username.slice(0, 32),
        authorAvatarColor: myProfile.avatarColor,
        authorVerified: Boolean(myProfile.verified),
        kind: payload.kind,
        text: (payload.text ?? '').trim().slice(0, BLUEPRINT_LIMITS.postTextMax),
        images: safeImages,
        likesCount: 0,
        views: 0,
        shares: 0,
        commentsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (myProfile.avatarUrl) docData.authorAvatarUrl = myProfile.avatarUrl;
      if (payload.title?.trim()) docData.title = payload.title.trim().slice(0, BLUEPRINT_LIMITS.postTitleMax);
      if (payload.caption?.trim()) docData.caption = payload.caption.trim().slice(0, BLUEPRINT_LIMITS.postCaptionMax);
      if (safeVideo) docData.videoUrl = safeVideo;
      if (safeThumb) docData.thumbnailUrl = safeThumb;
      if (typeof payload.durationSec === 'number' && payload.durationSec >= 0) {
        docData.durationSec = Math.min(305, Math.round(payload.durationSec));
      }

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'posts', postId), docData);
        batch.update(doc(db, 'publicProfiles', me.uid), {
          postsCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        const created: SocialPost = {
          id: postId,
          authorId: me.uid,
          kind: payload.kind,
          title: (payload.title ?? '').trim(),
          text: (payload.text ?? '').trim(),
          caption: (payload.caption ?? '').trim(),
          images: safeImages,
          videoUrl: safeVideo ?? null,
          thumbnailUrl: safeThumb ?? null,
          durationSec: typeof payload.durationSec === 'number' ? payload.durationSec : null,
          likesCount: 0,
          likedByMe: false,
          views: 0,
          shares: 0,
          commentsCount: 0,
          comments: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
          author: {
            ...myProfile,
            followersCount: 0,
            isFollowing: false,
          },
        };
        pushToast(payload.kind === 'video' ? 'تم نشر الفيديو سحابياً بنجاح!' : 'تم نشر منشورك سحابياً بنجاح!');
        return { post: created };
      } catch (err) {
        logFirestoreError(err, OperationType.CREATE, `posts/${postId}`);
        return { error: 'تعذر حفظ المنشور في قاعدة البيانات السحابية. تأكد من اتصالك وأعد المحاولة.' };
      }
    },
    [isLocalMode, pushToast]
  );

  const updateSocialPost = useCallback(
    async (postId: string, payload: { title?: string; text?: string; caption?: string }) => {
      if (isLocalMode()) {
        const res = await safeLocalFetch<{ post?: SocialPost }>(
          `/api/social/posts/${encodeURIComponent(postId)}`,
          { method: 'PATCH', body: JSON.stringify(payload) },
          localTokenRef.current
        );
        if (!res.ok || !res.data?.post) {
          return { error: res.error || 'تعذر تعديل المنشور.' };
        }
        pushToast('تم حفظ التعديلات.');
        return { post: res.data.post };
      }
      try {
        const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
        if (typeof payload.title === 'string') patch.title = payload.title.trim().slice(0, BLUEPRINT_LIMITS.postTitleMax);
        if (typeof payload.text === 'string') patch.text = payload.text.trim().slice(0, BLUEPRINT_LIMITS.postTextMax);
        if (typeof payload.caption === 'string') patch.caption = payload.caption.trim().slice(0, BLUEPRINT_LIMITS.postCaptionMax);
        await updateDoc(doc(db, 'posts', postId), patch);
        const snap = await getDoc(doc(db, 'posts', postId));
        if (!snap.exists()) return { error: 'المنشور غير موجود.' };
        const [hydrated] = await hydratePosts([{ id: snap.id, data: snap.data() as PostDocData }]);
        pushToast('تم حفظ التعديلات.');
        return { post: hydrated };
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `posts/${postId}`);
        return { error: 'تعذر تعديل المنشور.' };
      }
    },
    [isLocalMode, hydratePosts, pushToast]
  );

  const deleteSocialPost = useCallback(
    async (postId: string, adminToken?: string): Promise<string | null> => {
      if (isLocalMode()) {
        const headers: Record<string, string> = {};
        if (adminToken) headers['x-admin-token'] = adminToken;
        const res = await safeLocalFetch(
          `/api/social/posts/${encodeURIComponent(postId)}`,
          { method: 'DELETE', headers },
          localTokenRef.current
        );
        if (!res.ok) return res.error || 'تعذر حذف المنشور.';
        pushToast('تم حذف المحتوى.');
        return null;
      }
      try {
        await deleteDoc(doc(db, 'posts', postId));
        pushToast('تم حذف المحتوى.');
        return null;
      } catch (err) {
        logFirestoreError(err, OperationType.DELETE, `posts/${postId}`);
        return 'تعذر حذف المنشور.';
      }
    },
    [isLocalMode, pushToast]
  );

  const toggleLikePost = useCallback(async (postId: string) => {
    if (isLocalMode()) {
      const res = await safeLocalFetch<{ liked: boolean; likesCount: number }>(
        `/api/social/posts/${encodeURIComponent(postId)}/like`,
        { method: 'POST' },
        localTokenRef.current
      );
      return res.ok && res.data ? { liked: res.data.liked, likesCount: res.data.likesCount } : null;
    }
    const me = auth.currentUser;
    const myProfile = userRef.current;
    if (!me || !myProfile) {
      setAuthModalOpen(true);
      return null;
    }
    const postRef = doc(db, 'posts', postId);
    const likeRef = doc(db, 'posts', postId, 'likes', me.uid);
    try {
      const [postSnap, likeSnap] = await Promise.all([getDoc(postRef), getDoc(likeRef)]);
      if (!postSnap.exists()) return null;
      const postData = postSnap.data() as PostDocData;
      const currentLikes = postData.likesCount ?? 0;

      const batch = writeBatch(db);
      if (likeSnap.exists()) {
        batch.delete(likeRef);
        batch.update(postRef, {
          likesCount: Math.max(0, currentLikes - 1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        return { liked: false, likesCount: Math.max(0, currentLikes - 1) };
      }

      batch.set(likeRef, { userId: me.uid, createdAt: serverTimestamp() });
      batch.update(postRef, {
        likesCount: currentLikes + 1,
        updatedAt: serverTimestamp(),
      });
      if (postData.authorId !== me.uid) {
        batch.set(doc(db, 'notifications', randomId('n')), {
          userId: postData.authorId,
          fromUserId: me.uid,
          fromDisplayName: myProfile.displayName.slice(0, 40),
          fromAvatarColor: myProfile.avatarColor,
          ...(myProfile.avatarUrl ? { fromAvatarUrl: myProfile.avatarUrl } : {}),
          type: 'like',
          postId,
          text: `أعجب ${myProfile.displayName} بمنشورك.`.slice(0, 240),
          read: false,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return { liked: true, likesCount: currentLikes + 1 };
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `posts/${postId}/likes/${me.uid}`);
      return null;
    }
  }, [isLocalMode]);

  const addCommentToPost = useCallback(async (postId: string, text: string, parentId?: string) => {
    if (isLocalMode()) {
      const res = await safeLocalFetch<{ comment?: SocialComment; commentsCount?: number }>(
        `/api/social/posts/${encodeURIComponent(postId)}/comments`,
        { method: 'POST', body: JSON.stringify({ text: text.trim(), parentId }) },
        localTokenRef.current
      );
      if (!res.ok || !res.data?.comment) {
        return { error: res.error || 'تعذر إرسال التعليق.' };
      }
      return { comment: res.data.comment, commentsCount: res.data.commentsCount };
    }
    const me = auth.currentUser;
    const myProfile = userRef.current;
    if (!me || !myProfile) {
      setAuthModalOpen(true);
      return { error: 'سجّل دخولك أولاً للتعليق.' };
    }
    const clean = text.trim().slice(0, BLUEPRINT_LIMITS.commentTextMax);
    if (!clean) return { error: 'اكتب تعليقاً أولاً.' };

    const postRef = doc(db, 'posts', postId);
    const commentId = randomId('c');
    try {
      const postSnap = await getDoc(postRef);
      if (!postSnap.exists()) return { error: 'المنشور غير موجود.' };
      const postData = postSnap.data() as PostDocData;
      const nextCount = (postData.commentsCount ?? 0) + 1;

      const batch = writeBatch(db);
      const commentPayload: Record<string, unknown> = {
        authorId: me.uid,
        authorDisplayName: myProfile.displayName.slice(0, 40),
        authorUsername: myProfile.username.slice(0, 32),
        authorAvatarColor: myProfile.avatarColor,
        text: clean,
        createdAt: serverTimestamp(),
      };
      if (myProfile.avatarUrl) commentPayload.authorAvatarUrl = myProfile.avatarUrl;
      if (parentId) commentPayload.parentId = parentId.slice(0, 128);

      batch.set(doc(db, 'posts', postId, 'comments', commentId), commentPayload);
      batch.update(postRef, { commentsCount: nextCount, updatedAt: serverTimestamp() });

      if (postData.authorId !== me.uid) {
        batch.set(doc(db, 'notifications', randomId('n')), {
          userId: postData.authorId,
          fromUserId: me.uid,
          fromDisplayName: myProfile.displayName.slice(0, 40),
          fromAvatarColor: myProfile.avatarColor,
          ...(myProfile.avatarUrl ? { fromAvatarUrl: myProfile.avatarUrl } : {}),
          type: parentId ? 'reply' : 'comment',
          postId,
          text: `${myProfile.displayName} علّق: ${clean}`.slice(0, 240),
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();

      const comment: SocialComment = {
        id: commentId,
        authorId: me.uid,
        parentId,
        text: clean,
        createdAt: Date.now(),
        author: myProfile,
      };
      return { comment, commentsCount: nextCount };
    } catch (err) {
      logFirestoreError(err, OperationType.CREATE, `posts/${postId}/comments/${commentId}`);
      return { error: 'تعذر إرسال التعليق.' };
    }
  }, [isLocalMode]);

  const recordPostView = useCallback(async (postId: string) => {
    if (isLocalMode()) {
      const res = await safeLocalFetch<{ views?: number }>(
        `/api/social/posts/${encodeURIComponent(postId)}/view`,
        { method: 'POST' },
        localTokenRef.current
      );
      return res.ok && typeof res.data?.views === 'number' ? res.data.views : null;
    }
    if (!auth.currentUser) return null;
    try {
      const ref = doc(db, 'posts', postId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return null;
      const next = ((snap.data() as PostDocData).views ?? 0) + 1;
      await updateDoc(ref, { views: next, updatedAt: serverTimestamp() });
      return next;
    } catch {
      return null;
    }
  }, [isLocalMode]);

  const recordPostShare = useCallback(async (postId: string) => {
    if (isLocalMode()) {
      const res = await safeLocalFetch<{ shares?: number }>(
        `/api/social/posts/${encodeURIComponent(postId)}/share`,
        { method: 'POST' },
        localTokenRef.current
      );
      return res.ok && typeof res.data?.shares === 'number' ? res.data.shares : null;
    }
    if (!auth.currentUser) return null;
    try {
      const ref = doc(db, 'posts', postId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return null;
      const next = ((snap.data() as PostDocData).shares ?? 0) + 1;
      await updateDoc(ref, { shares: next, updatedAt: serverTimestamp() });
      return next;
    } catch {
      return null;
    }
  }, [isLocalMode]);

  const fetchUserProfile = useCallback(
    async (userId: string) => {
      if (isLocalMode()) {
        const res = await safeLocalFetch<{ profile?: SocialProfile; posts?: SocialPost[] }>(
          `/api/social/users/${encodeURIComponent(userId)}`,
          {},
          localTokenRef.current
        );
        if (!res.ok || !res.data?.profile) return null;
        return {
          profile: res.data.profile,
          posts: Array.isArray(res.data.posts) ? res.data.posts : [],
        };
      }
      try {
        const snap = await getDoc(doc(db, 'publicProfiles', userId));
        if (!snap.exists()) return null;
        const d = snap.data() as ProfileDocData;
        const postsRes = await fetchSocialFeed({ authorId: userId, limit: 40 });
        const profile: SocialProfile = {
          ...profileDocToUser(d),
          followersCount: d.followersCount ?? 0,
          followingCount: d.followingCount ?? 0,
          postsCount: d.postsCount ?? postsRes.posts.length,
          isFollowing: followingIds.has(userId),
          isBlocked: blockedIds.has(userId),
        };
        return { profile, posts: postsRes.posts };
      } catch (err) {
        logFirestoreError(err, OperationType.GET, `publicProfiles/${userId}`);
        return null;
      }
    },
    [isLocalMode, fetchSocialFeed, followingIds, blockedIds]
  );

  const updateMyProfile = useCallback(
    async (payload: {
      displayName?: string;
      bio?: string;
      age?: number | null;
      avatarUrl?: string;
      coverUrl?: string;
      coverTheme?: string;
    }) => {
      if (isLocalMode()) {
        const res = await safeLocalFetch<{ user?: SocialUser }>(
          '/api/social/profile',
          { method: 'PATCH', body: JSON.stringify(payload) },
          localTokenRef.current
        );
        if (!res.ok || !res.data?.user) {
          return res.error || 'تعذر حفظ تعديلات الملف الشخصي.';
        }
        setUser(res.data.user);
        pushToast('تم تحديث ملفك الشخصي بنجاح.');
        return null;
      }
      const me = auth.currentUser;
      if (!me) return 'سجّل دخولك أولاً.';
      const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (typeof payload.displayName === 'string' && payload.displayName.trim()) {
        patch.displayName = payload.displayName.trim().slice(0, BLUEPRINT_LIMITS.displayNameMax);
      }
      if (typeof payload.bio === 'string') {
        patch.bio = payload.bio.trim().slice(0, BLUEPRINT_LIMITS.bioMax);
      }
      if (payload.coverTheme) {
        patch.coverTheme = payload.coverTheme.slice(0, 32);
      }
      const safeAvatar = validateSafeMediaUrl(payload.avatarUrl);
      if (safeAvatar) patch.avatarUrl = safeAvatar;
      const safeCover = validateSafeMediaUrl(payload.coverUrl);
      if (safeCover) patch.coverUrl = safeCover;

      try {
        await updateDoc(doc(db, 'publicProfiles', me.uid), patch);
        profileCacheRef.current.delete(me.uid);
        const refreshed = await getCachedProfile(me.uid);
        if (refreshed) setUser(refreshed);
        pushToast('تم تحديث ملفك الشخصي سحابياً.');
        return null;
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `publicProfiles/${me.uid}`);
        return 'تعذر حفظ تعديلات الملف الشخصي.';
      }
    },
    [isLocalMode, getCachedProfile, pushToast]
  );

  const toggleFollowUser = useCallback(async (targetUserId: string) => {
    if (isLocalMode()) {
      const res = await safeLocalFetch<{ following: boolean; followersCount: number }>(
        `/api/social/users/${encodeURIComponent(targetUserId)}/follow`,
        { method: 'POST' },
        localTokenRef.current
      );
      return res.ok && res.data
        ? { following: res.data.following, followersCount: res.data.followersCount }
        : null;
    }
    const me = auth.currentUser;
    const myProfile = userRef.current;
    if (!me || !myProfile) {
      setAuthModalOpen(true);
      return null;
    }
    if (targetUserId === me.uid) return null;

    const followId = `${me.uid}_${targetUserId}`;
    const followRef = doc(db, 'follows', followId);
    const targetRef = doc(db, 'publicProfiles', targetUserId);
    const meRef = doc(db, 'publicProfiles', me.uid);

    try {
      const [followSnap, targetSnap] = await Promise.all([getDoc(followRef), getDoc(targetRef)]);
      if (!targetSnap.exists()) return null;
      const currentFollowers = (targetSnap.data() as ProfileDocData).followersCount ?? 0;

      const batch = writeBatch(db);
      if (followSnap.exists()) {
        batch.delete(followRef);
        batch.update(targetRef, {
          followersCount: Math.max(0, currentFollowers - 1),
          updatedAt: serverTimestamp(),
        });
        batch.update(meRef, {
          followingCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        return { following: false, followersCount: Math.max(0, currentFollowers - 1) };
      }

      batch.set(followRef, {
        followerId: me.uid,
        followingId: targetUserId,
        createdAt: serverTimestamp(),
      });
      batch.update(targetRef, {
        followersCount: currentFollowers + 1,
        updatedAt: serverTimestamp(),
      });
      batch.update(meRef, {
        followingCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', randomId('n')), {
        userId: targetUserId,
        fromUserId: me.uid,
        fromDisplayName: myProfile.displayName.slice(0, 40),
        fromAvatarColor: myProfile.avatarColor,
        ...(myProfile.avatarUrl ? { fromAvatarUrl: myProfile.avatarUrl } : {}),
        type: 'follow',
        text: `بدأ ${myProfile.displayName} بمتابعتك.`.slice(0, 240),
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      return { following: true, followersCount: currentFollowers + 1 };
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `follows/${followId}`);
      return null;
    }
  }, [isLocalMode]);

  const toggleBlockUser = useCallback(
    async (targetUserId: string) => {
      if (isLocalMode()) {
        const res = await safeLocalFetch<{ blocked: boolean }>(
          `/api/social/users/${encodeURIComponent(targetUserId)}/block`,
          { method: 'POST' },
          localTokenRef.current
        );
        if (res.ok && res.data) {
          pushToast(res.data.blocked ? 'تم حظر المستخدم بنجاح.' : 'تم إلغاء الحظر.');
          return res.data.blocked;
        }
        return null;
      }
      const me = auth.currentUser;
      if (!me) {
        setAuthModalOpen(true);
        return null;
      }
      if (targetUserId === me.uid) return null;
      const blockId = `${me.uid}_${targetUserId}`;
      const blockRef = doc(db, 'blocks', blockId);
      try {
        const snap = await getDoc(blockRef);
        if (snap.exists()) {
          await deleteDoc(blockRef);
          pushToast('تم إلغاء الحظر.');
          return false;
        }
        await setDoc(blockRef, {
          blockerId: me.uid,
          blockedId: targetUserId,
          createdAt: serverTimestamp(),
        });
        pushToast('تم حظر المستخدم بنجاح.');
        return true;
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, `blocks/${blockId}`);
        return null;
      }
    },
    [isLocalMode, pushToast]
  );

  const fetchFollowsOverview = useCallback(async () => {
    if (isLocalMode()) {
      const res = await safeLocalFetch<{
        followers?: SocialFollowUser[];
        following?: SocialFollowUser[];
        discover?: SocialFollowUser[];
      }>('/api/social/follows', {}, localTokenRef.current);
      if (res.ok && res.data) {
        return {
          followers: Array.isArray(res.data.followers) ? res.data.followers : [],
          following: Array.isArray(res.data.following) ? res.data.following : [],
          discover: Array.isArray(res.data.discover) ? res.data.discover : [],
        };
      }
      return { followers: [], following: [], discover: [] };
    }
    try {
      const snap = await getDocs(
        query(collection(db, 'publicProfiles'), where('banned', '==', false), limit(60))
      );
      const selfId = auth.currentUser?.uid ?? '';
      const allUsers: SocialFollowUser[] = snap.docs
        .map((d) => {
          const data = d.data() as ProfileDocData;
          return {
            ...profileDocToUser(data),
            followersCount: data.followersCount ?? 0,
            followingCount: data.followingCount ?? 0,
            isFollowing: followingIds.has(d.id),
          };
        })
        .filter((u) => u.id !== selfId && !blockedIds.has(u.id));

      let followerIdSet = new Set<string>();
      if (selfId) {
        const fSnap = await getDocs(
          query(collection(db, 'follows'), where('followingId', '==', selfId), limit(100))
        );
        followerIdSet = new Set(fSnap.docs.map((d) => String(d.data().followerId || '')));
      }

      return {
        followers: allUsers.filter((u) => followerIdSet.has(u.id)),
        following: allUsers.filter((u) => followingIds.has(u.id)),
        discover: allUsers,
      };
    } catch (err) {
      logFirestoreError(err, OperationType.LIST, 'publicProfiles');
      return { followers: [], following: [], discover: [] };
    }
  }, [isLocalMode, followingIds, blockedIds]);

  const fetchNotifications = useCallback(async () => {
    if (isLocalMode()) {
      const res = await safeLocalFetch<{ notifications?: SocialNotification[] }>(
        '/api/social/notifications',
        {},
        localTokenRef.current
      );
      if (res.ok && Array.isArray(res.data?.notifications)) {
        setNotifications(res.data.notifications);
      }
    }
  }, [isLocalMode]);

  const markNotificationsRead = useCallback(async () => {
    if (isLocalMode()) {
      await safeLocalFetch('/api/social/notifications/read', { method: 'POST' }, localTokenRef.current);
      setNotifications((prev) => prev.map((n) => (n.readAt === null ? { ...n, readAt: Date.now() } : n)));
      return;
    }
    const me = auth.currentUser;
    if (!me) return;
    const unread = notifications.filter((n) => n.readAt === null);
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      unread.slice(0, 30).forEach((n) => batch.update(doc(db, 'notifications', n.id), { read: true }));
      await batch.commit();
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, 'notifications');
    }
  }, [isLocalMode, notifications]);

  const submitReport = useCallback(
    async (targetType: 'post' | 'user', targetId: string, reason: string) => {
      if (isLocalMode()) {
        const res = await safeLocalFetch(
          '/api/social/report',
          { method: 'POST', body: JSON.stringify({ targetType, targetId, reason: reason.trim() }) },
          localTokenRef.current
        );
        if (!res.ok) return res.error || 'تعذر إرسال البلاغ.';
        pushToast('تم إرسال البلاغ لفريق الإشراف بنجاح.');
        return null;
      }
      const me = auth.currentUser;
      const myProfile = userRef.current;
      if (!me || !myProfile) {
        setAuthModalOpen(true);
        return 'سجّل دخولك أولاً للإبلاغ.';
      }
      const cleanReason = reason.trim().slice(0, BLUEPRINT_LIMITS.reportReasonMax);
      if (cleanReason.length < BLUEPRINT_LIMITS.reportReasonMin) {
        return 'اكتب سبب البلاغ (3 أحرف على الأقل).';
      }
      const reportId = randomId('r');
      try {
        await setDoc(doc(db, 'reports', reportId), {
          reporterId: me.uid,
          reporterName: myProfile.displayName.slice(0, 40),
          targetType,
          targetId,
          reason: cleanReason,
          status: 'open',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast('تم إرسال البلاغ لفريق الإشراف بنجاح.');
        return null;
      } catch (err) {
        logFirestoreError(err, OperationType.CREATE, `reports/${reportId}`);
        return 'تعذر إرسال البلاغ.';
      }
    },
    [isLocalMode, pushToast]
  );

  // =========================================================================
  // Cloud Admin Moderation (Firestore Admin Email or admins/{uid})
  // =========================================================================

  const getAdminStatus = useCallback(async () => ({
    configuredViaEnv: true,
    claimed: true,
    isAdmin: isCloudAdmin,
  }), [isCloudAdmin]);

  const claimAdminPasscode = useCallback(async () => ({
    error: 'صلاحيات المشرف مربوطة مباشرة بحساب Google المالك للنظام.',
  }), []);

  const loginAdminPasscode = useCallback(async () => ({
    error: 'سجّل الدخول بحساب Google المالك لفتح لوحة الإشراف السحابية تلقائياً.',
  }), []);

  const fetchAdminOverview = useCallback(async () => {
    if (!isCloudAdmin) {
      return { error: 'لوحة الإشراف مخصصة لمالك التطبيق الموثّق عبر Google فقط.' };
    }
    try {
      const [usersSnap, postsSnap, reportsSnap] = await Promise.all([
        getDocs(query(collection(db, 'publicProfiles'), limit(100))),
        getDocs(query(collection(db, 'posts'), where('kind', 'in', ['post', 'video']), limit(150))),
        getDocs(query(collection(db, 'reports'), limit(100))),
      ]);

      const users: AdminUserView[] = usersSnap.docs.map((d) => {
        const data = d.data() as ProfileDocData;
        return {
          ...profileDocToUser(data),
          postsCount: data.postsCount ?? 0,
          followersCount: data.followersCount ?? 0,
        };
      });
      const userMap = new Map(users.map((u) => [u.id, u]));
      const postMap = new Map(postsSnap.docs.map((d) => [d.id, d.data() as PostDocData]));
      const videosCount = postsSnap.docs.filter((d) => d.data().kind === 'video').length;

      const reports: AdminReportView[] = reportsSnap.docs
        .map((d) => {
          const r = d.data() as Record<string, unknown>;
          const targetType: 'post' | 'user' = r.targetType === 'user' ? 'user' : 'post';
          const targetId = String(r.targetId || '');
          const postData = targetType === 'post' ? postMap.get(targetId) : undefined;
          const targetUser =
            targetType === 'user'
              ? userMap.get(targetId)
              : postData
              ? userMap.get(postData.authorId)
              : undefined;
          return {
            id: d.id,
            reporterId: String(r.reporterId || ''),
            targetType,
            targetId,
            reason: String(r.reason || ''),
            status: (r.status as AdminReportView['status']) || 'open',
            createdAt: tsToMs(r.createdAt),
            reporterName: String(r.reporterName || 'عضو'),
            targetPostText: postData ? (postData.text || postData.title || '') : null,
            targetUserName: targetUser?.displayName ?? null,
            targetUserId: targetUser?.id ?? null,
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);

      return {
        data: {
          stats: {
            usersCount: users.length,
            postsCount: postsSnap.size - videosCount,
            videosCount,
            openReportsCount: reports.filter((r) => r.status === 'open').length,
          },
          reports,
          users,
        },
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'adminOverview');
    }
  }, [isCloudAdmin]);

  const resolveAdminReport = useCallback(
    async (_adminToken: string, reportId: string, action: 'delete_post' | 'ban_user' | 'dismiss') => {
      if (!isCloudAdmin) return 'غير مصرح.';
      try {
        const repRef = doc(db, 'reports', reportId);
        const repSnap = await getDoc(repRef);
        if (!repSnap.exists()) return 'البلاغ غير موجود.';
        const r = repSnap.data();

        const batch = writeBatch(db);
        if (action === 'delete_post' && r.targetType === 'post') {
          batch.delete(doc(db, 'posts', String(r.targetId)));
        } else if (action === 'ban_user') {
          let targetUid = r.targetType === 'user' ? String(r.targetId) : '';
          if (!targetUid && r.targetType === 'post') {
            const pSnap = await getDoc(doc(db, 'posts', String(r.targetId)));
            if (pSnap.exists()) targetUid = String(pSnap.data().authorId || '');
          }
          if (targetUid) {
            batch.update(doc(db, 'publicProfiles', targetUid), {
              banned: true,
              updatedAt: serverTimestamp(),
            });
          }
        }
        batch.update(repRef, {
          status: action === 'dismiss' ? 'dismissed' : 'resolved',
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        return null;
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, `reports/${reportId}`);
        return 'تعذر تنفيذ إجراء الإشراف.';
      }
    },
    [isCloudAdmin]
  );

  const toggleBanUserAdmin = useCallback(
    async (_adminToken: string, userId: string) => {
      if (!isCloudAdmin) return { error: 'غير مصرح.' };
      try {
        const ref = doc(db, 'publicProfiles', userId);
        const snap = await getDoc(ref);
        if (!snap.exists()) return { error: 'الحساب غير موجود.' };
        const nextBanned = !Boolean(snap.data().banned);
        await updateDoc(ref, { banned: nextBanned, updatedAt: serverTimestamp() });
        return { banned: nextBanned };
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `publicProfiles/${userId}`);
        return { error: 'تعذر تغيير حالة الحساب.' };
      }
    },
    [isCloudAdmin]
  );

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
        firebaseReady,
        isCloudSignedIn: Boolean(fbUser),
        isCloudAdmin,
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
        loginWithGoogle,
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
