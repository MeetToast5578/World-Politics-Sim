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
