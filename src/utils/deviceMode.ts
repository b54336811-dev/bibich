import { useEffect, useState } from 'react';

function detectInitialTouch(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const mobileUa =
    typeof navigator !== 'undefined' &&
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    );
  const narrowTouch =
    typeof navigator !== 'undefined' &&
    navigator.maxTouchPoints > 0 &&
    window.innerWidth <= 1024;
  return Boolean(coarsePointer || mobileUa || narrowTouch);
}

/**
 * Smart device mode detector:
 * - Automatically detects phones/tablets (coarse pointer / touch screen / mobile UA)
 * - Live-switches to touch controls when a touch gesture occurs, and hides touch overlays on desktop keyboard/mouse usage.
 */
export function useSmartDeviceMode() {
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => detectInitialTouch());

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;

    const onMediaOrResize = () => {
      const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
        navigator.userAgent
      );
      if (mobileUa || mq?.matches) {
        setIsTouchDevice(true);
      } else if (navigator.maxTouchPoints === 0 && window.innerWidth > 1024) {
        setIsTouchDevice(false);
      }
    };

    const onTouchStart = () => {
      setIsTouchDevice(true);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
        navigator.userAgent
      );
      if (!mobileUa && !mq?.matches && e.key !== 'Unidentified') {
        setIsTouchDevice(false);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        setIsTouchDevice(true);
      } else if (e.pointerType === 'mouse') {
        const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
          navigator.userAgent
        );
        if (!mobileUa && !mq?.matches) {
          setIsTouchDevice(false);
        }
      }
    };

    mq?.addEventListener('change', onMediaOrResize);
    window.addEventListener('resize', onMediaOrResize);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown);

    return () => {
      mq?.removeEventListener('change', onMediaOrResize);
      window.removeEventListener('resize', onMediaOrResize);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return { isTouchDevice };
}
