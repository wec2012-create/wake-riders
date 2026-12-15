// Wake Riders offline support.
// The game page is fetched fresh when online, so updates arrive by themselves,
// and the saved copy is used when the phone is offline.
// Libraries and fonts come from the saved copy first and are refreshed in the background.
const CACHE = 'wake-riders-v1';
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const LIBS = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function pageFromNetwork(req) {
  // no-cache: always ask the site whether the page changed, so nobody is stuck on an old version
  const net = fetch(req.url, { cache: 'no-cache' }).then(res => {
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); }
    return res;
  });
  return new Promise(resolve => {
    let done = false;
    const finish = r => { if (!done) { done = true; clearTimeout(timer); resolve(r); } };
    // On a slow connection, use the saved copy after 4 seconds (the fresh one is still saved for next time).
    const timer = setTimeout(() => caches.match('./index.html').then(r => { if (r) finish(r); }), 4000);
    net.then(finish).catch(() => finish(caches.match('./index.html').then(r => r || net)));
  });
}

function savedFirst(req) {
  return caches.match(req).then(hit => {
    const net = fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => hit);
    return hit || net;
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate' || (url.origin === location.origin && url.pathname.endsWith('/index.html'))) {
    e.respondWith(pageFromNetwork(req));
    return;
  }
  if (url.pathname.endsWith('/version.json')) return; // the update check must never come from a saved copy
  // Same-site files (icons, manifest) and known libraries are cached.
  // Anything else, such as the online-play matchmaking service, goes straight to the network.
  if (url.origin === location.origin || LIBS.includes(url.hostname)) e.respondWith(savedFirst(req));
});
