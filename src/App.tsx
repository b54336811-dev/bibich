import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Gamepad2,
  LogIn,
  Maximize2,
  MessageCircle,
  Play,
  Skull,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Analytics } from '@vercel/analytics/react';
import { AnimatedDownloadButton } from './components/AnimatedDownloadButton';
import { BibichIntro3D } from './components/BibichIntro3D';
import { BibichSocialHub } from './components/BibichSocialHub';
import { BibichSocialIntro } from './components/BibichSocialIntro';
import { BunnyWorldsGame } from './components/BunnyWorldsGame';
import { DecoratedPlayButton } from './components/DecoratedPlayButton';
import { DownloadCenterModal } from './components/DownloadCenterModal';
import { NightmareModeGame } from './components/NightmareModeGame';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SocialAuthModal } from './components/SocialAuthModal';
import { TopFriendSearch } from './components/TopFriendSearch';
import { WhatsAppChatModal } from './components/WhatsAppChatModal';
import { SocialProvider, useSocial } from './social/SocialContext';
import { getSharedOrigin } from './utils/appUrl';

const GAME_URL = 'https://gd.games/games/cda9b07b-38f0-469b-b772-4617bcea1108';
const GAME_ARTWORK = '/assets/aistudio/___________________________8dfca24b.png';
const BUNNY_2D_COVER = '/src/assets/images/bunny_worlds_2d_cover_1797252360341.jpg';
const NIGHTMARE_COVER = '/src/assets/images/nightmare_hospital_cover_1797269627080.jpg';

interface WorldHighlight {
  index: string;
  title: string;
  description: string;
  spanClass: string;
}

const WORLD_HIGHLIGHTS: WorldHighlight[] = [
  {
    index: '01',
    title: 'بوابة الأبعاد البنفسجية',
    description:
      'المسار المركزي المضاء بالعملات الذهبية يقود الأرنب مباشرة نحو البوابة الدوارة المعلّقة بين الغيوم.',
    spanClass: 'md:col-span-2',
  },
  {
    index: '02',
    title: 'مدينة الغروب والحمم',
    description:
      'منصات مضيئة وسلاسل معلقة تمتد فوق شلالات الحمم البركانية أسفل أفق المدينة.',
    spanClass: 'md:col-span-1',
  },
  {
    index: '03',
    title: 'جزر المحيط والمنارة',
    description:
      'سفينة شراعية وجسر خشبي ومنارة ساحلية تطل على شلالات المياه الصافية.',
    spanClass: 'md:col-span-1',
  },
  {
    index: '04',
    title: 'المدار الفضائي والصاروخ',
    description:
      'جسور سحابية زرقاء ترتفع نحو الكواكب ذات الحلقات ومنصة إطلاق الصاروخ الفضائي.',
    spanClass: 'md:col-span-2',
  },
];

interface LiveHealthStats {
  activeRooms: number;
  bunnyRoomsCount: number;
  horrorRoomsCount: number;
  onlinePlayers: number;
}

export default function App() {
  return (
    <SocialProvider>
      <AppContent />
    </SocialProvider>
  );
}

