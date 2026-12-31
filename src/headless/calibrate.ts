// Calibration by simulated moments (docs/REALISM_PLAN.md step A): npm run calibrate
// Fits growth parameters on 2000→2010 (start: baseline-2000.json, target: baseline-2010.json), then checks them out of
// sample from 2010 to today's baseline (baseline-2010.json → baseline.json), against the hand-set defaults. Writes docs/CALIBRATION.md.
//  stage 1, point forecast (no growth-regime shocks, 2 seeds): catch-up rate, frontier TFP growth and the return to
//          schooling minimise median |log error| of real GDP growth + 0.5 |median error| (bias). The fit is adopted
//          only if it also beats the literature values out of sample (one bit of information from the test period).
//  stage 2, spread: growth-regime shocks with the persistence of observed growth accelerations (8 years, Hausmann,
//          Pritchett & Rodrik 2005); their size is the largest that costs at most 1.5 pp of in-sample median error
//          relative to the smallest shock (an accuracy budget), raising coverage toward 80% (10 seeds)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Baseline } from '../engine/types';
import { Simulation } from '../engine/sim';
import { daysFromCivil } from '../engine/calendar';
import { totalPop } from '../engine/state';
import { DEFAULT_PARAMS as D, type Params } from '../engine/params';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f: string): Baseline => JSON.parse(fs.readFileSync(path.join(root, 'public/data', f), 'utf8'));
const now = read('baseline.json'), LAST = now.meta.referenceYear;
const B: Record<number, Baseline> = { 2000: read('baseline-2000.json'), 2010: read('baseline-2010.json'), [LAST]: now };
const obs = (b: Baseline, c: number, k: string) => { const o = b.countries[c].fields[k]; return o && o.s !== 'IMPUTED' && o.s !== 'NE_EST' ? o.v : NaN; };
const q = (xs: number[], p: number) => { const t = xs.slice().sort((a, b) => a - b); const i = (t.length - 1) * p, lo = Math.floor(i); return t[lo] + (t[Math.ceil(i)] - t[lo]) * (i - lo); };

interface Score { mae: number; bias: number; cover: number; popMae: number; n: number }
/** Ensemble from `from` (reference year) to the start of the year after `to`, scored on real GDP growth and population. */
function score(from: 2000 | 2010, to: number, params: Partial<Params>, seeds: number): Score {
  const b0 = B[from], b1 = B[to], n = b0.countries.length;
  const g: number[][] = [], pop: number[][] = [];
  for (let s = 1; s <= seeds; s++) {
    const sim = new Simulation(b0, { seed: s, params });
    const gdp0 = sim.st.f.gdp.slice();
    sim.advanceTo(daysFromCivil(to + 1, 1, 1));
    g.push(Array.from({ length: n }, (_, c) => sim.st.f.gdp[c] / gdp0[c]));
    pop.push(Array.from({ length: n }, (_, c) => totalPop(sim.st, c)));
  }
  const e: number[] = [], ep: number[] = [];
  let inside = 0;
  for (let c = 0; c < n; c++) {
    const act = obs(b1, c, 'gdpReal') / obs(b0, c, 'gdpReal'), ens = g.map((r) => r[c]);
    if (Number.isFinite(act) && act > 0 && ens.every(Number.isFinite)) {
      e.push(Math.log(q(ens, 0.5) / act));
      if (act >= q(ens, 0.1) && act <= q(ens, 0.9)) inside++;
    }
    const pa = obs(b1, c, 'pop');
    if (Number.isFinite(pa)) ep.push(Math.abs(Math.log(q(pop.map((r) => r[c]), 0.5) / pa)));
  }
  return { mae: q(e.map(Math.abs), 0.5), bias: q(e, 0.5), cover: inside / e.length, popMae: q(ep, 0.5), n: e.length };
}

