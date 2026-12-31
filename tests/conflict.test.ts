import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/engine/sim';
import { civilFromDays } from '../src/engine/calendar';
import { saveWorld, loadWorld } from '../src/engine/save';
import { totalPop } from '../src/engine/state';
import { transferTerritory } from '../src/engine/systems/conflict';
import { abroad, flee, refugeesYearly } from '../src/engine/systems/refugees';
import { b, years, worldPop } from './helpers';

describe('armed conflict', () => {
  const id = (c: number) => b.countries[c].id;
  it('starts with the conflicts under way at the end of 2025 (UCDP)', () => {
    const sim = new Simulation(b, { seed: 1 });
    const wars = sim.st.wars;
    expect(wars.some((w) => w.kind === 'interstate' && id(w.a[0]) === 'RUS' && id(w.loc) === 'UKR')).toBe(true);
    for (const c of ['SDN', 'MMR', 'SYR']) expect(wars.some((w) => w.kind === 'civil' && id(w.loc) === c)).toBe(true);
    expect(wars.length).toBe(b.meta.conflict.active.length);
  });
  it('Gaza is a war of Israel on Palestinian soil, not a civil war inside Israel', () => {
    const w = new Simulation(b, { seed: 1 }).st.wars.find((x) => id(x.loc) === 'PSE')!;
    expect([w.kind, id(w.a[0]), id(w.b[0])]).toEqual(['interstate', 'ISR', 'PSE']);
  });
  it('refugees leave without anyone vanishing, even from an island, and part of them go home once there is peace', () => {
    const sim = new Simulation(b, { seed: 1 }), st = sim.st, lka = st.ids.indexOf('LKA'), P = worldPop(sim), before = abroad(st, lka);
    flee(st, sim.params, sim.cnet.dist, sim.cnet.contig, lka, -1, 20000);
    const out = abroad(st, lka);
    expect(out - before).toBeGreaterThan(1e5);
    expect(worldPop(sim)).toBeCloseTo(P, 0);
    refugeesYearly(st, sim.params);
    expect(worldPop(sim)).toBeCloseTo(P, 0);
    expect(abroad(st, lka) / out).toBeCloseTo((1 - sim.params.refugees.returnPeace) * (1 - sim.params.refugees.settle), 2);
    for (let c = 0; c < st.n; c++) { let s = 0; for (let r = 0; r < st.nRel; r++) s += st.religion[c * st.nRel + r]; expect(s).toBeCloseTo(1, 9); }
  });
  it('fronts move province by province: Russia starts holding Donetsk, Luhansk and Zaporizhzhia; held provinces stay consistent', () => {
    const sim = new Simulation(b, { seed: 3 });
    const w = sim.st.wars.find((x) => x.kind === 'interstate' && id(x.a[0]) === 'RUS')!;
    expect(w.held.map((i) => b.provinces[i].name).sort()).toEqual(['Donetsk', 'Luhansk', 'Zaporizhzhia']);
    const owned0 = [...sim.st.provinceOwner];
    for (let y = 0; y < 15; y++) {
      years(sim, 1);
      for (const x of sim.st.wars) for (const i of x.held) expect(sim.st.provinceOwner[i]).toBe(x.loc);
    }
    // every province that changed hands went to a country that annexed territory, became independent or took in another
    const gainers = new Set(sim.st.events.filter((e) => ['territory_annexed', 'independence', 'union', 'taken_in', 'conquered'].includes(e.k)).map((e) => e.c));
    sim.st.provinceOwner.forEach((o, i) => { if (o !== owned0[i]) expect(gainers.has(o)).toBe(true); });
  });
  it('a new state: provinces, people and capital move without loss; saves and continuation stay exact', () => {
    const sim = new Simulation(b, { seed: 4 }), st = sim.st;
    const ukr = st.ids.indexOf('UKR'), n0 = st.n;
    const lviv = b.provinces.findIndex((p) => p.region === 'UKR' && p.name === 'Lviv');
    const P = worldPop(sim), K = st.f.K.reduce((x, y) => x + y, 0);
    (sim as any).secede({ parent: ukr, provinces: [lviv], share: 0.06, u: 0.1, territory: null });
    const c = n0;
    expect(sim.st.n).toBe(n0 + 1);
    expect(sim.st.ids[c]).toBe('NS1');
    expect(sim.baseline.countries[c].name).toBe('Republic of Lviv');
    expect(sim.st.provinceOwner[lviv]).toBe(c);
    expect(worldPop(sim)).toBeCloseTo(P, 0);
    expect(sim.st.f.K.reduce((x, y) => x + y, 0)).toBeCloseTo(K, 0);
    let rs = 0; for (let r = 0; r < st.nRel; r++) rs += sim.st.religion[c * st.nRel + r];
    expect(rs).toBeCloseTo(1, 9);
    expect(sim.st.events.at(-1)!.k).toBe('independence');
    const saved = loadWorld(b, saveWorld(sim));
    expect(saved.hash()).toBe(sim.hash());
    years(sim, 3); years(saved, 3);
    expect(saved.hash()).toBe(sim.hash());
    for (let k = 0; k < sim.st.n; k++) expect(Number.isFinite(sim.st.f.gdp[k]) && totalPop(sim.st, k) > 0).toBe(true);
  });
  it('a change of territory moves people, capital and output without creating or losing any', () => {
    const sim = new Simulation(b, { seed: 1 }), st = sim.st, f = st.f;
    const ukr = st.ids.indexOf('UKR'), rus = st.ids.indexOf('RUS');
    const P = worldPop(sim), K = f.K[ukr] + f.K[rus], Y = f.gdp[ukr] + f.gdp[rus], pu = totalPop(st, ukr);
    const moved = transferTerritory(st, sim.params, ukr, rus, 0.1);
    expect(moved).toBeCloseTo(0.1 * pu, 0);
    expect(worldPop(sim)).toBeCloseTo(P, 0);
    expect(f.K[ukr] + f.K[rus]).toBeCloseTo(K, 0);
    expect(f.gdp[ukr] + f.gdp[rus]).toBeCloseTo(Y, 0);
    expect(f.p0[ukr] + f.p1[ukr] + f.p2[ukr]).toBeCloseTo(0.9 * pu, 0);
  });
  it('onset, duration and death rates over 4 worlds × 20 years are in the range UCDP observed 1990-2023', () => {
    const C = b.meta.conflict;
    let civ = 0, inter = 0, active = 0, deathRate = 0;
    const spells: number[] = [];
    for (let seed = 1; seed <= 4; seed++) {
      const sim = new Simulation(b, { seed }), starts = new Map<number, number>();
      for (let y = 0; y < 20; y++) {
        const e0 = sim.st.events.length;
        years(sim, 1);
        for (const w of sim.st.wars) if (!starts.has(w.id) && w.start > sim.st.startDay) starts.set(w.id, w.start);
        active += new Set(sim.st.wars.filter((w) => w.kind === 'civil').map((w) => w.loc)).size;
        for (const w of sim.st.wars) deathRate += w.rate;
        for (const e of sim.st.events.slice(e0)) {
          if (e.k === 'civil_war_started') civ++;
          if (e.k === 'war_started') inter++;
          const s0 = e.x?.id !== undefined ? starts.get(e.x.id) : undefined;
          if (s0 !== undefined && ['civil_war_won', 'rebels_won', 'autonomy_won', 'peace_deal', 'conflict_faded'].includes(e.k)) spells.push(civilFromDays(e.d).y - civilFromDays(s0).y + 1);
        }
        for (let c = 0; c < sim.st.n; c++) expect(Number.isFinite(totalPop(sim.st, c)) && totalPop(sim.st, c) > 0).toBe(true);
      }
    }
    const N = 80;
    spells.sort((x, y) => x - y);
    expect(civ / N).toBeGreaterThan(0.6 * C.civil.onsetsPerYear);
    expect(civ / N).toBeLessThan(1.5 * C.civil.onsetsPerYear);
    expect(active / N).toBeGreaterThan(0.6 * C.civil.activeCountries);
    expect(active / N).toBeLessThan(1.5 * C.civil.activeCountries);
    expect(inter / N).toBeGreaterThan(0.3 * C.interstate.onsetsPerYear);
    expect(inter / N).toBeLessThan(2.5 * C.interstate.onsetsPerYear);
    expect(spells[spells.length >> 1]).toBeLessThanOrEqual(2 * C.civil.spellYears.q50);
    expect(deathRate / N).toBeGreaterThan(0.3 * C.battleDeathsPerYear);
    expect(deathRate / N).toBeLessThan(3 * C.battleDeathsPerYear);
  }, 240000);
});