function AppContent() {
  const {
    user,
    incomingRequests,
    totalUnread,
    socialToast,
    dismissToast,
    openAuthModal,
    openChatModal,
    setActiveInviteContext,
  } = useSocial();

  const [imageError, setImageError] = useState(false);
  const [bunnyCoverError, setBunnyCoverError] = useState(false);
  const [horrorCoverError, setHorrorCoverError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [siteCopied, setSiteCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [initialBunnyRoom, setInitialBunnyRoom] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const game = params.get('game');
    const room = params.get('room')?.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return game === 'bunny' && room ? room : null;
  });
  const [initialHorrorRoom, setInitialHorrorRoom] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const game = params.get('game');
    const room = params.get('room')?.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return game === 'horror' && room ? room : null;
  });

  const [initialSocialPostId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('socialPost');
  });
  const [socialOpen, setSocialOpen] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return Boolean(params.get('socialPost'));
  });
  const [socialIntroVisible, setSocialIntroVisible] = useState(false);

  const [bunnyGameOpen, setBunnyGameOpen] = useState(() => Boolean(initialBunnyRoom));
  const [nightmareOpen, setNightmareOpen] = useState(() => Boolean(initialHorrorRoom));
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [liveStats, setLiveStats] = useState<LiveHealthStats | null>(null);
  const [introVisible, setIntroVisible] = useState<boolean>(() => {
    if (initialBunnyRoom || initialHorrorRoom || initialSocialPostId) return false;
    try {
      return window.sessionStorage.getItem('bibich_intro_seen') !== '1';
    } catch {
      return true;
    }
  });

  const handleOpenBibichSocial = useCallback(() => {
    setSocialIntroVisible(true);
  }, []);

  const handleSocialIntroFinish = useCallback(() => {
    setSocialIntroVisible(false);
    setSocialOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleCloseIntro = () => {
    setIntroVisible(false);
    try {
      window.sessionStorage.setItem('bibich_intro_seen', '1');
    } catch {
      // Ignore storage restrictions
    }
  };

  useEffect(() => {
    let cancelled = false;
    const fetchStats = async () => {
      try {
        const res = await fetch('/api/health');
        if (!res.ok) return;
        const data = (await res.json()) as Partial<LiveHealthStats>;
        if (!cancelled && typeof data.onlinePlayers === 'number') {
          setLiveStats({
            activeRooms: data.activeRooms ?? 0,
            bunnyRoomsCount: data.bunnyRoomsCount ?? 0,
            horrorRoomsCount: data.horrorRoomsCount ?? 0,
            onlinePlayers: data.onlinePlayers ?? 0,
          });
        }
      } catch {
        // Ignore transient network errors while polling live counts
      }
    };
    void fetchStats();
    const timer = window.setInterval(() => void fetchStats(), 12000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(GAME_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const handleCopySiteUrl = async () => {
    try {
      await navigator.clipboard.writeText(getSharedOrigin() || window.location.origin);
      setSiteCopied(true);
      window.setTimeout(() => setSiteCopied(false), 2200);
    } catch {
      setSiteCopied(false);
    }
  };

  const handleAcceptGameInvite = useCallback((game: 'bunny' | 'horror', roomCode: string) => {
    setSocialOpen(false);
    setSocialIntroVisible(false);
    if (game === 'bunny') {
      setNightmareOpen(false);
      setInitialHorrorRoom(null);
      setInitialBunnyRoom(roomCode);
      setBunnyGameOpen(true);
    } else {
      setBunnyGameOpen(false);
      setInitialBunnyRoom(null);
      setInitialHorrorRoom(roomCode);
      setNightmareOpen(true);
    }
  }, []);

  const handleBunnyActiveRoomChange = useCallback(
    (code: string | null) => {
      setActiveInviteContext(code ? { game: 'bunny', roomCode: code } : null);
    },
    [setActiveInviteContext]
  );

  const handleHorrorActiveRoomChange = useCallback(
    (code: string | null) => {
      setActiveInviteContext(code ? { game: 'horror', roomCode: code } : null);
    },
    [setActiveInviteContext]
  );

  const badgeCount = totalUnread + incomingRequests.length;

  return (
    <div className="min-h-screen bg-[#0B0D14] text-[#F4F5F8]">
      {introVisible && <BibichIntro3D onFinish={handleCloseIntro} />}

      {/* Top Bar Contract: Brand + Top Friend Search + Nav + Social & PWA Actions */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B0D14]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:flex-nowrap lg:gap-5">
          <a
            href="#hero"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            BIBICH · مغامرة العوالم
          </a>

          <div className="order-3 w-full lg:order-2 lg:w-auto lg:flex-1 lg:max-w-xs">
            <TopFriendSearch />
          </div>

          <nav className="hidden xl:flex lg:order-3 items-center gap-5 text-sm font-medium text-slate-300">
            <a
              href="#hero"
              className="transition-colors hover:text-white whitespace-nowrap shrink-0"
            >
              العرض الرئيسي
            </a>
            <a
              href="#worlds"
              className="transition-colors hover:text-white whitespace-nowrap shrink-0"
            >
              عوالم اللعبة
            </a>
            <a
              href="#other-games"
              className="transition-colors hover:text-white whitespace-nowrap shrink-0"
            >
              ألعاب أخرى
            </a>
          </nav>

          <div className="order-2 flex items-center gap-2 shrink-0 lg:order-4">
            <button
              type="button"
              onClick={handleOpenBibichSocial}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-violet-400/50 bg-gradient-to-l from-violet-600/85 to-blue-600/85 px-3 py-1.5 font-display text-xs font-black text-white shadow-[0_0_20px_rgba(139,92,246,0.35)] transition-transform hover:-translate-y-0.5 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5 text-cyan-200" />
              <span dir="ltr">BIBICH SOCIAL</span>
            </button>

            <PWAInstallButton onOpenInstallModal={() => setDownloadModalOpen(true)} />

            <button
              type="button"
              onClick={() => (user ? openChatModal() : openAuthModal())}
              aria-label="الرسائل والأصدقاء"
              className="relative inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-[#122026] px-3 py-1.5 text-xs font-bold text-emerald-200 transition-colors hover:bg-[#172B33] whitespace-nowrap shrink-0"
            >
              <MessageCircle className="h-4 w-4 text-emerald-400" />
              <span className="hidden sm:inline">الرسائل</span>
              {badgeCount > 0 && (
                <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 py-0.5 text-[10px] font-black text-white">
                  {badgeCount}
                </span>
              )}
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => openChatModal()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#161B2E] px-3 py-1.5 text-xs font-bold text-white hover:border-emerald-400/40 whitespace-nowrap shrink-0"
              >
                <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span className="max-w-[90px] truncate">{user.displayName}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openAuthModal}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#161B2E] px-3 py-1.5 text-xs font-bold text-slate-100 hover:border-amber-400/50 hover:text-amber-200 whitespace-nowrap shrink-0"
              >
                <LogIn className="h-3.5 w-3.5 text-amber-300" />
                <span>دخول</span>
              </button>
            )}

            <a
              href={GAME_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-[#141023] transition-transform duration-150 hover:-translate-y-0.5 hover:bg-amber-300 active:translate-y-0 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
              <span>العب الآن</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* Standalone Top Colorful Animated Download Spot + BIBICH SOCIAL Gateway */}
        <div className="border-b border-white/10 bg-[#0D101B] py-5">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-4 px-6">
            <AnimatedDownloadButton onClick={() => setDownloadModalOpen(true)} />
            <button
              type="button"
              onClick={handleOpenBibichSocial}
              className="inline-flex min-h-[50px] items-center gap-2.5 rounded-2xl border border-violet-400/50 bg-gradient-to-l from-violet-600 via-indigo-600 to-blue-600 px-6 py-3 font-display text-sm font-black text-white shadow-[0_10px_30px_rgba(139,92,246,0.35)] transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(59,130,246,0.45)]"
            >
              <Sparkles className="h-5 w-5 text-cyan-200" />
              <span>دخول شبكة <span dir="ltr">BIBICH SOCIAL</span></span>
            </button>
          </div>
        </div>

        {/* Section 1: Hero Showcase + Decorated Animated Launch Button */}
        <section id="hero" className="mx-auto max-w-6xl px-6 pt-8 pb-16 md:pt-10 md:pb-20">
          <div className="mx-auto max-w-4xl text-center">
            <h1
              className="font-display text-3xl font-bold tracking-tight text-white sm:text-5xl"
              style={{ textWrap: 'balance' }}
            >
              انطلق عبر البوابة إلى مغامرة العوالم
            </h1>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm text-slate-400">
              <span>منصة GDevelop Games</span>
              <span aria-hidden="true">·</span>
              <span>لعب مباشر في المتصفح</span>
              <span aria-hidden="true">·</span>
              <span>دخول بضغطة واحدة</span>
            </div>
          </div>

          {/* Focal Artwork Frame */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="mx-auto mt-7 max-w-4xl"
          >
            <div className="group relative overflow-hidden rounded-2xl border border-white/15 bg-[#131622] shadow-[0_24px_60px_rgba(0,0,0,0.55)]">
              <a
                href={GAME_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="block aspect-video w-full overflow-hidden focus-visible:outline-2 focus-visible:outline-amber-400"
                aria-label="اضغط على صورة اللعبة للانتقال مباشرة إلى اللعب"
              >
                {!imageError ? (
                  <img
                    src={GAME_ARTWORK}
                    alt="غلاف اللعبة: أرنب أبيض يركض على منصات مضيئة نحو بوابة بنفسجية بين عوالم المدينة والبحر والفضاء"
                    referrerPolicy="no-referrer"
                    onError={() => setImageError(true)}
                    className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.015]"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#191D2D] via-[#131622] to-[#1D1536] p-8 text-center">
                    <Gamepad2 className="h-12 w-12 text-amber-400" />
                    <p className="font-display text-lg font-semibold text-white">
                      مغامرة العوالم
                    </p>
                  </div>
                )}

                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0B0D14]/75 via-[#0B0D14]/20 to-transparent"
                />
              </a>

              {!imageError && (
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  className="absolute bottom-3 left-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#0B0D14]/80 px-3 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-sm transition-colors hover:bg-[#191D2D] hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>تكبير الصورة</span>
                </button>
              )}
            </div>

            {/* Primary Decorated Animated Launch Deck */}
            <div className="mt-7 flex flex-col items-center justify-center gap-4 sm:flex-row">
              <DecoratedPlayButton
                href={GAME_URL}
                label="ادخل اللعبة الآن"
                sublabel="يفتح اللعبة مباشرة على gd.games"
                size="lg"
              />

              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#131622] px-5 py-3 text-sm font-medium text-slate-200 transition-colors hover:border-white/25 hover:bg-[#191D2D] hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-400" />
                    <span>تم نسخ الرابط</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-slate-400" />
                    <span>نسخ رابط اللعبة</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </section>

        {/* Section 2: Worlds showcased in the artwork */}
        <section
          id="worlds"
          className="border-t border-white/10 bg-[#0E111B] py-16 md:py-20"
        >
          <div className="mx-auto max-w-6xl px-6">
            <div className="max-w-2xl">
              <h2
                className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                أربعة عوالم مترابطة في طريق واحد
              </h2>
              <p className="mt-2.5 text-base leading-relaxed text-slate-300">
                تجمع اللعبة بين القفز على المنصات المضيئة وجمع العملات عبر بيئات متنوعة تقودك كلها نحو البوابة الرئيسية.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
              {WORLD_HIGHLIGHTS.map((item) => (
                <article
                  key={item.index}
                  className={`rounded-2xl border border-white/10 bg-[#131622] p-6 transition-colors hover:border-white/20 ${item.spanClass}`}
                >
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-sm font-semibold text-amber-400 tabular-nums">
                      {item.index}.
                    </span>
                    <h3 className="font-display text-lg font-semibold text-white">
                      {item.title}
                    </h3>
                  </div>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                    {item.description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Section 3: Other Games (ألعاب أخرى) — 2 boxes: Right = 3D Horror Mode, Left = Playable 2D Bunny Game */}
        <section
          id="other-games"
          className="border-t border-white/10 bg-[#0B0D14] py-16 md:py-20"
        >
          <div className="mx-auto max-w-6xl px-6">
            <div className="max-w-2xl">
              <h2
                className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                ألعاب أخرى
              </h2>
              <p className="mt-2.5 text-base leading-relaxed text-slate-300">
                اختر بين طور الرعب السينمائي ثلاثي الأبعاد أو لعبة الأرنب الكرتونية الثنائية الأبعاد مباشرة في المتصفح وأونلاين مع الأصدقاء.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
              {/* Right Box (first in RTL): 3D Horror Mode – NIGHTMARE MODE */}
              <article className="flex flex-col overflow-hidden rounded-2xl border border-rose-500/35 bg-[#120D12] transition-colors hover:border-rose-500/70">
                <div className="relative aspect-video w-full overflow-hidden bg-[#180E12]">
                  {!horrorCoverError ? (
                    <img
                      src={NIGHTMARE_COVER}
                      alt="طور الرعب NIGHTMARE MODE: مستشفى مهجور وسط الغابة ليلاً مع وحش بعيون متوهجة"
                      referrerPolicy="no-referrer"
                      onError={() => setHorrorCoverError(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#230B10] to-[#0B090D]">
                      <Skull className="h-12 w-12 text-rose-500" />
                    </div>
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#120D12] to-transparent"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between p-6">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-rose-400">
                      <span>رعب ثلاثي الأبعاد 3D</span>
                      <span aria-hidden="true">·</span>
                      <span>تريلر سينمائي 60 ثانية</span>
                      <span aria-hidden="true">·</span>
                      <span>1–4 لاعبين أونلاين</span>
                      <span aria-hidden="true">·</span>
                      <span>5 أطوار</span>
                    </div>
                    <h3 className="mt-2 font-display text-xl font-bold text-white">
                      طور الرعب – NIGHTMARE MODE
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300">
                      نجُ داخل مستشفى مهجور متعدد الطوابق أمام وحش ذكي يطاردك ويسمع خطواتك. اختبئ في الخزائن، شغّل المولد، واكتشف الملفات السرية للوصول إلى المختبر السري وباب الخروج.
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-4">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs text-slate-400">
                        منظور الشخص الأول · صوتيات ومحادثة صوتية
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        <Users className="h-3 w-3" />
                        {liveStats
                          ? `${liveStats.horrorRoomsCount} سيرفرات رعب نشطة الآن`
                          : 'أونلاين نشط · 4 سيرفرات مفتوحة'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setNightmareOpen(true)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 font-display text-sm font-bold text-white shadow-[0_4px_0_#881337] transition-transform duration-150 hover:-translate-y-0.5 hover:bg-rose-500 active:translate-y-0 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-rose-400"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>لعب الآن</span>
                    </button>
                  </div>
                </div>
              </article>

              {/* Left Box (second in RTL): Playable 2D Cartoon Bunny Game */}
              <article className="flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#131622] transition-colors hover:border-amber-400/50">
                <div className="relative aspect-video w-full overflow-hidden bg-[#191D2D]">
                  {!bunnyCoverError ? (
                    <img
                      src={BUNNY_2D_COVER}
                      alt="لعبة الأرنب ومغامرة العوالم ثنائية الأبعاد: أرنب أبيض كرتوني يقفز لجمع الجزر والذهب نحو البوابة"
                      referrerPolicy="no-referrer"
                      onError={() => setBunnyCoverError(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1B2236] to-[#131622]">
                      <Gamepad2 className="h-12 w-12 text-amber-400" />
                    </div>
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#131622] to-transparent"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between p-6">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-amber-300">
                      <span>لعبة ثنائية الأبعاد</span>
                      <span aria-hidden="true">·</span>
                      <span>5 عوالم</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">50 مرحلة</span>
                      <span aria-hidden="true">·</span>
                      <span>أونلاين ودخول سريع</span>
                    </div>
                    <h3 className="mt-2 font-display text-xl font-bold text-white">
                      لعبة الأرنب ومغامرة العوالم
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300">
                      تحكم بأرنب أبيض كرتوني لطيف يجري ويقفز عبر الغابة والمدينة والبحر والفضاء والحمم، ويجمع الجزر والذهب ويفتح الأزياء والإنجازات وصولاً إلى البوابة.
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-4">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs text-slate-400">
                        مناسبة للحاسوب والهاتف · أصوات وموسيقى
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        <Users className="h-3 w-3" />
                        {liveStats
                          ? `${liveStats.bunnyRoomsCount} سيرفرات نشطة · ${liveStats.onlinePlayers} متصلون`
                          : 'أونلاين نشط · 4 سيرفرات مفتوحة'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setBunnyGameOpen(true)}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 font-display text-sm font-bold text-[#141023] shadow-[0_4px_0_#92400E] transition-transform duration-150 hover:-translate-y-0.5 hover:bg-amber-300 active:translate-y-0 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-300"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>العب اللعبة الآن</span>
                    </button>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Section 4: Direct Launch Banner */}
        <section id="launch" className="border-t border-white/10 py-16">
          <div className="mx-auto max-w-4xl px-6 text-center">
            <h2
              className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
              style={{ textWrap: 'balance' }}
            >
              جاهز للبدء؟
            </h2>
            <p className="mx-auto mt-2.5 max-w-xl text-sm leading-relaxed text-slate-300">
              اضغط على الزر للدخول المباشر إلى صفحة اللعبة والبدء فورًا، أو انسخ الرابط لمشاركته.
            </p>

            <div className="mt-6 flex flex-col items-center justify-center gap-4">
              <DecoratedPlayButton
                href={GAME_URL}
                label="تشغيل اللعبة الآن"
                sublabel="gd.games/games/cda9b07b..."
                size="md"
              />

              <div className="flex max-w-full items-center gap-2 rounded-xl border border-white/10 bg-[#131622] px-4 py-2 text-xs text-slate-300">
                <span className="truncate font-mono" dir="ltr">
                  {GAME_URL}
                </span>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="shrink-0 rounded-lg px-2.5 py-1 font-medium text-amber-300 transition-colors hover:bg-white/5 hover:text-amber-200 whitespace-nowrap"
                >
                  {copied ? 'تم النسخ' : 'نسخ'}
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/10 py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-6 text-xs text-slate-400 sm:flex-row">
          <span>مغامرة العوالم · صفحة الدخول المباشر</span>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => void handleCopySiteUrl()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#131622] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap"
            >
              {siteCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>تم نسخ رابط الموقع</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-slate-400" />
                  <span>نسخ رابط الموقع</span>
                </>
              )}
            </button>
            <a
              href={GAME_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-300 transition-colors hover:text-amber-300 whitespace-nowrap"
            >
              فتح اللعبة على GDevelop Games
            </a>
          </div>
        </div>
      </footer>

      {/* Optional Fullscreen Artwork Lightbox */}
      {previewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="عرض صورة اللعبة بحجم كامل"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="relative max-h-[90vh] max-w-5xl overflow-hidden rounded-2xl border border-white/15 bg-[#131622]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              aria-label="إغلاق المعاينة"
              className="absolute top-3 left-3 z-10 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-black/70 text-white transition-colors hover:bg-black"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={GAME_ARTWORK}
              alt="صورة غلاف اللعبة بالحجم الكامل"
              referrerPolicy="no-referrer"
              className="max-h-[85vh] w-auto object-contain"
            />
          </div>
        </div>
      )}

      {/* Playable 2D Cartoon Bunny Game Modal */}
      {bunnyGameOpen && (
        <BunnyWorldsGame
          key={initialBunnyRoom ?? 'bunny-default'}
          coverImage={BUNNY_2D_COVER}
          initialRoomCode={initialBunnyRoom}
          defaultPlayerName={user?.displayName}
          onActiveRoomChange={handleBunnyActiveRoomChange}
          onOpenFriendsInvite={() => openChatModal()}
          onClose={() => {
            setBunnyGameOpen(false);
            setInitialBunnyRoom(null);
            setActiveInviteContext(null);
            if (window.location.search) {
              window.history.replaceState(null, '', window.location.pathname);
            }
          }}
        />
      )}

      {/* Playable 3D Horror Mode – NIGHTMARE MODE Modal */}
      {nightmareOpen && (
        <NightmareModeGame
          key={initialHorrorRoom ?? 'horror-default'}
          coverImage={NIGHTMARE_COVER}
          initialRoomCode={initialHorrorRoom}
          defaultPlayerName={user?.displayName}
          onActiveRoomChange={handleHorrorActiveRoomChange}
          onOpenFriendsInvite={() => openChatModal()}
          onClose={() => {
            setNightmareOpen(false);
            setInitialHorrorRoom(null);
            setActiveInviteContext(null);
            if (window.location.search) {
              window.history.replaceState(null, '', window.location.pathname);
            }
          }}
        />
      )}

      {/* BIBICH SOCIAL Full Independent Platform + Entrance Animation */}
      {socialIntroVisible && <BibichSocialIntro onFinish={handleSocialIntroFinish} />}
      {socialOpen && (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-[#07080F]">
          <BibichSocialHub
            initialPostId={initialSocialPostId}
            onAcceptGameInvite={handleAcceptGameInvite}
            onBackToGames={() => {
              setSocialOpen(false);
              if (window.location.search.includes('socialPost')) {
                window.history.replaceState(null, '', window.location.pathname);
              }
            }}
          />
        </div>
      )}

      {/* OS / PWA Standalone App Install Modal */}
      {downloadModalOpen && (
        <DownloadCenterModal
          gameUrl={GAME_URL}
          onClose={() => setDownloadModalOpen(false)}
        />
      )}

      {/* Social Account Auth & WhatsApp-Style Chat Modals */}
      <SocialAuthModal />
      <WhatsAppChatModal onAcceptGameInvite={handleAcceptGameInvite} />
      <OfflineIndicator />

      {/* Live Notification Toast */}
      {socialToast && (
        <div className="fixed bottom-4 right-4 z-[60] flex max-w-sm items-center gap-3 rounded-2xl border border-emerald-400/40 bg-[#0D1A1C]/95 px-4 py-3 text-xs font-semibold text-emerald-100 shadow-2xl backdrop-blur-md">
          <MessageCircle className="h-4 w-4 shrink-0 text-emerald-400" />
          <span className="flex-1 leading-relaxed">{socialToast}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="إغلاق التنبيه"
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <Analytics />
    </div>
  );
}
