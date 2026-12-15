import { useEffect, useState } from 'react';
import { Heart, Image as ImageIcon, MessageCircle, SkipForward, Video } from 'lucide-react';
import { motion } from 'motion/react';

interface BibichSocialIntroProps {
  onFinish: () => void;
}

const ORBIT_ICONS = [
  { Icon: Heart, label: 'إعجابات', color: 'text-rose-400', glow: 'shadow-rose-500/40', angle: 0 },
  { Icon: MessageCircle, label: 'تعليقات', color: 'text-blue-400', glow: 'shadow-blue-500/40', angle: 90 },
  { Icon: ImageIcon, label: 'صور', color: 'text-violet-400', glow: 'shadow-violet-500/40', angle: 180 },
  { Icon: Video, label: 'فيديوهات', color: 'text-cyan-300', glow: 'shadow-cyan-500/40', angle: 270 },
];

export function BibichSocialIntro({ onFinish }: BibichSocialIntroProps) {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFadingOut(true), 2150);
    const doneTimer = window.setTimeout(() => onFinish(), 2650);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onFinish]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: fadingOut ? 0 : 1 }}
      transition={{ duration: fadingOut ? 0.45 : 0.35, ease: 'easeInOut' }}
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center overflow-hidden bg-[#05060C] select-none"
    >
      {/* Cinematic Purple & Blue Radial Sweep */}
      <motion.div
        initial={{ scale: 0.45, opacity: 0 }}
        animate={{ scale: [0.5, 1.15, 1.35], opacity: [0, 0.85, 0.45] }}
        transition={{ duration: 2.2, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-none absolute h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.34)_0%,rgba(59,130,246,0.18)_42%,transparent_72%)] blur-2xl"
      />

      {/* Light Wave Ring */}
      <motion.div
        initial={{ scale: 0.3, opacity: 0.7 }}
        animate={{ scale: 2.3, opacity: 0 }}
        transition={{ duration: 1.8, delay: 0.35, ease: 'easeOut' }}
        className="pointer-events-none absolute h-72 w-72 rounded-full border border-violet-400/50"
      />

      {/* Orbiting Social Icons Ring */}
      <div className="relative flex h-72 w-72 items-center justify-center sm:h-80 sm:w-80">
        <motion.div
          initial={{ rotate: -40, scale: 0.75, opacity: 0 }}
          animate={{ rotate: 320, scale: 1, opacity: 1 }}
          transition={{ duration: 2.4, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0"
        >
          {ORBIT_ICONS.map(({ Icon, color, glow, angle }) => {
            const rad = (angle * Math.PI) / 180;
            const pctX = 50 + Math.cos(rad) * 44;
            const pctY = 50 + Math.sin(rad) * 44;
            return (
              <div
                key={angle}
                style={{ left: `${pctX}%`, top: `${pctY}%`, transform: 'translate(-50%, -50%)' }}
                className={`absolute flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-[#0E1120]/90 shadow-lg ${glow} backdrop-blur-md`}
              >
                <Icon className={`h-5 w-5 ${color}`} />
              </div>
            );
          })}
        </motion.div>

        {/* Centered BIBICH SOCIAL Logo */}
        <motion.div
          initial={{ scale: 0.82, opacity: 0, y: 10 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 text-center"
        >
          <div className="mx-auto mb-2.5 h-1 w-14 rounded-full bg-gradient-to-r from-blue-500 via-violet-500 to-cyan-400" />
          <h1
            dir="ltr"
            className="font-display text-3xl font-black tracking-[0.18em] text-white drop-shadow-[0_0_24px_rgba(139,92,246,0.65)] sm:text-4xl"
          >
            BIBICH <span className="bg-gradient-to-r from-violet-400 to-blue-400 bg-clip-text text-transparent">SOCIAL</span>
          </h1>
          <motion.p
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.55 }}
            className="mt-2 text-xs font-semibold tracking-wide text-slate-300 sm:text-sm"
          >
            منصة المنشورات والفيديوهات والتواصل
          </motion.p>
        </motion.div>
      </div>

      {/* Fast Skip Button */}
      <button
        type="button"
        onClick={onFinish}
        className="mt-6 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
      >
        <span>تخطي</span>
        <SkipForward className="h-3.5 w-3.5" />
      </button>
    </motion.div>
  );
}
