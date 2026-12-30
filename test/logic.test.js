const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');

const make = (n, o = {}) => ({
  type: 'single', format: 'robin', perPlayer: 3, courts: 2, matches: [],
  players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, active: true })), ...o,
});
const counts = (ms) => { const c = {}; ms.forEach((m) => [...m.a, ...m.b].forEach((i) => { c[i] = (c[i] || 0) + 1; })); return c; };
const pairs = (ms) => ms.map((m) => L.pairKey(m.a[0], m.b[0]));
function valid(ms, courts) {
  const seen = {}, court = {};
  ms.forEach((m) => {
    assert.ok(m.court < courts);
    assert.ok(!court[m.slot + '/' + m.court], 'dva zápasy na jednom kurtu'); court[m.slot + '/' + m.court] = 1;
    [...m.a, ...m.b].forEach((i) => { assert.ok(!seen[m.slot + '/' + i], 'hráč na dvou kurtech'); seen[m.slot + '/' + i] = 1; });
  });
}
const slots = (ms) => Math.max(...ms.map((m) => m.slot)) + 1;

test('každý s každým: 2 až 20 hráčů, 1 až 5 kurtů', () => {
  for (let n = 2; n <= 20; n++) for (let courts = 1; courts <= 5; courts++) {
    const ms = L.plan(make(n, { courts }));
    valid(ms, courts);
    assert.equal(ms.length, n * (n - 1) / 2);
    assert.equal(new Set(pairs(ms)).size, ms.length);
    const min = Math.max(Math.ceil(ms.length / courts), n % 2 ? n : n - 1);
    assert.ok(slots(ms) <= min + 1, `${n} hráčů / ${courts} kurtů: ${slots(ms)} kol, minimum ${min}`);
  }
});

test('stejný počet zápasů: nikdo nemá míň a nejvýš se dorovnává o jeden', () => {
  for (const type of ['single', 'double']) for (let n = type === 'double' ? 4 : 2; n <= 20; n++) for (const courts of [1, 2, 3]) for (const k of [2, 3, 5]) {
    const ms = L.plan(make(n, { type, courts, format: 'count', perPlayer: k }));
    valid(ms, courts);
    const c = Object.values(counts(ms));
    const size = type === 'double' ? 4 : 2;
    assert.equal(c.length, n);
    assert.ok(Math.min(...c) >= k && Math.max(...c) <= k + 1, `${type} n=${n} k=${k}: ${c}`);
    assert.ok(ms.length <= Math.ceil(n * k / size) + 1);
  }
});

test('8 hráčů, 3 zápasy: žádný soupeř dvakrát', () => {
  const ms = L.plan(make(8, { format: 'count', perPlayer: 3 }));
  assert.equal(new Set(pairs(ms)).size, ms.length);
});

test('hráč přijde a jiný odejde: odehrané zůstane, zbytek se dopočítá', () => {
  const t = make(6);
  t.matches = L.plan(t);
  t.matches.filter((m) => m.slot < 2).forEach((m) => { m.sets = [[6, 3]]; });
  const done = t.matches.filter(L.isPlayed);
  t.players[0].active = false;
  t.players.push({ id: 'novy', active: true });
  const ms = L.plan(t);
  valid(ms, 2);
  done.forEach((m) => assert.ok(ms.includes(m)));
  const fresh = ms.filter((m) => !L.isPlayed(m));
  assert.ok(!counts(fresh).p0);
  assert.equal(counts(fresh).novy, 5);
  assert.equal(new Set(pairs(ms)).size, ms.length);
});

test('kolo navíc dostanou ti, kdo hráli nejmíň', () => {
  const t = make(5, { courts: 1 });
  t.matches = [{ slot: 0, court: 0, a: ['p0'], b: ['p1'], sets: [[6, 1]] }, { slot: 1, court: 0, a: ['p2'], b: ['p0'], sets: null }];
  const [m] = L.extraRound(t);
  assert.deepEqual([...m.a, ...m.b].sort(), ['p3', 'p4']);
  assert.equal(m.slot, 2);
});