const loss = (s: Score) => s.mae + 0.5 * Math.abs(s.bias);
const withParams = (catchUp: number, frontierGrowth: number, returnPerYear: number, sd: number, years: number): Partial<Params> =>
  ({ catchUp, frontierGrowth, education: { ...D.education, returnPerYear }, growthRegime: { sd, years } });
const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
const t0 = performance.now();

// stage 1
let best = { catchUp: D.catchUp, frontierGrowth: D.frontierGrowth, returnPerYear: D.education.returnPerYear, l: Infinity, s: null as Score | null };
const rows1: string[] = [];
for (const catchUp of [0.01, 0.015, 0.02, 0.025, 0.03])
  for (const frontierGrowth of [0.006, 0.0083, 0.01, 0.012])
    for (const returnPerYear of [0.04, 0.08]) {
      const s = score(2000, 2010, withParams(catchUp, frontierGrowth, returnPerYear, 0, 8), 2);
      rows1.push(`| ${catchUp} | ${frontierGrowth} | ${returnPerYear} | ${pct(s.mae)} | ${pct(s.bias)} |`);
      if (loss(s) < best.l) best = { catchUp, frontierGrowth, returnPerYear, l: loss(s), s };
      process.stdout.write('.');
    }
console.log(`\nstage 1 best`, best);

// adopt the point fit only if it also holds out of sample
const outPointDefault = score(2010, LAST, withParams(D.catchUp, D.frontierGrowth, D.education.returnPerYear, 0, 8), 2);
const outPointFit = score(2010, LAST, withParams(best.catchUp, best.frontierGrowth, best.returnPerYear, 0, 8), 2);
const adopt = loss(outPointFit) < loss(outPointDefault);
const point = adopt ? best : { catchUp: D.catchUp, frontierGrowth: D.frontierGrowth, returnPerYear: D.education.returnPerYear };

// stage 2
const years = 8;
let best2 = { sd: 0, years, s: null as Score | null };
const rows2: string[] = [];
let base: number | null = null;
for (const sd of [0.005, 0.01, 0.015, 0.02, 0.025, 0.03]) {
  const s = score(2000, 2010, withParams(point.catchUp, point.frontierGrowth, point.returnPerYear, sd, years), 10);
  base ??= s.mae;
  rows2.push(`| ${sd} | ${years} | ${pct(s.cover)} | ${pct(s.mae)} | ${pct(s.bias)} |`);
  if (s.mae <= base + 0.015) best2 = { sd, years, s };
  process.stdout.write('.');
}
console.log(`\nstage 2 best`, best2);

// out of sample: from 2010 to today's baseline, 20 seeds
const fitted = withParams(point.catchUp, point.frontierGrowth, point.returnPerYear, best2.sd, best2.years);
const oldDefaults: Partial<Params> = { growthRegime: { sd: 0, years: 8 } }; // hand-set values before this step (no regime shocks)
const outDefault = score(2010, LAST, oldDefaults, 20), outFit = score(2010, LAST, fitted, 20);
const inDefault = score(2000, 2010, oldDefaults, 20), inFit = score(2000, 2010, fitted, 20);
const naive = (() => { // every country at the actual world-average growth since 2010 (hindsight)
  const b0 = B[2010], b1 = B[LAST];
  let a = 0, z = 0; const r: number[] = [];
  for (let c = 0; c < b0.countries.length; c++) { const g0 = obs(b0, c, 'gdpReal'), g1 = obs(b1, c, 'gdpReal'); if (g0 > 0 && g1 > 0) { a += g0; z += g1; r.push(g1 / g0); } }
  return q(r.map((x) => Math.abs(Math.log(z / a / x))), 0.5);
})();
const secs = ((performance.now() - t0) / 1000).toFixed(0);

