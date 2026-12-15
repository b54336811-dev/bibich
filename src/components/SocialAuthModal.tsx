import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  LogIn,
  Mail,
  Phone,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useSocial } from '../social/SocialContext';

const LOCAL_USERNAME_CHECK = /^[a-zA-Z0-9._\-\u0600-\u06FF]{3,20}$/;
const EMAIL_CHECK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export function SocialAuthModal() {
  const {
    authModalOpen,
    closeAuthModal,
    login,
    register,
    registerEmail,
    requestPhoneOtp,
    verifyPhoneOtp,
    connectProvider,
    getOAuthStartUrl,
    refreshOverview,
    showToast,
  } = useSocial();

  const [tab, setTab] = useState<'login' | 'register' | 'phone'>('login');
  const [regMode, setRegMode] = useState<'email' | 'username'>('email');

  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');

  // Phone OTP flow
  const [phone, setPhone] = useState('');
  const [otpSentPhone, setOtpSentPhone] = useState<string | null>(null);
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [phoneDisplayName, setPhoneDisplayName] = useState('');

  // Google / Facebook quick connect sheet (when OAuth secrets aren't set yet)
  const [providerModal, setProviderModal] = useState<'google' | 'facebook' | null>(null);
  const [providerEmail, setProviderEmail] = useState('');
  const [providerName, setProviderName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!authModalOpen) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; provider?: string; error?: string } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        void (async () => {
          const res = await fetch('/api/auth/me', { credentials: 'include' });
          if (res.ok) {
            await refreshOverview();
            showToast('تم تسجيل الدخول بنجاح!');
            closeAuthModal();
          }
        })();
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        setErrorMsg('تعذر إكمال الدخول عبر الحساب الخارجي. جرّب المتابعة بالبريد السريع.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [authModalOpen, closeAuthModal, refreshOverview, showToast]);

  if (!authModalOpen) return null;

  const handleLoginOrRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (tab === 'login') {
      if (identifier.trim().length < 3) {
        setErrorMsg('أدخل اسم المستخدم أو البريد الإلكتروني أو رقم الهاتف.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
        return;
      }
      setSubmitting(true);
      const err = await login(identifier.trim(), password);
      setSubmitting(false);
      if (err) setErrorMsg(err);
      return;
    }

    if (regMode === 'email') {
      if (!EMAIL_CHECK.test(email.trim())) {
        setErrorMsg('أدخل بريداً إلكترونياً صحيحاً.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
        return;
      }
      setSubmitting(true);
      const err = await registerEmail(
        email.trim(),
        displayName.trim() || email.split('@')[0],
        password,
        identifier.trim() || undefined
      );
      setSubmitting(false);
      if (err) setErrorMsg(err);
      return;
    }

    const cleanedUser = identifier
      .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '')
      .trim()
      .replace(/\s+/g, '_');

    if (!LOCAL_USERNAME_CHECK.test(cleanedUser)) {
      setErrorMsg(
        'اسم المستخدم يجب أن يكون من 3 إلى 20 حرفاً (حروف عربية أو إنجليزية أو أرقام أو _ . - فقط).'
      );
      return;
    }
    if (password.length < 6) {
      setErrorMsg('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
      return;
    }

    setSubmitting(true);
    const err = await register(cleanedUser, displayName.trim() || identifier.trim(), password);
    setSubmitting(false);
    if (err) setErrorMsg(err);
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    const res = await requestPhoneOtp(phone.trim());
    setSubmitting(false);
    if (!res.ok || !res.phone) {
      setErrorMsg(res.error ?? 'تعذر إرسال رمز التحقق.');
      return;
    }
    setOtpSentPhone(res.phone);
    setPreviewOtp(res.previewOtp ?? null);
    if (res.previewOtp) setOtpCode(res.previewOtp);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpSentPhone) return;
    setErrorMsg(null);
    setSubmitting(true);
    const err = await verifyPhoneOtp(otpSentPhone, otpCode.trim(), phoneDisplayName.trim());
    setSubmitting(false);
    if (err) setErrorMsg(err);
  };

  const handleProviderButton = async (provider: 'google' | 'facebook') => {
    setErrorMsg(null);
    setSubmitting(true);
    const info = await getOAuthStartUrl(provider);
    setSubmitting(false);
    if (info.configured && info.url) {
      window.open(info.url, 'bibich_oauth_popup', 'width=520,height=640');
      return;
    }
    setProviderModal(provider);
  };

  const handleProviderQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!providerModal) return;
    setErrorMsg(null);
    if (!EMAIL_CHECK.test(providerEmail.trim())) {
      setErrorMsg('أدخل بريد الحساب الصحيح للمتابعة.');
      return;
    }
    setSubmitting(true);
    const err = await connectProvider(
      providerModal,
      providerEmail.trim(),
      providerName.trim() || providerEmail.split('@')[0]
    );
    setSubmitting(false);
    if (err) setErrorMsg(err);
    else setProviderModal(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تسجيل الدخول أو إنشاء حساب BIBICH"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={closeAuthModal}
    >
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/15 bg-[#101322] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 bg-[#15192E] px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              بوابة حسابات BIBICH
            </h2>
            <p className="text-[11px] text-slate-400">
              دخول واحد للألعاب الأونلاين والشبكة الاجتماعية BIBICH SOCIAL
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="إغلاق"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {/* Quick Social Providers */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleProviderButton('google')}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white px-3 py-2 text-xs font-bold text-slate-900 transition-transform hover:-translate-y-0.5 disabled:opacity-60"
            >
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-rose-500/15 font-black text-rose-600">
                G
              </span>
              <span>المتابعة عبر Google</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleProviderButton('facebook')}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#1877F2]/60 bg-[#1877F2] px-3 py-2 text-xs font-bold text-white transition-transform hover:-translate-y-0.5 hover:bg-[#166FE5] disabled:opacity-60"
            >
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/20 font-black text-white">
                f
              </span>
              <span>المتابعة عبر Facebook</span>
            </button>
          </div>

          {providerModal && (
            <form
              onSubmit={(e) => void handleProviderQuickSubmit(e)}
              className="mt-3 space-y-2.5 rounded-xl border border-violet-500/35 bg-violet-500/10 p-3.5"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-violet-200">
                  {providerModal === 'google'
                    ? 'ربط سريع بحساب Google'
                    : 'ربط سريع بحساب Facebook'}
                </p>
                <button
                  type="button"
                  onClick={() => setProviderModal(null)}
                  className="text-[11px] text-slate-400 hover:text-white"
                >
                  إلغاء
                </button>
              </div>
              <input
                type="email"
                required
                value={providerEmail}
                onChange={(e) => setProviderEmail(e.target.value)}
                placeholder="بريدك الإلكتروني (مثال: name@gmail.com)"
                className="w-full rounded-xl border border-white/15 bg-[#090C16] px-3 py-2 text-xs text-white focus:border-violet-400 focus:outline-none"
              />
              <input
                type="text"
                maxLength={24}
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                placeholder="الاسم الظاهر (اختياري)"
                className="w-full rounded-xl border border-white/15 bg-[#090C16] px-3 py-2 text-xs text-white focus:border-violet-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 py-2 text-xs font-bold text-white hover:opacity-95"
              >
                {submitting ? 'جاري الدخول...' : 'تأكيد والدخول فوراً'}
              </button>
            </form>
          )}

          <div className="my-4 flex items-center gap-3 text-[11px] text-slate-500">
            <span className="h-px flex-1 bg-white/10" />
            <span>أو عبر الهاتف / البريد / اسم المستخدم</span>
            <span className="h-px flex-1 bg-white/10" />
          </div>

          {/* Primary Tabs */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#0A0D18] p-1">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setErrorMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition-colors ${
                tab === 'login'
                  ? 'bg-gradient-to-l from-violet-500 to-blue-500 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setErrorMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition-colors ${
                tab === 'register'
                  ? 'bg-cyan-400 text-[#071520]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              حساب جديد
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('phone');
                setErrorMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition-colors ${
                tab === 'phone'
                  ? 'bg-emerald-400 text-[#051B11]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              رقم الهاتف
            </button>
          </div>

          {errorMsg && (
            <div className="mt-3.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-rose-200">
              {errorMsg}
            </div>
          )}

          {tab === 'phone' ? (
            <div className="mt-4 space-y-3.5">
              {!otpSentPhone ? (
                <form onSubmit={(e) => void handleRequestOtp(e)} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300">
                      رقم الهاتف مع رمز الدولة
                    </label>
                    <div className="relative mt-1.5">
                      <Phone className="pointer-events-none absolute top-3 right-3 h-4 w-4 text-slate-400" />
                      <input
                        type="tel"
                        required
                        dir="ltr"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+213555123456"
                        className="w-full rounded-xl border border-white/15 bg-[#090C16] py-2.5 pr-9 pl-3.5 text-left text-sm text-white focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-[#051B11] hover:bg-emerald-300 disabled:opacity-60"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>{submitting ? 'جاري الإرسال...' : 'إرسال رمز التحقق'}</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-3">
                  {previewOtp && (
                    <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                        <span>رمز التحقق الخاص بك:</span>
                      </span>
                      <span className="font-mono text-sm font-black tracking-widest text-white" dir="ltr">
                        {previewOtp}
                      </span>
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-slate-300">
                      رمز التحقق (6 أرقام)
                    </label>
                    <input
                      type="text"
                      required
                      dir="ltr"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="123456"
                      className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#090C16] px-3.5 py-2.5 text-center font-mono text-base tracking-[0.35em] text-white focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300">
                      الاسم الظاهر (للحسابات الجديدة)
                    </label>
                    <input
                      type="text"
                      maxLength={24}
                      value={phoneDisplayName}
                      onChange={(e) => setPhoneDisplayName(e.target.value)}
                      placeholder="مثال: سفيان"
                      className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#090C16] px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSentPhone(null);
                        setPreviewOtp(null);
                      }}
                      className="rounded-xl border border-white/15 px-3 py-2.5 text-xs font-semibold text-slate-300 hover:text-white"
                    >
                      تغيير الرقم
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-[#051B11] hover:bg-emerald-300 disabled:opacity-60"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      <span>{submitting ? 'جاري التحقق...' : 'تأكيد والدخول'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <form onSubmit={(e) => void handleLoginOrRegister(e)} className="mt-4 space-y-3">
              {tab === 'register' && (
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setRegMode('email')}
                    className={`flex-1 rounded-lg border px-2.5 py-1.5 font-semibold transition-colors ${
                      regMode === 'email'
                        ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                        : 'border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    عبر البريد الإلكتروني
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegMode('username')}
                    className={`flex-1 rounded-lg border px-2.5 py-1.5 font-semibold transition-colors ${
                      regMode === 'username'
                        ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                        : 'border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    اسم مستخدم سريع
                  </button>
                </div>
              )}

              {tab === 'register' && regMode === 'email' ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300">
                      البريد الإلكتروني
                    </label>
                    <div className="relative mt-1.5">
                      <Mail className="pointer-events-none absolute top-3 right-3 h-4 w-4 text-slate-400" />
                      <input
                        type="email"
                        required
                        dir="ltr"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-white/15 bg-[#090C16] py-2.5 pr-9 pl-3.5 text-left text-sm text-white focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300">
                      الاسم الظاهر في BIBICH SOCIAL والألعاب
                    </label>
                    <input
                      type="text"
                      maxLength={24}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="اسمك الذي يراه الآخرون"
                      className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#090C16] px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300">
                      {tab === 'login'
                        ? 'اسم المستخدم أو البريد أو رقم الهاتف'
                        : 'اسم المستخدم (يبحث عنه أصدقاؤك لإضافتك)'}
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={60}
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={tab === 'login' ? 'مثال: bibich أو name@gmail.com' : 'مثال: ahmed_99'}
                      className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#090C16] px-3.5 py-2.5 text-sm text-white focus:border-violet-400 focus:outline-none"
                    />
                  </div>

                  {tab === 'register' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-300">
                        الاسم الظاهر في اللعب والمجتمع
                      </label>
                      <input
                        type="text"
                        maxLength={24}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="الاسم الذي يظهر للجميع"
                        className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#090C16] px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                      />
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300">
                  كلمة المرور (6 أحرف فأكثر)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  maxLength={72}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#090C16] px-3.5 py-2.5 text-sm text-white focus:border-violet-400 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className={`mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-display text-sm font-bold transition-colors disabled:opacity-60 ${
                  tab === 'login'
                    ? 'bg-gradient-to-l from-violet-500 to-blue-500 text-white hover:opacity-95'
                    : 'bg-cyan-400 text-[#071520] hover:bg-cyan-300'
                }`}
              >
                {tab === 'login' ? (
                  <>
                    <LogIn className="h-4 w-4" />
                    <span>{submitting ? 'جاري الدخول...' : 'دخول إلى الحساب'}</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />
                    <span>{submitting ? 'جاري الإنشاء...' : 'إنشاء الحساب والبدء'}</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
