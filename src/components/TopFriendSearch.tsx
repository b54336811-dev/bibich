import { useEffect, useRef, useState } from 'react';
import { Check, LogIn, MessageCircle, Search, UserPlus, X } from 'lucide-react';
import { useSocial } from '../social/SocialContext';
import type { UserSearchResult } from '../social/types';

export function TopFriendSearch() {
  const {
    user,
    friends,
    incomingRequests,
    outgoingRequests,
    searchUsers,
    sendFriendRequest,
    respondFriendRequest,
    openAuthModal,
    openChatModal,
  } = useSocial();

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (!open || !user) return;
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      const list = await searchUsers(query);
      if (!cancelled) {
        setResults(list);
        setLoading(false);
      }
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, open, user, searchUsers, friends.length, incomingRequests.length, outgoingRequests.length]);

  const handleAction = async (item: UserSearchResult) => {
    if (item.relation === 'friend') {
      setOpen(false);
      openChatModal(item.id);
      return;
    }
    if (item.relation === 'incoming') {
      await respondFriendRequest(item.id, 'accept');
      setResults((prev) =>
        prev.map((r) => (r.id === item.id ? { ...r, relation: 'friend' } : r))
      );
      setOpen(false);
      openChatModal(item.id);
      return;
    }
    if (item.relation === 'none') {
      const status = await sendFriendRequest(item.id);
      if (status) {
        setResults((prev) =>
          prev.map((r) =>
            r.id === item.id
              ? { ...r, relation: status === 'accepted' || status === 'already_friends' ? 'friend' : 'outgoing' }
              : r
          )
        );
      }
    }
  };

  return (
    <div ref={containerRef} className="relative w-full max-w-xs sm:max-w-sm">
      <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#131726] px-3 py-1.5 focus-within:border-emerald-400/70">
        <Search className="h-4 w-4 shrink-0 text-slate-400" />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="ابحث عن اسم صديق..."
          aria-label="البحث عن اسم صديق"
          className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none sm:text-sm"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="مسح البحث"
            className="text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute right-0 left-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-white/15 bg-[#111624] shadow-2xl">
          {!user ? (
            <div className="p-4 text-center">
              <p className="text-xs text-slate-300">
                سجّل دخولك أو أنشئ حساباً لتتمكن من البحث عن اسم صديقك وإضافته والدردشة معه.
              </p>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  openAuthModal();
                }}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-black hover:bg-emerald-400"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>تسجيل الدخول / حساب جديد</span>
              </button>
            </div>
          ) : loading ? (
            <p className="p-4 text-center text-xs text-slate-400">جاري البحث...</p>
          ) : results.length === 0 ? (
            <p className="p-4 text-center text-xs text-slate-400">
              {query.trim()
                ? 'لا يوجد حساب بهذا الاسم — تأكد أن صديقك أنشأ حسابه أيضاً.'
                : 'لا يوجد لاعبين آخرون مسجلون حالياً.'}
            </p>
          ) : (
            <div className="max-h-72 divide-y divide-white/10 overflow-y-auto">
              {results.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-white/5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-black"
                      style={{ backgroundColor: r.avatarColor }}
                    >
                      {r.displayName.slice(0, 1)}
                      <span
                        className={`absolute -bottom-0.5 -left-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#111624] ${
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
                      onClick={() => void handleAction(r)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-bold text-black hover:bg-emerald-400"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>مراسلة</span>
                    </button>
                  ) : r.relation === 'incoming' ? (
                    <button
                      type="button"
                      onClick={() => void handleAction(r)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1.5 text-[11px] font-bold text-black hover:bg-amber-300"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>قبول الطلب</span>
                    </button>
                  ) : r.relation === 'outgoing' ? (
                    <span className="shrink-0 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300">
                      تم الإرسال
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleAction(r)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cyan-400 px-2.5 py-1.5 text-[11px] font-bold text-[#071520] hover:bg-cyan-300"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>إضافة صديق</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
