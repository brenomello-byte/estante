// Service worker mínimo: permite instalar a estante na tela inicial (tela cheia).
// Não guarda nada em cache; tudo vem sempre da internet, então atualizações chegam na hora.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function () {});
