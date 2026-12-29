/* Obrázek s výsledky do chatu: 1080 × 1350, s dlouhými jmény vyšší, nahoře vítězové, dole pořadí. Kreslí se přímo v prohlížeči. */
window.obrazekVysledku = async function (data) {
  'use strict';
  const { name, about, winners, tables, note } = data;
  const W = 1080, P = 64;
  let H = 1350;
  const INK = '#0c3b2c', GREEN = '#0f4a37', PINK = '#ffb5d3', MILK = '#fffaf5', SOFT = '#44665a';
  const HEAD = { hrac: MILK, hraten: '#ffd3e2', kreten: '#ff8dba' };
  const cats = tables.map((t) => t.cat).filter(Boolean);
  const pics = {};
  const load = (n) => new Promise((ok) => { const i = new Image(); i.onload = () => { pics[n] = i; ok(); }; i.onerror = ok; i.src = `img/${n}.webp`; });
  const sample = 'ŽČŘažčř 0';
  await Promise.all([load('vitez'), ...cats.flatMap((c) => [load('poz-' + c), load(c), load('hlava-' + c)]),
    ...['40px "Saja Blok"', '500 40px Figtree', '700 40px Figtree'].map((f) => document.fonts.load(f, sample).catch(() => {}))]);

  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const blok = (s) => `${s}px "Saja Blok", Figtree, sans-serif`;
  const text = (s, w = 500) => `${w} ${s}px Figtree, Arial, sans-serif`;
  const wide = (s, font) => { x.font = font; return x.measureText(s).width; };
  const put = (s, left, base, font, color, align = 'left') => { x.font = font; x.fillStyle = color; x.textAlign = align; x.fillText(s, left, base); };
  const box = (l, t, w, h, r) => { x.beginPath(); x.roundRect(l, t, w, h, r); };
  /* Láme jen v mezerách, nedělitelné nechává být. */
  const wrap = (s, max, font) => {
    const out = [];
    for (const w of s.split(' ')) { const last = out[out.length - 1]; if (last !== undefined && wide(last + ' ' + w, font) <= max) out[out.length - 1] = last + ' ' + w; else out.push(w); }
    return out;
  };
  /* Největší stupeň, při kterém se text vejde na šířku i do počtu řádků. */
  const fit = (s, max, font, from, to, lines) => {
    for (let z = from; ; z -= 2) { const l = wrap(s, max, font(z)); if (z <= to || (l.length <= lines && l.every((y) => wide(y, font(z)) <= max))) return { z, l }; }
  };

  /* dole: pořadí na zelené */
  const FOOT = 92, GAP = 24;
  const cols = cats.length || 1;
  const cw = (W - 2 * P - GAP * (cols - 1)) / cols;
  const pad = cols === 3 ? 22 : 30;
  const lists = tables.map((t) => t.rows.map((r) => {
    if (!cats.length) return { r, rows: [fit(r.names.join(' a\u00a0'), W - 2 * P - 72 - (r.points ? 190 : 0), (z) => text(z, 700), 38, 22, 1)], h: 72 };
    const rows = r.names.map((n) => fit(n, cw - 2 * pad - 54, (z) => text(z, 600), 30, 21, 2));
    return { r, rows, h: rows.reduce((n, y) => n + y.l.length * y.z * 1.22, 0) + 24 };
  }));
  const listH = Math.max(0, ...lists.map((l) => l.reduce((n, y) => n + y.h, 0)));
  const cardH = cats.length ? 150 + 16 + listH + 14 : listH;
  /* nahoře: název, kdy se hrálo, vítězové a kresba s pohárem */
  const top = fit(name.toUpperCase().replace(/(^| )(\S) /g, '$1$2\u00a0'), W - 2 * P, blok, 60, 34, 2);
  const when = wrap(about, W - 2 * P, text(29));
  const from = P + top.l.length * top.z + 14 + when.length * 38 + 26;
  const pic = pics.vitez;
  const ratio = pic ? pic.width / pic.height : 0;
  const head = cats.length ? 116 : 0;
  const block = (size, max) => {
    const set = winners.map((w) => ({ l: wrap(w.text.toUpperCase(), max, blok(size)), s: w.label.flatMap((s) => wrap(s, max, text(27))) }));
    return { set, tall: set.reduce((n, w) => n + w.l.length * size * 1.05 + 10 + w.s.length * 34, 0) + (set.length - 1) * 34, fits: set.every((w) => w.l.every((l) => wide(l, blok(size)) <= max)) };
  };
  const side = (ph) => W - P - ph * ratio - 34 - 24 - head;
  /* Když se vítězové nevejdou ani malým písmem, obrázek se natáhne. */
  H = Math.max(H, Math.ceil(from + block(44, side(520)).tall + 60 + 48 + cardH + FOOT));
  const split = H - FOOT - cardH - 48;
  cv.height = H;
  x.fillStyle = PINK; x.fillRect(0, 0, W, H);
  x.fillStyle = GREEN; x.fillRect(0, split, W, H - split);

  let y = P;
  top.l.forEach((l) => { y += top.z; put(l, P, y - top.z * 0.12, blok(top.z), INK); });
  y += 14;
  when.forEach((l) => { y += 38; put(l, P, y - 6, text(29), INK); });
  const ph = Math.min(split - from, 640);
  const pw = ph * ratio;
  if (pic) x.drawImage(pic, W - pw - 34, split - ph, pw, ph);

  const room = split - from - 44;
  let size = 112, set;
  for (; ; size -= 2) {
    const b = block(size, side(ph));
    set = b.set;
    if (size <= 30 || (b.tall <= room && b.fits)) { y = from + Math.max(0, (room - b.tall) / 2); break; }
  }
  set.forEach((w, i) => {
    const face = pics['hlava-' + winners[i].cat];
    const h = w.l.length * size * 1.05 + 10 + w.s.length * 34;
    if (face) x.drawImage(face, P - 8, y + h / 2 - 50, 100, 100);
    w.l.forEach((l) => { y += size * 1.05; put(l, P + head, y - size * 0.16, blok(size), INK); });
    y += 10;
    w.s.forEach((l) => { y += 34; put(l, P + head, y - 8, text(27), INK); });
    y += 34;
  });

  const place = (r, cx, cy, dark) => {
    if (r.rank === 1) { x.beginPath(); x.arc(cx, cy, 21, 0, 7); x.fillStyle = dark ? PINK : INK; x.fill(); }
    put(String(r.rank), cx, cy + 9, text(26, r.rank === 1 ? 700 : 500), r.rank === 1 ? (dark ? INK : MILK) : dark ? MILK : SOFT, 'center');
  };
  tables.forEach((t, i) => {
    const l = P + i * (cw + GAP);
    let at = split + 48;
    if (t.cat) {
      x.save();
      box(l, at, cw, cardH, 30); x.clip();
      x.fillStyle = MILK; x.fillRect(l, at, cw, cardH);
      x.beginPath(); x.rect(l, at, cw, 150); x.clip();
      x.fillStyle = HEAD[t.cat]; x.fillRect(l, at, cw, 150);
      const bg = pics['poz-' + t.cat];
      if (bg) { const k = Math.max(cw / bg.width, 150 / bg.height); x.drawImage(bg, l + (cw - bg.width * k) / 2, at + (150 - bg.height * k) * 0.3, bg.width * k, bg.height * k); }
      const who = pics[t.cat];
      if (who) { const w = cols === 3 ? 138 : 170; x.drawImage(who, l + cw - w - 8, at + 8, w, w * who.height / who.width); }
      put(t.label.toUpperCase(), l + pad, at + 128, blok(cols === 3 ? 30 : 38), INK);
      x.restore();
      at += 166;
    }
    lists[i].forEach(({ r, rows, h }) => {
      const dark = !t.cat;
      const inner = rows.reduce((n, q) => n + q.l.length * q.z * 1.22, 0);
      place(r, l + (dark ? 21 : pad + 19), at + h / 2, dark);
      let b = at + (h - inner) / 2;
      rows.forEach((q) => q.l.forEach((s) => { b += q.z * 1.22; put(s, l + (dark ? 72 : pad + 54), b - q.z * 0.3, text(q.z, dark ? (r.rank === 1 ? 700 : 500) : r.rank === 1 ? 700 : 500), dark ? MILK : INK); }));
      if (dark && r.points) put(r.points, W - P, at + h / 2 + 10, text(30), MILK, 'right');
      at += h;
    });
  });

  /* podpis */
  const f = H - 44;
  x.beginPath(); x.arc(P + 17, f - 8, 17, 0, 7); x.fillStyle = MILK; x.fill();
  x.save(); x.translate(P + 17 - 19.4, f - 8 - 19.4); x.scale(1.2125, 1.2125); x.strokeStyle = GREEN; x.lineWidth = 2.2; x.stroke(new Path2D('M7.2 6.2c4 5.5 4 14.1 0 19.6M24.8 6.2c-4 5.5-4 14.1 0 19.6')); x.restore();
  put('SÁJŮV TENIS', P + 48, f + 2, blok(26), MILK);
  if (note) put(note, W - P, f + 1, text(25), MILK, 'right');
  return cv;
};
