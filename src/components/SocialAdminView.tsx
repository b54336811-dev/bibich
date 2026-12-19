import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  LogIn,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { useSocial } from '../social/SocialContext';
import type { AdminOverviewData } from '../social/types';

export function SocialAdminView() {
  const {
    user,
    isCloudAdmin,
    openAuthModal,
    fetchAdminOverview,
    resolveAdminReport,
    toggleBanUserAdmin,
    showToast,
  } = useSocial();

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const reloadOverview = useCallback(async () => {
    if (!isCloudAdmin) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await fetchAdminOverview('');
    setLoading(false);
    if (res.data) setOverview(res.data);
    else if (res.error) setErrorMsg(res.error);
  }, [isCloudAdmin, fetchAdminOverview]);

  useEffect(() => {
    if (isCloudAdmin) {
      void reloadOverview();
    }
  }, [isCloudAdmin, reloadOverview]);

  const handleResolveReport = async (
    reportId: string,
    action: 'delete_post' | 'ban_user' | 'dismiss'
  ) => {
    const err = await resolveAdminReport('', reportId, action);
    if (!err) {
      showToast('تم تنفيذ قرار الإشراف السحابي.');
      await reloadOverview();
    } else {
      showToast(err);
    }
  };

  const handleToggleBan = async (userId: string) => {
    const res = await toggleBanUserAdmin('', userId);
    if (!res.error) {
      showToast(res.banned ? 'تم تعليق الحساب.' : 'تم رفع التعليق عن الحساب.');
      await reloadOverview();
    }
  };

  if (!isCloudAdmin) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-[#0F121E] p-6 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h3 className="mt-3 font-display text-base font-bold text-white">
          لوحة الإشراف والحماية (BIBICH SOCIAL)
        </h3>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          {user
            ? 'هذه اللوحة محمية بقواعد أمان Firestore ومخصصة لحساب المالك الموثّق عبر Google فقط.'
            : 'سجّل الدخول بحساب Google المالك لفتح لوحة البلاغات وإدارة الأعضاء مباشرة من السحابة.'}
        </p>

        <div className="mt-4 rounded-xl border border-white/10 bg-[#090B14] p-3 text-right text-xs leading-relaxed text-slate-300">
          <p className="font-bold text-blue-300">حماية Firebase المفعّلة تلقائياً:</p>
          <ul className="mt-1.5 list-inside list-disc space-y-1 text-slate-400">
            <li>قواعد أمان Firestore تمنع التعديل أو الحذف من غير المالك أو المشرف.</li>
            <li>فصل البيانات الخاصة (البريد) عن الملفات العامة للأعضاء.</li>
            <li>التحقق من الروابط والحدود والأحجام قبل الحفظ في السحابة.</li>
          </ul>
        </div>

        {!user && (
          <button
            type="button"
            onClick={openAuthModal}
            className="mt-4 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 text-sm font-bold text-white"
          >
            <LogIn className="h-4 w-4" />
            <span>تسجيل الدخول بحساب Google</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs">
        <span className="flex items-center gap-2 font-bold text-emerald-200">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>تم التحقق من صلاحيات المالك السحابية (Firestore Admin)</span>
        </span>
        <button
          type="button"
          onClick={() => void reloadOverview()}
          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/25 px-3 py-1 text-xs font-semibold text-white hover:bg-black/40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث</span>
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {overview && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-4">
            <p className="text-xs text-slate-400">الأعضاء</p>
            <p className="mt-1 font-display text-2xl font-black text-white tabular-nums">
              {overview.stats.usersCount}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-4">
            <p className="text-xs text-slate-400">المنشورات</p>
            <p className="mt-1 font-display text-2xl font-black text-violet-300 tabular-nums">
              {overview.stats.postsCount}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-4">
            <p className="text-xs text-slate-400">الفيديوهات</p>
            <p className="mt-1 font-display text-2xl font-black text-blue-300 tabular-nums">
              {overview.stats.videosCount}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-4">
            <p className="text-xs text-slate-400">بلاغات مفتوحة</p>
            <p className="mt-1 font-display text-2xl font-black text-amber-300 tabular-nums">
              {overview.stats.openReportsCount}
            </p>
          </div>
        </div>
      )}

      {/* Reports Section */}
      <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-5">
        <h3 className="flex items-center gap-2 font-display text-base font-bold text-white">
          <ShieldAlert className="h-5 w-5 text-amber-400" />
          <span>البلاغات الواردة</span>
        </h3>
        {!overview || overview.reports.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">لا توجد بلاغات حالياً — المجتمع آمن.</p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {overview.reports.map((r) => (
              <div
                key={r.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-[#090B14] p-3.5 sm:flex-row sm:items-center"
              >
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-white">
                    بلاغ من {r.reporterName} ·{' '}
                    <span className={r.status === 'open' ? 'text-amber-300' : 'text-emerald-300'}>
                      {r.status === 'open' ? 'مفتوح' : 'تمت المعالجة'}
                    </span>
                  </p>
                  <p className="text-rose-200">السبب: {r.reason}</p>
                  {r.targetPostText && (
                    <p className="text-slate-400">المحتوى: «{r.targetPostText}»</p>
                  )}
                  {r.targetUserName && (
                    <p className="text-slate-400">الحساب المستهدف: {r.targetUserName}</p>
                  )}
                </div>

                {r.status === 'open' && (
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    {r.targetType === 'post' && (
                      <button
                        type="button"
                        onClick={() => void handleResolveReport(r.id, 'delete_post')}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>حذف المحتوى</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleResolveReport(r.id, 'ban_user')}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      <span>حظر الحساب</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResolveReport(r.id, 'dismiss')}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/5"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>تجاهل</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Users Management */}
      <div className="rounded-2xl border border-white/10 bg-[#0F121E] p-5">
        <h3 className="flex items-center gap-2 font-display text-base font-bold text-white">
          <Users className="h-5 w-5 text-blue-400" />
          <span>إدارة الحسابات</span>
        </h3>
        <div className="mt-3 space-y-2">
          {overview?.users.map((u) => (
            <div
              key={u.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#090B14] px-3.5 py-2.5 text-xs"
            >
              <div>
                <p className="font-bold text-white">
                  {u.displayName}{' '}
                  <span className="font-normal text-slate-400" dir="ltr">
                    @{u.username}
                  </span>
                </p>
                <p className="text-slate-400 tabular-nums">
                  {u.postsCount} منشور · {u.followersCount} متابع
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleBan(u.id)}
                className={`rounded-xl px-3 py-1.5 font-bold ${
                  u.banned
                    ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                    : 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                }`}
              >
                {u.banned ? 'رفع التعليق' : 'تعليق الحساب'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
