/* QR kód jako SVG, bez knihovny a bez internetu. Umí text do 200 znaků, na adresu turnaje to bohatě stačí.
   Postup podle normy ISO/IEC 18004: bajtový režim, verze 1 až 9, nejvyšší oprava chyb, která se do verze vejde. */
window.qrKod = (function () {
  'use strict';
  const ECC = [[7, 10, 15, 20, 26, 18, 20, 24, 30], [10, 16, 26, 18, 24, 16, 18, 22, 22], [13, 22, 18, 26, 18, 24, 18, 22, 20], [17, 28, 22, 16, 22, 28, 26, 26, 24]];
  const BLOCKS = [[1, 1, 1, 1, 1, 2, 2, 2, 2], [1, 1, 1, 2, 2, 4, 4, 4, 5], [1, 1, 2, 2, 4, 4, 6, 6, 8], [1, 1, 2, 4, 4, 4, 5, 6, 8]];
  const LEVEL = [1, 0, 3, 2]; /* značka úrovně L, M, Q, H ve formátu */
  const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
    (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
  const spots = (v) => {
    if (v === 1) return [];
    const n = Math.floor(v / 7) + 2;
    const step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
    return [6, ...Array.from({ length: n - 1 }, (_, i) => v * 4 + 10 - step * (n - 2 - i))];
  };
  const raw = (v) => {
    let r = (16 * v + 128) * v + 64;
    if (v > 1) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v > 6) r -= 36; }
    return Math.floor(r / 8);
  };
  const room = (v, e) => raw(v) - ECC[e][v - 1] * BLOCKS[e][v - 1];
  const mul = (a, b) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((b >>> i) & 1) * a; } return z; };
  function remainder(data, degree) {
    const div = new Array(degree).fill(0);
    div[degree - 1] = 1;
    for (let i = 0, root = 1; i < degree; i++, root = mul(root, 2)) for (let j = 0; j < degree; j++) { div[j] = mul(div[j], root); if (j + 1 < degree) div[j] ^= div[j + 1]; }
    const out = new Array(degree).fill(0);
    data.forEach((b) => { const f = b ^ out.shift(); out.push(0); div.forEach((c, i) => { out[i] ^= mul(c, f); }); });
    return out;
  }
  function words(bytes, v, e) {
    const cap = room(v, e);
    const bits = [];
    const put = (n, len) => { for (let i = len - 1; i >= 0; i--) bits.push((n >>> i) & 1); };
    put(4, 4);
    put(bytes.length, 8);
    bytes.forEach((b) => put(b, 8));
    put(0, Math.min(4, cap * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 0xec; data.length < cap; p ^= 0xec ^ 0x11) data.push(p);
    const n = BLOCKS[e][v - 1];
    const len = ECC[e][v - 1];
    const short = n - raw(v) % n;
    const size = Math.floor(raw(v) / n) - len;
    const parts = [];
    for (let i = 0, k = 0; i < n; i++) { const d = data.slice(k, k += size + (i < short ? 0 : 1)); parts.push([d, remainder(d, len)]); }
    const out = [];
    for (let i = 0; i <= size; i++) parts.forEach(([d]) => { if (i < d.length) out.push(d[i]); });
    for (let i = 0; i < len; i++) parts.forEach(([, c]) => out.push(c[i]));
    return out;
  }
  function draw(v, e, code) {
    const n = v * 4 + 17;
    const m = Array.from({ length: n }, () => new Array(n).fill(0));
    const fix = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (x, y, d) => { m[y][x] = d ? 1 : 0; fix[y][x] = true; };
    for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(([cx, cy]) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); const x = cx + dx; const y = cy + dy; if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4); } });
    const at = spots(v);
    at.forEach((x, i) => at.forEach((y, j) => { if ((!i && !j) || (!i && j === at.length - 1) || (!j && i === at.length - 1)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
    const format = (mask) => {
      const d = LEVEL[e] << 3 | mask;
      let r = d;
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = (d << 10 | r) ^ 0x5412;
      const bit = (i) => (b >>> i) & 1;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
      set(8, n - 8, 1);
    };
    format(0);
    if (v > 6) {
      let r = v;
      for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
      const b = v << 12 | r;
      for (let i = 0; i < 18; i++) { const x = n - 11 + i % 3; const y = Math.floor(i / 3); set(x, y, (b >>> i) & 1); set(y, x, (b >>> i) & 1); }
    }
    let k = 0;
    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = (right + 1) & 2 ? i : n - 1 - i;
        if (!fix[y][x]) { m[y][x] = k < code.length * 8 ? (code[k >>> 3] >>> (7 - (k & 7))) & 1 : 0; k++; }
      }
    }
    const flip = (mask) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fix[y][x] && MASKS[mask](x, y) === 0) m[y][x] ^= 1; };
    /* z osmi masek vyhraje ta, ve které je nejmíň stejných ploch, takže se kód nejlíp čte */
    const cost = () => {
      let c = 0;
      const lines = m.map((r) => r.join('')).concat(m.map((_, x) => m.map((r) => r[x]).join('')));
      lines.forEach((s) => { (s.match(/0{5,}|1{5,}/g) || []).forEach((q) => { c += q.length - 2; }); for (let i = 0; i + 11 <= n; i++) { const q = s.slice(i, i + 11); if (q === '10111010000' || q === '00001011101') c += 40; } });
      for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) c += 3;
      const dark = m.flat().reduce((a, b) => a + b, 0) / (n * n);
      return c + Math.floor(Math.abs(dark - 0.5) * 20) * 10;
    };
    let best = 0;
    let low = Infinity;
    for (let i = 0; i < 8; i++) { flip(i); format(i); const c = cost(); if (c < low) { low = c; best = i; } flip(i); }
    flip(best);
    format(best);
    return m;
  }
  /* Vrátí SVG bez okraje, nebo '' když je text moc dlouhý. Bílé místo kolem musí nechat stránka. */
  return function (text) {
    const bytes = [...new TextEncoder().encode(text)];
    const v = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((x) => room(x, 0) * 8 >= 12 + bytes.length * 8);
    if (!v) return '';
    const e = [3, 2, 1, 0].find((x) => room(v, x) * 8 >= 12 + bytes.length * 8);
    const m = draw(v, e, words(bytes, v, e));
    return `<svg viewBox="0 0 ${m.length} ${m.length}" shape-rendering="crispEdges" aria-hidden="true"><path d="${m.map((r, y) => r.map((d, x) => (d ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('')}"/></svg>`;
  };
})();
