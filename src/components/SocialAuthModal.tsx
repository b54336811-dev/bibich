import { useState } from 'react';
import { LogIn, UserPlus, X } from 'lucide-react';
import { useSocial } from '../social/SocialContext';

export function SocialAuthModal() {
  const { authModalOpen, closeAuthModal, login, register } = useSocial();
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    const err =
      tab === 'login'
        ? await login(username, password)
        : await register(username, displayName || username, password);
    setSubmitting(false);
    if (err) setErrorMsg(err);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تسجيل الدخول أو إنشاء حساب"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={closeAuthModal}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-white/15 bg-[#111524] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 bg-[#161B2E] px-5 py-4">
          <h2 className="font-display text-lg font-bold text-white">
            حسابك في منصة الألعاب والأصدقاء
          </h2>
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
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#0B0E17] p-1">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setErrorMsg(null);
              }}
              className={`rounded-lg py-2 text-xs font-bold transition-colors ${
                tab === 'login' ? 'bg-emerald-500 text-black' : 'text-slate-300 hover:text-white'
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
                tab === 'register' ? 'bg-cyan-400 text-[#071520]' : 'text-slate-300 hover:text-white'
              }`}
            >
              إنشاء حساب جديد
            </button>
          </div>

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
              {errorMsg}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-300">
                اسم المستخدم (يبحث عنه أصدقاؤك لإضافتك)
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={20}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="مثال: ahmed_99 أو أحمد"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#0B0E17] px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            {tab === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300">
                  الاسم الظاهر في اللعب والدردشة
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="الاسم الذي يظهر لصديقك"
                  className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#0B0E17] px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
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
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#0B0E17] px-3.5 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-display text-sm font-bold transition-colors disabled:opacity-60 ${
                tab === 'login'
                  ? 'bg-emerald-500 text-black hover:bg-emerald-400'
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
        </div>
      </div>
    </div>
  );
}
