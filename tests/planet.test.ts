import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/engine/sim';
import { offers } from '../src/engine/actions';
import { loadWorld, saveWorld } from '../src/engine/save';
import { alive, heir, totalPop } from '../src/engine/state';
import { DEFAULT_PARAMS } from '../src/engine/params';
import { drawWeather, heatOnFields, heatOnWork } from '../src/engine/systems/earth';
import { Rng } from '../src/engine/rng';
import { b, worldPop, years } from './helpers';

const id = (s: Simulation, x: string) => s.st.ids.indexOf(x);
const sum = (a: ArrayLike<number>) => Array.from(a).reduce((s, x) => s + x, 0);

describe('the planet', () => {
  it('a world harvest that fails empties the stores, makes food dear, and the poor go hungry while the rich do not', () => {
    const run = (fail: boolean) => { const s = new Simulation(b, { seed: 5 }); if (fail) for (let c = 0; c < s.st.n; c++) s.st.f.foodCap[c] *= 0.85; years(s, 2); return s; };
    const a = run(false), z = run(true), hungry = (s: Simulation) => sum(s.st.f.hunger.map((h, c) => h * totalPop(s.st, c)));
    expect(z.st.g.foodStock).toBeLessThan(a.st.g.foodStock);
    expect(z.st.g.foodPrice).toBeGreaterThan(a.st.g.foodPrice + 0.3);
    expect(hungry(z)).toBeGreaterThan(2 * hungry(a) + 1e6);
    expect(worldPop(z)).toBeLessThan(worldPop(a));
    for (const x of ['USA', 'DEU', 'JPN']) expect(z.st.f.hunger[id(z, x)]).toBe(0);
    expect(z.st.f.inflation[id(z, 'EGY')]).toBeGreaterThan(a.st.f.inflation[id(a, 'EGY')]);
  });
  it('weather is regional: neighbouring provinces share it, distant ones do not', () => {
    const rng = new Rng(Uint32Array.of(1, 2, 3, 4)), draws = Array.from({ length: 200 }, () => drawWeather(b, rng));
    const P = b.provinces, alike = (i: number, j: number) => sum(draws.map((z) => z[i] * z[j])) / draws.length, some = P.map((_, i) => i).filter((i) => i % 20 === 0 && P[i].nb.length);
    const mean = (g: (i: number) => number) => sum(some.map(g)) / some.length;
    expect(mean((i) => alike(i, i))).toBeCloseTo(1, 1);
    expect(mean((i) => alike(i, P[i].nb[0]))).toBeGreaterThan(0.8);
    expect(Math.abs(mean((i) => alike(i, (i + 2300) % P.length)))).toBeLessThan(0.1);
  });
  it('when their own fields fail poor farmers go hungry even if the country has food; the rich do not', () => {
    const run = (fail: number) => { const s = new Simulation(b, { seed: 5, params: { earth: { ...DEFAULT_PARAMS.earth, fail } } }); years(s, 1); return s; };
    const none = run(0), all = run(9), more = (x: string) => all.st.f.hunger[id(all, x)] - none.st.f.hunger[id(none, x)];
    expect(more('NER')).toBeGreaterThan(0.02); expect(more('ETH')).toBeGreaterThan(0.02);
    expect(more('FRA')).toBe(0); expect(more('USA')).toBe(0);
  });
  it('more emissions warm the world and raise the sea; heat costs hot countries harvests and work, cold ones hardly any', () => {
    const run = (tcre: number) => { const s = new Simulation(b, { seed: 5, params: { earth: { ...DEFAULT_PARAMS.earth, tcre } } }); years(s, 30); return s; };
    const cool = run(0.1), hot = run(1.3);
    expect(hot.st.g.warming).toBeGreaterThan(cool.st.g.warming + 0.8);
    expect(hot.st.g.sea).toBeGreaterThan(cool.st.g.sea);
    const temp = (x: string) => cool.st.f.temp[id(cool, x)];
    for (const loss of [heatOnWork, heatOnFields]) {
      expect(loss(DEFAULT_PARAMS, temp('NGA'))).toBeLessThan(-0.03);
      expect(loss(DEFAULT_PARAMS, temp('FIN'))).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('countries are not immortal', () => {
  it('a people that has no more children shrinks with its economy and its army; only immigrants are left to keep it going', () => {
    const run = (births: boolean) => { const s = new Simulation(b, { seed: 2 }); if (!births) s.st.f.fertK[id(s, 'KOR')] = 0; years(s, 85); return s; };
    const a = run(true), z = run(false), c = id(z, 'KOR'), left = (k: 'gdp' | 'milCap') => z.st.f[k][c] / a.st.f[k][c];
    expect(totalPop(z.st, c)).toBeLessThan(0.7 * totalPop(a.st, c));
    expect(left('gdp')).toBeLessThan(0.8); expect(left('milCap')).toBeLessThan(0.9);
    expect(z.st.f.p2[c] / totalPop(z.st, c)).toBeGreaterThan(0.5);
  });
  it('a union moves people, output, land and debts; the old state decides nothing; loading and rewinding give the same world', () => {
    const s = new Simulation(b, { seed: 46 }), c = id(s, 'LSO'), to = id(s, 'ZAF'), f = s.st.f;
    const before = [worldPop(s), sum(f.gdp), sum(f.debt)], home = s.st.provinceOwner.filter((o) => o === c).length;
    // the real thing, as the yearly step carries it out
    (s as unknown as { redraw(r: object[]): void }).redraw([{ end: c, to, how: 'union' }]);
    [worldPop(s), sum(f.gdp), sum(f.debt)].forEach((x, i) => expect(x / before[i]).toBeCloseTo(1, 6));
    expect(home).toBeGreaterThan(0);
    expect(s.st.provinceOwner.includes(c)).toBe(false);
    expect([alive(s.st, c), heir(s.st, c)]).toEqual([false, to]);
    expect(s.order({ k: 'play', c })).toMatch(/no such country/);
    const copy = loadWorld(b, saveWorld(s));
    years(s, 3); years(copy, 3);
    expect(copy.hash()).toBe(s.hash());
    expect(s.st.treaties.some((t) => t.members.includes(c)) || s.st.wars.some((w) => [w.loc, ...w.a, ...w.b].includes(c)) || s.st.crises.some((k) => k.a === c || k.b === c)).toBe(false);
    expect(s.st.events.filter((e) => e.c === c)).toEqual([]);
    expect([...f.gdp, ...f.p1, ...f.unrest].every(Number.isFinite)).toBe(true);
  });
  it('one that happens by itself is the same again after rewinding', () => {
    const s = new Simulation(b, { seed: 17 });
    const ended = () => s.st.events.filter((e) => ['union', 'conquered', 'taken_in'].includes(e.k)).length;
    for (let y = 0; y < 12 && !ended(); y++) years(s, 1);
    expect(ended()).toBeGreaterThan(0);
    const day = s.st.day, hash = s.hash();
    years(s, 1);
    s.rewindTo(day);
    expect(s.hash()).toBe(hash);
  });
});

describe('orders as buttons', () => {
  it('every button that is not greyed out works, at home and abroad', () => {
    const s = new Simulation(b, { seed: 2 }), me = id(s, 'POL');
    expect(offers(s, me)).toEqual([]);
    s.order({ k: 'play', c: me });
    for (const c of [me, id(s, 'DEU'), id(s, 'RUS'), id(s, 'UKR')]) {
      const list = offers(s, c);
      expect(list.length).toBeGreaterThan(4);
      for (const o of list) { const t = loadWorld(b, saveWorld(s)); expect(t.order(o.action), o.label).toBe(o.no); }
    }
  });
});
