/* Ukázková data: devět odehraných turnajů ve dvou letech a jeden rozehraný. Jména jsou vymyšlená. */
window.demoData = function () {
  'use strict';
  const names = ['Aleš', 'Bohouš', 'Cyril', 'Dan', 'Emil', 'Filip', 'Gusta', 'Honza', 'Ivan', 'Jarda', 'Kuba', 'Láďa', 'Míra', 'Ota'];
  const players = names.map((name, i) => ({ id: 'u' + i, name }));
  const day = (back) => { const d = new Date(); d.setDate(d.getDate() - back); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const build = (o, ids, catOf, rounds) => {
    const mate = (k) => (o.pairs ? 'u' + ids[k % 2 ? k - 1 : k + 1] : null);
    const t = { type: 'single', format: 'robin', perPlayer: 3, courts: 2, sets: 1, done: false, matches: [], cats: [], ...o, players: ids.map((i, k) => ({ id: 'u' + i, active: true, cat: catOf ? catOf(i) : null, mate: mate(k) })) };
    t.matches = Tenis.plan(t).map((m, i) => ({ id: t.id + 'm' + i, ...m }));
    /* v rozehraném turnaji prohodí kola tak, aby byl na řadě zápas z každé kategorie a v ukázce byly vidět všechny karty */
    const catsIn = (slot) => new Set(t.matches.filter((m) => m.slot === slot).map((m) => t.players.find((p) => p.id === m.a[0]).cat)).size;
    const best = t.done ? rounds : [...new Set(t.matches.map((m) => m.slot))].sort((a, b) => catsIn(b) - catsIn(a) || a - b)[0];
    t.matches.forEach((m) => { m.slot = m.slot === best ? rounds : m.slot === rounds ? best : m.slot; });
    t.matches.filter((m) => m.slot < rounds).forEach((m) => {
      const skill = (s) => s.reduce((n, id) => n + Number(id.slice(1)), 0) / s.length;
      const aWins = skill(m.a) + Math.random() * 6 < skill(m.b) + Math.random() * 6;
      const low = Math.floor(Math.random() * 5);
      m.sets = [aWins ? [6, low] : [low, 6]];
    });
    if (t.done && o.id !== 'd0') {
      t.matches.push(...Tenis.finals(t).map(({ cat, tie, ...m }) => ({ id: t.id + 'f' + cat, ...m, sets: [Math.random() < 0.7 ? [6, 4] : [5, 7]] })));
    }
    return t;
  };
  return {
    v: 1, demo: true, players,
    tournaments: [
      build({ id: 'd1', name: 'Podzimní kurt', date: day(70), courts: 2, cats: ['hrac', 'kreten'], done: true }, [0, 1, 2, 3, 4, 6, 7, 8, 9, 10], (i) => (i < 5 ? 'hrac' : 'kreten'), 99),
      build({ id: 'd0', name: 'Letní střídačka', date: day(131), type: 'double', format: 'count', perPlayer: 4, done: true }, [0, 1, 2, 3, 5, 6, 8, 10], null, 99),
      build({ id: 'd4', name: 'Červnová antuka', date: day(196), courts: 3, cats: ['hrac', 'hraten', 'kreten'], done: true }, [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12], (i) => (i < 4 ? 'hrac' : i < 9 ? 'hraten' : 'kreten'), 99),
      build({ id: 'd5', name: 'Jarní dvojice', date: day(244), type: 'double', pairs: true, done: true }, [1, 2, 0, 7, 3, 8, 4, 10], null, 99),
      build({ id: 'd6', name: 'Zimní hala', date: day(318), courts: 2, cats: ['hrac', 'kreten'], done: true }, [0, 1, 2, 4, 5, 8, 9, 11, 12, 13], (i) => (i < 5 ? 'hrac' : 'kreten'), 99),
      build({ id: 'd2', name: 'Čtyřhry v hale', date: day(28), type: 'double', pairs: true, done: true }, [0, 3, 1, 6, 2, 9, 5, 11, 4, 7], null, 99),
      build({ id: 'd7', name: 'Mikulášský turnaj', date: day(389), courts: 3, cats: ['hrac', 'hraten', 'kreten'], done: true }, [0, 1, 3, 4, 5, 6, 8, 9, 10, 12, 13], (i) => (i < 5 ? 'hrac' : i < 9 ? 'hraten' : 'kreten'), 99),
      build({ id: 'd8', name: 'Srpnové dvojice', date: day(500), type: 'double', pairs: true, done: true }, [2, 5, 0, 8, 1, 10, 3, 6], null, 99),
      build({ id: 'd9', name: 'První turnaj', date: day(592), done: true }, [0, 1, 2, 3, 5, 6], null, 99),
      build({ id: 'd3', name: 'Vánoční turnaj', date: day(0), courts: 3, cats: ['hrac', 'hraten', 'kreten'], own: ['hrac', 'hraten', 'kreten'] }, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], (i) => (i < 5 ? 'hrac' : i < 9 ? 'hraten' : 'kreten'), 3),
    ],
  };
};
