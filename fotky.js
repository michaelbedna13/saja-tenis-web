/* Fotky na kartách turnajů. V datech turnaje je jen { id, x, y }, samotná fotka leží v databázi zvlášť.
   Jednou stažená zůstane v mobilu, takže se nestahuje při každém otevření. Bez databáze je uložená jen v prohlížeči. */
window.Fotky = (function () {
  'use strict';
  const mem = new Map();
  const wait = new Map();
  const lost = new Set();
  /* jméno schválně nezačíná jako mezipaměť webu, tu sw.js při každé nové verzi maže */
  const shelf = () => ('caches' in window ? caches.open('tenis-fotky').catch(() => null) : Promise.resolve(null));
  const key = (id) => new URL('fotka/' + id, location.href.split('#')[0]).href;
  async function keep(id, data) {
    mem.set(id, data);
    lost.delete(id);
    try { const c = await shelf(); if (c) await c.put(key(id), new Response(data)); } catch { /* plný nebo zakázaný prostor: fotka se příště stáhne znovu */ }
  }
  async function find(id, load) {
    try {
      const c = await shelf();
      const hit = c && await c.match(key(id));
      if (hit) { const d = await hit.text(); mem.set(id, d); return d; }
    } catch { /* bez mezipaměti */ }
    const d = load ? await load(id) : null;
    if (d) await keep(id, d); else lost.add(id);
    return d;
  }
  return {
    /* co je hned po ruce, jinak null */
    now: (id) => mem.get(id) || null,
    lost: (id) => lost.has(id),
    get(id, load) {
      if (!wait.has(id)) wait.set(id, find(id, load).finally(() => wait.delete(id)));
      return wait.get(id);
    },
    keep,
    /* Zmenší fotku na velikost karty. Tím z ní zmizí i místo a čas pořízení, které do ní mobil zapsal. */
    async shrink(file) {
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        for (const [side, q] of [[900, 0.76], [800, 0.66], [640, 0.56]]) {
          const k = Math.min(1, side / Math.min(img.naturalWidth, img.naturalHeight), 1500 / Math.max(img.naturalWidth, img.naturalHeight));
          const cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(img.naturalWidth * k));
          cv.height = Math.max(1, Math.round(img.naturalHeight * k));
          const g = cv.getContext('2d');
          g.fillStyle = '#fff';
          g.fillRect(0, 0, cv.width, cv.height);
          g.drawImage(img, 0, 0, cv.width, cv.height);
          const d = cv.toDataURL('image/jpeg', q);
          if (d.length < 600000 && d.length > 100) return d;
        }
        throw new Error('velikost');
      } finally { URL.revokeObjectURL(url); }
    },
  };
})();
