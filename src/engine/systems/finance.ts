// Systemic banking crises (yearly). The hazard of a crisis starting rises in recessions, with high inflation and with
// the export-weighted share of trading partners already in crisis (contagion: waves like 1997 and 2008 emerge from it
// and from the common world cycle). Public debt plays no part: it does not foretell crises, bank lending does (Jordà,
// Schularick & Taylor 2016, "Sovereigns versus Banks"), and lending is not modelled yet. Its level is solved at t0 so the world
// onset rate equals the one observed in 1980 to the reference year (Laeven & Valencia, via the World Bank). A crisis
// lasts until an end hazard of 1/(observed mean length) fires; while it lasts output falls (calibrated to the observed
// growth drop) and the state pays to rescue banks (public debt rises at onset). A global financial cycle shifts every
// country's odds together, so crises come in waves.
import type { Baseline } from '../types';
import type { Params } from '../params';
import type { Rng } from '../rng';
import { daysFromCivil } from '../calendar';
import type { SimEvent, WorldState } from '../state';
import { exportShare, worldGdp, type TradeNet } from './trade';

function emit(st: WorldState, e: Omit<SimEvent, 'd'>) { st.events.push({ d: st.day, ...e }); }
const logistic = (x: number) => 1 / (1 + Math.exp(-x));

/** Export-weighted share of c's trading partners in a banking crisis. */
function contagion(st: WorldState, t: TradeNet, c: number, W: number): number {
  let s = 0, w = 0;
  for (let k = 0; k < t.partners[c].length; k++) {
    const j = t.partners[c][k], x = exportShare(t, st.f.gdp, W, c, k);
    w += x; if (st.f.crisis[j] > 0) s += x;
  }
  return w > 0 ? s / w : 0;
}

function crisisZ(st: WorldState, p: Params, t: TradeNet, c: number, W: number): number {
  const f = st.f, k = p.finance;
  return -k.gap * f.gap[c] + k.inflation * Math.min(50, Math.max(0, f.inflation[c])) / 10 + k.contagion * contagion(st, t, c, W);
}

export function initFinance(st: WorldState, b: Baseline, p: Params, t: TradeNet): void {
  const C = b.meta.crises, f = st.f;
  b.countries.forEach((bc, c) => { const y = C?.lastCrisis[bc.id]; f.crisisLast[c] = y ? daysFromCivil(y, 7, 1) : -1e9; f.crisis[c] = 0; });
  if (!C) return;
  // offset: the mean hazard over countries, averaged over the global financial cycle, with the usual share of partners in
  // crisis (none is at the start), equals the observed onset rate
  const W = worldGdp(f.gdp), z = Array.from({ length: st.n }, (_, c) => crisisZ(st, p, t, c, W) + p.finance.contagion * C.rate * C.meanSpell);
  const nodes = [-2.02, -0.96, 0, 0.96, 2.02], wts = [0.0200, 0.3936, 0.9453, 0.3936, 0.0200]; // Gauss-Hermite (5 points)
  const mean = (off: number) => nodes.reduce((s, x, i) => s + wts[i] / Math.sqrt(Math.PI) * z.reduce((a, v) => a + logistic(v + off + Math.SQRT2 * p.finance.cycleSd * x), 0) / st.n, 0);
  let lo = -20, hi = 10;
  for (let it = 0; it < 60; it++) { const mid = (lo + hi) / 2; if (mean(mid) > C.rate) hi = mid; else lo = mid; }
  st.g.offBank = (lo + hi) / 2;
}

export function financeYearly(st: WorldState, b: Baseline, p: Params, rng: Rng, t: TradeNet): void {
  const C = b.meta.crises, f = st.f, k = p.finance, W = worldGdp(f.gdp);
  if (!C) return;
  // global financial cycle (Rey 2013): a common yearly shock to every country's crisis odds, so crises come in waves
  st.g.finCycle = k.cycleRho * st.g.finCycle + k.cycleSd * Math.sqrt(1 - k.cycleRho ** 2) * rng.normal();
  const z = Array.from({ length: st.n }, (_, c) => crisisZ(st, p, t, c, W) + st.g.finCycle); // read before any update
  for (let c = 0; c < st.n; c++) {
    const u = rng.next(); // one draw per country per year
    if (f.crisis[c] > 0) {
      f.crisis[c] += 1;
      f.A[c] *= Math.exp(-k.outputLossLater);
      if (u < 1 / C.meanSpell) { emit(st, { k: 'banking_crisis_over', c, v: f.crisis[c] - 1 }); f.crisis[c] = 0; }
      continue;
    }
    const h = logistic(z[c] + st.g.offBank);
    if (u >= h) continue;
    f.crisis[c] = 1; f.crisisLast[c] = st.day;
    f.A[c] *= Math.exp(-k.outputLoss); // lasting output loss (Cerra & Saxena 2008), partly recovered by catch-up
    f.debt[c] += k.fiscalCost * f.gdp[c];
    emit(st, { k: 'banking_crisis', c, v: h, x: { gap: f.gap[c], inflation: f.inflation[c], contagion: contagion(st, t, c, W) } });
  }
}
