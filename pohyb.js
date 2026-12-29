/* Hravé pohyby: losování, odpal na úvodu, reakce postav a oslava na konci.
   Všechno je navíc: kdo má v zařízení animace vypnuté, vidí rovnou hotový stav. */
window.Pohyb = (function () {
  'use strict';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const OUT = 'cubic-bezier(.23, 1, .32, 1)';
  const MOVE = 'cubic-bezier(.77, 0, .175, 1)';
  const FALL = 'cubic-bezier(.55, .05, .85, .5)';
  const off = () => calm.matches || document.hidden || !document.body.animate;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const y = (n) => ({ transform: `translateY(${n}%)` });

  /* Jedna postava dělá naráz jen jednu věc. */
  function play(el, ms, fn) {
    if (!el || off() || el.dataset.busy) return;
    el.dataset.busy = 1;
    fn();
    setTimeout(() => { delete el.dataset.busy; }, ms);
  }

  /* Úvod: napřáhne, odpálí a míček se po chvíli snese zpátky. */
  function odpal(el) {
    play(el, 2100, () => {
      const q = (n) => el.querySelector('.' + n);
      q('raketa').animate([{ transform: 'none', easing: MOVE }, { transform: 'rotate(-17deg)', offset: 0.36, easing: 'cubic-bezier(.4, 0, .9, .6)' }, { transform: 'rotate(13deg)', offset: 0.54, easing: OUT }, { transform: 'none' }], 1000);
      q('telo').animate([{ transform: 'none', easing: MOVE }, { transform: 'rotate(.9deg)', offset: 0.36 }, { transform: 'rotate(-1deg)', offset: 0.54, easing: OUT }, { transform: 'none' }], 1000);
      q('micek').animate([{ transform: 'none', offset: 0 }, { transform: 'none', offset: 0.22, easing: 'cubic-bezier(.1, .6, .5, 1)' }, { transform: 'translate(-3%, -112%)', offset: 0.55, easing: FALL }, { transform: 'translateY(2%)', offset: 0.8, easing: 'ease-out' }, { transform: 'translateY(-7%)', offset: 0.89, easing: 'ease-in' }, { transform: 'none' }], 2050);
      q('carky').animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.22 }, { opacity: 0, offset: 0.27 }, { opacity: 0, offset: 0.92 }, { opacity: 1 }], 2050);
    });
  }

  /* Karty: Kreténovi spadne míček na hlavu, Hratén kroutí hlavou nad tím, co minul, Hráč se protáhne. */
  function reakce(el, c) {
    if (c === 'kreten') return play(el, 1500, () => {
      const [body, line, ball] = el.children;
      ball.animate([{ transform: 'none', easing: OUT }, { transform: 'translateY(-34%)', offset: 0.34, easing: FALL }, { transform: 'translateY(4%)', offset: 0.6, easing: OUT }, { transform: 'translateY(-9%)', offset: 0.78, easing: FALL }, { transform: 'none' }], 1250);
      body.animate([{ transform: 'none', offset: 0.58 }, { transform: 'scale(1.03, .955)', offset: 0.65, easing: OUT }, { transform: 'none' }], 1250);
      line.animate([{ opacity: 1 }, { opacity: 0, offset: 0.08 }, { opacity: 0, offset: 0.58 }, { opacity: 1, offset: 0.62 }, { opacity: 1 }], 1250);
    });
    if (c === 'hraten') return play(el, 1300, () => el.animate([0, -2.4, 2.2, -1.8, 1.2, 0].map((d) => ({ transform: `rotate(${d}deg)`, easing: 'ease-in-out' })), 1200));
    return play(el, 1100, () => el.animate([{ transform: 'none', easing: MOVE }, { transform: 'scale(1.03, .96)', offset: 0.25, easing: OUT }, { transform: 'translateY(-7%) rotate(-3deg)', offset: 0.55, easing: FALL }, { transform: 'scale(1.02, .975)', offset: 0.82, easing: OUT }, { transform: 'none' }], 950));
  }

  /* Po zápisu výsledku vyskočí postava zpoza karty. */
  function vyskok(card, c) {
    if (off()) return;
    const box = card.appendChild(document.createElement('span'));
    box.className = 'peek';
    box.innerHTML = `<img src="img/${c || 'hrac'}.webp" alt="">`;
    box.firstChild.animate([{ ...y(105), easing: OUT }, { ...y(4), offset: 0.22, easing: FALL }, { ...y(38), offset: 0.4, easing: OUT }, { ...y(0), offset: 0.58, easing: FALL }, { ...y(30), offset: 0.76, easing: 'ease-in' }, y(105)], { duration: 1500, fill: 'forwards' }).finished.then(() => box.remove(), () => box.remove());
  }

  /* Konec turnaje: pohár vyjede nahoru a vysypou se míčky. */
  function pohar(el) { play(el, 900, () => el.firstElementChild.animate([{ transform: 'none', easing: MOVE }, { ...y(7), offset: 0.25, easing: OUT }, { ...y(-2), offset: 0.6, easing: 'ease-in-out' }, { transform: 'none' }], 850)); }
  let rain = null;
  function oslava(el) {
    if (off() || rain) return;
    if (el) el.firstElementChild.animate([y(70), y(0)], { duration: 900, easing: OUT });
    const cv = rain = document.body.appendChild(document.createElement('canvas'));
    cv.className = 'rain';
    cv.setAttribute('aria-hidden', 'true');
    const end = () => { cv.remove(); if (rain === cv) rain = null; };
    const k = Math.min(devicePixelRatio || 1, 2);
    const W = innerWidth, H = innerHeight;
    cv.width = W * k; cv.height = H * k;
    const x = cv.getContext('2d');
    const img = new Image();
    img.onerror = end;
    img.onload = () => {
      const balls = Array.from({ length: W < 760 ? 34 : 60 }, () => {
        const r = rnd(13, W < 760 ? 25 : 36);
        return { r, x: rnd(r, W - r), y: -r - rnd(0, H * 0.9), vx: rnd(-90, 90), vy: rnd(0, 260), a: rnd(0, 6.3), jump: rnd(0.5, 0.68) };
      });
      const start = performance.now();
      let last = start;
      const step = (now) => {
        if (rain !== cv) return;
        const dt = Math.min(0.033, (now - last) / 1000);
        last = now;
        const open = now - start > 2300;
        x.setTransform(k, 0, 0, k, 0, 0);
        x.clearRect(0, 0, W, H);
        let left = 0;
        for (const b of balls) {
          b.vy += 1900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.vx / b.r * dt;
          if (!open && b.y > H - b.r) { b.y = H - b.r; b.vy *= -b.jump; }
          if (b.x < b.r || b.x > W - b.r) { b.vx *= -0.8; b.x = Math.max(b.r, Math.min(W - b.r, b.x)); }
          if (b.y < H + b.r) left++;
          x.save(); x.translate(b.x, b.y); x.rotate(b.a); x.drawImage(img, -b.r, -b.r, b.r * 2, b.r * 2); x.restore();
        }
        if (left && now - start < 6000) requestAnimationFrame(step); else end();
      };
      requestAnimationFrame(step);
    };
    img.src = 'img/micek.webp';
  }
  const uklid = () => { if (rain) { rain.remove(); rain = null; } };

  /* Losování: jména se promíchají a dopadnou na kurty. Klepnutí nebo klávesa ho přeskočí. */
  function losuj({ title, courts, rest }) {
    if (off() || !courts.length) return Promise.resolve();
    document.querySelectorAll('.los').forEach((o) => o.remove());
    const box = document.createElement('div');
    box.className = 'los';
    box.setAttribute('aria-hidden', 'true');
    const put = (tag, cls, text, to) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; to.append(n); return n; };
    const inner = put('div', 'los-in', '', box);
    const head = put('p', 'los-h', 'Losuje se', inner);
    const grid = put('div', 'los-g', '', inner);
    grid.style.setProperty('--c', Math.min(4, courts.length));
    grid.style.setProperty('--m', courts.length > 3 ? 2 : 1);
    const names = [];
    courts.forEach((c) => {
      const card = put('div', 'los-c' + (c.cat ? ' k-' + c.cat : ''), '', grid);
      const top = put('p', '', '', card);
      put('b', '', c.label, top);
      if (c.catName) put('span', '', c.catName, top);
      [c.a, c.b].forEach((s) => { const side = put('div', '', '', card); s.forEach((n) => names.push(put('strong', '', n, side))); });
    });
    const pool = put('div', 'los-r', '', inner);
    const others = rest.map((n) => put('strong', '', n, pool));
    put('p', 'los-s', 'Klepnutím přeskočíš', box);
    document.body.append(box);
    const k = Math.min(1, (box.clientHeight - 96) / inner.offsetHeight);
    if (k < 1) inner.style.transform = `scale(${k})`;

    const MIX = 850, STEP = Math.min(110, 620 / names.length), LAND = 420;
    const cx = innerWidth / 2, cy = innerHeight / 2 + 20;
    const spread = [Math.min(innerWidth * 0.34, 300), Math.min(innerHeight * 0.2, 170)];
    const mix = (el, start, last) => {
      const r = el.getBoundingClientRect();
      const at = () => `translate(${(cx + rnd(-spread[0], spread[0]) - r.left - r.width / 2) / k}px, ${(cy + rnd(-spread[1], spread[1]) - r.top - r.height / 2) / k}px) rotate(${rnd(-14, 14)}deg)`;
      const all = start + LAND;
      const steps = [0, 0.25, 0.5, 0.75, 1].map((q) => ({ transform: at(), offset: q * MIX / all, easing: MOVE }));
      if (start > MIX) steps.push({ transform: at(), offset: start / all, easing: last ? FALL : OUT }); else steps[4].easing = last ? FALL : OUT;
      return el.animate([...steps, { transform: last || 'none', offset: 1 }], { duration: all, fill: 'both' });
    };
    names.forEach((n, i) => mix(n, MIX + i * STEP));
    others.forEach((n) => mix(n, MIX + rnd(0, 300), `translate(${rnd(-80, 80)}px, ${innerHeight / k}px) rotate(${rnd(-50, 50)}deg)`));
    const total = MIX + (names.length - 1) * STEP + LAND;

    return new Promise((ok) => {
      let gone = false;
      const close = (fast) => {
        if (gone) return;
        gone = true;
        clearTimeout(t1); clearTimeout(t2);
        document.removeEventListener('keydown', key, true);
        const done = () => { box.remove(); ok(); };
        box.style.pointerEvents = 'none';
        (fast ? box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }) : box.animate([{ transform: 'none' }, { transform: 'translateY(-100%)' }], { duration: 420, easing: MOVE, fill: 'forwards' })).finished.then(done, done);
      };
      const key = (e) => { if (e.repeat || !/^(Escape|Enter| )$/.test(e.key)) return; e.preventDefault(); e.stopPropagation(); close(true); };
      const t1 = setTimeout(() => { head.textContent = title; head.animate([{ transform: 'scale(.94)' }, { transform: 'none' }], { duration: 260, easing: OUT }); }, total - 120);
      const t2 = setTimeout(close, total + 700);
      box.addEventListener('click', () => close(true));
      document.addEventListener('keydown', key, true);
    });
  }

  /* Občas se někdo na obrazovce pohne sám: první krátce po otevření stránky, další vždy po delší pauze. */
  const kind = (el) => (el.closest('[class*="k-"]')?.className.match(/k-(hrac|hraten|kreten)/) || [])[1];
  const seen = (el) => { const r = el.getBoundingClientRect(); return r.width && r.top > 0 && r.bottom < innerHeight + 40; };
  let timer;
  function zij(first) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!off() && !document.querySelector('dialog[open], .los')) {
        const hero = document.querySelector('.kresba.uvod');
        const list = [...document.querySelectorAll('.hot .sketch')].filter(seen);
        if (first && hero && seen(hero)) odpal(hero);
        else if (list.length) { const el = (first && list.find((x) => kind(x) === 'kreten')) || list[Math.floor(Math.random() * list.length)]; reakce(el, kind(el)); }
      }
      zij(false);
    }, first ? 900 : rnd(9000, 15000));
  }
  document.addEventListener('click', (e) => {
    const el = e.target.closest('.kresba');
    if (el) (el.classList.contains('uvod') ? odpal : pohar)(el);
  });

  /* Logo: po zapsaném výsledku cvakne zuby, občas mrkne. */
  const logo = document.querySelector('.logo svg');
  function cvak() {
    if (off() || !logo || logo.dataset.busy) return;
    logo.dataset.busy = 1;
    const jaw = logo.parentNode.insertBefore(logo.cloneNode(true), logo.nextSibling);
    jaw.setAttribute('class', 'celist');
    logo.style.clipPath = 'inset(0 0 42% 0)';
    jaw.style.clipPath = 'inset(58% 0 0 0)';
    const end = () => { jaw.remove(); logo.style.clipPath = ''; delete logo.dataset.busy; };
    jaw.animate([{ ...y(0), easing: OUT }, { ...y(20), offset: 0.3, easing: FALL }, { ...y(0), offset: 0.48, easing: OUT }, { ...y(13), offset: 0.7, easing: FALL }, y(0)], { duration: 620 }).finished.then(end, end);
  }
  setTimeout(function mrk() {
    if (!off() && logo && !logo.dataset.busy) logo.querySelector('.oci').animate([{ transform: 'none' }, { transform: 'scaleY(.12)', offset: 0.45 }, { transform: 'none' }], { duration: 190, easing: 'ease-in-out' });
    setTimeout(mrk, rnd(25000, 45000));
  }, 6000);

  /* Nohy dopadnou na žebříček, jen poprvé po otevření webu. */
  let landed = !window.IntersectionObserver;
  let eye = null;
  function dopad(box) {
    if (eye) { eye.disconnect(); eye = null; }
    if (!box || landed || calm.matches || !box.animate) return;
    const legs = box.querySelector('.legs img');
    legs.style.visibility = 'hidden';
    eye = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      eye.disconnect();
      landed = true;
      legs.style.visibility = '';
      if (off()) return;
      legs.animate([{ transform: 'translateY(-102%)', easing: FALL }, { transform: 'none', offset: 0.36, easing: OUT }, { transform: 'scale(1.05, .93)', offset: 0.5, easing: 'ease-in-out' }, { transform: 'none' }], 900);
      box.querySelector('.card').animate([{ transform: 'none', offset: 0 }, { transform: 'none', offset: 0.36, easing: OUT }, { transform: 'translateY(7px) scale(1.004, .984)', offset: 0.5, easing: 'ease-in-out' }, { transform: 'translateY(-2px)', offset: 0.78, easing: 'ease-in-out' }, { transform: 'none' }], 900);
      const c = box.querySelector('.champ');
      c.animate([{ transform: 'none', offset: 0 }, { transform: 'none', offset: 0.4, easing: OUT }, { transform: 'translateY(-16px)', offset: 0.62, easing: FALL }, { transform: 'none' }], 900);
    }, { rootMargin: '0px 0px -38% 0px' });
    eye.observe(box.querySelector('.card'));
  }

  return { losuj, oslava, vyskok, zij, uklid, cvak, dopad };
})();
