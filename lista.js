/* Společné pro web i stránku s merchem: lišta, která se po posunutí zmenší, skleněné menu na mobilu a zákaz přibližování. */
(function () {
  'use strict';
  const top = document.querySelector('.top');
  const small = () => top.classList.toggle('small', scrollY > 28);
  addEventListener('scroll', small, { passive: true });
  small();
  /* zrušený přechod mezi stránkami není chyba */
  ['pageswap', 'pagereveal'].forEach((n) => addEventListener(n, (e) => { if (e.viewTransition) ['ready', 'finished', 'updateCallbackDone'].forEach((k) => e.viewTransition[k] && e.viewTransition[k].catch(() => {})); }));
  /* iPhone zákaz přibližování v hlavičce stránky nebere, proto se gesto zastaví tady */
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  /* Lom světla na okraji skleněné lišty. SVG filtr na pozadí umí jen Chromium, jinde zůstává rozostření z CSS. */
  if (navigator.userAgentData && window.ResizeObserver) {
    const bar = document.querySelector('nav');
    const box = document.body.appendChild(document.createElement('div'));
    box.className = 'vh';
    box.setAttribute('aria-hidden', 'true');
    new ResizeObserver(() => {
      const w = Math.round(bar.offsetWidth), h = Math.round(bar.offsetHeight);
      if (!w || getComputedStyle(bar).position !== 'fixed') return;
      const map = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><linearGradient id="x"><stop stop-color="red"/><stop offset="1" stop-color="#000"/></linearGradient><linearGradient id="y" x2="0" y2="1"><stop stop-color="#00f"/><stop offset="1" stop-color="#000"/></linearGradient><rect width="${w}" height="${h}" fill="url(#x)"/><rect width="${w}" height="${h}" fill="url(#y)" style="mix-blend-mode:screen"/><rect x="9" y="9" width="${w - 18}" height="${h - 18}" rx="${h / 2 - 9}" fill="#808080" style="filter:blur(6px)"/></svg>`;
      box.innerHTML = `<svg width="0" height="0"><filter id="lom" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="data:image/svg+xml,${encodeURIComponent(map)}" width="${w}" height="${h}" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="44" xChannelSelector="R" yChannelSelector="B"/></filter></svg>`;
      document.documentElement.classList.add('lom');
    }).observe(bar);
  }
})();
