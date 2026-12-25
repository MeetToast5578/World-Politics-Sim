// What governments decide about their money every 1 January. The rest of the year the economy carries it out
// (economy.ts): the gap between the balance and the one a government aims for closes by a quarter to a third a year,
// one third of it through taxes and two thirds through civil spending.
//  - balance aimed for: a common norm that rises a little with debt, plus a small lasting habit of each country
//  - every year brings surprises: bills nobody planned, windfalls, taxes that come in low. Large where growth is
//    unsteady and oil and gas pay the bills
//  - army: follows the chance of armed clashes with another country, which governments take in over some years, plus a
//    habit that slowly fades. Mobilisation in crises and wars comes on top (conflict.ts)
import type { Baseline } from '../types';
import type { Params } from '../params';
import type { Rng } from '../rng';
import type { WorldState } from '../state';

/** Levers somebody gave an order about: until they are handed back, the government leaves them where they are. */
export const HELD = { taxes: 1, spending: 2, army: 4 } as const;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** risk: chance of armed clashes within a year (crises.ts), per country. */
export function initBudgets(st: WorldState, p: Params, risk: Float64Array): void {
  const { f } = st, armed = st.ids.map((_, c) => c).filter((c) => f.milex0[c] > 0);
  f.risk.set(risk);
  st.g.milNorm = armed.reduce((s, c) => s + Math.log(f.milex0[c]) - p.budget.perRisk * risk[c], 0) / Math.max(1, armed.length);
}

export function budgetsYearly(st: WorldState, b: Baseline, p: Params, rng: Rng, risk: Float64Array): void {
  const { f, n } = st, P = p.budget, S = P.surprise, A = P.army;
  for (let c = 0; c < n; c++) {
    const uBalance = clamp(rng.normal(), -3, 3), uArmy = clamp(rng.normal(), -3, 3); // always drawn, whatever the country's state
    // what a surprise does to output is part of each country's measured ups and downs already, so it changes neither demand nor growth
    const e = uBalance * Math.min(S.most, Math.exp(S.base + S.rents * f.rents[c] + S.unsteady * b.countries[c].fields.growthSd!.v / 100));
    const tax = Math.max(P.byTaxes * e, 0.02 - f.rev0[c]), spend = Math.max(-(1 - P.byTaxes) * e, p.fiscal.floor * f.civRef[c] - f.civShare[c]);
    if (!(f.held[c] & HELD.taxes)) f.rev0[c] += tax;
    f.revShare[c] += tax; f.revUsed[c] += tax; f.revRef[c] += tax;
    f.civShare[c] += spend; f.civUsed[c] += spend; f.civRef[c] += spend;

    const usual = () => st.g.milNorm + P.perRisk * f.risk[c]; // ln army budget of the average country at this risk
    const habit = Math.log(f.milex0[c]) - usual();
    f.risk[c] += (risk[c] - f.risk[c]) * (1 - Math.exp(-1 / A.years));
    if (f.milex0[c] <= 0 || f.held[c] & HELD.army) continue; // no army, or its budget is fixed by an order
    const sd = Math.exp(A.base + A.size * Math.log(f.gdp[c] / 1e11) + A.effective * f.wgiEffectiveness[c]);
    const budget = Math.min(A.most, Math.exp(usual() + (1 - A.fade) * habit + sd * uArmy));
    f.milexShare[c] += budget - f.milex0[c]; f.milex0[c] = budget;
  }
}
