// Minimal PWA Service Worker so Chrome displays the native "Install RITMON" app prompt with logo
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // Network-first passthrough (always serves latest game assets & live API)
});
