import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCheck,
  Clock,
  Gamepad2,
  LogOut,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  Skull,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useSocial } from '../social/SocialContext';
import type { UserSearchResult } from '../social/types';

interface WhatsAppChatModalProps {
  onAcceptGameInvite: (game: 'bunny' | 'horror', roomCode: string) => void;
}

const QUICK_REPLIES = [
  'السلام عليكم 👋',
  'يلا نلعب أونلاين! 🎮',
  'أنا جاهز، أرسل لي الدعوة ✅',
  'ادخل معي طور الرعب 👹',
];

function formatMessageTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function WhatsAppChatModal({ onAcceptGameInvite }: WhatsAppChatModalProps) {
  const {
    user,
    friends,
    incomingRequests,
    outgoingRequests,
    messagesByFriend,
    chatModalOpen,
    activeChatFriendId,
    chatError,
    activeInviteContext,
    closeChatModal,
    openChatModal,
    logout,
    refreshOverview,
    searchUsers,
    sendFriendRequest,
    respondFriendRequest,
    removeFriend,
    loadMessages,
    sendMessage,
    clearChatError,
  } = useSocial();

  const [msgInput, setMsgInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteGame, setInviteGame] = useState<'bunny' | 'horror'>(
    activeInviteContext?.game ?? 'horror'
  );
  const [inviteRoomCode, setInviteRoomCode] = useState(activeInviteContext?.roomCode ?? 'HRS1');
  const [liveRooms, setLiveRooms] = useState<{
    bunny: Array<{ code: string; serverName?: string; playerCount: number }>;
    horror: Array<{ code: string; serverName?: string; playerCount: number }>;
  }>({ bunny: [], horror: [] });

  // Embedded friend discovery & search inside Messages modal
  const [sidebarTab, setSidebarTab] = useState<'chats' | 'discover'>('chats');
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverResults, setDiscoverResults] = useState<UserSearchResult[]>([]);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeInviteContext) {
      setInviteGame(activeInviteContext.game);
      setInviteRoomCode(activeInviteContext.roomCode);
    }
  }, [activeInviteContext]);

  const activeFriend = friends.find((f) => f.id === activeChatFriendId) ?? null;
  const activeMessages = activeFriend ? messagesByFriend[activeFriend.id] ?? [] : [];

  useEffect(() => {
    if (chatModalOpen && activeFriend) {
      void loadMessages(activeFriend.id);
    }
  }, [chatModalOpen, activeFriend?.id, loadMessages]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length]);

  // Load discoverable users inside the chat modal whenever search changes or Discover tab is active
  useEffect(() => {
    if (!chatModalOpen || !user) return;
    if (sidebarTab !== 'discover' && friends.length > 0 && !discoverQuery.trim()) return;
    let cancelled = false;
    setDiscoverLoading(true);
    const timer = window.setTimeout(async () => {
      const list = await searchUsers(discoverQuery);
      if (!cancelled) {
        setDiscoverResults(list);
        setDiscoverLoading(false);
      }
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    chatModalOpen,
    user,
    sidebarTab,
    discoverQuery,
    friends.length,
    incomingRequests.length,
    outgoingRequests.length,
    searchUsers,
  ]);

  // Load active online servers when Invite composer is opened
  useEffect(() => {
    if (!chatModalOpen || !inviteOpen) return;
    let cancelled = false;
    void fetch('/api/rooms')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            bunnyRooms?: Array<{ code: string; serverName?: string; playerCount: number }>;
            horrorRooms?: Array<{ code: string; serverName?: string; playerCount: number }>;
          } | null
        ) => {
          if (!cancelled && data) {
            setLiveRooms({
              bunny: data.bunnyRooms ?? [],
              horror: data.horrorRooms ?? [],
            });
          }
        }
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [chatModalOpen, inviteOpen]);

  if (!chatModalOpen || !user) return null;

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFriend || !msgInput.trim() || sendingMsg) return;
    const text = msgInput.trim();
    setSendingMsg(true);
    const ok = await sendMessage(activeFriend.id, text);
    setSendingMsg(false);
    if (ok) {
      setMsgInput('');
      inputRef.current?.focus();
    }
  };

  const handleQuickReply = async (text: string) => {
    if (!activeFriend || sendingMsg) return;
    setSendingMsg(true);
    await sendMessage(activeFriend.id, text);
    setSendingMsg(false);
  };

  const handleSendInvite = async () => {
    if (!activeFriend || sendingMsg) return;
    const cleaned =
      inviteRoomCode.toUpperCase().replace(/[^A-Z0-9]/g, '') ||
      (inviteGame === 'horror' ? 'HRS1' : 'SRV1');
    setSendingMsg(true);
    const ok = await sendMessage(
      activeFriend.id,
      inviteGame === 'horror'
        ? `أدعوك للعب طور الرعب NIGHTMARE MODE معي في الغرفة #${cleaned}`
        : `أدعوك للعب لعبة الأرنب 2D معي في الغرفة #${cleaned}`,
      { game: inviteGame, roomCode: cleaned }
    );
    setSendingMsg(false);
    if (ok) setInviteOpen(false);
  };

  const handleDiscoverAction = async (item: UserSearchResult) => {
    if (item.relation === 'friend') {
      setSidebarTab('chats');
      openChatModal(item.id);
      return;
    }
    if (item.relation === 'incoming') {
      await respondFriendRequest(item.id, 'accept');
      setDiscoverResults((prev) =>
        prev.map((r) => (r.id === item.id ? { ...r, relation: 'friend' } : r))
      );
      setSidebarTab('chats');
      return;
    }
    if (item.relation === 'none') {
      const status = await sendFriendRequest(item.id);
      if (status) {
        setDiscoverResults((prev) =>
          prev.map((r) =>
            r.id === item.id
              ? {
                  ...r,
                  relation:
                    status === 'accepted' || status === 'already_friends' ? 'friend' : 'outgoing',
                }
              : r
          )
        );
      }
    }
  };

  const roomsForSelectedGame = inviteGame === 'horror' ? liveRooms.horror : liveRooms.bunny;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="محادثات الأصدقاء وطلبات الصداقة"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-5 backdrop-blur-sm"
      onClick={closeChatModal}
    >
      <div
        className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#111B21] shadow-2xl md:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sidebar: Hidden on mobile while viewing an active chat thread (WhatsApp mobile UX) */}
        <aside
          className={`${
            activeFriend ? 'hidden md:flex' : 'flex'
          } h-full w-full shrink-0 flex-col border-white/10 bg-[#111B21] md:w-84 md:border-l`}
        >
          {/* User Header */}
          <div className="flex items-center justify-between gap-2 bg-[#202C33] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-black"
                style={{ backgroundColor: user.avatarColor }}
              >
                {user.displayName.slice(0, 1)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">{user.displayName}</p>
                <p className="truncate text-[11px] text-emerald-400" dir="ltr">
                  @{user.username} · متصل
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void refreshOverview()}
                title="تحديث الرسائل والطلبات"
                aria-label="تحديث"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-emerald-300"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                title="تسجيل الخروج"
                aria-label="تسجيل الخروج"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-rose-300"
              >
                <LogOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={closeChatModal}
                aria-label="إغلاق الدردشة"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white md:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Embedded Search & Tab Switcher */}
          <div className="border-b border-white/10 bg-[#152028] p-2.5 space-y-2">
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0B141A] p-1">
              <button
                type="button"
                onClick={() => setSidebarTab('chats')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-colors ${
                  sidebarTab === 'chats'
                    ? 'bg-emerald-500 text-black'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>المحادثات ({friends.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('discover')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-colors ${
                  sidebarTab === 'discover'
                    ? 'bg-cyan-400 text-[#071520]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>إضافة أصدقاء</span>
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0B141A] px-3 py-1.5 focus-within:border-emerald-400/60">
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input
                type="text"
                value={discoverQuery}
                onFocus={() => setSidebarTab('discover')}
                onChange={(e) => {
                  setDiscoverQuery(e.target.value);
                  setSidebarTab('discover');
                }}
                placeholder="اكتب اسم صديقك للبحث والإضافة..."
                className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none"
              />
              {discoverQuery && (
                <button
                  type="button"
                  onClick={() => setDiscoverQuery('')}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {/* Incoming Friend Requests always visible at top */}
            {incomingRequests.length > 0 && (
              <div className="border-b border-white/10 bg-[#182229] p-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>طلبات صداقة واردة ({incomingRequests.length})</span>
                </div>
                <div className="mt-2 space-y-2">
                  {incomingRequests.map((req) => (
                    <div
                      key={req.from.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#202C33] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-white">
                          {req.from.displayName}
                        </p>
                        <p className="truncate text-[11px] text-slate-400" dir="ltr">
                          @{req.from.username}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void respondFriendRequest(req.from.id, 'accept')}
                          className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-black hover:bg-emerald-400"
                        >
                          قبول
                        </button>
                        <button
                          type="button"
                          onClick={() => void respondFriendRequest(req.from.id, 'decline')}
                          className="rounded-lg border border-white/15 px-2 py-1 text-[11px] text-slate-300 hover:bg-rose-500/20 hover:text-rose-200"
                        >
                          رفض
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab 1: Discover & Add Friends */}
            {sidebarTab === 'discover' ? (
              <div className="p-2.5 space-y-2">
                {discoverLoading ? (
                  <p className="py-6 text-center text-xs text-slate-400">جاري البحث عن الحسابات...</p>
                ) : discoverResults.length === 0 ? (
                  <div className="p-4 text-center">
                    <Users className="mx-auto h-8 w-8 text-slate-500" />
                    <p className="mt-2 text-xs text-slate-300">
                      {discoverQuery.trim()
                        ? 'لا يوجد حساب مطابق — اطلب من صديقك إنشاء حساب أولاً بنفس الموقع.'
                        : 'لا يوجد مستخدمون آخرون مسجلون حتى الآن.'}
                    </p>
                  </div>
                ) : (
                  discoverResults.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#182229] px-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-black"
                          style={{ backgroundColor: r.avatarColor }}
                        >
                          {r.displayName.slice(0, 1)}
                          <span
                            className={`absolute -bottom-0.5 -left-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#182229] ${
                              r.online ? 'bg-emerald-400' : 'bg-slate-500'
                            }`}
                          />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-white">{r.displayName}</p>
                          <p className="truncate text-[11px] text-slate-400" dir="ltr">
                            @{r.username}
                          </p>
                        </div>
                      </div>

                      {r.relation === 'friend' ? (
                        <button
                          type="button"
                          onClick={() => void handleDiscoverAction(r)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-bold text-black hover:bg-emerald-400"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>دردشة</span>
                        </button>
                      ) : r.relation === 'incoming' ? (
                        <button
                          type="button"
                          onClick={() => void handleDiscoverAction(r)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1.5 text-[11px] font-bold text-black hover:bg-amber-300"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>قبول</span>
                        </button>
                      ) : r.relation === 'outgoing' ? (
                        <span className="shrink-0 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300">
                          بانتظار القبول
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleDiscoverAction(r)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cyan-400 px-2.5 py-1.5 text-[11px] font-bold text-[#071520] hover:bg-cyan-300"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          <span>إضافة</span>
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            ) : (
              /* Tab 2: Friends List + Outgoing Requests + Quick Suggestions if empty */
              <>
                {outgoingRequests.length > 0 && (
                  <div className="border-b border-white/10 bg-[#141E24] px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-cyan-300">
                      <Clock className="h-3 w-3" />
                      <span>طلبات أرسلتها ({outgoingRequests.length})</span>
                    </div>
                    <div className="mt-1.5 space-y-1">
                      {outgoingRequests.map((req) => (
                        <div
                          key={req.to.id}
                          className="flex items-center justify-between text-[11px] text-slate-300"
                        >
                          <span className="truncate font-medium">
                            {req.to.displayName} (@{req.to.username})
                          </span>
                          <span className="shrink-0 text-amber-300">بانتظار الموافقة</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {friends.length === 0 ? (
                  <div className="p-4 text-center">
                    <Users className="mx-auto h-9 w-9 text-slate-500" />
                    <p className="mt-2.5 text-xs font-bold text-slate-200">
                      أضف صديقك لبدء المحادثة فوراً
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      بمجرد قبول الصداقة يمكنك مراسلته هنا مثل واتساب ودعوته للعب أونلاين.
                    </p>
                    <button
                      type="button"
                      onClick={() => setSidebarTab('discover')}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-[#071520] hover:bg-cyan-300"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>استعراض اللاعبين وإضافة صديق</span>
                    </button>

                    {discoverResults.length > 0 && (
                      <div className="mt-4 space-y-1.5 text-right">
                        <p className="text-[11px] font-bold text-slate-400">لاعبون متاحون للإضافة:</p>
                        {discoverResults.slice(0, 5).map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[#182229] px-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-white">{r.displayName}</p>
                              <p className="truncate text-[10px] text-slate-400" dir="ltr">
                                @{r.username}
                              </p>
                            </div>
                            {r.relation === 'none' ? (
                              <button
                                type="button"
                                onClick={() => void handleDiscoverAction(r)}
                                className="shrink-0 rounded-lg bg-cyan-400 px-2.5 py-1 text-[11px] font-bold text-[#071520]"
                              >
                                إضافة
                              </button>
                            ) : (
                              <span className="shrink-0 text-[10px] text-amber-300">
                                {r.relation === 'outgoing' ? 'تم الإرسال' : 'معلق'}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-white/5">
                    {friends.map((f) => {
                      const selected = activeFriend?.id === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => openChatModal(f.id)}
                          className={`flex w-full items-center gap-3 px-4 py-3 text-right transition-colors ${
                            selected ? 'bg-[#2A3942]' : 'hover:bg-[#202C33]'
                          }`}
                        >
                          <span
                            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-black"
                            style={{ backgroundColor: f.avatarColor }}
                          >
                            {f.displayName.slice(0, 1)}
                            <span
                              className={`absolute -bottom-0.5 -left-0.5 h-3 w-3 rounded-full border-2 border-[#111B21] ${
                                f.online ? 'bg-emerald-400' : 'bg-slate-500'
                              }`}
                            />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-bold text-white">
                                {f.displayName}
                              </span>
                              {f.lastMessage && (
                                <span className="shrink-0 text-[10px] text-slate-400">
                                  {formatMessageTime(f.lastMessage.createdAt)}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <span className="truncate text-xs text-slate-400">
                                {f.lastMessage ? f.lastMessage.text : `@${f.username} · اضغط للدردشة`}
                              </span>
                              {f.unreadCount > 0 && (
                                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[10px] font-bold text-black">
                                  {f.unreadCount}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </aside>

        {/* Active WhatsApp-Style Chat Thread */}
        <section
          className={`${
            activeFriend ? 'flex' : 'hidden md:flex'
          } h-full flex-1 flex-col bg-[#0B141A]`}
        >
          {activeFriend ? (
            <>
              {/* Chat Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#202C33] px-3 py-3 sm:px-4">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openChatModal('')}
                    aria-label="العودة لقائمة الأصدقاء"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-slate-200 hover:bg-white/10 md:hidden"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <span
                    className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-black"
                    style={{ backgroundColor: activeFriend.avatarColor }}
                  >
                    {activeFriend.displayName.slice(0, 1)}
                    <span
                      className={`absolute -bottom-0.5 -left-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#202C33] ${
                        activeFriend.online ? 'bg-emerald-400' : 'bg-slate-500'
                      }`}
                    />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-white">{activeFriend.displayName}</p>
                    <p className="text-[11px] text-emerald-300/90">
                      {activeFriend.online ? 'متصل الآن' : `@${activeFriend.username}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => setInviteOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-black hover:bg-emerald-400"
                  >
                    <Gamepad2 className="h-4 w-4" />
                    <span>دعوة للعب أونلاين</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeFriend(activeFriend.id)}
                    title="إزالة من الأصدقاء"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-rose-300"
                  >
                    <UserMinus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={closeChatModal}
                    aria-label="إغلاق"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Inline Game Room Invite Composer */}
              {inviteOpen && (
                <div className="border-b border-emerald-500/30 bg-[#152229] px-4 py-3 space-y-2">
                  <p className="text-xs font-bold text-emerald-300">
                    أرسل دعوة مباشرة لصديقك للدخول معك في نفس الغرفة أونلاين:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={inviteGame}
                      onChange={(e) => {
                        const next = e.target.value === 'bunny' ? 'bunny' : 'horror';
                        setInviteGame(next);
                        if (!activeInviteContext) {
                          setInviteRoomCode(next === 'horror' ? 'HRS1' : 'SRV1');
                        }
                      }}
                      className="rounded-lg border border-white/15 bg-[#0B141A] px-3 py-1.5 text-xs text-white"
                    >
                      <option value="horror">طور الرعب NIGHTMARE MODE</option>
                      <option value="bunny">لعبة الأرنب 2D</option>
                    </select>
                    <input
                      type="text"
                      dir="ltr"
                      maxLength={8}
                      value={inviteRoomCode}
                      onChange={(e) => setInviteRoomCode(e.target.value.toUpperCase())}
                      placeholder="HRS1"
                      className="w-24 rounded-lg border border-white/15 bg-[#0B141A] px-2.5 py-1.5 text-center font-mono text-xs font-bold text-amber-300 uppercase"
                    />
                    <button
                      type="button"
                      disabled={sendingMsg}
                      onClick={() => void handleSendInvite()}
                      className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-black hover:bg-emerald-400 disabled:opacity-60"
                    >
                      إرسال الدعوة
                    </button>
                  </div>
                  {roomsForSelectedGame.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-slate-400">سيرفرات مفتوحة الآن:</span>
                      {roomsForSelectedGame.slice(0, 4).map((rm) => (
                        <button
                          key={rm.code}
                          type="button"
                          onClick={() => setInviteRoomCode(rm.code)}
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                            inviteRoomCode === rm.code
                              ? 'border-amber-400 bg-amber-400/20 text-amber-300'
                              : 'border-white/15 bg-[#0B141A] text-slate-300 hover:text-white'
                          }`}
                        >
                          #{rm.code} ({rm.playerCount})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {chatError && (
                <div className="flex items-center justify-between gap-2 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-200">
                  <span>{chatError}</span>
                  <button
                    type="button"
                    onClick={clearChatError}
                    className="rounded px-2 py-0.5 text-[11px] hover:bg-white/10"
                  >
                    إخفاء
                  </button>
                </div>
              )}

              {/* Messages Feed */}
              <div className="flex-1 space-y-2.5 overflow-y-auto bg-[radial-gradient(circle_at_top,_rgba(16,185,129,0.06),_transparent_55%)] px-4 py-4">
                {activeMessages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    ابدأ المحادثة مع {activeFriend.displayName} الآن — الرسائل تصل فوراً مثل واتساب!
                  </p>
                ) : (
                  activeMessages.map((m) => {
                    const isMine = m.fromId === user.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex ${isMine ? 'justify-start' : 'justify-end'}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs shadow ${
                            isMine
                              ? 'rounded-tr-sm bg-[#005C4B] text-white'
                              : 'rounded-tl-sm bg-[#202C33] text-slate-100'
                          }`}
                        >
                          <p className="leading-relaxed whitespace-pre-wrap break-words">{m.text}</p>

                          {m.invite && (
                            <div className="mt-2 rounded-xl border border-white/15 bg-black/30 p-2.5">
                              <div className="flex items-center gap-1.5 font-bold text-amber-300">
                                {m.invite.game === 'horror' ? (
                                  <Skull className="h-4 w-4 text-rose-400" />
                                ) : (
                                  <Gamepad2 className="h-4 w-4 text-amber-300" />
                                )}
                                <span>
                                  {m.invite.game === 'horror'
                                    ? 'دعوة إلى طور الرعب 3D'
                                    : 'دعوة إلى لعبة الأرنب 2D'}
                                </span>
                              </div>
                              <p className="mt-1 font-mono text-[11px] text-slate-300">
                                رمز الغرفة: #{m.invite.roomCode}
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  closeChatModal();
                                  onAcceptGameInvite(m.invite!.game, m.invite!.roomCode);
                                }}
                                className="mt-2 w-full rounded-lg bg-emerald-400 px-3 py-1.5 text-center text-[11px] font-bold text-black hover:bg-emerald-300"
                              >
                                دخول الغرفة الآن مع صديقك
                              </button>
                            </div>
                          )}

                          <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-white/65">
                            <span>{formatMessageTime(m.createdAt)}</span>
                            {isMine &&
                              (m.readAt ? (
                                <CheckCheck className="h-3.5 w-3.5 text-sky-300" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={threadEndRef} />
              </div>

              {/* Quick Reply Chips */}
              <div className="flex items-center gap-1.5 overflow-x-auto border-t border-white/5 bg-[#111B21] px-3 py-2">
                {QUICK_REPLIES.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    disabled={sendingMsg}
                    onClick={() => void handleQuickReply(qr)}
                    className="shrink-0 rounded-full border border-white/10 bg-[#202C33] px-3 py-1 text-[11px] text-slate-200 transition-colors hover:border-emerald-400/50 hover:text-white disabled:opacity-50"
                  >
                    {qr}
                  </button>
                ))}
              </div>

              {/* Message Composer */}
              <form
                onSubmit={(e) => void handleSendText(e)}
                className="flex items-center gap-2 border-t border-white/10 bg-[#202C33] px-4 py-3"
              >
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={500}
                  value={msgInput}
                  onChange={(e) => setMsgInput(e.target.value)}
                  placeholder={`اكتب رسالة إلى ${activeFriend.displayName}...`}
                  className="min-w-0 flex-1 rounded-xl bg-[#2A3942] px-4 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingMsg || !msgInput.trim()}
                  aria-label="إرسال الرسالة"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-black hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
                <MessageCircle className="h-8 w-8" />
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-white">
                محادثات الأصدقاء الفورية
              </h3>
              <p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-400">
                اختر صديقاً من القائمة الجانبية لبدء الدردشة أو أضف أصدقاءك مباشرة من تبويب «إضافة أصدقاء» وأرسل لهم دعوة للدخول معك في نفس الغرفة أونلاين.
              </p>
              <button
                type="button"
                onClick={closeChatModal}
                className="mt-5 rounded-xl border border-white/15 px-4 py-2 text-xs text-slate-300 hover:text-white"
              >
                إغلاق النافذة
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
