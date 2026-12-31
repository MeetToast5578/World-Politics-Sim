import { describe, it, expect } from 'vitest';
import { Simulation } from '../src/engine/sim';
import { addMonths, formatDate } from '../src/engine/calendar';
import { coupHazard } from '../src/engine/systems/politics';
import { DEFAULT_PARAMS } from '../src/engine/params';
import { leaderAge, newLeader } from '../src/engine/systems/leaders';
import { b, years } from './helpers';

describe('religion and politics', () => {
  it('religion shares are valid at baseline and after 150 years', () => {
    const sim = new Simulation(b, { seed: 4 });
    const check = () => {
      const R = sim.st.nRel;
      for (let c = 0; c < sim.st.n; c++) {
        let s = 0;
        for (let r = 0; r < R; r++) { const v = sim.st.religion[c * R + r]; expect(v).toBeGreaterThanOrEqual(0); s += v; }
        expect(s).toBeCloseTo(1, 9);
      }
    };
    check(); years(sim, 150); check();
  });
  it('coup hazard is calibrated so world attempts at baseline equal the target rate', () => {
    const sim = new Simulation(b, { seed: 1 });
    let tot = 0;
    for (let c = 0; c < sim.st.n; c++) tot += coupHazard(sim.st, sim.params, c);
    expect(tot).toBeCloseTo(sim.params.politics.coup.attemptsPerYear, 3);
  });
  it('the world tide of democracy runs both ways, and consolidated democracies stand against it', () => {
    const run = (tide: number) => { const p = structuredClone(DEFAULT_PARAMS.politics); p.tide = { sd: 0, years: 1e9 }; const s = new Simulation(b, { seed: 3, params: { politics: p } }); s.st.g.demoTide = tide; years(s, 15); return s.st.f.demo; };
    const start = new Simulation(b, { seed: 3 }).st.f.demo, up = run(0.02), down = run(-0.02);
    const gap = (in_: (d: number) => boolean) => { const at = [...b.countries.keys()].filter((c) => in_(start[c])); return at.reduce((a, c) => a + up[c] - down[c], 0) / at.length; };
    const middling = gap((d) => d > 0.3 && d < 0.6), firm = gap((d) => d > 0.85);
    expect(middling).toBeGreaterThan(0.1);
    expect(firm).toBeLessThan(0.6 * middling);
  });
  it('political variables stay in range over 300 years', () => {
    const sim = new Simulation(b, { seed: 6 });
    years(sim, 300);
    const f = sim.st.f;
    for (let c = 0; c < sim.st.n; c++) {
      for (const k of ['demo', 'approval', 'legit', 'unrest'] as const) { expect(f[k][c]).toBeGreaterThanOrEqual(0); expect(f[k][c]).toBeLessThanOrEqual(1); }
      expect([0, 1, 2, 3]).toContain(f.regime[c]);
      expect(Math.abs(f.ideology[c])).toBeLessThanOrEqual(1);
    }
  });
});

describe('parties and organisations', () => {
  it('start from data: ruling parties (Wikidata) and memberships (EU 27, seven AU members suspended)', () => {
    const sim = new Simulation(b, { seed: 2 }), st = sim.st, f = st.f, ix = (id: string) => st.ids.indexOf(id);
    expect(b.countries[ix('IND')].rulingParty?.name).toBe('Bharatiya Janata Party');
    expect(f.realParty[ix('IND')]).toBe(1);
    expect(f.govLead[ix('IND')]).toBe(b.countries[ix('IND')].rulingParty!.family);
    const o = (id: string) => b.meta.organisations.findIndex((x) => x.id === id), count = (id: string, s: number) => st.ids.filter((_, c) => st.orgMember[c * st.nOrg + o(id)] === s).length;
    expect(count('EU', 1)).toBe(27);
    expect(count('AU', 2)).toBe(7);
    expect(st.orgMember[ix('GBR') * st.nOrg + o('EU')]).toBe(3); // left in 2020
  });
  it('stay consistent over 40 years: votes sum to one, governments hold their own seats, statuses valid', () => {
    const sim = new Simulation(b, { seed: 8 });
    years(sim, 40);
    const st = sim.st, f = st.f;
    for (let c = 0; c < st.n; c++) {
      let v = 0; for (let i = 0; i < 8; i++) { const x = f[`v${i}` as `v${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7}`][c]; expect(x).toBeGreaterThanOrEqual(0); v += x; }
      expect(v).toBeCloseTo(1, 9);
      if (f.govLead[c] >= 0) expect((f.govMask[c] >> f.govLead[c]) & 1).toBe(1);
    }
    for (const s of st.orgMember) expect([0, 1, 2, 3]).toContain(s);
    // every suspension in AU or ECOWAS followed a takeover or a collapse of democracy
    const ev = st.events.filter((e) => e.k === 'org_suspended');
    for (const e of ev) expect(e.x!.coup === 1 || e.x!.demo < 0.4).toBe(true);
  }, 120000);
});

describe('elections', () => {
  it('follow the real calendar, and wait while a foreign army fights a large war in the country', () => {
    const sim = new Simulation(b, { seed: 1 }), st = sim.st, f = st.f, ix = (id: string) => st.ids.indexOf(id);
    expect([formatDate(f.nextElection[ix('USA')]), f.termYears[ix('USA')]]).toEqual(['2028-11-07', 4]);
    expect([formatDate(f.nextElection[ix('FRA')]), f.termYears[ix('FRA')]]).toEqual(['2027-04-10', 5]);
    expect(f.nextElection[ix('CHN')]).toBe(-1);
    expect(Math.floor(f.govYears[ix('RUS')])).toBe(13); // Putin since May 2012
    const held = (id: string) => st.events.some((e) => e.c === ix(id) && (e.k === 'election_won' || e.k === 'election_lost'));
    const war = () => st.wars.some((w) => w.kind === 'interstate' && w.loc === ix('UKR'));
    while (war() && st.day < st.startDay + 3653) { expect(held('UKR')).toBe(false); sim.advanceTo(addMonths(st.day, 1)); }
    if (!war() && f.regime[ix('UKR')] >= 1) { years(sim, 1); expect(held('UKR')).toBe(true); }
  }, 120000);
});

describe('leaders', () => {
  it('start with the real leader and are replaced by simulated ones', () => {
    const sim = new Simulation(b, { seed: 1 }), st = sim.st, usa = st.ids.indexOf('USA');
    expect(b.countries[usa].leader?.name).toBeTruthy();
    expect(st.f.leaderReal[usa]).toBe(1);
    expect(leaderAge(st, usa)).toBeGreaterThan(30);
    newLeader(st, sim.params, usa);
    expect(st.f.leaderReal[usa]).toBe(0);
    expect(st.f.leaderSince[usa]).toBe(st.day);
    expect(leaderAge(st, usa)).toBeGreaterThanOrEqual(32);
  });
  it('leaders come and go: after 40 years few of the real leaders are left, and none is older than 110', () => {
    const sim = new Simulation(b, { seed: 3 });
    years(sim, 40);
    const st = sim.st;
    expect(st.f.leaderReal.reduce((a, x) => a + x, 0)).toBeLessThan(10);
    for (let c = 0; c < st.n; c++) expect(leaderAge(st, c)).toBeLessThan(110);
    expect(st.events.some((e) => e.k === 'leader_died' || e.k === 'leader_retired')).toBe(true);
  });
});
