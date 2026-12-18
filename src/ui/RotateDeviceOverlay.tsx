import { useEffect, useState } from 'react';
import { COPY } from './translations';

// Dear Diana is landscape-first (Diablo framing + two-thumb controls).
// Native builds lock orientation (see capacitor.config.ts); on the web
// the manifest requests landscape and this overlay covers portrait
// phones/tablets until the device is rotated. Desktop windows are left
// alone — a narrow browser window is not a phone held upright.
const PORTRAIT_PHONE_QUERY = '(orientation: portrait) and (max-width: 900px)';

function isPortraitPhone(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(PORTRAIT_PHONE_QUERY).matches;
}

export function RotateDeviceOverlay({
  enabled = true,
  onPlayLandscape,
  onPlayPortrait,
}: {
  enabled?: boolean;
  onPlayLandscape?: () => void;
  onPlayPortrait?: () => void;
}) {
  const [visible, setVisible] = useState<boolean>(isPortraitPhone);

  useEffect(() => {
    const mediaQuery = window.matchMedia(PORTRAIT_PHONE_QUERY);
    const updateVisibility = (): void => setVisible(mediaQuery.matches);
    updateVisibility();
    mediaQuery.addEventListener('change', updateVisibility);
    window.addEventListener('resize', updateVisibility);
    window.addEventListener('orientationchange', updateVisibility);
    return () => {
      mediaQuery.removeEventListener('change', updateVisibility);
      window.removeEventListener('resize', updateVisibility);
      window.removeEventListener('orientationchange', updateVisibility);
    };
  }, []);

  if (!enabled || !visible) {
    return null;
  }

  // iOS Safari ignores fullscreen + orientation lock, so the button
  // must never depend on them: first rotate the stage with CSS and
  // dismiss this overlay (onPlayLandscape), then try the native
  // lock in the background for browsers that support it (Android
  // Chrome). If the native lock succeeds the phone physically
  // rotates and the CSS rotation drops away via its media query.
  function handleLockLandscape(): void {
    onPlayLandscape?.();
    void (async (): Promise<void> => {
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        // Fullscreen denied (iframe / iOS): CSS rotation already applied.
      }
      try {
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (orientationType: string) => Promise<void>;
        };
        await orientation.lock?.('landscape');
      } catch {
        // Lock unsupported: CSS rotation is the fallback.
      }
    })();
  }

  return (
    <div
      role="alertdialog"
      aria-label={COPY.rotateTitle}
      className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#07100b]/96 px-8 text-center backdrop-blur-sm"
    >
      <svg
        width="72"
        height="72"
        viewBox="0 0 72 72"
        fill="none"
        aria-hidden="true"
        className="rotate-device-icon text-emerald-300"
      >
        <rect x="24" y="8" width="24" height="48" rx="5" stroke="currentColor" strokeWidth="3" />
        <line x1="31" y1="49" x2="41" y2="49" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <path
          d="M14 22a26 26 0 0 1 12-10"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path d="M26 4v9h-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <h1 className="mt-5 text-2xl font-black tracking-wide text-stone-100">{COPY.rotateTitle}</h1>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-stone-300">{COPY.rotateBody}</p>
      <p className="mt-1 max-w-xs text-sm leading-relaxed text-emerald-200/90">{COPY.rotateBodyVi}</p>
      <button
        type="button"
        onClick={handleLockLandscape}
        className="mt-6 rounded-full border border-emerald-400/50 bg-emerald-900/80 px-5 py-2.5 text-sm font-black tracking-wide text-emerald-50 active:bg-emerald-800"
      >
        {COPY.rotateButton}
      </button>
      <p className="mt-3 max-w-xs text-xs leading-relaxed text-stone-400">{COPY.rotateHint}</p>
      <button
        type="button"
        onClick={() => onPlayPortrait?.()}
        className="mt-4 rounded-full border border-stone-500/40 px-5 py-2 text-sm font-bold tracking-wide text-stone-200 active:bg-stone-800"
      >
        {COPY.rotatePortraitButton}
      </button>
    </div>
  );
}
