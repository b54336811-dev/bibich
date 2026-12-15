import { useEffect, useState } from 'react';
import { Ban, CheckCircle2, KeyRound, ShieldAlert, ShieldCheck, Trash2, Users } from 'lucide-react';
import { useSocial } from '../social/SocialContext';
import type { AdminOverviewData } from '../social/types';

export function SocialAdminView() {
  const {
    getAdminStatus,
    claimAdminPasscode,
    loginAdminPasscode,
    fetchAdminOverview,
    resolveAdminReport,
    toggleBanUserAdmin,
    showToast,
  } = useSocial();

  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [status, setStatus] = useState<{
    configuredViaEnv: boolean;
    claimed: boolean;
    isAdmin: boolean;
  } | null>(null);
  const [passcode, setPasscode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);

  useEffect(() => {
    void getAdminStatus().then(setStatus);
  }, [getAdminStatus]);

  useEffect(() => {
    if (!adminToken) return;
    void fetchAdminOverview(adminToken).then((res) => {
      if (res.data) setOverview(res.data);
    });
  }, [adminToken, fetchAdminOverview]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    const needsClaim = status && !status.configuredViaEnv && !status.claimed;
    const res = needsClaim
      ? await claimAdminPasscode(passcode)
      : await loginAdminPasscode(passcode);
    setLoading(false);
    if (res.error || !res.adminToken) {
      setErrorMsg(res.error ?? 'تعذر التحقق.');
      return;
    }
    setAdminToken(res.adminToken);
    setPasscode('');
    showToast('تم فتح لوحة المشرف والحماية.');
  };

  const reloadOverview = async () => {
    if (!adminToken) return;
    const res = await fetchAdminOverview(adminToken);
    if (res.data) setOverview(res.data);
  };

  const handleResolveReport = async (
    reportId: string,
    action: 'delete_post' | 'ban_user' | 'dismiss'
  ) => {
    if (!adminToken) return;
    const err = await resolveAdminReport(adminToken, reportId, action);
    if (!err) {
      showToast('تم تنفيذ قرار الإشراف.');
      await reloadOverview();
    }
  };

  const handleToggleBan = async (userId: string) => {
    if (!adminToken) return;
    const res = await toggleBanUserAdmin(adminToken, userId);
    if (!res.error) {
      showToast(res.banned ? 'تم تعليق الحساب.' : 'تم رفع التعليق عن الحساب.');
      await reloadOverview();
    }
  };

  if (!adminToken) {
    const needsClaim = status && !status.configuredViaEnv && !status.claimed;
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-[#0F121E] p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-white">
              لوحة الإشراف والحماية (BIBICH SOCIAL)
            </h3>
            <p className="text-xs text-slate-400">
              {needsClaim
                ? 'أول تشغيل: عيّن رمز حماية للمشرف لحفظه مشفّراً.'
                : 'أدخل رمز المشرف لعرض البلاغات وإدارة الحسابات.'}
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-white/10 bg-[#090B14] p-3 text-xs leading-relaxed text-slate-300">
          <p className="font-bold text-blue-300">قواعد الحماية المفعّلة تلقائياً على السيرفر:</p>
          <ul className="mt-1.5 list-inside list-disc space-y-1 text-slate-400">
            <li>فحص التوقيع الثنائي (Magic Bytes) لكل صورة وفيديو مرفوع.</li>
            <li>حد أقصى 10MB للصور و 60MB / 5 دقائق للفيديوهات.</li>
            <li>دعم البلاغات، حظر الحسابات المسيئة، وحذف المحتوى المخالف.</li>
          </ul>
        </div>

        {errorMsg && (
          <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        <form onSubmit={(e) => void handleAuthSubmit(e)} className="mt-4 space-y-3">
          <input
            type="password"
            required
            minLength={6}
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder={needsClaim ? 'اختر رمز مشرف جديد (6+ أحرف)' : 'أدخل رمز المشرف'}
            className="w-full rounded-xl border border-white/15 bg-[#090B14] px-3.5 py-2.5 text-sm text-white focus:border-violet-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 text-sm font-bold text-white"
          >
            <KeyRound className="h-4 w-4" />
            <span>{loading ? 'جاري التحقق...' : needsClaim ? 'حفظ رمز المشرف وفتح اللوحة' : 'دخول المشرف'}</span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5">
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
