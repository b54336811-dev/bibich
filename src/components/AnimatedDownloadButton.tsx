import { Download, Monitor, Smartphone, Terminal } from 'lucide-react';
import { motion } from 'motion/react';

interface AnimatedDownloadButtonProps {
  onClick: () => void;
}

export function AnimatedDownloadButton({ onClick }: AnimatedDownloadButtonProps) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ y: -2, scale: 1.02 }}
      whileTap={{ y: 1, scale: 0.985 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className="group relative inline-flex items-center justify-center rounded-2xl p-[2px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-400"
      aria-label="تثبيت تطبيق الألعاب المستقل لأي جهاز"
    >
      {/* Colorful glowing aura */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-1.5 rounded-3xl bg-gradient-to-l from-emerald-500/35 via-cyan-400/35 to-fuchsia-500/35 opacity-75 blur-md transition-opacity duration-200 group-hover:opacity-100"
      />

      {/* Animated rotating rainbow border ring */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
      >
        <span className="animate-portal-spin absolute -inset-[140%] bg-[conic-gradient(from_0deg,#10b981_0deg,#06b6d4_90deg,#8b5cf6_180deg,#f59e0b_270deg,#10b981_360deg)]" />
      </span>

      {/* Button inner colorful body */}
      <span className="relative flex min-h-[54px] items-center gap-4 overflow-hidden rounded-[14px] bg-gradient-to-l from-[#0F2A2E] via-[#17213B] to-[#261638] px-6 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_5px_0_#0E7490] transition-shadow duration-150 group-active:shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_2px_0_#0E7490]">
        {/* Light sweep */}
        <span
          aria-hidden="true"
          className="animate-portal-shimmer pointer-events-none absolute inset-y-0 right-0 w-1/3 bg-gradient-to-l from-transparent via-cyan-200/25 to-transparent"
        />

        {/* Animated download icon */}
        <span className="animate-coin-float relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 via-cyan-400 to-sky-500 text-[#08121A] shadow-[0_3px_12px_rgba(6,182,212,0.45)]">
          <Download className="h-5 w-5 transition-transform duration-200 group-hover:translate-y-0.5" />
        </span>

        {/* Text */}
        <span className="relative flex flex-col items-start text-right">
          <span className="font-display text-base font-bold text-white whitespace-nowrap sm:text-lg">
            تثبيت التطبيق المستقل (BIBICH)
          </span>
          <span className="text-xs font-medium text-cyan-200/90 whitespace-nowrap">
            أندرويد · آيفون · ويندوز · لينكس
          </span>
        </span>

        {/* OS mini-icons */}
        <span
          aria-hidden="true"
          className="relative hidden sm:flex items-center gap-1.5 border-r border-white/15 pr-3 text-slate-200/85"
        >
          <Monitor className="h-4 w-4 text-sky-300" />
          <Terminal className="h-4 w-4 text-amber-300" />
          <Smartphone className="h-4 w-4 text-emerald-300" />
        </span>
      </span>
    </motion.button>
  );
}
