import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/engine/sim';
import { describeEvent } from '../src/engine/describe';
import { crisisHazards, crisisReasons, pairOf } from '../src/engine/systems/diplomacy';
import { b, years } from './helpers';

const DECISIONS = ['diplomatic_crisis', 'crisis_escalated', 'crisis_over', 'war_started', 'war_joined', 'sanctions_imposed', 'sanctions_lifted', 'alliance_formed', 'alliance_joined', 'alliance_left', 'org_joined', 'org_left', 'group_included', 'group_excluded', 'army_budget', 'spending_cut', 'sovereign_default'];

describe('why', () => {
  const sims = [1, 2].map((seed) => { const s = new Simulation(b, { seed }); years(s, 40); return s; });
  it('every decision of every government comes with its reasons, and no text has holes', () => {
    const seen = new Set<string>();
    for (const s of sims) for (const e of s.st.events) {
      const t = describeEvent(e, (c) => s.baseline.countries[c].name), text = [t.headline, t.why, ...t.weights.map((w) => w.text)].join(' ');
      expect(text, `${e.k} ${JSON.stringify(e)}`).not.toMatch(/undefined|NaN|Infinity|null|\?/);
      if (DECISIONS.includes(e.k)) { seen.add(e.k); expect(t.why.length + t.weights.length, `${e.k} ${JSON.stringify(e)}`).toBeGreaterThan(0); }
    }
    for (const k of ['diplomatic_crisis', 'crisis_escalated', 'sanctions_imposed', 'army_budget', 'spending_cut', 'war_started']) expect(seen).toContain(k);
  });
  it('the reasons given are what the decision was made on', () => {
    const s = new Simulation(b, { seed: 1 }), id = (x: string) => s.st.ids.indexOf(x), q = pairOf(s.pairs, s.st.n, id('CHN'), id('TWN'));
    const odds = () => { const h = crisisHazards(s.st, b, s.params, s.trade, s.pairs)[q]; return Math.log(h / (1 - h)); };
    const own = () => crisisReasons(s.st, s.params, s.pairs, q), before = [odds(), own()] as const;
    s.st.pair.trust[q] += 0.5; s.st.pair.grievance[q] += 2; s.st.pair.claim[q] = 0;
    const total = (r: Record<string, number>) => Object.values(r).reduce((x, y) => x + y, 0);
    expect(odds() - before[0]).toBeCloseTo(total(own()) - total(before[1]), 6);
  });
  it('what a player ordered is not explained as chance', () => {
    const s = new Simulation(b, { seed: 1 }), id = (x: string) => s.st.ids.indexOf(x), c = id('USA');
    s.order({ k: 'play', c });
    s.order({ k: 'sanctions', c, o: id('IND'), v: 1 });
    const t = describeEvent(s.st.events.at(-1)!, (k) => s.baseline.countries[k].name);
    expect(t.why).toMatch(/on your orders/); expect(t.weights).toEqual([]);
  });
});
