// Service worker: instalacija aplikacije, rad bez mreže (zadnja viđena verzija) i push obavijesti.
var CACHE = 'smjene-v2';
self.addEventListener('install', function (e) { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (r) {
    var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); return r;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});
// Push obavijest: prikaže se i kad je aplikacija zatvorena, a mobitel zaključan.
self.addEventListener('push', function (e) {
  var d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) {}
  var n = d.notification || {}, x = d.data || {};
  e.waitUntil(self.registration.showNotification(n.title || x.title || 'DV Sovice – smjene', { body: n.body || x.body || '', icon: 'sovica-192.png', badge: 'sovica-192.png' }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) if ('focus' in cs[i]) return cs[i].focus();
    return self.clients.openWindow('./');
  }));
});
