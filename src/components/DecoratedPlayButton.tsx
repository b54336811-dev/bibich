import { useCallback } from 'react';
import { ArrowUpLeft, Play } from 'lucide-react';
import { motion } from 'motion/react';

interface DecoratedPlayButtonProps {
  href: string;
  label?: string;
  sublabel?: string;
  size?: 'lg' | 'md';
}

function playPortalChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + index * 0.055);
      gain.gain.setValueAtTime(0.001, now + index * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.08, now + index * 0.055 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.055 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + index * 0.055);
      osc.stop(now + index * 0.055 + 0.25);
    });
  } catch {
    // Audio playback is optional and should never block navigation.
  }
}

export function DecoratedPlayButton({
  href,
  label = 'ادخل اللعبة الآن',
  sublabel = 'تشغيل مباشر على المتصفح',
  size = 'lg',
}: DecoratedPlayButtonProps) {
  const handleClick = useCallback(() => {
    playPortalChime();
  }, []);

  const isLarge = size === 'lg';

  return (
    <motion.a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleClick}
      whileHover={{ y: -2, scale: 1.015 }}
      whileTap={{ y: 2, scale: 0.985 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className="group relative inline-flex items-center justify-center rounded-2xl p-[2px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400"
      aria-label={`${label} — يفتح رابط اللعبة مباشرة`}
    >
      {/* Subtle outer aura on hover */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-2 rounded-3xl bg-gradient-to-l from-amber-500/25 via-violet-600/25 to-amber-400/25 opacity-60 blur-lg transition-opacity duration-200 group-hover:opacity-100"
      />

      {/* Animated rotating portal border ring */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
      >
        <span
          className="animate-portal-spin absolute -inset-[120%] bg-[conic-gradient(from_0deg,#f59e0b_0deg,#fef08a_60deg,#7c3aed_150deg,#38bdf8_220deg,#7c3aed_290deg,#f59e0b_360deg)]"
        />
      </span>

      {/* Inner tactile button face */}
      <span
        className={`relative flex items-center justify-between gap-5 overflow-hidden rounded-[14px] bg-gradient-to-b from-[#231D38] via-[#19152B] to-[#120F21] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_0_#4C1D95] transition-shadow duration-150 group-active:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_2px_0_#4C1D95] ${
          isLarge ? 'min-h-[60px] px-7 py-3.5' : 'min-h-[48px] px-5 py-2.5'
        }`}
      >
        {/* Specular shimmer sweep */}
        <span
          aria-hidden="true"
          className="animate-portal-shimmer pointer-events-none absolute inset-y-0 right-0 w-1/3 bg-gradient-to-l from-transparent via-amber-200/20 to-transparent"
        />

        {/* Ornamental corner brackets */}
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="pointer-events-none absolute top-1.5 right-1.5 h-3 w-3 text-amber-300/70 transition-transform duration-200 group-hover:scale-110"
          fill="none"
        >
          <path d="M15 6V1H10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="pointer-events-none absolute bottom-1.5 left-1.5 h-3 w-3 text-violet-300/70 transition-transform duration-200 group-hover:scale-110"
          fill="none"
        >
          <path d="M1 10V15H6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>

        {/* Floating golden medallion / play emblem */}
        <span
          className={`animate-coin-float relative flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 text-[#141023] shadow-[inset_0_1px_1px_rgba(255,255,255,0.8),0_3px_10px_rgba(245,158,11,0.45)] ${
            isLarge ? 'h-11 w-11' : 'h-9 w-9'
          }`}
        >
          <Play className={`${isLarge ? 'h-5 w-5' : 'h-4 w-4'} fill-current`} />
        </span>

        {/* Button text */}
        <span className="relative flex flex-col items-start text-right">
          <span
            className={`font-display font-bold tracking-tight text-white whitespace-nowrap ${
              isLarge ? 'text-lg sm:text-xl' : 'text-base'
            }`}
          >
            {label}
          </span>
          {sublabel && isLarge && (
            <span className="text-xs font-medium text-amber-200/85 whitespace-nowrap">
              {sublabel}
            </span>
          )}
        </span>

        {/* Launch arrow */}
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-amber-300 transition-transform duration-200 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 group-hover:bg-amber-400/15">
          <ArrowUpLeft className="h-4 w-4" />
        </span>
      </span>
    </motion.a>
  );
}
