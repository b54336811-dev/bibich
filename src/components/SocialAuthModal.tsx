import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  LogIn,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { checkCurrentDomainAuthorized } from '../firebase/config';
import { useSocial } from '../social/SocialContext';

const AVATAR_SWATCHES = [
  '#8B5CF6',
  '#3B82F6',
  '#06B6D4',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#F43F5E',
];

function suggestUsernameFromName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9._\-\u0600-\u06FF]/g, '')
    .slice(0, 14);
  if (cleaned.length < 3) return '';
  return cleaned;
}

export function SocialAuthModal() {
  const { authModalOpen, closeAuthModal, login, register, loginWithGoogle } = useSocial();
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [domainAllowed, setDomainAllowed] = useState<boolean | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Register form state
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [age, setAge] = useState('');
  const [bio, setBio] = useState('');
  const [password, setPassword] = useState('');
  const [avatarColor, setAvatarColor] = useState(AVATAR_SWATCHES[0]);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);

  // Login form state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!authModalOpen) {
      setErrorMsg(null);
      setSubmitting(false);
      setGoogleSubmitting(false);
      return;
    }
    setErrorMsg(null);
    let active = true;
    void checkCurrentDomainAuthorized().then((allowed) => {
      if (active && allowed !== null) {
        setDomainAllowed(allowed);
      }
    });
    return () => {
      active = false;
    };
  }, [authModalOpen]);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  if (!authModalOpen) return null;

  const handlePickAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('اختر صورة صالحة (JPG أو PNG أو WEBP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('حجم الصورة كبير جداً (الحد الأقصى 10MB).');
      return;
    }
    setErrorMsg(null);
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
  };

  const handleRemoveAvatar = () => {
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(null);
    setAvatarPreviewUrl(null);
  };

  const handleDisplayNameChange = (val: string) => {
    setDisplayName(val);
    if (!usernameTouched) {
      setUsername(suggestUsernameFromName(val));
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanName = displayName.trim();
    const cleanUsername = username.trim().replace(/\s+/g, '_');
    if (cleanName.length < 2) {
      setErrorMsg('اكتب اسمك الظاهر (حرفين على الأقل).');
      return;
    }
    if (cleanUsername.length < 3) {
      setErrorMsg('اسم المستخدم يجب أن يكون 3 أحرف على الأقل.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('كلمة المرور يجب أن تكون 6 أحرف على الأقل لحماية حسابك.');
      return;
    }

    let parsedAge: number | undefined;
    if (age.trim()) {
      const n = Number(age.trim());
      if (!Number.isInteger(n) || n < 5 || n > 120) {
        setErrorMsg('أدخل عمراً صحيحاً بين 5 و120 سنة.');
        return;
      }
      parsedAge = n;
    }

    setSubmitting(true);
    const err = await register(cleanUsername, cleanName, password, {
      age: parsedAge,
      bio: bio.trim() || undefined,
      avatarColor,
      avatarFile,
    });
    setSubmitting(false);
    if (err) setErrorMsg(err);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!loginIdentifier.trim() || !loginPassword) {
      setErrorMsg('أدخل اسم المستخدم وكلمة المرور.');
      return;
    }
    setSubmitting(true);
    const err = await login(loginIdentifier.trim(), loginPassword);
    setSubmitting(false);
    if (err) setErrorMsg(err);
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setGoogleSubmitting(true);
    const err = await loginWithGoogle();
    setGoogleSubmitting(false);
    if (err) {
      if (err.includes('الرابط الرسمي للموقع')) {
        setDomainAllowed(false);
      } else {
        setErrorMsg(err);
      }
    }
  };

  const initialLetter = (displayName.trim() || username.trim() || 'B').slice(0, 1).toUpperCase();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="حسابك في BIBICH"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={closeAuthModal}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#101322] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-[#15192E] px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">حسابك في BIBICH</h2>
            <p className="text-[11px] text-slate-400">
              أنشئ حسابك مباشرة دون إيميل أو جوجل — انشر وتواصل فوراً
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

        <div className="overflow-y-auto p-5">
          {/* Tabs */}
          <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#0A0D18] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
                mode === 'register'
                  ? 'bg-gradient-to-l from-violet-500 to-blue-500 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>إنشاء حساب سريع</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
                mode === 'login'
                  ? 'bg-gradient-to-l from-violet-500 to-blue-500 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>تسجيل الدخول</span>
            </button>
          </div>

          {errorMsg && (
            <div className="mb-4 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-amber-100">
              {errorMsg}
            </div>
          )}

          {mode === 'register' ? (
            <form onSubmit={(e) => void handleRegisterSubmit(e)} className="space-y-3.5">
              {/* Avatar Picker */}
              <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-[#0A0D18] p-3">
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    style={{ backgroundColor: avatarPreviewUrl ? undefined : avatarColor }}
                    className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border-2 border-white/20 text-xl font-black text-white shadow-lg transition-transform hover:scale-105"
                    aria-label="اختر صورة حسابك"
                  >
                    {avatarPreviewUrl ? (
                      <img
                        src={avatarPreviewUrl}
                        alt="معاينة الصورة"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span>{initialLetter}</span>
                    )}
                    <span className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-black/55 py-0.5 text-white">
                      <Camera className="h-3 w-3" />
                    </span>
                  </button>
                  {avatarPreviewUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveAvatar}
                      aria-label="إزالة الصورة"
                      className="absolute -top-1 -left-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-white shadow"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handlePickAvatar}
                    className="hidden"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">صورة حسابك</span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200"
                    >
                      {avatarPreviewUrl ? 'تغيير الصورة' : 'رفع صورة من جهازك'}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {AVATAR_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          handleRemoveAvatar();
                          setAvatarColor(c);
                        }}
                        style={{ backgroundColor: c }}
                        aria-label={`لون ${c}`}
                        className={`h-5 w-5 rounded-full transition-transform ${
                          !avatarPreviewUrl && avatarColor === c
                            ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#0A0D18]'
                            : 'opacity-75 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    اسمك الظاهر *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={24}
                    value={displayName}
                    onChange={(e) => handleDisplayNameChange(e.target.value)}
                    placeholder="مثال: أحمد"
                    className="w-full rounded-xl border border-white/15 bg-[#0A0D18] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">العمر</label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    inputMode="numeric"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="18"
                    className="w-full rounded-xl border border-white/15 bg-[#0A0D18] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  اسم المستخدم (للدخول لاحقاً) *
                </label>
                <div className="relative">
                  <span
                    dir="ltr"
                    className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs font-bold text-slate-500"
                  >
                    @
                  </span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={20}
                    dir="ltr"
                    value={username}
                    onChange={(e) => {
                      setUsernameTouched(true);
                      setUsername(e.target.value.replace(/\s+/g, '_'));
                    }}
                    placeholder="ahmed_2025"
                    className="w-full rounded-xl border border-white/15 bg-[#0A0D18] py-2.5 pr-3 pl-7 text-left text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  كلمة المرور *
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    maxLength={72}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="6 أحرف أو أرقام على الأقل"
                    className="w-full rounded-xl border border-white/15 bg-[#0A0D18] py-2.5 pr-3 pl-10 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  نبذة قصيرة (اختياري)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="عرّف الآخرين بنفسك أو بألعابك المفضلة..."
                  className="w-full rounded-xl border border-white/15 bg-[#0A0D18] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || googleSubmitting}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 px-4 py-3 font-display text-sm font-black text-white shadow-lg transition-transform hover:-translate-y-0.5 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                <span>{submitting ? 'جاري إنشاء حسابك...' : 'إنشاء حسابي والبدء الآن'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  اسم المستخدم
                </label>
                <input
                  type="text"
                  required
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder="مثال: ahmed_2025"
                  className="w-full rounded-xl border border-white/15 bg-[#0A0D18] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">
                  كلمة المرور
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-white/15 bg-[#0A0D18] py-2.5 pr-3 pl-10 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting || googleSubmitting}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 px-4 py-3 font-display text-sm font-black text-white shadow-lg transition-transform hover:-translate-y-0.5 disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" />
                <span>{submitting ? 'جاري الدخول...' : 'دخول إلى حسابي'}</span>
              </button>
            </form>
          )}

          {/* Optional Google Sign-In — only displayed on authorized domains so no error ever appears */}
          {domainAllowed === true && (
            <>
              <div className="my-4 flex items-center gap-3 text-[11px] text-slate-500">
                <div className="h-px flex-1 bg-white/10" />
                <span>أو للحفظ السحابي عبر كل الأجهزة</span>
                <div className="h-px flex-1 bg-white/10" />
              </div>

              <button
                type="button"
                disabled={submitting || googleSubmitting}
                onClick={() => void handleGoogleSignIn()}
                className="flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl bg-white px-4 py-2.5 font-display text-sm font-black text-slate-900 shadow transition-colors hover:bg-slate-100 disabled:opacity-60"
              >
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-rose-500/15 text-sm font-black text-rose-600">
                  G
                </span>
                <span>{googleSubmitting ? 'جاري الفتح...' : 'المتابعة عبر Google'}</span>
              </button>
            </>
          )}

          <div className="mt-4 flex items-start gap-2 rounded-xl border border-white/10 bg-[#0A0D18] p-3 text-[11px] leading-relaxed text-slate-400">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              الحساب السريع لا يحتاج Google أو بريد إلكتروني — يتيح لك فوراً حفظ ملفك وصورتك ونشر الصور والفيديوهات والتعليق والدردشة مع الآخرين.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
