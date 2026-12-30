/* Rozlosování a statistiky. Žádné DOM, takže jde testovat v Node: node --test */
(function (root) {
  'use strict';

  const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const isPlayed = (m) => Array.isArray(m.sets) && m.sets.length > 0;
  const sideSize = (t) => (t.type === 'double' ? 2 : 1);

  /* Pevné dvojice: dvojice se losuje a počítá jako jeden hráč. Její id jsou id obou hráčů spojená svislítkem. */
  const fixed = (t) => t.type === 'double' && !!t.pairs;
  const teamKey = (t, ids) => {
    const at = (id) => t.players.findIndex((p) => p.id === id);
    return ids.slice().sort((x, y) => at(x) - at(y)).join('|');
  };
  /* Dvojice, které hrají, a potom ty, které už jen mají zápasy (parťák odešel nebo se vyměnil). */
  function teams(t) {
    const by = new Map(t.players.map((p) => [p.id, p]));
    const out = new Map();
    const add = (ids, active) => {
      const id = teamKey(t, ids);
      if (!out.has(id)) out.set(id, { id, active, cat: (by.get(id.split('|')[0]) || {}).cat });
    };
    t.players.forEach((p) => {
      const q = by.get(p.mate);
      if (q && q !== p && q.mate === p.id && p.active && q.active) add([p.id, q.id], true);
    });
    t.matches.forEach((m) => { add(m.a, false); add(m.b, false); });
    return [...out.values()];
  }
  /* Turnaj dvojic převedený na dvouhru. also: dvojice, které v tom kole nemůžou hrát, protože v zápase je jeden z nich. */
  function collapse(t) {
    const players = teams(t);
    const matches = t.matches.map((m) => {
      const a = teamKey(t, m.a), b = teamKey(t, m.b), on = m.a.concat(m.b);
      return { ...m, a: [a], b: [b], src: m, also: players.filter((p) => p.active && p.id !== a && p.id !== b && p.id.split('|').some((id) => on.includes(id))).map((p) => p.id) };
    });
    return { ...t, type: 'single', pairs: false, players, matches };
  }
  const expand = (list) => list.map(({ src, also, ...m }) => (src && isPlayed(src) ? src : { ...m, a: m.a[0].split('|'), b: m.b[0].split('|') }));

  const shuffle = (list) => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  /* Kurty podle kategorií: t.own říká u každého kurtu, která kategorie na něm hraje. Bez toho jsou kurty společné. */
  const byCat = (t) => Array.isArray(t.own) && t.cats && t.cats.length > 0;
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  const courtsOf = (t, cat) => range(t.courts).filter((i) => !byCat(t) || t.own[i] === cat);
  /* Návrh: každá kategorie jeden kurt, další dostane ta, které by to s nimi trvalo nejdéle. Kurty jedné kategorie jsou vedle sebe. */
  function suggestCourts(t) {
    if (t.courts < t.cats.length) return null;
    const size = sideSize(t) * (fixed(t) ? 0.5 : 1);
    const need = t.cats.map((cat) => {
      const n = (fixed(t) ? teams(t) : t.players).filter((p) => p.active && p.cat === cat).length;
      const all = t.format === 'robin' && size === 1 ? n * (n - 1) / 2 : Math.ceil(n * t.perPlayer / (size * 2));
      return { cat, all, max: Math.floor(n / (size * 2)), k: 1 };
    });
    for (let i = t.cats.length; i < t.courts; i++) {
      const long = (q) => (q.k < q.max ? 1000 : 0) + q.all / q.k;
      need.reduce((a, b) => (long(b) > long(a) ? b : a)).k++;
    }
    return need.flatMap((q) => Array(q.k).fill(q.cat));
  }

  /* Stav rozpisu, ze kterého se losuje dál: kdo kolikrát hrál, s kým a proti komu. Z others se berou jen obsazené kurty. */
  function context(ids, matches, others = []) {
    const c = { count: {}, last: {}, opp: {}, mate: {}, busy: {}, courts: {}, lastSlot: -1 };
    ids.forEach((id) => { c.count[id] = 0; c.last[id] = -1; });
    matches.forEach((m) => note(c, m));
    if (!matches.length) others.forEach((m) => { c.lastSlot = Math.max(c.lastSlot, m.slot); });
    others.forEach((m) => { c.courts[m.slot] = (c.courts[m.slot] || []).concat(m.court); });
    return c;
  }

  function note(c, m) {
    const all = m.a.concat(m.b);
    c.busy[m.slot] = (c.busy[m.slot] || []).concat(all, m.also || []);
    c.courts[m.slot] = (c.courts[m.slot] || []).concat(m.court);
    c.lastSlot = Math.max(c.lastSlot, m.slot);
    all.forEach((id) => {
      c.count[id] = (c.count[id] || 0) + 1;
      c.last[id] = Math.max(c.last[id] === undefined ? -1 : c.last[id], m.slot);
    });
    m.a.forEach((x) => m.b.forEach((y) => { const k = pairKey(x, y); c.opp[k] = (c.opp[k] || 0) + 1; }));
    [m.a, m.b].forEach((s) => { if (s.length === 2) { const k = pairKey(s[0], s[1]); c.mate[k] = (c.mate[k] || 0) + 1; } });
  }

  function freeCourts(c, slot, courts) {
    const used = c.courts[slot] || [];
    return courts.filter((i) => !used.includes(i));
  }

  function splitCost(c, group, size) {
    let cost = 0;
    for (let i = 0; i < group.length; i += size * 2) {
      const a = group.slice(i, i + size);
      const b = group.slice(i + size, i + size * 2);
      a.forEach((x) => b.forEach((y) => { cost += (c.opp[pairKey(x, y)] || 0) ** 2 * 2; }));
      if (size === 2) cost += ((c.mate[pairKey(a[0], a[1])] || 0) ** 2 + (c.mate[pairKey(b[0], b[1])] || 0) ** 2) * 5;
    }
    return cost;
  }

  /* Hráči rozdělení do skupin, které hrají jen mezi sebou. Bez kategorií je skupina jedna. */
  function groups(t) {
    const act = t.players.filter((p) => p.active);
    const cats = t.cats && t.cats.length ? t.cats : [null];
    return cats.map((cat) => act.filter((p) => cat === null || p.cat === cat).map((p) => p.id));
  }

  /* Jedno kolo: hrají ti, kdo mají nejmíň zápasů, při shodě ti, kdo nejdéle čekají.
     want(skupina) říká, kolik zápasů v ní má smysl ještě hrát. */
  function buildSlot(c, sets, slot, courts, size, want) {
    const busy = c.busy[slot] || [];
    const free = freeCourts(c, slot, courts);
    const pools = sets.map((ids) => ({
      n: 0,
      max: want(ids),
      avail: shuffle(ids.filter((id) => !busy.includes(id))).sort((x, y) => c.count[x] - c.count[y] || c.last[x] - c.last[y]),
    }));
    /* Kurt dostane skupina, jejíž další čtveřice nebo dvojice hrála nejmíň a čeká nejdéle. */
    const urgency = (p) => {
      const next = p.avail.slice(p.n * size * 2, (p.n + 1) * size * 2);
      return next.reduce((s, id) => s + c.count[id] * 3 + Math.min(c.last[id], slot) - slot, 0) / next.length + Math.random();
    };
    for (let i = 0; i < free.length; i++) {
      const open = pools.filter((p) => p.n < p.max && p.avail.length >= (p.n + 1) * size * 2);
      if (!open.length) break;
      open.map((p) => ({ p, u: urgency(p) })).sort((x, y) => x.u - y.u)[0].p.n++;
    }
    const out = [];
    pools.filter((p) => p.n).forEach((p) => {
      const group = p.avail.slice(0, p.n * size * 2);
      let best = group;
      let bestCost = splitCost(c, group, size);
      for (let i = 0; i < 60 && bestCost > 0; i++) {
        const g = shuffle(group);
        const cost = splitCost(c, g, size);
        if (cost < bestCost) { best = g; bestCost = cost; }
      }
      for (let i = 0; i < p.n; i++) {
        const q = best.slice(i * size * 2, (i + 1) * size * 2);
        const m = { slot, court: free.shift(), a: q.slice(0, size), b: q.slice(size), sets: null };
        out.push(m);
        note(c, m);
      }
    });
    return out;
  }

  /* Každý odehraje stejný počet zápasů. */
  function planCount(sets, played, others, courts, size, target) {
    const all = sets.flat();
    let best = null;
    for (let run = 0; run < 60; run++) {
      const c = context(all, played, others);
      const out = [];
      const needy = (ids) => ids.filter((id) => c.count[id] < target).length;
      const want = (ids) => {
        const k = needy(ids) / (size * 2);
        return k ? Math.max(1, run % 2 ? Math.floor(k) : Math.ceil(k)) : 0;
      };
      let slot = Math.max(0, c.lastSlot);
      for (let guard = 0; guard < 2000 && needy(all); guard++, slot++) out.push(...buildSlot(c, sets, slot, courts, size, want));
      const over = all.reduce((s, id) => s + Math.max(0, c.count[id] - target), 0);
      const again = (o) => Object.values(o).reduce((s, n) => s + n * (n - 1), 0);
      const cost = over * 40 + c.lastSlot * 15 + again(c.opp) * 3 + again(c.mate) * 9;
      if (!best || cost < best.cost) best = { cost, out };
    }
    return best.out;
  }

  /* Dvojice, které spolu ještě nehrály, v pořadí kruhového losu (r = 0 až 1). */
  function missingPairs(ids, met) {
    const ring = ids.length % 2 ? ids.concat(null) : ids.slice();
    const n = ring.length;
    const pairs = [];
    for (let r = 0; r < n - 1; r++) {
      for (let i = 0; i < n / 2; i++) {
        const a = ring[i];
        const b = ring[n - 1 - i];
        if (a !== null && b !== null && !met[pairKey(a, b)]) pairs.push({ a, b, r: r / (n - 1) });
      }
      ring.splice(1, 0, ring.pop());
    }
    return pairs;
  }

  /* Každý s každým v rámci skupiny. */
  function planRobin(sets, played, others, courts) {
    const all = sets.flat();
    const met = context(all, played).opp;
    const pairs = sets.flatMap((ids) => missingPairs(ids, met));
    const runs = pairs.length > 100 ? 45 : 120;
    let best = null;
    for (let run = 0; run < runs; run++) {
      const c = context(all, played, others);
      const out = [];
      const left = {};
      pairs.forEach((p) => { left[p.a] = (left[p.a] || 0) + 1; left[p.b] = (left[p.b] || 0) + 1; });
      let rest = pairs.slice();
      let gap = 0;
      const byRing = run % 3 === 0;
      const noise = run < 3 ? 0 : 2;
      for (let slot = Math.max(0, c.lastSlot); rest.length; slot++) {
        const free = freeCourts(c, slot, courts);
        const busy = new Set(c.busy[slot] || []);
        const wait = (id) => slot - c.last[id];
        const ranked = rest.map((p) => ({
          p,
          v: (byRing ? -p.r * 200 : (left[p.a] + left[p.b]) * 1.5) + wait(p.a) + wait(p.b) + Math.random() * noise,
        })).sort((x, y) => y.v - x.v);
        const taken = new Set();
        for (const { p } of ranked) {
          if (!free.length) break;
          if (busy.has(p.a) || busy.has(p.b)) continue;
          gap += Math.max(0, wait(p.a) - 1) ** 2 + Math.max(0, wait(p.b) - 1) ** 2;
          const flip = Math.random() < 0.5;
          const m = { slot, court: free.shift(), a: [flip ? p.b : p.a], b: [flip ? p.a : p.b], sets: null };
          busy.add(p.a); busy.add(p.b);
          left[p.a]--; left[p.b]--;
          note(c, m); out.push(m); taken.add(p);
        }
        rest = rest.filter((p) => !taken.has(p));
      }
      const cost = c.lastSlot * 1000 + gap;
      if (!best || cost < best.cost) best = { cost, out };
    }
    return best.out;
  }

  /* Vrátí odehrané zápasy + nově rozlosovaný zbytek. */
  function plan(t) {
    if (fixed(t)) return expand(plan(collapse(t)));
    const size = sideSize(t);
    const sets = groups(t).filter((ids) => ids.length >= size * 2);
    const played = t.matches.filter((m) => isPlayed(m) && !m.final);
    if (!sets.length) return played;
    const draw = (list, mine, others, courts) => (t.format === 'robin' && size === 1
      ? planRobin(list, mine, others, courts)
      : planCount(list, mine, others, courts, size, t.perPlayer));
    /* S vlastními kurty se každá kategorie losuje zvlášť a na ostatní nečeká. */
    const next = !byCat(t) ? draw(sets, played, [], range(t.courts)) : t.cats.flatMap((cat, i) => {
      const ids = groups(t)[i];
      const mine = played.filter((m) => m.a.concat(m.b).some((id) => ids.includes(id)));
      return ids.length < size * 2 ? [] : draw([ids], mine, played.filter((m) => !mine.includes(m)), courtsOf(t, cat));
    });
    /* Finále platí, jen když se základní část nezměnila. */
    const on = new Set(sets.flat());
    const fin = next.length ? [] : t.matches.filter((m) => m.final && (isPlayed(m) || m.a.concat(m.b).every((id) => on.has(id))));
    const done = played.concat(fin.filter(isPlayed));
    return done.concat(next, place(t, fin.filter((m) => !isPlayed(m)), done));
  }

  /* Finále se hrají po základní části, co kurt, to jedno. Kategorie s vlastním kurtem ho má na něm. */
  function place(t, list, before) {
    const from = before.reduce((n, m) => Math.max(n, m.slot + 1), 0);
    const cat = (m) => (t.players.find((p) => p.id === m.a[0]) || {}).cat;
    if (byCat(t) && list.every((m) => courtsOf(t, cat(m)).length)) return list.map((m) => ({ ...m, slot: from, court: courtsOf(t, cat(m))[0] }));
    return list.map((m, i) => ({ ...m, slot: from + Math.floor(i / t.courts), court: i % t.courts }));
  }

  /* Fronta neodehraných zápasů: správce přesunul zápas `id` a chce ho v kole `slot`. `order` jsou id zápasů v novém pořadí.
     Výš ve frontě má přednost. Komu se v kole nenajde volný kurt nebo v něm už hraje, jde do nejbližšího dalšího,
     a volný kurt mezi starým a novým místem zaplní první zápas, který může. Na vzdálenější kola se nesahá, dokud to jde. */
  function reorder(t, order, id, slot) {
    const open = t.matches.filter((m) => !isPlayed(m) && !m.final);
    const fixedOnes = t.matches.filter((m) => isPlayed(m));
    const byId = new Map(open.map((m) => [m.id, m]));
    const list = order.map((x) => byId.get(x)).filter(Boolean).concat(open.filter((m) => !order.includes(m.id)));
    const moved = byId.get(id);
    const from = Math.min(...open.map((m) => m.slot));
    const cat = (m) => (t.players.find((p) => p.id === m.a[0]) || {}).cat;
    const own = byCat(t);
    const allowed = (m) => { const c = own ? courtsOf(t, cat(m)) : []; return c.length ? c : range(t.courts); };
    const lo = Math.max(from, Math.min(slot, moved.slot));
    let hi = Math.max(slot, moved.slot);
    const slots = new Map();
    const inSlot = (s) => { if (!slots.has(s)) slots.set(s, fixedOnes.filter((m) => m.slot === s)); return slots.get(s); };
    const free = (m, s) => allowed(m).find((c) => !inSlot(s).some((x) => x.court === c));
    const busy = (m, s) => inSlot(s).some((x) => x.a.concat(x.b).some((p) => m.a.includes(p) || m.b.includes(p)));
    list.forEach((m) => {
      let s = m === moved ? Math.max(from, slot) : m.slot <= hi ? Math.max(from, Math.min(m.slot, lo)) : m.slot;
      while (busy(m, s) || free(m, s) === undefined) s++;
      if (m === moved) hi = Math.max(hi, s);
      inSlot(s).push({ ...m, slot: s, court: free(m, s) });
    });
    /* prázdná kola zmizí a kolo, ve kterém se nic nezměnilo, si nechá i kurty */
    let n = from;
    const next = [];
    [...slots.keys()].filter((s) => s >= from).sort((a, b) => a - b).forEach((s) => {
      const now = slots.get(s).filter((m) => !isPlayed(m));
      if (!slots.get(s).length) return;
      const was = open.filter((m) => m.slot === s).sort((a, b) => a.court - b.court);
      const same = was.length === now.length && was.every((m, i) => m.id === now[i].id);
      now.forEach((m, i) => next.push({ ...m, slot: slots.get(s).some(isPlayed) ? s : n, court: same ? was[i].court : m.court }));
      n = Math.max(n, slots.get(s).some(isPlayed) ? s : n) + 1;
    });
    const done = fixedOnes.concat(next.sort((a, b) => a.slot - b.slot || a.court - b.court));
    return done.concat(place(t, t.matches.filter((m) => m.final && !isPlayed(m)), done));
  }

  /* Finále v každé kategorii: ve dvouhře a u pevných dvojic první proti druhému, ve čtyřhře se střídáním první se čtvrtým proti druhému s třetím.
     Dva hráči už spolu hráli, ti finále nepotřebují. tie: o postupu rozhodlo jen pořadí v seznamu, skóre je stejné.
     Nejsilnější kategorie jde na řadu poslední. */
  function finals(t) {
    if (fixed(t)) return expand(finals(collapse(t)));
    const need = sideSize(t) * 2;
    const cats = t.cats && t.cats.length ? t.cats : [null];
    const group = t.matches.filter((m) => isPlayed(m) && !m.final);
    const list = cats.slice().reverse().map((cat) => {
      const on = standings({ ...t, matches: group }, cat).filter((r) => t.players.find((p) => p.id === r.id).active);
      const top = on.slice(0, need);
      if (on.length < Math.max(3, need) || top.some((r) => !r.played)) return null;
      const id = top.map((r) => r.id);
      const next = on[need];
      return {
        cat, final: true, sets: null, a: need === 2 ? [id[0]] : [id[0], id[3]], b: need === 2 ? [id[1]] : [id[1], id[2]],
        tie: next && next.rank === top[need - 1].rank ? on.filter((r) => r.rank === next.rank).map((r) => r.id) : null,
      };
    }).filter(Boolean);
    return place(t, list, group);
  }

  /* Jedno kolo navíc na konec rozpisu. */
  function extraRound(t) {
    if (fixed(t)) return expand(extraRound(collapse(t)));
    const sets = groups(t);
    const c = context(sets.flat(), t.matches);
    const slot = c.lastSlot + 1;
    if (byCat(t)) return sets.flatMap((ids, i) => buildSlot(c, [ids], slot, courtsOf(t, t.cats[i]), sideSize(t), () => Infinity));
    return buildSlot(c, sets, slot, range(t.courts), sideSize(t), () => Infinity);
  }

  /* 1 vyhrála strana A, -1 strana B, 0 remíza */
  function outcome(m) {
    const s = m.sets.reduce((d, [x, y]) => d + Math.sign(x - y), 0);
    return Math.sign(s);
  }

  const blank = () => ({ played: 0, win: 0, draw: 0, loss: 0, setsFor: 0, setsAgainst: 0, gamesFor: 0, gamesAgainst: 0, points: 0 });

  function tally(matches, ids) {
    const rows = {};
    (ids || []).forEach((id) => { rows[id] = blank(); });
    matches.filter(isPlayed).forEach((m) => {
      const o = outcome(m);
      [[m.a, 1], [m.b, -1]].forEach(([side, sign]) => side.forEach((id) => {
        const r = rows[id] || (rows[id] = blank());
        r.played++;
        if (o === 0) { r.draw++; r.points += 1; } else if (o === sign) { r.win++; r.points += 2; } else r.loss++;
        m.sets.forEach(([x, y]) => {
          const mine = sign === 1 ? x : y;
          const theirs = sign === 1 ? y : x;
          r.gamesFor += mine; r.gamesAgainst += theirs;
          if (mine > theirs) r.setsFor++; else if (mine < theirs) r.setsAgainst++;
        });
      }));
    });
    return rows;
  }

  const rate = (r) => (r.played ? (r.win + r.draw / 2) / r.played : 0);

  /* Pořadí: body, rozdíl setů (jen když se hraje na víc setů), rozdíl gemů, získané gemy. Úplná shoda = stejné místo.
     U pevných dvojic je řádek jedna dvojice, ids jsou hráči v něm. Čísla jsou ze základní části. Odehrané finále určí první místa, v "all" jsou součty i s ním. */
  function standings(t, cat) {
    if (fixed(t)) return standings(collapse(t), cat);
    const who = t.players.filter((p) => !cat || p.cat === cat);
    const ids = who.map((p) => p.id);
    const rows = tally(t.matches.filter((m) => !m.final), ids);
    const all = tally(t.matches, ids);
    const score = (r) => [Math.sign(r.played), r.points, t.sets > 1 ? r.setsFor - r.setsAgainst : 0, r.gamesFor - r.gamesAgainst, r.gamesFor];
    const cmp = (x, y) => { const a = score(x), b = score(y); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i]; return 0; };
    const list = who.map(({ id, active }) => ({ id, ids: id.split('|'), active, ...rows[id], all: all[id] })).sort(cmp);
    const f = t.matches.find((m) => m.final && isPlayed(m) && ids.includes(m.a[0]) && outcome(m));
    const won = f ? (outcome(f) > 0 ? f.a : f.b) : [];
    const lost = f ? (outcome(f) > 0 ? f.b : f.a) : [];
    const stage = (r) => (won.includes(r.id) ? 0 : lost.includes(r.id) ? 1 : 2);
    list.sort((x, y) => stage(x) - stage(y));
    list.forEach((r, i) => { const p = list[i - 1]; r.rank = i && stage(p) === stage(r) && (stage(r) < 2 || cmp(p, r) === 0) ? p.rank : i + 1; });
    return list;
  }

  /* Sloučení změn, když mezitím uložil někdo jiný. base = poslední společný stav.
     Moje změny mají přednost, cizí zůstanou všude, kam jsem nesáhl. Smazané zmizí, jen když to druhý mezitím neupravil. */
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function mergeList(base, mine, theirs, both) {
    const by = (list) => new Map(list.map((x) => [x.id, x]));
    const B = by(base), M = by(mine), T = by(theirs);
    const out = [];
    theirs.forEach((t) => {
      const m = M.get(t.id), b = B.get(t.id);
      if (!m) { if (!b || !eq(b, t)) out.push(t); } else out.push(b && eq(b, m) ? t : !b || eq(b, t) || !both ? m : both(b, m, t));
    });
    mine.forEach((m) => { if (!T.has(m.id) && !(B.has(m.id) && eq(B.get(m.id), m))) out.push(m); });
    return out;
  }
  function mergeTournament(b, m, t) {
    const out = {};
    Object.keys(m).forEach((key) => { out[key] = key === 'players' || key === 'matches' ? mergeList(b[key], m[key], t[key]) : eq(b[key], m[key]) ? t[key] : m[key]; });
    const all = b.players.concat(t.players, m.players);
    out.matches.forEach((x) => x.a.concat(x.b).forEach((id) => { if (!out.players.some((p) => p.id === id)) out.players.push(all.filter((p) => p.id === id).pop()); }));
    return out;
  }
  function merge(base, mine, theirs) {
    const out = { ...theirs, players: mergeList(base.players, mine.players, theirs.players), tournaments: mergeList(base.tournaments, mine.tournaments, theirs.tournaments, mergeTournament) };
    const all = base.players.concat(theirs.players, mine.players);
    out.tournaments.forEach((t) => t.players.forEach(({ id }) => { if (!out.players.some((p) => p.id === id)) out.players.push(all.filter((p) => p.id === id).pop()); }));
    return out;
  }

  const api = { byCat, suggestCourts, fixed, teams, teamKey, plan, groups, extraRound, finals, place, reorder, standings, tally, outcome, isPlayed, sideSize, rate, pairKey, merge };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Tenis = api;
})(typeof window !== 'undefined' ? window : globalThis);
