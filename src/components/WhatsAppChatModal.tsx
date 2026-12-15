import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCheck,
  Gamepad2,
  LogOut,
  MessageCircle,
  Send,
  Skull,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { useSocial } from '../social/SocialContext';

interface WhatsAppChatModalProps {
  onAcceptGameInvite: (game: 'bunny' | 'horror', roomCode: string) => void;
}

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
    messagesByFriend,
    chatModalOpen,
    activeChatFriendId,
    activeInviteContext,
    closeChatModal,
    openChatModal,
    logout,
    respondFriendRequest,
    removeFriend,
    loadMessages,
    sendMessage,
  } = useSocial();

  const [msgInput, setMsgInput] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteGame, setInviteGame] = useState<'bunny' | 'horror'>(
    activeInviteContext?.game ?? 'horror'
  );
  const [inviteRoomCode, setInviteRoomCode] = useState(activeInviteContext?.roomCode ?? 'HRS1');
  const threadEndRef = useRef<HTMLDivElement | null>(null);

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

  if (!chatModalOpen || !user) return null;

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFriend || !msgInput.trim()) return;
    const text = msgInput.trim();
    setMsgInput('');
    await sendMessage(activeFriend.id, text);
  };

  const handleSendInvite = async () => {
    if (!activeFriend) return;
    const cleaned = inviteRoomCode.toUpperCase().replace(/[^A-Z0-9]/g, '') || (inviteGame === 'horror' ? 'HRS1' : 'SRV1');
    const ok = await sendMessage(
      activeFriend.id,
      inviteGame === 'horror'
        ? `أدعوك للعب طور الرعب NIGHTMARE MODE معي في الغرفة #${cleaned}`
        : `أدعوك للعب لعبة الأرنب 2D معي في الغرفة #${cleaned}`,
      { game: inviteGame, roomCode: cleaned }
    );
    if (ok) setInviteOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="محادثات الأصدقاء وطلبات الصداقة"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-5 backdrop-blur-sm"
      onClick={closeChatModal}
    >
      <div
        className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#111B21] shadow-2xl md:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sidebar: User Info, Incoming Friend Requests & Friends List */}
        <aside className="flex w-full shrink-0 flex-col border-b border-white/10 bg-[#111B21] md:w-80 md:border-b-0 md:border-l">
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
                onClick={() => void logout()}
                title="تسجيل الخروج"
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

          <div className="flex-1 overflow-y-auto">
            {/* Incoming Friend Requests */}
            {incomingRequests.length > 0 && (
              <div className="border-b border-white/10 bg-[#182229] p-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>طلبات الصداقة ({incomingRequests.length})</span>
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

            {/* Friends List */}
            {friends.length === 0 ? (
              <div className="p-6 text-center">
                <Users className="mx-auto h-10 w-10 text-slate-500" />
                <p className="mt-3 text-xs font-semibold text-slate-300">
                  لا يوجد أصدقاء مضافون بعد.
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  استعمل شريط البحث في أعلى الموقع لكتابة اسم صديقك وإرسال طلب صداقة له!
                </p>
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
                            {f.lastMessage ? f.lastMessage.text : `@${f.username}`}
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
          </div>
        </aside>

        {/* Active WhatsApp-Style Chat Thread */}
        <section className="flex flex-1 flex-col bg-[#0B141A]">
          {activeFriend ? (
            <>
              {/* Chat Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#202C33] px-4 py-3">
                <div className="flex items-center gap-3">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-black"
                    style={{ backgroundColor: activeFriend.avatarColor }}
                  >
                    {activeFriend.displayName.slice(0, 1)}
                  </span>
                  <div>
                    <p className="text-sm font-bold text-white">{activeFriend.displayName}</p>
                    <p className="text-[11px] text-slate-300">
                      {activeFriend.online ? 'متصل الآن' : `@${activeFriend.username}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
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
                    className="hidden h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white md:inline-flex"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Inline Game Room Invite Composer */}
              {inviteOpen && (
                <div className="border-b border-emerald-500/30 bg-[#152229] px-4 py-3">
                  <p className="text-xs font-bold text-emerald-300">
                    إرسال دعوة مباشرة لصديقك للانضمام لنفس الغرفة أونلاين:
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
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
                      onClick={() => void handleSendInvite()}
                      className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-black hover:bg-emerald-400"
                    >
                      إرسال الدعوة
                    </button>
                  </div>
                </div>
              )}

              {/* Messages Feed */}
              <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-4">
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
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs shadow ${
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

              {/* Message Composer */}
              <form
                onSubmit={(e) => void handleSendText(e)}
                className="flex items-center gap-2 border-t border-white/10 bg-[#202C33] px-4 py-3"
              >
                <input
                  type="text"
                  maxLength={500}
                  value={msgInput}
                  onChange={(e) => setMsgInput(e.target.value)}
                  placeholder={`اكتب رسالة إلى ${activeFriend.displayName}...`}
                  className="min-w-0 flex-1 rounded-xl bg-[#2A3942] px-4 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="إرسال الرسالة"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-black hover:bg-emerald-400"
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
                اختر صديقاً من القائمة الجانبية لبدء الدردشة أو أرسل له دعوة للدخول معك في نفس الغرفة أونلاين بضغطة واحدة.
              </p>
              <button
                type="button"
                onClick={closeChatModal}
                className="mt-5 hidden rounded-xl border border-white/15 px-4 py-2 text-xs text-slate-300 hover:text-white md:inline-flex"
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
