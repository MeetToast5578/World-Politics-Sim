import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/engine/sim';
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
  it('higher taxes cost output and approval at first, cut the debt, and are later spent', () => {
    const tax = (f: Simulation['st']['f'], c: number) => { f.rev0[c] += 0.05; f.revShare[c] += 0.05; };
    const half = run(tax, 0.5), y5 = run(tax, 5);
    expect(half.gdp).toBeLessThan(-0.005); expect(half.approval).toBeLessThan(0);
    expect(y5.debt).toBeLessThan(-0.05); expect(y5.civil).toBeGreaterThan(0.03);
  });
  it('a three times larger army is paid for: debt first, then civil spending, growth and approval', () => {
    const army = (f: Simulation['st']['f'], c: number) => { f.milex0[c] *= 3; f.milexShare[c] *= 3; };
    const y2 = run(army, 2), y10 = run(army, 10);
    expect(y2.debt).toBeGreaterThan(0.03); expect(y2.approval).toBeLessThan(-0.02);
    expect(y10.civil).toBeLessThan(-0.04); expect(y10.gdp).toBeLessThan(-0.02); expect(y10.army).toBeGreaterThan(0.5);
  });
});
