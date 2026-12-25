import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/engine/sim';
import { saveWorld, loadWorld } from '../src/engine/save';
import { b, years } from './helpers';

describe('reproducibility', () => {
  it('same seed => identical world; different seed => different world', () => {
    const s1 = new Simulation(b, { seed: 123 }), s2 = new Simulation(b, { seed: 123 }), s3 = new Simulation(b, { seed: 124 });
    for (const s of [s1, s2, s3]) years(s, 50);
    expect(s1.hash()).toBe(s2.hash());
    expect(s1.hash()).not.toBe(s3.hash());
  });
  it('save -> load -> continue equals uninterrupted run', () => {
    const a = new Simulation(b, { seed: 9 });
    years(a, 10);
    const json = saveWorld(a);
    const loaded = loadWorld(b, json);
    expect(loaded.hash()).toBe(a.hash());
    years(a, 20); years(loaded, 20);
    expect(loaded.hash()).toBe(a.hash());
  });
  it('rewind by replay reproduces the earlier state', () => {
    const a = new Simulation(b, { seed: 5 });
    years(a, 15);
    const h15 = a.hash(), day15 = a.st.day;
    years(a, 15);
    a.rewindTo(day15);
    expect(a.hash()).toBe(h15);
  });
  it('branches diverge from the parent timeline and replay deterministically', () => {
    const parent = new Simulation(b, { seed: 5 });
    const child = new Simulation(b, { seed: 5 });
    years(parent, 10); years(child, 10);
    child.branch(777);
    years(parent, 10); years(child, 10);
    expect(child.hash()).not.toBe(parent.hash());
    const h = child.hash(), d = child.st.day;
    years(child, 5);
    child.rewindTo(d); // replay must re-apply the branch point
    expect(child.hash()).toBe(h);
  });
});