test('pořadí, remíza a sety', () => {
  const t = make(3, { sets: 3 });
  t.matches = [
    { slot: 0, court: 0, a: ['p0'], b: ['p1'], sets: [[6, 4], [3, 6], [10, 7]] },
    { slot: 1, court: 0, a: ['p1'], b: ['p2'], sets: [[6, 4], [4, 6]] },
  ];
  const s = L.standings(t);
  assert.deepEqual(s.map((r) => r.id), ['p0', 'p2', 'p1']);
  assert.deepEqual(s.map((r) => r.points), [2, 1, 1]);
  assert.equal(s[0].setsFor, 2);
});

test('na jeden set rozhodují při shodě bodů gemy, ne sety', () => {
  const t = make(4, { sets: 1 });
  t.matches = [
    { slot: 0, court: 0, a: ['p0'], b: ['p3'], sets: [[6, 5]] },
    { slot: 0, court: 1, a: ['p1'], b: ['p2'], sets: [[6, 0]] },
    { slot: 1, court: 0, a: ['p1'], b: ['p3'], sets: [[4, 6]] },
  ];
  assert.deepEqual(L.standings(t).map((r) => r.id), ['p1', 'p3', 'p0', 'p2']);
});

test('kategorie hrají jen mezi sebou a dělí se o kurty', () => {
  for (const [cats, sizes] of [[['hrac', 'kreten'], [5, 6]], [['hrac', 'hraten', 'kreten'], [7, 7, 6]], [['hrac', 'hraten', 'kreten'], [4, 3, 8]]])
    for (const format of ['robin', 'count']) for (const courts of [1, 2, 3, 4]) {
      const cat = sizes.flatMap((k, i) => Array(k).fill(cats[i]));
      const t = make(cat.length, { cats, format, courts });
      t.players.forEach((p, i) => { p.cat = cat[i]; });
      const of = Object.fromEntries(t.players.map((p) => [p.id, p.cat]));
      t.matches = L.plan(t);
      valid(t.matches, courts);
      t.matches.forEach((m) => assert.equal(of[m.a[0]], of[m.b[0]]));
      const c = counts(t.matches);
      if (format === 'robin') {
        assert.equal(t.matches.length, sizes.reduce((s, k) => s + k * (k - 1) / 2, 0));
        t.players.forEach((p) => assert.equal(c[p.id], sizes[cats.indexOf(p.cat)] - 1));
        const min = Math.max(Math.ceil(t.matches.length / courts), ...sizes.map((k) => (k % 2 ? k : k - 1)));
        assert.ok(slots(t.matches) <= min + 1, `${sizes} / ${courts}: ${slots(t.matches)} vs ${min}`);
      } else t.players.forEach((p) => assert.ok(c[p.id] === 3 || c[p.id] === 4));
      assert.equal(L.standings(t, 'kreten').length, sizes[sizes.length - 1]);
      valid(t.matches.concat(L.extraRound(t)), courts);
    }
});

test('málo hráčů nespadne', () => {
  assert.deepEqual(L.plan(make(1)), []);
  assert.deepEqual(L.plan(make(3, { type: 'double' })), []);
  assert.deepEqual(L.extraRound(make(1)), []);
});

test('kdo ještě nehrál, je v pořadí až za těmi, co prohráli', () => {
  const t = make(3);
  t.matches = [{ slot: 0, court: 0, a: ['p1'], b: ['p2'], sets: [[6, 0]] }];
  assert.deepEqual(L.standings(t).map((r) => r.id), ['p1', 'p2', 'p0']);
});

/* ---------- slučování změn dvou zařízení ---------- */
const copy = (x) => JSON.parse(JSON.stringify(x));
const saved = () => ({
  v: 1, players: ['p0', 'p1', 'p2', 'p3'].map((id) => ({ id, name: id })),
  tournaments: [{ id: 't', name: 'Turnaj', done: false, players: ['p0', 'p1', 'p2', 'p3'].map((id) => ({ id, active: true })),
    matches: [{ id: 'a', a: ['p0'], b: ['p1'], sets: null }, { id: 'b', a: ['p2'], b: ['p3'], sets: null }] }],
});

test('výsledky ze dvou zařízení se sečtou', () => {
  const base = saved(), mine = saved(), theirs = saved();
  mine.tournaments[0].matches[0].sets = [[6, 1]];
  theirs.tournaments[0].matches[1].sets = [[2, 6]];
  theirs.tournaments[0].name = 'Jiný název';
  const out = L.merge(base, mine, theirs);
  assert.deepEqual(out.tournaments[0].matches.map((m) => m.sets), [[[6, 1]], [[2, 6]]]);
  assert.equal(out.tournaments[0].name, 'Jiný název');
});

