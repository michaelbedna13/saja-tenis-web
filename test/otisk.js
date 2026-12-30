/* Otisk všech souborů, které si mobil ukládá. `node test/otisk.js` ho zapíše do sw.js, test hlídá, že sedí. */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f));
const sw = String(read('sw.js'));
const files = [...sw.match(/SOUBORY = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => (m[1] === './' ? 'index.html' : m[1]));
const h = createHash('sha256');
files.forEach((f) => h.update(f).update(read(f)));
const hash = h.digest('hex').slice(0, 12);
const now = sw.match(/OTISK = '([^']*)'/)[1];
module.exports = { root, files, hash, now };
/* `node --test` spouští i tenhle soubor, proto se beze změny nic nezapisuje: jiný test by mohl číst rozepsaný sw.js. */
if (require.main === module) { if (now !== hash) fs.writeFileSync(path.join(root, 'sw.js'), sw.replace(/OTISK = '[^']*'/, `OTISK = '${hash}'`)); console.log(hash); }
