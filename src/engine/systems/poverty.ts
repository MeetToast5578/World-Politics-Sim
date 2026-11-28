// Inequality and poverty (yearly). Incomes are lognormal: σ follows from the Gini (G = 2Φ(σ/√2) − 1) and the mean is
// m × GDP per person (PPP), so the share below the poverty line z is Φ(ln(z / mean) / σ + σ/2). m (survey income per
// unit of GDP) is solved at t0 so the share matches the World Bank's headcount; countries without a survey take the
// median m. Poverty therefore falls with growth, faster where inequality is low (the growth elasticity of poverty).
// The Gini drifts back to its start value (inequality changes slowly) and rises during war on the territory.
import type { Baseline } from '../types';
import type { Params } from '../params';
import type { WorldState } from '../state';
import { gdpPppPc } from './demography';

/** Standard normal CDF (Abramowitz & Stegun 7.1.26 erf, |error| < 1.5e-7). */
export function normCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}
/** Inverse standard normal CDF (Acklam's rational approximation, relative error < 1.2e-9). */
export function normInv(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425, q = p < lo ? Math.sqrt(-2 * Math.log(p)) : p > 1 - lo ? Math.sqrt(-2 * Math.log(1 - p)) : 0;
  if (p < lo) return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p > 1 - lo) return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  const r = (p - 0.5) * (p - 0.5), s = p - 0.5;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * s) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

const sigmaOf = (gini: number) => Math.SQRT2 * normInv((Math.min(0.8, Math.max(0.15, gini / 100)) + 1) / 2);

/** Share of people below the poverty line. */
export function povertyShare(st: WorldState, p: Params, c: number): number {
  const s = sigmaOf(st.f.gini[c]), mean = Math.exp(st.f.povM[c]) * gdpPppPc(st, c);
  return mean > 0 ? normCdf(Math.log(p.poverty.line / mean) / s + s / 2) : 1;
}

export function initPoverty(st: WorldState, b: Baseline, p: Params): void {
  const f = st.f, solved: number[] = [];
  b.countries.forEach((bc, c) => {
    f.gini[c] = f.gini0[c] = bc.fields.gini?.v ?? 38;
    const h = bc.fields.poverty, s = sigmaOf(f.gini[c]);
    f.povM[c] = NaN;
    if (h && h.s !== 'IMPUTED' && h.v >= 0.2 && h.v <= 98) { // a survey headcount pins the income level
      const lnMean = Math.log(p.poverty.line) - s * (normInv(h.v / 100) - s / 2);
      f.povM[c] = Math.min(Math.log(1.5), Math.max(Math.log(0.15), lnMean - Math.log(gdpPppPc(st, c))));
      solved.push(f.povM[c]);
    }
  });
  solved.sort((x, y) => x - y);
  const med = solved.length ? solved[solved.length >> 1] : Math.log(0.6);
  for (let c = 0; c < st.n; c++) {
    if (Number.isNaN(f.povM[c])) f.povM[c] = med;
    f.poverty[c] = f.poverty0[c] = povertyShare(st, p, c);
  }
}

export function povertyYearly(st: WorldState, p: Params): void {
  const f = st.f, P = p.poverty, back = 1 - Math.exp(-1 / P.giniYears);
  for (let c = 0; c < st.n; c++) {
    f.gini[c] += (f.gini0[c] - f.gini[c]) * back + P.giniWar * f.warLoad[c];
    f.poverty[c] = povertyShare(st, p, c);
  }
}
