const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { root, files, hash, now } = require('./otisk.js');

test('otisk v sw.js sedí se soubory', () => assert.equal(now, hash, 'spusť node test/otisk.js'));

test('bez signálu nechybí žádný soubor', () => {
  const inImg = fs.readdirSync(path.join(root, 'img')).filter((f) => /\.(webp|svg)$/.test(f)).map((f) => 'img/' + f);
  const inFont = fs.readdirSync(path.join(root, 'fonty')).filter((f) => f.endsWith('.woff2')).map((f) => 'fonty/' + f);
  const js = [...String(fs.readFileSync(path.join(root, 'index.html'))).matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  [...inImg, ...inFont, ...js, 'style.css', 'manifest.webmanifest'].forEach((f) => assert.ok(files.includes(f), f + ' není v seznamu v sw.js'));
});
