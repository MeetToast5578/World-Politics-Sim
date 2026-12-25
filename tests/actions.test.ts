import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/engine/sim';
import { ACTIONS } from '../src/engine/actions';
import { CHOICES } from '../src/engine/systems/crises';
import { HELD } from '../src/engine/systems/budget';
import { sanctionsBy } from '../src/engine/systems/diplomacy';
import { loadWorld, saveWorld } from '../src/engine/save';
import type { Action } from '../src/engine/state';
import { b, years } from './helpers';

const start = (seed: number, as?: string) => {
  const s = new Simulation(b, { seed }), id = (x: string) => s.st.ids.indexOf(x);
  const give = (k: string, x: Partial<Action> = {}) => s.order({ k, c: id(as ?? 'USA'), ...x });
  if (as) expect(give('play')).toBeNull();
  return { s, id, give, f: s.st.f };
};
const treaty = (s: Simulation, label: string) => s.st.treaties.findIndex((t) => t.label === label);
const [escalate, , giveIn, hold] = CHOICES.map((_, i) => i);

describe('orders', () => {
  it('refuses what a government cannot do, in words, and changes nothing', () => {
    const { s, id, give } = start(1, 'USA'), before = s.hash();
    const no: [string, Partial<Action>][] = [['nonsense', {}], ['constructor', {}], ['play', { c: 9999 }], ['play', { c: 1.5 }], ['budget.taxes', {}], ['budget.taxes', { v: 0.9 }], ['budget.taxes', { v: NaN }], ['budget.release', { id: HELD.taxes }],
      ['sanctions', { o: id('RUS'), v: 1 }], ['sanctions', { o: id('USA'), v: 1 }], ['sanctions', { o: id('GBR'), v: 7 }], ['pact', { o: id('GBR') }], ['pact', { o: id('CHN') }], ['treaty.join', { id: 9999 }], ['treaty.join', { id: treaty(s, 'NATO') }],
      ['org.leave', { id: s.st.orgIds.indexOf('EU') }], ['org.join', { id: 9999 }], ['crisis', { id: 9999, v: hold }], ['crisis.back', { id: 1, o: id('TWN') }], ['war.join', { id: 9999, o: id('UKR') }], ['war.peace', { id: 9999 }], ['war.quit', {}], ['group', { id: 9999, v: 1 }]];
    for (const [k, x] of no) expect(give(k, x), k).toMatch(/\.$/);
    expect(s.hash()).toBe(before);
    expect(Object.keys(ACTIONS).filter((k) => !no.some(([x]) => x === k))).toEqual(['budget.spending', 'budget.army', 'budget.default', 'treaty.leave', 'threaten']); // tested below, or like taxes
  });

  it('are kept: rewinding, saving and branching give the same world again', () => {
    const { s, id, give } = start(4, 'USA');
    expect(give('budget.army', { v: 0.06 })).toBeNull();
    years(s, 1);
    s.branch(99);
    expect(give('threaten', { o: id('CHN') })).toBeNull();
    expect(give('sanctions', { o: id('IND'), v: 0.4 })).toBeNull();
    years(s, 2);
    s.branch(7);
    expect(give('budget.release', { id: HELD.army })).toBeNull();
    years(s, 1);
    const h = s.hash(), day = s.st.day, loaded = loadWorld(b, saveWorld(s));
    years(s, 2); s.rewindTo(day);
    expect(s.hash()).toBe(h);
    years(s, 3); years(loaded, 3);
    expect(loaded.hash()).toBe(s.hash());
    s.rewindTo(s.st.startDay);
    expect(s.st.orders.length).toBe(1 + 1); // both given on the first day
  });

  it('a lever stays where it is put until it is handed back', () => {
    const { s, id, give, f } = start(3, 'FRA'), c = id('FRA');
    const free = start(3).s;
    for (const [k, v] of [['budget.taxes', 0.4], ['budget.spending', 0.42], ['budget.army', 0.04]] as const) expect(give(k, { v })).toBeNull();
    years(s, 8); years(free, 8);
    expect(f.revShare[c]).toBeCloseTo(0.4, 1); expect(f.civShare[c]).toBeCloseTo(0.42, 1); expect(f.milex0[c]).toBe(0.04);
    expect(f.debt[c] / f.gdp[c]).toBeGreaterThan(free.st.f.debt[c] / free.st.f.gdp[c] + 0.1); // spending more than it takes in
    expect(give('budget.release', { id: HELD.taxes + HELD.spending + HELD.army })).toBeNull();
    const gap = f.civShare[c] + f.milexShare[c] - f.revShare[c];
    years(s, 6);
    expect(f.milex0[c]).not.toBe(0.04);
    expect(f.civShare[c] + f.milexShare[c] - f.revShare[c]).toBeLessThan(gap); // the ministers put the budget in order
  });

  it('nobody acts for a player: no sanctions, treaties, organisations, wars or threats without an order', () => {
    const own = ['sanctions_imposed', 'sanctions_lifted', 'alliance_formed', 'alliance_joined', 'alliance_left', 'org_joined', 'org_left', 'group_included', 'group_excluded', 'war_joined', 'war_started'];
    for (const as of ['USA', 'CHN', 'ISR']) {
      const { s, id } = start(6, as), c = id(as);
      years(s, 25);
      expect(s.st.events.filter((e) => (e.c === c || (e.k === 'alliance_formed' && e.o === c)) && own.includes(e.k)).map((e) => e.k), as).toEqual([]);
      expect(s.st.events.some((e) => e.k === 'diplomatic_crisis' && e.c === c), as).toBe(false);
    }
  });

  it('sanctions cut trade at once and are lifted the same way', () => {
    const { s, id, give } = start(2, 'CHN'), between = () => s.trade.mult.flatMap((row) => Array.from(row)).reduce((x, y) => x + y, 0), before = between();
    expect(give('sanctions', { o: id('JPN'), v: 1 })).toBeNull();
    expect(sanctionsBy(s.st, s.pairs, id('CHN'), id('JPN'))).toBe(1);
    expect(between()).toBeLessThan(before);
    expect(give('sanctions', { o: id('JPN'), v: 0 })).toBeNull();
    expect(sanctionsBy(s.st, s.pairs, id('CHN'), id('JPN'))).toBe(0);
  });

  it('allies are won and lost', () => {
    const { s, id, give } = start(2, 'USA'), nato = treaty(s, 'NATO');
    expect(give('pact', { o: id('IND') })).toMatch(/trust/);
    expect(s.order({ k: 'pact', c: id('POL'), o: id('UKR') })).toMatch(/war/);
    expect(give('pact', { o: id('FIN') })).toMatch(/already/);
    expect(give('treaty.leave', { id: nato })).toBeNull();
    expect(s.st.treaties[nato].members).not.toContain(id('USA'));
    expect(s.st.events.at(-1)).toMatchObject({ k: 'alliance_left', c: id('USA') });
    expect(give('treaty.join', { id: nato })).toBeNull();
    expect(s.st.treaties[nato].members).toContain(id('USA'));
  });

  it('a crisis goes as far as the player takes it', () => {
    const back = start(5, 'IND');
    expect(back.give('threaten', { o: back.id('PAK') })).toBeNull();
    const k = back.s.st.crises.at(-1)!;
    expect(back.give('crisis', { id: k.id, v: giveIn })).toBeNull();
    years(back.s, 1);
    const end = back.s.st.events.find((e) => (e.k === 'crisis_over' || e.k === 'crisis_escalated') && e.x!.id === k.id)!;
    if (end.k === 'crisis_over') expect([1, 2]).toContain(end.v); // Pakistan pushed on, gave in too, or won
    let wars = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { s, id, give } = start(seed, 'IND');
      s.st.wars = []; // Pakistan and Afghanistan are fighting in 2026, and no state fights two others at once
      expect(give('threaten', { o: id('PAK') })).toBeNull();
      const c = s.st.crises.at(-1)!.id;
      while (s.st.crises.some((x) => x.id === c)) { give('crisis', { id: c, v: escalate }); s.advanceDays(31); }
      if (s.st.events.some((e) => e.k === 'war_started' && [e.c, e.o].includes(id('IND')) && [e.c, e.o].includes(id('PAK')))) wars++;
    }
    expect(wars).toBe(12); // whoever strikes first
  });

  it('wars end by agreement only when the other side has a reason to stop', () => {
    const { s, id, give } = start(1, 'UKR'), war = s.st.wars.find((w) => w.kind === 'interstate' && w.b[0] === id('UKR'))!;
    war.score = 0.4;
    expect(give('war.peace', { id: war.id })).toMatch(/Russia still expects to win/);
    war.score = -0.2;
    expect(give('war.peace', { id: war.id })).toBeNull();
    expect(s.st.wars.some((w) => w.id === war.id)).toBe(false);
    expect(s.st.events.some((e) => e.k === 'ceasefire' && e.o === id('UKR'))).toBe(true);
  });

  it('allies join a war and leave it again', () => {
    const { s, id, give } = start(1, 'POL'), war = s.st.wars.find((w) => w.kind === 'interstate' && w.b[0] === id('UKR'))!;
    expect(give('war.join', { id: war.id, o: id('UKR') })).toBeNull();
    expect(war.b).toEqual([id('UKR'), id('POL')]);
    expect(give('war.join', { id: war.id, o: id('UKR') })).toMatch(/already/);
    expect(give('war.quit', { id: war.id })).toBeNull();
    expect(war.b).toEqual([id('UKR')]);
  });
});
