/* Společné pro oba obrázky: načtení kreseb a psaní na plátno. */
window.obrazekKresby = function () {
  'use strict';
  const pics = {};
  const load = (n) => new Promise((ok) => { const i = new Image(); i.onload = () => { pics[n] = i; ok(); }; i.onerror = ok; i.src = `img/${n}.${n.startsWith('logo') ? 'svg' : 'webp'}`; });
  return { pics, load };
};
window.obrazekPismo = () => Promise.all(['40px "Saja Blok"', '500 40px Figtree', '700 40px Figtree'].map((f) => document.fonts.load(f, 'ŽČŘažčř 0').catch(() => {})));
window.obrazekNastroje = function (x) {
  'use strict';
  const INK = '#0c3b2c';
  const blok = (s) => `${s}px "Saja Blok", Figtree, sans-serif`;
  const text = (s, w = 500) => `${w} ${s}px Figtree, Arial, sans-serif`;
  const wide = (s, font, gap = 0) => { x.font = font; return x.measureText(s).width + s.length * gap; };
  const put = (s, left, base, font, color, align = 'left') => { x.font = font; x.fillStyle = color; x.textAlign = align; x.fillText(s, left, base); };
  /* Stejná nálepka jako nadpisy na webu: stín, tmavá linka a bílá výplň. Písmena po jednom, prostrkání canvasu neumí všechny prohlížeče. */
  const sticker = (s, left, base, size) => {
    x.font = blok(size); x.textAlign = 'left'; x.lineJoin = 'round'; x.lineWidth = size * 0.125; x.strokeStyle = INK;
    const at = [...s].map((c, i, all) => [c, left + x.measureText(all.slice(0, i + 1).join('')).width - x.measureText(c).width + i * size * 0.04]);
    const each = (fn, dx, dy) => at.forEach(([c, l]) => x[fn](c, l + dx, base + dy));
    x.fillStyle = INK; each('strokeText', size * 0.065, size * 0.08); each('fillText', size * 0.065, size * 0.08);
    each('strokeText', 0, 0); x.fillStyle = '#fff'; each('fillText', 0, 0);
  };
  const box = (l, t, w, h, r) => { x.beginPath(); x.roundRect(l, t, w, h, r); };
  /* Láme jen v mezerách, nedělitelné nechává být. */
  const wrap = (s, max, font, gap = 0) => {
    const out = [];
    for (const w of s.split(' ')) { const last = out[out.length - 1]; if (last !== undefined && wide(last + ' ' + w, font, gap) <= max) out[out.length - 1] = last + ' ' + w; else out.push(w); }
    return out;
  };
  /* Největší stupeň, při kterém se text vejde na šířku i do počtu řádků. */
  const fit = (s, max, font, from, to, lines) => {
    for (let z = from; ; z -= 2) { const l = wrap(s, max, font(z)); if (z <= to || (l.length <= lines && l.every((y) => wide(y, font(z)) <= max))) return { z, l }; }
  };
  return { blok, text, wide, put, sticker, box, wrap, fit };
};

/* Obrázek s výsledky do chatu: 1080 × 1350, s dlouhými jmény vyšší, nahoře vítězové, dole pořadí. Kreslí se přímo v prohlížeči. */
window.obrazekVysledku = async function (data) {
  'use strict';
  const { name, about, winners, tables, note } = data;
  const W = 1080, P = 64;
  let H = 1350;
  const INK = '#0c3b2c', GREEN = '#0f4a37', PINK = '#ffb5d3', MILK = '#fffaf5', SOFT = '#44665a';
  const HEAD = { hrac: '#a9d8bd', hraten: '#ffd3e2', kreten: '#ff8dba' };
  const cats = tables.map((t) => t.cat).filter(Boolean);
  const { pics, load } = window.obrazekKresby();
  const sample = 'ŽČŘažčř 0';
  await Promise.all([load('vitez'), load('logo-samolepka'), ...cats.flatMap((c) => [load('poz-' + c), load(c), load('hlava-' + c)]),
    ...['40px "Saja Blok"', '500 40px Figtree', '700 40px Figtree'].map((f) => document.fonts.load(f, sample).catch(() => {}))]);

  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const { blok, text, wide, put, sticker, box, wrap, fit } = window.obrazekNastroje(x);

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
    const set = winners.map((w) => ({ l: wrap(w.text.toUpperCase(), max - size * 0.16, blok(size), size * 0.04), s: w.label.flatMap((s) => wrap(s, max, text(27))) }));
    return { set, tall: set.reduce((n, w) => n + w.l.length * size * 1.12 + 10 + w.s.length * 34, 0) + (set.length - 1) * 34, fits: set.every((w) => w.l.every((l) => wide(l, blok(size), size * 0.04) <= max - size * 0.16)) };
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
    const h = w.l.length * size * 1.12 + 10 + w.s.length * 34;
    if (face) x.drawImage(face, P - 8, y + h / 2 - 50, 100, 100);
    w.l.forEach((l) => { y += size * 1.12; sticker(l, P + head, y - size * 0.18, size); });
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
      sticker(t.label.toUpperCase(), l + pad, at + 126, cols === 3 ? 31 : 40);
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
  const sign = pics['logo-samolepka'];
  if (sign) x.drawImage(sign, P - 6, f - 38, 68, 68 * sign.height / sign.width);
  put('DVOJCHYBA', P + 74, f + 2, blok(28), MILK);
  if (note) put(note, W - P, f + 1, text(25), MILK, 'right');
  return cv;
};

