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

  /* ---------- úložiště: jediné místo, které se mění při přechodu na sdílenou databázi ---------- */
  const KEY = 'saja-tenis';
  const store = {
    load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
    save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } },
  };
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
            sets: m.sets ? m.sets.map(([x, y]) => [num(x, 0, 99), num(y, 0, 99)]) : null,
          })),
        })),
      };
    } catch { return null; }
  }

  let state = clean(store.load());
  if (!state) state = document.documentElement.hasAttribute('data-demo') ? window.demoData() : empty();
  let draft = null;
  let view = { tab: 'rozpis', show: '', year: '', type: '', cat: '', sort: 'points' };
  let box = null;
  let undo = null;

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
  const nm = (id) => `<b${name(id).split(/\s+/).some((w) => w.length > 9) ? ' class="long"' : ''}>${esc(name(id))}</b>`;
  const pct = (r) => (r.played ? Math.round(L.rate(r) * 100) + NB + '%' : '·');
  const signed = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '0');
  const catTag = (c) => (c ? `<span class="cat c-${c}">${CATS[c]}</span>` : '');
  const find = (id) => state.tournaments.find((t) => t.id === id);
  const catOf = (t, id) => (t.cats.length ? (t.players.find((p) => p.id === id) || {}).cat : null);
  const same = (a, b) => a.trim().toLocaleLowerCase('cs') === b.trim().toLocaleLowerCase('cs');
  const slotsOf = (t) => t.matches.reduce((n, m) => Math.max(n, m.slot + 1), 0);
  const byDate = (a, b) => b.date.localeCompare(a.date) || (b.id > a.id ? 1 : -1);
  const go = (h) => { if (location.hash === '#' + h) render(); else location.hash = h; };

  function persist() {
    const ok = store.save(state);
    $('warn').hidden = ok;
    if (!ok) $('warn').textContent = 'Prohlížeč neukládá data. Po zavření stránky zmizí, stáhni si zálohu v Hráčích.';
  }
  /* Každá změna dat jde tudy, takže se dá vrátit. */
  function change(fn, msg) {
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

  /* Zeď s malovaným nápisem. Nápis má stejné rozměry i výřez jako fotka, takže jeho nátěr sedí na omítku. */
  const wall = (title, cls = '') => `<div class="wall ${cls}"><h1 class="paint" data-fit><span>${title}</span></h1></div>`;

  /* ---------- turnaje ---------- */
  const winnersOf = (t) => (t.cats.length ? t.cats : [null]).map((c) => ({ c, w: L.standings(t, c).filter((r) => r.rank === 1 && r.played) })).filter((x) => x.w.length);

  function facts(t) {
    const on = t.players.filter((p) => p.active || t.matches.some((m) => m.a.concat(m.b).includes(p.id))).length;
    return [date(t.date), t.type === 'double' ? 'čtyřhra' : 'dvouhra', ...(t.sets > 1 ? [`na${NB}${t.sets}${NB}sety`] : []), hra(on)].join(', ');
  }

  function home() {
    const live = state.tournaments.filter((t) => !t.done).sort(byDate);
    const done = state.tournaments.filter((t) => t.done).sort(byDate);
    const t = live[0];
    const title = t ? esc(t.name) : done.length ? 'Kdy se hraje příště?' : 'Připrav první turnaj';
    const hero = `<div class="hero"><h1 class="paint" data-fit><span>${title}</span></h1><div class="player"></div>
      <div class="notch">${t ? `<a class="btn go" href="#t-${t.id}">Otevřít rozpis</a>` : ''}<a class="btn ${t ? 'ghost' : 'go'}" href="#novy">Nový turnaj</a>${t || done.length ? '' : '<button class="btn ghost" data-do="demo">Zkusit ukázku</button>'}</div></div>`;
    const line = (x) => `<li><a href="#t-${x.id}"><div><h3>${esc(x.name)}</h3><span class="soft">${date(x.date)}</span></div>
      <span class="winners">${x.done ? winnersOf(x).map(({ c, w }) => `<span><b>${w.map((r) => esc(name(r.id))).join(', ')}</b>${c ? catTag(c) : '<i>vítěz</i>'}</span>`).join('') || 'Bez výsledků' : 'Rozehráno'}</span></a></li>`;
    return `<div class="wrap">${hero}${state.demo ? '<div class="demo row"><p>Tohle je ukázka s vymyšlenými jmény.</p><button class="link" data-do="wipe">Smazat a začít načisto</button></div>' : ''}${t ? upNext(t) : ''}
      ${!t && !done.length ? `<p class="intro">Zadej hráče a${NB}kurty. Zápasy se rozlosují samy, ty jen zapisuješ výsledky.</p>` : ''}
      ${live.length > 1 ? `<section><h2>Další rozehrané</h2><ul class="hist">${live.slice(1).map(line).join('')}</ul></section>` : ''}
      ${done.length || t ? `<div class="duo"><section><h2>Historie</h2>${done.length ? `<ul class="hist">${done.map(line).join('')}</ul>` : '<p class="soft">Tady se objeví každý ukončený turnaj i s vítězi.</p>'}</section>${topFive()}</div>` : ''}</div>`;
  }

  const nextSlot = (t) => t.matches.filter((m) => !L.isPlayed(m)).reduce((n, m) => Math.min(n, m.slot), Infinity);
  function upNext(t) {
    const s = nextSlot(t);
    if (s === Infinity) return '';
    const ms = t.matches.filter((m) => m.slot === s && !L.isPlayed(m)).sort((a, b) => a.court - b.court);
    return `<section><div class="head"><h2>Na řadě</h2><p class="soft">${kolo(s)}, odehráno ${t.matches.filter(L.isPlayed).length} z${NB}${t.matches.length}</p></div><div class="courts fit">${ms.map((m) => matchCard(t, m, true)).join('')}</div></section>`;
  }
  function topFive() {
    const list = ranked('points', {}).slice(0, 5);
    if (!list.length) return '';
    const pts = (x) => pl(x.points, 'bod', 'body', 'bodů');
    return `<section><div class="head"><h2>Žebříček</h2><a href="#zebricek">Celý</a></div><ol class="five">${list.map((x, i) => (i ? `<li><a href="#h-${x.id}"><i>${i + 1}</i>${nm(x.id)}<span>${pts(x)}</span></a></li>`
      : `<li class="lead"><a class="shade" href="#h-${x.id}"><b data-fit="70"><span>${esc(name(x.id))}</span></b><span>První s${NB}${pl(x.points, 'bodem', 'body', 'body')}</span></a></li>`)).join('')}</ol></section>`;
  }

  /* Zápas je kurt shora: síť uprostřed, na každé půlce jedna strana. */
  function matchCard(t, m, hot) {
    const p = L.isPlayed(m);
    const o = p ? L.outcome(m) : 0;
    const side = (ids, i, win) => `<span class="half${win ? ' won' : ''}${ids.includes(view.show) ? ' me' : ''}"><span class="who">${ids.map(nm).join('')}</span>${p ? `<span class="pts">${m.sets.map((q) => `<i${q[i] > q[1 - i] ? ' class="up"' : ''}>${q[i]}</i>`).join('')}</span>` : ''}</span>`;
    const say = `Kurt ${m.court + 1}, ${kolo(m.slot)}: ${m.a.map(name).join(' a ')} proti ${m.b.map(name).join(' a ')}, ${p ? 'výsledek ' + m.sets.map((s) => s.join(':')).join(', ') : 'zadat výsledek'}`;
    return `<div style="--c:${m.court + 1}"><p class="tag"><span>Kurt ${m.court + 1}</span>${catTag(catOf(t, m.a[0]))}</p>
      <button class="court ${p ? 'done' : hot ? 'hot' : ''}" data-do="match" data-t="${t.id}" data-id="${m.id}" aria-label="${esc(say)}">${side(m.a, 0, o > 0)}${side(m.b, 1, o < 0)}${p ? '' : '<span class="ask">Zadat</span>'}</button></div>`;
  }

  function tournament(real) {
    /* V ukončeném turnaji se nedohrané zápasy neukazují, v datech zůstávají pro znovuotevření. */
    const t = real.done ? { ...real, matches: real.matches.filter(L.isPlayed) } : real;
    const total = t.matches.length;
    const played = t.matches.filter(L.isPlayed).length;
    const next = nextSlot(t);
    const active = t.players.filter((p) => p.active);
    if (view.show && !CATS[view.show] && !t.players.some((p) => p.id === view.show)) view.show = '';
    if (CATS[view.show] && !t.cats.includes(view.show)) view.show = '';
    const shown = t.matches.filter((m) => !view.show || (CATS[view.show] ? catOf(t, m.a[0]) === view.show : m.a.concat(m.b).includes(view.show)));
    let plan = '';
    for (let s = 0; s < slotsOf(t); s++) {
      const ms = shown.filter((m) => m.slot === s).sort((a, b) => a.court - b.court);
      if (!ms.length) continue;
      const on = new Set(t.matches.filter((m) => m.slot === s).flatMap((m) => m.a.concat(m.b)));
      const off = active.filter((p) => !on.has(p.id)).map((p) => esc(name(p.id)));
      plan += `<div class="slot"><div class="when"><h3>${s + 1}. <span>kolo</span></h3>${s === next && !t.done ? '<span class="now">Na řadě</span>' : ''}</div>
        <div class="courts${view.show || t.courts > 4 ? '' : ' fix' + Math.max(2, t.courts)}">${ms.map((m) => matchCard(t, m, s === next)).join('')}</div>
        ${off.length && !view.show ? `<p class="off">Volno: ${off.join(', ')}</p>` : ''}</div>`;
    }
    const opts = `<option value="">Všechny zápasy</option>${t.cats.map((c) => `<option value="${c}">Kategorie ${CATS[c]}</option>`).join('')}${t.players.map((p) => [p.id, name(p.id)]).sort((a, b) => a[1].localeCompare(b[1], 'cs')).map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}`;
    const tables = (t.cats.length ? t.cats : [null]).map((c) => `<div>${c ? `<h3>${catTag(c)}</h3>` : ''}${standTable(t, c)}</div>`).join('');
    const end = total ? `${kol(slotsOf(t))}, ${pl(t.courts, 'kurt', 'kurty', 'kurtů')}` : '';
    const champs = winnersOf(t);
    return `<div class="wrap"><div class="top-split">${wall(esc(t.name))}
      ${t.done ? `<div class="shade champs"><div>${champs.map(({ c, w }) => `<p>${c ? catTag(c) : `<span>${w.length > 1 ? 'Vítězové' : 'Vítěz'}</span>`}<b data-fit="${champs.length > 2 ? 44 : 84}"><span>${w.map((r) => esc(name(r.id))).join(', ')}</span></b></p>`).join('') || '<p><b>Bez výsledků</b></p>'}</div></div>`
        : `<div class="prog"><p class="soft">${facts(t)}</p><p class="count"><b>${played}</b><span>z${NB}${total}<br>odehráno</span></p><div class="bar"><i style="width:${total ? played / total * 100 : 0}%"></i></div><p>${end}</p>
        <div class="row"><button class="btn${next === Infinity ? ' go' : ''}" data-do="finish"${played ? '' : ' disabled'}>Ukončit turnaj</button><a class="btn ghost" href="#upravit-${t.id}">Hráči a${NB}kurty</a></div></div>`}</div>
      ${t.done ? `<div class="row under"><p>${facts(t)}, ${zap(played)}</p><button class="link" data-do="reopen">Znovu otevřít</button></div>` : ''}
      <div class="tabs seg">${[['rozpis', 'Rozpis'], ['poradi', 'Pořadí']].map(([k, l]) => `<button data-do="tab" data-v="${k}" aria-pressed="${view.tab === k}">${l}</button>`).join('')}</div>
      <div class="split${view.show ? ' lit' : ''}" data-view="${view.tab}"><section class="plan"><div class="head"><h2>Rozpis zápasů</h2><div class="row"><select id="show" data-view-key="show" aria-label="Které zápasy zobrazit" style="width:auto">${opts}</select>${shown.length && !document.documentElement.hasAttribute('data-demo') ? '<button class="btn ghost" data-do="print">Vytisknout</button>' : ''}</div></div>
        ${plan || '<p class="soft">Žádné zápasy. Přidej hráče přes tlačítko Hráči a kurty.</p>'}
        ${t.done ? '' : `<div class="row more"><button class="btn ghost" data-do="round">Přidat kolo</button><button class="btn ghost" data-do="newmatch">Přidat zápas</button></div><p class="note">V${NB}přidaném kole nastoupí ti, kdo mají nejmíň zápasů.</p>`}
      </section><section class="side"><h2>Pořadí</h2>${tables}<p class="note">Výhra 2${NB}body, remíza 1. Při shodě ${t.sets > 1 ? `rozhodují sety a${NB}potom gemy` : 'rozhoduje rozdíl gemů'}. Zápasy: odehráno z${NB}naplánovaných.</p></section></div>
      <section><button class="link" data-do="deltour">Smazat turnaj</button></section></div>${printSheet(t, shown)}`;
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
    return `<table class="sheet" style="--h:${h.toFixed(2)}mm;--l:${line.toFixed(2)}mm;--f:${font.toFixed(1)}pt;--b:${box.toFixed(2)}mm"><colgroup><col class="ps-time">${'<col>'.repeat(cols)}</colgroup><thead><tr><th colspan="${cols + 1}"><div class="ps-head"><b>${esc(t.name)}</b><span>${facts(t)}${who}</span></div></th></tr>
      <tr><th>Kolo</th>${Array.from({ length: cols }, (_, i) => `<th>Kurt ${i + 1}</th>`).join('')}</tr></thead>
      <tbody>${slots.map((s) => `<tr><th>${s + 1}.</th>${Array.from({ length: cols }, (_, c) => cell(shown.find((m) => m.slot === s && m.court === c))).join('')}</tr>`).join('')}</tbody></table>`;
  }

  function standTable(t, c) {
    const plan = {};
    t.matches.forEach((m) => m.a.concat(m.b).forEach((i) => { plan[i] = (plan[i] || 0) + 1; }));
    const rows = L.standings(t, c).filter((r) => plan[r.id] || t.players.find((p) => p.id === r.id).active);
    return `<table><thead><tr><th></th><th class="name">Jméno</th><th>Zápasy</th>${t.sets > 1 ? '<th>Sety</th>' : ''}<th>Gemy</th><th>Body</th></tr></thead><tbody>${rows.map((r) => {
      const gone = !t.players.find((p) => p.id === r.id).active;
      return `<tr class="${r.rank === 1 && r.played ? 'first' : ''}"><td>${r.played ? `<i>${r.rank}.</i>` : ''}</td><td class="name"><a href="#h-${r.id}">${nm(r.id)}</a>${gone ? ' <span class="soft">(odešel)</span>' : ''}</td><td>${r.played}/${plan[r.id] || 0}</td>${t.sets > 1 ? `<td>${signed(r.setsFor - r.setsAgainst)}</td>` : ''}<td>${signed(r.gamesFor - r.gamesAgainst)}</td><td class="big">${r.points}</td></tr>`;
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
    if (mostSets(t.matches) > t.sets) return `V některém zápase už jsou zapsané ${mostSets(t.matches)} sety, na míň to nejde přepnout.`;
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
    return `<div class="wrap page"><h1>${old ? 'Upravit turnaj' : 'Nový turnaj'}</h1><form id="tf" novalidate><div class="setup"><div>
      <div class="grid"><div class="field full"><label for="f-name">Název</label><input id="f-name" data-k="name" maxlength="60" value="${esc(d.name)}" placeholder="Turnaj ${date(d.date || today())}"></div>
      <div class="field full"><label for="f-date">Datum</label><input id="f-date" data-k="date" type="date" value="${esc(d.date)}"></div></div>
      <fieldset><legend>Jak se hraje</legend><div class="grid">
        <div class="field full"><span class="lab">Typ</span>${seg('type', [['single', 'Dvouhra'], ['double', 'Čtyřhra']], locked)}</div>
        <div class="field full"><span class="lab">Kategorie</span>${seg('cats', [['0', 'Žádné'], ['2', '2'], ['3', '3']])}</div>
        ${d.type === 'single' ? `<div class="field full"><span class="lab">Losování</span>${seg('format', [['robin', 'Každý s' + NB + 'každým'], ['count', 'Počet zápasů']])}</div>` : ''}
        <div class="field full"><span class="lab">Hraje se na</span>${seg('sets', [['1', 'Gemy'], ['2', '2' + NB + 'sety'], ['3', '3' + NB + 'sety']])}</div>
        ${d.type === 'double' || d.format === 'count' ? `<div class="field full"><span class="lab">Zápasů na hráče</span>${step('perPlayer', 1, 19, 1)}</div>` : ''}
        <div class="field full"><span class="lab">Kurty</span>${step('courts', 1, 8, 1)}</div></div>
        ${d.type === 'double' ? `<p class="note">Parťáci se po každém zápase střídají, body sbírá každý sám za sebe.</p>` : ''}
        ${d.cats.length ? `<p class="note">${d.cats.map((c) => CATS[c]).join(', ').replace(/, ([^,]*)$/, ' a' + NB + '$1')}. Každá kategorie hraje mezi sebou a${NB}má vlastní pořadí, o${NB}kurty se dělí.</p>` : ''}</fieldset></div>
      <fieldset><legend>Kdo hraje: ${d.players.length} z${NB}${MAX_PLAYERS}</legend>
        <div class="add"><input id="f-text" data-k="text" aria-label="Jméno nového hráče" placeholder="Jméno, nebo víc jmen s čárkou" autocomplete="off" enterkeyhint="done" value="${esc(d.text)}"${full ? ' disabled' : ''}><button type="button" class="btn ghost" data-do="addname"${full ? ' disabled' : ''}>Přidat</button></div>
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
      const ms = replan ? L.plan(t) : old.matches;
      $('sum').textContent = `${zap(ms.length)}, ${kol(slotsOf({ matches: ms }))}.` + (old && replan ? ' Neodehrané zápasy se rozlosují znovu.' : '');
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
      if (replan) t.matches = L.plan(t).map((m) => (m.id ? m : { id: uid(), ...m }));
      if (old) state.tournaments[state.tournaments.indexOf(old)] = t; else state.tournaments.push(t);
      draft = null;
    });
    view.tab = 'rozpis'; view.show = '';
    go('t-' + t.id);
    toast(!old ? 'Rozlosováno' : replan ? 'Uloženo a zbytek rozlosován' : 'Uloženo', !!old);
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
      ['played', 'win', 'draw', 'loss', 'setsFor', 'setsAgainst', 'gamesFor', 'gamesAgainst', 'points'].forEach((k) => { x[k] += r[k]; });
      x.tours++;
      if (t.done && r.rank === 1) x.titles++;
    });
    return Object.values(by).map((x) => ({ ...x, rate: L.rate(x), games: x.gamesFor - x.gamesAgainst }));
  }
  const ranked = (k, f) => totals(f).sort((a, b) => b[k] - a[k] || b.points - a.points || b.games - a.games || name(a.id).localeCompare(name(b.id), 'cs'));
  function top3(list, k) {
    const val = (x) => ({ points: pl(x.points, 'bod', 'body', 'bodů'), played: zap(x.played), win: pl(x.win, 'výhra', 'výhry', 'výher'), loss: pl(x.loss, 'prohra', 'prohry', 'proher'), rate: pct(x), games: signed(x.games) + NB + 'gemů', tours: pl(x.tours, 'turnaj', 'turnaje', 'turnajů'), titles: x.titles + '×' + NB + 'první' }[k]);
    return list.length < 3 ? '' : `<ol class="top3">${list.slice(0, 3).map((x, i) => `<li><a href="#h-${x.id}"><i>${i + 1}</i><b data-fit><span>${esc(name(x.id))}</span></b><em>${val(x)}</em></a></li>`).join('')}</ol>`;
  }
  function ladder() {
    const years = [...new Set(state.tournaments.map((t) => t.date.slice(0, 4)))].sort().reverse();
    if (view.year && !years.includes(view.year)) view.year = '';
    const k = view.sort;
    const list = ranked(k, view);
    const sel = (key, label, opts) => `<label>${label}<select id="v-${key}" data-view-key="${key}">${opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`;
    const cols = [['points', 'Body'], ['played', 'Zápasy'], ['win', 'Výhry'], ['loss', 'Prohry'], ['rate', 'Úspěšnost'], ['games', 'Gemy'], ['tours', 'Turnaje'], ['titles', '1.' + NB + 'místa']];
    return `<div class="wrap"><div class="ladder"><div><h1>Žebříček</h1>${top3(list, k)}</div><div class="serve" aria-hidden="true"><i class="man"></i><i class="ball"></i></div></div><section><div class="filters">${sel('year', 'Rok', [['', 'Všechny'], ...years.map((y) => [y, y])])}${sel('cat', 'Kategorie', [['', 'Všechny'], ...Object.entries(CATS)])}${sel('type', 'Typ', [['', 'Vše'], ['single', 'Dvouhra'], ['double', 'Čtyřhra']])}</div>
      ${list.length ? `<div class="scroll wide"><table><thead><tr><th></th><th class="name">Jméno</th>${cols.map(([c, l]) => `<th${c === k ? ' aria-sort="descending"' : ''}><button id="o-${c}" data-do="sort" data-v="${c}">${l}</button></th>`).join('')}</tr></thead><tbody>
      ${list.map((x, i) => `<tr class="${i ? '' : 'first'}"><td><i>${i + 1}.</i></td><td class="name"><a href="#h-${x.id}">${nm(x.id)}</a></td><td class="big">${x.points}</td><td>${x.played}</td><td>${x.win}</td><td>${x.loss}</td><td>${pct(x)}</td><td>${signed(x.games)}</td><td>${x.tours}</td><td>${x.titles}</td></tr>`).join('')}</tbody></table></div>
      <p class="note">Klepnutím na sloupec změníš řazení. Počítají se i${NB}rozehrané turnaje, 1.${NB}místa až po ukončení.</p>` : `<p class="soft">Žádné odehrané zápasy pro tenhle výběr.</p>`}</section></div>`;
  }

  /* ---------- hráči ---------- */
  function people() {
    const tot = Object.fromEntries(totals({}).map((x) => [x.id, x]));
    const list = state.players.slice().sort((a, b) => a.name.localeCompare(b.name, 'cs'));
    return `<div class="wrap page"><h1>Hráči</h1><section class="tight">${list.length ? `<ul class="people">${list.map((p) => `<li><a href="#h-${p.id}">${nm(p.id)}<span class="soft">${tot[p.id] ? zap(tot[p.id].played) : 'ještě nehrál'}</span></a></li>`).join('')}</ul>` : `<p class="soft">Hráče přidáš při zakládání turnaje.</p>`}</section>
      <section><h2>Záloha</h2><p class="soft" style="max-width:62ch;margin-bottom:16px">Všechno je uložené jen v${NB}tomhle prohlížeči. Po turnaji si stáhni zálohu, jde nahrát i${NB}na jiném zařízení.</p>
      <div class="row">${document.documentElement.hasAttribute('data-demo') ? '' : '<button class="btn ghost" data-do="export">Stáhnout zálohu</button>'}<button class="btn ghost" data-do="copy">Zkopírovat zálohu</button><button class="btn ghost" data-do="import">Nahrát zálohu</button></div></section></div>`;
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
    return `<div class="wrap">${wall(esc(p.name), 'wide-wall')}${x ? `<div class="stats"><p><b>${x.played}</b>zápasy</p><p><b>${x.win}</b>výhry</p><p><b>${x.loss}</b>prohry</p><p><b>${pct(x)}</b>úspěšnost</p><p><b>${x.titles}</b>první místa</p></div>` : '<p class="intro">Zatím bez odehraného zápasu.</p>'}
      <div class="two">${e.length ? `<section><h2>Turnaje</h2><table><thead><tr><th class="name">Turnaj</th><th>V/P</th><th>Místo</th></tr></thead><tbody>${e.map(({ t, c, r, of }) => `<tr><td class="name" ><a href="#t-${t.id}">${esc(t.name)}</a><br><span class="soft" style="font-weight:400">${date(t.date)}&ensp;${catTag(c)}</span></td><td>${r.win}/${r.loss}</td><td class="big">${t.done ? r.rank + '. z' + NB + of : 'hraje se'}</td></tr>`).join('')}</tbody></table></section>
      <section><h2>Proti komu</h2><table><thead><tr><th class="name">Soupeř</th><th>Zápasy</th><th>Výhry</th><th>Prohry</th></tr></thead><tbody>${Object.entries(vs).sort((a, b) => b[1].n - a[1].n || name(a[0]).localeCompare(name(b[0]), 'cs')).map(([id, v]) => `<tr><td class="name" ><a href="#h-${id}">${nm(id)}</a></td><td>${v.n}</td><td>${v.w}</td><td>${v.l}</td></tr>`).join('')}</tbody></table></section>` : ''}</div>
      <section class="row"><button class="btn ghost" data-do="rename" data-id="${p.id}">Přejmenovat</button>${used ? '' : `<button class="btn ghost" data-do="delplayer" data-id="${p.id}">Smazat hráče</button>`}</section></div>`;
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
    const n = Math.max(t.sets, sets.length);
    const label = (i) => (n > 1 ? `${i + 1}. set` : 'gemy');
    const slots = Math.max(slotsOf(t), m.slot + 1) + (isNew ? 0 : 1);
    const edit = `<div class="grid">${m.a.map((id, i) => who('a', i, id)).join('')}${m.b.map((id, i) => who('b', i, id)).join('')}
      <select id="d-slot" aria-label="Kolo">${Array.from({ length: slots }, (_, i) => `<option value="${i}"${i === m.slot ? ' selected' : ''}>${kolo(i)}</option>`).join('')}</select>
      <select id="d-court" aria-label="Kurt">${Array.from({ length: Math.max(t.courts, m.court + 1) }, (_, i) => `<option value="${i}"${i === m.court ? ' selected' : ''}>Kurt ${i + 1}</option>`).join('')}</select></div>`;
    const side = (s) => `<div>${s.map((id) => esc(name(id))).join('<br>')}</div>`;
    dlg.innerHTML = isNew ? `<form method="dialog" id="df"><h2>Přidat zápas</h2><p class="soft" style="margin-top:4px">${size === 2 ? 'První dvojice proti druhé.' : 'Kdo proti komu, kdy a' + NB + 'kde.'}</p>${edit.replace('class="grid"', 'class="grid" style="grid-template-columns:1fr 1fr;gap:12px;margin-top:16px"')}<p class="err" id="derr" role="alert" hidden></p><div class="end"><button type="button" class="btn ghost" data-do="close">Zrušit</button><button class="btn">Přidat</button></div></form>`
      : `<div class="duel">${side(m.a)}${side(m.b)}</div><form method="dialog" id="df">
      ${Array.from({ length: n }, (_, i) => `<div class="set"><input id="d-x${i}" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="${label(i)}, ${esc(m.a.map(name).join(' a '))}" value="${sets[i] ? sets[i][0] : ''}"><span>${label(i)}</span><input id="d-y${i}" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="${label(i)}, ${esc(m.b.map(name).join(' a '))}" value="${sets[i] ? sets[i][1] : ''}"></div>`).join('')}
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
      dlg.close();
      return change(() => { m.sets = sets; }, 'Výsledek uložen');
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
      if (!s) return dialogError('Tohle není platná záloha.');
      dlg.close();
      return change(() => { state = s; draft = null; }, 'Záloha nahrána');
    }
  }

  /* ---------- akce ---------- */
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
    finish() {
      const t = here();
      const left = t.matches.filter((m) => !L.isPlayed(m)).length;
      change(() => { t.done = true; }, left ? `Ukončeno, nedohráno: ${zap(left)}` : 'Turnaj ukončen');
    },
    reopen() { const t = here(); change(() => { t.done = false; }, 'Turnaj je znovu otevřený'); },
    deltour() { const t = here(); change(() => { state.tournaments = state.tournaments.filter((x) => x !== t); }); go('turnaje'); toast('Turnaj smazán'); },
    print() { window.print(); },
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

  /* ---------- nápis na míru: šířka písma i velikost se najdou tak, aby text vyplnil svoje místo ---------- */
  function fitAll() {
    app.querySelectorAll('[data-fit]').forEach((el) => {
      const span = el.firstElementChild;
      const cs = getComputedStyle(el);
      const W = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const cap = Number(el.dataset.fit) || parseFloat(cs.getPropertyValue('--cap')) || 0;
      const H = cap ? cap * 1.05 : el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      if (W < 40) return;
      let best = { v: 0 };
      for (const st of cap ? [100, 86, 70] : [118, 100, 84, 70]) {
        el.style.fontStretch = st + '%';
        let lo = 18; let hi = cap || 330;
        for (let i = 0; i < 9; i++) {
          const mid = (lo + hi) / 2;
          el.style.fontSize = mid + 'px';
          if (span.scrollWidth <= W + 1 && span.offsetWidth <= W + 1 && span.offsetHeight <= H) lo = mid; else hi = mid;
        }
        const v = lo * st ** 0.75;
        if (v > best.v) best = { v, lo, st };
      }
      el.style.fontStretch = best.st + '%';
      el.style.fontSize = Math.floor(best.lo) + 'px';
    });
  }

  /* ---------- vykreslení ---------- */
  function render() {
    const h = decodeURIComponent(location.hash.slice(1)) || 'turnaje';
    const keep = document.activeElement && app.contains(document.activeElement) ? document.activeElement.id : '';
    const caret = keep && document.activeElement.type === 'text' ? document.activeElement.selectionStart : null;
    const [, kind, id] = h.match(/^(t|h|upravit)-(.+)$/) || [null, h, null];
    let html;
    if (kind === 'novy') { if (!draft || draft.id) draft = newDraft(); html = form(); }
    else if (kind === 'upravit' && find(id)) { if (!draft || draft.id !== id) draft = editDraft(find(id)); html = form(); }
    else if (kind === 't' && find(id)) html = tournament(find(id));
    else if (kind === 'h' && state.players.some((p) => p.id === id)) html = person(state.players.find((p) => p.id === id));
    else if (kind === 'zebricek') html = ladder();
    else if (kind === 'hraci') html = people();
    else html = home();
    app.innerHTML = html;
    fitAll();
    app.querySelectorAll('[data-view-key]').forEach((s) => { s.value = view[s.dataset.viewKey]; });
    const nav = kind === 'zebricek' ? 'zebricek' : kind === 'hraci' || kind === 'h' ? 'hraci' : 'turnaje';
    document.querySelectorAll('nav a').forEach((a) => { if (a.hash === '#' + nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (keep && $(keep)) { $(keep).focus({ preventScroll: true }); if (caret !== null) try { $(keep).setSelectionRange(caret, caret); } catch { /* typ bez výběru */ } }
    summary();
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do]');
    if (b && !b.disabled) act[b.dataset.do](b);
  });
  document.addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (k && draft) { draft[k] = e.target.value; summary(); }
    if (e.target.id === 'd-file' && e.target.files[0]) e.target.files[0].text().then((s) => { $('d-text').value = s; });
  });
  document.addEventListener('change', (e) => { const k = e.target.dataset.viewKey; if (k) { view[k] = e.target.value; render(); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'f-text') { e.preventDefault(); act.addname(); } });
  document.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.id === 'tf') saveForm(); else submitDialog(); });
  window.addEventListener('hashchange', () => { if (dlg.open) dlg.close(); if (!/^#(novy|upravit)/.test(location.hash)) draft = null; render(); scrollTo(0, 0); });
  let wide = innerWidth;
  window.addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; fitAll(); } });
  if (document.fonts) {
    document.fonts.ready.then(() => { fitAll(); document.documentElement.classList.add('ready'); });
    document.fonts.addEventListener('loadingdone', fitAll); /* háčky a čárky se stahují až s prvním textem, který je potřebuje */
  }
  /* druhá otevřená karta uložila změnu */
  window.addEventListener('storage', (e) => { if (e.key === KEY) { const s = clean(store.load()); if (s && !dlg.open) { state = s; undo = null; render(); } } });
  render();
})();
