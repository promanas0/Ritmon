/**
 * Mobile Full-Screen + 16:9 Landscape Orientation Helper
 * Safely triggers browser Fullscreen API and locks landscape on Android/mobile browsers.
 */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}

export async function requestMobileFullscreenLandscape(): Promise<void> {
  try {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (!document.fullscreenElement) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      } else if (docEl.webkitRequestFullscreen) {
        docEl.webkitRequestFullscreen();
      }
    }
  } catch {
    // Some browsers require direct tap or disallow fullscreen (e.g. iOS Safari)
  }

  try {
    const ori = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
    if (ori?.lock) {
      await ori.lock('landscape');
    }
  } catch {
    // Orientation lock only succeeds while fullscreen on supported mobile browsers
  }
}

export async function toggleGameFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await requestMobileFullscreenLandscape();
    }
  } catch {
    // Ignore unsupported browser restrictions
  }
}
