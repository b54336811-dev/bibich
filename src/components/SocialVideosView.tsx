import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Film,
  Heart,
  MessageCircle,
  Play,
  Share2,
  X,
} from 'lucide-react';
import { useSocial } from '../social/SocialContext';
import type { SocialPost } from '../social/types';
import { formatRelativeArabic, UserAvatar } from './SocialFeedCard';

interface SocialVideosViewProps {
  videos: SocialPost[];
  loading: boolean;
  onOpenProfile: (userId: string) => void;
  onPostUpdated: (updated: SocialPost) => void;
  onGoCreateVideo: () => void;
}

export function SocialVideosView({
  videos,
  loading,
  onOpenProfile,
  onPostUpdated,
  onGoCreateVideo,
}: SocialVideosViewProps) {
  const { toggleLikePost, addCommentToPost, recordPostView, recordPostShare, showToast } =
    useSocial();

  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [commentInput, setCommentInput] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  const activeVideo = activeIdx !== null ? videos[activeIdx] ?? null : null;

  const openVideoAt = async (index: number) => {
    setActiveIdx(index);
    const v = videos[index];
    if (v) {
      const nextViews = await recordPostView(v.id);
      if (nextViews !== null) {
        onPostUpdated({ ...v, views: nextViews });
      }
    }
  };

  const handleRateChange = (videoEl: HTMLVideoElement | null, rate: number) => {
    setPlaybackRate(rate);
    if (videoEl) videoEl.playbackRate = rate;
  };

  const handleLikeActive = async () => {
    if (!activeVideo) return;
    const res = await toggleLikePost(activeVideo.id);
    if (res) {
      onPostUpdated({ ...activeVideo, likedByMe: res.liked, likesCount: res.likesCount });
    }
  };

  const handleShareActive = async () => {
    if (!activeVideo) return;
    const link = `${window.location.origin}/?socialPost=${encodeURIComponent(activeVideo.id)}`;
    try {
      await navigator.clipboard.writeText(link);
      showToast('تم نسخ رابط الفيديو.');
    } catch {
      showToast('تمت مشاركة الفيديو.');
    }
    const nextShares = await recordPostShare(activeVideo.id);
    if (nextShares !== null) {
      onPostUpdated({ ...activeVideo, shares: nextShares });
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVideo || !commentInput.trim() || sendingComment) return;
    setSendingComment(true);
    const res = await addCommentToPost(activeVideo.id, commentInput.trim());
    setSendingComment(false);
    if (res.comment) {
      onPostUpdated({
        ...activeVideo,
        commentsCount: res.commentsCount ?? activeVideo.commentsCount + 1,
        comments: [...activeVideo.comments, res.comment],
      });
      setCommentInput('');
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-12 text-center text-sm text-slate-400">
        جاري تحميل الفيديوهات...
      </div>
    );
  }

  if (videos.length === 0) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-10 text-center">
        <Film className="mx-auto h-10 w-10 text-blue-400" />
        <h3 className="mt-3 font-display text-lg font-bold text-white">لا توجد فيديوهات منشورة بعد</h3>
        <p className="mt-1.5 text-xs text-slate-400">
          كن أول من يرفع مقطع فيديو من الهاتف أو الحاسوب ليظهر هنا للجميع.
        </p>
        <button
          type="button"
          onClick={onGoCreateVideo}
          className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-gradient-to-l from-blue-500 to-violet-500 px-5 py-2 text-xs font-bold text-white"
        >
          رفع فيديو الآن
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {videos.map((v, idx) => (
          <article
            key={v.id}
            className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0F121E] transition-colors hover:border-violet-500/50"
          >
            <button
              type="button"
              onClick={() => void openVideoAt(idx)}
              className="relative aspect-video w-full overflow-hidden bg-black text-right"
            >
              {v.thumbnailUrl ? (
                <img
                  src={v.thumbnailUrl}
                  alt={v.title || 'فيديو'}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              ) : (
                <video
                  src={v.videoUrl ?? undefined}
                  preload="metadata"
                  muted
                  playsInline
                  className="h-full w-full object-cover"
                />
              )}
              <div className="absolute inset-0 flex items-center justify-center bg-black/30 transition-colors group-hover:bg-black/45">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-l from-violet-500 to-blue-500 text-white shadow-xl">
                  <Play className="h-5 w-5 fill-current" />
                </span>
              </div>
              {v.durationSec ? (
                <span className="absolute bottom-2 left-2 rounded-md bg-black/75 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                  {Math.floor(v.durationSec / 60)}:{String(v.durationSec % 60).padStart(2, '0')}
                </span>
              ) : null}
            </button>

            <div className="flex flex-1 flex-col justify-between p-3.5">
              <div>
                <h3 className="line-clamp-1 font-display text-sm font-bold text-white">
                  {v.title || 'فيديو بدون عنوان'}
                </h3>
                {v.text && (
                  <p className="mt-1 line-clamp-2 text-xs text-slate-400">{v.text}</p>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                <button
                  type="button"
                  onClick={() => onOpenProfile(v.authorId)}
                  className="flex min-w-0 items-center gap-2 text-right hover:text-violet-300"
                >
                  <UserAvatar
                    displayName={v.author.displayName}
                    avatarColor={v.author.avatarColor}
                    avatarUrl={v.author.avatarUrl}
                    size="sm"
                  />
                  <span className="truncate text-xs font-semibold text-slate-200">
                    {v.author.displayName}
                  </span>
                </button>

                <div className="flex items-center gap-2.5 text-[11px] text-slate-400 tabular-nums shrink-0">
                  <span className="inline-flex items-center gap-1">
                    <Eye className="h-3.5 w-3.5 text-cyan-300" />
                    {v.views}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Heart className="h-3.5 w-3.5 text-rose-400" />
                    {v.likesCount}
                  </span>
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* Video Player Theater Modal */}
      {activeVideo && activeIdx !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeVideo.title || 'مشاهدة الفيديو'}
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/90 p-3 backdrop-blur-md sm:p-6"
          onClick={() => setActiveIdx(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0D101B] lg:flex-row"
          >
            {/* Video Stage */}
            <div className="flex flex-1 flex-col bg-black">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-xs text-slate-300">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={activeIdx <= 0}
                    onClick={() => void openVideoAt(activeIdx - 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 hover:bg-white/10 disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                    <span>السابق</span>
                  </button>
                  <button
                    type="button"
                    disabled={activeIdx >= videos.length - 1}
                    onClick={() => void openVideoAt(activeIdx + 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 hover:bg-white/10 disabled:opacity-40"
                  >
                    <span>التالي</span>
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">السرعة / البث:</span>
                  {[0.75, 1, 1.25, 1.5].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        const vid = document.getElementById('bibich-theater-video') as HTMLVideoElement | null;
                        handleRateChange(vid, r);
                      }}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        playbackRate === r ? 'bg-violet-500 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {r}x
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setActiveIdx(null)}
                    aria-label="إغلاق"
                    className="mr-2 rounded-lg bg-white/10 p-1.5 text-white hover:bg-white/20"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <video
                id="bibich-theater-video"
                key={activeVideo.id}
                src={activeVideo.videoUrl ?? undefined}
                poster={activeVideo.thumbnailUrl ?? undefined}
                controls
                autoPlay
                playsInline
                preload="auto"
                onLoadedData={(e) => {
                  e.currentTarget.playbackRate = playbackRate;
                }}
                className="max-h-[60vh] w-full flex-1 bg-black object-contain lg:max-h-[78vh]"
              />
            </div>

            {/* Info & Comments Drawer */}
            <div className="flex w-full flex-col border-t border-white/10 bg-[#101423] lg:w-88 lg:border-t-0 lg:border-r">
              <div className="border-b border-white/10 p-4">
                <button
                  type="button"
                  onClick={() => {
                    setActiveIdx(null);
                    onOpenProfile(activeVideo.authorId);
                  }}
                  className="flex items-center gap-2.5 text-right"
                >
                  <UserAvatar
                    displayName={activeVideo.author.displayName}
                    avatarColor={activeVideo.author.avatarColor}
                    avatarUrl={activeVideo.author.avatarUrl}
                  />
                  <div>
                    <p className="text-sm font-bold text-white hover:text-violet-300">
                      {activeVideo.author.displayName}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {formatRelativeArabic(activeVideo.createdAt)} · {activeVideo.views} مشاهدة
                    </p>
                  </div>
                </button>
                <h3 className="mt-3 font-display text-base font-bold text-white">
                  {activeVideo.title}
                </h3>
                {activeVideo.text && (
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{activeVideo.text}</p>
                )}

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleLikeActive()}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold ${
                      activeVideo.likedByMe
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-white/5 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Heart
                      className={`h-4 w-4 ${activeVideo.likedByMe ? 'fill-rose-400 text-rose-400' : ''}`}
                    />
                    <span className="tabular-nums">{activeVideo.likesCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareActive()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/5 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
                  >
                    <Share2 className="h-4 w-4 text-violet-400" />
                    <span className="tabular-nums">{activeVideo.shares}</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-4 max-h-52 lg:max-h-none">
                <p className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
                  <MessageCircle className="h-3.5 w-3.5 text-blue-400" />
                  <span>التعليقات ({activeVideo.commentsCount})</span>
                </p>
                {activeVideo.comments.length === 0 ? (
                  <p className="text-xs text-slate-500">لا توجد تعليقات بعد.</p>
                ) : (
                  activeVideo.comments.map((c) => (
                    <div key={c.id} className="rounded-xl bg-white/5 p-2.5 text-xs">
                      <p className="font-bold text-white">{c.author.displayName}</p>
                      <p className="mt-0.5 text-slate-200">{c.text}</p>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => void handleAddComment(e)}
                className="flex gap-2 border-t border-white/10 p-3"
              >
                <input
                  type="text"
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="أضف تعليقاً..."
                  className="flex-1 rounded-xl border border-white/15 bg-[#090B14] px-3 py-2 text-xs text-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingComment || !commentInput.trim()}
                  className="rounded-xl bg-violet-500 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  إرسال
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