test('při sporu o stejný zápas platí moje úprava', () => {
  const base = saved(), mine = saved(), theirs = saved();
  mine.tournaments[0].matches[0].sets = [[6, 1]];
  theirs.tournaments[0].matches[0].sets = [[1, 6]];
  assert.deepEqual(L.merge(base, mine, theirs).tournaments[0].matches[0].sets, [[6, 1]]);
});

test('smazané zmizí, ale cizí výsledek se smazáním neztratí', () => {
  const base = saved(), mine = saved(), theirs = saved();
  mine.tournaments[0].matches = [];
  theirs.tournaments[0].matches[1].sets = [[6, 0]];
  assert.deepEqual(L.merge(base, mine, theirs).tournaments[0].matches.map((m) => m.id), ['b']);
  assert.deepEqual(L.merge(base, mine, saved()).tournaments[0].matches, []);
  assert.deepEqual(L.merge(base, { ...saved(), tournaments: [] }, saved()).tournaments, []);
});

test('nový turnaj z obou stran zůstane a hráči v něm nechybí', () => {
  const base = saved(), mine = saved(), theirs = saved();
  mine.tournaments.push({ ...copy(base.tournaments[0]), id: 'm' });
  theirs.players = theirs.players.filter((p) => p.id !== 'p3');
  theirs.tournaments = [{ ...copy(base.tournaments[0]), id: 'n', players: [{ id: 'p0', active: true }], matches: [] }];
  const out = L.merge(base, mine, theirs);
  assert.deepEqual(out.tournaments.map((t) => t.id).sort(), ['m', 'n']);
  const known = new Set(out.players.map((p) => p.id));
  out.tournaments.forEach((t) => t.players.forEach((p) => assert.ok(known.has(p.id))));
});

/* ---------- finále ---------- */
const played = (n, o) => { const t = make(n, o); t.matches = L.plan(t).map((m, i) => ({ id: 'm' + i, ...m, sets: [m.a[0] < m.b[0] ? [6, 1] : [1, 6]] })); return t; };

test('finále: první proti druhému, vítěz je první, tabulka zůstane ze základní části', () => {
  const t = played(5);
  const [f] = L.finals(t);
  assert.deepEqual([f.a, f.b], [['p0'], ['p1']]);
  assert.ok(t.matches.every((m) => m.slot < f.slot));
  t.matches.push({ ...f, id: 'f' });
  assert.equal(L.standings(t)[0].id, 'p0');
  t.matches[t.matches.length - 1].sets = [[3, 6]];
  const s = L.standings(t);
  assert.deepEqual(s.map((r) => [r.id, r.rank]), [['p1', 1], ['p0', 2], ['p2', 3], ['p3', 4], ['p4', 5]]);
  assert.deepEqual([s[1].points, s[1].played, s[1].all.played, s[0].all.points], [8, 4, 5, 8]);
});

test('finále ve čtyřhře: 1. a 4. proti 2. a 3., vyhrávají oba', () => {
  const t = played(8, { type: 'double', format: 'count', perPlayer: 4 });
  const top = L.standings(t).slice(0, 4).map((r) => r.id);
  const [f] = L.finals(t);
  assert.deepEqual([f.a, f.b], [[top[0], top[3]], [top[1], top[2]]]);
  t.matches.push({ ...f, id: 'f', sets: [[2, 6]] });
  assert.deepEqual(L.standings(t).slice(0, 5).map((r) => r.rank), [1, 1, 3, 3, 5]);
  assert.deepEqual(L.standings(t).slice(0, 2).map((r) => r.id).sort(), [top[1], top[2]].sort());
});

