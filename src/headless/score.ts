// Scoreboard: npm run score -- [first seed=1]
// The main measures next to history as a markdown table; exits with 1 when one leaves its accepted range.
// Runs on every pull request (.github/workflows/check.yml). The full reports: npm run backtest, conflicts, crises.
import { Simulation } from '../engine/sim';
import { civilFromDays, daysFromCivil, parseDate } from '../engine/calendar';
import { totalPop } from '../engine/state';
import { mayJoin } from '../engine/systems/diplomacy';
import { loadBaseline, obs, quantile } from './load';

const b0 = loadBaseline('2000'), b1 = loadBaseline(), M = b1.meta, WORLDS = 8, YEARS = 30;

// Any change to the engine reshuffles its random draws, so a measure moves as if the seeds were new. The comments give
// the average and the standard deviation of an 8-world score, from 40 seeds (December 2026). Every bound is more than 4
// standard deviations from that average: a score outside its range means that the model changed, not its luck.
// Typical error: median over countries of |median world - real|. Simple forecasts: docs/BACKTEST.md.
const MEASURES = {
  // key: [what, real value, lowest accepted, highest accepted]
  gdp: ['GDP growth since 2000, typical error (%)', '0 (simple forecast: 26.5)', 0, 32], // 27.0 ± 0.7
  pop: ['Population since 2000, typical error (%)', '0 (simple forecast: 7.9)', 0, 9], // 8.3 ± 0.1
  poverty: ['Poverty since 2000, typical error (points)', '0 (simple forecast: 12.7)', 0, 4.5], // 2.9 ± 0.3
  debt: ['Public debt since 2000, typical error (points of GDP)', '0 (simple forecast: 24.7)', 0, 28], // 23 ± 0.5; real: IMF
  shrinking: ['Country-years with shrinking GDP (%)', 15, 12, 18.5], // 14.9 ± 0.5; real: docs/GRAND_PLAN.md
  interstate: ['Wars between states, new a year', M.conflict.interstate.onsetsPerYear, 0.55, 1.15], // 0.84 ± 0.06; real: UCDP
  civil: ['Civil conflicts, new a year', M.conflict.civil.onsetsPerYear, 3.8, 5.8], // 4.77 ± 0.14; real: UCDP
  diplomatic: ['Diplomatic crises a year', 3.75, 2.9, 4.6], // 3.69 ± 0.14; real: ICB 1990-2021
  banking: ['Banking crises (% of country-years at risk)', 100 * M.crises!.rate, 0.8, 3], // 1.7 ± 0.2; real: Laeven & Valencia
  regime: ['Democracy gained or lost (% of country-years)', 100 * M.baseRates.indexRuleCrossingsPerCountryYear, 0.8, 2.9], // 1.10 ± 0.03; real: V-Dem
  coups: ['Coup attempts a year', 3, 2.1, 4], // 2.76 ± 0.14; real: Powell & Thyne, order of magnitude
  // 2.8 ± 0.2; real: 197 debt restructurings 1975-2020 (Asonuma & Trebesch), with private lenders abroad 17 in 2010-2020 (Japan's Policy Research Institute)
  defaults: ['Government defaults a year', '4.3 since 1975, 1.6 in 2010-2020', 1.6, 4.5],
  broken: ["Memberships that break an alliance's own rules", 0, 0, 0],
} satisfies Record<string, [string, string | number, number, number]>;

const first = +(process.argv[2] ?? 1), seeds = Array.from({ length: WORLDS }, (_, i) => first + i), t0 = performance.now();

// from 2000 to the start of today's baseline, against its observations
const n = b0.countries.length, end = parseDate(M.startDate);
const past = seeds.map((seed) => {
  const sim = new Simulation(b0, { seed }), gdp0 = sim.st.f.gdp.slice();
  sim.advanceTo(end);
  const each = (f: (c: number) => number) => Array.from({ length: n }, (_, c) => f(c));
  return { gdp: each((c) => sim.st.f.gdp[c] / gdp0[c]), pop: each((c) => totalPop(sim.st, c)), poverty: each((c) => 100 * sim.st.f.poverty[c]), debt: each((c) => (100 * sim.st.f.debt[c]) / sim.st.f.gdp[c]) };
});
const typicalError = (k: 'gdp' | 'pop' | 'poverty' | 'debt', real: (c: number) => number, miss: (sim: number, real: number) => number) =>
  quantile(b0.countries.map((_, c) => Math.abs(miss(quantile(past.map((w) => w[k][c]), 0.5), real(c)))).filter(Number.isFinite), 0.5);
