// Migration (yearly, inside the demographic step): who leaves, and where they go.
//
// Leaving   most people move when a country is neither too poor to pay for the trip nor rich enough to stay (the "migration
//           hump", Clemens 2014). Unrest, hunger, lost jobs, rising seas and a country that empties drive more of them out.
// Going     to where incomes are high, workers are short, others already live and the way is short. Governments close the
//           door when many arrive fast.
// At the start every country's share of the movers is solved so that its net migration is the observed one; what of that has
// no reason in the model (a language, a law, a boom) fades over a generation. Refugees of wars are separate (refugees.ts).
// Not modelled: skills of migrants, their children counted apart, quotas by origin.
import type { Baseline } from '../types';
import type { Params } from '../params';
import type { WorldState } from '../state';
import { AGES, alive, cohortIndex, totalPop } from '../state';
import { gdpPppPc } from './demography';
import type { ConflictNet } from './conflict';

/** Share of net migrants by single age (sums to 1). Coarse Rogers-Castro-like shape, assumption. */
export const MIGRATION_PROFILE: Float64Array = (() => {
  const w = new Float64Array(AGES);
  const band = (a: number, b: number, share: number) => { for (let x = a; x <= b; x++) w[x] = share / (b - a + 1); };
  band(0, 14, 0.2); band(15, 19, 0.06); band(20, 34, 0.48); band(35, 49, 0.17); band(50, 64, 0.06); band(65, AGES - 1, 0.03);
  return w;
})();

/** Share of the people of a country at peace who leave in a year, by income. */
const usualLeaving = (p: Params, y: number) => p.migration.base + p.migration.hump * Math.exp(-(Math.log(y / p.migration.humpAt) ** 2) / (2 * p.migration.humpWidth ** 2));
const nearness = (p: Params, net: ConflictNet, n: number, i: number, j: number) => (net.dist[i * n + j] + 300) ** -p.migration.distance * (net.contig[i * n + j] ? p.migration.border : 1);

/** ln of what draws people to a country, apart from what cannot be explained. */
function pull(st: WorldState, p: Params, c: number, y: number): number {
  const f = st.f, M = p.migration;
  return M.size * Math.log(totalPop(st, c)) + M.income * Math.log(y) + M.shortage * (f.p2[c] / f.p1[c]) - M.jobs * (f.unemp[c] - f.unempStar[c]) - M.unrest * f.unrest[c] - M.hunger * f.hunger[c]
    - M.backlash * Math.max(0, f.arrivals[c] - Math.max(M.fast, f.arrivals0[c]));
}
function push(st: WorldState, p: Params, c: number): number {
  const f = st.f, M = p.migration;
  // when a small country empties, schools, doctors and flights go and the rest follow (Niue, Pitcairn)
  const empty = Math.max(0, Math.log(M.viable / Math.max(50, totalPop(st, c))));
  return M.unrest * (f.unrest[c] - f.unrest0[c]) + M.hunger * f.hunger[c] + M.jobs * (f.unemp[c] - f.unempStar[c]) + M.sea * f.low[c] * st.g.sea + M.empty * empty;
}

export function initMigration(st: WorldState, b: Baseline, p: Params, net: ConflictNet): void {
  const f = st.f, n = st.n, M = p.migration, out = new Float64Array(n), into = new Float64Array(n);
  let O = 0, I = 0;
  b.countries.forEach((bc, c) => {
    const P = totalPop(st, c), observed = bc.fields.netMigration?.v ?? 0, usual = usualLeaving(p, gdpPppPc(st, c)) * P;
    if (net.sealed[c]) { out[c] = 0; into[c] = 1e-6 * P; } else { out[c] = Math.max(usual, -observed + 2e-4 * P); into[c] = Math.max(2e-4 * P, observed + out[c]); }
    f.leaveResid[c] = Math.log(Math.max(1e-9, out[c] / usual)); O += out[c]; I += into[c];
  });
  // how attractive each country has to be for the observed numbers to arrive there from where they come
  const w = new Float64Array(n).fill(1), got = new Float64Array(n);
  for (let it = 0; it < 40; it++) {
    got.fill(0);
    for (let i = 0; i < n; i++) {
      let s = 0; for (let j = 0; j < n; j++) if (j !== i) s += w[j] * nearness(p, net, n, i, j);
      for (let j = 0; j < n; j++) if (j !== i) got[j] += (out[i] * w[j] * nearness(p, net, n, i, j)) / s;
    }
    for (let j = 0; j < n; j++) w[j] *= (into[j] * O) / I / got[j];
  }
  let mean = 0;
  for (let c = 0; c < n; c++) { f.arrivals[c] = f.arrivals0[c] = (into[c] * O) / I / totalPop(st, c); f.drawResid[c] = Math.log(w[c]) - pull(st, p, c, gdpPppPc(st, c)); mean += f.drawResid[c] / n; }
  for (let c = 0; c < n; c++) f.drawResid[c] -= mean;
}

