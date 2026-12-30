/* Web se otevře i bez signálu: všechny soubory se uloží najednou a otevírají se z mobilu.
   Po každé změně souborů spusť `node test/otisk.js`. Přepíše OTISK, a podle něj si mobily stáhnou novou verzi. */
const OTISK = '2970750d9693';
const SOUBORY = [
  './', 'style.css', 'lista.js', 'config.js', 'logic.js', 'demo.js', 'obrazek.js', 'pohyb.js', 'vyber.js', 'app.js', 'manifest.webmanifest',
  'fonty/saja-blok.woff2', 'fonty/figtree.woff2', 'fonty/figtree-ext.woff2',
  'img/hlava-hrac.webp', 'img/hlava-hraten.webp', 'img/hlava-kreten.webp', 'img/hrac.webp',
  'img/hraten.webp', 'img/kreten-carky.webp', 'img/kreten-micek.webp', 'img/kreten-telo.webp',
  'img/kreten.webp', 'img/list-1.webp', 'img/list-2.webp', 'img/micek.webp',
  'img/nohy.webp', 'img/poz-hrac.webp', 'img/poz-kurt.webp', 'img/kouka-hrac.webp', 'img/kouka-hraten.webp', 'img/kouka-kreten.webp', 'img/prsty.webp', 'img/poz-hraten.webp', 'img/poz-kreten.webp',
  'img/sit.webp', 'img/stupne.webp', 'img/trojice.webp', 'img/uvod-carky.webp',
  'img/uvod-jaro.webp', 'img/uvod-leto.webp', 'img/uvod-micek.webp', 'img/uvod-raketa.webp',
  'img/uvod-zima.webp', 'img/vitez.webp', 'img/vlocka.webp', 'img/pohar-kreten.webp', 'img/zidle.webp',
  'img/karta-dvojice-jaro.webp', 'img/karta-dvojice-leto.webp', 'img/karta-dvojice-podzim.webp', 'img/karta-dvojice-zima.webp', 'img/karta-hrac-jaro.webp',
  'img/karta-hrac-leto.webp', 'img/karta-hrac-podzim.webp', 'img/karta-hrac-zima.webp', 'img/karta-hraten-jaro.webp', 'img/karta-hraten-leto.webp',
  'img/karta-hraten-podzim.webp', 'img/karta-hraten-zima.webp', 'img/karta-kreten-jaro.webp', 'img/karta-kreten-leto.webp', 'img/karta-kreten-podzim.webp',
  'img/karta-kreten-zima.webp', 'img/karta-poz-jaro.webp', 'img/karta-poz-leto.webp', 'img/karta-poz-podzim.webp', 'img/karta-poz-zima.webp',
  'img/karta-vitez-jaro.webp', 'img/karta-vitez-leto.webp', 'img/karta-vitez-podzim.webp', 'img/karta-vitez-zima.webp',
  'samolepky/hrac.png', 'samolepky/hraten.png', 'samolepky/kreten.png', 'samolepky/out.png', 'samolepky/roku.png', 'samolepky/pivo.png', 'samolepky/vitez.png', 'samolepky/logo.png', 'samolepky/trojice.png',
  'img/logo.svg', 'img/logo-maly.svg', 'img/favicon.svg', 'img/favicon-32.png', 'img/favicon-96.png', 'img/logo-samolepka.svg', 'img/ikona-180.png', 'img/ikona-192.png',
];
const CACHE = 'saja-tenis-' + OTISK;
const url = (s) => new URL(s, self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SOUBORY.map((s) => new Request(url(s), { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith('saja-tenis-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Databáze a všechno mimo seznam jde rovnou na síť. Merch taky, na uložení do mobilu je moc velký. */
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const page = e.request.mode === 'navigate';
  const want = e.request.url.split(/[?#]/)[0];
  if (!SOUBORY.some((s) => url(s) === want) && !(page && want === url('index.html'))) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(page ? url('./') : want)).then((r) => r || fetch(e.request)));
});