const logMiss = (sim: number, real: number) => 100 * Math.log(sim / real);

// from today's baseline on: how often things happen
let countryYears = 0, atRisk = 0, shrinking = 0, broken = 0, drawnIn = 0;
const events: Record<string, number> = {};
for (const seed of seeds) {
  const sim = new Simulation(b1, { seed }), y0 = civilFromDays(sim.st.day).y;
  const founders = new Map(sim.st.treaties.map((t) => [t.id, new Set(t.members)]));
  for (let y = 1; y <= YEARS; y++) {
    const gdp = sim.st.f.gdp.slice();
    countryYears += sim.st.n;
    atRisk += sim.st.f.crisis.filter((x) => x === 0).length;
    sim.advanceTo(daysFromCivil(y0 + y, 1, 1));
    shrinking += gdp.filter((g, c) => sim.st.f.gdp[c] < g).length;
    // an invasion or a suspension bars a country from joining but does not end a membership
    const st = { ...sim.st, wars: [], orgMember: sim.st.orgMember.map((x) => (x ? 1 : 0)) };
    for (const t of st.treaties) broken += t.members.filter((c) => founders.get(t.id)?.has(c) === false && !mayJoin(st, sim.baseline, c, t)).length;
  }
  for (const e of sim.st.events) { events[e.k] = (events[e.k] ?? 0) + 1; drawnIn += e.x?.stepIn ?? 0; } // a great power behind one side is part of the same crisis
}
const count = (...kinds: string[]) => kinds.reduce((a, k) => a + (events[k] ?? 0), 0), aYear = (...kinds: string[]) => count(...kinds) / (WORLDS * YEARS);

const score: Record<keyof typeof MEASURES, number> = {
  gdp: typicalError('gdp', (c) => obs(b1, c, 'gdpReal') / obs(b0, c, 'gdpReal'), logMiss),
  pop: typicalError('pop', (c) => obs(b1, c, 'pop'), logMiss),
  poverty: typicalError('poverty', (c) => obs(b1, c, 'poverty'), (sim, real) => sim - real),
  debt: typicalError('debt', (c) => obs(b1, c, 'govDebt'), (sim, real) => sim - real),
  shrinking: (100 * shrinking) / countryYears,
  interstate: aYear('war_started'),
  civil: aYear('civil_war_started'),
  diplomatic: aYear('diplomatic_crisis') - drawnIn / (WORLDS * YEARS),
  banking: (100 * count('banking_crisis')) / atRisk,
  regime: (100 * count('democratization', 'autocratization')) / countryYears,
  coups: aYear('coup', 'coup_failed'),
  defaults: aYear('sovereign_default'),
  broken,
};

const round = (x: number) => +x.toPrecision(3);
console.log(`## Scoreboard\n\n| Measure | Model | Real world | Accepted | |\n|---|---|---|---|---|`);
for (const k of Object.keys(MEASURES) as (keyof typeof MEASURES)[]) {
  const [what, real, lo, hi] = MEASURES[k], ok = score[k] >= lo && score[k] <= hi; // NaN fails
  if (!ok) process.exitCode = 1;
  console.log(`| ${what} | ${round(score[k])} | ${typeof real === 'number' ? round(real) : real} | ${lo} to ${hi} | ${ok ? 'ok' : '**out of range**'} |`);
}
console.log(`\nSeeds ${first} to ${first + WORLDS - 1}: ${WORLDS} worlds from 2000 to ${M.startDate}, ${WORLDS} worlds for ${YEARS} years from there. ${((performance.now() - t0) / 1000).toFixed(0)} s.`);