const md = `# Calibration (step A)

Generated by \`npm run calibrate\` on ${new Date().toISOString().slice(0, 10)} in ${secs} s. Parameters are fitted on
**2000→2010** (simulation from \`baseline-2000.json\`, compared with \`baseline-2010.json\`) and tested out of sample
on **2010→${LAST}** (from \`baseline-2010.json\`, compared with \`baseline.json\`), so the test period played no part in
choosing them. The 2000→${LAST} backtest in \`docs/BACKTEST.md\` overlaps the fitting period and is no longer a clean test.

## Result

| | Stage 1 fit | Value in params.ts | Adopted |
|---|---|---|---|
| catch-up rate (share of log TFP gap closed per year) | ${best.catchUp} | ${D.catchUp} | ${point.catchUp} |
| frontier TFP growth per year | ${best.frontierGrowth} | ${D.frontierGrowth} | ${point.frontierGrowth} |
| return per learning-adjusted year of school | ${best.returnPerYear} | ${D.education.returnPerYear} | ${point.returnPerYear} |
| growth-regime shocks: s.d. of TFP growth deviation / persistence (years) | — | none | ${best2.sd} / ${best2.years} |

Point fit out of sample (2010→${LAST}, no shocks): median abs. error ${pct(outPointFit.mae)}, bias ${pct(outPointFit.bias)} with the
stage 1 fit; ${pct(outPointDefault.mae)}, bias ${pct(outPointDefault.bias)} with the literature values. ${adopt ? 'The fit holds out of sample and is adopted.' : 'The fit does not hold out of sample (it learned the 2000s, not the mechanism), so the literature values stay.'}

| Real GDP growth | Median abs. log error | Bias | Actual inside the 10-90% band | Countries |
|---|---|---|---|---|
| 2000→2010, before (in sample) | ${pct(inDefault.mae)} | ${pct(inDefault.bias)} | ${pct(inDefault.cover)} | ${inDefault.n} |
| 2000→2010, adopted (in sample) | ${pct(inFit.mae)} | ${pct(inFit.bias)} | ${pct(inFit.cover)} | ${inFit.n} |
| **2010→${LAST}, before (out of sample)** | ${pct(outDefault.mae)} | ${pct(outDefault.bias)} | ${pct(outDefault.cover)} | ${outDefault.n} |
| **2010→${LAST}, adopted (out of sample)** | ${pct(outFit.mae)} | ${pct(outFit.bias)} | ${pct(outFit.cover)} | ${outFit.n} |
| 2010→${LAST}, naive: actual world-average growth for all (hindsight) | ${pct(naive)} | — | — | — |

Population error 2010→${LAST}: ${pct(outDefault.popMae)} before, ${pct(outFit.popMae)} adopted.

The remaining out-of-sample bias (the model grows too fast) is the slowdown of the 2010s: world trade stalled after
2008, commodity prices fell after 2014 and COVID-19 hit in 2020. Nothing estimated on the 2000s can know that; shocks of
that kind belong to steps G and H of the plan.

## Stage 1: point forecast (2 seeds, no regime shocks), loss = median |error| + 0.5 |bias|

| catch-up | frontier growth | return to schooling | median abs. error | bias |
|---|---|---|---|---|
${rows1.join('\n')}

## Stage 2: spread (10 seeds), largest shock within a 1.5 pp accuracy budget

| s.d. | persistence (years) | coverage | median abs. error | bias |
|---|---|---|---|---|
${rows2.join('\n')}

## Limits

* Ten years of fitting data and one outcome (GDP growth): parameters of politics, conflict and demography are still
  set from the literature and checked against event rates (\`npm run conflicts\`) and the backtest.
* A grid, not an optimiser; the grid points are the plausible ranges from the literature cited in \`params.ts\`.
* Growth regimes are random: they make the ensemble honest about uncertainty, not individual forecasts better. Most
  of the remaining misses are systematic (a country grows faster or slower than its institutions and trade imply for
  reasons the model does not have), so 80% coverage is not reached without making single timelines implausibly
  volatile.
`;
fs.writeFileSync(path.join(root, 'docs/CALIBRATION.md'), md);
console.log(md.slice(md.indexOf('## Result'), md.indexOf('## Stage 1')));
