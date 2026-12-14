import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  Loader2,
  Monitor,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface DownloadCenterModalProps {
  gameUrl: string;
  onClose: () => void;
}

type PlatformKey = 'windows' | 'linux' | 'android';

function triggerBlobDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function DownloadCenterModal({ gameUrl, onClose }: DownloadCenterModalProps) {
  const [loadingPlatform, setLoadingPlatform] = useState<PlatformKey | null>(null);
  const [downloadedPlatform, setDownloadedPlatform] = useState<PlatformKey | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installedViaPwa, setInstalledViaPwa] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handlePlatformDownload = async (platform: PlatformKey) => {
    setLoadingPlatform(platform);
    setDownloadError(null);
    try {
      const response = await fetch('/bunny-worlds-standalone.html');
      if (!response.ok) {
        throw new Error('Failed to fetch standalone game package');
      }
      const blob = await response.blob();
      const filename =
        platform === 'windows'
          ? 'BunnyWorlds-Windows.html'
          : platform === 'linux'
          ? 'BunnyWorlds-Linux.html'
          : 'BunnyWorlds-Android.html';

      triggerBlobDownload(filename, blob);
      setDownloadedPlatform(platform);
    } catch {
      setDownloadError('تعذر تجهيز ملف التحميل الآن، يرجى المحاولة مرة أخرى.');
    } finally {
      setLoadingPlatform(null);
    }
  };

  const handleDownloadLinuxDesktopFile = () => {
    const targetUrl = window.location.origin;
    const desktopEntry = `[Desktop Entry]
Name=Bunny Worlds Adventure
Name[ar]=لعبة الأرنب ومغامرة العوالم
Comment=Play Bunny Worlds Adventure
Exec=xdg-open ${targetUrl}
Type=Application
Terminal=false
Categories=Game;
`;
    triggerBlobDownload(
      'bunny-worlds.desktop',
      new Blob([desktopEntry], { type: 'application/x-desktop;charset=utf-8' })
    );
    setDownloadedPlatform('linux');
  };

  const handleNativeInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstalledViaPwa(true);
      setInstallPrompt(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="خيارات تحميل اللعبة لأنظمة التشغيل"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06080E]/85 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-[#121624] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#161B2C] px-6 py-4">
          <div>
            <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
              تحميل النسخة الكاملة المطابقة للمتصفح
            </h2>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">
              حمّل نفس اللعبة الكاملة (5 عوالم و50 مرحلة والأزياء والإنجازات والموسيقى) للعمل مباشرة على جهازك بدون إنترنت.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة التحميل"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#1E2438] text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          {/* Native PWA Install option if supported by current browser */}
          {installPrompt && (
            <div className="mb-5 flex flex-col items-center justify-between gap-3 rounded-xl border border-cyan-400/35 bg-cyan-500/10 p-4 sm:flex-row">
              <div className="text-right">
                <p className="font-display text-sm font-bold text-white">
                  تثبيت فوري كتطبيق مستقل على جهازك
                </p>
                <p className="text-xs text-cyan-200/85">
                  متصفحك يدعم التثبيت المباشر كتطبيق لسطح المكتب أو الهاتف بنقرة واحدة.
                </p>
              </div>
              <button
                type="button"
                onClick={handleNativeInstall}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-[#08121A] hover:bg-cyan-300 whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                <span>تثبيت الآن</span>
              </button>
            </div>
          )}

          {installedViaPwa && (
            <div className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-xs font-semibold text-emerald-300">
              <Check className="h-4 w-4" />
              <span>تم تثبيت التطبيق على جهازك بنجاح!</span>
            </div>
          )}

          {downloadError && (
            <div className="mb-5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs font-semibold text-rose-200">
              {downloadError}
            </div>
          )}

          {/* 3 OS Download Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Windows */}
            <article className="flex flex-col justify-between rounded-2xl border border-sky-400/25 bg-[#161C2E] p-5">
              <div>
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
                  <Monitor className="h-6 w-6" />
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-white">
                  ويندوز (Windows)
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  نفس اللعبة الكاملة في ملف واحد مستقل لنظام ويندوز؛ افتحه بنقرة مزدوجة للعب مباشرة بدون إنترنت.
                </p>
              </div>

              <button
                type="button"
                disabled={loadingPlatform !== null}
                onClick={() => void handlePlatformDownload('windows')}
                className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 font-display text-sm font-bold text-[#08121A] transition-transform hover:-translate-y-0.5 hover:bg-sky-300 disabled:opacity-60"
              >
                {loadingPlatform === 'windows' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جاري تجهيز النسخة...</span>
                  </>
                ) : downloadedPlatform === 'windows' ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>تم تحميل نسخة Windows</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    <span>تحميل لنظام Windows</span>
                  </>
                )}
              </button>
            </article>

            {/* Linux */}
            <article className="flex flex-col justify-between rounded-2xl border border-amber-400/25 bg-[#161C2E] p-5">
              <div>
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                  <Terminal className="h-6 w-6" />
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-white">
                  لينكس (Linux)
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  نفس اللعبة الكاملة بملف مستقل لأنظمة Ubuntu وFedora وDebian مع اختصار سطح المكتب.
                </p>
              </div>

              <div className="mt-5 flex flex-col gap-2">
                <button
                  type="button"
                  disabled={loadingPlatform !== null}
                  onClick={() => void handlePlatformDownload('linux')}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 font-display text-sm font-bold text-[#141023] transition-transform hover:-translate-y-0.5 hover:bg-amber-300 disabled:opacity-60"
                >
                  {loadingPlatform === 'linux' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>جاري تجهيز النسخة...</span>
                    </>
                  ) : downloadedPlatform === 'linux' ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>تم تحميل نسخة Linux</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4" />
                      <span>تحميل لنظام Linux</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadLinuxDesktopFile}
                  className="min-h-[36px] rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-white/10"
                >
                  تنزيل اختصار .desktop
                </button>
              </div>
            </article>

            {/* Android */}
            <article className="flex flex-col justify-between rounded-2xl border border-emerald-400/25 bg-[#161C2E] p-5">
              <div>
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                  <Smartphone className="h-6 w-6" />
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-white">
                  أندرويد (Android)
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  نفس اللعبة الكاملة بأزرار اللمس للهاتف؛ افتح الملف بعد تنزيله من Chrome للعب بدون إنترنت.
                </p>
              </div>

              <button
                type="button"
                disabled={loadingPlatform !== null}
                onClick={() => void handlePlatformDownload('android')}
                className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 font-display text-sm font-bold text-[#071A12] transition-transform hover:-translate-y-0.5 hover:bg-emerald-300 disabled:opacity-60"
              >
                {loadingPlatform === 'android' ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جاري تجهيز النسخة...</span>
                  </>
                ) : downloadedPlatform === 'android' ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>تم تحميل نسخة Android</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4" />
                    <span>تحميل لنظام Android</span>
                  </>
                )}
              </button>
            </article>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs text-slate-400">
            <span>
              النسخة المحمّلة مطابقة تماماً لنسخة المتصفح بكل العوالم والمراحل والأصوات.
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
