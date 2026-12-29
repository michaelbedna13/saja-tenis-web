/* Vlastní rozbalovací seznam místo systémového. Hodnotu dál drží <select>, tlačítko nad ním jen otevírá seznam. */
window.Vyber = (function () {
  'use strict';
  const CHECK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 10.500 4.200 4.200L16 6"/></svg>';
  let now = null; /* { id, btn, layer, list, at, since, typed } */
  const select = () => document.getElementById(now.id);
  const items = () => [...now.list.children];

  function place() {
    const b = document.getElementById(now.id + '-b');
    if (!b) return close();
    const r = b.getBoundingClientRect();
    const st = now.list.style;
    st.maxHeight = 'none';
    st.minWidth = Math.max(r.width, 220) + 'px';
    const h = now.list.offsetHeight, w = now.list.offsetWidth;
    const under = innerHeight - r.bottom - 20, over = r.top - 20;
    const up = under < Math.min(h, 280) && over > under;
    st.maxHeight = Math.min(h, up ? over : under, 460) + 'px';
    st.left = Math.max(12, Math.min(r.left, innerWidth - w - 12)) + 'px';
    st.top = up ? 'auto' : r.bottom + 8 + 'px';
    st.bottom = up ? innerHeight - r.top + 8 + 'px' : 'auto';
    now.list.classList.toggle('up', up);
  }
  function mark(i, scroll = true) {
    const all = items();
    now.at = Math.max(0, Math.min(all.length - 1, i));
    all.forEach((o, k) => o.classList.toggle('on', k === now.at));
    const o = all[now.at], l = now.list;
    l.setAttribute('aria-activedescendant', o.id);
    if (!scroll) return;
    if (o.offsetTop < l.scrollTop + 8) l.scrollTop = o.offsetTop - 8;
    else if (o.offsetTop + o.offsetHeight > l.scrollTop + l.clientHeight - 8) l.scrollTop = o.offsetTop + o.offsetHeight - l.clientHeight + 8;
  }
  function open(btn) {
    close();
    const id = btn.id.slice(0, -2);
    const s = document.getElementById(id);
    const layer = document.createElement('div');
    layer.className = 'pick-l';
    const list = layer.appendChild(document.createElement('ul'));
    list.id = id + '-l';
    list.tabIndex = -1;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', s.getAttribute('aria-label'));
    [...s.options].forEach((o, i) => {
      const li = list.appendChild(document.createElement('li'));
      li.id = `${id}-o${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', i === s.selectedIndex);
      const cat = o.dataset.cat;
      if (cat) { li.className = 'k'; li.innerHTML = `<img src="img/hlava-${cat}.webp" alt="">`; }
      li.appendChild(document.createElement('span')).textContent = o.textContent;
      li.insertAdjacentHTML('beforeend', CHECK);
    });
    /* v okně musí být seznam uvnitř, jinak by na něj nešlo klepnout */
    (btn.closest('dialog') || document.body).append(layer);
    now = { id, layer, list, at: 0, since: performance.now(), typed: '', when: 0 };
    btn.setAttribute('aria-expanded', 'true');
    list.focus({ preventScroll: true });
    place();
    mark(s.selectedIndex);
    layer.addEventListener('click', (e) => {
      const li = e.target.closest('li');
      if (li) choose(items().indexOf(li)); else if (e.target === layer) close(true);
    });
    layer.addEventListener('pointermove', (e) => { const li = e.pointerType === 'mouse' && e.target.closest('li'); if (li) mark(items().indexOf(li), false); });
    list.addEventListener('keydown', keys);
  }
  function close(focus) {
    if (!now) return;
    const { id, layer } = now;
    now = null;
    layer.remove();
    const b = document.getElementById(id + '-b');
    if (b) { b.setAttribute('aria-expanded', 'false'); if (focus) b.focus({ preventScroll: true }); }
  }
  function choose(i) {
    const s = select();
    const b = s && document.getElementById(s.id + '-b');
    close(true);
    if (!s || i < 0 || i === s.selectedIndex) return;
    s.selectedIndex = i;
    b.textContent = s.options[i].textContent;
    s.dispatchEvent(new Event('change', { bubbles: true }));
  }
  const plain = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function keys(e) {
    const k = e.key;
    const to = { ArrowDown: now.at + 1, ArrowUp: now.at - 1, Home: 0, End: 1e6, PageDown: now.at + 6, PageUp: now.at - 6 }[k];
    if (k === 'Tab') { close(true); return; }
    if (to !== undefined) mark(to);
    else if (k === 'Enter' || (k === ' ' && !now.typed)) choose(now.at);
    else if (k === 'Escape') close(true);
    else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const t = performance.now();
      now.typed = (t - now.when > 700 ? '' : now.typed) + plain(k);
      now.when = t;
      const i = items().findIndex((o) => plain(o.textContent).startsWith(now.typed));
      if (i >= 0) mark(i);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  document.addEventListener('click', (e) => { const b = e.target.closest('.pick-b'); if (b) open(b); });
  document.addEventListener('keydown', (e) => {
    const b = /^Arrow(Up|Down)$/.test(e.key) && e.target.closest && e.target.closest('.pick-b');
    if (b) { e.preventDefault(); open(b); }
  });
  /* Těsně po otevření se stránka může pohnout sama, třeba když se schová klávesnice. Později posun seznam zavře. */
  document.addEventListener('scroll', (e) => {
    if (!now || e.target === now.list) return;
    if (performance.now() - now.since < 600) place(); else close();
  }, true);
  window.addEventListener('resize', () => { if (now) place(); });
  window.addEventListener('hashchange', () => close());

  /* opts: [hodnota, text už ošetřený pro HTML, kategorie] */
  function html(id, label, opts, cur, attr = '') {
    const on = opts.find((o) => String(o[0]) === String(cur)) || opts[0] || ['', ''];
    return `<span class="pick"><select id="${id}" ${attr} aria-label="${label}" aria-hidden="true" tabindex="-1">${opts.map((o) => `<option value="${o[0]}"${o[2] ? ` data-cat="${o[2]}"` : ''}${o === on ? ' selected' : ''}>${o[1]}</option>`).join('')}</select><button type="button" class="pick-b" id="${id}-b" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}-l" aria-label="${label}">${on[1]}</button></span>`;
  }
  return { html };
})();
