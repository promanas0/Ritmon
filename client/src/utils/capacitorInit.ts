import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar } from '@capacitor/status-bar';

let initialized = false;

/**
 * Configures native Android fullscreen immersive mode & safe hardware back-button handling
 * when running inside the Capacitor APK / Play Store AAB. Zero-op on web browsers!
 */
export function initCapacitorNative(): void {
  if (initialized || !Capacitor.isNativePlatform()) return;
  initialized = true;

  // Hide Android status bar for true full-screen RPG gaming!
  StatusBar.hide().catch(() => {});

  // Prevent accidental instant app exit on Android hardware Back press
  let lastBackAt = 0;
  CapApp.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) {
      window.history.back();
      return;
    }
    const now = Date.now();
    if (now - lastBackAt < 1800) {
      CapApp.exitApp().catch(() => {});
    } else {
      lastBackAt = now;
    }
  }).catch(() => {});
}
