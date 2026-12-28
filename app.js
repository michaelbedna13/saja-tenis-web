(function () {
  'use strict';
  const L = window.Tenis;
  const $ = (id) => document.getElementById(id);
  const app = $('app');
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
          perPlayer: num(t.perPlayer, 1, 30), courts: num(t.courts, 1, 20), sets: num(t.sets || Math.min(3, mostSets(t.matches)), 1, 3), done: !!t.done,
          cats: (t.cats || []).filter((c) => CATS[c]),
          players: t.players.map((p) => ({ id: pid(p.id), active: !!p.active, cat: CATS[p.cat] ? p.cat : null })),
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
  let view = { tab: 'rozpis', show: '', year: '', type: '', cat: '', sort: 'points', past: false };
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
  /* Jméno do nadpisů: dlouhá slova se sáznou užším řezem, aby se nelámala uprostřed. */
  const nm = (id) => `<b${name(id).split(/\s+/).some((w) => w.length > 11) ? ' class="long"' : ''}>${esc(name(id))}</b>`;
  /* Kresba se namaluje jen při prvním zobrazení, pohár u každého turnaje zvlášť. */
  const drawn = {};
  const art = (file, cls) => {
    const key = file === 'cup' ? file + location.hash : file;
    if (!drawn[key]) drawn[key] = Date.now();
    return `<img class="${cls}" src="img/${file}.svg${!calm.matches && Date.now() - drawn[key] < 2500 ? '#draw' : ''}" alt="">`;
  };
  const icon = (file) => `<img class="icon" src="img/i-${file}.svg" alt="">`;
  const pct = (r) => (r.played ? Math.round(L.rate(r) * 100) + NB + '%' : '·');
  const signed = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '0');
  const catTag = (c) => (c ? `<span class="cat c-${c}">${CATS[c]}</span>` : '');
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
    if ((first || before !== JSON.stringify(clean(state))) && !$('lf') && !$('cf')) render();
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
  function toast(msg, canUndo = true) {
    $('toast').innerHTML = `<span>${esc(msg)}</span>${canUndo ? '<button class="link" data-do="undo">Vrátit</button>' : ''}`;
    $('toast').hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { $('toast').hidden = true; }, 7000);
  }

  /* Hlavní nadpis. Delší názvy a dlouhá slova dostanou menší stupeň, aby se nelámaly uprostřed. */
  const title = (text) => {
    const word = Math.max(...text.split(/\s+/).map((w) => w.length));
    return `<h1 class="${word > 13 || text.length > 34 ? 'xs' : word > 9 || text.length > 20 ? 'sm' : ''}">${esc(text)}</h1>`;
  };

  /* ---------- turnaje ---------- */
  const winnersOf = (t) => (t.cats.length ? t.cats : [null]).map((c) => ({ c, w: L.standings(t, c).filter((r) => r.rank === 1 && r.played) })).filter((x) => x.w.length);

  function facts(t) {
    const on = t.players.filter((p) => p.active || t.matches.some((m) => m.a.concat(m.b).includes(p.id))).length;
    return [date(t.date), t.type === 'double' ? 'čtyřhra' : 'dvouhra', ...(t.sets > 1 ? [`na${NB}${t.sets}${NB}sety`] : []), hra(on)].join(', ');
  }

  /* Celá věta pod nadpis: kdy, co a kolik lidí hraje. */
  function about(t, more = '') {
    const [y, m, d] = t.date.split('-').map(Number);
    const day = new Date(y, m - 1, d).toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/(\d+\.) /, '$1' + NB);
    const on = t.players.filter((p) => p.active || t.matches.some((x) => x.a.concat(x.b).includes(p.id))).length;
    return `${day[0].toUpperCase() + day.slice(1)}, ${t.type === 'double' ? 'čtyřhra' : 'dvouhra'}${t.sets > 1 ? ` na${NB}${t.sets}${NB}sety` : ''}, ${hra(on)}${more}.`;
  }

  function home() {
    const live = state.tournaments.filter((t) => !t.done).sort(byDate);
    const done = state.tournaments.filter((t) => t.done).sort(byDate);
    const t = live[0];
    const left = t ? t.matches.length - t.matches.filter(L.isPlayed).length : 0;
    const admin = isAdmin();
    if (ver === null && DB) return `<div class="wrap"><div class="hero"><div>${offline ? `<h1 class="sm">Nejde se připojit</h1><p class="lead">Zkontroluj internet, rozpis se načte sám.</p><div class="row"><button class="btn go" data-do="retry">Zkusit znovu</button></div>` : '<h1 class="sm">Načítám turnaje…</h1>'}</div>${art('hero', 'draw')}</div></div>`;
    const say = t ? (left ? `Odehráno je ${t.matches.length - left} z${NB}${t.matches.length} zápasů.` : admin ? (!hasFinal(t) && L.finals(t).length ? 'Základní část je odehraná. Připrav finále, nebo turnaj ukonči.' : 'Všechno je odehrané, zbývá turnaj ukončit.') : 'Všechno je odehrané, čeká se na vyhlášení.')
      : !admin ? 'Až správce založí turnaj, uvidíš tu rozpis i' + NB + 'výsledky.'
      : done.length ? 'Zadej hráče a' + NB + 'kurty, zápasy se rozlosují samy.' : 'Zadej hráče a' + NB + 'kurty. Zápasy se rozlosují samy, ty jen zapisuješ výsledky.';
    const buttons = (t ? `<a class="btn go" href="#t-${t.id}">Otevřít rozpis</a>` : '') + (admin ? `<a class="btn ${t ? 'ghost' : 'go'}" href="#novy">Nový turnaj</a>${t || done.length || DB || DEMO ? '' : '<button class="btn ghost" data-do="demo">Zkusit ukázku</button>'}` : '');
    const hero = `<div class="hero"><div>${title(t ? t.name : done.length ? 'Kdy se hraje příště?' : admin ? 'Připrav první turnaj' : 'Zatím se nehraje')}<p class="lead">${t ? about(t) + ' ' : ''}${say}</p>
      ${buttons ? `<div class="row">${buttons}</div>` : ''}${state.demo ? `<p class="demo">Ukázka s vymyšlenými jmény. ${admin ? '<button class="link" data-do="wipe">Smazat a začít načisto</button>' : '<a href="#spravce">Přepnout na správce</a>'}</p>` : ''}</div>${art('hero', 'draw')}</div>`;
    const line = (x) => `<li><a href="#t-${x.id}"><span class="soft">${date(x.date)}</span><b>${esc(x.name)}</b>
      <span class="winners">${x.done ? winnersOf(x).map(({ c, w }) => `<span>${c ? catTag(c) : w.length > 1 ? 'Vítězové' : 'Vítěz'} ${w.map((r) => esc(name(r.id))).join(' a' + NB)}</span>`).join('') || 'Bez výsledků' : 'Rozehráno'}</span></a></li>`;
    return `<div class="wrap">${hero}${t ? upNext(t) : ''}
      ${live.length > 1 ? `<section><h2>Další rozehrané</h2><ul class="hist">${live.slice(1).map(line).join('')}</ul></section>` : ''}
      ${done.length || t ? `<div class="duo"><section><div class="head"><h2>Historie</h2></div>${done.length ? `<ul class="hist">${done.map(line).join('')}</ul>` : '<p class="soft">Tady se objeví každý ukončený turnaj i s vítězi.</p>'}</section>${topFive()}</div>` : ''}</div>`;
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
    const ms = t.matches.filter((m) => m.slot === s && !L.isPlayed(m)).sort((a, b) => a.court - b.court);
    return `<section class="band-now"><h2>Na řadě je ${round(t, s).replace('Fin', 'fin')}</h2><div class="courts fit">${ms.map((m) => matchCard(t, m, true)).join('')}</div></section>`;
  }
  function topFive() {
    const list = ranked('points', {}).slice(0, 5);
    if (!list.length) return '';
    const pts = (x) => pl(x.points, 'bod', 'body', 'bodů');
    return `<section class="tint"><div class="head"><h2>Žebříček</h2><a href="#zebricek">Celý žebříček</a></div><ol class="five">${list.map((x, i) => `<li${i ? '' : ' class="first"'}><a href="#h-${x.id}"><i>${i + 1}</i>${nm(x.id)}<span>${pts(x)}</span></a></li>`).join('')}</ol></section>`;
  }

  /* Zápas: dvě jména pod sebou a vpravo gemy, stejně jako na papíře. */
  function matchCard(t, m, hot) {
    const p = L.isPlayed(m);
    const o = p ? L.outcome(m) : 0;
    const side = (ids, i, win) => `<span class="half${win ? ' won' : ''}${ids.includes(view.show) ? ' me' : ''}"><span class="who">${ids.map(nm).join('')}</span>${p ? `<span class="pts">${m.sets.map((q) => `<i${q[i] > q[1 - i] ? ' class="up"' : ''}>${q[i]}</i>`).join('')}</span>` : ''}</span>`;
    const say = `Kurt ${m.court + 1}, ${round(t, m.slot)}: ${m.a.map(name).join(' a ')} proti ${m.b.map(name).join(' a ')}, ${p ? 'výsledek ' + m.sets.map((s) => s.join(':')).join(', ') : 'zapsat výsledek'}`;
    const admin = isAdmin();
    return `<${admin ? 'button' : 'div'} data-m="${m.id}" class="court ${p ? 'done' : hot ? 'hot' : ''}" style="--c:${m.court + 1}"${admin ? ` data-do="match" data-t="${t.id}" data-id="${m.id}" aria-label="${esc(say)}"` : ''}><span class="tag"><span>Kurt ${m.court + 1}</span>${catTag(catOf(t, m.a[0]))}</span>${side(m.a, 0, o > 0)}${side(m.b, 1, o < 0)}${p || !admin || !hot ? '' : '<span class="ask">Zapsat</span>'}</${admin ? 'button' : 'div'}>`;
  }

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
    let plan = '';
    let past = '';
    let pastCount = 0;
    const fold = !t.done && !view.show && next !== Infinity;
    for (let s = 0; s < slotsOf(t); s++) {
      const ms = shown.filter((m) => m.slot === s).sort((a, b) => a.court - b.court);
      if (!ms.length) continue;
      const on = new Set(t.matches.filter((m) => m.slot === s).flatMap((m) => m.a.concat(m.b)));
      const off = active.filter((p) => !on.has(p.id)).map((p) => esc(name(p.id)));
      const phase = t.done ? '' : s === next ? 'now' : ms.every(L.isPlayed) ? 'past' : '';
      const last = ms.every((m) => m.final);
      const block = `<div class="slot ${phase}${last ? ' fin' : ''}"><div class="when"><h3>${last ? icon('cup') : ''}${round(t, s)}${phase === 'now' ? (last && ms.length === 1 && t.cats.length ? ', na' + NB + 'řadě' : ' je na' + NB + 'řadě') : ''}</h3></div>
        <div class="courts${view.show || t.courts > 4 ? '' : ' fix' + Math.max(2, t.courts)}">${ms.map((m) => matchCard(t, m, s === next)).join('')}</div>
        ${off.length && !last && !view.show && phase === 'now' ? `<p class="off">Volno: ${off.join(', ')}</p>` : ''}</div>`;
      if (fold && phase === 'past' && s < next) { past += block; pastCount++; } else if (last && t.done) plan = block + plan; else plan += block;
    }
    if (past) plan = `<details class="fold"${view.past ? ' open' : ''}><summary>Odehraná kola: ${pastCount}</summary>${past}</details>${plan}`;
    const opts = `<option value="">Všechny zápasy</option>${t.cats.map((c) => `<option value="${c}">Kategorie ${CATS[c]}</option>`).join('')}${t.players.map((p) => [p.id, name(p.id)]).sort((a, b) => a[1].localeCompare(b[1], 'cs')).map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}`;
    const tables = (t.cats.length ? t.cats : [null]).map((c) => `<div class="panel${c ? ' p-' + c : ''}">${c ? `<h3>${catTag(c)}</h3>` : ''}${standTable(t, c)}</div>`).join('');
    const champs = winnersOf(t);
    const head = t.done
      ? `<div class="hero cup"><div>${title(t.name)}<p class="lead">${about(t, ', ' + zap(played))}</p><div class="champs">${champs.map(({ c, w }) => `<p>${c ? catTag(c) : `<span>${w.length > 1 ? 'Vítězové' : 'Vítěz'}</span>`}<b>${w.map((r) => esc(name(r.id))).join(' a' + NB)}</b></p>`).join('') || '<p>Bez výsledků</p>'}</div>${admin ? '<button class="link" data-do="reopen">Znovu otevřít turnaj</button>' : ''}</div>${art('cup', 'draw')}</div>`
      : `<div class="intro"><div>${title(t.name)}<p class="lead">${about(t, ` na${NB}${t.courts}${NB}${t.courts > 1 ? 'kurtech' : 'kurtu'}`)}</p></div><div class="prog"><p>Odehráno ${played} z${NB}${total} zápasů</p><div class="bar" style="--p:${total ? played / total * 100 : 0}%"></div>
        ${admin ? `<div class="row">${canFinal && next === Infinity ? '<button class="btn go wide-btn" data-do="final">Připravit finále</button>' : ''}<button class="btn${next === Infinity && !canFinal ? ' go' : ' ghost'}" data-do="finish"${played ? '' : ' disabled'}>Ukončit turnaj</button><a class="btn ghost" href="#upravit-${t.id}">Upravit turnaj</a></div>` : ''}</div></div>${art('band', 'band')}`;
    return `<div class="wrap">${head}
      <div class="tabs seg">${[['rozpis', 'Rozpis'], ['poradi', 'Pořadí']].map(([k, l]) => `<button data-do="tab" data-v="${k}" aria-pressed="${view.tab === k}">${l}</button>`).join('')}</div>
      <div class="split${view.show ? ' lit' : ''}" data-view="${view.tab}"><section class="plan"><div class="head"><h2>Rozpis zápasů</h2><div class="row"><select id="show" data-view-key="show" aria-label="Které zápasy zobrazit" style="width:auto">${opts}</select>${shown.length && !DEMO ? `<button class="btn plain" data-do="print">${icon('print')}Vytisknout</button>` : ''}</div></div>
        ${plan || '<p class="soft">Žádné zápasy.' + (admin ? ' Hráče přidáš tlačítkem Upravit turnaj.' : '') + '</p>'}
        ${t.done || !admin || fin ? '' : `<div class="row more"><button class="btn plain" data-do="round">${icon('plus')}Přidat kolo</button><button class="btn plain" data-do="newmatch">${icon('plus')}Přidat zápas</button>${canFinal && next !== Infinity ? `<button class="btn plain" data-do="final">${icon('cup')}Přeskočit na finále</button>` : ''}</div>`}
      </section><section class="side"><h2>Pořadí</h2>${tables}<p class="note">Výhra 2${NB}body, remíza 1. Při shodě ${t.sets > 1 ? `rozhodují sety a${NB}potom gemy` : 'rozhoduje rozdíl gemů'}.${fin ? ` O${NB}prvním místě rozhoduje finále, čísla v${NB}tabulce jsou ze základní části.` : ''}</p></section></div>
      ${admin ? '<section><button class="link" data-do="deltour">Smazat turnaj</button></section>' : ''}</div>${printSheet(t, shown)}`;
  }

  /* Rozpis na papír, A4 na šířku: řádky jsou kola, sloupce kurty, prázdná okénka se dopisují rukou. */
  function printSheet(t, shown) {
    if (!shown.length) return '';
    const cols = shown.reduce((n, m) => Math.max(n, m.court + 1), t.courts);
    const slots = [...new Set(shown.map((m) => m.slot))].sort((a, b) => a - b);
    const boxes = Math.max(t.sets, mostSets(shown));
    /* Zápasy se rozdělí na stránky rovnoměrně a řádky se natáhnou, aby byl papír využitý. */
    const perPage = Math.ceil(slots.length / Math.ceil(slots.length / (cols > 5 || (t.type === 'double' && cols > 2) ? 9 : 13)));
    const h = Math.min(26, 160 / perPage);
    const line = Math.min(cols < 5 ? 8 : 6.5, (h - (t.cats.length ? 5 : 2.4)) / 2 - (cols > 3 ? 1.2 : 0)); /* rezerva na dvouřádková jména */
    const font = Math.min(cols < 4 ? 17 : cols < 5 ? 14 : cols < 6 ? 12 : 10, line * 2.5);
    const box = boxes === 1 ? Math.max(9, line * 1.6) : cols < 5 ? Math.max(6, line * 1.1) : 4.6;
    const side = (m, ids, i) => `<div class="ps-side"><span>${ids.map(nm).join(', ')}</span>${Array.from({ length: boxes }, (_, k) => `<i>${m.sets && m.sets[k] ? m.sets[k][i] : ''}</i>`).join('')}</div>`;
    const cell = (m) => (m ? `<td>${t.cats.length ? `<div class="ps-cat">${catTag(catOf(t, m.a[0]))}</div>` : ''}${side(m, m.a, 0)}${side(m, m.b, 1)}</td>` : '<td></td>');
    const who = CATS[view.show] ? `, kategorie ${CATS[view.show]}` : view.show ? `, zápasy: ${esc(name(view.show))}` : '';
    return `<table class="sheet${cols > 5 ? ' tight' : ''}" style="--h:${h.toFixed(2)}mm;--l:${line.toFixed(2)}mm;--f:${font.toFixed(1)}pt;--b:${box.toFixed(2)}mm"><colgroup><col class="ps-time">${'<col>'.repeat(cols)}</colgroup><thead><tr><th colspan="${cols + 1}"><div class="ps-head">${icon('racket')}<b>${esc(t.name)}</b><span>${facts(t)}${who}</span></div></th></tr>
      <tr><th>Kolo</th>${Array.from({ length: cols }, (_, i) => `<th>Kurt ${i + 1}</th>`).join('')}</tr></thead>
      <tbody>${slots.map((s) => `<tr><th>${shown.filter((m) => m.slot === s).every((m) => m.final) ? '<small>Finále</small>' : s + 1 + '.'}</th>${Array.from({ length: cols }, (_, c) => cell(shown.find((m) => m.slot === s && m.court === c))).join('')}</tr>`).join('')}</tbody></table>`;
  }

  function standTable(t, c) {
    const plan = {};
    t.matches.filter((m) => !m.final).forEach((m) => m.a.concat(m.b).forEach((i) => { plan[i] = (plan[i] || 0) + 1; }));
    const rows = L.standings(t, c).filter((r) => plan[r.id] || t.players.find((p) => p.id === r.id).active);
    return `<table><thead><tr><th></th><th class="name"><span class="vh">Jméno</span></th><th>Zápasy</th>${t.sets > 1 ? '<th>Sety</th>' : ''}<th>Gemy</th><th>Body</th></tr></thead><tbody>${rows.map((r) => {
      const gone = !t.players.find((p) => p.id === r.id).active;
      return `<tr data-r="${r.id}" class="${r.rank === 1 && r.played ? 'first' : ''}"><td>${r.played ? `<i>${r.rank}.</i>` : ''}</td><td class="name"><a href="#h-${r.id}">${nm(r.id)}</a>${gone ? ' <span class="soft">(odešel)</span>' : ''}</td><td>${r.played}/${plan[r.id] || 0}</td>${t.sets > 1 ? `<td>${signed(r.setsFor - r.setsAgainst)}</td>` : ''}<td>${signed(r.gamesFor - r.gamesAgainst)}</td><td class="big">${r.points}</td></tr>`;
    }).join('')}</tbody></table>`;
  }

  /* ---------- formulář turnaje ---------- */
  function lastCat(id) {
    const t = state.tournaments.filter((x) => x.cats.length && x.players.some((p) => p.id === id && p.cat)).sort(byDate)[0];
    return t ? t.players.find((p) => p.id === id).cat : null;
  }
  function newDraft() {
    const last = state.tournaments.slice().sort(byDate)[0] || {};
    return { id: null, name: '', date: today(), courts: last.courts || 2, type: last.type || 'single', format: last.format || 'robin', perPlayer: last.perPlayer || 3, sets: last.sets || 1, cats: (last.cats || []).slice(), players: [], text: '' };
  }
  const editDraft = (t) => ({ ...JSON.parse(JSON.stringify({ ...t, matches: undefined })), players: t.players.filter((p) => p.active).map((p) => ({ ...p })), text: '' });
  const catFor = (id) => { const c = lastCat(id); return draft.cats.includes(c) ? c : null; };

  function merged() {
    const old = draft.id ? find(draft.id) : null;
    const { text, ...d } = draft;
    const t = { ...d, done: false, matches: old ? old.matches : [], players: d.players.map((p) => ({ ...p, active: true })) };
    if (old) old.players.forEach((p) => { if (!t.players.some((x) => x.id === p.id) && old.matches.some((m) => L.isPlayed(m) && m.a.concat(m.b).includes(p.id))) t.players.push({ ...p, active: false }); });
    if (t.type === 'double') t.format = 'count';
    return t;
  }
  function problem(t) {
    const need = L.sideSize(t) * 2;
    const act = t.players.filter((p) => p.active);
    if (!/^\d{4}-\d\d-\d\d$/.test(t.date)) return 'Doplň datum.';
    const most = mostSets(t.matches.filter((m) => !m.final));
    if (most > t.sets) return `V některém zápase už jsou zapsané ${most} sety, na míň to nejde přepnout.`;
    if (act.length < need) return `Přidej aspoň ${need} hráče${need === 4 ? ' na čtyřhru' : ''}.`;
    if (t.cats.length) {
      const no = act.filter((p) => !t.cats.includes(p.cat));
      if (no.length) return no.length > 3 ? `Vyber kategorii ještě u ${no.length} hráčů.` : `Vyber kategorii: ${no.map((p) => name(p.id)).join(', ')}.`;
      for (const c of t.cats) { const n = act.filter((p) => p.cat === c).length; if (n < need) return `V kategorii ${CATS[c]} ${n ? (n > 1 && n < 5 ? 'jsou ' : 'je ') + hra(n) : 'nikdo není'}, potřeba jsou aspoň ${need}.`; }
    }
    return '';
  }
  const planKey = (t) => JSON.stringify([t.type, t.format, t.perPlayer, t.courts, t.cats, t.players.map((p) => [p.id, p.active, t.cats.length ? p.cat : 0]).sort()]);

  function form() {
    const d = draft;
    const old = d.id && find(d.id);
    const locked = !!old && old.matches.some(L.isPlayed);
    const seg = (key, opts, dis) => `<div class="seg">${opts.map(([v, l]) => `<button type="button" id="s-${key}-${v}" data-do="set" data-k="${key}" data-v="${v}" aria-pressed="${String(key === 'cats' ? d.cats.length : d[key]) === String(v)}"${dis ? ' disabled' : ''}>${l}</button>`).join('')}</div>`;
    const step = (key, lo, hi, by) => `<div class="step"><button type="button" id="m-${key}" data-do="step" data-k="${key}" data-v="${-by}" aria-label="Méně"${d[key] <= lo ? ' disabled' : ''}>−</button><output>${d[key]}</output><button type="button" id="p-${key}" data-do="step" data-k="${key}" data-v="${by}" aria-label="Více"${d[key] >= hi ? ' disabled' : ''}>+</button></div>`;
    const rest = state.players.filter((p) => !d.players.some((x) => x.id === p.id)).sort((a, b) => a.name.localeCompare(b.name, 'cs'));
    const full = d.players.length >= MAX_PLAYERS;
    return `<div class="wrap"><h1 class="alone">${old ? 'Upravit turnaj' : 'Nový turnaj'}</h1><form id="tf" novalidate><div class="setup"><div>
      <fieldset class="panel"><legend>Turnaj</legend><div class="grid"><div class="field full"><label for="f-name">Název</label><input id="f-name" data-k="name" maxlength="60" value="${esc(d.name)}" placeholder="Turnaj ${date(d.date || today())}"></div>
      <div class="field full"><label for="f-date">Datum</label><input id="f-date" data-k="date" type="date" value="${esc(d.date)}"></div>
        <div class="field full"><span class="lab">Typ</span>${seg('type', [['single', 'Dvouhra'], ['double', 'Čtyřhra']], locked)}</div>
        <div class="field full"><span class="lab">Kategorie</span>${seg('cats', [['0', 'Žádné'], ['2', '2'], ['3', '3']])}</div>
        ${d.type === 'single' ? `<div class="field full"><span class="lab">Losování</span>${seg('format', [['robin', 'Každý s' + NB + 'každým'], ['count', 'Počet zápasů']])}</div>` : ''}
        <div class="field full"><span class="lab">Hraje se na</span>${seg('sets', [['1', 'Gemy'], ['2', '2' + NB + 'sety'], ['3', '3' + NB + 'sety']])}</div>
        ${d.type === 'double' || d.format === 'count' ? `<div class="field full"><span class="lab">Zápasů na hráče</span>${step('perPlayer', 1, 19, 1)}</div>` : ''}
        <div class="field full"><span class="lab">Kurty</span>${step('courts', 1, 8, 1)}</div></div>
        ${d.type === 'double' ? `<p class="note">Parťáci se po každém zápase střídají, body sbírá každý sám za sebe.</p>` : ''}
        ${d.cats.length ? `<p class="note">${d.cats.map((c) => CATS[c]).join(', ').replace(/, ([^,]*)$/, ' a' + NB + '$1')}. Každá kategorie hraje mezi sebou a${NB}má vlastní pořadí, o${NB}kurty se dělí.</p>` : ''}</fieldset></div>
      <fieldset class="panel"><legend>Hráči, ${d.players.length} z${NB}${MAX_PLAYERS}</legend>
        <div class="add"><div class="field"><label for="f-text">Přidej jméno, víc jmen odděl čárkou</label><input id="f-text" data-k="text" placeholder="Aleš, Bohouš" autocomplete="off" enterkeyhint="done" value="${esc(d.text)}"${full ? ' disabled' : ''}></div><button type="button" class="btn ghost" data-do="addname"${full ? ' disabled' : ''}>Přidat</button></div>
        ${rest.length ? `<div class="chips">${rest.map((p) => `<button type="button" class="chip" data-do="pick" data-id="${p.id}"${full ? ' disabled' : ''}>+${NB}${esc(p.name)}</button>`).join('')}</div>` : ''}
        <ul class="picked">${d.players.map((p) => `<li><b>${esc(name(p.id))}</b>${d.cats.length ? `<div class="seg${d.cats.includes(p.cat) ? '' : ' todo'}">${d.cats.map((c) => `<button type="button" id="c-${p.id}-${c}" data-do="cat" data-id="${p.id}" data-v="${c}" aria-pressed="${p.cat === c}">${CATS[c]}</button>`).join('')}</div>` : ''}<button type="button" class="x" data-do="unpick" data-id="${p.id}" aria-label="Odebrat ${esc(name(p.id))}">×</button></li>`).join('')}</ul></fieldset></div>
      <div class="sum"><p id="sum"></p><button class="btn go" id="save">${old ? 'Uložit změny' : 'Rozlosovat'}</button></div></form></div>`;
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
  const onlyCourts = (old, t) => !!old && hasFinal(old) && planKey({ ...old, courts: t.courts }) === planKey(t);
  function redraw(old, t) {
    if (!onlyCourts(old, t)) return L.plan(t);
    const done = old.matches.filter(L.isPlayed);
    return done.concat(L.place(old.matches.filter((m) => !L.isPlayed(m)), done, t.courts));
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
    go('t-' + t.id);
    toast(!old ? 'Rozlosováno' : replan && !onlyCourts(old, t) ? 'Uloženo a zbytek rozlosován' : 'Uloženo', !!old);
  }

  /* ---------- žebříček ---------- */
  function entries(f) {
    const out = [];
    state.tournaments.filter((t) => (!f.year || t.date.startsWith(f.year)) && (!f.type || t.type === f.type)).forEach((t) => {
      const cats = t.cats.length ? t.cats : [null];
      cats.filter((c) => !f.cat || c === f.cat).forEach((c) => {
        const s = L.standings(t, c);
        s.filter((r) => r.played).forEach((r) => out.push({ t, c, r, of: s.filter((x) => x.played).length }));
      });
    });
    return out;
  }
  function totals(f) {
    const by = {};
    entries(f).forEach(({ t, r }) => {
      const x = by[r.id] || (by[r.id] = { id: r.id, tours: 0, titles: 0, played: 0, win: 0, draw: 0, loss: 0, setsFor: 0, setsAgainst: 0, gamesFor: 0, gamesAgainst: 0, points: 0 });
      ['played', 'win', 'draw', 'loss', 'setsFor', 'setsAgainst', 'gamesFor', 'gamesAgainst', 'points'].forEach((k) => { x[k] += r.all[k]; });
      x.tours++;
      if (t.done && r.rank === 1) x.titles++;
    });
    return Object.values(by).map((x) => ({ ...x, rate: L.rate(x), games: x.gamesFor - x.gamesAgainst }));
  }
  const ranked = (k, f) => totals(f).sort((a, b) => b[k] - a[k] || b.points - a.points || b.games - a.games || name(a.id).localeCompare(name(b.id), 'cs'));
  function top3(list, k) {
    const val = (x) => ({ points: pl(x.points, 'bod', 'body', 'bodů'), played: zap(x.played), win: pl(x.win, 'výhra', 'výhry', 'výher'), loss: pl(x.loss, 'prohra', 'prohry', 'proher'), rate: pct(x), games: signed(x.games) + NB + 'gemů', tours: pl(x.tours, 'turnaj', 'turnaje', 'turnajů'), titles: x.titles + '×' + NB + 'první' }[k]);
    return list.length < 3 ? '' : `<ol class="top3">${list.slice(0, 3).map((x, i) => `<li${i ? '' : ' class="first"'}><a href="#h-${x.id}"><i>${i + 1}</i>${nm(x.id)}<span>${val(x)}</span></a></li>`).join('')}</ol>`;
  }
  function ladder() {
    const years = [...new Set(state.tournaments.map((t) => t.date.slice(0, 4)))].sort().reverse();
    if (view.year && !years.includes(view.year)) view.year = '';
    if (!totals({}).length) return `<div class="wrap"><div class="hero tall"><div><h1>Žebříček</h1><p class="lead">Začne se plnit prvním zapsaným výsledkem.</p></div>${art('umpire', 'draw')}</div></div>`;
    const k = view.sort;
    const list = ranked(k, view);
    const sel = (key, label, opts) => `<select id="v-${key}" data-view-key="${key}" aria-label="${label}">${opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>`;
    const cols = [['points', 'Body'], ['played', 'Zápasy'], ['win', 'Výhry'], ['loss', 'Prohry'], ['rate', 'Úspěšnost'], ['games', 'Gemy'], ['tours', 'Turnaje'], ['titles', '1.' + NB + 'místa']];
    return `<div class="wrap"><div class="hero tall"><div><h1>Žebříček</h1>${top3(list, k)}</div>${art('umpire', 'draw')}</div><section><div class="filters">${sel('year', 'Rok', [['', 'Všechny roky'], ...years.map((y) => [y, y])])}${sel('cat', 'Kategorie', [['', 'Všechny kategorie'], ...Object.entries(CATS)])}${sel('type', 'Typ', [['', 'Dvouhra i' + NB + 'čtyřhra'], ['single', 'Dvouhra'], ['double', 'Čtyřhra']])}</div>
      ${list.length ? `<div class="scroll wide"><table><thead><tr><th></th><th class="name"><span class="vh">Jméno</span></th>${cols.map(([c, l]) => `<th${c === k ? ' aria-sort="descending"' : ''}><button id="o-${c}" data-do="sort" data-v="${c}">${l}</button></th>`).join('')}</tr></thead><tbody>
      ${list.map((x, i) => `<tr class="${i ? '' : 'first'}"><td><i>${i + 1}.</i></td><td class="name"><a href="#h-${x.id}">${nm(x.id)}</a></td><td class="big">${x.points}</td><td>${x.played}</td><td>${x.win}</td><td>${x.loss}</td><td>${pct(x)}</td><td>${signed(x.games)}</td><td>${x.tours}</td><td>${x.titles}</td></tr>`).join('')}</tbody></table></div>
      <p class="note">Výhra 2${NB}body, remíza 1. Klepnutím na sloupec změníš řazení. Počítají se i${NB}rozehrané turnaje, 1.${NB}místa až po ukončení.</p>` : `<p class="soft">Žádné odehrané zápasy pro tenhle výběr.</p>`}</section></div>`;
  }

  /* ---------- hráči ---------- */
  function people() {
    const tot = Object.fromEntries(totals({}).map((x) => [x.id, x]));
    const list = state.players.slice().sort((a, b) => a.name.localeCompare(b.name, 'cs'));
    return `<div class="wrap"><div class="hero flat"><h1>Hráči</h1>${art('shoe', 'draw')}</div><section class="tight">${list.length ? `<ul class="people">${list.map((p) => `<li><a href="#h-${p.id}">${nm(p.id)}<span class="soft">${tot[p.id] ? zap(tot[p.id].played) : 'ještě nehrál'}</span></a></li>`).join('')}</ul>` : `<p class="soft">${isAdmin() ? 'Hráče přidáš při zakládání turnaje.' : 'Hráči se tu objeví s' + NB + 'prvním turnajem.'}</p>`}</section></div>`;
  }

  /* ---------- správce ---------- */
  function login() {
    return `<div class="wrap"><div class="hero flat"><div><h1>Správce</h1><p class="lead">Zakládá turnaje a${NB}zapisuje výsledky. Rozpis a${NB}žebříček vidí každý i${NB}bez hesla.</p></div>${art('ball', 'draw')}</div>
      <form id="lf" class="login">${DEMO ? '<p class="soft">V ukázce heslo není.</p>' : '<div class="field"><label for="l-pass">Heslo</label><input id="l-pass" type="password" autocomplete="current-password" maxlength="72"></div>'}<p class="err" id="lerr" role="alert" hidden></p><button class="btn go">Přihlásit</button></form></div>`;
  }
  function adminPage() {
    return `<div class="wrap"><div class="hero flat"><div><h1>Správce</h1><p class="lead">Výsledek zapíšeš klepnutím na zápas v${NB}rozpisu.</p><div class="row"><a class="btn go" href="#novy">Nový turnaj</a>${DB || DEMO ? '<button class="btn ghost" data-do="logout">Odhlásit</button>' : ''}</div></div>${art('ball', 'draw')}</div>
      <div class="two"><section class="panel"><h2>Záloha</h2><p class="text">${DB ? `Data jsou v${NB}databázi. Zálohu si stáhni pro jistotu, třeba po velkém turnaji.` : `Všechno je uložené jen v${NB}tomhle prohlížeči. Po turnaji si stáhni zálohu, jde nahrát i${NB}na jiném zařízení.`}</p>
      <div class="row">${DEMO ? '' : '<button class="btn ghost" data-do="export">Stáhnout zálohu</button>'}<button class="btn ghost" data-do="copy">Zkopírovat zálohu</button><button class="btn ghost" data-do="import">Nahrát zálohu</button></div></section>
      ${DB ? `<section class="panel"><h2>Změnit heslo</h2><form id="cf" class="login"><div class="field"><label for="c-old">Současné heslo</label><input id="c-old" type="password" autocomplete="current-password" maxlength="72"></div><div class="field"><label for="c-new">Nové heslo, aspoň 8${NB}znaků</label><input id="c-new" type="password" autocomplete="new-password" maxlength="72"></div><p class="err" id="lerr" role="alert" hidden></p><button class="btn ghost">Změnit heslo</button></form><p class="note">Ostatní přihlášená zařízení se odhlásí.</p></section>` : ''}</div></div>`;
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
    state.tournaments.forEach((t) => t.matches.filter(L.isPlayed).forEach((m) => {
      const inA = m.a.includes(p.id);
      if (!inA && !m.b.includes(p.id)) return;
      const o = L.outcome(m) * (inA ? 1 : -1);
      (inA ? m.b : m.a).forEach((id) => { const v = vs[id] || (vs[id] = { n: 0, w: 0, l: 0 }); v.n++; if (o > 0) v.w++; if (o < 0) v.l++; });
    }));
    const used = state.tournaments.some((t) => t.players.some((q) => q.id === p.id));
    return `<div class="wrap"><div class="hero flat">${title(p.name)}${art('ball', 'draw')}</div>${x ? `<p class="stats">${zap(x.played)}, ${x.win ? pl(x.win, 'výhra', 'výhry', 'výher') : 'žádná výhra'}${x.draw ? ', ' + pl(x.draw, 'remíza', 'remízy', 'remíz') : ''}, ${x.loss ? pl(x.loss, 'prohra', 'prohry', 'proher') : 'žádná prohra'}. Úspěšnost ${pct(x)}${x.titles ? ', ' + pl(x.titles, 'první místo', 'první místa', 'prvních míst') : ''}.</p>` : '<p class="lead">Zatím bez odehraného zápasu.</p>'}
      <div class="two">${e.length ? `<section class="panel"><h2>Turnaje</h2><table><thead><tr><th class="name"><span class="vh">Turnaj</span></th><th>Výhry</th><th>Místo</th></tr></thead><tbody>${e.map(({ t, c, r, of }) => `<tr><td class="name" ><a href="#t-${t.id}">${esc(t.name)}</a><br><span class="soft" style="font-weight:400">${date(t.date)}&ensp;${catTag(c)}</span></td><td>${r.all.win} z${NB}${r.all.played}</td><td class="big">${t.done ? r.rank + '. z' + NB + of : 'hraje se'}</td></tr>`).join('')}</tbody></table></section>
      <section class="panel"><h2>Proti komu</h2><table><thead><tr><th class="name"><span class="vh">Soupeř</span></th><th>Zápasy</th><th>Výhry</th><th>Prohry</th></tr></thead><tbody>${Object.entries(vs).sort((a, b) => b[1].n - a[1].n || name(a[0]).localeCompare(name(b[0]), 'cs')).map(([id, v]) => `<tr><td class="name" ><a href="#h-${id}">${nm(id)}</a></td><td>${v.n}</td><td>${v.w}</td><td>${v.l}</td></tr>`).join('')}</tbody></table></section>` : ''}</div>
      ${isAdmin() ? `<section class="row"><button class="btn ghost" data-do="rename" data-id="${p.id}">Přejmenovat</button>${used ? '' : `<button class="btn ghost" data-do="delplayer" data-id="${p.id}">Smazat hráče</button>`}</section>` : ''}</div>`;
  }

  /* ---------- dialogy ---------- */
  function openMatch(t, m) {
    const isNew = !m;
    const act = t.players.filter((p) => p.active).map((p) => p.id);
    const size = L.sideSize(t);
    if (isNew) m = { id: null, slot: slotsOf(t), court: 0, a: act.slice(0, size), b: act.slice(size, size * 2), sets: null };
    if (isNew && act.length < size * 2) { toast('Nejdřív přidej hráče.', false); return; }
    box = { kind: 'match', t, m, isNew };
    const ids = t.players.map((p) => p.id).filter((id) => act.includes(id) || m.a.concat(m.b).includes(id));
    const who = (key, i, cur) => `<select id="d-${key}${i}" aria-label="Hráč">${ids.map((id) => `<option value="${id}"${id === cur ? ' selected' : ''}>${esc(name(id))}</option>`).join('')}</select>`;
    const sets = m.sets || [];
    const n = Math.max(m.final && t.sets === 2 ? 3 : t.sets, sets.length); /* finále nesmí skončit 1:1 na sety */
    const label = (i) => (n > 1 ? `${i + 1}. set` : 'gemy');
    const slots = Math.max(slotsOf(t), m.slot + 1) + (isNew ? 0 : 1);
    const edit = `<div class="grid">${m.a.map((id, i) => who('a', i, id)).join('')}${m.b.map((id, i) => who('b', i, id)).join('')}
      <select id="d-slot" aria-label="Kolo">${Array.from({ length: slots }, (_, i) => `<option value="${i}"${i === m.slot ? ' selected' : ''}>${kolo(i)}</option>`).join('')}</select>
      <select id="d-court" aria-label="Kurt">${Array.from({ length: Math.max(t.courts, m.court + 1) }, (_, i) => `<option value="${i}"${i === m.court ? ' selected' : ''}>Kurt ${i + 1}</option>`).join('')}</select></div>`;
    const side = (s) => `<div>${s.map((id) => esc(name(id))).join('<br>')}</div>`;
    dlg.innerHTML = isNew ? `<form method="dialog" id="df"><h2>Přidat zápas</h2><p class="soft" style="margin-top:4px">${size === 2 ? 'První dvojice proti druhé.' : 'Kdo proti komu, kdy a' + NB + 'kde.'}</p>${edit.replace('class="grid"', 'class="grid" style="grid-template-columns:1fr 1fr;gap:12px;margin-top:16px"')}<p class="err" id="derr" role="alert" hidden></p><div class="end"><button type="button" class="btn ghost" data-do="close">Zrušit</button><button class="btn">Přidat</button></div></form>`
      : `<form method="dialog" id="df"><h2>${round(t, m.slot)}, kurt ${m.court + 1}</h2><div class="score"><div class="names">${side(m.a)}${side(m.b)}</div>
      ${Array.from({ length: n }, (_, i) => `<div class="set">${n > 1 ? `<span>${label(i)}</span>` : ''}<input id="d-x${i}" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="${label(i)}, ${esc(m.a.map(name).join(' a '))}" value="${sets[i] ? sets[i][0] : ''}"><input id="d-y${i}" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="${label(i)}, ${esc(m.b.map(name).join(' a '))}" value="${sets[i] ? sets[i][1] : ''}"></div>`).join('')}</div>
      <p class="err" id="derr" role="alert" hidden></p>
      <div class="end"><button type="button" class="btn ghost" data-do="close">Zrušit</button><button class="btn go">Uložit výsledek</button></div>
      <details><summary>Změnit hráče, kolo nebo kurt</summary>${edit}<div class="row"><button type="button" class="btn ghost" data-do="moved">Uložit změnu</button><button type="button" class="link" data-do="delmatch">Smazat zápas</button></div></details>
      ${sets.length ? '<button type="button" class="link" data-do="clearscore">Smazat výsledek</button>' : ''}</form>`;
    dlg.showModal();
    const f = $('d-x0');
    if (f) { f.focus(); f.select(); }
  }
  const dialogError = (m) => { $('derr').textContent = m; $('derr').hidden = false; };
  /* Zapíše do zápasu to, co je v rozbalených výběrech. Vrátí text chyby. */
  function readMatch() {
    const { t, m } = box;
    const pick = (k, s) => s.map((_, i) => $('d-' + k + i).value);
    const next = { slot: Number($('d-slot').value), court: Number($('d-court').value), a: pick('a', m.a), b: pick('b', m.b) };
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
      if (!s) return dialogError('Tohle není záloha z tohohle webu. Vyber soubor stažený tlačítkem Stáhnout zálohu.');
      dlg.close();
      if (DB) delete s.demo;
      return change(() => { state = s; draft = null; }, 'Záloha nahrána');
    }
  }

  /* ---------- akce ---------- */
  /* Tohle smí každý, ostatní akce jen správce. */
  const OPEN = ['tab', 'sort', 'print', 'close', 'retry'];
  const here = () => find((location.hash.match(/^#t-(.+)$/) || [])[1]);
  const act = {
    undo() { if (!undo) return; state = JSON.parse(undo); undo = null; draft = null; persist(); $('toast').hidden = true; render(); },
    demo() { change(() => { state = window.demoData(); }, 'Ukázka načtena'); },
    wipe() { change(() => { state = empty(); draft = null; }, 'Smazáno'); },
    tab(b) { view.tab = b.dataset.v; render(); },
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
      openText('final', 'Připravit finále', `<ul class="duel">${list.map((f) => `<li>${catTag(f.cat)}<p>${f.a.map(nm).join(' a ')} <span>proti</span> ${f.b.map(nm).join(' a ')}</p></li>`).join('')}</ul>
        ${without.length ? `<p class="note">Bez finále: ${without.map((c) => CATS[c]).join(', ')}. Je tam málo hráčů, nebo ještě nehráli.</p>` : ''}
        ${ties.map((f) => `<p class="note">${f.tie.map((id) => esc(name(id))).join(', ').replace(/, ([^,]*)$/, ' a' + NB + '$1')} mají stejné skóre. Hráče ve finále změníš klepnutím na zápas.</p>`).join('')}
        ${left ? `<p class="note strong">Základní část tím skončí a${NB}${pl(left, 'nedohraný zápas', 'nedohrané zápasy', 'nedohraných zápasů')} se zruší.</p>` : ''}`, 'Připravit finále');
    },
    finish() {
      const t = here();
      const left = t.matches.filter((m) => !L.isPlayed(m)).length;
      change(() => { t.done = true; }, left ? `Ukončeno, nedohráno: ${zap(left)}` : 'Turnaj ukončen');
    },
    reopen() { const t = here(); change(() => { t.done = false; }, 'Turnaj je znovu otevřený'); },
    deltour() { const t = here(); change(() => { state.tournaments = state.tournaments.filter((x) => x !== t); }); go('turnaje'); toast('Turnaj smazán'); },
    print() { window.print(); },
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
        draft.players.forEach((p) => { if (!draft.cats.includes(p.cat)) p.cat = catFor(p.id); });
      } else draft[k] = k === 'sets' ? Number(v) : v;
      render();
    },
    step(b) { const lim = { perPlayer: [1, 19], courts: [1, 8] }[b.dataset.k]; draft[b.dataset.k] = Math.min(lim[1], Math.max(lim[0], draft[b.dataset.k] + Number(b.dataset.v))); render(); },
    addname() { addNames(); render(); $('f-text').focus(); },
    pick(b) { draft.players.push({ id: b.dataset.id, cat: catFor(b.dataset.id) }); render(); },
    unpick(b) { draft.players = draft.players.filter((p) => p.id !== b.dataset.id); render(); },
    cat(b) { draft.players.find((p) => p.id === b.dataset.id).cat = b.dataset.v; render(); },
    rename(b) { openText('rename', 'Přejmenovat hráče', `<input id="d-name" maxlength="60" aria-label="Jméno" value="${esc(name(b.dataset.id))}">`, 'Přejmenovat'); box.id = b.dataset.id; },
    delplayer(b) { change(() => { state.players = state.players.filter((p) => p.id !== b.dataset.id); }); go('hraci'); toast('Hráč smazán'); },
    export() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
      a.download = `tenis-zaloha-${today()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    copy() { Promise.resolve().then(() => navigator.clipboard.writeText(JSON.stringify(state))).then(() => toast('Záloha zkopírována', false), () => toast('Kopírování prohlížeč nepovolil.', false)); },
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
    const s = { hash: location.hash, done: new Set(), rows: {}, now: '', bar: '' };
    app.querySelectorAll('.court.done').forEach((c) => s.done.add(c.dataset.m));
    app.querySelectorAll('tr[data-r]').forEach((r) => { s.rows[r.dataset.r] = r.offsetTop; });
    const now = app.querySelector('.slot.now h3, .band-now h2');
    if (now) s.now = now.textContent;
    const bar = app.querySelector('.bar');
    if (bar) s.bar = bar.style.getPropertyValue('--p');
    return s;
  }
  function move() {
    const was = shown;
    const is = shown = look();
    if (!was || was.hash !== is.hash || calm.matches || document.hidden || !app.animate) return;
    app.querySelectorAll('.court.done').forEach((c) => {
      if (!was.done.has(c.dataset.m) && was.done.size + 3 > is.done.size) c.querySelectorAll('.pts').forEach((p) => p.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: IN }));
    });
    app.querySelectorAll('tr[data-r]').forEach((r) => {
      const by = was.rows[r.dataset.r] - r.offsetTop;
      if (by) r.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 480, easing: MOVE });
    });
    if (was.bar && is.bar && was.bar !== is.bar) {
      const cut = (p) => ({ clipPath: `inset(0 calc(100% - ${p}) 0 0)` });
      app.querySelector('.bar').animate([cut(was.bar), cut(is.bar)], { duration: 600, easing: MOVE, pseudoElement: '::before' });
    }
    if (was.now && is.now && was.now !== is.now) {
      const slot = app.querySelector('.slot.now');
      if (slot) slot.animate([{ clipPath: 'inset(0 100% 0 0 round 10px)' }, { clipPath: 'inset(0 0 0 0 round 10px)' }], { duration: 520, easing: MOVE });
      app.querySelectorAll('.band-now .court').forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 50, easing: IN, fill: 'backwards' }));
    }
  }

  /* ---------- vykreslení ---------- */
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
    else html = home();
    app.innerHTML = html;
    const head = app.querySelector('h1');
    document.title = kind === 'turnaje' || !head ? 'Sájův tenis' : head.textContent + ' | Sájův tenis';
    app.querySelectorAll('[data-view-key]').forEach((s) => { s.value = view[s.dataset.viewKey]; });
    const nav = kind === 'zebricek' ? 'zebricek' : kind === 'hraci' || kind === 'h' ? 'hraci' : kind === 'spravce' || $('lf') ? 'spravce' : 'turnaje';
    $('nav-admin').hidden = !admin;
    document.querySelectorAll('nav a').forEach((a) => { if (a.hash === '#' + nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (keep && $(keep)) { $(keep).focus({ preventScroll: true }); if (caret !== null) try { $(keep).setSelectionRange(caret, caret); } catch { /* typ bez výběru */ } }
    summary();
    move();
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (b && !b.disabled && (isAdmin() || OPEN.includes(b.dataset.do))) act[b.dataset.do](b);
  });
  document.addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (k && draft) { draft[k] = e.target.value; summary(); }
    if (e.target.id === 'd-file' && e.target.files[0]) e.target.files[0].text().then((s) => { $('d-text').value = s; });
  });
  document.addEventListener('change', (e) => { const k = e.target.dataset.viewKey; if (k) { view[k] = e.target.value; render(); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'f-text') { e.preventDefault(); act.addname(); } });
  document.addEventListener('toggle', (e) => { if (e.target.className === 'fold') view.past = e.target.open; }, true);
  document.addEventListener('submit', (e) => { e.preventDefault(); if (/^[lc]f$/.test(e.target.id)) submitAccess(e.target); else if (e.target.id === 'tf') saveForm(); else submitDialog(); });
  window.addEventListener('hashchange', () => { if (dlg.open) dlg.close(); if (!/^#(novy|upravit)/.test(location.hash)) draft = null; if (!/^#(novy|upravit|spravce)/.test(location.hash)) back = ''; render(); scrollTo(0, 0); });
  /* druhá otevřená karta: v prohlížeči přebere uložený stav, u databáze jen přihlášení */
  window.addEventListener('storage', (e) => {
    if (DB) { if (e.key === TOKEN) { token = local.get(TOKEN); if (!token) draft = null; render(); } return; }
    if (e.key !== KEY) return;
    const s = clean(local.get(KEY));
    if (s && !dlg.open) { state = s; undo = null; render(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  window.addEventListener('online', () => sync());
  render();
  sync();
})();
