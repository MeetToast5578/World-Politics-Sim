import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/engine/sim';
import { Rng } from '../src/engine/rng';
import { budgetsYearly } from '../src/engine/systems/budget';
import { loadBaseline } from '../src/headless/load';
import { b, years } from './helpers';

describe('banking crises', () => {
  it('start, cut output and raise public debt, and end', () => {
    const sim = new Simulation(b, { seed: 5 });
    years(sim, 30);
    const ev = sim.st.events.filter((e) => e.k === 'banking_crisis');
    expect(ev.length).toBeGreaterThan(30); // ~4 a year
    expect(sim.st.events.some((e) => e.k === 'banking_crisis_over')).toBe(true);
    expect(ev.every((e) => e.v! > 0 && e.v! < 1)).toBe(true);
  });
});

describe('shocks', () => {
  it('a lasting 30% loss of productivity in China costs the rest of the world 1-5% of output within a year', () => {
    const [base, hit] = [0, 1].map(() => new Simulation(b, { seed: 2 })), c = base.st.ids.indexOf('CHN');
    hit.st.f.A[c] *= 0.7;
    const rest = (s: Simulation) => { years(s, 1); return s.st.f.gdp.reduce((a, g, i) => a + (i === c ? 0 : g), 0); };
    const d = rest(hit) / rest(base) - 1;
    expect(d).toBeLessThan(-0.01); expect(d).toBeGreaterThan(-0.05);
  });
});

describe('policy levers', () => {
  // the same world with one decision changed: differences are caused by the decision alone
  const run = (tweak: (f: Simulation['st']['f'], c: number) => void, after: number) => {
    const [base, alt] = [0, 1].map(() => new Simulation(b, { seed: 3 })), c = base.st.ids.indexOf('USA');
    tweak(alt.st.f, c);
    for (const s of [base, alt]) years(s, after);
    const d = (g: (s: Simulation) => number) => g(alt) - g(base), f = (s: Simulation) => s.st.f;
    return { gdp: d((s) => Math.log(f(s).gdp[c])), debt: d((s) => f(s).debt[c] / f(s).gdp[c]), approval: d((s) => f(s).approval[c]), civil: d((s) => f(s).civShare[c]), army: d((s) => Math.log(f(s).milCap[c])) };
  };
  it('higher taxes cost output and approval at first, cut the debt, and are later spent or partly given back', () => {
    const tax = (f: Simulation['st']['f'], c: number) => { f.rev0[c] += 0.05; f.revShare[c] += 0.05; };
    const half = run(tax, 0.5), y5 = run(tax, 5);
    expect(half.gdp).toBeLessThan(-0.005); expect(half.approval).toBeLessThan(0);
    expect(y5.debt).toBeLessThan(-0.05); expect(y5.civil).toBeGreaterThan(0.02); // two thirds of what is not needed is spent
  });
  it('a three times larger army is paid for: debt first, then civil spending, growth and approval', () => {
    const army = (f: Simulation['st']['f'], c: number) => { f.milex0[c] *= 3; f.milexShare[c] *= 3; };
    const y2 = run(army, 2), y10 = run(army, 10);
    expect(y2.debt).toBeGreaterThan(0.03); expect(y2.approval).toBeLessThan(-0.02);
    expect(y10.civil).toBeLessThan(-0.04); expect(y10.gdp).toBeLessThan(-0.02); expect(y10.army).toBeGreaterThan(0.5);
  });
});

describe('yearly budgets', () => {
  it('balances drift back towards the norm about as fast as in 151 countries since 1990', () => {
    const sim = new Simulation(loadBaseline('2000'), { seed: 1 }), n = sim.st.n, all: number[][] = [];
    for (let y = 0; y <= 12; y++) {
      const f = sim.st.f;
      all.push(Array.from({ length: n }, (_, c) => Math.min(0.15, Math.max(-0.15, f.revShare[c] - f.milexShare[c] - f.civShare[c] * (1 - f.gap[c])))));
      years(sim, 1);
    }
    const slope = (h: number) => {
      const xy = all.slice(h).flatMap((later, y) => later.map((v, c) => [all[y][c], v])), mean = (k: number) => xy.reduce((s, p) => s + p[k], 0) / xy.length, mx = mean(0), my = mean(1);
      return xy.reduce((s, [x, v]) => s + (x - mx) * (v - my), 0) / xy.reduce((s, [x]) => s + (x - mx) ** 2, 0);
    };
    expect(slope(1)).toBeGreaterThan(0.6); expect(slope(1)).toBeLessThan(0.9); // measured 0.72
    expect(slope(5)).toBeGreaterThan(0.15); expect(slope(5)).toBeLessThan(0.55); // measured 0.37
  });
  it('a government that sees more danger spends more on its army, 3% for each point of risk once it believes it', () => {
    const [calm, tense] = [0, 1].map(() => new Simulation(b, { seed: 1 })), c = calm.st.ids.indexOf('POL');
    for (let y = 0; y < 20; y++) for (const s of [calm, tense]) budgetsYearly(s.st, b, s.params, new Rng(y), { from: new Int32Array(s.st.n), risk: s.st.f.risk.map((r, i) => (s === tense && i === c ? calm.st.f.risk[c] + 0.1 : r)) });
    const more = Math.log(tense.st.f.milex0[c] / calm.st.f.milex0[c]);
    expect(more).toBeGreaterThan(0.25); expect(more).toBeLessThan(0.31);
  });
  it('after a default a country has to live without new loans for years', () => {
    const sim = new Simulation(b, { seed: 1 }), c = sim.st.ids.indexOf('BRA'), f = sim.st.f, ratio = () => f.debt[c] / f.gdp[c];
    f.debt[c] = 6 * f.gdp[c];
    years(sim, 1);
    expect(sim.st.events.some((e) => e.k === 'sovereign_default' && e.c === c)).toBe(true);
    expect(f.shutOut[c]).toBeGreaterThan(2);
    const after = ratio();
    years(sim, 3);
    expect(sim.st.events.filter((e) => e.k === 'sovereign_default' && e.c === c).length).toBe(1);
    expect(f.revShare[c] - f.civShare[c] - f.milexShare[c]).toBeGreaterThan(0);
    expect(ratio()).toBeLessThan(after);
  });
});