export function migrate(st: WorldState, p: Params, net: ConflictNet): void {
  const f = st.f, n = st.n, M = p.migration, R = st.nRel, co = st.cohorts;
  const fade = Math.exp(-1 / M.fadeYears), here = Float64Array.from({ length: n }, (_, c) => totalPop(st, c));
  const w = new Float64Array(n), got = new Float64Array(n), faith = new Float64Array(n * R), left = new Float64Array(n), near = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    f.netMig[c] = 0;
    if (!alive(st, c)) continue;
    f.leaveResid[c] *= net.sealed[c] ? 1 : fade; f.drawResid[c] *= net.sealed[c] ? 1 : fade;
    w[c] = Math.exp(f.drawResid[c] + pull(st, p, c, gdpPppPc(st, c)) - 20);
  }
  for (let i = 0; i < n; i++) {
    if (!alive(st, i)) continue;
    const want = here[i] * Math.min(p.maxEmigration, usualLeaving(p, gdpPppPc(st, i)) * Math.exp(f.leaveResid[i] + push(st, p, i)));
    for (const sex of [0, 1]) { // an age group can never lose more people than it has
      const o = cohortIndex(i, sex);
      for (let x = 0; x < AGES; x++) { const m = Math.min(co[o + x], 0.5 * want * MIGRATION_PROFILE[x]); co[o + x] -= m; left[i] += m; }
    }
    let s = 0;
    for (let j = 0; j < n; j++) if (j !== i && w[j] > 0) s += w[j] * (near[j] = nearness(p, net, n, i, j));
    if (!(s > 0)) continue;
    for (let j = 0; j < n; j++) if (j !== i && w[j] > 0) {
      const m = (left[i] * w[j] * near[j]) / s;
      got[j] += m;
      for (let r = 0; r < R; r++) faith[j * R + r] += m * st.religion[i * R + r];
    }
  }
  // the Vatican is staffed, not settled: whoever leaves or dies is replaced from around it
  for (let j = 0; j < n; j++) {
    const host = net.nbrs[j][0];
    if (f.pop0[j] >= 1000 || host === undefined || !alive(st, j)) continue;
    const m = Math.max(0, f.pop0[j] - (here[j] - left[j])) - got[j], [to, from] = m > 0 ? [j, host] : [host, j], part = Math.min(1, Math.abs(m) / got[from]);
    got[to] += part * got[from]; got[from] *= 1 - part;
    for (let r = 0; r < R; r++) { faith[to * R + r] += part * faith[from * R + r]; faith[from * R + r] *= 1 - part; }
  }
  for (let j = 0; j < n; j++) {
    if (!alive(st, j)) continue;
    f.netMig[j] = got[j] - left[j];
    f.arrivals[j] += (got[j] / here[j] - f.arrivals[j]) * 0.2;
    for (const sex of [0, 1]) { const o = cohortIndex(j, sex); for (let x = 0; x < AGES; x++) co[o + x] += 0.5 * got[j] * MIGRATION_PROFILE[x]; }
    const stay = here[j] - left[j]; // newcomers bring their beliefs
    for (let r = 0; r < R; r++) st.religion[j * R + r] = (st.religion[j * R + r] * stay + faith[j * R + r]) / (stay + got[j]);
  }
}
