// Daomy Gasy - service worker: lets the game open without a connection once it
// has been loaded. Network first: when online, the newest version is always used.
const FITAHIRIZANA = 'daomy-gasy-v4';
const RAKITRA = ['./', 'index.html', 'index.js', 'index.wasm', 'rtc.js', 'fanombohana.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(FITAHIRIZANA).then((c) => c.addAll(RAKITRA)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== FITAHIRIZANA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((valiny) => {
        const kopia = valiny.clone();
        caches.open(FITAHIRIZANA).then((c) => c.put(e.request, kopia));
        return valiny;
      })
      .catch(() => caches.match(e.request)));
});
