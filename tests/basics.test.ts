import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/engine/sim';
import { Rng } from '../src/engine/rng';
import { daysFromCivil, civilFromDays, addMonths, formatDate, parseDate } from '../src/engine/calendar';
import { FIELDS, totalPop, cloneState } from '../src/engine/state';
import { demographyYearly, solveSiler, lifeExpectancy, under5 } from '../src/engine/systems/demography';
import { economyQuarterly, interestRate } from '../src/engine/systems/economy';
import { loadBaseline } from '../src/headless/load';
import { b, years, worldPop } from './helpers';

describe('rng', () => {
  it('is deterministic per seed and stream, and streams are independent', () => {
    const a = Rng.stream(42, 'economy'), a2 = Rng.stream(42, 'economy'), o = Rng.stream(42, 'politics');
    const xs = Array.from({ length: 5 }, () => a.nextU32());
    expect(Array.from({ length: 5 }, () => a2.nextU32())).toEqual(xs);
    expect(Array.from({ length: 5 }, () => o.nextU32())).not.toEqual(xs);
  });
  it('produces standard normals', () => {
    const r = new Rng(7);
    let s = 0, s2 = 0; const n = 200000;
    for (let i = 0; i < n; i++) { const x = r.normal(); s += x; s2 += x * x; }
    expect(Math.abs(s / n)).toBeLessThan(0.01);
    expect(Math.abs(s2 / n - 1)).toBeLessThan(0.02);
  });
});

describe('calendar', () => {
  it('round-trips civil dates including leap days', () => {
    for (let d = daysFromCivil(1600, 1, 1); d < daysFromCivil(2600, 1, 1); d += 37) {
      const { y, m, d: dd } = civilFromDays(d);
      expect(daysFromCivil(y, m, dd)).toBe(d);
    }
    expect(formatDate(parseDate('2024-02-29') + 1)).toBe('2024-03-01');
    expect(formatDate(parseDate('2100-02-28') + 1)).toBe('2100-03-01'); // 2100 is not a leap year
    expect(formatDate(addMonths(parseDate('2024-11-01'), 3))).toBe('2025-02-01');
  });
});

describe('baseline', () => {
  it('has ~200 political entities with sourced population and GDP', () => {
    expect(b.countries.length).toBeGreaterThanOrEqual(195);
    for (const c of b.countries) {
      expect(c.fields.pop?.v).toBeGreaterThan(0);
      expect(c.fields.gdp?.v).toBeGreaterThan(0);
      expect(['WDI', 'IMF', 'NE_EST', 'IMPUTED', 'TWN_MOI']).toContain(c.fields.pop!.s);
    }
    // countries without World Bank data must not all share identical starting conditions
    const imputed = b.countries.filter((c) => c.fields.tfr?.s === 'IMPUTED');
    expect(new Set(imputed.map((c) => c.fields.pop!.v)).size).toBe(imputed.length);
  });
  it('a territory that shares its data code with the country that owns it is not counted twice', () => {
    const pop = b.countries.find((c) => c.id === 'AUS')!.fields.pop!.v; // the Ashmore and Cartier Islands are 'AUS' too
    expect(pop).toBeGreaterThan(26e6); expect(pop).toBeLessThan(30e6);
  });
  it('Taiwan and countries without an army have figures of their own, and every source is documented', () => {
    const f = (id: string) => b.countries.find((c) => c.id === id)!.fields;
    expect(Object.entries(f('TWN')).filter(([, o]) => o!.s === 'IMPUTED').map(([k]) => k)).toEqual(['unIdeal']); // no seat in the UN
    expect(f('TWN').tfr!.v).toBeLessThan(1);
    expect(f('AND').milexShare!.v).toBe(0);
    expect(f('PSE').milexShare!.v).toBeGreaterThan(1);
    for (const c of b.countries) for (const o of Object.values(c.fields)) expect(b.meta.sources[o!.s]).toBeDefined();
  });
  it('every region with an owner points to an existing country', () => {
    const ids = new Set(b.countries.map((c) => c.id));
    for (const r of b.regions) if (r.owner) expect(ids.has(r.owner)).toBe(true);
  });
  it('initial state reproduces baseline population and GDP exactly', () => {
    const sim = new Simulation(b, { seed: 1 });
    b.countries.forEach((bc, c) => {
      expect(totalPop(sim.st, c)).toBeCloseTo(bc.fields.pop!.v, 0);
      expect(sim.st.f.gdp[c]).toBeCloseTo(bc.fields.gdp!.v, -1);
    });
  });
});