/* Pozvánka do chatu: 1080 × 1350. Název jako nálepka, kresba podle ročního období a dole na zelené kdy a kde. */
window.obrazekPozvanky = async function (data) {
  'use strict';
  const { name, when, from, where, season } = data;
  const W = 1080, H = 1350, P = 64;
  const GREEN = '#0f4a37', PINK = '#ffb5d3', MILK = '#fffaf5';
  const { pics, load } = window.obrazekKresby();
  const air = season === 'zima' ? ['vlocka'] : season === 'podzim' ? ['list-1', 'list-2'] : [];
  const body = 'uvod-' + (season === 'podzim' ? 'jaro' : season);
  const hero = [body, 'uvod-carky', 'uvod-raketa', 'uvod-micek'];
  await Promise.all([window.obrazekPismo(), ...[...air, ...hero, 'logo-samolepka'].map(load)]);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const { blok, text, put, sticker, wrap, fit } = window.obrazekNastroje(x);
  const glue = (s) => s.replace(/(^| )(\S{1,2}) /g, '$1$2\u00a0');

  const day = fit(when.toUpperCase(), W - 2 * P, blok, 82, 40, 2);
  const more = [from, where].filter(Boolean).join(', ');
  const place = more ? fit(glue(more), W - 2 * P, (z) => text(z, 600), 44, 28, 2) : { z: 0, l: [] };
  const band = 52 + day.l.length * day.z * 1.1 + (more ? 16 + place.l.length * place.z * 1.35 : 0) + 34 + 74 + 40;
  const split = H - band;
  x.fillStyle = PINK; x.fillRect(0, 0, W, H);

  /* šířka nálepky počítá i s prostrkáním a linkou */
  const big = fit(glue(name.toUpperCase()), (W - 2 * P) / 1.07, blok, 176, 52, 3);
  const step = big.z * 1.1;
  const under = P + big.l.length * step + 10;
  [[4, 30, 92], [88, 26, 74], [16, 58, 66], [92, 62, 88], [6, 78, 70], [80, 88, 58], [70, 4, 60]].forEach(([l, t, w], i) => {
    const im = air.length ? pics[air[i % air.length]] : null;
    if (!im) return;
    const z = season === 'podzim' ? w * 1.3 : w;
    x.save(); x.translate(W * l / 100, under + (split - under) * t / 100); x.rotate((i * 47 % 90 - 45) * Math.PI / 180); x.drawImage(im, -z / 2, -z * im.height / im.width / 2, z, z * im.height / im.width); x.restore();
  });
  const h = Math.min(split - under + (season === 'zima' ? 4 : 36), 900), k = pics[body] ? pics[body].width / pics[body].height : 1;
  hero.forEach((n) => { if (pics[n]) x.drawImage(pics[n], (W - h * k) / 2, split - h, h * k, h); });
  x.fillStyle = GREEN; x.fillRect(0, split, W, band);
  big.l.forEach((l, i) => sticker(l, P, P + (i + 1) * step - big.z * 0.2, big.z));

  let y = split + 52;
  day.l.forEach((l) => { y += day.z * 1.1; put(l, P, y - day.z * 0.22, blok(day.z), MILK); });
  y += 16;
  place.l.forEach((l) => { y += place.z * 1.35; put(l, P, y - place.z * 0.35, text(place.z, 600), MILK); });
  const f = H - 44, sign = pics['logo-samolepka'];
  if (sign) x.drawImage(sign, P - 6, f - 38, 68, 68 * sign.height / sign.width);
  put('DVOJCHYBA', P + 74, f + 2, blok(28), MILK);
  return cv;
};