test('finále v kategoriích: na jednom kurtu po sobě, nejsilnější poslední, dva hráči ho nemají', () => {
  const cat = [...Array(4).fill('hrac'), ...Array(3).fill('hraten'), ...Array(2).fill('kreten')];
  const t = make(9, { cats: ['hrac', 'hraten', 'kreten'], courts: 1 });
  t.players.forEach((p, i) => { p.cat = cat[i]; });
  t.matches = L.plan(t).map((m, i) => ({ id: 'm' + i, ...m, sets: [[6, 2]] }));
  const f = L.finals(t);
  assert.deepEqual(f.map((m) => m.cat), ['hraten', 'hrac']);
  assert.equal(f[1].slot, f[0].slot + 1);
  valid(t.matches.concat(f), 1);
  assert.equal(L.standings(t, 'kreten')[0].rank, 1);
});

test('finále: shoda na postupu se ohlásí a bez odehraného zápasu nepostoupí nikdo', () => {
  const t = make(3);
  assert.deepEqual(L.finals(t), []);
  t.matches = [['p0', 'p1'], ['p0', 'p2']].map(([a, b], i) => ({ id: 'm' + i, slot: i, court: 0, a: [a], b: [b], sets: [[6, 3]] }));
  assert.deepEqual(L.finals(t)[0].tie, ['p1', 'p2']);
});

test('úprava turnaje: finále přežije změnu kurtů, ale ne nového hráče', () => {
  const t = played(4);
  t.matches.push({ ...L.finals(t)[0], id: 'f', court: 1 });
  t.courts = 1;
  const kept = L.plan(t).filter((m) => m.final);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].court, 0);
  t.players.push({ id: 'novy', active: true });
  assert.equal(L.plan(t).filter((m) => m.final).length, 0);
  t.players.pop(); t.players[1].active = false;
  assert.equal(L.plan(t).filter((m) => m.final).length, 0);
});

const duo = (n, o = {}) => {
  const t = make(n * 2, { type: 'double', pairs: true, ...o });
  t.players.forEach((p, i) => { p.mate = 'p' + (i % 2 ? i - 1 : i + 1); });
  return t;
};
const team = (s) => s.slice().sort((x, y) => x.slice(1) - y.slice(1)).join('|');

test('pevné dvojice: 2 až 10 dvojic, parťák se nikdy nezmění', () => {
  for (let n = 2; n <= 10; n++) for (let courts = 1; courts <= 4; courts++) for (const format of ['robin', 'count']) {
    const t = duo(n, { courts, format });
    const ms = L.plan(t);
    valid(ms, courts);
    ms.forEach((m) => [m.a, m.b].forEach((s) => { assert.equal(s.length, 2); assert.equal(t.players.find((p) => p.id === s[0]).mate, s[1]); }));
    if (format === 'robin') {
      assert.equal(ms.length, n * (n - 1) / 2);
      assert.equal(new Set(ms.map((m) => [team(m.a), team(m.b)].sort().join())).size, ms.length);
    } else { const c = Object.values(counts(ms)); assert.ok(c.length === n * 2 && Math.min(...c) >= 3 && Math.max(...c) <= 4); }
    assert.ok(ms.every((m) => !('src' in m) && !('also' in m)));
  }
});

test('pevné dvojice: pořadí a finále se počítají za dvojici', () => {
  const t = duo(4);
  t.matches = L.plan(t).map((m, i) => ({ id: 'm' + i, ...m, sets: [Number(m.a[0].slice(1)) < Number(m.b[0].slice(1)) ? [6, 2] : [2, 6]] }));
  const s = L.standings(t);
  assert.deepEqual(s.map((r) => [r.id, r.points]), [['p0|p1', 6], ['p2|p3', 4], ['p4|p5', 2], ['p6|p7', 0]]);
  assert.deepEqual(s[0].ids, ['p0', 'p1']);
  const [f] = L.finals(t);
  assert.deepEqual([f.a, f.b, f.tie], [['p0', 'p1'], ['p2', 'p3'], null]);
  t.matches.push({ ...f, id: 'f', sets: [[3, 6]] });
  assert.deepEqual(L.standings(t).map((r) => r.rank), [1, 2, 3, 4]);
  assert.equal(L.standings(t)[0].id, 'p2|p3');
  assert.deepEqual(L.plan(t).filter((m) => m.final).length, 1);
  valid(L.extraRound(t), 2);
});

