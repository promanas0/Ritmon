/**
 * Production & local API / Socket.IO endpoint resolver.
 * - Locally (`npm run dev`): VITE_API_URL is empty -> uses Vite proxy to http://localhost:4000.
 * - On Vercel: set VITE_API_URL="https://your-ritmon-server.onrender.com" in Vercel Environment Variables.
 */
const rawBase = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export const API_BASE = rawBase.trim().replace(/\/+$/, '');

export function apiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${cleanPath}`;
}

export const SOCKET_URL = API_BASE || '/';
