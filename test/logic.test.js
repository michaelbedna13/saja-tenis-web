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