test('pevné dvojice: výměna parťáka uprostřed turnaje', () => {
  for (let k = 0; k < 30; k++) {
    const t = duo(5, { courts: 3 });
    t.matches = L.plan(t).map((m, i) => ({ id: 'm' + i, ...m, sets: m.slot < 1 || (m.slot === 1 && m.court === 0) ? [[6, 1]] : null }));
    const done = t.matches.filter(L.isPlayed);
    const p = Object.fromEntries(t.players.map((x) => [x.id, x]));
    p.p1.active = false; p.p1.mate = null; p.p0.mate = 'novy';
    t.players.push({ id: 'novy', active: true, mate: 'p0' });
    const ms = L.plan(t);
    valid(ms, 3);
    done.forEach((m) => assert.ok(ms.includes(m)));
    const fresh = counts(ms.filter((m) => !L.isPlayed(m)));
    assert.equal(fresh.p1, undefined);
    assert.equal(fresh.novy, 4);
    const rows = L.standings({ ...t, matches: ms });
    assert.equal(rows.find((r) => r.id === 'p0|p1').active, false);
    assert.equal(rows.find((r) => r.id === 'p0|novy').active, true);
  }
});

test('pevné dvojice: jednostranný zápis parťáka se nepočítá', () => {
  const t = duo(3);
  t.players[0].mate = 'p2';
  assert.deepEqual(L.teams({ ...t, matches: [] }).map((x) => x.id), ['p2|p3', 'p4|p5']);
});

test('kurty podle kategorií: každá hraje jen na svých, i po změně, v přidaném kole a ve finále', () => {
  const cats = ['hrac', 'hraten', 'kreten'];
  for (const [type, pairsOn] of [['single', false], ['double', false], ['double', true]]) for (const sizes of [[5, 4, 5], [8, 4, 8], [4, 6, 10]]) for (const format of ['robin', 'count']) for (const courts of [3, 4, 6]) {
    const cat = sizes.flatMap((n, i) => Array(n).fill(cats[i])).filter((c, i, all) => !pairsOn || all.slice(0, i + 1).filter((x) => x === c).length <= Math.floor(all.filter((x) => x === c).length / 2) * 2);
    const t = make(cat.length, { cats, type, format, courts, pairs: pairsOn });
    t.players.forEach((p, i) => { p.cat = cat[i]; });
    if (pairsOn) t.players.forEach((p, i) => { p.mate = t.players[i % 2 ? i - 1 : i + 1].id; });
    t.own = L.suggestCourts(t);
    assert.equal(t.own.length, courts);
    cats.forEach((c) => assert.ok(t.own.includes(c)));
    const of = (id) => t.players.find((p) => p.id === id).cat;
    const check = (ms) => { valid(ms, courts); ms.forEach((m) => m.a.concat(m.b).forEach((id) => assert.equal(of(id), t.own[m.court]))); };
    t.matches = L.plan(t);
    check(t.matches);
    cats.forEach((c) => {
      const mine = t.matches.filter((m) => of(m.a[0]) === c);
      assert.equal(Math.min(...mine.map((m) => m.slot)), 0, 'každá začíná hned');
      if (format === 'robin' && type === 'single') { const n = sizes[cats.indexOf(c)]; assert.equal(mine.length, n * (n - 1) / 2); }
    });
    check(t.matches.concat(L.extraRound(t)));
    t.matches.filter((m) => m.slot < 2).forEach((m, i) => { m.sets = [[6, i % 5]]; });
    const done = t.matches.filter(L.isPlayed);
    t.matches = L.plan(t);
    done.forEach((m) => assert.ok(t.matches.includes(m)));
    check(t.matches);
    t.matches.forEach((m, i) => { m.sets = m.sets || [[6, i % 5]]; });
    const f = L.finals(t);
    check(t.matches.concat(f));
    assert.ok(f.every((m) => m.slot === f[0].slot));
  }
});

test('kurty podle kategorií zapnuté uprostřed turnaje nepřekryjí odehrané zápasy', () => {
  const cats = ['hrac', 'kreten'];
  for (let i = 0; i < 20; i++) {
    const t = make(10, { cats, courts: 3 });
    t.players.forEach((p, k) => { p.cat = cats[k % 2]; });
    t.matches = L.plan(t);
    t.matches.slice().sort(() => Math.random() - 0.5).slice(0, 7).forEach((m) => { m.sets = [[6, 2]]; });
    t.own = ['kreten', 'hrac', 'hrac'];
    const ms = L.plan(t);
    valid(ms, 3);
    assert.equal(new Set(pairs(ms)).size, 20);
    ms.filter((m) => !L.isPlayed(m)).forEach((m) => assert.equal(t.own[m.court], t.players.find((p) => p.id === m.a[0]).cat));
  }
  assert.equal(L.suggestCourts(make(6, { cats, courts: 1 })), null);
});

