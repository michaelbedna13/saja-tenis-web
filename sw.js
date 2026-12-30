/* Web se otevře i bez signálu: všechny soubory se uloží najednou a otevírají se z mobilu.
   Po každé změně souborů spusť `node test/otisk.js`. Přepíše OTISK, a podle něj si mobily stáhnou novou verzi. */
const OTISK = 'bc2745e88b40';
const SOUBORY = [
  './', 'style.css', 'lista.js', 'config.js', 'logic.js', 'demo.js', 'obrazek.js', 'pohyb.js', 'vyber.js', 'app.js', 'manifest.webmanifest',
  'fonty/saja-blok.woff2', 'fonty/figtree.woff2', 'fonty/figtree-ext.woff2',
  'img/hlava-hrac.webp', 'img/hlava-hraten.webp', 'img/hlava-kreten.webp', 'img/hrac.webp',
  'img/hraten.webp', 'img/kreten-carky.webp', 'img/kreten-micek.webp', 'img/kreten-telo.webp',
  'img/kreten.webp', 'img/list-1.webp', 'img/list-2.webp', 'img/micek.webp',
  'img/nohy.webp', 'img/poz-hrac.webp', 'img/poz-hraten.webp', 'img/poz-kreten.webp',
  'img/sit.webp', 'img/stupne.webp', 'img/trojice.webp', 'img/uvod-carky.webp',
  'img/uvod-jaro.webp', 'img/uvod-leto.webp', 'img/uvod-micek.webp', 'img/uvod-raketa.webp',
  'img/uvod-zima.webp', 'img/vitez.webp', 'img/vlocka.webp', 'img/pohar-kreten.webp', 'img/zidle.webp',
  'img/logo.svg', 'img/logo-maly.svg', 'img/logo-samolepka.svg', 'img/ikona-180.png', 'img/ikona-192.png',
];
const CACHE = 'saja-tenis-' + OTISK;
const PRYC = '<!DOCTYPE html><html lang="cs"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Merch | Dvojchyba</title><link rel="stylesheet" href="../style.css"><main style="padding:20vh 24px"><h1>Bez signálu</h1><p class="lead" style="margin:16px 0 28px">Merch se načítá z internetu. Turnaje a výsledky fungují dál.</p><a class="btn" href="../">Zpátky na turnaje</a></main></html>';
const url = (s) => new URL(s, self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SOUBORY.map((s) => new Request(url(s), { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith('saja-tenis-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Databáze a všechno mimo seznam jde rovnou na síť. */
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const page = e.request.mode === 'navigate';
  const want = e.request.url.split(/[?#]/)[0];
  /* Merch je velký, do mobilu se neukládá. Bez signálu se místo něj ukáže cesta zpátky. */
  if (page && want.startsWith(url('merch/'))) { e.respondWith(fetch(e.request).catch(() => new Response(PRYC, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }))); return; }
  if (!SOUBORY.some((s) => url(s) === want) && !(page && want === url('index.html'))) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(page ? url('./') : want)).then((r) => r || fetch(e.request)));
});
