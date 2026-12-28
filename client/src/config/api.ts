/**
 * Production, Android (Capacitor) & local API / Socket.IO endpoint resolver.
 * - Locally (`npm run dev` on port 5173): VITE_API_URL is empty -> uses Vite proxy to http://localhost:4000.
 * - On Vercel: set VITE_API_URL="https://your-ritmon-server.onrender.com" in Vercel Environment Variables.
 * - In Android APK/AAB (Capacitor): runs on https://localhost or capacitor://localhost -> uses VITE_API_URL
 *   (or falls back to the deployed Render backend URL).
 */
const rawBase = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
const isCapacitorNative =
  typeof window !== 'undefined' &&
  (window.location.protocol === 'capacitor:' ||
    (window.location.hostname === 'localhost' && window.location.port === ''));

const resolvedBase = rawBase.trim() || (isCapacitorNative ? 'https://ritmon-server.onrender.com' : '');

export const API_BASE = resolvedBase.replace(/\/+$/, '');

export function apiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${cleanPath}`;
}

export const SOCKET_URL = API_BASE || '/';
