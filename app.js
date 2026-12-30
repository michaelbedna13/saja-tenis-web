(function () {
  'use strict';
  const L = window.Tenis;
  const $ = (id) => document.getElementById(id);
  const app = $('app');
  const pick = window.Vyber.html;
  const dlg = $('dlg');
  const NB = '\u00a0';
  const MAX_PLAYERS = 20;
  const CATS = { hrac: 'Hráč', hraten: 'Hratén', kreten: 'Kretén' };
  const CAT_SETS = { 0: [], 2: ['hrac', 'kreten'], 3: ['hrac', 'hraten', 'kreten'] };

  /* ---------- úložiště ----------
     S config.js jsou data ve sdílené databázi: číst může každý, zapisuje jen přihlášený správce.
     Bez něj zůstává všechno v tomhle prohlížeči a správcem je každý. V ukázce se správce přepíná bez hesla. */
  const DEMO = document.documentElement.hasAttribute('data-demo');
  const DB = (!DEMO && window.TENIS_DB) || null;
  const KEY = DB ? 'saja-tenis-db' : 'saja-tenis';
  const TOKEN = 'saja-tenis-spravce';
  const local = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  };
  let token = DB && local.get(TOKEN);
  let demoAdmin = false;
  const isAdmin = () => (DB ? !!token : !DEMO || demoAdmin);
  const mostSets = (ms) => Math.max(1, ...ms.map((m) => (m.sets || []).length));
  const empty = () => ({ v: 1, players: [], tournaments: [] });

  /* Kurty podle kategorií platí, jen když má každý kurt kategorii a každá kategorie kurt. */
  const ownCourts = (t) => (Array.isArray(t.own) && t.cats && t.cats.length && t.own.length === t.courts && t.own.every((c) => t.cats.includes(c)) && t.cats.every((c) => t.own.includes(c)) ? t.own.slice() : null);

  /* Přísná kontrola tvaru: záloha i localStorage můžou být poškozené. Vrátí null, když nesedí. */
  function clean(s) {
    try {
      const str = (x, n = 80) => { if (typeof x !== 'string' || !x || x.length > n) throw 0; return x; };
      const num = (x, lo, hi) => { if (!Number.isInteger(x) || x < lo || x > hi) throw 0; return x; };
      const id = (x) => { if (!/^[\w-]{1,40}$/.test(x)) throw 0; return x; };
      const re = (x, r) => { if (!r.test(x)) throw 0; return x; };
      const players = s.players.map((p) => ({ id: id(p.id), name: str(p.name) }));
      const known = new Set(players.map((p) => p.id));
      const pid = (x) => { if (!known.has(x)) throw 0; return x; };
      return {
        v: 1, ...(s.demo ? { demo: true } : {}), players,
        tournaments: s.tournaments.map((t) => ({
          id: id(t.id), name: str(t.name), date: re(t.date, /^\d{4}-\d\d-\d\d$/),
          type: t.type === 'double' ? 'double' : 'single', format: t.format === 'count' ? 'count' : 'robin',
          pairs: t.type === 'double' && !!t.pairs, perPlayer: num(t.perPlayer, 1, 30), courts: num(t.courts, 1, 20), sets: num(t.sets || Math.min(3, mostSets(t.matches)), 1, 3), done: !!t.done,
          cats: (t.cats || []).filter((c) => CATS[c]), own: ownCourts(t), photo: t.photo ? { id: id(t.photo.id), x: num(t.photo.x, 0, 100), y: num(t.photo.y, 0, 100) } : null,
          players: t.players.map((p) => ({ id: pid(p.id), active: !!p.active, cat: CATS[p.cat] ? p.cat : null, mate: t.players.some((q) => q.id === p.mate) ? p.mate : null })),
          matches: t.matches.map((m) => ({
            id: id(m.id), slot: num(m.slot, 0, 9999), court: num(m.court, 0, 99), a: m.a.map(pid), b: m.b.map(pid),
            sets: m.sets ? m.sets.map(([x, y]) => [num(x, 0, 99), num(y, 0, 99)]) : null, ...(m.final ? { final: true } : {}),
          })),
        })),
      };
    } catch { return null; }
  }

  /* base a ver: poslední stav, který je v databázi. Co se od něj liší, čeká na odeslání. */
  let base = null;
  let ver = null;
  let state;
  if (DB) {
    const saved = local.get(KEY) || {};
    base = clean(saved.base);
    state = clean(saved.state);
    if (base && state && Number.isInteger(saved.ver)) ver = saved.ver;
    else state = empty();
  } else state = clean(local.get(KEY)) || (DEMO ? window.demoData() : empty());
  let draft = null;
  let view = { tab: 'rozpis', show: '', year: '', type: '', cat: '', sort: 'points' };
  let box = null;
  let undo = null;
  let back = '';

  /* ---------- pomůcky ---------- */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pl = (n, one, few, many) => n + NB + (n === 1 ? one : n > 1 && n < 5 ? few : many);
  const zap = (n) => pl(n, 'zápas', 'zápasy', 'zápasů');
  const hra = (n) => pl(n, 'hráč', 'hráči', 'hráčů');
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const date = (s) => s.split('-').reverse().map(Number).join('.' + NB);
  const kolo = (slot) => slot + 1 + '.' + NB + 'kolo';
  const kol = (n) => pl(n, 'kolo', 'kola', 'kol');
  const name = (id) => (state.players.find((p) => p.id === id) || { name: '?' }).name;
  /* Jméno do nadpisů: dlouhá slova dostanou menší stupeň, aby se nelámala uprostřed. */
  const nm = (id) => `<b${name(id).split(/\s+/).some((w) => w.length > 10) ? ' class="long"' : ''}>${esc(name(id))}</b>`;
  /* Ikony v jednom stylu: plné tvary, detaily proříznuté. */
  const ICON = {
    tisk: '<path d="M7 3h10v4H7zM4 8.500h16a2 2 0 0 1 2 2V17h-4v-3H6v3H2v-6.500a2 2 0 0 1 2-2ZM8 15.500h8V21H8z"/>',
    upravit: '<path d="m15.500 3.500 5 5L8.500 20.500 2.500 21.500l1-6zM14 5"/>',
    sipka: '<path d="M13 4.500 20.500 12 13 19.500l-2.800-2.800 2.700-2.700H3.500v-4h9.400L10.200 7.300z"/>',
    plus: '<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"/>',
    pohar: '<path d="M6.500 3h11v1.500H22c0 5-2 7.500-5.500 8-.8 1.700-1.800 2.600-3 3V18H17v3H7v-3h3.500v-2.500c-1.200-.4-2.200-1.300-3-3C4 12 2 9.500 2 4.500h4.500zm0 3.500H4.300c.3 1.700 1 2.900 2.500 3.500-.2-1.100-.3-2.200-.3-3.500Zm11 0c0 1.300-.1 2.400-.3 3.500 1.500-.6 2.200-1.800 2.500-3.500z"/>',
    vpred: '<path d="M2 4.500 11 12l-9 7.500zM11.500 4.500l7 6V4.500H22v15h-3.500v-6l-7 6z"/>',
    poradi: '<path d="M7 2 12.500 8H9v13H5V8H1.500zM17 22l-5.500-6H15V3h4v13h3.500z"/>',
    uchyt: '<path d="M3 7h18v3H3zM3 14h18v3H3z"/>',
    fotka: '<path d="M8.500 3.500h7L17 6h3a2 2 0 0 1 2 2v10.500a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8c0-1.100.9-2 2-2h3zM12 8.500a4.600 4.600 0 1 0 0 9.200 4.600 4.600 0 0 0 0-9.200Zm0 2.500a2.100 2.100 0 1 1 0 4.200 2.100 2.100 0 0 1 0-4.200Z" fill-rule="evenodd"/>',
    stahnout: '<path d="M10 3h4v7h5l-7 7-7-7h5zM3 18.500h18V22H3z"/>',
    nahrat: '<path d="M10 17h4v-7h5l-7-7-7 7h5zM3 18.500h18V22H3z"/>',
    sdilet: '<path d="M12 1.500 18.500 8.500H14v7.500h-4V8.500H5.500zM3 12.500h4V19h10v-6.500h4V22.500H3z"/>',
    kopirovat: '<path d="M8 2h12a2 2 0 0 1 2 2v12h-4V6H8zM4 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10c0-1.100.9-2 2-2Z"/>',
  };
  const ico = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
  /* Každá kategorie má svou postavu: Hráč raketu nese, Hratén míček mine a Kretén má raketu kolem krku. */
  const mark = (c) => `<img class="mark" src="img/hlava-${c}.webp" alt="" width="32" height="32">`;
  const sketch = (c) => `<img class="sketch" src="img/${c}.webp" alt="" loading="lazy">`;
  /* Na kartě zápasu je postava živá, Kreténův míček proto leží ve vlastní vrstvě. */
  const alive = (c) => `<span class="sketch">${(c === 'kreten' ? ['kreten-telo', 'kreten-carky', 'kreten-micek'] : [c]).map((n) => `<img src="img/${n}.webp" alt="">`).join('')}</span>`;
  /* Hráč na úvodu se obléká podle data turnaje: v zimě kulich a vločky, v létě brýle, na podzim kolem létá listí. */
  const STICKERS = [['hrac', 'Hráč s raketou'], ['hraten', 'Hratén se drbe ve vlasech'], ['kreten', 'Kretén s hlavou v raketě'], ['out', 'To je out!'], ['roku', 'Kretén roku'], ['pivo', 'Jdu jen na pivo'], ['vitez', 'Vítěz s pohárem'], ['logo', 'Obličej z loga'], ['trojice', 'Dvojchyba s celou trojicí']];
  const season = (d) => ['zima', 'jaro', 'leto', 'podzim'][Math.floor(Number(d.slice(5, 7)) % 12 / 3)];
  const AIR = [[4, 12, 7], [20, 30, 5], [34, 5, 6], [47, 24, 4.5], [88, 34, 6], [93, 8, 5], [12, 72, 5.5]];
  function artHome(d) {
    const s = season(d);
    const air = s === 'zima' ? ['vlocka'] : s === 'podzim' ? ['list-1', 'list-2'] : [];
    return `<div class="kresba uvod" aria-hidden="true">${air.length ? AIR.map(([l, t, w], i) => `<img class="air" src="img/${air[i % air.length]}.webp" alt="" style="left:${l}%;top:${t}%;width:${s === 'podzim' ? w * 1.4 : w}%;--r:${i * 47 % 90 - 45}deg;--d:${i * 0.18}s">`).join('') : ''}${[['telo', s === 'podzim' ? 'jaro' : s], ['carky', 'carky'], ['raketa', 'raketa'], ['micek', 'micek']].map(([c, n]) => `<img class="${c}" src="img/uvod-${n}.webp" alt="">`).join('')}</div>`;
  }
  /* Hlavička stránky na světlé ploše. */
  const top = (html, art) => `<div class="ti${art ? ' art ' + art : ''}"><div class="wrap">${html}${art ? `<img src="img/${art}.webp" alt="">` : ''}</div></div>`;
  const pct = (r) => (r.played ? Math.round(L.rate(r) * 100) + NB + '%' : '·');
  const signed = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '0');
  const catTag = (c) => (c ? `<span class="cat">${mark(c)}${CATS[c]}</span>` : '');
  /* id může být i pevná dvojice, viz L.teams */
  const team = (id) => id.split('|').map(nm).join(' a' + NB);
  const teamText = (id) => id.split('|').map(name).join(' a' + NB);
  const dvo = (n) => pl(n, 'dvojice', 'dvojice', 'dvojic');
  const find = (id) => state.tournaments.find((t) => t.id === id);
  const catOf = (t, id) => (t.cats.length ? (t.players.find((p) => p.id === id) || {}).cat : null);
  const same = (a, b) => a.trim().toLocaleLowerCase('cs') === b.trim().toLocaleLowerCase('cs');
  const slotsOf = (t) => t.matches.reduce((n, m) => Math.max(n, m.slot + 1), 0);
  const byDate = (a, b) => b.date.localeCompare(a.date) || (b.id > a.id ? 1 : -1);
  const go = (h) => { if (location.hash === '#' + h) render(); else location.hash = h; };

  let stored = true;
  let offline = false;
  let failed = false;
  const dirty = () => JSON.stringify(clean(state)) !== JSON.stringify(base);
  const cache = () => { stored = local.set(KEY, DB ? { ver, base, state } : state); };
  function persist() { cache(); status(); sync(); }
  function status() {
    const text = offline && ver !== null ? (dirty() ? 'Bez připojení. Změny zůstaly v' + NB + 'tomhle zařízení a odešlou se samy.' : 'Bez připojení. Vidíš poslední načtený stav.')
      : failed ? 'Změny se nepodařilo uložit do databáze. Stáhni si zálohu na stránce Správce.'
      : !stored && !DB ? 'Prohlížeč neukládá data. Po zavření stránky zmizí, stáhni si zálohu na stránce Správce.' : '';
    $('warn').hidden = !text;
    $('warn').textContent = text;
  }

  async function rpc(fn, body) {
    const r = await fetch(`${DB.url}/rest/v1/rpc/tenis_${fn}`, { method: 'POST', headers: { apikey: DB.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.status === 204 ? null : r.json();
  }
  /* Přijme stav z databáze a zachová v něm neodeslané změny. */
  function adopt(v, data) {
    const theirs = clean(data);
    if (!theirs) throw new Error('data');
    const before = JSON.stringify(clean(state));
    const first = ver === null;
    state = !first && dirty() ? L.merge(base, clean(state), theirs) : theirs;
    ver = v;
    base = clean(theirs); /* vlastní kopie, state se dál mění na místě */
    if (undo) { undo = null; $('toast').hidden = true; }
    if (dlg.open && box.kind === 'match') {
      const t = find(box.t.id);
      const m = t && (box.isNew ? box.m : t.matches.find((x) => x.id === box.m.id));
      if (m) Object.assign(box, { t, m }); else dlg.close();
    }
    const typing = $('cf') && ($('c-old').value || $('c-new').value || $('cf').contains(document.activeElement));
    if ((first || before !== JSON.stringify(clean(state))) && !$('lf') && !typing) render();
  }
  let busy = false;
  let next;
  async function sync() {
    if (!DB || busy) return;
    busy = true;
    clearTimeout(next);
    let again = false;
    try {
      if (token && ver !== null && dirty()) {
        const sent = clean(state);
        const x = await rpc('uloz', { p_token: token, p_verze: ver, p_data: sent });
        failed = x.duvod === 'data';
        if (x.ok) { ver = x.verze; base = sent; } else if (x.duvod === 'verze') adopt(x.verze, x.data);
        else if (x.duvod === 'prihlaseni') { setToken(null); render(); toast('Přihlášení vypršelo. Po novém přihlášení se změny odešlou.', false); }
        again = !failed && !!token && dirty();
      } else {
        const x = await rpc('nacti', { p_verze: ver });
        if (x.data) adopt(x.verze, x.data);
      }
      cache();
      offline = false;
    } catch { offline = true; if (ver === null) render(); }
    busy = false;
    status();
    next = setTimeout(poll, again ? 0 : offline ? 5000 : 20000);
  }
  const poll = () => { if (document.hidden && !(token && dirty())) next = setTimeout(poll, 20000); else sync(); };
  function setToken(t) { token = t; local.set(TOKEN, t); }
  /* Každá změna dat jde tudy, takže se dá vrátit. */
  function change(fn, msg) {
    if (!isAdmin()) return;
    const before = JSON.stringify(state);
    fn();
    persist();
    undo = before;
    render();
    if (msg) toast(msg);
  }
  let timer;
  function toast(msg, canUndo = true, stay = 7000) {
    $('toast').innerHTML = `<span>${esc(msg)}</span>${canUndo ? '<button class="link" data-do="undo">Vrátit</button>' : ''}`;
    $('toast').hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { $('toast').hidden = true; }, stay);
  }

  /* Dvouslovný název se láme po slovech: „Podzimní / kurt“. Jednopísmenná předložka drží u dalšího slova. */
  const lines = (text) => {
    const w = text.trim().replace(/(^|\s)(\p{L})\s+/gu, '$1$2' + NB).split(/[^\S\u00a0]+/);
    return w.length === 2 ? w.map(esc).join('<br>') : esc(text);
  };
  /* Hlavní nadpis. Delší názvy a dlouhá slova dostanou menší stupeň, aby se nelámaly uprostřed. */
  const title = (text, two) => {
    const word = Math.max(...text.split(/\s+/).map((w) => w.length));
    return `<h1 class="${word > 13 || text.length > 34 ? 'xs' : word > 9 || text.length > 20 ? 'sm' : ''}">${two ? lines(text) : esc(text)}</h1>`;
  };

  /* ---------- turnaje ---------- */
  function wonAs(t, c, w) {
    const many = w.length > 1;
    const who = L.fixed(t) ? (many ? 'Vítězné dvojice' : 'Vítězná dvojice') : many ? 'Vítězové' : 'Vítěz';
    if (c) return `${who} kategorie${NB}${CATS[c]}`;
    return L.fixed(t) ? `${who} turnaje` : t.type === 'double' ? `${who}, parťáci se${NB}střídali` : `${who} celého turnaje`;
  }
  const wonBy = (w) => w.map((r) => esc(teamText(r.id))).join(w[0].ids.length > 1 ? ', ' : ' a' + NB);
  const winnersOf = (t) => (t.cats.length ? t.cats : [null]).map((c) => ({ c, w: L.standings(t, c).filter((r) => r.rank === 1 && r.played) })).filter((x) => x.w.length);

  /* Kolik hráčů nebo pevných dvojic se turnaje účastní, i s těmi, kdo odešli po odehraném zápase. */
  const field = (t) => (L.fixed(t) ? dvo(L.teams(t).length) : hra(t.players.filter((p) => p.active || t.matches.some((m) => m.a.concat(m.b).includes(p.id))).length));
  function facts(t) {
    return [date(t.date), t.type === 'double' ? 'čtyřhra' : 'dvouhra', ...(t.sets > 1 ? [`na${NB}${t.sets}${NB}sety`] : []), field(t)].join(', ');
  }

  /* Celá věta pod nadpis: kdy, co a kolik lidí hraje. */
  function about(t, more = '') {
    const [y, m, d] = t.date.split('-').map(Number);
    const day = new Date(y, m - 1, d).toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/(\d+\.) /, '$1' + NB);
    return `${day[0].toUpperCase() + day.slice(1)}, ${t.type === 'double' ? 'čtyřhra' : 'dvouhra'}${t.sets > 1 ? ` na${NB}${t.sets}${NB}sety` : ''}${t.type === 'double' && !L.fixed(t) ? ' se' + NB + 'střídáním parťáků' : ''}, ${field(t)}${more}.`;
  }

  function home() {
    const live = state.tournaments.filter((t) => !t.done).sort(byDate);
    const done = state.tournaments.filter((t) => t.done).sort(byDate);
    const t = live[0];
    const left = t ? t.matches.length - t.matches.filter(L.isPlayed).length : 0;
    const admin = isAdmin();
    if (ver === null && DB) return `<div class="hero"><div class="wrap"><div>${offline ? `<h1 class="sm">Nejde se připojit</h1><p class="lead">Zkontroluj internet, rozpis se načte sám.</p><div class="row"><button class="btn" data-do="retry">Zkusit znovu</button></div>` : '<h1 class="sm">Načítám turnaje…</h1>'}</div></div>${artHome(today())}</div>`;
    const say = t ? (left ? `Odehráno je ${t.matches.length - left} z${NB}${t.matches.length} zápasů.` : admin ? (!hasFinal(t) && L.finals(t).length ? 'Základní část je odehraná. Připrav finále, nebo turnaj ukonči.' : 'Všechno je odehrané, zbývá turnaj ukončit.') : 'Všechno je odehrané, čeká se na vyhlášení.')
      : !admin ? 'Až správce založí turnaj, uvidíš tu rozpis i' + NB + 'výsledky.'
      : done.length ? 'Zadej hráče a' + NB + 'kurty, zápasy se rozlosují samy.' : 'Zadej hráče a' + NB + 'kurty. Zápasy se rozlosují samy, ty jen zapisuješ výsledky.';
    const buttons = (t ? `<a class="btn" href="#t-${t.id}">Otevřít rozpis</a>` : '') + (admin ? `<a class="btn ${t ? 'ghost' : ''}" href="#novy">${ico('plus')}Nový turnaj</a>${t || done.length || DB || DEMO ? '' : '<button class="btn ghost" data-do="demo">Zkusit ukázku</button>'}` : '');
    const hero = `<div class="hero"><div class="wrap"><div>${title(t ? t.name : done.length ? 'Kdy se hraje příště?' : admin ? 'Připrav první turnaj' : 'Zatím se nehraje', !!t)}<p class="lead">${t ? about(t) + ' ' : ''}${say}</p>
      ${buttons ? `<div class="row">${buttons}</div>` : ''}${state.demo ? `<p class="demo">Ukázka s vymyšlenými jmény. ${admin ? '<button class="link" data-do="wipe">Smazat a začít načisto</button>' : DB ? '' : '<a href="#spravce">Přepnout na správce</a>'}</p>` : ''}</div></div>${artHome(t ? t.date : today())}</div>`;
    return `${hero}${t ? upNext(t) : ''}
      ${live.length > 1 ? reel('live', 'Další rozehrané', live.slice(1)) : ''}
      ${done.length ? reel('done', 'Dřívější turnaje', done) : t ? '<section class="low"><div class="wrap"><div class="head"><h2>Dřívější turnaje</h2></div><p class="soft">Tady se objeví každý ukončený turnaj i' + NB + 's' + NB + 'vítězi.</p></div></section>' : ''}
      ${done.length || t ? topFive() : ''}`;
  }

  /* Obrázek na kartě: fotka z turnaje, a dokud žádná není, fotka kurtu podle ročního období. Období určuje i barvu karty. */
  function scene(t) {
    const f = t.photo && !window.Fotky.lost(t.photo.id) ? t.photo : null;
    const src = f ? window.Fotky.now(f.id) : `obdobi/${season(t.date)}.jpg`;
    return `<span class="scene" aria-hidden="true"><img ${f ? `data-foto="${f.id}" data-t="${t.id}" style="object-position:${f.x}% ${f.y}%" ` : 'loading="lazy" '}${src ? `src="${src}" ` : ''}alt=""></span>`;
  }
  /* Fotka se stahuje, až když je její karta vidět. Když už v databázi není, zůstane na kartě fotka kurtu. */
  const loadPhoto = DB ? (id) => rpc('fotka', { p_id: id }) : null;
  const near = new IntersectionObserver((all) => all.forEach(({ target: i, isIntersecting }) => {
    if (!isIntersecting) return;
    near.unobserve(i);
    window.Fotky.get(i.dataset.foto, loadPhoto).then((d) => {
      if (d) { i.src = d; return; }
      const t = find(i.dataset.t);
      if (t && i.isConnected) i.closest('.scene').outerHTML = scene(t);
    }, () => { /* bez připojení: zkusí se to při dalším vykreslení */ });
  }), { rootMargin: '300px' });
  const photos = () => { near.disconnect(); app.querySelectorAll('[data-foto]:not([src])').forEach((i) => near.observe(i)); };
  function ticket(t) {
    const won = t.done ? winnersOf(t) : [];
    return `<li><a class="card ${season(t.date)}" href="#t-${t.id}">${scene(t)}
      <h3>${lines(t.name)}</h3><p>${date(t.date)}</p>${won.length ? `<ul class="winners">${won.map(({ c, w }) => `<li><img src="img/hlava-${c || 'hrac'}.webp" alt="" width="46" height="46" loading="lazy"><b>${wonBy(w)}</b>${c ? `<span aria-hidden="true">${CATS[c]}</span>` : ''}<span class="vh">${wonAs(t, c, w)}</span></li>`).join('')}</ul>` : `<p class="none">${t.done ? 'Bez výsledků' : 'Rozehráno'}</p>`}</a></li>`;
  }
  /* Řada karet do strany. Od pěti turnajů pod ní vede odkaz na stránku se seznamem podle let. */
  function reel(id, name, list) {
    return `<section class="low"><div class="wrap"><div class="head"><h2>${name}</h2><span class="arrows"><button id="prev-${id}" data-do="slide" data-v="-1" aria-label="Předchozí turnaje">${ico('sipka')}</button><button id="next-${id}" data-do="slide" data-v="1" aria-label="Další turnaje">${ico('sipka')}</button></span></div></div>
      <ul class="reel${list.length < 3 ? ' few' : ''}" data-reel="${id}">${list.map(ticket).join('')}</ul>${id === 'done' && list.length > 4 ? '<div class="wrap vse"><a class="link" href="#historie">Celá historie</a></div>' : ''}</section>`;
  }
  /* Seznam podle let: na řádku den, název a vítězové. */
  function years(list) {
    const line = (t) => {
      const [, m, d] = t.date.split('-').map(Number);
      const won = t.done ? winnersOf(t) : [];
      return `<li><a href="#t-${t.id}"><time datetime="${t.date}">${d}.${NB}${m}.</time><b>${esc(t.name)}</b><span>${won.map(({ c, w }) => `<span>${c ? `<img src="img/hlava-${c}.webp" alt="${CATS[c]}:" width="32" height="32">` : ico('pohar')}${wonBy(w)}</span>`).join('') || (t.done ? 'Bez výsledků' : 'Rozehráno')}</span></a></li>`;
    };
    return `<div class="wrap">${[...new Set(list.map((t) => t.date.slice(0, 4)))].map((y) => {
      const of = list.filter((t) => t.date.startsWith(y));
      return `<div class="year"><div><h3>${y}</h3><p>${pl(of.length, 'turnaj', 'turnaje', 'turnajů')}</p></div><ul>${of.map(line).join('')}</ul></div>`;
    }).join('')}</div>`;
  }
  function archive() {
    const all = [...state.tournaments].sort(byDate);
    return `${top(`<h1>Historie</h1><p class="lead">${all.length ? `${pl(all.length, 'turnaj', 'turnaje', 'turnajů')}, nejnovější nahoře. Klepnutím otevřeš rozpis i${NB}pořadí.` : 'Zatím tu žádný není.'}</p>`)}<div class="after">${years(all)}</div>`;
  }
  const pos = {};
  /* Šipky zhasnou na krajích a zmizí, když se všechny karty vejdou. */
  function edge(u) {
    const max = u.scrollWidth - u.clientWidth;
    pos[u.dataset.reel] = u.scrollLeft;
    const [p, n] = u.closest('section').querySelectorAll('.arrows button');
    p.disabled = u.scrollLeft < 8;
    n.disabled = u.scrollLeft > max - 8;
    p.parentNode.style.visibility = max < 8 ? 'hidden' : '';
  }
  function reels() {
    app.querySelectorAll('.reel').forEach((u) => {
      u.scrollTo({ left: pos[u.dataset.reel] || 0, behavior: 'instant' });
      u.addEventListener('scroll', () => edge(u), { passive: true });
      edge(u);
    });
  }

  const hasFinal = (t) => t.matches.some((m) => m.final);
  /* Název kola. Když se v něm hraje jediné finále, řekne i čí. */
  function round(t, s) {
    const ms = t.matches.filter((m) => m.slot === s);
    if (!ms.length || !ms.every((m) => m.final)) return kolo(s);
    const c = catOf(t, ms[0].a[0]);
    return ms.length === 1 && c && t.matches.filter((m) => m.final).length > 1 ? `Finále ${CATS[c]}ů` : 'Finále';
  }
  const nextSlot = (t) => t.matches.filter((m) => !L.isPlayed(m)).reduce((n, m) => Math.min(n, m.slot), Infinity);
  function upNext(t) {
    const s = nextSlot(t);
    if (s === Infinity) return '';
    const ms = t.matches.filter((m) => m.slot === s).sort((a, b) => a.court - b.court);
    return `<section class="band-now"><div class="wrap"><div class="head"><h2>${nowTitle(t, s)}</h2><a class="link" href="#t-${t.id}">Celý rozpis</a></div>${cards(t, ms)}</div></section>`;
  }
  const nowTitle = (t, s) => `Na řadě je ${round(t, s).replace('Fin', 'fin')}`;
  function topFive() {
    const list = ranked('points', {}).slice(0, 5);
    if (!list.length) return '';
    return `<section class="low"><div class="wrap"><div class="fivebox"><span class="legs" aria-hidden="true"><img src="img/nohy.webp" alt=""></span><div class="card"><h2>Žebříček</h2><p>Prvních pět podle bodů ze všech turnajů.</p><ol class="five">${list.map((x, i) => `<li${i ? '' : ' class="first"'}><a href="#h-${x.id}"><i>${i + 1}</i>${nm(x.id)}<span>${pl(x.points, 'bod', 'body', 'bodů')}</span></a></li>`).join('')}</ol><a class="link" href="#zebricek">Celý žebříček</a><img class="champ" src="img/vitez.webp" alt="" loading="lazy"></div></div></div></section>`;
  }

  /* Zápas má tři podoby: velká karta (právě na řadě), řádek s výsledkem a řádek, který teprve čeká. */
  function match(t, m, cls, inner) {
    const p = L.isPlayed(m);
    const say = `Kurt ${m.court + 1}, ${round(t, m.slot)}: ${m.a.map(name).join(' a ')} proti ${m.b.map(name).join(' a ')}, ${p ? 'výsledek ' + m.sets.map((s) => s.join(':')).join(', ') : 'zapsat výsledek'}`;
    const tag = isAdmin() ? 'button' : 'div';
    return `<${tag} data-m="${m.id}" class="court ${p ? 'done ' : ''}${cls}"${isAdmin() ? ` data-do="match" data-t="${t.id}" data-id="${m.id}" aria-label="${esc(say)}"` : ''}>${inner}</${tag}>`;
  }
  const sideCls = (ids, win) => `half${win ? ' won' : ''}${ids.includes(view.show) ? ' me' : ''}`;
  const pts = (m, i) => (L.isPlayed(m) ? `<span class="pts">${m.sets.map((q) => `<i${q[i] > q[1 - i] ? ' class="up"' : ''}>${q[i]}</i>`).join('')}</span>` : '');
  function cards(t, ms) {
    return `<div class="courts n${ms.length > 4 ? 'x' : ms.length}">${ms.map((m) => {
      const o = L.isPlayed(m) ? L.outcome(m) : 0;
      const side = (ids, k, win) => `<span class="${sideCls(ids, win)}"><span class="who">${ids.map(nm).join(' ')}</span>${pts(m, k)}</span>`;
      const c = catOf(t, m.a[0]);
      return match(t, m, `hot${t.type === 'double' ? ' four' : ''}${c ? ' k-' + c : ''}`, `<span class="pane" style="--n:${Math.max(4, ...[...m.a, ...m.b].flatMap((id) => name(id).split(/\s+/).map((w) => w.length)))}">${c && !L.isPlayed(m) ? alive(c) : ''}<span class="where"><b>Kurt ${m.court + 1}</b>${catTag(c)}</span>${side(m.a, 0, o > 0)}${L.isPlayed(m) ? '' : '<span class="vs">vs</span>'}${side(m.b, 1, o < 0)}${!isAdmin() || L.isPlayed(m) ? '' : '<span class="ask">Zapsat výsledek</span>'}</span>`);
    }).join('')}</div>`;
  }
  /* Krátká jména se vejdou vedle sebe, dlouhá, dvojice a víc setů jdou pod sebe. */
  const stacked = (t) => t.type === 'double' || t.players.some((p) => name(p.id).length > 8) || Math.max(t.sets, mostSets(t.matches)) > 1;
  function row(t, m, tall) {
    const p = L.isPlayed(m);
    const o = p ? L.outcome(m) : 0;
    const side = (ids, win) => `<span class="${sideCls(ids, win)}">${ids.map(nm).join(', ')}</span>`;
    const a = side(m.a, o > 0);
    const b = side(m.b, o < 0);
    const where = `<span class="soft">Kurt ${m.court + 1}</span>`;
    const cat = catTag(catOf(t, m.a[0]));
    if (tall) return match(t, m, 'tall', `<span>${a}${b}</span>${p ? `<span>${pts(m, 0)}${pts(m, 1)}</span>` : `<span class="soft">${where}${cat}</span>`}`);
    return match(t, m, 'line', p ? `${a}<span class="pts">${m.sets[0][0]} : ${m.sets[0][1]}</span>${b}` : `${where}${a}${b}${cat}`);
  }

  const photoBtn = (t) => `<button class="link" data-do="photo">${ico('fotka')}${t.photo ? 'Změnit fotku' : 'Přidat fotku'}</button>`;
  function tournament(real) {
    /* V ukončeném turnaji se nedohrané zápasy neukazují, v datech zůstávají pro znovuotevření. */
    const t = real.done ? { ...real, matches: real.matches.filter(L.isPlayed) } : real;
    const admin = isAdmin();
    const total = t.matches.length;
    const played = t.matches.filter(L.isPlayed).length;
    const next = nextSlot(t);
    const active = t.players.filter((p) => p.active);
    if (view.show && !CATS[view.show] && !t.players.some((p) => p.id === view.show)) view.show = '';
    if (CATS[view.show] && !t.cats.includes(view.show)) view.show = '';
    const shown = t.matches.filter((m) => !view.show || (CATS[view.show] ? catOf(t, m.a[0]) === view.show : m.a.concat(m.b).includes(view.show)));
    const fin = hasFinal(t);
    const canFinal = !t.done && !fin && admin && L.finals(t).length > 0;
    const tall = stacked(t);
    const slotCard = (s) => {
      const ms = shown.filter((m) => m.slot === s).sort((a, b) => a.court - b.court);
      if (!ms.length) return '';
      const now = s === next && !t.done;
      return `<div class="slot card${now ? ' now' : ''}${ms.every((m) => m.final) ? ' fin' : ''}"><h3>${round(t, s)}${now ? ' je na' + NB + 'řadě' : ''}</h3>${ms.map((m) => row(t, m, tall)).join('')}</div>`;
    };
    const slots = Array.from({ length: slotsOf(t) }, (_, i) => i);
    const last = (s) => t.matches.some((m) => m.slot === s && m.final);
    const opts = [['', 'Všechny zápasy'], ...t.cats.map((c) => [c, `Kategorie ${CATS[c]}`, c]), ...t.players.map((p) => [p.id, name(p.id)]).sort((a, b) => a[1].localeCompare(b[1], 'cs')).map(([id, n]) => [id, esc(n)])];
    const tools = `<div class="row">${pick('show', 'Které zápasy zobrazit', opts, view.show, 'data-view-key="show"')}${shown.length && !DEMO ? '<button class="link" data-do="print">' + ico('tisk') + 'Vytisknout</button>' : ''}</div>`;
    const more = t.done || !admin || fin ? '' : `<div class="row more"><button class="link" data-do="round">${ico('plus')}Přidat kolo</button><button class="link" data-do="newmatch">${ico('plus')}Přidat zápas</button>${canFinal && next !== Infinity ? '<button class="link" data-do="final">' + ico('vpred') + 'Přeskočit na finále</button>' : ''}</div>`;
    const part = (h, list, extra = '', head = '') => (list.length || extra ? `<section class="plan"><div class="wrap"><div class="head"><h2>${h}</h2>${head}</div>${list.length ? `<div class="rounds">${list.join('')}</div>` : ''}${extra}</div></section>` : '');
    const make = (list) => list.map(slotCard).filter(Boolean);
    let now = '';
    let rest = '';
    let past = '';
    if (!shown.length) now = part('Zápasy', [], '<p class="soft">Žádné zápasy.' + (admin ? ' Hráče přidáš přes Upravit turnaj.' : '') + '</p>' + more, tools);
    else if (view.show) now = part('Zápasy', make(slots), more, tools);
    else if (t.done || next === Infinity) now = part('Odehrané zápasy', make(slots.filter(last).concat(slots.filter((s) => !last(s)).reverse())), more, tools);
    else {
      const on = new Set(t.matches.filter((m) => m.slot === next).flatMap((m) => m.a.concat(m.b)));
      const pairs = L.fixed(t);
      const off = (pairs ? L.teams(t).filter((p) => p.active) : active).filter((p) => !p.id.split('|').some((id) => on.has(id))).map((p) => esc(teamText(p.id)));
      now = `<section class="plan slot now"><div class="wrap"><div class="head"><h2>${nowTitle(t, next)}</h2>${tools}</div>${cards(t, shown.filter((m) => m.slot === next).sort((a, b) => a.court - b.court))}${off.length && !last(next) ? `<p class="off">Volno ${pairs || off.length > 1 ? 'mají' : 'má'} ${pairs ? off.join(', ') : off.join(', ').replace(/, ([^,]*)$/, ' a' + NB + '$1')}.</p>` : ''}</div></section>`;
      const queue = admin && canOrder(t);
      rest = part('Další kola', make(slots.filter((s) => s > next)), more, queue ? `<button class="link" data-do="order">${ico('poradi')}Změnit pořadí</button>` : '');
      past = part('Odehraná kola', make(slots.filter((s) => s < next).reverse()));
    }
    const cats = t.cats.length ? t.cats : [null];
    const side = `<section class="side"><div class="wrap"><div class="head"><h2>Pořadí</h2></div><div class="tables c${cats.length}">${cats.map((c) => `<div class="card">${c ? `<div class="cat-head k-${c}"><h3>${CATS[c]}</h3>${sketch(c)}</div>` : ''}${standTable(t, c)}</div>`).join('')}</div><p class="note">Výhra 2${NB}body, remíza 1. Při shodě ${t.sets > 1 ? `rozhodují sety a${NB}potom gemy` : 'rozhoduje rozdíl gemů'}.${fin ? ` O${NB}prvním místě rozhoduje finále, jeho výsledek se do${NB}bodů a${NB}gemů nepočítá.` : ''}</p></div></section>`;
    const head = t.done
      ? `<div class="hero cup"><div class="wrap"><div>${title(t.name)}<div class="champs">${winnersOf(t).map(({ c, w }) => `<p><b>${wonBy(w)}</b><span>${wonAs(t, c, w)}</span></p>`).join('') || '<p>Bez výsledků</p>'}</div><p class="lead">${about(t, ', ' + zap(played))}</p><div class="row">${winnersOf(t).length ? `<button class="btn" data-do="picture">${ico('sdilet')}Obrázek do chatu</button>${DEMO ? '' : `<button class="link" data-do="diplom">${ico('tisk')}Vytisknout diplomy</button>`}` : ''}${admin ? '<button class="link" data-do="reopen">Znovu otevřít turnaj</button>' + photoBtn(t) : ''}</div></div></div><div class="kresba" aria-hidden="true"><img src="img/vitez.webp" alt=""></div></div>`
      : top(`${title(t.name)}<div class="under"><p class="lead">${about(t, ` na${NB}${t.courts}${NB}${t.courts > 1 ? 'kurtech' : 'kurtu'}`)} Odehráno ${played} z${NB}${total}${NB}zápasů.</p>
        ${admin ? `<div class="row">${canFinal && next === Infinity ? '<button class="btn" data-do="final">' + ico('pohar') + 'Připravit finále</button>' : ''}<button class="${next === Infinity && !canFinal ? 'btn' : 'link'}" data-do="finish"${played ? '' : ' disabled'}>${ico('pohar')}Ukončit turnaj</button><a class="link" href="#upravit-${t.id}">${ico('upravit')}Upravit turnaj</a>${photoBtn(t)}</div>` : ''}</div>`);
    return `${head}<div class="split${t.done ? ' over' : ''}${view.show ? ' lit' : ''}" data-view="${view.tab}">
      <div class="wrap"><div class="tabs seg">${[['rozpis', 'Rozpis'], ['poradi', 'Pořadí']].map(([k, l]) => `<button data-do="tab" data-v="${k}" aria-pressed="${view.tab === k}">${l}</button>`).join('')}</div></div>
      ${t.done ? side + now : now + rest + side + past}</div>
      ${admin ? '<div class="wrap"><button class="link" data-do="deltour">Smazat turnaj</button></div>' : ''}${printSheet(t, shown)}${t.done && !DEMO ? diplomas(t) : ''}`;
  }

  const inked = (fn) => Promise.race([new Promise((ok) => setTimeout(ok, 1500)), Promise.all([...app.querySelectorAll('.sheet img, .diplomy img')].map((i) => i.decode().catch(() => {})))]).then(fn);
  /* iPhone tisk jen ohlásí a stránku si vezme až potom, proto se po něm nic neuklízí. Kdyby se neotevřel, poradí toast cestu přes Sdílet: vytiskne se totéž. */
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function press(diplom) {
    const root = document.documentElement;
    root.classList.toggle('na-diplom', diplom);
    if (!IOS && diplom) addEventListener('afterprint', () => root.classList.remove('na-diplom'), { once: true });
    window.print();
    if (IOS) toast(navigator.standalone ? 'Neotevřel se tisk? Otevři web v' + NB + 'Safari a' + NB + 'zkus to tam.' : 'Neotevřel se tisk? Ťukni na ikonu vedle adresy, dej Sdílet a' + NB + 'potom Vytisknout.', false, 14000);
  }
  function paper(html) { app.querySelectorAll('.sheet, .diplomy').forEach((e) => e.remove()); app.insertAdjacentHTML('beforeend', html); }
  /* Diplomy na A4: jeden za každé první místo a jeden za účast pro posledního v nejnižší kategorii. */
  function diplomas(t) {
    const [y, m, d] = t.date.split('-').map(Number);
    const day = new Date(y, m - 1, d).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/(\d+\.) /, '$1' + NB);
    const where = (c) => `${c ? ` v${NB}kategorii ${CATS[c]}` : t.type === 'double' ? ` ve${NB}čtyřhře` : ''}</strong><br>na${NB}turnaji ${esc(t.name.replace(/(^| )([ksvzouai]) /gi, '$1$2' + NB))}, ${day.replaceAll(' ', NB)}`;
    const page = (cls, head, r, c, place, img) => `<section class="dip ${cls}"><img class="dip-bg" src="img/poz-${c && c !== 'hrac' ? c : 'kurt'}.webp" alt=""><div><h2>${head}</h2><b class="dip-n">${esc(teamText(r.id))}</b><p><strong>${place}${where(c)}</p></div>
      <footer><img src="img/logo.svg" alt=""><strong>Dvojchyba</strong><span>Podpis</span></footer><img class="dip-k" src="img/${img}.webp" alt=""></section>`;
    const first = winnersOf(t).flatMap(({ c, w }) => w.map((r) => page('', 'Diplom za' + NB + 'vítězství', r, c, `1.${NB}místo`, c === 'kreten' ? 'pohar-kreten' : 'vitez')));
    const c = t.cats[t.cats.length - 1] || null;
    const all = L.standings(t, c).filter((r) => r.played);
    const r = all[all.length - 1];
    const last = all.length > 2 && r.rank > 1 ? page('dip-u', 'Diplom za' + NB + 'účast', r, c, `${r.rank}.${NB}místo z${NB}${all.length}`, 'kreten') : '';
    return `<div class="diplomy" aria-hidden="true">${first.join('')}${last}</div>`;
  }
  /* Cedule na kurty: jeden kurt na stránku. Když kurt patří kategorii, má její barvu a postavu. */
  function signs(t) {
    return `<div class="diplomy" aria-hidden="true">${Array.from({ length: t.courts }, (_, i) => {
      const c = L.byCat(t) ? t.own[i] : null;
      return `<section class="dip ced${c ? ' ced-' + c : ''}"><img class="dip-bg" src="img/poz-${c || 'kurt'}.webp" alt=""><b class="ced-n">Kurt<br><span>${i + 1}</span></b>${c ? `<footer><strong>${CATS[c]}</strong></footer>` : '<footer><img src="img/logo.svg" alt=""><strong>Dvojchyba</strong></footer>'}<img class="dip-k" src="img/${c || 'sit'}.webp" alt=""></section>`;
    }).join('')}</div>`;
  }
  /* Největší písmo, se kterým se jméno vejde vedle postavy. */
  function fitName(el) {
    const g = document.createElement('canvas').getContext('2d');
    g.font = '400 100px "Saja Blok"';
    const words = el.textContent.toUpperCase().split(' ');
    const max = el.closest('.dip-u') ? 142 : 152;
    for (let mm = 47; mm > 9; mm--) {
      const w = (s) => (g.measureText(s).width / 100 + s.length * 0.04 + 0.16) * mm;
      let rows = 1, line = '';
      words.forEach((x) => { const next = line ? line + ' ' + x : x; if (line && w(next) > max) { rows++; line = x; } else line = next; });
      if (words.every((x) => w(x) <= max) && rows * mm * 1.12 <= 78) { el.style.fontSize = mm + 'mm'; return; }
    }
    el.style.fontSize = '10mm';
  }

  /* Rozpis na papír, A4 na šířku: řádky jsou kola, sloupce kurty, prázdná okénka se dopisují rukou. */
  function printSheet(t, shown) {
    if (!shown.length) return '';
    /* Kategorie s vlastními kurty se tiskne jen s nimi. */
    const all = Array.from({ length: shown.reduce((n, m) => Math.max(n, m.court + 1), t.courts) }, (_, i) => i);
    const list = t.own && CATS[view.show] ? all.filter((i) => t.own[i] === view.show || shown.some((m) => m.court === i)) : all;
    const cols = list.length;
    const slots = [...new Set(shown.map((m) => m.slot))].sort((a, b) => a - b);
    const boxes = Math.max(t.sets, mostSets(shown));
    /* Zápasy se rozdělí na stránky rovnoměrně a řádky se natáhnou, aby byl papír využitý. */
    const tight = cols > 5;
    const perPage = Math.ceil(slots.length / Math.ceil(slots.length / (tight || (t.type === 'double' && cols > 2) ? 9 : 12)));
    const h = Math.min(25, 151 / perPage - 1.8);
    const line = Math.min(cols < 5 ? 8.5 : 6.5, (h - (tight && t.cats.length ? 6.4 : 1.8)) / 2 - (tight ? 0.9 : cols > 3 ? 1.7 : 0)); /* rezerva na dvouřádková jména */
    const font = Math.min(cols < 4 ? (t.type === 'double' && cols > 2 ? 13 : 18) : cols < 5 ? 13 : cols < 6 ? 11.5 : boxes > 1 ? 8.8 : 10, line * 2.5);
    const box = boxes === 1 ? Math.max(9, line * 1.5) : cols < 5 ? Math.max(6, line * 1.1) : tight ? 4.2 : 4.6;
    const face = Math.min(h - 2, cols < 4 ? 13 : cols < 5 ? 9.5 : 7.5);
    const side = (m, ids, i) => `<div class="ps-side"><span>${ids.map(nm).join(', ')}</span>${Array.from({ length: boxes }, (_, k) => `<i>${m.sets && m.sets[k] ? m.sets[k][i] : ''}</i>`).join('')}</div>`;
    const cell = (m) => {
      if (!m) return '<td class="none"></td>';
      const c = catOf(t, m.a[0]);
      const head = c ? `<img src="img/hlava-${c}.webp" alt="">` : '';
      return `<td class="${m.final ? 'fin' : c ? 'k-' + c : ''}"><div class="ps-m">${tight ? '' : head}<div>${tight && c ? `<div class="ps-cat">${head}${CATS[c]}</div>` : ''}${side(m, m.a, 0)}${side(m, m.b, 1)}</div></div></td>`;
    };
    const who = CATS[view.show] ? `, kategorie ${CATS[view.show]}` : view.show ? `, zápasy: ${esc(name(view.show))}` : '';
    /* Hlavička je zmenšená podoba webu: název na růžové a vedle něj karty kategorií, které zároveň vysvětlují barvy zápasů. */
    const cats = CATS[view.show] ? [view.show] : t.cats;
    /* QR kód vede na tenhle turnaj, takže si u kurtu každý otevře živé výsledky. Bez společné databáze by na cizím mobilu nic neukázal. */
    const code = DB ? window.qrKod(location.href.split('#')[0] + '#t-' + t.id) : '';
    const fit = ((code ? 209 : 236) - Math.max(1, cats.length) * 45) / (t.name.length * 0.65 * 0.353);
    const size = fit > 23 ? Math.min(32, fit) : Math.max(13, Math.min(21, fit * 1.7));
    const panel = (c) => `<div class="ps-kat k-${c}"><img class="bg" src="img/poz-${c}.webp" alt=""><strong>${CATS[c]}</strong><img src="img/${c}.webp" alt=""></div>`;
    return `<table class="sheet${tight ? ' tight' : ''}" style="--h:${h.toFixed(2)}mm;--l:${line.toFixed(2)}mm;--f:${font.toFixed(1)}pt;--b:${box.toFixed(2)}mm;--k:${face.toFixed(2)}mm"><colgroup><col class="ps-time">${'<col>'.repeat(cols)}</colgroup><thead><tr><th colspan="${cols + 1}"><div class="ps-head"><div class="ps-title"><b style="font-size:${size.toFixed(1)}pt">${esc(t.name)}</b><span>${facts(t)}${who}</span><img class="ps-logo" src="img/logo.svg" alt=""></div>${code ? `<div class="ps-qr">${code}<small>Živé výsledky</small></div>` : ''}${cats.length ? cats.map(panel).join('') : '<div class="ps-kat all"><img src="img/trojice.webp" alt=""></div>'}</div></th></tr>
      <tr><th>Kolo</th>${list.map((i) => `<th>Kurt ${i + 1}${t.own && t.own[i] && !tight ? `, ${CATS[t.own[i]]}` : ''}</th>`).join('')}</tr></thead>
      <tbody>${slots.map((s) => `<tr><th>${shown.filter((m) => m.slot === s).every((m) => m.final) ? '<small>Finále</small>' : s + 1 + '.'}</th>${list.map((c) => cell(shown.find((m) => m.slot === s && m.court === c))).join('')}</tr>`).join('')}</tbody></table>`;
  }

  function standTable(t, c) {
    const plan = {};
    t.matches.filter((m) => !m.final).forEach((m) => (L.fixed(t) ? [L.teamKey(t, m.a), L.teamKey(t, m.b)] : m.a.concat(m.b)).forEach((i) => { plan[i] = (plan[i] || 0) + 1; }));
    const rows = L.standings(t, c).filter((r) => plan[r.id] || r.active);
    // když mají všichni odehráno stejně a všechno, sloupec by jen bral místo jménům
    const full = rows.every((r) => r.played && r.played === plan[r.id] && r.played === rows[0].played);
    // odehrané finále přeskočí body, tak ať je u jmen vidět proč
    const last = (r) => {
      const m = t.matches.find((x) => x.final && L.isPlayed(x) && L.outcome(x) && x.a.concat(x.b).includes(r.ids[0]));
      return m ? `<small>${(L.outcome(m) > 0) === m.a.includes(r.ids[0]) ? 'výhra' : 'prohra'} ve${NB}finále</small>` : '';
    };
    return `<table><thead><tr><th></th><th class="name"><span class="vh">Jméno</span></th>${full ? '' : '<th>Zápasy</th>'}${t.sets > 1 ? '<th>Sety</th>' : ''}<th>Gemy</th><th>Body</th></tr></thead><tbody>${rows.map((r) => {
      return `<tr data-r="${r.id}" class="${r.rank === 1 && r.played ? 'first' : ''}"><td>${r.played ? `<i>${r.rank}</i>` : ''}</td><td class="name">${r.ids.map((id) => `<a href="#h-${id}">${nm(id)}</a>`).join(' a' + NB)}${r.active ? '' : ` <span class="soft">(${r.ids.length > 1 ? 'už nehrají' : 'odešel'})</span>`}${last(r)}</td>${full ? '' : `<td>${r.played}/${plan[r.id] || 0}</td>`}${t.sets > 1 ? `<td>${signed(r.setsFor - r.setsAgainst)}</td>` : ''}<td>${signed(r.gamesFor - r.gamesAgainst)}</td><td class="big">${r.points}</td></tr>`;
    }).join('')}</tbody></table>`;
  }

  /* ---------- formulář turnaje ---------- */
  function lastCat(id) {
    const t = state.tournaments.filter((x) => x.cats.length && x.players.some((p) => p.id === id && p.cat)).sort(byDate)[0];
    return t ? t.players.find((p) => p.id === id).cat : null;
  }
  function newDraft() {
    const last = state.tournaments.slice().sort(byDate)[0] || {};
    const four = state.tournaments.filter((t) => t.type === 'double').sort(byDate)[0];
    return { id: null, name: '', date: today(), courts: last.courts || 2, type: last.type || 'single', pairs: four ? four.pairs : true, format: last.format || 'robin', perPlayer: last.perPlayer || 3, sets: last.sets || 1, cats: (last.cats || []).slice(), byCat: null, own: null, players: [], text: '' };
  }
  const editDraft = (t) => ({ ...JSON.parse(JSON.stringify({ ...t, matches: undefined })), byCat: t.cats.length ? !!t.own : null, players: t.players.filter((p) => p.active).map((p) => ({ ...p })), text: '' });
  /* Kurty podle kategorií jsou výchozí (null). Dokud si je správce sám nevybere, při málu kurtů se bez ptaní dělí. */
  const ownOn = (d) => d.cats.length > 0 && (d.byCat === null ? d.courts >= d.cats.length : d.byCat);
  /* Pevné dvojice v rozepsaném formuláři. */
  const draftTeams = () => L.teams({ ...draft, matches: [], players: draft.players.map((p) => ({ ...p, active: true })) });
  const inDraft = (id) => draft.players.find((p) => p.id === id);
  function join(a, b) {
    const x = inDraft(a), y = inDraft(b);
    x.mate = b; y.mate = a;
    if (x.cat !== y.cat) x.cat = y.cat = x.cat && y.cat ? null : x.cat || y.cat;
  }
  const split = (id) => draft.players.forEach((p) => { if (p.id === id || p.mate === id) p.mate = null; });
  const catFor = (id) => { const c = lastCat(id); return draft.cats.includes(c) ? c : null; };

  function merged() {
    const old = draft.id ? find(draft.id) : null;
    const { text, lone, byCat: _, ...d } = draft;
    const mates = L.fixed(d) ? new Set(draftTeams().flatMap((p) => p.id.split('|'))) : new Set();
    const t = { ...d, done: false, matches: old ? old.matches : [], pairs: L.fixed(d), players: d.players.map((p) => ({ ...p, mate: mates.has(p.id) ? p.mate : null, active: true })) };
    if (old) old.players.forEach((p) => { if (!t.players.some((x) => x.id === p.id) && old.matches.some((m) => L.isPlayed(m) && m.a.concat(m.b).includes(p.id))) t.players.push({ ...p, mate: null, active: false }); });
    if (t.type === 'double' && !t.pairs) t.format = 'count';
    t.own = ownOn(draft) ? t.own || L.suggestCourts(t) : null;
    return t;
  }
  function problem(t) {
    const need = L.sideSize(t) * 2;
    const act = t.players.filter((p) => p.active);
    if (!/^\d{4}-\d\d-\d\d$/.test(t.date)) return 'Doplň datum.';
    const most = mostSets(t.matches.filter((m) => !m.final));
    if (most > t.sets) return `V některém zápase už jsou zapsané ${most} sety, na míň to nejde přepnout.`;
    if (act.length < need) return `Přidej aspoň ${need} hráče${need === 4 ? ' na čtyřhru' : ''}.`;
    const pairs = L.fixed(t);
    const units = pairs ? L.teams(t).filter((p) => p.active) : act;
    const alone = pairs ? act.length - units.length * 2 : 0;
    if (alone) return alone === 1 ? `${name(act.find((p) => !p.mate).id)} nemá do dvojice nikoho.` : `Vytvoř dvojice, bez parťáka ${alone < 5 ? 'jsou' : 'je'} ${hra(alone)}.`;
    if (t.cats.length) {
      const no = units.filter((p) => !t.cats.includes(p.cat));
      const min = pairs ? 2 : need;
      if (no.length) return no.length > (pairs ? 1 : 3) ? `Vyber kategorii ještě u${NB}${no.length} ${pairs ? 'dvojic' : 'hráčů'}.` : `Vyber kategorii: ${no.map((p) => teamText(p.id)).join(', ')}.`;
      for (const c of t.cats) { const n = units.filter((p) => p.cat === c).length; if (n < min) return `V kategorii ${CATS[c]} ${n ? (n > 1 && n < 5 ? 'jsou ' : 'je ') + (pairs ? dvo(n) : hra(n)) : 'nikdo není'}, potřeba jsou aspoň ${min}.`; }
      if (ownOn(draft)) {
        if (t.courts < t.cats.length) return `Aby měla každá kategorie svůj kurt, ${t.cats.length > 2 ? 'jsou potřeba aspoň 3' + NB + 'kurty' : 'jsou potřeba aspoň 2' + NB + 'kurty'}.`;
        const none = t.cats.find((c) => !t.own.includes(c));
        if (none) return `Kategorie ${CATS[none]} nemá žádný kurt.`;
      }
    }
    return '';
  }
  const planKey = (t) => JSON.stringify([t.type, !!t.pairs, t.format, t.perPlayer, t.courts, t.own || 0, t.cats, t.players.map((p) => [p.id, p.active, t.cats.length ? p.cat : 0, p.mate || 0]).sort()]);

  function form() {
    const d = draft;
    const old = d.id && find(d.id);
    const locked = !!old && old.matches.some(L.isPlayed);
    const seg = (key, opts, dis) => `<div class="seg">${opts.map(([v, l]) => `<button type="button" id="s-${key}-${v}" data-do="set" data-k="${key}" data-v="${v}" aria-pressed="${String(key === 'cats' ? d.cats.length : key === 'byCat' ? ownOn(d) : d[key]) === String(v)}"${dis ? ' disabled' : ''}>${l}</button>`).join('')}</div>`;
    const step = (key, lo, hi, by) => `<div class="step"><button type="button" id="m-${key}" data-do="step" data-k="${key}" data-v="${-by}" aria-label="Méně"${d[key] <= lo ? ' disabled' : ''}>−</button><output>${d[key]}</output><button type="button" id="p-${key}" data-do="step" data-k="${key}" data-v="${by}" aria-label="Více"${d[key] >= hi ? ' disabled' : ''}>+</button></div>`;
    const rest = state.players.filter((p) => !d.players.some((x) => x.id === p.id)).sort((a, b) => a.name.localeCompare(b.name, 'cs'));
    const full = d.players.length >= MAX_PLAYERS;
    const own = ownOn(d);
    const ownList = own ? merged().own : null;
    const pairs = L.fixed(d);
    const duos = pairs ? draftTeams() : [];
    const alone = pairs ? d.players.filter((p) => !duos.some((x) => x.id.split('|').includes(p.id))) : [];
    const cats = (p) => (d.cats.length ? `<div class="seg${d.cats.includes(p.cat) ? '' : ' todo'}">${d.cats.map((c) => `<button type="button" id="c-${p.id}-${c}" data-do="cat" data-id="${p.id}" data-v="${c}" aria-pressed="${p.cat === c}">${CATS[c]}</button>`).join('')}</div>` : '');
    const off = (p) => `<button type="button" class="x" data-do="unpick" data-id="${p.id}" aria-label="Odebrat ${esc(name(p.id))}">×</button>`;
    const people = !pairs ? `<ul class="picked">${d.players.map((p) => `<li><b>${esc(name(p.id))}</b>${cats(p)}${off(p)}</li>`).join('')}</ul>`
      : `${alone.length ? `<p class="ask-pair">${alone.length > 1 ? `Klepni na dva hráče, kteří hrají spolu, nebo dvojice vylosuj.` : 'Přidej ještě jednoho hráče do dvojice.'}</p><ul class="lone">${alone.map((p) => `<li><button type="button" id="l-${p.id}" data-do="mate" data-id="${p.id}" aria-pressed="${d.lone === p.id}">${esc(name(p.id))}</button>${off(p)}</li>`).join('')}</ul>${alone.length > 1 ? `<button type="button" class="btn ghost" data-do="drawpairs">Vylosovat dvojice</button>` : ''}` : ''}
        ${duos.length ? `<ul class="picked duos">${duos.map((p) => `<li><b>${esc(teamText(p.id))}</b><button type="button" class="link" data-do="splitpair" data-id="${p.id}" aria-label="Rozdělit dvojici ${esc(teamText(p.id))}">Rozdělit</button>${cats(p)}</li>`).join('')}</ul>` : ''}`;
    return `${top(`<h1>${old ? 'Upravit turnaj' : 'Nový turnaj'}</h1>`, 'sit')}<div class="wrap"><form id="tf" novalidate><div class="setup"><div>
      <fieldset class="card"><legend>Turnaj</legend><div class="grid"><div class="field full"><label for="f-name">Název</label><input id="f-name" data-k="name" maxlength="60" value="${esc(d.name)}" placeholder="Turnaj ${date(d.date || today())}"></div>
      <div class="field full"><label for="f-date">Datum</label><input id="f-date" data-k="date" type="date" value="${esc(d.date)}"></div>
        <div class="field full"><span class="lab">Typ</span>${seg('type', [['single', 'Dvouhra'], ['double', 'Čtyřhra']], locked)}</div>
        ${d.type === 'double' ? `<div class="field full"><span class="lab">Parťáci</span>${seg('pairs', [['true', 'Pevné dvojice'], ['false', 'Střídat']], locked)}<p class="note">${pairs ? `Dvojice hraje spolu celý turnaj a${NB}body má společné.` : `Parťáci se po každém zápase střídají, body sbírá každý sám za sebe.`}</p></div>` : ''}
        <div class="field full"><span class="lab">Kategorie</span>${seg('cats', [['0', 'Žádné'], ['2', '2'], ['3', '3']])}</div>
        ${d.type === 'single' || pairs ? `<div class="field full"><span class="lab">Losování</span>${seg('format', [['robin', 'Každý s' + NB + 'každým'], ['count', 'Počet zápasů']])}</div>` : ''}
        <div class="field full"><span class="lab">Hraje se na</span>${seg('sets', [['1', 'Gemy'], ['2', '2' + NB + 'sety'], ['3', '3' + NB + 'sety']])}</div>
        ${(d.type === 'double' && !pairs) || d.format === 'count' ? `<div class="field full"><span class="lab">Zápasů na ${pairs ? 'dvojici' : 'hráče'}</span>${step('perPlayer', 1, 19, 1)}</div>` : ''}
        <div class="field full"><span class="lab">Kurty</span>${step('courts', 1, 8, 1)}</div>
        ${d.cats.length ? `<div class="field full"><span class="lab">Rozdělení kurtů</span>${seg('byCat', [['false', 'Společné'], ['true', 'Podle kategorií']])}</div>` : ''}
        ${ownList ? `<ul class="own full">${ownList.map((o, i) => `<li><span>Kurt ${i + 1}</span><div class="seg">${d.cats.map((c) => `<button type="button" id="o-${i}-${c}" data-do="own" data-id="${i}" data-v="${c}" aria-pressed="${o === c}">${CATS[c]}</button>`).join('')}</div></li>`).join('')}</ul>` : ''}</div>
        ${d.cats.length ? `<p class="note">${d.cats.map((c) => CATS[c]).join(', ').replace(/, ([^,]*)$/, ' a' + NB + '$1')}. Každá kategorie hraje mezi sebou a${NB}má vlastní pořadí${own ? `. Menší skončí dřív a${NB}její kurt pak zůstane volný` : `, o${NB}kurty se dělí${d.courts < d.cats.length ? `. Aby měla každá svůj, jsou potřeba aspoň ${d.cats.length}` : ''}`}.</p>` : ''}</fieldset></div>
      <fieldset class="card"><legend>Hráči, ${d.players.length} z${NB}${MAX_PLAYERS}</legend>
        <div class="add"><div class="field"><label for="f-text">Přidej jméno, víc jmen odděl čárkou</label><input id="f-text" data-k="text" placeholder="Aleš, Bohouš" autocomplete="off" enterkeyhint="done" value="${esc(d.text)}"${full ? ' disabled' : ''}></div><button type="button" class="btn ghost" data-do="addname"${full ? ' disabled' : ''}>Přidat</button></div>
        ${rest.length ? `<div class="chips">${rest.map((p) => `<button type="button" class="chip" data-do="pick" data-id="${p.id}"${full ? ' disabled' : ''}>+${NB}${esc(p.name)}</button>`).join('')}</div>` : ''}
        ${people}</fieldset></div>
      <div class="sum"><p id="sum"></p><button class="btn" id="save">${old ? 'Uložit změny' : 'Rozlosovat'}</button></div></form></div>`;
  }
  function summary() {
    if (!$('sum') || !draft) return;
    const t = merged();
    const bad = problem(t);
    if (bad) $('sum').textContent = bad;
    else {
      const old = draft.id && find(draft.id);
      const replan = !old || planKey(old) !== planKey(t);
      const ms = replan ? redraw(old, t) : old.matches;
      $('sum').textContent = `${zap(ms.length)}, ${kol(slotsOf({ matches: ms }))}.` + (!old || !replan || onlyCourts(old, t) ? '' : hasFinal(old) && !ms.some((m) => m.final) ? ' Finále se zruší a' + NB + 'zbytek se rozlosuje znovu.' : ' Neodehrané zápasy se rozlosují znovu.');
    }
    $('save').disabled = !!bad;
  }
  function addNames() {
    const names = draft.text.split(/[,;\n]+/).map((s) => s.trim().slice(0, 60)).filter(Boolean);
    let over = false;
    names.forEach((n) => {
      if (draft.players.some((p) => same(name(p.id), n))) return;
      if (draft.players.length >= MAX_PLAYERS) { over = true; return; }
      let p = state.players.find((x) => same(x.name, n));
      if (!p) { p = { id: uid(), name: n }; state.players.push(p); }
      draft.players.push({ id: p.id, cat: catFor(p.id) });
    });
    draft.text = '';
    persist();
    if (over) toast(`Víc než ${MAX_PLAYERS} hráčů se do turnaje nevejde.`, false);
  }
  /* Po přípravě finále jde ještě změnit počet kurtů, aniž by se vrátily zrušené zápasy. */
  const onlyCourts = (old, t) => !!old && hasFinal(old) && planKey({ ...old, courts: t.courts, own: t.own }) === planKey(t);
  function redraw(old, t) {
    if (!onlyCourts(old, t)) return L.plan(t);
    const done = old.matches.filter(L.isPlayed);
    return done.concat(L.place(t, old.matches.filter((m) => !L.isPlayed(m)), done));
  }
  function saveForm() {
    if (draft.text.trim()) addNames();
    const t = merged();
    const bad = problem(t);
    if (bad) { render(); return; }
    t.name = t.name.trim() || 'Turnaj ' + date(t.date);
    const old = draft.id && find(draft.id);
    const replan = !old || planKey(old) !== planKey(t);
    if (!old) t.id = uid();
    change(() => {
      if (replan) t.matches = redraw(old, t).map((m) => (m.id ? m : { id: uid(), ...m }));
      if (old) state.tournaments[state.tournaments.indexOf(old)] = t; else state.tournaments.push(t);
      draft = null;
    });
    view.tab = 'rozpis'; view.show = '';
    const drawn = replan && !(old && onlyCourts(old, t));
    const show = drawn ? drawShow(t) : Promise.resolve();
    go('t-' + t.id);
    show.then(() => toast(!old ? 'Rozlosováno' : drawn ? 'Uloženo a zbytek rozlosován' : 'Uloženo', !!old));
  }
  /* Losování nejbližšího kola jako malá show. */
  function drawShow(t) {
    const todo = t.matches.filter((m) => !L.isPlayed(m) && !m.final);
    const slot = Math.min(...todo.map((m) => m.slot));
    const on = todo.filter((m) => m.slot === slot).sort((a, b) => a.court - b.court);
    const playing = new Set(on.flatMap((m) => [...m.a, ...m.b]));
    return window.Pohyb.losuj({
      title: round(t, slot),
      courts: on.map((m) => { const c = catOf(t, m.a[0]); return { label: `Kurt ${m.court + 1}`, cat: c, catName: c ? CATS[c] : '', a: m.a.map(name), b: m.b.map(name) }; }),
      rest: t.players.filter((p) => p.active && !playing.has(p.id)).map((p) => name(p.id)),
    });
  }

  /* ---------- žebříček ---------- */
  function entries(f) {
    const out = [];
    state.tournaments.filter((t) => (!f.year || t.date.startsWith(f.year)) && (!f.type || t.type === f.type)).forEach((t) => {
      const cats = t.cats.length ? t.cats : [null];
      cats.filter((c) => !f.cat || c === f.cat).forEach((c) => {
        const s = L.standings(t, c);
        s.filter((r) => r.played).forEach((r) => r.ids.forEach((id) => out.push({ t, c, r: { ...r, id }, of: s.filter((x) => x.played).length })));
      });
    });
    return out;
  }
  function totals(f) {
    const by = {};
    const seen = new Set(); /* kdo v turnaji vystřídal parťáka, má v něm dva řádky */
    entries(f).forEach(({ t, r }) => {
      const x = by[r.id] || (by[r.id] = { id: r.id, tours: 0, titles: 0, played: 0, win: 0, draw: 0, loss: 0, setsFor: 0, setsAgainst: 0, gamesFor: 0, gamesAgainst: 0, points: 0 });
      ['played', 'win', 'draw', 'loss', 'setsFor', 'setsAgainst', 'gamesFor', 'gamesAgainst', 'points'].forEach((k) => { x[k] += r.all[k]; });
      if (!seen.has(t.id + ' ' + r.id)) x.tours++;
      seen.add(t.id + ' ' + r.id);
      if (t.done && r.rank === 1) x.titles++;
    });
    return Object.values(by).map((x) => ({ ...x, rate: L.rate(x), games: x.gamesFor - x.gamesAgainst }));
  }
  const ranked = (k, f) => totals(f).sort((a, b) => b[k] - a[k] || b.points - a.points || b.games - a.games || name(a.id).localeCompare(name(b.id), 'cs'));
  function top3(list, k) {
    const val = (x) => ({ points: pl(x.points, 'bod', 'body', 'bodů'), played: zap(x.played), win: pl(x.win, 'výhra', 'výhry', 'výher'), loss: pl(x.loss, 'prohra', 'prohry', 'proher'), rate: pct(x), games: signed(x.games) + NB + 'gemů', tours: pl(x.tours, 'turnaj', 'turnaje', 'turnajů'), titles: x.titles + '×' + NB + 'první' }[k]);
    return list.length < 3 ? '' : `<ol class="top3">${list.slice(0, 3).map((x, i) => `<li${i ? '' : ' class="first"'} style="--n:${Math.max(4, ...name(x.id).split(/\s+/).map((w) => w.length))}"><a href="#h-${x.id}"><i>${i + 1}</i>${nm(x.id)}<span>${val(x)}</span></a></li>`).join('')}</ol>`;
  }
  function ladder() {
    const years = [...new Set(state.tournaments.map((t) => t.date.slice(0, 4)))].sort().reverse();
    if (view.year && !years.includes(view.year)) view.year = '';
    if (!totals({}).length) return top('<h1>Žebříček</h1><p class="lead">Začne se plnit prvním zapsaným výsledkem.</p>', 'stupne');
    const k = view.sort;
    const list = ranked(k, view);
    const sel = (key, label, opts) => pick('v-' + key, label, opts, view[key], `data-view-key="${key}"`);
    const cols = [['points', 'Body'], ['played', 'Zápasy'], ['win', 'Výhry'], ['loss', 'Prohry'], ['rate', 'Úspěšnost'], ['games', 'Gemy'], ['tours', 'Turnaje'], ['titles', '1.' + NB + 'místa']];
    return `${top(`<h1>Žebříček</h1><div class="filters">${sel('year', 'Rok', [['', 'Všechny roky'], ...years.map((y) => [y, y])])}${sel('cat', 'Kategorie', [['', 'Všechny kategorie'], ...Object.entries(CATS).map(([c, l]) => [c, l, c])])}${sel('type', 'Typ', [['', 'Dvouhra i' + NB + 'čtyřhra'], ['single', 'Dvouhra'], ['double', 'Čtyřhra']])}</div>`, 'stupne')}<div class="wrap ladder">${top3(list, k)}
      ${list.length ? `<div class="scroll wide"><table><thead><tr><th></th><th class="name"><span class="vh">Jméno</span></th>${cols.map(([c, l]) => `<th${c === k ? ' aria-sort="descending"' : ''}><button id="o-${c}" data-do="sort" data-v="${c}">${l}</button></th>`).join('')}</tr></thead><tbody>
      ${list.map((x, i) => `<tr class="${i ? '' : 'first'}"><td><i>${i + 1}</i></td><td class="name"><a href="#h-${x.id}">${nm(x.id)}</a></td><td class="big">${x.points}</td><td>${x.played}</td><td>${x.win}</td><td>${x.loss}</td><td>${pct(x)}</td><td>${signed(x.games)}</td><td>${x.tours}</td><td>${x.titles}</td></tr>`).join('')}</tbody></table></div>
      <p class="note">Výhra 2${NB}body, remíza 1. Klepnutím na sloupec změníš řazení. Počítají se i${NB}rozehrané turnaje, 1.${NB}místa až po ukončení.</p>` : `<p class="soft">Žádné odehrané zápasy pro tenhle výběr.</p>`}</div>`;
  }

  /* ---------- hráči ---------- */
  function people() {
    const tot = Object.fromEntries(totals({}).map((x) => [x.id, x]));
    const list = state.players.slice().sort((a, b) => a.name.localeCompare(b.name, 'cs'));
    return `${top('<h1>Hráči</h1>', 'trojice')}<div class="wrap after">${list.length ? `<ul class="people">${list.map((p) => `<li><a href="#h-${p.id}">${nm(p.id)}<span class="soft">${tot[p.id] ? zap(tot[p.id].played) : 'ještě nehrál'}</span></a></li>`).join('')}</ul>` : `<p class="soft">${isAdmin() ? 'Hráče přidáš při zakládání turnaje.' : 'Hráči se tu objeví s' + NB + 'prvním turnajem.'}</p>`}</div>`;
  }

  /* ---------- správce ---------- */
  function login() {
    return `${top(`<h1>Správce</h1><p class="lead">Zakládá turnaje a${NB}zapisuje výsledky. Rozpis a${NB}žebříček vidí každý i${NB}bez hesla.</p>`, 'zidle')}<div class="wrap after"><form id="lf" class="login card">${DEMO ? '<p class="soft">V ukázce heslo není.</p>' : '<div class="field"><label for="l-pass">Heslo</label><input id="l-pass" type="password" autocomplete="current-password" maxlength="72"></div>'}<p class="err" id="lerr" role="alert" hidden></p><button class="btn">Přihlásit</button></form></div>`;
  }
  /* Správce je rozcestník z karet: Hra (kolo na řadě jde zapsat rovnou), Tisk a Nastavení. */
  /* Samolepky do chatu. Na mobilu se dají uložit všechny najednou přes sdílení, na počítači jako ZIP. */
  let packs = null;
  const canPack = () => { try { return matchMedia('(pointer: coarse)').matches && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] }); } catch { return false; } };
  function stickers() {
    const share = !DEMO && canPack();
    if (share && !packs) packs = Promise.all(STICKERS.map(([n]) => fetch(`samolepky/${n}.png`).then((r) => { if (!r.ok) throw 0; return r.blob(); }).then((b) => new File([b], `dvojchyba-${n}.png`, { type: 'image/png' })))).catch(() => { packs = null; return null; });
    const btn = DEMO ? '' : share ? `<button class="btn" data-do="pack">${ico('sdilet')}Uložit všechny</button>` : `<a class="btn" href="samolepky/dvojchyba-samolepky.zip" download>${ico('stahnout')}Stáhnout všechny</a>`;
    return `${top(`<h1>Samolepky</h1><p class="lead">Ulož si je do${NB}fotek. Ve${NB}WhatsAppu pak otevři samolepky, dej Vytvořit a${NB}vyber obrázek.</p>${btn ? `<div class="row">${btn}</div>` : ''}`)}<div class="wrap after"><ul class="nalepky">${STICKERS.map(([n, t]) => `<li><img src="samolepky/${n}.png" width="512" height="512" alt="${t}"></li>`).join('')}</ul><p class="soft">Jednu samolepku uložíš tak, že na${NB}ní podržíš prst, na${NB}počítači pravým tlačítkem.</p></div>`;
  }

  function adminPage() {
    const live = state.tournaments.filter((t) => !t.done).sort(byDate);
    const last = state.tournaments.filter((t) => t.done).sort(byDate)[0];
    const head = top(`<h1>Správce</h1>${DB || DEMO ? '<div class="under"><button class="link" data-do="logout">Odhlásit</button></div>' : ''}`, 'zidle');
    if (ver === null && DB) return `${head}<div class="wrap after"><p class="soft">${offline ? 'Nejde se připojit. Turnaje se načtou samy, až bude internet.' : 'Načítám turnaje…'}</p></div>`;
    const desk = (t) => {
      const next = nextSlot(t);
      const played = t.matches.filter(L.isPlayed).length;
      const ms = next === Infinity ? [] : t.matches.filter((m) => m.slot === next).sort((a, b) => a.court - b.court);
      const say = ms.length ? `Odehráno ${played} z${NB}${t.matches.length}. Výsledek zapíšeš klepnutím na${NB}zápas.` : !t.matches.length ? `Zatím bez zápasů. Hráče přidáš přes Upravit turnaj.` : !hasFinal(t) && L.finals(t).length ? `Základní část je odehraná. V${NB}rozpisu připrav finále, nebo turnaj ukonči.` : `Všechno je odehrané. V${NB}rozpisu turnaj ukonči.`;
      return `<section class="card slot now live"><h3 class="big">${esc(t.name)}</h3><p class="text">${say}</p>${ms.length ? `<h4>${nowTitle(t, next)}</h4>${ms.map((m) => row(t, m, stacked(t))).join('')}` : ''}<div class="row"><a class="btn" href="#t-${t.id}">Otevřít rozpis</a><a class="link" href="#upravit-${t.id}">${ico('upravit')}Upravit turnaj</a>${canOrder(t) ? `<button class="link" data-do="order" data-id="${t.id}">${ico('poradi')}Změnit pořadí</button>` : ''}</div></section>`;
    };
    const pic = (k, img) => `<span class="cat-head k-${k}">${img[0] === '<' ? img : `<img src="img/${img}.webp" alt="">`}</span>`;
    const tile = (href, k, img, h, text) => `<a class="card tile" href="${href}">${pic(k, img)}<h3>${h}</h3><p class="text">${text}</p></a>`;
    const job = (k, img, h, text, btn) => `<section class="card tile">${pic(k, img)}<h3>${h}</h3><p class="text">${text}</p>${btn ? `<div class="row">${btn}</div>` : ''}</section>`;
    const card = (h, inner) => `<section class="card"><h3>${h}</h3>${inner}</section>`;
    /* Řady po třech, zbytek po dvou, ať nikde nezůstane díra. */
    const box = (cls, h, inner, note = '') => `<section class="desk-part ${cls}"><div class="wrap"><div class="head"><h2>${h}</h2>${note ? `<p class="soft">${note}</p>` : ''}</div>${inner}</div></section>`;
    /* Každá část má svoji barvu: pozadí nastavuje třída, obrázky na kartách drží stejný odstín. */
    const part = (cls, h, list, note = '', more = '') => {
      const all = list.filter(Boolean);
      const pairs = all.length === 1 ? 0 : (3 - (all.length % 3)) % 3 * 2;
      return box(cls, h, `<div class="desk">${all.map((x, i) => (all.length === 1 ? x.replace('class="card', 'class="card full') : i >= all.length - pairs ? x.replace('class="card', 'class="card half-w') : x)).join('')}</div>${more}`, note);
    };
    const fresh = tile('#novy', 'hrac', 'hrac', 'Nový turnaj', `Zadej hráče a${NB}kurty, zápasy se rozlosují samy.`);
    const game = live.length
      ? box('s-hra', 'Hra', `<div class="desk">${live.map((t, i) => desk(t) + (i ? '' : fresh)).join('')}</div>`)
      : part('s-hra', 'Hra', [fresh, last && tile(`#t-${last.id}`, 'hrac', 'pohar-kreten', 'Poslední turnaj', `${esc(last.name)}, výsledky a${NB}pořadí.`)]);
    const paper = [...live, last].filter((t) => t && t.matches.length).slice(0, Math.max(1, live.length));
    const off = DEMO ? ' disabled' : '';
    const btn = (what, t, text, i = 'tisk', dis = off) => `<button class="btn ghost" data-do="${what}" data-id="${t.id}"${dis}>${ico(i)}${text}</button>`;
    const print = paper.length ? part('s-tisk', 'Tisk', [
      job('hrac', 'sit', 'Rozpis', paper.length > 1 ? `Na${NB}A4 na${NB}šířku, s${NB}okénky na${NB}výsledky.` : `${esc(paper[0].name)}. Na${NB}A4 na${NB}šířku, s${NB}okénky na${NB}výsledky.`, paper.map((t) => btn('papersheet', t, paper.length > 1 ? esc(t.name) : 'Vytisknout rozpis')).join('')),
      job('hrac', '<b class="nap">Kurt'+NB+'1</b>', 'Cedule na' + NB + 'kurty', `Velké číslo na${NB}plot, pro každý kurt jedna A4.`, paper.map((t) => btn('papersigns', t, paper.length > 1 ? esc(t.name) : 'Vytisknout cedule')).join('')),
      job('hrac', 'pohar-kreten', 'Diplomy', last && winnersOf(last).length ? `${esc(last.name)}. Pro vítěze a${NB}jeden za${NB}účast.` : 'Budou, až ukončíš první turnaj.', last && winnersOf(last).length ? btn('paperdip', last, 'Vytisknout diplomy') : ''),
    ], DEMO ? 'V' + NB + 'ukázce se tisknout nedá.' : '') : '';
    const chat = part('s-chat', 'Do' + NB + 'chatu', [
      job('kreten', 'vitez', 'Výsledky', last && winnersOf(last).length ? `${esc(last.name)}. Vítězové a${NB}pořadí na${NB}jednom obrázku.` : 'Bude, až ukončíš první turnaj.', last && winnersOf(last).length ? btn('picture', last, 'Otevřít obrázek', 'sdilet', '') : ''),
      job('kreten', '<img src="samolepky/out.png" alt="">', 'Samolepky', `Devět kreseb do${NB}WhatsAppu. Najde je každý i${NB}dole v${NB}merchi.`, `<a class="btn ghost" href="#samolepky">Otevřít samolepky</a>`),
    ]);
    /* Data jsou v databázi, soubor je jen pro jistotu. V ukázce není co zálohovat. */
    const save = DEMO ? '' : `<div class="row save"><button class="link" data-do="export">Stáhnout zálohu</button><button class="link" data-do="import">Nahrát zálohu</button></div>`;
    const setup = part('s-nast', 'Nastavení', [
      state.players.length ? tile('#hraci', 'hraten', 'hraten', 'Hráči', `${pl(state.players.length, 'hráč', 'hráči', 'hráčů')}. Přezdívku změníš v${NB}profilu.`) : '',
      DB && card('Změnit heslo', `<form id="cf" class="login"><div class="field"><label for="c-old">Současné heslo</label><input id="c-old" type="password" autocomplete="current-password" maxlength="72"></div><div class="field"><label for="c-new">Nové heslo, aspoň 8${NB}znaků</label><input id="c-new" type="password" autocomplete="new-password" maxlength="72"></div><p class="err" id="lerr" role="alert" hidden></p><button class="btn ghost">Změnit heslo</button></form><p class="note">Ostatní přihlášená zařízení se odhlásí.</p>`),
      !DEMO && card(`Appka v${NB}mobilu`, `<p class="text">Web si dej na plochu a${NB}otevře se jako appka, i${NB}bez signálu.</p><p class="text">Na iPhonu klepni v${NB}Safari na Sdílet a${NB}Přidat na plochu. Na Androidu otevři v${NB}Chromu nabídku se třemi tečkami a${NB}vyber Přidat na plochu.</p>${DB ? `<p class="text">Na iPhonu se v${NB}appce přihlas ještě jednou.</p>` : ''}`),
    ], '', save);
    return `${head}${game}${print}${chat}${setup}`;
  }
  const WHY = { heslo: 'Heslo nesedí.', pokusy: 'Moc pokusů. Zkus to za 15' + NB + 'minut.', kratke: 'Nové heslo musí mít aspoň 8' + NB + 'znaků.', prihlaseni: 'Přihlášení vypršelo, přihlas se znovu.' };
  async function submitAccess(form) {
    const err = (m) => { $('lerr').textContent = m; $('lerr').hidden = !m; };
    const btn = form.querySelector('.btn');
    if (btn.disabled) return;
    const enter = () => { const to = back || 'spravce'; back = ''; go(to); };
    if (DEMO) { demoAdmin = true; enter(); return; }
    err('');
    btn.disabled = true;
    try {
      if (form.id === 'lf') {
        const x = await rpc('prihlasit', { p_heslo: $('l-pass').value });
        if (!x.ok) err(WHY[x.duvod]); else { setToken(x.token); enter(); sync(); }
      } else {
        const x = await rpc('zmen_heslo', { p_token: token, p_stare: $('c-old').value, p_nove: $('c-new').value });
        if (x.ok) { form.reset(); toast('Heslo změněno', false); } else if (x.duvod === 'prihlaseni') { setToken(null); render(); toast(WHY.prihlaseni, false); } else err(x.duvod === 'heslo' ? 'Současné heslo nesedí.' : WHY[x.duvod]);
      }
    } catch { err('Nejde se připojit. Zkus to znovu.'); }
    btn.disabled = false;
  }

  function person(p) {
    const e = entries({}).filter((x) => x.r.id === p.id).sort((a, b) => byDate(a.t, b.t));
    const x = totals({}).find((y) => y.id === p.id);
    const vs = {};
    const by = {};
    state.tournaments.forEach((t) => t.matches.filter(L.isPlayed).forEach((m) => {
      const inA = m.a.includes(p.id);
      if (!inA && !m.b.includes(p.id)) return;
      const o = L.outcome(m) * (inA ? 1 : -1);
      const add = (to, id) => { const v = to[id] || (to[id] = { n: 0, w: 0, l: 0 }); v.n++; if (o > 0) v.w++; if (o < 0) v.l++; };
      (inA ? m.b : m.a).forEach((id) => add(vs, id));
      (inA ? m.a : m.b).forEach((id) => id !== p.id && add(by, id));
    }));
    const table = (h, who, o, order) => `<section class="card"><h2>${h}</h2><table><thead><tr><th class="name"><span class="vh">${who}</span></th><th>Zápasy</th><th>Výhry</th><th>Prohry</th></tr></thead><tbody>${Object.entries(o).sort((a, b) => order(a[1], b[1]) || name(a[0]).localeCompare(name(b[0]), 'cs')).map(([id, v]) => `<tr><td class="name"><a href="#h-${id}">${nm(id)}</a></td><td>${v.n}</td><td>${v.w}</td><td>${v.l}</td></tr>`).join('')}</tbody></table></section>`;
    const used = state.tournaments.some((t) => t.players.some((q) => q.id === p.id));
    return `${top(`${title(p.name)}${x ? `<p class="lead stats">${zap(x.played)}, ${x.win ? pl(x.win, 'výhra', 'výhry', 'výher') : 'žádná výhra'}${x.draw ? ', ' + pl(x.draw, 'remíza', 'remízy', 'remíz') : ''}, ${x.loss ? pl(x.loss, 'prohra', 'prohry', 'proher') : 'žádná prohra'}. Úspěšnost ${pct(x)}${x.titles ? ', ' + pl(x.titles, 'první místo', 'první místa', 'prvních míst') : ''}.</p>` : '<p class="lead">Zatím bez odehraného zápasu.</p>'}`)}<div class="wrap">
      <div class="two">${e.length ? `<section class="card"><h2>Turnaje</h2><table><thead><tr><th class="name"><span class="vh">Turnaj</span></th><th>Výhry</th><th>Místo</th></tr></thead><tbody>${e.map(({ t, c, r, of }) => `<tr><td class="name" ><a href="#t-${t.id}">${esc(t.name)}</a><span class="soft when">${date(t.date)}${c ? catTag(c) : ''}</span></td><td>${r.all.win} z${NB}${r.all.played}</td><td class="big">${t.done ? r.rank + '. z' + NB + of : 'hraje se'}</td></tr>`).join('')}</tbody></table></section>
      ${table('Proti komu', 'Soupeř', vs, (a, b) => b.n - a.n)}${Object.keys(by).length ? table('S kým', 'Parťák', by, (a, b) => b.w - a.w || a.l - b.l) : ''}` : ''}</div>
      ${isAdmin() ? `<div class="row"><button class="link" data-do="rename" data-id="${p.id}">${ico('upravit')}Přejmenovat</button>${used ? '' : `<button class="link" data-do="delplayer" data-id="${p.id}">Smazat hráče</button>`}</div>` : ''}</div>`;
  }

  /* ---------- dialogy ---------- */
  function openMatch(t, m) {
    const isNew = !m;
    const pairs = L.fixed(t);
    const units = pairs ? L.teams(t) : t.players;
    const act = units.filter((p) => p.active).map((p) => p.id);
    const size = pairs ? 1 : L.sideSize(t);
    const as = (s) => (pairs ? [L.teamKey(t, s)] : s);
    const people = (s) => s.flatMap((id) => id.split('|'));
    if (isNew) m = { id: null, slot: slotsOf(t), court: 0, a: people(act.slice(0, size)), b: people(act.slice(size, size * 2)), sets: null };
    if (isNew && act.length < size * 2) { toast('Nejdřív přidej hráče.', false); return; }
    box = { kind: 'match', t, m, isNew };
    const ids = units.map((p) => p.id).filter((id) => act.includes(id) || as(m.a).concat(as(m.b)).includes(id));
    const who = (key, i, cur) => pick(`d-${key}${i}`, pairs ? 'Dvojice' : 'Hráč', ids.map((id) => [id, esc(teamText(id))]), cur);
    const sets = m.sets || [];
    const n = Math.max(m.final && t.sets === 2 ? 3 : t.sets, sets.length); /* finále nesmí skončit 1:1 na sety */
    const label = (i) => (n > 1 ? `${i + 1}. set` : 'gemy');
    const slots = Math.max(slotsOf(t), m.slot + 1) + (isNew ? 0 : 1);
    const edit = `<div class="grid${pairs ? ' duo-pick' : ''}">${as(m.a).map((id, i) => who('a', i, id)).join('')}${as(m.b).map((id, i) => who('b', i, id)).join('')}
      ${pick('d-slot', 'Kolo', Array.from({ length: slots }, (_, i) => [i, kolo(i)]), m.slot)}
      ${pick('d-court', 'Kurt', Array.from({ length: Math.max(t.courts, m.court + 1) }, (_, i) => [i, `Kurt ${i + 1}`]), m.court)}</div>`;
    const side = (s) => `<div>${s.map((id) => `<span>${esc(name(id))}</span>`).join('')}</div>`;
    dlg.innerHTML = isNew ? `<form method="dialog" id="df"><h2>Přidat zápas</h2><p class="soft" style="margin-top:4px">${size === 2 ? 'První dvojice proti druhé.' : 'Kdo proti komu, kdy a' + NB + 'kde.'}</p>${edit}<p class="err" id="derr" role="alert" hidden></p><div class="end"><button type="button" class="btn ghost" data-do="close">Zrušit</button><button class="btn">Přidat</button></div></form>`
      : `<form method="dialog" id="df"><h2>${round(t, m.slot)}, kurt ${m.court + 1}</h2><div class="score"><div class="names">${side(m.a)}${side(m.b)}</div>
      ${Array.from({ length: n }, (_, i) => `<div class="set">${n > 1 ? `<span>${label(i)}</span>` : ''}<input id="d-x${i}" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="${label(i)}, ${esc(m.a.map(name).join(' a '))}" value="${sets[i] ? sets[i][0] : ''}"><input id="d-y${i}" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="${label(i)}, ${esc(m.b.map(name).join(' a '))}" value="${sets[i] ? sets[i][1] : ''}"></div>`).join('')}</div>
      <p class="err" id="derr" role="alert" hidden></p>
      <div class="end"><button type="button" class="btn ghost" data-do="close">Zrušit</button><button class="btn">Uložit výsledek</button></div>
      <details><summary>Změnit ${pairs ? 'dvojice' : 'hráče'}, kolo nebo kurt</summary>${edit}<div class="row"><button type="button" class="btn ghost" data-do="moved">Uložit změnu</button><button type="button" class="link" data-do="delmatch">Smazat zápas</button></div></details>
      ${sets.length ? '<button type="button" class="link" data-do="clearscore">Smazat výsledek</button>' : ''}</form>`;
    dlg.showModal();
    const f = $('d-x0');
    if (f) { f.focus(); f.select(); }
  }
  const dialogError = (m) => { $('derr').textContent = m; $('derr').hidden = false; };
  /* Zapíše do zápasu to, co je v rozbalených výběrech. Vrátí text chyby. */
  function readMatch() {
    const { t, m } = box;
    const pick = (k) => [0, 1].flatMap((i) => ($('d-' + k + i) ? $('d-' + k + i).value.split('|') : []));
    const next = { slot: Number($('d-slot').value), court: Number($('d-court').value), a: pick('a'), b: pick('b') };
    const all = next.a.concat(next.b);
    if (new Set(all).size < all.length) return { err: 'Stejný hráč je v zápase dvakrát.' };
    for (const o of t.matches) {
      if (o.id === m.id || o.slot !== next.slot) continue;
      if (o.court === next.court) return { err: `Kurt ${o.court + 1} už je obsazený (${kolo(o.slot)}).` };
      const hit = all.find((id) => o.a.concat(o.b).includes(id));
      if (hit) return { err: `${name(hit)} už hraje na kurtu ${o.court + 1} (${kolo(o.slot)}).` };
    }
    return { next };
  }
  function readScore() {
    const sets = [];
    const n = dlg.querySelectorAll('.set').length;
    for (let i = 0; i < n; i++) {
      const x = $('d-x' + i).value.trim();
      const y = $('d-y' + i).value.trim();
      if (!x && !y) continue;
      if (!/^\d{1,2}$/.test(x) || !/^\d{1,2}$/.test(y)) return { err: n > 1 ? `Doplň gemy obou stran v${NB}${i + 1}. setu.` : 'Doplň gemy obou stran.' };
      sets.push([Number(x), Number(y)]);
    }
    return sets.length ? { sets } : { err: n > 1 ? 'Zadej gemy aspoň v' + NB + 'jednom setu.' : 'Zadej gemy obou stran.' };
  }
  function openText(kind, title, body, label) {
    box = { kind };
    dlg.innerHTML = `<form method="dialog" id="df"><h2 style="margin-bottom:14px">${title}</h2>${body}<p class="err" id="derr" role="alert" hidden></p><div class="end"><button type="button" class="btn ghost" data-do="close">Zrušit</button><button class="btn">${label}</button></div></form>`;
    dlg.showModal();
  }
  function submitDialog() {
    if (box.kind === 'photo') { savePhoto(); return; }
    if (box.kind === 'order') { saveOrder(); return; }
    if (box.kind === 'match') {
      const { t, m, isNew } = box;
      if (isNew) {
        const { err, next } = readMatch();
        if (err) return dialogError(err);
        dlg.close();
        return change(() => t.matches.push({ id: uid(), ...next, sets: null }), 'Zápas přidán');
      }
      const { err, sets } = readScore();
      if (err) return dialogError(err);
      if (m.final && !L.outcome({ sets })) return dialogError(t.sets > 1 ? 'Finále musí mít vítěze. Doplň rozhodující set.' : 'Finále musí mít vítěze, dohrajte ještě jeden gem.');
      dlg.close();
      return change(() => { m.sets = sets; }, 'Výsledek uložen');
    }
    if (box.kind === 'final') {
      const t = here();
      dlg.close();
      const list = t && !hasFinal(t) ? L.finals(t) : [];
      if (!list.length) return;
      /* Pevné id: když finále připraví dva správci naráz, po sloučení nebude dvakrát. */
      return change(() => { t.matches = t.matches.filter(L.isPlayed).concat(list.map(({ cat, tie, ...m }) => ({ id: `${t.id}-f-${cat || 'x'}`, ...m }))); view.show = ''; view.tab = 'rozpis'; }, 'Finále je připravené');
    }
    if (box.kind === 'rename') {
      const n = $('d-name').value.trim();
      const p = state.players.find((x) => x.id === box.id);
      if (!n) return dialogError('Zadej jméno.');
      if (state.players.some((x) => x !== p && same(x.name, n))) return dialogError(`${n} už v seznamu je.`);
      dlg.close();
      return change(() => { p.name = n; }, 'Přejmenováno');
    }
    if (box.kind === 'import') {
      let s = null;
      try { s = clean(JSON.parse($('d-text').value)); } catch { /* chyba se ukáže níž */ }
      if (!s) return dialogError('Tohle není záloha z tohohle webu. Vyber soubor stažený přes Stáhnout zálohu.');
      dlg.close();
      if (DB) delete s.demo;
      return change(() => { state = s; draft = null; }, 'Záloha nahrána');
    }
  }

  /* ---------- obrázek do chatu ---------- */
  function pictureOf(t) {
    const final = (c) => t.matches.find((m) => m.final && L.isPlayed(m) && (!c || t.players.find((p) => p.id === m.a[0])?.cat === c));
    const score = (m) => m.sets.map(([p, q]) => (L.outcome(m) > 0 ? `${p}:${q}` : `${q}:${p}`)).join(',' + NB);
    const cats = t.cats.length ? t.cats : [null];
    const anyFinal = t.matches.some((m) => m.final);
    return {
      name: t.name,
      about: about(t).slice(0, -1),
      winners: winnersOf(t).map(({ c, w }) => ({ cat: c, text: w.map((r) => teamText(r.id)).join(w[0].ids.length > 1 ? ', ' : ' a' + NB).replaceAll(' a' + NB, ' A' + NB), label: [wonAs(t, c, w), ...(final(c) ? [`Finále${NB}${score(final(c))}`] : [])] })),
      tables: cats.map((c) => ({ cat: c, label: c && CATS[c], rows: L.standings(t, c).filter((r) => r.played).slice(0, c ? 3 : 5).map((r) => ({ rank: r.rank, names: r.ids.map(name), points: anyFinal ? '' : pl(r.points, 'bod', 'body', 'bodů') })) })).filter((x) => x.rows.length),
    };
  }
  /* Pořadí zápasů jako fronta písniček: zápas se chytí za úchyt a přetáhne. Kola se po každém přesunu hned přepočítají,
     do turnaje se zapíšou až tlačítkem Uložit pořadí. */
  /* přeskládat jde jen to, co se ještě nehrálo, a jen když je co s čím prohodit */
  const canOrder = (t) => t.matches.filter((m) => !L.isPlayed(m) && !m.final).length > 1;
  function openOrder(t) {
    box = { kind: 'order', id: t.id, t: JSON.parse(JSON.stringify(t)), hit: '' };
    dlg.innerHTML = `<form method="dialog" id="df"><h2>Pořadí zápasů</h2><p class="crop-help">Chyť zápas za úchyt a${NB}přetáhni ho, kam potřebuješ.</p><ol class="queue" id="queue"></ol><div class="end stay"><p class="err" id="derr" role="status" hidden></p><button type="button" class="btn ghost" data-do="close">Zrušit</button><button class="btn" id="d-save" disabled>Uložit pořadí</button></div></form>`;
    drawQueue();
    dlg.showModal();
    dlg.scrollTop = 0;
    const list = $('queue');
    list.onpointerdown = (e) => {
      const li = e.target.closest('li[data-q]');
      if (li && e.button === 0 && (e.pointerType === 'mouse' || e.target.closest('.grip'))) dragQueue(li, e);
    };
    list.onkeydown = (e) => {
      const li = e.target.closest('.grip') && e.target.closest('li');
      const up = e.key === 'ArrowUp';
      if (!li || (!up && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      /* Soused ze stejného kola na jiném kurtu nic nezmění, proto se zkouší další, dokud se zápas opravdu nepohne. */
      const id = li.dataset.q;
      const row = () => list.querySelector(`[data-q="${id}"]`);
      const state = () => [...list.querySelectorAll('li[data-q]')].map((q) => q.dataset.q + q.dataset.s).join();
      const was = state();
      for (let k = 1; state() === was; k++) {
        const all = [...list.querySelectorAll('li[data-q]')];
        const by = all[all.indexOf(row()) + (up ? -k : k)];
        if (!by) break;
        by[up ? 'before' : 'after'](row());
        dropQueue(id, Number(by.dataset.s));
      }
      row().querySelector('.grip').focus();
    };
  }
  const waiting = (t) => t.matches.filter((m) => !L.isPlayed(m) && !m.final).sort((a, b) => a.slot - b.slot || a.court - b.court);
  function drawQueue() {
    const { t } = box;
    const next = nextSlot(t);
    let last = null;
    const side = (ids) => ids.map(nm).join(' a' + NB);
    $('queue').innerHTML = waiting(t).map((m) => {
      const h = m.slot !== last ? `<li class="turn" data-s="${m.slot}">${round(t, m.slot)}${m.slot === next ? ', na' + NB + 'řadě' : ''}</li>` : '';
      last = m.slot;
      const c = catOf(t, m.a[0]);
      return `${h}<li data-q="${m.id}" data-s="${m.slot}"${c ? ` class="q-${c}"` : ''}><span>${side(m.a)} <i>vs</i> ${side(m.b)}<small>Kurt ${m.court + 1}${c ? ', ' + CATS[c] : ''}</small></span><button type="button" class="grip" aria-label="Přesunout zápas ${esc(m.a.map(name).join(' a '))} proti ${esc(m.b.map(name).join(' a '))}, šipkami nahoru a dolů">${ico('uchyt')}</button></li>`;
    }).join('');
  }
  /* Zapíše nové pořadí do rozpracovaného rozpisu a nechá řádky dojet na místo. */
  function dropQueue(id, slot) {
    const list = $('queue');
    const was = new Map([...list.querySelectorAll('li[data-q]')].map((li) => [li.dataset.q, li.getBoundingClientRect().top]));
    const m0 = box.t.matches.find((m) => m.id === id);
    const clash = box.t.matches.filter((m) => m.slot === slot && m.id !== id).flatMap((m) => m.a.concat(m.b)).find((p) => m0.a.includes(p) || m0.b.includes(p));
    box.t.matches = L.reorder(box.t, [...was.keys()], id, slot);
    const m1 = box.t.matches.find((m) => m.id === id);
    drawQueue();
    $('d-save').disabled = false;
    $('derr').hidden = !(clash && m1.slot > slot);
    $('derr').textContent = clash && m1.slot > slot ? `${name(clash)} už v tom kole hraje, zápas je proto v${NB}dalším volném.` : '';
    if (calm.matches) return;
    list.querySelectorAll('li[data-q]').forEach((li) => {
      const d = (was.get(li.dataset.q) || 0) - li.getBoundingClientRect().top;
      if (Math.abs(d) > 1) li.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 260, easing: IN });
    });
  }
  function dragQueue(li, e) {
    e.preventDefault();
    const list = $('queue');
    const rows = [...list.children];
    const top0 = list.getBoundingClientRect().top;
    const at = rows.map((r) => { const b = r.getBoundingClientRect(); return { top: b.top - top0, h: b.height }; });
    const from = rows.indexOf(li);
    const grab = e.clientY - li.getBoundingClientRect().top;
    let y = e.clientY;
    let to = from;
    let raf = 0;
    li.setPointerCapture(e.pointerId);
    li.classList.add('held');
    list.classList.add('moving');
    const place = () => {
      const top = y - grab - list.getBoundingClientRect().top;
      const mid = top + at[from].h / 2;
      li.style.transform = `translateY(${top - at[from].top}px)`;
      to = from;
      /* první řádek je nadpis kola, nad něj se nic nepřesouvá */
      while (to > 1 && mid < at[to - 1].top + at[to - 1].h / 2) to--;
      while (to < rows.length - 1 && mid > at[to + 1].top + at[to + 1].h / 2) to++;
      rows.forEach((r, i) => { if (i !== from) r.style.transform = i > from && i <= to ? `translateY(${-at[from].h}px)` : i < from && i >= to ? `translateY(${at[from].h}px)` : ''; });
    };
    /* u kraje okna se seznam sám posouvá */
    const roll = () => {
      const b = dlg.getBoundingClientRect();
      const foot = dlg.querySelector('.stay').getBoundingClientRect().top;
      const d = y < b.top + 70 ? y - b.top - 70 : y > foot - 50 ? y - foot + 50 : 0;
      if (d) { dlg.scrollTop += Math.max(-14, Math.min(14, d / 5)); place(); }
      raf = requestAnimationFrame(roll);
    };
    roll();
    li.onpointermove = (m) => { y = m.clientY; place(); };
    const end = (ok) => {
      cancelAnimationFrame(raf);
      li.onpointermove = li.onpointerup = li.onpointercancel = null;
      const here = li.getBoundingClientRect().top;
      rows.forEach((r) => { r.style.transform = ''; });
      li.classList.remove('held');
      list.classList.remove('moving');
      if (!ok || to === from) return;
      rows[to][to > from ? 'after' : 'before'](li);
      let head = li.previousElementSibling;
      while (head && !head.classList.contains('turn')) head = head.previousElementSibling;
      li.style.transform = `translateY(${here - li.getBoundingClientRect().top}px)`;
      dropQueue(li.dataset.q, Number(head.dataset.s));
    };
    li.onpointerup = () => end(true);
    li.onpointercancel = () => end(false);
  }
  function saveOrder() {
    const { id, t: plan } = box;
    dlg.close();
    const t = find(id);
    if (!t) return;
    /* mezitím mohl někdo zapsat výsledek, takže se přepíše jen místo zápasů, které pořád čekají */
    const spot = new Map(plan.matches.map((m) => [m.id, m]));
    change(() => {
      t.matches.forEach((m) => { const p = spot.get(m.id); if (p && !L.isPlayed(m)) { m.slot = p.slot; m.court = p.court; } });
      t.matches.sort((a, b) => a.slot - b.slot || a.court - b.court);
    }, 'Pořadí je uložené');
  }
  /* Fotka na kartu turnaje. V okně je rovnou celá karta, tažením se posune výřez. */
  function openPhoto(t) {
    const f = t.photo && !window.Fotky.lost(t.photo.id) ? t.photo : null;
    box = { kind: 'photo', t, data: null, src: f && window.Fotky.now(f.id), x: f ? f.x : 50, y: f ? f.y : 35, old: f };
    drawPhoto();
    dlg.showModal();
    if (f && !box.src) { const mine = box; window.Fotky.get(f.id, loadPhoto).then((d) => { if (d && box === mine && !mine.data) { mine.src = d; drawPhoto(); } }, () => {}); }
  }
  function drawPhoto() {
    const { t, src } = box;
    const file = '<input type="file" id="d-photo" class="vh" accept="image/*">';
    dlg.innerHTML = `<form method="dialog" id="df"><h2>Fotka na kartě</h2>${src
      ? `<div class="crop" id="crop" tabindex="0" role="group" aria-label="Výřez fotky, posouvá se tažením nebo šipkami"><ul class="reel">${ticket({ ...t, photo: null })}</ul></div><p class="crop-help">Tažením posuneš, co z${NB}fotky bude vidět.</p><div class="row">${file}<label class="link" for="d-photo">Vybrat jinou</label>${box.old ? '<button type="button" class="link" data-do="nophoto">Odebrat fotku</button>' : ''}</div>`
      : `<p class="crop-help">Bude na kartě mezi turnaji. Uvidí ji každý, kdo web otevře.</p>${file}<label class="drop" for="d-photo">${ico('fotka')}<b>Vybrat fotku</b></label>`}
      <p class="err" id="derr" role="alert" hidden></p><div class="end"><button type="button" class="btn ghost" data-do="close">Zrušit</button><button class="btn" id="d-save"${src ? '' : ' disabled'}>Uložit fotku</button></div></form>`;
    if (!src) return;
    const crop = $('crop');
    crop.querySelector('a').inert = true;
    const img = crop.querySelector('.scene img');
    const show = () => { img.style.objectPosition = `${box.x}% ${box.y}%`; };
    /* o kolik procent se výřez posune na jeden pixel prstu */
    const nudge = (dx, dy) => {
      const k = Math.max(img.clientWidth / img.naturalWidth, img.clientHeight / img.naturalHeight);
      const go = (v, d, over) => (over > 1 ? Math.min(100, Math.max(0, v - d / over * 100)) : v);
      box.x = go(box.x, dx, img.naturalWidth * k - img.clientWidth);
      box.y = go(box.y, dy, img.naturalHeight * k - img.clientHeight);
      show();
    };
    img.src = src;
    show();
    let at = null;
    crop.onpointerdown = (e) => { if (at) return; at = { id: e.pointerId, x: e.clientX, y: e.clientY }; crop.setPointerCapture(e.pointerId); };
    crop.onpointermove = (e) => { if (!at || e.pointerId !== at.id) return; nudge(e.clientX - at.x, e.clientY - at.y); at.x = e.clientX; at.y = e.clientY; };
    crop.onpointerup = crop.onpointercancel = () => { at = null; };
    crop.onkeydown = (e) => { const d = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key]; if (d) { e.preventDefault(); nudge(...d); } };
  }
  async function pickPhoto(file) {
    const mine = box;
    try {
      const d = await window.Fotky.shrink(file);
      if (box !== mine || !dlg.open) return;
      Object.assign(box, { data: d, src: d, x: 50, y: 35 });
      drawPhoto();
    } catch { if (box === mine && dlg.open) dialogError('Tuhle fotku se nepodařilo otevřít. Zkus jinou, nejlíp JPG.'); }
  }
  async function savePhoto() {
    const mine = box;
    const spot = { x: Math.round(mine.x), y: Math.round(mine.y) };
    let id = mine.old && mine.old.id;
    if (mine.data) {
      id = 'f' + Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, '0')).join('');
      $('d-save').disabled = true;
      $('d-save').textContent = 'Ukládám';
      let why = '';
      if (DB) {
        try { const r = await rpc('fotka_uloz', { p_token: token, p_id: id, p_data: mine.data }); if (!r.ok) why = r.duvod === 'prihlaseni' ? 'Přihlášení vypršelo. Přihlas se znovu a zkus to ještě jednou.' : 'Tuhle fotku se nepodařilo uložit. Zkus jinou.'; } catch { why = 'Fotku se nepodařilo odeslat. Zkontroluj internet a zkus to znovu.'; }
      }
      if (why) { if (box === mine && dlg.open) { $('d-save').disabled = false; $('d-save').textContent = 'Uložit fotku'; dialogError(why); } return; }
      await window.Fotky.keep(id, mine.data);
      if (box !== mine || !dlg.open) return;
    }
    dlg.close();
    const t = find(mine.t.id);
    if (t) change(() => { t.photo = { id, ...spot }; }, 'Fotka je na kartě');
  }
  async function openPicture(t) {
    const mine = box = { kind: 'picture' };
    dlg.innerHTML = `<form method="dialog" id="df"><h2 style="margin-bottom:18px">Obrázek do chatu</h2><div class="shot"><p role="status">Kreslím obrázek</p></div><p class="err" id="derr" role="alert" hidden></p><div class="end"><button type="button" class="btn ghost" data-do="close">Zavřít</button></div></form>`;
    dlg.showModal();
    try {
      const cv = await window.obrazekVysledku(pictureOf(t));
      const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
      if (box !== mine || !dlg.open) return;
      const file = new File([blob], (t.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'turnaj') + '.png', { type: 'image/png' });
      mine.file = file;
      const can = !!(navigator.canShare && navigator.canShare({ files: [file] }));
      dlg.querySelector('.shot').innerHTML = `<img src="${cv.toDataURL('image/png')}" alt="Výsledky turnaje ${esc(t.name)}">`;
      const touch = matchMedia('(pointer: coarse)').matches;
      if (DEMO) dlg.querySelector('.shot').insertAdjacentHTML('afterend', `<p class="note">${touch ? 'Podrž obrázek prstem' : 'Klikni na obrázek pravým tlačítkem'} a${NB}ulož si ho.</p>`);
      else dlg.querySelector('.end').insertAdjacentHTML('beforeend', can ? `<button type="button" class="btn" data-do="send">${ico('sdilet')}Poslat</button>` : `<button type="button" class="btn" data-do="savepic">${ico('stahnout')}Stáhnout</button>`);
    } catch { if (box === mine && dlg.open) dialogError('Obrázek se nepodařilo nakreslit. Zkus to znovu.'); }
  }
  const download = (blob, file) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  /* ---------- akce ---------- */
  /* Tohle smí každý, ostatní akce jen správce. */
  const OPEN = ['slide', 'picture', 'pack', 'send', 'savepic', 'tab', 'sort', 'print', 'diplom', 'close', 'retry'];
  const here = () => find((location.hash.match(/^#t-(.+)$/) || [])[1]);
  const act = {
    undo() { if (!undo) return; state = JSON.parse(undo); undo = null; draft = null; persist(); $('toast').hidden = true; render(); },
    demo() { change(() => { state = window.demoData(); }, 'Ukázka načtena'); },
    wipe() { change(() => { state = empty(); draft = null; }, 'Smazáno'); },
    tab(b) {
      view.tab = b.dataset.v;
      render();
      const box = app.querySelector('.split');
      if (box.getBoundingClientRect().top < 0) scrollTo({ top: box.getBoundingClientRect().top + scrollY, behavior: 'instant' });
    },
    slide(b) { const u = b.closest('section').querySelector('.reel'); const step = u.children[1] ? u.children[1].offsetLeft - u.children[0].offsetLeft : u.clientWidth; u.scrollBy({ left: Number(b.dataset.v) * step * Math.max(1, Math.floor(u.clientWidth / step)), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); },
    sort(b) { view.sort = b.dataset.v; render(); },
    match(b) { const t = find(b.dataset.t); openMatch(t, t.matches.find((m) => m.id === b.dataset.id)); },
    newmatch() { openMatch(here(), null); },
    round() {
      const t = here();
      const ms = L.extraRound(t);
      if (!ms.length) return toast('Na další kolo je málo hráčů.', false);
      change(() => t.matches.push(...ms.map((m) => ({ id: uid(), ...m }))), 'Kolo přidáno');
    },
    final() {
      const t = here();
      const left = t.matches.filter((m) => !L.isPlayed(m)).length;
      const list = L.finals(t).reverse();
      const ties = list.filter((f) => f.tie);
      const without = t.cats.filter((c) => !list.some((f) => f.cat === c));
      openText('final', 'Připravit finále', `<ul class="duel">${list.map((f) => `<li>${catTag(f.cat)}<p>${f.a.map(nm).join(' a' + NB)}${f.a.length > 1 ? '<br>' : ''} <span>proti</span> ${f.b.map(nm).join(' a' + NB)}</p></li>`).join('')}</ul>
        ${without.length ? `<p class="note">Bez finále: ${without.map((c) => CATS[c]).join(', ')}. Je tam málo hráčů, nebo ještě nehráli.</p>` : ''}
        ${ties.map((f) => `<p class="note">${f.tie.map((id) => esc(teamText(id))).join(', ').replace(/, ([^,]*)$/, ' a' + NB + '$1')} mají stejné skóre. ${L.fixed(t) ? 'Dvojice' : 'Hráče'} ve finále změníš klepnutím na zápas.</p>`).join('')}
        ${left ? `<p class="note strong">Základní část tím skončí a${NB}${pl(left, 'nedohraný zápas', 'nedohrané zápasy', 'nedohraných zápasů')} se zruší.</p>` : ''}`, 'Připravit finále');
    },
    finish() {
      const t = here();
      const left = t.matches.filter((m) => !L.isPlayed(m)).length;
      change(() => { t.done = true; }, left ? `Ukončeno, nedohráno: ${zap(left)}` : 'Turnaj ukončen');
    },
    reopen() { const t = here(); change(() => { t.done = false; }, 'Turnaj je znovu otevřený'); },
    deltour() { const t = here(); change(() => { state.tournaments = state.tournaments.filter((x) => x !== t); }); go('turnaje'); toast('Turnaj smazán'); },
    print() { press(false); },
    diplom() {
      app.querySelectorAll('.dip-n').forEach(fitName);
      press(true);
    },
    /* Tisk ze stránky správce: papír se přidá na konec stránky, na obrazovce není vidět. */
    papersheet(el) { const t = find(el.dataset.id); view.show = ''; paper(printSheet(t, t.done ? t.matches.filter(L.isPlayed) : t.matches)); inked(act.print); },
    papersigns(el) { paper(signs(find(el.dataset.id))); inked(act.diplom); },
    async pack() { const files = packs && await packs; if (!files) return toast('Samolepky se nepodařilo načíst. Zkus to znovu.', false); navigator.share({ files }).catch(() => {}); },
    paperdip(el) { paper(diplomas(find(el.dataset.id))); inked(act.diplom); },
    retry() { offline = false; render(); sync(); },
    logout() {
      if (DB && dirty()) return toast('Poslední změny se ještě neuložily, zkus to za chvíli.', false);
      if (DB) rpc('odhlasit', { p_token: token }).catch(() => {});
      setToken(null);
      demoAdmin = false;
      draft = null;
      undo = null;
      go('turnaje');
    },
    close() { dlg.close(); },
    clearscore() { const { m } = box; dlg.close(); change(() => { m.sets = null; }, 'Výsledek smazán'); },
    moved() { const { err, next } = readMatch(); if (err) return dialogError(err); const { m } = box; dlg.close(); change(() => Object.assign(m, next), 'Zápas změněn'); },
    delmatch() { const { t, m } = box; dlg.close(); change(() => { t.matches = t.matches.filter((x) => x !== m); }, 'Zápas smazán'); },
    set(b) {
      const { k, v } = b.dataset;
      if (k === 'cats') {
        draft.cats = CAT_SETS[v].slice();
        draft.own = null;
        draft.players.forEach((p) => { if (!draft.cats.includes(p.cat)) p.cat = catFor(p.id); });
        draftTeams().forEach((p) => join(...p.id.split('|')));
      } else draft[k] = k === 'sets' ? Number(v) : k === 'pairs' || k === 'byCat' ? v === 'true' : v;
      render();
    },
    step(b) { const lim = { perPlayer: [1, 19], courts: [1, 8] }[b.dataset.k]; draft[b.dataset.k] = Math.min(lim[1], Math.max(lim[0], draft[b.dataset.k] + Number(b.dataset.v))); if (b.dataset.k === 'courts') draft.own = null; render(); },
    own(b) { draft.own = merged().own; draft.own[Number(b.dataset.id)] = b.dataset.v; render(); },
    addname() { addNames(); render(); $('f-text').focus(); },
    pick(b) { draft.players.push({ id: b.dataset.id, cat: catFor(b.dataset.id) }); render(); },
    unpick(b) { split(b.dataset.id); draft.lone = null; draft.players = draft.players.filter((p) => p.id !== b.dataset.id); render(); },
    cat(b) { b.dataset.id.split('|').forEach((id) => { inDraft(id).cat = b.dataset.v; }); render(); },
    mate(b) {
      const { id } = b.dataset;
      if (draft.lone && draft.lone !== id && inDraft(draft.lone)) { join(draft.lone, id); draft.lone = null; } else draft.lone = draft.lone === id ? null : id;
      render();
    },
    splitpair(b) { split(b.dataset.id.split('|')[0]); render(); },
    /* Losuje hlavně uvnitř kategorií, do smíšené dvojice jdou až ti, kdo zbyli. */
    drawpairs() {
      const taken = draftTeams().flatMap((p) => p.id.split('|'));
      const rest = draft.players.filter((p) => !taken.includes(p.id)).map((p) => ({ p, r: Math.random() })).sort((x, y) => x.r - y.r).map(({ p }) => p);
      const left = [...draft.cats, null].flatMap((c) => {
        const g = rest.filter((p) => (draft.cats.includes(p.cat) ? p.cat : null) === c);
        while (g.length > 1) join(g.pop().id, g.pop().id);
        return g;
      });
      while (left.length > 1) join(left.pop().id, left.pop().id);
      draft.lone = null;
      render();
    },
    rename(b) { openText('rename', 'Přejmenovat hráče', `<input id="d-name" maxlength="60" aria-label="Jméno" value="${esc(name(b.dataset.id))}">`, 'Přejmenovat'); box.id = b.dataset.id; },
    delplayer(b) { change(() => { state.players = state.players.filter((p) => p.id !== b.dataset.id); }); go('hraci'); toast('Hráč smazán'); },
    export() {
      download(new Blob([JSON.stringify(state)], { type: 'application/json' }), `tenis-zaloha-${today()}.json`);
    },
    picture(el) { const t = el.dataset.id ? find(el.dataset.id) : here(); if (t) openPicture(t); },
    order(el) { const t = find(el.dataset.id) || here(); if (t) openOrder(t); },
    photo() { const t = here(); if (t) openPhoto(t); },
    nophoto() { const t = find(box.t.id); dlg.close(); if (t) change(() => { t.photo = null; }, 'Fotka je z karty pryč'); },
    send() { navigator.share({ files: [box.file] }).then(() => dlg.close(), (e) => { if (e.name !== 'AbortError') act.savepic(); }); },
    savepic() { download(box.file, box.file.name); },
    import() { openText('import', 'Nahrát zálohu', `<p style="margin-bottom:12px">Nahradí všechno, co tu teď je.</p><input id="d-file" type="file" accept=".json,application/json" aria-label="Soubor se zálohou"><p class="soft" style="margin:12px 0 6px">Nebo vlož zkopírovaný text:</p><textarea id="d-text" rows="4" aria-label="Text zálohy"></textarea>`, 'Nahrát'); },
  };

  /* ---------- pohyb ----------
     Stránka se vykresluje celá znovu, proto se porovná stav před a po a rozpohybuje se jen to, co se změnilo:
     zapsaný výsledek, pořadí v tabulce, postup turnaje a nové kolo na řadě. Platí to i pro diváka, kterému výsledek přišel sám. */
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const IN = 'cubic-bezier(.23, 1, .32, 1)';
  const MOVE = 'cubic-bezier(.77, 0, .175, 1)';
  let shown = null;
  function look() {
    const s = { hash: location.hash, done: new Set(), rows: {}, now: '', cup: !!app.querySelector('.hero.cup') };
    app.querySelectorAll('.court.done').forEach((c) => s.done.add(c.dataset.m));
    app.querySelectorAll('tr[data-r]').forEach((r) => { s.rows[r.dataset.r] = r.offsetTop; });
    const now = app.querySelector('.slot.now h2, .slot.now h3, .band-now h2');
    if (now) s.now = now.textContent;
    return s;
  }
  function move() {
    const was = shown;
    const is = shown = look();
    window.Pohyb.uklid();
    if (!was || was.hash !== is.hash) window.Pohyb.zij(true);
    if (!was || was.hash !== is.hash || calm.matches || document.hidden || !app.animate) return;
    if (is.cup && !was.cup) { scrollTo(0, 0); window.Pohyb.oslava(app.querySelector('.hero.cup .kresba')); return; }
    if ([...is.done].filter((m) => !was.done.has(m)).length === 1) window.Pohyb.cvak();
    app.querySelectorAll('.court.done').forEach((c) => {
      if (was.done.has(c.dataset.m) || was.done.size + 3 <= is.done.size) return;
      if (c.classList.contains('hot')) window.Pohyb.vyskok(c, (c.className.match(/k-(\w+)/) || [])[1]);
      c.querySelectorAll('.pts').forEach((p) => p.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: IN }));
    });
    app.querySelectorAll('tr[data-r]').forEach((r) => {
      const by = was.rows[r.dataset.r] - r.offsetTop;
      if (by) r.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 480, easing: MOVE });
    });
    if (was.now && is.now && was.now !== is.now) {
      app.querySelectorAll('.court.hot').forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: i * 60, easing: IN, fill: 'backwards' }));
    }
  }

  /* ---------- merch ---------- */
  /* Fotky a stojan mají 12 MB, proto se sekce načte až při prvním otevření. Potom zůstane, jak ji člověk nechal. */
  let merch = null;
  function openMerch() {
    if (window.__stojanZnovu) { location.reload(); return; }
    if (merch) return;
    const box = $('merch-app');
    box.innerHTML = `<div class="uvod"><div class="w"><div class="t"><h1>Merch</h1><p>Logo pro celou partu a${NB}výbava pro Kreténa roku.</p></div></div><div class="stojan"></div></div>`;
    const file = (tag, o) => new Promise((ok, no) => { document.head.append(Object.assign(document.createElement(tag), o, { onload: ok, onerror: no })); });
    merch = Promise.all([file('link', { rel: 'stylesheet', href: 'merch/merch.css' }), file('script', { src: 'merch/merch.js' })])
      .then(() => { window.Merch(box); if (!box.hidden) settle(); })
      .catch(() => { merch = null; box.innerHTML = `<div class="ti"><div class="wrap"><h1>Merch</h1><p class="lead">Bez signálu se neotevře, načítá se z${NB}internetu. Turnaje a${NB}výsledky fungují dál.</p></div></div>`; });
  }

  /* ---------- vykreslení ---------- */
  /* Odkaz na něco, co tu není. Stejně vypadá 404.html pro špatnou adresu. */
  function lost(kind) {
    const what = kind === 't' || kind === 'upravit' ? `Tenhle turnaj tu není. Někdo ho nejspíš smazal.` : kind === 'h' ? `Tenhle hráč tu není. Někdo ho nejspíš smazal.` : `Tahle stránka neexistuje. V${NB}odkazu je asi překlep.`;
    return `<div class="lost"><div class="wrap"><h1>To je out!</h1><p class="lead">${what}</p><a class="btn" href="#turnaje">Zpátky na turnaje</a></div><img src="img/sit.webp" alt=""></div>`;
  }
  function render() {
    const h = decodeURIComponent(location.hash.slice(1)) || 'turnaje';
    const keep = document.activeElement && app.contains(document.activeElement) ? document.activeElement.id : '';
    const caret = keep && document.activeElement.type === 'text' ? document.activeElement.selectionStart : null;
    const [, kind, id] = h.match(/^(t|h|upravit)-(.+)$/) || [null, h, null];
    let html;
    const admin = isAdmin();
    if (!admin && /^(novy|upravit)$/.test(kind)) back = h;
    if (kind === 'spravce' || (!admin && back === h)) html = admin ? adminPage() : login();
    else if (kind === 'novy') { if (!draft || draft.id) draft = newDraft(); html = form(); }
    else if (kind === 'upravit' && find(id)) { if (!draft || draft.id !== id) draft = editDraft(find(id)); html = form(); }
    else if (kind === 't' && find(id)) html = tournament(find(id));
    else if (kind === 'h' && state.players.some((p) => p.id === id)) html = person(state.players.find((p) => p.id === id));
    else if (kind === 'zebricek') html = ladder();
    else if (kind === 'hraci') html = people();
    else if (kind === 'samolepky') html = stickers();
    else if (kind === 'historie' && !(DB && ver === null)) html = archive();
    else if (kind === 'merch') html = '';
    else if (h === 'turnaje' || (DB && ver === null)) html = home();
    else html = lost(kind);
    app.innerHTML = html;
    app.hidden = kind === 'merch';
    $('merch-app').hidden = !app.hidden;
    if (app.hidden) openMerch();
    const head = app.hidden ? { textContent: 'Merch' } : app.querySelector('h1');
    document.title = kind === 'turnaje' || !head ? 'Dvojchyba' : head.textContent + ' | Dvojchyba';
    app.querySelectorAll('[data-view-key]').forEach((s) => { s.value = view[s.dataset.viewKey]; });
    const nav = kind === 'zebricek' ? 'zebricek' : kind === 'hraci' || kind === 'h' ? 'hraci' : kind === 'merch' || kind === 'samolepky' ? 'merch' : kind === 'spravce' || $('lf') ? 'spravce' : kind === 'historie' || (kind === 't' && find(id) && find(id).done) ? 'historie' : 'turnaje';
    document.querySelectorAll('nav a, .key').forEach((a) => { if (a.hash === '#' + nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (keep && $(keep)) { $(keep).focus({ preventScroll: true }); if (caret !== null) try { $(keep).setSelectionRange(caret, caret); } catch { /* typ bez výběru */ } }
    summary();
    reels();
    photos();
    window.Pohyb.dopad(app.querySelector('.fivebox'));
    move();
    settle();
  }
  function settle() {
    if (want !== null && want <= document.documentElement.scrollHeight - innerHeight) { scrollTo({ top: want, behavior: 'instant' }); want = null; }
  }

  addEventListener('resize', () => app.querySelectorAll('.reel').forEach(edge));
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (b && !b.disabled && (isAdmin() || OPEN.includes(b.dataset.do))) act[b.dataset.do](b);
  });
  document.addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (k && draft) { draft[k] = e.target.value; summary(); }
    if (e.target.id === 'd-photo' && e.target.files[0]) pickPhoto(e.target.files[0]);
    if (e.target.id === 'd-file' && e.target.files[0]) e.target.files[0].text().then((s) => { $('d-text').value = s; });
  });
  document.addEventListener('change', (e) => { const k = e.target.dataset.viewKey; if (k) { view[k] = e.target.value; render(); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'f-text') { e.preventDefault(); act.addname(); } });
  document.addEventListener('submit', (e) => { e.preventDefault(); if (/^[lc]f$/.test(e.target.id)) submitAccess(e.target); else if (e.target.id === 'tf') saveForm(); else submitDialog(); });
  $('rok').textContent = new Date().getFullYear();

  /* Místo na stránce: každý krok v historii má svůj klíč. Zpět vrátí tam, kde člověk skončil, nový odkaz začíná nahoře. */
  const SPOTS = 'saja-tenis-mista';
  let spots = {};
  let spot = '';
  let want = null;
  try { spots = JSON.parse(sessionStorage.getItem(SPOTS)) || {}; history.scrollRestoration = 'manual'; } catch { /* bez paměti začne každá stránka nahoře */ }
  function arrive() {
    const known = history.state && history.state.spot;
    spot = known || Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    if (!known) try { history.replaceState({ spot }, ''); } catch { /* bez historie */ }
    return known ? spots[spot] || 0 : 0;
  }
  const bar = document.querySelector('.top');
  const keep = () => { if (want === null) spots[spot] = Math.round(scrollY); };
  addEventListener('scroll', keep, { passive: true });
  addEventListener('click', keep, true); /* vytížený telefon posun ohlásí až po klepnutí */
  addEventListener('pagehide', () => { keep(); try { sessionStorage.setItem(SPOTS, JSON.stringify(Object.fromEntries(Object.entries(spots).slice(-60)))); } catch { /* plné úložiště */ } });
  ['wheel', 'touchstart', 'keydown'].forEach((n) => addEventListener(n, () => { want = null; }, { passive: true }));
  $('nahoru').addEventListener('click', () => scrollTo({ top: 0, behavior: calm.matches ? 'instant' : 'smooth' }));
  /* Trojice v patičce vykoukne, až se k ní poprvé dojede. */
  const end = document.querySelector('.end');
  if (!calm.matches && window.IntersectionObserver) {
    end.classList.add('dole');
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { end.classList.remove('dole'); io.disconnect(); } }, { threshold: .6 });
    io.observe(end);
  }
  bar.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && a.hash && a.hash === location.hash) scrollTo({ top: 0, behavior: calm.matches ? 'instant' : 'smooth' }); });

  /* Přechod mezi stránkami. Karta turnaje se zvětší do jeho hlavičky a při návratu zase zmenší. */
  const card = (hash) => { const c = [...app.querySelectorAll('.reel .card')].find((x) => x.hash === hash); if (!c) return null; const r = c.getBoundingClientRect(); return r.bottom > 80 && r.top < innerHeight && r.right > 0 && r.left < innerWidth ? c : null; };
  const front = () => { const h = app.querySelector('.hero, .ti'); return h && h.getBoundingClientRect().bottom > 80 ? h : null; };
  let from = location.hash;
  let trip = null;
  function cross(swap) {
    const old = from;
    from = location.hash;
    /* U merche ne: snímek celého stojanu by přepnutí brzdil. */
    if (!document.startViewTransition || calm.matches || document.hidden || document.querySelector('.los') || app.hidden || from === '#merch') return swap();
    if (trip) trip.skipTransition();
    const out = /^#t-/.test(from) ? card(from) : null;
    const start = out || (/^#t-/.test(old) ? front() : null);
    if (start) start.style.viewTransitionName = 'karta';
    const t = trip = document.startViewTransition(() => {
      if (start) start.style.viewTransitionName = '';
      swap();
      const end = !start ? null : out ? front() : card(old);
      if (end) end.style.viewTransitionName = 'karta';
      t.finished.finally(() => { if (end) end.style.viewTransitionName = ''; if (trip === t) trip = null; });
    });
    t.ready.catch(() => {});
  }
  window.addEventListener('hashchange', () => {
    document.documentElement.classList.remove('na-diplom');
    if (dlg.open) dlg.close();
    if (!/^#(novy|upravit)/.test(location.hash)) draft = null;
    if (!/^#(novy|upravit|spravce)/.test(location.hash)) back = '';
    const y = arrive();
    want = null;
    cross(() => { render(); scrollTo({ top: y, behavior: 'instant' }); bar.classList.toggle('small', y > 28); });
  });
  /* druhá otevřená karta: v prohlížeči přebere uložený stav, u databáze jen přihlášení */
  window.addEventListener('storage', (e) => {
    if (DB) { if (e.key === TOKEN) { token = local.get(TOKEN); if (!token) draft = null; render(); } return; }
    if (e.key !== KEY) return;
    const s = clean(local.get(KEY));
    if (s && !dlg.open) { state = s; undo = null; render(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  window.addEventListener('online', () => sync());
  const goal = want = arrive() || null;
  let still = true; /* dokud člověk stránkou sám nepohne */
  ['wheel', 'touchstart', 'keydown', 'hashchange'].forEach((n) => addEventListener(n, () => { still = false; }, { passive: true }));
  /* prohlížeč umí stránku po načtení ještě odskočit nahoru, i když se vrací odjinud */
  addEventListener('pageshow', (e) => { const y = e.persisted ? spots[spot] : goal; if (y && (still || e.persisted)) requestAnimationFrame(() => requestAnimationFrame(() => { if (Math.abs(scrollY - y) > 2) scrollTo({ top: y, behavior: 'instant' }); })); });
  render();
  sync();

  /* Otevření bez signálu. Nová verze webu se stáhne na pozadí a nasadí, až se nic nevyplňuje. */
  if (!DEMO && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
    let fresh = false;
    const had = !!navigator.serviceWorker.controller;
    const swap = () => { if (fresh && !dlg.open && !draft && !$('lf') && !$('cf')) location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', () => { fresh = had; });
    navigator.serviceWorker.register('sw.js').then((r) => {
      document.addEventListener('visibilitychange', () => { if (!document.hidden) { swap(); r.update().catch(() => {}); } });
      window.addEventListener('hashchange', swap);
    }, () => {});
  }
})();
