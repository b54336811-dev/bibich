import { useState } from 'react';
import {
  ArrowDown,
  Ban,
  Check,
  Edit3,
  Eye,
  Flag,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Reply,
  Share2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useSocial } from '../social/SocialContext';
import type { SocialComment, SocialPost } from '../social/types';

interface SocialFeedCardProps {
  post: SocialPost;
  onOpenProfile: (userId: string) => void;
  onPostUpdated: (updated: SocialPost) => void;
  onPostDeleted: (postId: string) => void;
  onNextPost?: () => void;
  isHighlighted?: boolean;
}

export function formatRelativeArabic(ts: number): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'الآن';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `منذ ${mins} د`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `منذ ${hrs} س`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `منذ ${days} يوم`;
  try {
    return new Date(ts).toLocaleDateString('ar-EG');
  } catch {
    return '';
  }
}

export function UserAvatar({
  displayName,
  avatarColor,
  avatarUrl,
  size = 'md',
}: {
  displayName: string;
  avatarColor: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
      ? 'h-16 w-16 text-xl'
      : 'h-10 w-10 text-sm';

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={displayName}
        className={`${sizeClass} shrink-0 rounded-full border border-white/15 object-cover`}
      />
    );
  }

  return (
    <span
      style={{ backgroundColor: avatarColor }}
      className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full font-display font-black text-slate-950`}
    >
      {displayName.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function SocialFeedCard({
  post,
  onOpenProfile,
  onPostUpdated,
  onPostDeleted,
  onNextPost,
  isHighlighted = false,
}: SocialFeedCardProps) {
  const {
    user,
    toggleLikePost,
    addCommentToPost,
    recordPostView,
    recordPostShare,
    toggleFollowUser,
    toggleBlockUser,
    updateSocialPost,
    deleteSocialPost,
    submitReport,
    showToast,
  } = useSocial();

  const [menuOpen, setMenuOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<SocialComment | null>(null);
  const [sendingComment, setSendingComment] = useState(false);
  const [viewRecorded, setViewRecorded] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(post.text);
  const [editTitle, setEditTitle] = useState(post.title);
  const [savingEdit, setSavingEdit] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');

  const isOwner = user?.id === post.authorId;

  const handleLike = async () => {
    const res = await toggleLikePost(post.id);
    if (!res) return;
    onPostUpdated({
      ...post,
      likedByMe: res.liked,
      likesCount: res.likesCount,
    });
  };

  const handleFollowToggle = async () => {
    const res = await toggleFollowUser(post.authorId);
    if (!res) return;
    onPostUpdated({
      ...post,
      author: {
        ...post.author,
        isFollowing: res.following,
        followersCount: res.followersCount,
      },
    });
  };

  const handlePlayView = async () => {
    if (viewRecorded) return;
    setViewRecorded(true);
    const nextViews = await recordPostView(post.id);
    if (nextViews !== null) {
      onPostUpdated({ ...post, views: nextViews });
    }
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/?socialPost=${encodeURIComponent(post.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('تم نسخ رابط المنشور للمشاركة.');
    } catch {
      showToast('تم تسجيل المشاركة.');
    }
    const nextShares = await recordPostShare(post.id);
    if (nextShares !== null) {
      onPostUpdated({ ...post, shares: nextShares });
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || sendingComment) return;
    setSendingComment(true);
    const res = await addCommentToPost(post.id, commentText.trim(), replyTo?.id);
    setSendingComment(false);
    if (res.comment) {
      onPostUpdated({
        ...post,
        commentsCount: res.commentsCount ?? post.commentsCount + 1,
        comments: [...post.comments, res.comment],
      });
      setCommentText('');
      setReplyTo(null);
      setCommentsOpen(true);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    const res = await updateSocialPost(post.id, { text: editText, title: editTitle });
    setSavingEdit(false);
    if (res.post) {
      onPostUpdated(res.post);
      setEditing(false);
    }
  };

  const handleDelete = async () => {
    const err = await deleteSocialPost(post.id);
    if (!err) onPostDeleted(post.id);
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = await submitReport('post', post.id, reportReason);
    if (!err) {
      setReportOpen(false);
      setReportReason('');
    }
  };

  const topComments = post.comments.filter((c) => !c.parentId);
  const repliesByParent = new Map<string, SocialComment[]>();
  for (const c of post.comments) {
    if (c.parentId) {
      const list = repliesByParent.get(c.parentId) ?? [];
      list.push(c);
      repliesByParent.set(c.parentId, list);
    }
  }

  return (
    <article
      id={`social-post-${post.id}`}
      className={`rounded-2xl border bg-[#0F121E] p-4 transition-colors sm:p-5 ${
        isHighlighted ? 'border-violet-500/70 ring-1 ring-violet-500/40' : 'border-white/10'
      }`}
    >
      {/* Author Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onOpenProfile(post.authorId)}
            className="shrink-0 focus:outline-none"
          >
            <UserAvatar
              displayName={post.author.displayName}
              avatarColor={post.author.avatarColor}
              avatarUrl={post.author.avatarUrl}
            />
          </button>
          <div className="min-w-0 text-right">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenProfile(post.authorId)}
                className="truncate font-display text-sm font-bold text-white hover:text-violet-300"
              >
                {post.author.displayName}
              </button>
              {post.author.verified && (
                <Check className="h-3.5 w-3.5 shrink-0 rounded-full bg-blue-500 p-0.5 text-white" />
              )}
            </div>
            <p className="truncate text-xs text-slate-400">
              <span dir="ltr">@{post.author.username}</span> ·{' '}
              <span>{formatRelativeArabic(post.createdAt)}</span>
              {post.updatedAt ? ' · معدّل' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isOwner && (
            <button
              type="button"
              onClick={() => void handleFollowToggle()}
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-xl px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                post.author.isFollowing
                  ? 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                  : 'bg-gradient-to-l from-violet-500 to-blue-500 text-white hover:opacity-95'
              }`}
            >
              {!post.author.isFollowing && <UserPlus className="h-3.5 w-3.5" />}
              <span>{post.author.isFollowing ? 'متابَع' : 'متابعة'}</span>
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="خيارات المنشور"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 text-slate-400 hover:bg-white/5 hover:text-white"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div className="absolute left-0 top-9 z-20 w-44 rounded-xl border border-white/15 bg-[#15192B] p-1.5 text-xs shadow-2xl">
                {isOwner ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(true);
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-slate-200 hover:bg-white/10"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-blue-400" />
                      <span>تعديل المنشور</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        void handleDelete();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-rose-300 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>حذف المحتوى</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setReportOpen(true);
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-amber-300 hover:bg-white/10"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      <span>إبلاغ عن المنشور</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        void toggleBlockUser(post.authorId);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-rose-300 hover:bg-rose-500/15"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      <span>حظر المستخدم</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Content Body */}
      {editing ? (
        <form onSubmit={(e) => void handleSaveEdit(e)} className="mt-3 space-y-2.5">
          {post.kind === 'video' && (
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="عنوان الفيديو"
              className="w-full rounded-xl border border-white/15 bg-[#090B14] px-3 py-2 text-sm font-bold text-white focus:border-violet-400 focus:outline-none"
            />
          )}
          <textarea
            rows={3}
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-[#090B14] p-3 text-sm text-white focus:border-violet-400 focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-slate-300"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="rounded-xl bg-violet-500 px-4 py-1.5 text-xs font-bold text-white"
            >
              {savingEdit ? 'جاري الحفظ...' : 'حفظ'}
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-3 space-y-2">
          {post.title && (
            <h3 className="font-display text-base font-bold text-white">{post.title}</h3>
          )}
          {post.text && (
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
              {post.text}
            </p>
          )}
          {post.caption && post.caption !== post.text && (
            <p className="text-xs leading-relaxed text-slate-400">{post.caption}</p>
          )}
        </div>
      )}

      {/* Images Grid */}
      {post.images.length > 0 && (
        <div
          className={`mt-3 grid gap-2 overflow-hidden rounded-xl ${
            post.images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
          }`}
        >
          {post.images.map((imgUrl, idx) => (
            <button
              key={`${post.id}-img-${idx}`}
              type="button"
              onClick={() => setLightboxImg(imgUrl)}
              className="group relative overflow-hidden rounded-xl bg-black/40"
            >
              <img
                src={imgUrl}
                alt={post.caption || post.text || 'صورة منشور'}
                loading="lazy"
                className="max-h-96 w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </button>
          ))}
        </div>
      )}

      {/* Video Player */}
      {post.kind === 'video' && post.videoUrl && (
        <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-black">
          <video
            src={post.videoUrl}
            poster={post.thumbnailUrl ?? undefined}
            controls
            playsInline
            preload="metadata"
            onPlay={() => void handlePlayView()}
            className="max-h-[460px] w-full bg-black object-contain"
          />
        </div>
      )}

      {/* Report Box */}
      {reportOpen && (
        <form
          onSubmit={(e) => void handleReportSubmit(e)}
          className="mt-3 space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3"
        >
          <p className="text-xs font-bold text-amber-200">سبب الإبلاغ عن هذا المحتوى:</p>
          <input
            type="text"
            required
            minLength={3}
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            placeholder="مثال: محتوى مسيء أو سبام..."
            className="w-full rounded-lg border border-white/15 bg-[#090B14] px-3 py-2 text-xs text-white focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="rounded-lg px-3 py-1 text-xs text-slate-300"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-black"
            >
              إرسال البلاغ
            </button>
          </div>
        </form>
      )}

      {/* Actions & Counters Row */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => void handleLike()}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
              post.likedByMe
                ? 'bg-rose-500/20 text-rose-300'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Heart className={`h-4 w-4 ${post.likedByMe ? 'fill-rose-400 text-rose-400' : ''}`} />
            <span className="tabular-nums">{post.likesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setCommentsOpen((v) => !v)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
          >
            <MessageCircle className="h-4 w-4 text-blue-400" />
            <span className="tabular-nums">{post.commentsCount}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleShare()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
          >
            <Share2 className="h-4 w-4 text-violet-400" />
            <span className="tabular-nums">{post.shares}</span>
          </button>

          {post.kind === 'video' && (
            <span className="inline-flex items-center gap-1 px-2 text-xs text-slate-400 tabular-nums">
              <Eye className="h-3.5 w-3.5" />
              <span>{post.views} مشاهدة</span>
            </span>
          )}
        </div>

        {onNextPost && (
          <button
            type="button"
            onClick={onNextPost}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-white/10 px-3 py-1 text-xs font-semibold text-slate-300 hover:bg-white/5 hover:text-white"
          >
            <span>التالي</span>
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Expandable Comments & Replies */}
      {commentsOpen && (
        <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
          {replyTo && (
            <div className="flex items-center justify-between rounded-lg bg-violet-500/10 px-3 py-1.5 text-xs text-violet-200">
              <span>الرد على {replyTo.author.displayName}</span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="text-slate-400 hover:text-white"
              >
                إلغاء
              </button>
            </div>
          )}

          <form onSubmit={(e) => void handleSendComment(e)} className="flex gap-2">
            <input
              type="text"
              maxLength={500}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={replyTo ? 'اكتب ردك هنا...' : 'أضف تعليقاً...'}
              className="flex-1 rounded-xl border border-white/15 bg-[#090B14] px-3 py-2 text-xs text-white focus:border-violet-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sendingComment || !commentText.trim()}
              className="rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              إرسال
            </button>
          </form>

          {topComments.length === 0 ? (
            <p className="text-center text-xs text-slate-500">لا توجد تعليقات بعد — كن أول من يعلّق.</p>
          ) : (
            <div className="space-y-2.5">
              {topComments.map((c) => {
                const replies = repliesByParent.get(c.id) ?? [];
                return (
                  <div key={c.id} className="space-y-1.5">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(c.authorId)}
                        className="shrink-0"
                      >
                        <UserAvatar
                          displayName={c.author.displayName}
                          avatarColor={c.author.avatarColor}
                          avatarUrl={c.author.avatarUrl}
                          size="sm"
                        />
                      </button>
                      <div className="flex-1 rounded-xl bg-white/[0.04] px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenProfile(c.authorId)}
                            className="text-xs font-bold text-white hover:text-violet-300"
                          >
                            {c.author.displayName}
                          </button>
                          <span className="text-[10px] text-slate-500">
                            {formatRelativeArabic(c.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-200">{c.text}</p>
                        <button
                          type="button"
                          onClick={() => setReplyTo(c)}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-violet-300 hover:text-violet-200"
                        >
                          <Reply className="h-3 w-3" />
                          <span>رد</span>
                        </button>
                      </div>
                    </div>

                    {replies.map((r) => (
                      <div key={r.id} className="mr-8 flex items-start gap-2">
                        <UserAvatar
                          displayName={r.author.displayName}
                          avatarColor={r.author.avatarColor}
                          avatarUrl={r.author.avatarUrl}
                          size="sm"
                        />
                        <div className="flex-1 rounded-xl bg-white/[0.03] px-3 py-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white">
                              {r.author.displayName}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {formatRelativeArabic(r.createdAt)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-200">{r.text}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Image Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setLightboxImg(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImg(null)}
            aria-label="إغلاق الصورة"
            className="absolute top-4 left-4 rounded-xl bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxImg}
            alt="عرض الصورة"
            className="max-h-[90vh] max-w-full rounded-xl object-contain"
          />
        </div>
      )}
    </article>
  );
}
