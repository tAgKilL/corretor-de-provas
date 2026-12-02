const VERSAO = 'corretor-1.0.0';
const ARQUIVOS = ['./', 'index.html', 'estilo.css', 'manifest.webmanifest', 'js/app.js', 'js/visao.js', 'js/nota.js', 'vendor/jsQR.js', 'icones/192.png', 'icones/512.png', 'icones/180.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('corretor-') && k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
