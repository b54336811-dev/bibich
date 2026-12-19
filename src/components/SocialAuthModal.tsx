import { useState } from 'react';
import { Check, Cloud, CheckCircle2, Copy, ExternalLink, ShieldCheck, X } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { useSocial } from '../social/SocialContext';

export function SocialAuthModal() {
  const { authModalOpen, closeAuthModal, loginWithGoogle } = useSocial();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

  if (!authModalOpen) return null;

  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const needsUnauthorizedHelp =
    Boolean(errorMsg) &&
    (errorMsg?.includes('Authorized Domains') || errorMsg?.includes('auth/unauthorized-domain'));
  const needsStandaloneHint =
    Boolean(errorMsg) &&
    (errorMsg?.includes('auth/network-request-failed') ||
      errorMsg?.includes('auth/internal-error') ||
      errorMsg?.includes('Cookies'));
  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

  const handleCopyHost = async () => {
    if (!currentHost) return;
    try {
      await navigator.clipboard.writeText(currentHost);
      setCopiedHost(true);
      setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    const err = await loginWithGoogle();
    setSubmitting(false);
    if (err) setErrorMsg(err);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تسجيل الدخول السحابي BIBICH"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={closeAuthModal}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-white/15 bg-[#101322] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 bg-[#15192E] px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              بوابة حسابات BIBICH السحابية
            </h2>
            <p className="text-[11px] text-slate-400">
              حساب واحد دائم للألعاب الأونلاين والرسائل و BIBICH SOCIAL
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

        <div className="space-y-4 p-6">
          <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-4 text-xs leading-relaxed text-slate-200">
            <div className="flex items-center gap-2 font-bold text-violet-200">
              <Cloud className="h-4 w-4 text-cyan-300" />
              <span>مربوط بقاعدة بيانات Firebase السحابية المجانية</span>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-slate-300">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>حفظ دائم للحساب والمنشورات والتعليقات والإعجابات عبر كل الأجهزة</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>رسائل فورية وإشعارات حقيقية بين جميع الأعضاء</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>غرف أونلاين سحابية للأرنب 2D وطور الرعب 3D</span>
              </li>
            </ul>
          </div>

          {errorMsg && (
            <div className="space-y-2.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-rose-200">
              <div>{errorMsg}</div>
              {needsUnauthorizedHelp && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {currentHost && (
                    <button
                      type="button"
                      onClick={() => void handleCopyHost()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-white/20"
                    >
                      {copiedHost ? (
                        <Check className="h-3.5 w-3.5 text-emerald-300" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedHost ? 'تم نسخ النطاق' : `نسخ النطاق: ${currentHost}`}</span>
                    </button>
                  )}
                  <a
                    href={firebaseAuthSettingsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/20 px-3 py-1.5 text-[11px] font-bold text-amber-100 transition-colors hover:bg-amber-500/30"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>إعدادات نطاقات Firebase</span>
                  </a>
                </div>
              )}
              {needsStandaloneHint && isInIframe && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-white/20"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>فتح الموقع في تبويب متصفح مستقل</span>
                </a>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleGoogleSignIn()}
            className="flex min-h-[50px] w-full items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 font-display text-sm font-black text-slate-900 shadow-lg transition-transform hover:-translate-y-0.5 hover:bg-slate-100 disabled:opacity-60"
          >
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-rose-500/15 text-base font-black text-rose-600">
              G
            </span>
            <span>{submitting ? 'جاري فتح حساب Google...' : 'المتابعة عبر Google (حساب دائم)'}</span>
          </button>

          <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-[#0A0D18] p-3 text-[11px] leading-relaxed text-slate-400">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
            <span>
              الدخول عبر Google هو المزوّد المفعّل حالياً في Firebase (مجاني وآمن دون حفظ كلمات مرور). لتفعيل الدخول بالبريد أو الهاتف لاحقاً يمكنك تفعيلهما من لوحة Firebase Authentication.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
