import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  Film,
  Flame,
  Gamepad2,
  Home,
  LogIn,
  MessageCircle,
  PenSquare,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useSocial } from '../social/SocialContext';
import type {
  SocialFollowUser,
  SocialPost,
  SocialProfile,
  SocialUser,
} from '../social/types';
import { SocialAdminView } from './SocialAdminView';
import { SocialCreateView } from './SocialCreateView';
import { formatRelativeArabic, SocialFeedCard, UserAvatar } from './SocialFeedCard';
import { SocialProfileView } from './SocialProfileView';
import { SocialVideosView } from './SocialVideosView';

export type SocialSectionId =
  | 'home'
  | 'videos'
  | 'posts'
  | 'followers'
  | 'messages'
  | 'notifications'
  | 'profile'
  | 'create'
  | 'admin';

interface BibichSocialHubProps {
  onBackToGames: () => void;
  onAcceptGameInvite: (game: 'bunny' | 'horror', roomCode: string) => void;
  initialPostId?: string | null;
}

export function BibichSocialHub({
  onBackToGames,
  onAcceptGameInvite,
  initialPostId = null,
}: BibichSocialHubProps) {
  const {
    user,
    friends,
    messagesByFriend,
    notifications,
    unreadNotificationsCount,
    totalUnread,
    activeChatFriendId,
    openAuthModal,
    openChatModal,
    refreshOverview,
    loadMessages,
    sendMessage,
    startDirectChatWithUser,
    fetchSocialFeed,
    fetchFollowsOverview,
    toggleFollowUser,
    markNotificationsRead,
  } = useSocial();

  const [section, setSection] = useState<SocialSectionId>('home');
  const [sortMode, setSortMode] = useState<'latest' | 'popular'>('latest');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedPosts, setFeedPosts] = useState<SocialPost[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);

  const [profileUserId, setProfileUserId] = useState<string | null>(null);

  // Followers section state
  const [followTab, setFollowTab] = useState<'discover' | 'followers' | 'following'>('discover');
  const [followersList, setFollowersList] = useState<SocialFollowUser[]>([]);
  const [followingList, setFollowingList] = useState<SocialFollowUser[]>([]);
  const [discoverList, setDiscoverList] = useState<SocialFollowUser[]>([]);
  const [followsLoading, setFollowsLoading] = useState(false);

  // Embedded Messages input
  const [dmInput, setDmInput] = useState('');
  const [dmSending, setDmSending] = useState(false);

  const loadFeed = useCallback(
    async (opts?: { append?: boolean }) => {
      const kind = section === 'videos' ? 'video' : section === 'posts' ? 'post' : 'all';
      if (!opts?.append) setFeedLoading(true);
      const offset = opts?.append ? feedPosts.length : 0;
      const res = await fetchSocialFeed({
        sort: sortMode,
        kind,
        q: searchQuery.trim() || undefined,
        offset,
        limit: 20,
      });
      setFeedLoading(false);
      setHasMore(res.hasMore);
      if (opts?.append) {
        setFeedPosts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.posts.filter((p) => !seen.has(p.id))];
        });
      } else {
        setFeedPosts(res.posts);
      }
    },
    [section, sortMode, searchQuery, feedPosts.length, fetchSocialFeed]
  );

  useEffect(() => {
    if (section === 'home' || section === 'videos' || section === 'posts') {
      void loadFeed({ append: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, sortMode, searchQuery, user?.id]);

  useEffect(() => {
    if (initialPostId) {
      window.setTimeout(() => {
        document
          .getElementById(`social-post-${initialPostId}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 450);
    }
  }, [initialPostId, feedPosts.length]);

  useEffect(() => {
    if (section !== 'followers' && section !== 'home') return;
    let cancelled = false;
    setFollowsLoading(true);
    void fetchFollowsOverview().then((res) => {
      if (!cancelled) {
        setFollowersList(res.followers);
        setFollowingList(res.following);
        setDiscoverList(res.discover);
        setFollowsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [section, user?.id, fetchFollowsOverview]);

  useEffect(() => {
    if (section === 'notifications' && unreadNotificationsCount > 0) {
      void markNotificationsRead();
    }
  }, [section, unreadNotificationsCount, markNotificationsRead]);

  const handleOpenProfile = (targetId: string) => {
    setProfileUserId(targetId);
    setSection('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleMessageTarget = (target: SocialUser | SocialProfile) => {
    if (!user) {
      openAuthModal();
      return;
    }
    startDirectChatWithUser(target);
    setSection('messages');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleFollowInList = async (targetId: string) => {
    const res = await toggleFollowUser(targetId);
    if (!res) return;
    const updateArr = (arr: SocialFollowUser[]) =>
      arr.map((u) =>
        u.id === targetId
          ? { ...u, isFollowing: res.following, followersCount: res.followersCount }
          : u
      );
    setDiscoverList(updateArr);
    setFollowersList(updateArr);
    setFollowingList(updateArr);
  };

  const handleScrollToNextPost = (currentIdx: number) => {
    const next = feedPosts[currentIdx + 1];
    if (!next) return;
    document
      .getElementById(`social-post-${next.id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const activeChatPeer = friends.find((f) => f.id === activeChatFriendId) ?? friends[0] ?? null;
  const activeDmThread = activeChatPeer ? messagesByFriend[activeChatPeer.id] ?? [] : [];

  const handleSendEmbeddedDm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChatPeer || !dmInput.trim() || dmSending) return;
    setDmSending(true);
    const ok = await sendMessage(activeChatPeer.id, dmInput.trim());
    setDmSending(false);
    if (ok) setDmInput('');
  };

  const navItems: Array<{
    id: SocialSectionId;
    label: string;
    Icon: typeof Home;
    badge?: number;
  }> = [
    { id: 'home', label: 'الرئيسية', Icon: Home },
    { id: 'videos', label: 'الفيديوهات', Icon: Film },
    { id: 'posts', label: 'المنشورات', Icon: Sparkles },
    { id: 'followers', label: 'المتابعون', Icon: Users },
    { id: 'messages', label: 'الرسائل', Icon: MessageCircle, badge: totalUnread },
    {
      id: 'notifications',
      label: 'الإشعارات',
      Icon: Bell,
      badge: unreadNotificationsCount,
    },
    { id: 'profile', label: 'صفحتي الشخصية', Icon: User },
    { id: 'create', label: 'إنشاء محتوى', Icon: PenSquare },
    { id: 'admin', label: 'الإشراف والحماية', Icon: ShieldCheck },
  ];

  const effectiveProfileId = profileUserId ?? user?.id ?? null;

  return (
    <div className="min-h-screen bg-[#07080F] text-[#F4F5F8] pb-20 lg:pb-8">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0A0C16]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:flex-nowrap">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onBackToGames}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              <Gamepad2 className="h-3.5 w-3.5 text-amber-300" />
              <span className="hidden sm:inline">ألعاب BIBICH</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('home')}
              dir="ltr"
              className="font-display text-lg font-black tracking-[0.14em] text-white whitespace-nowrap shrink-0"
            >
              BIBICH{' '}
              <span className="bg-gradient-to-r from-violet-400 to-blue-400 bg-clip-text text-transparent">
                SOCIAL
              </span>
            </button>
          </div>

          {/* Search Bar */}
          <div className="order-3 w-full lg:order-2 lg:max-w-md lg:flex-1">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 right-3 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (section !== 'home' && section !== 'videos' && section !== 'posts') {
                    setSection('home');
                  }
                }}
                placeholder="ابحث عن منشورات، فيديوهات، أو أعضاء..."
                className="w-full rounded-xl border border-white/15 bg-[#111524] py-2 pr-9 pl-3.5 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />
            </div>
          </div>

          {/* Right User & Notification Controls */}
          <div className="order-2 flex items-center gap-2 shrink-0 lg:order-3">
            <button
              type="button"
              onClick={() => setSection('create')}
              className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-95 whitespace-nowrap shrink-0"
            >
              <PenSquare className="h-3.5 w-3.5" />
              <span>نشر محتوى</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('notifications')}
              aria-label="الإشعارات"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#121626] text-slate-200 hover:border-violet-400/50"
            >
              <Bell className="h-4 w-4 text-violet-300" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -left-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => handleOpenProfile(user.id)}
                className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-white/15 bg-[#121626] px-3 py-1.5 text-xs font-bold text-white hover:border-violet-400/50 whitespace-nowrap shrink-0"
              >
                <UserAvatar
                  displayName={user.displayName}
                  avatarColor={user.avatarColor}
                  avatarUrl={user.avatarUrl}
                  size="sm"
                />
                <span className="hidden max-w-[90px] truncate sm:inline">{user.displayName}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openAuthModal}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 px-3.5 py-1.5 text-xs font-bold text-white whitespace-nowrap shrink-0"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>دخول</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main 3-Column / Responsive Workspace */}
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 pt-5 sm:px-6 lg:grid-cols-12">
        {/* Sidebar Navigation (Desktop) */}
        <aside className="hidden lg:col-span-3 lg:block">
          <div className="sticky top-20 space-y-1.5 rounded-2xl border border-white/10 bg-[#0D101B] p-3">
            {navItems.map(({ id, label, Icon, badge }) => {
              const active = section === id && (id !== 'profile' || profileUserId === user?.id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === 'profile') setProfileUserId(user?.id ?? null);
                    setSection(id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-bold transition-colors ${
                    active
                      ? 'bg-gradient-to-l from-violet-500/25 to-blue-500/20 text-white ring-1 ring-violet-400/40'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 whitespace-nowrap">
                    <Icon className={`h-4 w-4 ${active ? 'text-violet-300' : 'text-slate-400'}`} />
                    <span>{label}</span>
                  </span>
                  {badge ? (
                    <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-black text-white tabular-nums">
                      {badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Center Main Content Area */}
        <main className="lg:col-span-9 space-y-5">
          {/* 1. Home & 3. Posts Feed */}
          {(section === 'home' || section === 'posts') && (
            <div className="space-y-4">
              {/* Sort & Quick Composer Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0F121E] px-4 py-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSortMode('latest')}
                    className={`rounded-xl px-4 py-1.5 text-xs font-bold transition-colors ${
                      sortMode === 'latest'
                        ? 'bg-gradient-to-l from-violet-500 to-blue-500 text-white'
                        : 'bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    الأحدث
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortMode('popular')}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold transition-colors ${
                      sortMode === 'popular'
                        ? 'bg-gradient-to-l from-violet-500 to-blue-500 text-white'
                        : 'bg-white/5 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Flame className="h-3.5 w-3.5 text-amber-300" />
                    <span>الأكثر تفاعلًا</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadFeed({ append: false })}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/5"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>تحديث</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSection('create')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500/20 px-3.5 py-1.5 text-xs font-bold text-violet-200 hover:bg-violet-500/30"
                  >
                    <PenSquare className="h-3.5 w-3.5" />
                    <span>منشور جديد</span>
                  </button>
                </div>
              </div>

              {feedLoading ? (
                <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-12 text-center text-sm text-slate-400">
                  جاري تحميل المنشورات الحقيقية...
                </div>
              ) : feedPosts.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-10 text-center">
                  <Sparkles className="mx-auto h-10 w-10 text-violet-400" />
                  <h3 className="mt-3 font-display text-lg font-bold text-white">
                    {searchQuery.trim()
                      ? 'لم يتم العثور على نتائج مطابقة لبحثك'
                      : 'لا توجد منشورات بعد في BIBICH SOCIAL'}
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-400">
                    المنشورات والفيديوهات التي ينشرها الأعضاء الحقيقيون تظهر هنا مباشرةً بدون أي محتوى تجريبي ثابت.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSection('create')}
                    className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 px-5 py-2 text-xs font-bold text-white"
                  >
                    <PenSquare className="h-4 w-4" />
                    <span>انشر أول منشور أو فيديو</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {feedPosts.map((post, idx) => (
                    <SocialFeedCard
                      key={post.id}
                      post={post}
                      isHighlighted={initialPostId === post.id}
                      onOpenProfile={handleOpenProfile}
                      onPostUpdated={(u) =>
                        setFeedPosts((prev) => prev.map((x) => (x.id === u.id ? u : x)))
                      }
                      onPostDeleted={(id) =>
                        setFeedPosts((prev) => prev.filter((x) => x.id !== id))
                      }
                      onNextPost={
                        idx < feedPosts.length - 1 ? () => handleScrollToNextPost(idx) : undefined
                      }
                    />
                  ))}
                  {hasMore && (
                    <button
                      type="button"
                      onClick={() => void loadFeed({ append: true })}
                      className="w-full rounded-xl border border-white/15 bg-[#0F121E] py-3 text-xs font-bold text-slate-200 hover:bg-white/5"
                    >
                      عرض المزيد من المنشورات
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 2. Videos Dedicated Section */}
          {section === 'videos' && (
            <SocialVideosView
              videos={feedPosts.filter((p) => p.kind === 'video')}
              loading={feedLoading}
              onOpenProfile={handleOpenProfile}
              onPostUpdated={(u) =>
                setFeedPosts((prev) => prev.map((x) => (x.id === u.id ? u : x)))
              }
              onGoCreateVideo={() => setSection('create')}
            />
          )}

          {/* 4. Followers & Discovery */}
          {section === 'followers' && (
            <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0F121E] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-white">المتابعون والأعضاء</h2>
                <div className="flex gap-1.5 rounded-xl bg-[#090B14] p-1 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setFollowTab('discover')}
                    className={`rounded-lg px-3 py-1.5 ${
                      followTab === 'discover' ? 'bg-violet-500 text-white' : 'text-slate-400'
                    }`}
                  >
                    أعضاء BIBICH ({discoverList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFollowTab('followers')}
                    className={`rounded-lg px-3 py-1.5 ${
                      followTab === 'followers' ? 'bg-violet-500 text-white' : 'text-slate-400'
                    }`}
                  >
                    المتابعون ({followersList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFollowTab('following')}
                    className={`rounded-lg px-3 py-1.5 ${
                      followTab === 'following' ? 'bg-violet-500 text-white' : 'text-slate-400'
                    }`}
                  >
                    تتابعهم ({followingList.length})
                  </button>
                </div>
              </div>

              {followsLoading ? (
                <p className="py-8 text-center text-xs text-slate-400">جاري التحميل...</p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(followTab === 'discover'
                    ? discoverList
                    : followTab === 'followers'
                    ? followersList
                    : followingList
                  ).map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#090B14] p-3.5"
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenProfile(u.id)}
                        className="flex min-w-0 items-center gap-3 text-right"
                      >
                        <UserAvatar
                          displayName={u.displayName}
                          avatarColor={u.avatarColor}
                          avatarUrl={u.avatarUrl}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-white hover:text-violet-300">
                            {u.displayName}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">
                            <span dir="ltr">@{u.username}</span> · {u.followersCount} متابع
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMessageTarget(u)}
                          aria-label="مراسلة"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 text-blue-300 hover:bg-blue-500/15"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleFollowInList(u.id)}
                          className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold ${
                            u.isFollowing
                              ? 'border border-white/15 bg-white/5 text-slate-200'
                              : 'bg-gradient-to-l from-violet-500 to-blue-500 text-white'
                          }`}
                        >
                          {u.isFollowing ? (
                            <>
                              <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                              <span>متابَع</span>
                            </>
                          ) : (
                            <>
                              <UserPlus className="h-3.5 w-3.5" />
                              <span>متابعة</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                  {(followTab === 'discover'
                    ? discoverList
                    : followTab === 'followers'
                    ? followersList
                    : followingList
                  ).length === 0 && (
                    <p className="col-span-2 py-8 text-center text-xs text-slate-400">
                      لا يوجد أعضاء في هذه القائمة بعد.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 5. Embedded Messages Workspace */}
          {section === 'messages' && (
            <div className="rounded-2xl border border-white/10 bg-[#0F121E] overflow-hidden">
              {!user ? (
                <div className="p-10 text-center">
                  <MessageCircle className="mx-auto h-10 w-10 text-blue-400" />
                  <h3 className="mt-3 font-display text-lg font-bold text-white">
                    سجّل دخولك للرسائل الخاصة
                  </h3>
                  <button
                    type="button"
                    onClick={openAuthModal}
                    className="mt-4 rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 px-6 py-2.5 text-xs font-bold text-white"
                  >
                    تسجيل الدخول
                  </button>
                </div>
              ) : (
                <div className="grid min-h-[460px] grid-cols-1 md:grid-cols-12">
                  {/* Peers List */}
                  <div className="border-b border-white/10 p-3 md:col-span-4 md:border-b-0 md:border-l">
                    <div className="mb-2.5 flex items-center justify-between">
                      <span className="text-xs font-bold text-white">المحادثات ({friends.length})</span>
                      <button
                        type="button"
                        onClick={() => {
                          void refreshOverview();
                          openChatModal();
                        }}
                        className="text-[11px] font-semibold text-violet-300 hover:text-violet-200"
                      >
                        نافذة كاملة / دعوة لعب
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {friends.length === 0 ? (
                        <p className="py-6 text-center text-xs text-slate-400">
                          افتح ملف أي مستخدم واضغط «إرسال رسالة» لبدء محادثة فورية.
                        </p>
                      ) : (
                        friends.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              startDirectChatWithUser(f);
                              void loadMessages(f.id);
                            }}
                            className={`flex w-full items-center justify-between gap-2.5 rounded-xl p-2.5 text-right transition-colors ${
                              activeChatPeer?.id === f.id
                                ? 'bg-violet-500/20 ring-1 ring-violet-400/40'
                                : 'hover:bg-white/5'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <UserAvatar
                                displayName={f.displayName}
                                avatarColor={f.avatarColor}
                                avatarUrl={f.avatarUrl}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-white">{f.displayName}</p>
                                <p className="truncate text-[11px] text-slate-400">
                                  {f.lastMessage?.text ?? 'ابدأ المحادثة...'}
                                </p>
                              </div>
                            </div>
                            {f.unreadCount > 0 && (
                              <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-black text-black">
                                {f.unreadCount}
                              </span>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Active Chat Thread */}
                  <div className="flex flex-col md:col-span-8">
                    {activeChatPeer ? (
                      <>
                        <div className="flex items-center justify-between border-b border-white/10 bg-[#131728] px-4 py-3">
                          <button
                            type="button"
                            onClick={() => handleOpenProfile(activeChatPeer.id)}
                            className="flex items-center gap-2.5"
                          >
                            <UserAvatar
                              displayName={activeChatPeer.displayName}
                              avatarColor={activeChatPeer.avatarColor}
                              avatarUrl={activeChatPeer.avatarUrl}
                              size="sm"
                            />
                            <div className="text-right">
                              <p className="text-xs font-bold text-white">
                                {activeChatPeer.displayName}
                              </p>
                              <p className="text-[10px] text-emerald-400">
                                {activeChatPeer.online ? 'متصل الآن' : 'غير متصل'}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => void loadMessages(activeChatPeer.id)}
                            aria-label="تحديث المحادثة"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
                          >
                            <RefreshCw className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="flex-1 space-y-2 overflow-y-auto bg-[#080A12] p-4 max-h-96">
                          {activeDmThread.length === 0 ? (
                            <p className="py-10 text-center text-xs text-slate-500">
                              أرسل تحية للبدء!
                            </p>
                          ) : (
                            activeDmThread.map((m) => {
                              const mine = m.fromId === user.id;
                              return (
                                <div
                                  key={m.id}
                                  className={`flex ${mine ? 'justify-start' : 'justify-end'}`}
                                >
                                  <div
                                    className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs ${
                                      mine
                                        ? 'bg-gradient-to-l from-violet-600 to-blue-600 text-white'
                                        : 'bg-[#171B2C] text-slate-100'
                                    }`}
                                  >
                                    <p className="leading-relaxed">{m.text}</p>
                                    {m.invite && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onAcceptGameInvite(m.invite!.game, m.invite!.roomCode)
                                        }
                                        className="mt-2 inline-flex items-center gap-1 rounded-lg bg-black/30 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-black/50"
                                      >
                                        <Gamepad2 className="h-3.5 w-3.5" />
                                        <span>دخول الغرفة #{m.invite.roomCode}</span>
                                      </button>
                                    )}
                                    <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-70">
                                      <span>{formatRelativeArabic(m.createdAt)}</span>
                                      {mine &&
                                        (m.readAt ? (
                                          <CheckCheck className="h-3 w-3 text-cyan-200" />
                                        ) : (
                                          <Check className="h-3 w-3" />
                                        ))}
                                    </div>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>

                        <form
                          onSubmit={(e) => void handleSendEmbeddedDm(e)}
                          className="flex gap-2 border-t border-white/10 bg-[#131728] p-3"
                        >
                          <input
                            type="text"
                            value={dmInput}
                            onChange={(e) => setDmInput(e.target.value)}
                            placeholder="اكتب رسالتك هنا..."
                            className="flex-1 rounded-xl border border-white/15 bg-[#090B14] px-3.5 py-2 text-xs text-white focus:border-violet-400 focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={dmSending || !dmInput.trim()}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>إرسال</span>
                          </button>
                        </form>
                      </>
                    ) : (
                      <div className="flex flex-1 items-center justify-center p-8 text-xs text-slate-400">
                        اختر محادثة من القائمة للبدء.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 6. Notifications */}
          {section === 'notifications' && (
            <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0F121E] p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-white">الإشعارات</h2>
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void markNotificationsRead()}
                    className="text-xs font-semibold text-violet-300 hover:text-violet-200"
                  >
                    تحديد الكل كمقروء
                  </button>
                )}
              </div>

              {!user ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  سجّل دخولك لمتابعة الإشعارات الفورية للتفاعلات والرسائل.
                </p>
              ) : notifications.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">لا توجد إشعارات حالياً.</p>
              ) : (
                <div className="space-y-2">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-xs ${
                        n.readAt === null
                          ? 'border-violet-500/40 bg-violet-500/10'
                          : 'border-white/10 bg-[#090B14]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {n.fromUser && (
                          <button
                            type="button"
                            onClick={() => handleOpenProfile(n.fromUser!.id)}
                            className="shrink-0"
                          >
                            <UserAvatar
                              displayName={n.fromUser.displayName}
                              avatarColor={n.fromUser.avatarColor}
                              avatarUrl={n.fromUser.avatarUrl}
                              size="sm"
                            />
                          </button>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-white">{n.text}</p>
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {formatRelativeArabic(n.createdAt)}
                          </p>
                        </div>
                      </div>
                      {n.type === 'dm' && (
                        <button
                          type="button"
                          onClick={() => {
                            if (n.fromUser) startDirectChatWithUser(n.fromUser);
                            setSection('messages');
                          }}
                          className="shrink-0 rounded-lg bg-blue-500/20 px-2.5 py-1 text-[11px] font-bold text-blue-200"
                        >
                          رد
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 7. Profile */}
          {section === 'profile' && (
            effectiveProfileId ? (
              <SocialProfileView
                targetUserId={effectiveProfileId}
                onOpenProfile={handleOpenProfile}
                onMessageUser={handleMessageTarget}
              />
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-10 text-center">
                <User className="mx-auto h-10 w-10 text-violet-400" />
                <h3 className="mt-3 font-display text-lg font-bold text-white">صفحتك الشخصية</h3>
                <p className="mt-1.5 text-xs text-slate-400">
                  سجّل الدخول لتخصيص صورتك الشخصية وغلافك وعرض منشوراتك وفيديوهاتك.
                </p>
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="mt-4 rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 px-6 py-2.5 text-xs font-bold text-white"
                >
                  تسجيل الدخول
                </button>
              </div>
            )
          )}

          {/* 8. Create & Manage Content */}
          {section === 'create' && (
            <SocialCreateView
              onPublished={(post) => {
                setFeedPosts((prev) => [post, ...prev]);
                setSection(post.kind === 'video' ? 'videos' : 'home');
              }}
            />
          )}

          {/* 9. Moderation & Protection Dashboard */}
          {section === 'admin' && <SocialAdminView />}
        </main>
      </div>

      {/* Responsive Mobile Bottom Nav Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-white/10 bg-[#0A0C16]/95 px-1 py-1.5 backdrop-blur-md lg:hidden">
        {(
          [
            { id: 'home', label: 'الرئيسية', Icon: Home },
            { id: 'videos', label: 'فيديو', Icon: Film },
            { id: 'create', label: 'نشر', Icon: PenSquare },
            { id: 'messages', label: 'الرسائل', Icon: MessageCircle, badge: totalUnread },
            { id: 'followers', label: 'المتابعون', Icon: Users },
            { id: 'profile', label: 'حسابي', Icon: User },
          ] as Array<{ id: SocialSectionId; label: string; Icon: typeof Home; badge?: number }>
        ).map(({ id, label, Icon, badge }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === 'profile') setProfileUserId(user?.id ?? null);
                setSection(id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`relative flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-[10px] font-bold ${
                active ? 'text-violet-300' : 'text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
              {badge ? (
                <span className="absolute -top-0.5 right-1 inline-flex min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white">
                  {badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