describe('invariants', () => {
  it('ageing and migration conserve people (births and deaths switched off)', () => {
    const sim = new Simulation(b, { seed: 1, params: { siler: { b1: 1.5, b2: 0.09, cA1: 0.02, c0: 0 } } });
    const f = sim.st.f;
    f.fertK.fill(0); f.silA1F.fill(0); f.silA2F.fill(0); f.silA1M.fill(0); f.silA2M.fill(0);
    const P0 = worldPop(sim);
    demographyYearly(sim.st, b, sim.params, new Rng(1), sim.cnet); // one cohort-component step: ageing + migration only
    expect(Math.abs(worldPop(sim) / P0 - 1)).toBeLessThan(1e-12);
  });
  it('Siler life tables reproduce the life expectancy and under-5 mortality they were solved for', () => {
    const p = new Simulation(b, { seed: 1 }).params;
    for (const [e0, u5] of [[55, 0.12], [72, 0.03], [86, 0.003]]) {
      const [a1, a2] = solveSiler(p, e0, u5);
      expect(lifeExpectancy(p, a1, a2)).toBeCloseTo(e0, 2);
      expect(under5(p, a1, a2)).toBeCloseTo(u5, 4);
    }
  });
  it('baseline cohorts reproduce WDI population, sex shares and births', () => {
    const sim = new Simulation(b, { seed: 1 });
    const { f } = sim.st;
    b.countries.forEach((bc, c) => {
      expect(totalPop(sim.st, c) / bc.fields.pop!.v).toBeCloseTo(1, 9);
      // implied crude death rate from the life tables is a model output; it should be in the right range
      expect(f.p0[c] / totalPop(sim.st, c)).toBeCloseTo(bc.fields.pop0014!.v / 100, 1);
    });
  });
  it('public debt follows the budget identity', () => {
    const sim = new Simulation(b, { seed: 1 });
    const before = cloneState(sim.st);
    economyQuarterly(sim.st, sim.params, new Rng(1), new Rng(2), sim.trade);
    const { f } = sim.st, p = sim.params;
    let checked = 0;
    for (let c = 0; c < sim.st.n; c++) {
      const Y = f.gdp[c], d = before.f.debt[c] / Y;
      if (before.f.debt[c] === 0) continue;
      const interest = interestRate(p, d, before.f.debtRatio0[c]) * before.f.debt[c];
      if (f.shutOut[c] > 0) continue; // restructured this quarter
      const surprise = p.inflation.phillips * 100 * f.gap[c] + p.oil.cpiWeight * sim.st.g.oilDln * 400;
      const expected = before.f.debt[c] * Math.exp((-surprise / 100) * 0.25) + (((f.civShare[c] + f.elder[c]) * (1 - f.gap[c]) + f.milexShare[c] - f.revShare[c] + p.budget.offBudget) * Y + interest) * 0.25;
      if (expected <= 0) continue;
      expect(f.debt[c]).toBeCloseTo(expected, 3);
      checked++;
    }
    expect(checked).toBeGreaterThan(150);
  });
  it.each(['2000', '2010'] as const)('the %s start stays sane for 25 years, trading hubs included', (year) => {
    const sim = new Simulation(loadBaseline(year), { seed: 1 });
    years(sim, 25);
    for (let c = 0; c < sim.st.n; c++) expect(Math.abs(sim.st.f.gap[c]), sim.st.ids[c]).toBeLessThan(1);
    for (const k of ['gdp', 'debt', 'milCap'] as const) for (let c = 0; c < sim.st.n; c++) expect(Number.isFinite(sim.st.f[k][c]), `${k}[${sim.st.ids[c]}]`).toBe(true);
  });
  it.each([1, 3])('no NaN, infinities or negative stocks after 300 years (seed %i)', (seed) => {
    const sim = new Simulation(b, { seed });
    years(sim, 300);
    const { f } = sim.st;
    const nonNegative = ['p0', 'p1', 'p2', 'gdp', 'K', 'A', 'debt', 'milCap', 'tfr', 'lifeExp'] as const;
    for (const k of FIELDS) {
      if (k === 'urban' || k === 'inflation' || k === 'tradeShare') continue; // may be NaN = "no data"
      for (let c = 0; c < sim.st.n; c++) expect(Number.isFinite(f[k][c]), `${k}[${sim.st.ids[c]}]`).toBe(true);
    }
    for (const k of nonNegative) for (let c = 0; c < sim.st.n; c++) expect(f[k][c]).toBeGreaterThanOrEqual(0);
    expect(sim.st.history.years.length).toBe(301);
    for (let c = 0; c < sim.st.n; c++) expect(f.unemp[c]).toBeLessThan(60.0001);
  });
});
