import { Download } from 'lucide-react';
import { usePWAInstall } from '../utils/usePWAInstall';

interface PWAInstallButtonProps {
  onOpenInstallModal: () => void;
}

export function PWAInstallButton({ onOpenInstallModal }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  // Hide when already running inside the standalone installed app
  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    onOpenInstallModal();
  };

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-l from-emerald-400 to-cyan-400 px-3 py-1.5 text-xs font-bold text-[#07181E] shadow-sm transition-transform hover:-translate-y-0.5 whitespace-nowrap shrink-0"
    >
      <Download className="h-3.5 w-3.5" />
      <span>تثبيت التطبيق</span>
    </button>
  );
}
