import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/engine/sim';
import { applyTradeEffects, mayJoin, pairOf } from '../src/engine/systems/diplomacy';
import { civilFromDays } from '../src/engine/calendar';
import { b, years } from './helpers';

describe('diplomacy', () => {
  const sim = new Simulation(b, { seed: 2 });
  const id = (x: string) => sim.st.ids.indexOf(x);
  const trust = (a: string, c: string) => sim.st.pair.trust[pairOf(sim.pairs, sim.st.n, id(a), id(c))];
  it('initial relations reflect alignment, alliances and conflict history', () => {
    expect(trust('USA', 'GBR')).toBeGreaterThan(0.6);
    expect(trust('FRA', 'DEU')).toBeGreaterThan(0.6);
    expect(trust('RUS', 'UKR')).toBeLessThan(-0.6);
    expect(trust('IND', 'PAK')).toBeLessThan(-0.6);
    const nato = sim.st.treaties.find((t) => t.label === 'NATO')!;
    for (const x of ['FIN', 'SWE']) expect(nato.members).toContain(id(x)); // joined in 2023 and 2024, after ATOP's last year
  });
  it('one-sided defence promises are kept: the USA defends Japan, Japan does not promise to defend the USA', () => {
    const pact = (a: string, c: string) => sim.st.treaties.find((t) => t.members.length === 2 && t.members.includes(id(a)) && t.members.includes(id(c)));
    for (const x of ['JPN', 'TUR', 'PAK', 'TWN']) expect(pact('USA', x)?.pledged).toEqual([id('USA')]);
    expect(pact('USA', 'KOR')?.pledged).toBeUndefined();
  });
  it('great powers clash over Taiwan about as often as they really do', () => {
    // real rates per year, 1990-2021 (ICB 14): China-Taiwan 0.09, USA-China 0.03, all crises 3.75
    let taiwan = 0, usChina = 0, all = 0, drawnIn = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const s = new Simulation(b, { seed });
      years(s, 25);
      for (const e of s.st.events) {
        const is = (x: string, y: string) => [e.c, e.o].includes(id(x)) && [e.c, e.o].includes(id(y));
        if (e.k !== 'diplomatic_crisis') continue;
        if (e.x!.stepIn) { drawnIn++; continue; }
        all++; if (is('CHN', 'TWN')) taiwan++; if (is('USA', 'CHN')) usChina++;
      }
    }
    expect(all / 150).toBeGreaterThan(2); expect(all / 150).toBeLessThan(5.5);
    expect(taiwan / 150).toBeGreaterThan(0.015); expect(taiwan / 150).toBeLessThan(0.25);
    expect(usChina + drawnIn).toBeGreaterThan(0);
  });
  it('crises are escalated, settled, given up or fade as in 1990-2021, and every war between states grows out of one', () => {
    const ends = { war: 0, 1: 0, 2: 0, 3: 0 } as Record<string, number>, lasted: number[] = [];
    let begun = 0, clashes = 0, joined = 0;
    for (let seed = 11; seed <= 16; seed++) {
      const s = new Simulation(b, { seed }), open = new Map<number, { day: number; level: number }>();
      years(s, 25);
      for (const e of s.st.events) {
        const x = e.x ?? {}, k = open.get(x.id);
        if (e.k === 'diplomatic_crisis' && !x.stepIn) { begun++; open.set(x.id, { day: e.d, level: e.v! }); }
        if (e.k === 'crisis_escalated') { expect(e.v).toBe(k!.level + 1); k!.level++; }
        if (e.k !== 'war_started' && e.k !== 'crisis_over') continue;
        if (e.k === 'war_started') expect(k?.level).toBe(3); // clashes come before war, a crisis before clashes
        if (k!.level === 3) clashes++;
        ends[e.k === 'war_started' ? 'war' : e.v!]++; lasted.push(e.d - k!.day); open.delete(x.id);
      }
      expect(open.size).toBe(s.st.crises.filter((k) => k.level > 0).length);
      expect(new Set(s.st.crises.map((k) => pairOf(s.pairs, s.st.n, k.a, k.b))).size).toBe(s.st.crises.length); // one at a time
      joined += s.st.events.filter((e) => e.k === 'war_joined').length;
      expect(s.st.events.every((e) => civilFromDays(e.d).d === 1)).toBe(true);
    }
    const over = lasted.length, peaceful = over - ends.war;
    expect(over / begun).toBeGreaterThan(0.85);
    // ICB: 22% became wars (28% came to serious clashes), 63% came to violence; of the others 20% had a winner, 44% were settled
    expect(ends.war / over).toBeGreaterThan(0.12); expect(ends.war / over).toBeLessThan(0.33);
    expect(clashes / over).toBeGreaterThan(0.4); expect(clashes / over).toBeLessThan(0.75);
    expect(ends[1] / peaceful).toBeGreaterThan(0.1); expect(ends[1] / peaceful).toBeLessThan(0.35);
    expect(ends[2] / peaceful).toBeGreaterThan(0.3); expect(ends[2] / peaceful).toBeLessThan(0.6);
    lasted.sort((x, y) => x - y);
    expect(lasted[over >> 1]).toBeGreaterThan(50); expect(lasted[over >> 1]).toBeLessThan(190); // median 87 days
    expect(joined).toBeGreaterThan(0);
  });
  it('an unsettled dispute keeps a grievance alive; a claim to a whole country is never settled by compromise', () => {
    const s = new Simulation(b, { seed: 4 }), q = pairOf(s.pairs, s.st.n, id('CHN'), id('TWN'));
    years(s, 60);
    expect(s.st.pair.claim[q]).toBe(1);
    expect(s.st.pair.grievance[q]).toBeGreaterThanOrEqual(0.99 * s.params.diplomacy.disputes.floor);
    expect(s.st.events.some((e) => e.k === 'dispute_settled')).toBe(true);
  });
  it('sanctions reduce bilateral trade; lifting them restores it', () => {
    const s2 = new Simulation(b, { seed: 2 });
    const q = pairOf(s2.pairs, s2.st.n, id('USA'), id('CUB'));
    const [ka] = s2.pairs.tradeK[q], a = s2.pairs.i[q];
    expect(ka).toBeGreaterThanOrEqual(0);
    const before = s2.trade.mult[a][ka];
    s2.st.pair.sancIJ[q] = 0; s2.st.pair.sancJI[q] = 0;
    applyTradeEffects(s2.st, s2.params, s2.trade, s2.pairs);
    expect(s2.trade.mult[a][ka]).toBeGreaterThan(before);
  });
  it('relations and treaties stay valid over 100 years', () => {
    const s3 = new Simulation(b, { seed: 8 });
    // every accession must respect the treaty's own rules, and an EU treaty never has a member outside the EU
    let seen = 0;
    for (let y = 0; y < 100; y++) {
      years(s3, 1);
      const news = s3.st.events.slice(seen);
      for (const [i, e] of news.entries()) if (e.k === 'alliance_joined') {
        // allowed when it joined, suspended or invaded since
        if (news.slice(i).some((x) => (x.k === 'org_suspended' && x.c === e.c) || (x.k === 'war_started' && x.o === e.c))) continue;
        const t = s3.st.treaties.find((t) => t.members.includes(e.c) && t.members.length >= 3 && mayJoin(s3.st, s3.baseline, e.c, t));
        expect(t, `${s3.st.ids[e.c]} may not join`).toBeDefined();
      }
      seen = s3.st.events.length;
    }
    expect(s3.st.events.some((e) => e.k === 'alliance_joined')).toBe(true);
    for (const k of ['trust', 'grievance', 'sancIJ', 'sancJI'] as const) for (const v of s3.st.pair[k]) expect(Number.isFinite(v)).toBe(true);
    for (const v of s3.st.pair.trust) { expect(v).toBeGreaterThanOrEqual(-1); expect(v).toBeLessThanOrEqual(1); }
    for (const t of s3.st.treaties) { expect(t.members.length).toBeGreaterThanOrEqual(2); expect(new Set(t.members).size).toBe(t.members.length); }
    for (const k of ['offCrisis', 'offSanction', 'offJoin', 'offLeave', 'offPact'] as const) expect(Number.isFinite(s3.st.g[k])).toBe(true);
  });
});
