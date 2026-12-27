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
          id: id(t.id), name: str(t.name), date: re(t.date, /^\d{4}-\d\d-\d\d$/), start: re(t.start, /^\d\d:\d\d$/),
          type: t.type === 'double' ? 'double' : 'single', format: t.format === 'count' ? 'count' : 'robin',
          perPlayer: num(t.perPlayer, 1, 30), courts: num(t.courts, 1, 20), minutes: num(t.minutes, 1, 600), done: !!t.done,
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
  const clock = (t, slot) => { const [h, m] = t.start.split(':').map(Number); const x = h * 60 + m + slot * t.minutes; return Math.floor(x / 60) % 24 + ':' + String(x % 60).padStart(2, '0'); };
  const name = (id) => (state.players.find((p) => p.id === id) || { name: '?' }).name;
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

  /* Kurt v perspektivě, spočítaný ze skutečných rozměrů (23,77 × 10,97 m). */
  const COURT = '<svg class="hero-court" viewBox="0 0 900 520" aria-hidden="true" preserveAspectRatio="xMidYMid slice"><polygon fill="#c75a19" points="600.7,710.7 1047.9,392.1 369.6,119.1 43.1,180.9"/><g fill="#fff"><polygon points="572.0,604.8 582.6,598.4 89.4,182.3 82.8,183.6"/><polygon points="942.9,378.3 948.1,375.1 363.1,128.9 358.5,129.8"/><polygon points="634.7,566.5 644.2,560.7 129.1,174.6 122.8,175.8"/><polygon points="909.2,398.9 914.8,395.5 333.8,134.7 329.0,135.6"/><polygon points="572.0,604.8 948.1,375.1 938.1,370.9 562.1,596.2"/><polygon points="84.8,185.3 366.0,130.2 363.1,128.9 82.8,183.6"/><polygon points="433.6,413.0 705.2,301.4 698.3,298.3 427.3,408.2"/><polygon points="186.8,224.6 415.6,171.4 412.1,169.8 184.0,222.5"/><polygon points="580.7,352.6 587.7,349.7 309.5,193.5 303.6,194.9"/></g><polygon fill="#a5470f" points="202.5,322.5 585.6,209.2 576.2,197.6 206.1,302.8"/><polygon fill="#01503b" fill-opacity=".62" points="202.5,322.5 585.6,209.2 587.7,177.1 419.4,227.6 197.6,282.4"/><path stroke="#fff" stroke-opacity=".34" stroke-width="1" d="M217.9 316.8L214.0 282.6M233.2 312.3L229.6 278.4M248.1 307.9L244.8 274.2M262.8 303.5L259.8 270.1M277.3 299.3L274.5 266.1M291.4 295.1L288.9 262.2M305.3 291.0L303.0 258.3M319.0 287.0L316.9 254.6M332.4 283.0L330.5 250.8M345.5 279.2L343.9 247.2M358.5 275.3L357.1 243.6M371.2 271.6L370.0 240.1M383.7 267.9L382.7 236.6M395.9 264.3L395.1 233.2M408.0 260.7L407.4 229.9M419.9 257.2L419.4 226.6M431.5 253.8L431.3 223.4M443.0 250.4L442.9 220.2M454.3 247.1L454.3 217.1M465.4 243.8L465.6 214.0M476.3 240.6L476.7 211.0M487.0 237.4L487.5 208.0M497.6 234.3L498.3 205.1M508.0 231.2L508.8 202.2M518.2 228.2L519.2 199.4M528.3 225.2L529.4 196.6M538.3 222.3L539.4 193.8M548.0 219.4L549.3 191.1M557.7 216.6L559.1 188.5M567.1 213.8L568.7 185.9M576.5 211.0L578.1 183.3M201.3 313.3L586.1 201.8M200.2 304.0L586.6 194.3M199.1 295.3L587.0 187.4"/><polyline fill="none" stroke="#fff" stroke-width="6" stroke-linejoin="round" points="197.6,282.4 419.4,227.6 587.7,177.1"/><path stroke="#fff" stroke-width="7" stroke-linecap="round" d="M202.5 322.5L197.3 280.5M585.6 209.2L587.7 175.6"/><ellipse fill="#a5470f" cx="552.7" cy="386.4" rx="15" ry="6"/><g class="ball"><circle cx="547.4" cy="339.9" r="15" fill="#fff"/><path d="M538.4 327.9q12 10 4 26M556.4 327.9q-10 12 2 25" fill="none" stroke="#01503b" stroke-width="2"/></g></svg>';

  /* ---------- turnaje ---------- */
  const winnersOf = (t) => (t.cats.length ? t.cats : [null]).map((c) => ({ c, w: L.standings(t, c).filter((r) => r.rank === 1 && r.played) })).filter((x) => x.w.length);

  function facts(t) {
    const on = t.players.filter((p) => p.active || t.matches.some((m) => m.a.concat(m.b).includes(p.id))).length;
    return [date(t.date), t.type === 'double' ? 'čtyřhra' : 'dvouhra', hra(on)].join(', ');
  }

  function home() {
    const live = state.tournaments.filter((t) => !t.done).sort(byDate);
    const done = state.tournaments.filter((t) => t.done).sort(byDate);
    const t = live[0];
    let hero;
    if (t) {
      const n = t.matches.filter(L.isPlayed).length;
      hero = `<h1>${esc(t.name)}</h1><p class="lead">Odehráno ${n} z${NB}${zap(t.matches.length).replace('zápasy', 'zápasů')}.</p>
        <div class="row"><a class="btn go" href="#t-${t.id}">Otevřít rozpis</a><a class="btn ghost" href="#novy">Nový turnaj</a></div>`;
    } else {
      hero = `<h1>${done.length ? 'Kdy se hraje příště?' : 'Připrav první turnaj'}</h1><p class="lead">Zadej hráče a${NB}kurty, zápasy se rozlosují samy.</p>
        <div class="row"><a class="btn go" href="#novy">Nový turnaj</a>${done.length ? '' : '<button class="btn ghost" data-do="demo">Zkusit ukázku</button>'}</div>`;
    }
    const line = (x) => `<li><a href="#t-${x.id}"><span class="soft">${date(x.date)}</span><h3>${esc(x.name)}</h3>
      <span class="winners">${x.done ? winnersOf(x).map(({ c, w }) => `<span>${c ? catTag(c) + ' ' : 'Vítěz '}<b>${w.map((r) => esc(name(r.id))).join(', ')}</b></span>`).join('') || 'Bez výsledků' : 'Rozehráno'}</span></a></li>`;
    return `<div class="band hero"><div class="wrap"><div class="say">${hero}</div>${COURT}</div></div>${state.demo ? '<div class="demo"><div class="wrap row"><p>Prohlížíš si ukázková data s vymyšlenými jmény.</p><button class="link" data-do="wipe">Smazat a začít načisto</button></div></div>' : ''}<div class="wrap">${t ? upNext(t) : ''}
      ${live.length > 1 ? `<section><h2>Další rozehrané</h2><ul class="hist">${live.slice(1).map(line).join('')}</ul></section>` : ''}
      <div class="duo"><section><h2>Historie</h2>${done.length ? `<ul class="hist">${done.map(line).join('')}</ul>` : '<p class="soft">Tady se objeví každý ukončený turnaj i s vítězi.</p>'}</section>${topFive()}</div></div>`;
  }

  const nextSlot = (t) => t.matches.filter((m) => !L.isPlayed(m)).reduce((n, m) => Math.min(n, m.slot), Infinity);
  function upNext(t) {
    const s = nextSlot(t);
    if (s === Infinity) return '';
    const ms = t.matches.filter((m) => m.slot === s && !L.isPlayed(m)).sort((a, b) => a.court - b.court);
    return `<section><div class="head"><h2>Na řadě v${NB}${clock(t, s)}</h2></div><div class="courts fit">${ms.map((m) => matchCard(t, m, true)).join('')}</div></section>`;
  }
  function topFive() {
    const list = ranked('points', {}).slice(0, 5);
    return list.length ? `<section><div class="head"><h2>Žebříček</h2><a href="#zebricek">Celý žebříček</a></div><table><thead><tr><th></th><th class="name">Jméno</th><th>Zápasy</th><th>Výhry</th><th>Body</th></tr></thead><tbody>${list.map((x, i) => `<tr class="${i ? '' : 'first'}"><td><i>${i + 1}.</i></td><td class="name"><a href="#h-${x.id}">${esc(name(x.id))}</a></td><td>${x.played}</td><td>${x.win}</td><td class="big">${x.points}</td></tr>`).join('')}</tbody></table></section>` : '';
  }

  function matchCard(t, m, hot) {
    const p = L.isPlayed(m);
    const o = p ? L.outcome(m) : 0;
    const side = (ids, win) => `<span class="pair${win ? ' won' : ''}${ids.includes(view.show) ? ' me' : ''}">${ids.map((i) => esc(name(i))).join('<br>')}</span>`;
    const score = p ? m.sets.map(([x, y]) => x + ':' + y).join('<br>') : 'Zadat';
    const say = `Kurt ${m.court + 1}, ${clock(t, m.slot)}: ${m.a.map(name).join(' a ')} proti ${m.b.map(name).join(' a ')}, ${p ? 'výsledek ' + m.sets.map((s) => s.join(':')).join(', ') : 'zadat výsledek'}`;
    return `<div style="--c:${m.court + 1}"><p class="tag"><span>Kurt ${m.court + 1}</span>${catTag(catOf(t, m.a[0]))}</p>
      <button class="court ${p ? 'done' : hot ? 'hot' : ''}" data-do="match" data-t="${t.id}" data-id="${m.id}" aria-label="${esc(say)}">${side(m.a, o > 0)}<span class="net${p ? ' score' : ''}">${score}</span>${side(m.b, o < 0)}</button></div>`;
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
      plan += `<div class="slot"><div class="when"><time>${clock(t, s)}</time>${s === next && !t.done ? '<span class="now">Na řadě</span>' : ''}</div>
        <div class="courts${view.show || t.courts > 4 ? '' : ' fix'}" style="--n:${Math.max(2, t.courts)}">${ms.map((m) => matchCard(t, m, s === next)).join('')}</div>
        ${off.length && !view.show ? `<p class="off">Volno: ${off.join(', ')}</p>` : ''}</div>`;
    }
    const opts = `<option value="">Všechny zápasy</option>${t.cats.map((c) => `<option value="${c}">Kategorie ${CATS[c]}</option>`).join('')}${t.players.map((p) => [p.id, name(p.id)]).sort((a, b) => a[1].localeCompare(b[1], 'cs')).map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}`;
    const tables = (t.cats.length ? t.cats : [null]).map((c) => `<div>${c ? `<h3>${catTag(c)}</h3>` : ''}${standTable(t, c)}</div>`).join('');
    const end = total ? `Konec asi v${NB}${clock(t, slotsOf(t))}` : '';
    return `<div class="band slim"><div class="wrap"><div><h1>${esc(t.name)}</h1><p class="lead">${facts(t)}${t.done ? `, ${zap(played)}` : ''}</p>
      <div class="row">${t.done ? '<button class="btn ghost" data-do="reopen">Znovu otevřít</button>' : `<button class="btn go" data-do="finish"${played ? '' : ' disabled'}>Ukončit turnaj</button><a class="btn ghost" href="#upravit-${t.id}">Hráči a${NB}kurty</a>`}</div></div>
      ${t.done ? `<div class="champs">${winnersOf(t).map(({ c, w }) => `<p><span>${c ? catTag(c) : 'Vítěz'}</span><b>${w.map((r) => esc(name(r.id))).join(', ')}</b></p>`).join('')}</div>` : `<div class="prog"><p><b>${played}</b> z${NB}${total} odehráno</p><div class="bar"><i style="width:${total ? played / total * 100 : 0}%"></i></div><p>${end}</p></div>`}</div></div>
      <div class="wrap"><div class="tabs seg">${[['rozpis', 'Rozpis'], ['poradi', 'Pořadí']].map(([k, l]) => `<button data-do="tab" data-v="${k}" aria-pressed="${view.tab === k}">${l}</button>`).join('')}</div>
      <div class="split${view.show ? ' lit' : ''}" data-view="${view.tab}"><section class="plan"><div class="head"><h2>Rozpis zápasů</h2><select id="show" data-view-key="show" aria-label="Které zápasy zobrazit" style="width:auto">${opts}</select></div>
        ${plan || '<p class="soft">Žádné zápasy. Přidej hráče přes tlačítko Hráči a kurty.</p>'}
        ${t.done ? '' : `<div class="row" style="padding-top:22px;border-top:1px solid var(--line)"><button class="btn ghost" data-do="round">Přidat kolo</button><button class="btn ghost" data-do="newmatch">Přidat zápas</button></div><p class="note">V${NB}přidaném kole nastoupí ti, kdo mají nejmíň zápasů.</p>`}
      </section><section class="side"><h2>Pořadí</h2>${tables}<p class="note">Výhra 2${NB}body, remíza 1. Při shodě rozhodují sety a${NB}potom gemy. Zápasy: odehráno z${NB}naplánovaných.</p></section></div>
      <section><button class="link" data-do="deltour">Smazat turnaj</button></section></div>`;
  }

  function standTable(t, c) {
    const plan = {};
    t.matches.forEach((m) => m.a.concat(m.b).forEach((i) => { plan[i] = (plan[i] || 0) + 1; }));
    const rows = L.standings(t, c).filter((r) => plan[r.id] || t.players.find((p) => p.id === r.id).active);
    return `<table><thead><tr><th></th><th class="name">Jméno</th><th>Zápasy</th><th>Sety</th><th>Gemy</th><th>Body</th></tr></thead><tbody>${rows.map((r) => {
      const gone = !t.players.find((p) => p.id === r.id).active;
      return `<tr class="${r.rank === 1 && r.played ? 'first' : ''}"><td>${r.played ? `<i>${r.rank}.</i>` : ''}</td><td class="name"><a href="#h-${r.id}">${esc(name(r.id))}</a>${gone ? ' <span class="soft">(odešel)</span>' : ''}</td><td>${r.played}/${plan[r.id] || 0}</td><td>${signed(r.setsFor - r.setsAgainst)}</td><td>${signed(r.gamesFor - r.gamesAgainst)}</td><td class="big">${r.points}</td></tr>`;
    }).join('')}</tbody></table>`;
  }

  /* ---------- formulář turnaje ---------- */
  function lastCat(id) {
    const t = state.tournaments.filter((x) => x.cats.length && x.players.some((p) => p.id === id && p.cat)).sort(byDate)[0];
    return t ? t.players.find((p) => p.id === id).cat : null;
  }
  function newDraft() {
    const last = state.tournaments.slice().sort(byDate)[0] || {};
    return { id: null, name: '', date: today(), start: last.start || '09:00', minutes: last.minutes || 30, courts: last.courts || 2, type: last.type || 'single', format: last.format || 'robin', perPlayer: last.perPlayer || 3, cats: (last.cats || []).slice(), players: [], text: '' };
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
    if (!/^\d{4}-\d\d-\d\d$/.test(t.date) || !/^\d\d:\d\d$/.test(t.start)) return 'Doplň datum a začátek.';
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
    const step = (key, lo, hi, by, unit) => `<div class="step"><button type="button" id="m-${key}" data-do="step" data-k="${key}" data-v="${-by}" aria-label="Méně"${d[key] <= lo ? ' disabled' : ''}>−</button><output>${d[key]}${unit || ''}</output><button type="button" id="p-${key}" data-do="step" data-k="${key}" data-v="${by}" aria-label="Více"${d[key] >= hi ? ' disabled' : ''}>+</button></div>`;
    const rest = state.players.filter((p) => !d.players.some((x) => x.id === p.id)).sort((a, b) => a.name.localeCompare(b.name, 'cs'));
    const full = d.players.length >= MAX_PLAYERS;
    return `<div class="wrap page"><h1>${old ? 'Upravit turnaj' : 'Nový turnaj'}</h1><form id="tf" novalidate><div class="setup"><div>
      <div class="grid"><div class="field full"><label for="f-name">Název</label><input id="f-name" data-k="name" maxlength="60" value="${esc(d.name)}" placeholder="Turnaj ${date(d.date || today())}"></div>
      <div class="field"><label for="f-date">Datum</label><input id="f-date" data-k="date" type="date" value="${esc(d.date)}"></div>
      <div class="field"><label for="f-start">Začátek</label><input id="f-start" data-k="start" type="time" value="${esc(d.start)}"></div></div>
      <fieldset style="margin-top:44px"><legend>Jak se hraje</legend><div class="grid">
        <div class="field full"><span class="lab">Typ</span>${seg('type', [['single', 'Dvouhra'], ['double', 'Čtyřhra']], locked)}</div>
        <div class="field full"><span class="lab">Kategorie</span>${seg('cats', [['0', 'Žádné'], ['2', '2'], ['3', '3']])}</div>
        ${d.type === 'single' ? `<div class="field full"><span class="lab">Losování</span>${seg('format', [['robin', 'Každý s' + NB + 'každým'], ['count', 'Počet zápasů']])}</div>` : ''}
        ${d.type === 'double' || d.format === 'count' ? `<div class="field full"><span class="lab">Zápasů na hráče</span>${step('perPlayer', 1, 19, 1)}</div>` : ''}
        <div class="field"><span class="lab">Kurty</span>${step('courts', 1, 8, 1)}</div>
        <div class="field"><span class="lab">Délka zápasu</span>${step('minutes', 10, 180, 5, NB + 'min')}</div></div>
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
      $('sum').textContent = `${zap(ms.length)}, konec asi v${NB}${clock(t, slotsOf({ matches: ms }))}.` + (old && replan ? ' Neodehrané zápasy se rozlosují znovu.' : '');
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
  function podium(list, k) {
    if (list.length < 3) return '';
    const val = (x) => ({ points: pl(x.points, 'bod', 'body', 'bodů'), played: zap(x.played), win: pl(x.win, 'výhra', 'výhry', 'výher'), loss: pl(x.loss, 'prohra', 'prohry', 'proher'), rate: pct(x), games: signed(x.games) + NB + 'gemů', tours: pl(x.tours, 'turnaj', 'turnaje', 'turnajů'), titles: x.titles + '×' + NB + 'první' }[k]);
    return `<div class="podium">${[1, 0, 2].map((i) => `<a class="p${i + 1}" href="#h-${list[i].id}"><b>${esc(name(list[i].id))}</b><div><i>${i + 1}</i><span>${val(list[i])}</span></div></a>`).join('')}</div>`;
  }
  function ladder() {
    const years = [...new Set(state.tournaments.map((t) => t.date.slice(0, 4)))].sort().reverse();
    if (view.year && !years.includes(view.year)) view.year = '';
    const k = view.sort;
    const list = ranked(k, view);
    const sel = (key, label, opts) => `<label>${label}<select id="v-${key}" data-view-key="${key}">${opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`;
    const cols = [['points', 'Body'], ['played', 'Zápasy'], ['win', 'Výhry'], ['loss', 'Prohry'], ['rate', 'Úspěšnost'], ['games', 'Gemy'], ['tours', 'Turnaje'], ['titles', '1.' + NB + 'místa']];
    return `<div class="wrap page"><div class="head"><h1>Žebříček</h1><div class="filters">${sel('year', 'Rok', [['', 'Všechny'], ...years.map((y) => [y, y])])}${sel('cat', 'Kategorie', [['', 'Všechny'], ...Object.entries(CATS)])}${sel('type', 'Typ', [['', 'Vše'], ['single', 'Dvouhra'], ['double', 'Čtyřhra']])}</div></div>
      ${podium(list, k)}<section>${list.length ? `<div class="scroll wide"><table><thead><tr><th></th><th class="name">Jméno</th>${cols.map(([c, l]) => `<th${c === k ? ' aria-sort="descending"' : ''}><button id="o-${c}" data-do="sort" data-v="${c}">${l}</button></th>`).join('')}</tr></thead><tbody>
      ${list.map((x, i) => `<tr class="${i ? '' : 'first'}"><td><i>${i + 1}.</i></td><td class="name"><a href="#h-${x.id}">${esc(name(x.id))}</a></td><td class="big">${x.points}</td><td>${x.played}</td><td>${x.win}</td><td>${x.loss}</td><td>${pct(x)}</td><td>${signed(x.games)}</td><td>${x.tours}</td><td>${x.titles}</td></tr>`).join('')}</tbody></table></div>
      <p class="note">Klepnutím na sloupec změníš řazení. Počítají se i${NB}rozehrané turnaje, 1.${NB}místa až po ukončení.</p>` : `<p class="soft">Žádné odehrané zápasy pro tenhle výběr.</p>`}</section></div>`;
  }

  /* ---------- hráči ---------- */
  function people() {
    const tot = Object.fromEntries(totals({}).map((x) => [x.id, x]));
    const list = state.players.slice().sort((a, b) => a.name.localeCompare(b.name, 'cs'));
    return `<div class="wrap page"><h1>Hráči</h1><section style="margin-top:24px">${list.length ? `<ul class="people">${list.map((p) => `<li><a href="#h-${p.id}"><b>${esc(p.name)}</b><span class="soft">${tot[p.id] ? zap(tot[p.id].played) : 'ještě nehrál'}</span></a></li>`).join('')}</ul>` : `<p class="soft">Hráče přidáš při zakládání turnaje.</p>`}</section>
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
    return `<div class="band slim"><div class="wrap"><h1>${esc(p.name)}</h1>${x ? `<div class="stats"><div><b>${x.played}</b>zápasy</div><div><b>${x.win}</b>výhry</div><div><b>${x.loss}</b>prohry</div><div><b>${pct(x)}</b>úspěšnost</div><div><b>${x.titles}</b>první místa</div></div>` : '<p class="lead">Zatím bez odehraného zápasu.</p>'}</div></div>
      <div class="wrap"><div class="two">${e.length ? `<section><h2>Turnaje</h2><table><thead><tr><th class="name">Turnaj</th><th>V/P</th><th>Místo</th></tr></thead><tbody>${e.map(({ t, c, r, of }) => `<tr><td class="name" style="width:auto"><a href="#t-${t.id}">${esc(t.name)}</a><br><span class="soft" style="font-weight:400">${date(t.date)} ${catTag(c)}</span></td><td>${r.win}/${r.loss}</td><td class="big">${t.done ? r.rank + '. z' + NB + of : 'hraje se'}</td></tr>`).join('')}</tbody></table></section>
      <section><h2>Proti komu</h2><table><thead><tr><th class="name">Soupeř</th><th>Zápasy</th><th>Výhry</th><th>Prohry</th></tr></thead><tbody>${Object.entries(vs).sort((a, b) => b[1].n - a[1].n || name(a[0]).localeCompare(name(b[0]), 'cs')).map(([id, v]) => `<tr><td class="name" style="width:auto"><a href="#h-${id}">${esc(name(id))}</a></td><td>${v.n}</td><td>${v.w}</td><td>${v.l}</td></tr>`).join('')}</tbody></table></section>` : ''}</div>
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
    const n = Math.max(1, sets.length);
    const slots = Math.max(slotsOf(t), m.slot + 1) + (isNew ? 0 : 1);
    const edit = `<div class="grid">${m.a.map((id, i) => who('a', i, id)).join('')}${m.b.map((id, i) => who('b', i, id)).join('')}
      <select id="d-slot" aria-label="Čas">${Array.from({ length: slots }, (_, i) => `<option value="${i}"${i === m.slot ? ' selected' : ''}>${clock(t, i)}</option>`).join('')}</select>
      <select id="d-court" aria-label="Kurt">${Array.from({ length: Math.max(t.courts, m.court + 1) }, (_, i) => `<option value="${i}"${i === m.court ? ' selected' : ''}>Kurt ${i + 1}</option>`).join('')}</select></div>`;
    const side = (s) => `<div>${s.map((id) => esc(name(id))).join('<br>')}</div>`;
    dlg.innerHTML = isNew ? `<form method="dialog" id="df"><h2>Přidat zápas</h2><p class="soft" style="margin-top:4px">${size === 2 ? 'První dvojice proti druhé.' : 'Kdo proti komu, kdy a' + NB + 'kde.'}</p>${edit.replace('class="grid"', 'class="grid" style="grid-template-columns:1fr 1fr;gap:12px;margin-top:16px"')}<p class="err" id="derr" role="alert" hidden></p><div class="end"><button type="button" class="btn ghost" data-do="close">Zrušit</button><button class="btn">Přidat</button></div></form>`
      : `<div class="duel">${side(m.a)}${side(m.b)}</div><form method="dialog" id="df">
      ${[0, 1, 2].map((i) => `<div class="set"${i < n ? '' : ' hidden'}><input id="d-x${i}" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="${i + 1}. set, ${esc(m.a.map(name).join(' a '))}" value="${sets[i] ? sets[i][0] : ''}"><span>${i + 1}. set</span><input id="d-y${i}" inputmode="numeric" maxlength="2" autocomplete="off" aria-label="${i + 1}. set, ${esc(m.b.map(name).join(' a '))}" value="${sets[i] ? sets[i][1] : ''}"></div>`).join('')}
      <button type="button" class="link" data-do="moreset"${n > 2 ? ' hidden' : ''}>Přidat set</button>
      <p class="err" id="derr" role="alert" hidden></p>
      <div class="end"><button type="button" class="btn ghost" data-do="close">Zrušit</button><button class="btn go">Uložit výsledek</button></div>
      <details><summary>Změnit hráče, čas nebo kurt</summary>${edit}<div class="row"><button type="button" class="btn ghost" data-do="moved">Uložit změnu</button><button type="button" class="link" data-do="delmatch">Smazat zápas</button></div></details>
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
      if (o.court === next.court) return { err: `Kurt ${o.court + 1} je v ${clock(t, o.slot)} obsazený.` };
      const hit = all.find((id) => o.a.concat(o.b).includes(id));
      if (hit) return { err: `${name(hit)} už v ${clock(t, o.slot)} hraje na kurtu ${o.court + 1}.` };
    }
    return { next };
  }
  function readScore() {
    const sets = [];
    for (let i = 0; i < 3; i++) {
      const x = $('d-x' + i).value.trim();
      const y = $('d-y' + i).value.trim();
      if (!x && !y) continue;
      if (!/^\d{1,2}$/.test(x) || !/^\d{1,2}$/.test(y)) return { err: `Doplň obě čísla v ${i + 1}. setu.` };
      sets.push([Number(x), Number(y)]);
    }
    return sets.length ? { sets } : { err: 'Zadej skóre aspoň jednoho setu.' };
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
    close() { dlg.close(); },
    moreset(b) { const h = dlg.querySelector('.set[hidden]'); if (h) { h.hidden = false; h.querySelector('input').focus(); } b.hidden = !dlg.querySelector('.set[hidden]'); },
    clearscore() { const { m } = box; dlg.close(); change(() => { m.sets = null; }, 'Výsledek smazán'); },
    moved() { const { err, next } = readMatch(); if (err) return dialogError(err); const { m } = box; dlg.close(); change(() => Object.assign(m, next), 'Zápas změněn'); },
    delmatch() { const { t, m } = box; dlg.close(); change(() => { t.matches = t.matches.filter((x) => x !== m); }, 'Zápas smazán'); },
    set(b) {
      const { k, v } = b.dataset;
      if (k === 'cats') {
        draft.cats = CAT_SETS[v].slice();
        draft.players.forEach((p) => { if (!draft.cats.includes(p.cat)) p.cat = catFor(p.id); });
      } else draft[k] = v;
      render();
    },
    step(b) { const lim = { perPlayer: [1, 19], courts: [1, 8], minutes: [10, 180] }[b.dataset.k]; draft[b.dataset.k] = Math.min(lim[1], Math.max(lim[0], draft[b.dataset.k] + Number(b.dataset.v))); render(); },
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
  /* druhá otevřená karta uložila změnu */
  window.addEventListener('storage', (e) => { if (e.key === KEY) { const s = clean(store.load()); if (s && !dlg.open) { state = s; undo = null; render(); } } });
  render();
})();
