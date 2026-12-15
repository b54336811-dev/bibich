import { useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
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

export function DownloadCenterModal({ gameUrl, onClose }: DownloadCenterModalProps) {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [installedNow, setInstalledNow] = useState(false);
  const [showInstructions, setShowInstructions] = useState<'android' | 'ios' | 'desktop' | null>(null);

  const sharedUrl = getSharedOrigin();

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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="تثبيت تطبيق BIBICH المستقل"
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
              تثبيت التطبيق المستقل (BIBICH) — مطابق 100% للمتصفح
            </h2>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">
              ثبّته كتطبيق مستقل بأيقونة على شاشة هاتفك أو حاسوبك (بدون شريط المتصفح مثل تطبيقات المتجر) مع الأونلاين والأصدقاء والدردشة ولعبة الرعب والأرنب.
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
          {/* Status Banner: Installed / Ready to Install / Open outside iframe */}
          {isInstalled || installedNow ? (
            <div className="flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-300">
              <Check className="h-5 w-5 shrink-0" />
              <span>التطبيق يعمل الآن كتطبيق مستقل بالكامل! كل الألعاب والأصدقاء والأونلاين تعمل مباشرة.</span>
            </div>
          ) : isInstallable ? (
            <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-emerald-400/40 bg-gradient-to-l from-emerald-500/15 via-cyan-500/10 to-transparent p-4 sm:flex-row">
              <div className="text-right">
                <p className="flex items-center gap-1.5 font-display text-base font-bold text-white">
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  <span>التثبيت الفوري كتطبيق مستقل جاهز الآن!</span>
                </p>
                <p className="mt-1 text-xs text-slate-200">
                  سيُثبّت كتطبيق حقيقي باسم BIBICH على جهازك بدون ملفات HTML وبدون شريط جوجل.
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
                  خطوة واحدة لتثبيت التطبيق كتطبيق مستقل (وليس كملف):
                </p>
                <p className="mt-1 text-xs leading-relaxed text-cyan-100/90">
                  افتح الرابط المشترك للتطبيق خارج هذه النافذة في تبويب مستقل، وسيظهر لك زر «تثبيت التطبيق» مباشرة لإضافته كأيقونة تطبيق مستقل بدون جوجل.
                </p>
              </div>
              <a
                href={sharedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 font-display text-xs font-bold text-[#071820] hover:bg-cyan-300 whitespace-nowrap"
              >
                <span>فتح للتثبيت الآن</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          ) : null}

          {/* 3 Platform Install Cards */}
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
                  يُثبّت في قائمة التطبيقات مثل تطبيقات Play Store بملء الشاشة بدون شريط Chrome، ومع كل مزايا الأونلاين والأصدقاء والدردشة.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleInstallClick('android')}
                className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 font-display text-sm font-bold text-[#071A12] hover:bg-emerald-300"
              >
                <Download className="h-4 w-4" />
                <span>{isInstallable ? 'تثبيت على أندرويد الآن' : 'طريقة التثبيت لأندرويد'}</span>
              </button>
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
                  يُضاف كبرنامج مستقل في سطح المكتب وقائمة ابدأ؛ يفتح في نافذة تطبيق خاصة به ومطابق للموقع 100%.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void handleInstallClick('desktop')}
                className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 font-display text-sm font-bold text-[#08121A] hover:bg-sky-300"
              >
                <Download className="h-4 w-4" />
                <span>{isInstallable ? 'تثبيت على الكمبيوتر الآن' : 'طريقة التثبيت للكمبيوتر'}</span>
              </button>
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
                  <p className="font-bold text-emerald-300">خطوات تثبيت التطبيق على أندرويد (بدون جوجل كروم):</p>
                  <ol className="mt-1.5 list-inside list-decimal space-y-1">
                    <li>إذا كنت داخل شاشة المعاينة، افتح الرابط المشترك في المتصفح (من الزر بالأعلى).</li>
                    <li>اضغط قائمة الثلاث نقاط أعلى المتصفح (⋮) ثم اختر <strong>«تثبيت التطبيق / Install app»</strong> (وليس تنزيل الصفحة).</li>
                    <li>انتظر ثانيتين ليُنشأ تطبيق <strong>BIBICH</strong> في قائمة تطبيقات هاتفك مثل أي تطبيق من المتجر!</li>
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
              التطبيق المثبت متطابق 100% مع المتصفح: الأرنب 2D + طور الرعب 3D + الحسابات + الأصدقاء + الأونلاين.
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