test('fronta: přesun zápasu nikdy nedá hráče dvakrát do kola ani dva zápasy na kurt', () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const forms = [
    { type: 'single', cats: [], courts: 2 }, { type: 'single', cats: ['hrac', 'kreten'], courts: 3, own: ['hrac', 'hrac', 'kreten'] },
    { type: 'single', cats: ['hrac', 'hraten', 'kreten'], courts: 2 }, { type: 'double', cats: [], courts: 2 }, { type: 'double', pairs: true, cats: [], courts: 2 },
  ];
  forms.forEach((f, k) => {
    const players = Array.from({ length: 12 }, (_, i) => ({ id: 'p' + i, active: true, cat: f.cats.length ? f.cats[i % f.cats.length] : null, mate: f.pairs ? 'p' + (i ^ 1) : null }));
    const t = { format: f.type === 'single' ? 'robin' : 'count', perPlayer: 4, sets: 1, own: null, ...f, players, matches: [] };
    t.matches = L.plan(t).map((m, i) => ({ id: 'm' + i, ...m }));
    t.matches.filter((m) => m.slot === 0 || (m.slot === 1 && m.court === 0)).forEach((m) => { m.sets = [[6, 2]]; });
    for (let step = 0; step < 60; step++) {
      const open = t.matches.filter((m) => !m.sets).sort((a, b) => a.slot - b.slot || a.court - b.court);
      const ids = open.map((m) => m.id);
      const x = rnd(ids.length);
      const y = rnd(ids.length);
      const slot = open[y].slot;
      const [id] = ids.splice(x, 1);
      ids.splice(y, 0, id);
      const before = JSON.stringify(t.matches.filter((m) => m.sets));
      const rounds = Math.max(...t.matches.map((m) => m.slot));
      const out = L.reorder(t, ids, id, slot);
      assert.equal(out.length, t.matches.length, `forma ${k}`);
      assert.equal(new Set(out.map((m) => m.id)).size, out.length);
      assert.equal(JSON.stringify(out.filter((m) => m.sets)), before);
      const used = new Set();
      const seen = new Set();
      out.forEach((m) => {
        assert.ok(!used.has(m.slot + '/' + m.court), `kurt dvakrát, forma ${k}`);
        used.add(m.slot + '/' + m.court);
        assert.ok(m.court < t.courts);
        if (f.own && !m.sets) assert.equal(f.own[m.court], players.find((p) => p.id === m.a[0]).cat);
        m.a.concat(m.b).forEach((p) => { assert.ok(!seen.has(m.slot + p), `hráč dvakrát, forma ${k}`); seen.add(m.slot + p); });
      });
      assert.ok(Math.max(...out.map((m) => m.slot)) <= rounds + 2);
      t.matches = out;
    }
    const slots = [...new Set(t.matches.map((m) => m.slot))].sort((a, b) => a - b);
    slots.forEach((s, i) => assert.equal(s, i, `prázdné kolo, forma ${k}`));
  });
});
test('fronta: zápas z posledního kola se dostane na řadu a na vzdálená kola se nesáhne', () => {
  const players = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, active: true, cat: null, mate: null }));
  const t = { type: 'single', format: 'robin', perPlayer: 3, courts: 2, sets: 1, cats: [], own: null, players, matches: [] };
  t.matches = L.plan(t).map((m, i) => ({ id: 'm' + i, ...m }));
  const open = t.matches.slice().sort((a, b) => a.slot - b.slot || a.court - b.court);
  const ids = open.map((m) => m.id);
  const id = ids[9];
  const out = L.reorder(t, [id, ...ids.filter((x) => x !== id)], id, 0);
  assert.equal(out.find((m) => m.id === id).slot, 0);
  open.filter((m) => m.slot > open[9].slot).forEach((m) => { const n = out.find((x) => x.id === m.id); assert.deepEqual([n.slot, n.court], [m.slot, m.court]); });
});
