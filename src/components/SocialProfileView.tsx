import { useEffect, useState } from 'react';
import {
  Ban,
  Camera,
  Check,
  Edit3,
  Film,
  Flag,
  Image as ImageIcon,
  MessageCircle,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useSocial } from '../social/SocialContext';
import type { SocialPost, SocialProfile } from '../social/types';
import { SocialFeedCard, UserAvatar } from './SocialFeedCard';

const COVER_THEMES: Record<string, string> = {
  'cosmic-violet': 'from-violet-900/80 via-indigo-900/70 to-blue-900/80',
  'electric-blue': 'from-blue-900/85 via-cyan-900/65 to-slate-900',
  'crimson-night': 'from-rose-950/85 via-purple-950/75 to-slate-950',
};

interface SocialProfileViewProps {
  targetUserId: string;
  onOpenProfile: (userId: string) => void;
  onMessageUser: (profile: SocialProfile) => void;
}

export function SocialProfileView({
  targetUserId,
  onOpenProfile,
  onMessageUser,
}: SocialProfileViewProps) {
  const {
    user,
    fetchUserProfile,
    updateMyProfile,
    uploadMediaFiles,
    toggleFollowUser,
    toggleBlockUser,
    submitReport,
  } = useSocial();

  const [profile, setProfile] = useState<SocialProfile | null>(null);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<'posts' | 'photos' | 'videos'>('posts');

  const [editingBio, setEditingBio] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAge, setEditAge] = useState('');
  const [editTheme, setEditTheme] = useState('cosmic-violet');
  const [saving, setSaving] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchUserProfile(targetUserId).then((res) => {
      if (!cancelled) {
        if (res) {
          setProfile(res.profile);
          setPosts(res.posts);
          setEditName(res.profile.displayName);
          setEditBio(res.profile.bio ?? '');
          setEditAge(res.profile.age ? String(res.profile.age) : '');
          setEditTheme(res.profile.coverTheme ?? 'cosmic-violet');
        } else {
          setProfile(null);
        }
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [targetUserId, fetchUserProfile]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-10 text-center text-sm text-slate-400">
        جاري تحميل الملف الشخصي...
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-10 text-center text-sm text-slate-400">
        تعذر العثور على هذا الحساب.
      </div>
    );
  }

  const isMe = user?.id === profile.id;
  const coverGradient =
    COVER_THEMES[profile.coverTheme ?? 'cosmic-violet'] ?? COVER_THEMES['cosmic-violet'];

  const handleUploadAvatarOrCover = async (
    kind: 'avatar' | 'cover',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const up = await uploadMediaFiles([file]);
    if (up.files[0]) {
      const url = up.files[0].url;
      const err = await updateMyProfile(
        kind === 'avatar' ? { avatarUrl: url } : { coverUrl: url }
      );
      if (!err) {
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                avatarUrl: kind === 'avatar' ? url : prev.avatarUrl,
                coverUrl: kind === 'cover' ? url : prev.coverUrl,
              }
            : prev
        );
      }
    }
  };

  const handleSaveProfileText = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const parsedAge = editAge.trim() ? Number(editAge.trim()) : null;
    const validAge =
      parsedAge !== null && Number.isInteger(parsedAge) && parsedAge >= 5 && parsedAge <= 120
        ? parsedAge
        : null;
    const err = await updateMyProfile({
      displayName: editName.trim(),
      bio: editBio.trim(),
      age: validAge,
      coverTheme: editTheme,
    });
    setSaving(false);
    if (!err) {
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              displayName: editName.trim() || prev.displayName,
              bio: editBio.trim(),
              age: validAge ?? undefined,
              coverTheme: editTheme,
            }
          : prev
      );
      setEditingBio(false);
    }
  };

  const handleFollow = async () => {
    const res = await toggleFollowUser(profile.id);
    if (res) {
      setProfile((prev) =>
        prev
          ? { ...prev, isFollowing: res.following, followersCount: res.followersCount }
          : prev
      );
    }
  };

  const handleBlock = async () => {
    const res = await toggleBlockUser(profile.id);
    if (res !== null) {
      setProfile((prev) => (prev ? { ...prev, isBlocked: res, isFollowing: false } : prev));
    }
  };

  const handleReportUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = await submitReport('user', profile.id, reportReason);
    if (!err) {
      setReportOpen(false);
      setReportReason('');
    }
  };

  const filteredPosts = posts.filter((p) => {
    if (subTab === 'videos') return p.kind === 'video';
    if (subTab === 'photos') return p.images.length > 0;
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Profile Cover & Header */}
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0F121E]">
        <div className="relative h-44 w-full sm:h-52">
          {profile.coverUrl ? (
            <img src={profile.coverUrl} alt="غلاف الملف" className="h-full w-full object-cover" />
          ) : (
            <div className={`h-full w-full bg-gradient-to-br ${coverGradient}`} />
          )}
          {isMe && (
            <label className="absolute bottom-3 left-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/20 bg-black/65 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-black/85">
              <Camera className="h-3.5 w-3.5" />
              <span>تغيير الغلاف</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleUploadAvatarOrCover('cover', e)}
                className="hidden"
              />
            </label>
          )}
        </div>

        <div className="px-5 pb-5">
          <div className="-mt-10 flex flex-wrap items-end justify-between gap-4">
            <div className="relative">
              <UserAvatar
                displayName={profile.displayName}
                avatarColor={profile.avatarColor}
                avatarUrl={profile.avatarUrl}
                size="lg"
              />
              {isMe && (
                <label
                  title="تغيير الصورة الشخصية"
                  className="absolute -bottom-1 -left-1 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-violet-600 text-white shadow-lg hover:bg-violet-500"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleUploadAvatarOrCover('avatar', e)}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isMe ? (
                <button
                  type="button"
                  onClick={() => setEditingBio((v) => !v)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-bold text-white hover:bg-white/10"
                >
                  <Edit3 className="h-3.5 w-3.5 text-violet-400" />
                  <span>تعديل الملف الشخصي</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleFollow()}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-bold ${
                      profile.isFollowing
                        ? 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                        : 'bg-gradient-to-l from-violet-500 to-blue-500 text-white'
                    }`}
                  >
                    {profile.isFollowing ? (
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

                  <button
                    type="button"
                    onClick={() => onMessageUser(profile)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-blue-400/40 bg-blue-500/15 px-4 py-1.5 text-xs font-bold text-blue-200 hover:bg-blue-500/25"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>إرسال رسالة</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleBlock()}
                    title={profile.isBlocked ? 'إلغاء الحظر' : 'حظر المستخدم'}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/15"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>{profile.isBlocked ? 'محظور' : 'حظر'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setReportOpen((v) => !v)}
                    title="إبلاغ"
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/10 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/10"
                  >
                    <Flag className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mt-3">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-xl font-bold text-white">{profile.displayName}</h2>
              {profile.verified && (
                <Check className="h-4 w-4 rounded-full bg-blue-500 p-0.5 text-white" />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span dir="ltr">@{profile.username}</span>
              {profile.age && <span>• {profile.age} سنة</span>}
            </div>
            {profile.bio && (
              <p className="mt-2.5 text-sm leading-relaxed text-slate-200">{profile.bio}</p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-5 text-xs text-slate-300 tabular-nums">
              <span>
                <strong className="text-white">{profile.followersCount}</strong> متابع
              </span>
              <span>
                <strong className="text-white">{profile.followingCount}</strong> يتابع
              </span>
              <span>
                <strong className="text-white">{profile.postsCount}</strong> منشور وفيديو
              </span>
            </div>
          </div>

          {editingBio && isMe && (
            <form
              onSubmit={(e) => void handleSaveProfileText(e)}
              className="mt-4 space-y-3 rounded-xl border border-white/10 bg-[#0A0C15] p-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300">الاسم الظاهر</label>
                  <input
                    type="text"
                    maxLength={24}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#111524] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300">العمر</label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={editAge}
                    onChange={(e) => setEditAge(e.target.value)}
                    placeholder="18"
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#111524] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300">الوصف الشخصي</label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="عرّف الآخرين بنفسك وألعابك المفضلة..."
                  className="mt-1 w-full rounded-lg border border-white/15 bg-[#111524] p-2.5 text-xs text-white"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-400">لون الغلاف:</span>
                  {Object.keys(COVER_THEMES).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setEditTheme(k)}
                      className={`h-6 w-8 rounded-md bg-gradient-to-br ${COVER_THEMES[k]} ${
                        editTheme === k ? 'ring-2 ring-white' : 'opacity-65'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-violet-500 px-4 py-1.5 text-xs font-bold text-white"
                >
                  {saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                </button>
              </div>
            </form>
          )}

          {reportOpen && (
            <form
              onSubmit={(e) => void handleReportUser(e)}
              className="mt-4 space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3"
            >
              <input
                type="text"
                required
                minLength={3}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="سبب الإبلاغ عن هذا الحساب..."
                className="w-full rounded-lg border border-white/15 bg-[#090B14] px-3 py-2 text-xs text-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="text-xs text-slate-300"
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
        </div>
      </div>

      {/* Content Filter Tabs */}
      <div className="flex gap-2 border-b border-white/10 pb-2">
        <button
          type="button"
          onClick={() => setSubTab('posts')}
          className={`rounded-xl px-4 py-2 text-xs font-bold ${
            subTab === 'posts'
              ? 'bg-gradient-to-l from-violet-500 to-blue-500 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          المنشورات ({posts.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('photos')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
            subTab === 'photos'
              ? 'bg-gradient-to-l from-violet-500 to-blue-500 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <ImageIcon className="h-3.5 w-3.5" />
          <span>الصور</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('videos')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
            subTab === 'videos'
              ? 'bg-gradient-to-l from-violet-500 to-blue-500 text-white'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Film className="h-3.5 w-3.5" />
          <span>الفيديوهات</span>
        </button>
      </div>

      {/* Posts List */}
      {filteredPosts.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-8 text-center text-xs text-slate-400">
          لا يوجد محتوى في هذا القسم حتى الآن.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPosts.map((p) => (
            <SocialFeedCard
              key={p.id}
              post={p}
              onOpenProfile={onOpenProfile}
              onPostUpdated={(u) =>
                setPosts((prev) => prev.map((x) => (x.id === u.id ? u : x)))
              }
              onPostDeleted={(id) => setPosts((prev) => prev.filter((x) => x.id !== id))}
            />
          ))}
        </div>
      )}
    </div>
  );
}
