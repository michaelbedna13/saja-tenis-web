/* Lišta, která se po posunutí zmenší, skleněné menu na mobilu a zákaz přibližování. */
(function () {
  'use strict';
  const top = document.querySelector('.top');
  const small = () => top.classList.toggle('small', scrollY > 28);
  addEventListener('scroll', small, { passive: true });
  small();
  /* iPhone zákaz přibližování v hlavičce stránky nebere, proto se gesto zastaví tady */
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  /* Míček na mobilu: `p` je 0 pro švy a 1 pro křížek, `r` je otočení. Hýbe se jen, dokud nedojede k cíli. */
  const root = document.documentElement;
  const mic = document.querySelector('.mic');
  const nav = document.getElementById('menu');
  const ball = mic.querySelector('svg');
  const seams = mic.querySelectorAll('.sev');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const FROM = [[15, 9, 28, 30, 15, 51], [45, 9, 32, 30, 45, 51]];
  const TO = [[19, 19, 30, 30, 41, 41], [41, 19, 30, 30, 19, 41]];
  const REST = 32; /* s pootočenými švy vypadá jako tenisák, rovně spíš jako baseball */
  let open = false;
  let p = 0;
  let r = REST;
  let goal = 0;
  let run = 0;
  let last = 0;
  const paint = () => {
    seams.forEach((s, i) => { const v = FROM[i].map((a, k) => (a + (TO[i][k] - a) * p).toFixed(2)); s.setAttribute('d', `M${v[0]} ${v[1]}Q${v[2]} ${v[3]} ${v[4]} ${v[5]}`); });
    ball.style.transform = `rotate(${r.toFixed(1)}deg)`;
  };
  const step = (now) => {
    const k = 1 - Math.exp(-Math.min(40, now - last) / 75);
    last = now;
    p += ((open ? 1 : 0) - p) * k;
    r += (goal - r) * k;
    if (Math.abs((open ? 1 : 0) - p) < 0.004 && Math.abs(goal - r) < 0.2) { p = open ? 1 : 0; r = goal; run = 0; } else run = requestAnimationFrame(step);
    paint();
  };
  const go = () => { if (calm.matches) { p = open ? 1 : 0; r = open ? 0 : REST; paint(); } else if (!run) { last = performance.now(); run = requestAnimationFrame(step); } };
  const roll = () => { if (!open && mic.offsetWidth) { goal = REST + scrollY * 0.35; go(); } };
  const tint = document.querySelector('meta[name=theme-color]');
  const pink = tint && tint.content;
  const place = () => { root.style.setProperty('--vis', innerHeight + 'px'); root.style.setProperty('--od', scrollY + 'px'); };
  function toggle(on) {
    if (on === open) return;
    open = on;
    if (on) place();
    if (tint) tint.content = on ? '#0f4a37' : pink;
    root.classList.toggle('menu', on);
    mic.setAttribute('aria-expanded', on);
    document.querySelectorAll('main, .foot, .logo').forEach((e) => { e.inert = on; });
    goal = on ? Math.round(r / 180) * 180 + 180 : REST + scrollY * 0.35;
    if (!calm.matches) ball.animate([{ translate: '0 0' }, { translate: '0 -9px', offset: 0.35 }, { translate: '0 0' }], { duration: 300, easing: 'ease-out' });
    go();
  }
  mic.addEventListener('click', () => toggle(!open));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) toggle(false); });
  addEventListener('hashchange', () => toggle(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { toggle(false); mic.focus(); } });
  matchMedia('(min-width: 761px)').addEventListener('change', () => toggle(false));
  addEventListener('resize', () => { if (open) place(); });
  addEventListener('scroll', roll, { passive: true });
  paint();
  roll();
  /* při otevření webu míček jednou dopadne na místo */
  if (!calm.matches && mic.offsetWidth) ball.animate([{ translate: '0 -90px', easing: 'cubic-bezier(.5, 0, .9, .6)' }, { translate: '0 0', offset: 0.42, easing: 'cubic-bezier(.1, .5, .5, 1)' }, { translate: '0 -22px', offset: 0.64, easing: 'cubic-bezier(.5, 0, .9, .6)' }, { translate: '0 0', offset: 0.84, easing: 'cubic-bezier(.1, .5, .5, 1)' }, { translate: '0 -5px', offset: 0.92 }, { translate: '0 0' }], { duration: 850, delay: 250, fill: 'backwards' });

  /* Když se přepínač nahoře přilepí k okraji, uhne míčku. */
  const stick = () => { const bar = document.querySelector('.split > .wrap, .merch .filtr'); root.classList.toggle('drzi', !!bar && bar.getBoundingClientRect().top <= 1); };
  addEventListener('scroll', stick, { passive: true });
})();
