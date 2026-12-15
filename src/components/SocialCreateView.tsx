import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  Film,
  FolderKanban,
  Heart,
  ImagePlus,
  MessageCircle,
  PenSquare,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useSocial } from '../social/SocialContext';
import type { SocialPost } from '../social/types';

interface SocialCreateViewProps {
  onPublished: (post: SocialPost) => void;
}

export function SocialCreateView({ onPublished }: SocialCreateViewProps) {
  const {
    user,
    openAuthModal,
    uploadMediaFiles,
    createSocialPost,
    fetchSocialFeed,
    updateSocialPost,
    deleteSocialPost,
  } = useSocial();

  const [mode, setMode] = useState<'post' | 'video' | 'manage'>('post');

  // Create Post state
  const [postText, setPostText] = useState('');
  const [postCaption, setPostCaption] = useState('');
  const [postFiles, setPostFiles] = useState<Array<{ file: File; preview: string }>>([]);
  const [publishingPost, setPublishingPost] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  // Upload Video state
  const [videoTitle, setVideoTitle] = useState('');
  const [videoDesc, setVideoDesc] = useState('');
  const [videoFile, setVideoFile] = useState<{ file: File; preview: string; durationSec: number } | null>(null);
  const [thumbFile, setThumbFile] = useState<{ file: File; preview: string } | null>(null);
  const [publishingVideo, setPublishingVideo] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);

  // Manage Content state
  const [myItems, setMyItems] = useState<SocialPost[]>([]);
  const [manageLoading, setManageLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editText, setEditText] = useState('');

  useEffect(() => {
    if (mode !== 'manage' || !user) return;
    let cancelled = false;
    setManageLoading(true);
    void fetchSocialFeed({ authorId: user.id, limit: 40 }).then((res) => {
      if (!cancelled) {
        setMyItems(res.posts);
        setManageLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [mode, user, fetchSocialFeed]);

  if (!user) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-8 text-center">
        <PenSquare className="mx-auto h-10 w-10 text-violet-400" />
        <h3 className="mt-3 font-display text-lg font-bold text-white">سجّل دخولك لإنشاء محتوى</h3>
        <p className="mt-1.5 text-sm text-slate-400">
          أنشئ حساباً أو سجّل الدخول لنشر الصور والمنشورات ورفع الفيديوهات على BIBICH SOCIAL.
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="mt-4 inline-flex min-h-[42px] items-center justify-center rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 px-6 py-2 text-sm font-bold text-white"
        >
          تسجيل الدخول / إنشاء حساب
        </button>
      </div>
    );
  }

  const handleSelectImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []).slice(0, 6 - postFiles.length);
    const mapped = selected.map((file) => ({
      file,
      preview: URL.createObjectURL(file),
    }));
    setPostFiles((prev) => [...prev, ...mapped].slice(0, 6));
    e.target.value = '';
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    setPostError(null);
    if (!postText.trim() && postFiles.length === 0) {
      setPostError('اكتب نصاً أو أضف صورة قبل النشر.');
      return;
    }
    setPublishingPost(true);
    let imageUrls: string[] = [];
    if (postFiles.length > 0) {
      const up = await uploadMediaFiles(postFiles.map((p) => p.file));
      if (up.error) {
        setPublishingPost(false);
        setPostError(up.error);
        return;
      }
      imageUrls = up.files.filter((f) => f.kind === 'image').map((f) => f.url);
    }
    const created = await createSocialPost({
      kind: 'post',
      text: postText.trim(),
      caption: postCaption.trim() || undefined,
      images: imageUrls,
    });
    setPublishingPost(false);
    if (created.error || !created.post) {
      setPostError(created.error ?? 'تعذر نشر المنشور.');
      return;
    }
    setPostText('');
    setPostCaption('');
    setPostFiles([]);
    onPublished(created.post);
  };

  const handleSelectVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    setVideoError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 60 * 1024 * 1024) {
      setVideoError('حجم الفيديو يتجاوز 60 ميجابايت. اختر فيديو أصغر.');
      return;
    }
    const url = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      const dur = Math.round(probe.duration || 0);
      if (dur > 300) {
        URL.revokeObjectURL(url);
        setVideoError('مدة الفيديو يجب ألا تتجاوز 5 دقائق.');
        return;
      }
      setVideoFile({ file, preview: url, durationSec: dur });
    };
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      setVideoError('تعذر قراءة ملف الفيديو — تأكد أنه بصيغة MP4 أو WEBM أو MOV.');
    };
    probe.src = url;
  };

  const handlePublishVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setVideoError(null);
    if (!videoFile) {
      setVideoError('اختر ملف فيديو أولاً للمعاينة والرفع.');
      return;
    }
    setPublishingVideo(true);
    const upVid = await uploadMediaFiles([videoFile.file]);
    if (upVid.error || !upVid.files[0]) {
      setPublishingVideo(false);
      setVideoError(upVid.error ?? 'فشل رفع ملف الفيديو.');
      return;
    }
    let thumbUrl: string | undefined;
    if (thumbFile) {
      const upThumb = await uploadMediaFiles([thumbFile.file]);
      if (upThumb.error) {
        setPublishingVideo(false);
        setVideoError(upThumb.error);
        return;
      }
      thumbUrl = upThumb.files[0]?.url;
    }

    const created = await createSocialPost({
      kind: 'video',
      title: videoTitle.trim() || 'فيديو جديد',
      text: videoDesc.trim(),
      caption: videoDesc.trim(),
      videoUrl: upVid.files[0].url,
      thumbnailUrl: thumbUrl,
      durationSec: videoFile.durationSec,
    });
    setPublishingVideo(false);
    if (created.error || !created.post) {
      setVideoError(created.error ?? 'تعذر نشر الفيديو.');
      return;
    }
    setVideoTitle('');
    setVideoDesc('');
    setVideoFile(null);
    setThumbFile(null);
    onPublished(created.post);
  };

  const handleSaveManageEdit = async (postId: string) => {
    const res = await updateSocialPost(postId, { title: editTitle, text: editText });
    if (res.post) {
      setMyItems((prev) => prev.map((p) => (p.id === postId ? res.post! : p)));
      setEditingId(null);
    }
  };

  const handleDeleteManageItem = async (postId: string) => {
    const err = await deleteSocialPost(postId);
    if (!err) {
      setMyItems((prev) => prev.filter((p) => p.id !== postId));
    }
  };

  return (
    <div className="space-y-5">
      {/* 3 Sub-Options Header */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setMode('post')}
          className={`flex items-center gap-3 rounded-2xl border p-4 text-right transition-colors ${
            mode === 'post'
              ? 'border-violet-500/60 bg-violet-500/15 text-white'
              : 'border-white/10 bg-[#0F121E] text-slate-300 hover:bg-white/5'
          }`}
        >
          <PenSquare className="h-5 w-5 shrink-0 text-violet-400" />
          <div>
            <p className="font-display text-sm font-bold">1. إنشاء منشور</p>
            <p className="text-[11px] text-slate-400">نص وصورة أو عدة صور مع وصف</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMode('video')}
          className={`flex items-center gap-3 rounded-2xl border p-4 text-right transition-colors ${
            mode === 'video'
              ? 'border-blue-500/60 bg-blue-500/15 text-white'
              : 'border-white/10 bg-[#0F121E] text-slate-300 hover:bg-white/5'
          }`}
        >
          <Film className="h-5 w-5 shrink-0 text-blue-400" />
          <div>
            <p className="font-display text-sm font-bold">2. رفع فيديو</p>
            <p className="text-[11px] text-slate-400">من الهاتف أو الحاسوب مع معاينة</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMode('manage')}
          className={`flex items-center gap-3 rounded-2xl border p-4 text-right transition-colors ${
            mode === 'manage'
              ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
              : 'border-white/10 bg-[#0F121E] text-slate-300 hover:bg-white/5'
          }`}
        >
          <FolderKanban className="h-5 w-5 shrink-0 text-cyan-300" />
          <div>
            <p className="font-display text-sm font-bold">3. إدارة المحتوى</p>
            <p className="text-[11px] text-slate-400">تعديل وحذف وإحصائيات التفاعل</p>
          </div>
        </button>
      </div>

      {/* Mode 1: Create Post */}
      {mode === 'post' && (
        <form
          onSubmit={(e) => void handlePublishPost(e)}
          className="space-y-4 rounded-2xl border border-white/10 bg-[#0F121E] p-5"
        >
          <h3 className="font-display text-base font-bold text-white">إنشاء منشور جديد</h3>
          {postError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
              {postError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-300">نص المنشور</label>
            <textarea
              rows={4}
              maxLength={2000}
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              placeholder="شارك لحظاتك، لقطات اللعب، أو أفكارك مع مجتمع BIBICH..."
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#090B14] p-3 text-sm text-white focus:border-violet-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300">
              وصف إضافي للصورة أو المنشور (اختياري)
            </label>
            <input
              type="text"
              maxLength={500}
              value={postCaption}
              onChange={(e) => setPostCaption(e.target.value)}
              placeholder="وصف مختصر يظهر مع المنشور"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#090B14] px-3.5 py-2.5 text-sm text-white focus:border-violet-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-violet-400/50 bg-violet-500/10 px-4 py-2.5 text-xs font-bold text-violet-200 hover:bg-violet-500/20">
              <ImagePlus className="h-4 w-4" />
              <span>إضافة صورة أو عدة صور (حتى 6 صور)</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                onChange={handleSelectImages}
                className="hidden"
              />
            </label>

            {postFiles.length > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {postFiles.map((item, idx) => (
                  <div key={idx} className="relative overflow-hidden rounded-xl border border-white/10">
                    <img src={item.preview} alt="" className="h-32 w-full object-cover" />
                    <button
                      type="button"
                      onClick={() =>
                        setPostFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="إزالة الصورة"
                      className="absolute top-1.5 left-1.5 rounded-lg bg-black/75 p-1 text-white hover:bg-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={publishingPost}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 px-6 py-2.5 text-sm font-bold text-white hover:opacity-95 disabled:opacity-60"
            >
              <Upload className="h-4 w-4" />
              <span>{publishingPost ? 'جاري الرفع والنشر...' : 'نشر المحتوى الآن'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Mode 2: Upload Video */}
      {mode === 'video' && (
        <form
          onSubmit={(e) => void handlePublishVideo(e)}
          className="space-y-4 rounded-2xl border border-white/10 bg-[#0F121E] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-white">رفع فيديو احترافي</h3>
            <span className="text-xs text-slate-400">MP4 / WEBM / MOV · حد أقصى 60MB و 5 دقائق</span>
          </div>

          {videoError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
              {videoError}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-300">عنوان الفيديو</label>
            <input
              type="text"
              required
              maxLength={120}
              value={videoTitle}
              onChange={(e) => setVideoTitle(e.target.value)}
              placeholder="مثال: هروب أسطوري في طور الرعب"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#090B14] px-3.5 py-2.5 text-sm text-white focus:border-blue-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300">وصف الفيديو</label>
            <textarea
              rows={3}
              maxLength={1000}
              value={videoDesc}
              onChange={(e) => setVideoDesc(e.target.value)}
              placeholder="اكتب وصفاً يوضح تفاصيل الفيديو..."
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#090B14] p-3 text-sm text-white focus:border-blue-400 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-blue-400/50 bg-blue-500/10 px-4 py-2.5 text-xs font-bold text-blue-200 hover:bg-blue-500/20">
              <Film className="h-4 w-4" />
              <span>{videoFile ? 'تغيير ملف الفيديو' : 'اختيار فيديو من الهاتف أو الحاسوب'}</span>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={handleSelectVideo}
                className="hidden"
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/10">
              <ImagePlus className="h-4 w-4 text-violet-400" />
              <span>{thumbFile ? 'تغيير الصورة المصغرة' : 'اختيار صورة مصغرة (اختياري)'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setThumbFile({ file: f, preview: URL.createObjectURL(f) });
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          </div>

          {thumbFile && (
            <div className="relative w-52 overflow-hidden rounded-xl border border-white/10">
              <img src={thumbFile.preview} alt="صورة مصغرة" className="h-28 w-full object-cover" />
              <button
                type="button"
                onClick={() => setThumbFile(null)}
                className="absolute top-1.5 left-1.5 rounded-lg bg-black/75 p-1 text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {videoFile && (
            <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-black/50 p-3">
              <div className="flex items-center justify-between text-xs text-emerald-300">
                <span className="flex items-center gap-1.5 font-bold">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>معاينة الفيديو قبل النشر ({videoFile.durationSec} ثانية)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setVideoFile(null)}
                  className="text-slate-400 hover:text-white"
                >
                  إزالة
                </button>
              </div>
              <video
                src={videoFile.preview}
                poster={thumbFile?.preview}
                controls
                playsInline
                className="max-h-72 w-full rounded-lg bg-black"
              />
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={publishingVideo || !videoFile}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-l from-blue-500 to-violet-500 px-6 py-2.5 text-sm font-bold text-white hover:opacity-95 disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              <span>{publishingVideo ? 'جاري التحقق والرفع...' : 'رفع ونشر الفيديو'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Mode 3: Manage My Content */}
      {mode === 'manage' && (
        <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0F121E] p-5">
          <h3 className="font-display text-base font-bold text-white">إدارة منشوراتي وفيديوهاتي</h3>
          {manageLoading ? (
            <p className="py-8 text-center text-xs text-slate-400">جاري تحميل محتواك...</p>
          ) : myItems.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              لم تنشر أي منشورات أو فيديوهات بعد. ابدأ بإنشاء أول منشور أو رفع فيديو!
            </p>
          ) : (
            <div className="space-y-3">
              {myItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-white/10 bg-[#0A0C15] p-4"
                >
                  {editingId === item.id ? (
                    <div className="space-y-2">
                      {item.kind === 'video' && (
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#121524] px-3 py-1.5 text-xs font-bold text-white"
                        />
                      )}
                      <textarea
                        rows={2}
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="w-full rounded-lg border border-white/15 bg-[#121524] p-2.5 text-xs text-white"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-white/10 px-3 py-1 text-xs text-slate-300"
                        >
                          إلغاء
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveManageEdit(item.id)}
                          className="rounded-lg bg-violet-500 px-3 py-1 text-xs font-bold text-white"
                        >
                          حفظ التعديل
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs font-bold text-violet-300">
                          {item.kind === 'video' ? 'فيديو' : 'منشور'} ·{' '}
                          {new Date(item.createdAt).toLocaleDateString('ar-EG')}
                        </p>
                        {item.title && (
                          <p className="truncate text-sm font-bold text-white">{item.title}</p>
                        )}
                        <p className="line-clamp-2 text-xs text-slate-300">{item.text}</p>
                        <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-400 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Heart className="h-3.5 w-3.5 text-rose-400" />
                            {item.likesCount}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MessageCircle className="h-3.5 w-3.5 text-blue-400" />
                            {item.commentsCount}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Eye className="h-3.5 w-3.5 text-cyan-300" />
                            {item.views}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.id);
                            setEditTitle(item.title);
                            setEditText(item.text);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-3 py-1.5 text-xs font-semibold text-blue-300 hover:bg-white/5"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>تعديل</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteManageItem(item.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </div>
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
