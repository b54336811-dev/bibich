import { useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  FileDown,
  Monitor,
  Share2,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { getSharedOrigin } from '../utils/appUrl';
import { usePWAInstall } from '../utils/usePWAInstall';

interface DownloadCenterModalProps {
  gameUrl: string;
  onClose: () => void;
}

function triggerDirectLauncherDownload(filename: string, targetUrl: string, platformLabel: string) {
  const safeTarget = JSON.stringify(targetUrl);
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>BIBICH · ${platformLabel}</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#07080F;color:#F8FAFC;font-family:system-ui,sans-serif;text-align:center;padding:24px;}
    .card{max-width:440px;background:#111524;border:1px solid rgba(139,92,246,.35);border-radius:20px;padding:28px;box-shadow:0 24px 60px rgba(0,0,0,.5);}
    h1{margin:0 0 8px;font-size:24px;letter-spacing:.08em;}
    p{color:#CBD5E1;font-size:14px;line-height:1.7;margin:0 0 20px;}
    a{display:inline-block;background:linear-gradient(135deg,#8B5CF6,#3B82F6);color:#fff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:12px;font-size:14px;}
  </style>
</head>
<body>
  <div class="card">
    <h1>BIBICH</h1>
    <p>نسخة ${platformLabel} — جاري فتح المنصة بكامل الألعاب والشبكة الاجتماعية BIBICH SOCIAL...</p>
    <a href=${safeTarget}>دخول مباشر الآن</a>
  </div>
  <script>
    if (navigator.onLine) {
      window.location.replace(${safeTarget});
    }
  </script>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function DownloadCenterModal({ gameUrl, onClose }: DownloadCenterModalProps) {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [installedNow, setInstalledNow] = useState(false);
  const [downloadedNotice, setDownloadedNotice] = useState<string | null>(null);
  const [showInstructions, setShowInstructions] = useState<'android' | 'ios' | 'desktop' | null>(null);

  const sharedUrl = getSharedOrigin() || window.location.origin;

  const handleInstallClick = async (platform: 'android' | 'desktop') => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setInstalledNow(true);
        return;
      }
    }
    setShowInstructions(platform);
  };

  const handleDirectFileDownload = (platform: 'android' | 'windows') => {
    const filename =
      platform === 'windows' ? 'BIBICH-Windows-Launcher.html' : 'BIBICH-Android-Launcher.html';
    triggerDirectLauncherDownload(
      filename,
      sharedUrl,
      platform === 'windows' ? 'الكمبيوتر (ويندوز)' : 'أندرويد'
    );
    setDownloadedNotice(
      platform === 'windows'
        ? 'تم بدء تحميل مشغّل ويندوز المباشر بدون مغادرة الصفحة!'
        : 'تم بدء تحميل مشغّل أندرويد المباشر بدون مغادرة الصفحة!'
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تثبيت وتحميل تطبيق BIBICH المستقل"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06080E]/85 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/15 bg-[#121624] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#161B2C] px-6 py-4">
          <div>
            <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
              تحميل وتثبيت تطبيق BIBICH — مطابق 100% للمتصفح
            </h2>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">
              ثبّته كتطبيق مستقل على جهازك بدون شريط المتصفح، أو حمّل ملف التشغيل المباشر فوراً دون مغادرة هذه النافذة.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة التثبيت"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#1E2438] text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {downloadedNotice && (
            <div className="flex items-center gap-2.5 rounded-xl border border-blue-400/40 bg-blue-500/15 px-4 py-3 text-xs font-bold text-blue-200">
              <FileDown className="h-4 w-4 shrink-0" />
              <span>{downloadedNotice}</span>
            </div>
          )}

          {isInstalled || installedNow ? (
            <div className="flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-300">
              <Check className="h-5 w-5 shrink-0" />
              <span>التطبيق يعمل الآن كتطبيق مستقل بالكامل! كل الألعاب والشبكة الاجتماعية والأونلاين تعمل مباشرة.</span>
            </div>
          ) : isInstallable ? (
            <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-emerald-400/40 bg-gradient-to-l from-emerald-500/15 via-cyan-500/10 to-transparent p-4 sm:flex-row">
              <div className="text-right">
                <p className="flex items-center gap-1.5 font-display text-base font-bold text-white">
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  <span>التثبيت الفوري كتطبيق مستقل جاهز الآن!</span>
                </p>
                <p className="mt-1 text-xs text-slate-200">
                  سيُثبّت كتطبيق حقيقي باسم BIBICH على جهازك بدون شريط جوجل.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleInstallClick('android')}
                className="inline-flex min-h-[46px] shrink-0 items-center gap-2 rounded-xl bg-emerald-400 px-5 py-2.5 font-display text-sm font-bold text-[#061A12] shadow-lg hover:bg-emerald-300"
              >
                <Download className="h-4 w-4" />
                <span>تثبيت التطبيق الآن</span>
              </button>
            </div>
          ) : isInIframe ? (
            <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-cyan-400/40 bg-cyan-500/10 p-4 sm:flex-row">
              <div className="text-right">
                <p className="font-display text-sm font-bold text-white">
                  التثبيت كتطبيق مستقل على الشاشة الرئيسية:
                </p>
                <p className="mt-1 text-xs leading-relaxed text-cyan-100/90">
                  يمكنك تحميل المشغّل المباشر من الأزرار بالأسفل فوراً، أو فتح الرابط المستقل لتثبيت أيقونة التطبيق مباشرة.
                </p>
              </div>
              <a
                href={sharedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 font-display text-xs font-bold text-[#071820] hover:bg-cyan-300 whitespace-nowrap"
              >
                <span>فتح للتثبيت كتطبيق</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          ) : null}

          {/* 3 Platform Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Android */}
            <article className="flex flex-col justify-between rounded-2xl border border-emerald-400/25 bg-[#161C2E] p-5">
              <div>
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                  <Smartphone className="h-6 w-6" />
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-white">
                  أندرويد (تطبيق مستقل)
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  يُثبّت في قائمة التطبيقات مثل تطبيقات المتجر بملء الشاشة، مع الأونلاين والأصدقاء و BIBICH SOCIAL.
                </p>
              </div>

              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  onClick={() => void handleInstallClick('android')}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2 font-display text-xs font-bold text-[#071A12] hover:bg-emerald-300"
                >
                  <Download className="h-4 w-4" />
                  <span>{isInstallable ? 'تثبيت على أندرويد الآن' : 'تثبيت كتطبيق مستقل'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDirectFileDownload('android')}
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/20"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>تحميل للأندرويد (مباشر)</span>
                </button>
              </div>
            </article>

            {/* Windows / Linux / Mac */}
            <article className="flex flex-col justify-between rounded-2xl border border-sky-400/25 bg-[#161C2E] p-5">
              <div>
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
                  <Monitor className="h-6 w-6" />
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-white">
                  ويندوز / لينكس / ماك
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  يُضاف كبرنامج مستقل في سطح المكتب وقائمة ابدأ؛ أو حمّل ملف التشغيل المباشر لحاسوبك فوراً.
                </p>
              </div>

              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  onClick={() => void handleInstallClick('desktop')}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2 font-display text-xs font-bold text-[#08121A] hover:bg-sky-300"
                >
                  <Download className="h-4 w-4" />
                  <span>{isInstallable ? 'تثبيت على الكمبيوتر الآن' : 'تثبيت كبرنامج مستقل'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDirectFileDownload('windows')}
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/20"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>تحميل للويندوز (مباشر)</span>
                </button>
              </div>
            </article>

            {/* iPhone / iPad */}
            <article className="flex flex-col justify-between rounded-2xl border border-amber-400/25 bg-[#161C2E] p-5">
              <div>
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                  <Share2 className="h-6 w-6" />
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-white">
                  آيفون وآيباد (iOS)
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  من Safari اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية» ليصبح تطبيقاً مستقلاً بدون شريط المتصفح.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowInstructions('ios')}
                className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 font-display text-sm font-bold text-[#141023] hover:bg-amber-300"
              >
                <Share2 className="h-4 w-4" />
                <span>{isIOS ? 'خطوات التثبيت على جهازك' : 'طريقة التثبيت لآيفون'}</span>
              </button>
            </article>
          </div>

          {showInstructions && (
            <div className="rounded-xl border border-white/15 bg-[#0D111C] p-4 text-xs leading-relaxed text-slate-200">
              {showInstructions === 'android' && (
                <div>
                  <p className="font-bold text-emerald-300">خطوات تثبيت التطبيق على أندرويد:</p>
                  <ol className="mt-1.5 list-inside list-decimal space-y-1">
                    <li>اضغط قائمة الثلاث نقاط أعلى المتصفح (⋮) ثم اختر <strong>«تثبيت التطبيق / Install app»</strong>.</li>
                    <li>سيُضاف تطبيق <strong>BIBICH</strong> في قائمة تطبيقات هاتفك مثل أي تطبيق من المتجر.</li>
                  </ol>
                </div>
              )}
              {showInstructions === 'desktop' && (
                <div>
                  <p className="font-bold text-sky-300">خطوات التثبيت على الكمبيوتر (ويندوز / لينكس):</p>
                  <ol className="mt-1.5 list-inside list-decimal space-y-1">
                    <li>افتح الرابط في Chrome أو Edge.</li>
                    <li>اضغط أيقونة التثبيت (⊕) في يمين شريط العنوان، أو من القائمة ⋮ اختر <strong>«تثبيت التطبيق / Install BIBICH»</strong>.</li>
                  </ol>
                </div>
              )}
              {showInstructions === 'ios' && (
                <div>
                  <p className="font-bold text-amber-300">خطوات التثبيت على آيفون وآيباد:</p>
                  <ol className="mt-1.5 list-inside list-decimal space-y-1">
                    <li>افتح الموقع عبر متصفح <strong>Safari</strong>.</li>
                    <li>اضغط زر المشاركة بالأسفل ثم اختر <strong>«إضافة إلى الشاشة الرئيسية»</strong> واضغط إضافة.</li>
                  </ol>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs text-slate-400">
            <span>
              متطابق 100% مع المتصفح: الأرنب 2D + طور الرعب 3D + BIBICH SOCIAL + الأصدقاء + الأونلاين.
            </span>
            <a
              href={gameUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-amber-300 hover:text-amber-200"
            >
              <span>فتح رابط gd.games</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
