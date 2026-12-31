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
import type { SimEvent, WorldState } from '../state';
import type { Danger } from './crises';
import { interestRate, spendingGoal, taxPlan } from './economy';

/** Levers somebody gave an order about: until they are handed back, the government leaves them where they are. */
export const HELD = { taxes: 1, spending: 2, army: 4 } as const;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function initBudgets(st: WorldState, p: Params, { risk, from }: Danger): void {
  const { f } = st, armed = st.ids.map((_, c) => c).filter((c) => f.milex0[c] > 0);
  f.risk.set(risk); f.riskFrom.set(from);
  st.g.milNorm = armed.reduce((s, c) => s + Math.log(f.milex0[c]) - p.budget.perRisk * risk[c], 0) / Math.max(1, armed.length);
}

export function budgetsYearly(st: WorldState, b: Baseline, p: Params, rng: Rng, { risk, from }: Danger): void {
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
    f.risk[c] += (risk[c] - f.risk[c]) * (1 - Math.exp(-1 / A.years)); f.riskFrom[c] = from[c];
    if (f.milex0[c] <= 0 || f.held[c] & HELD.army) continue; // no army, or its budget is fixed by an order
    const sd = Math.exp(A.base + A.size * Math.log(f.gdp[c] / 1e11) + A.effective * f.wgiEffectiveness[c]);
    const budget = Math.min(A.most, Math.exp(usual() + (1 - A.fade) * habit + sd * uArmy));
    f.milexShare[c] += budget - f.milex0[c]; f.milex0[c] = budget;
  }
}

/** What the ministers are doing with the money, and why. Everything but risk, from and shutOut as a share of GDP. */
export function budgetPlan(st: WorldState, p: Params, c: number) {
  const { f } = st, debt = f.debt[c] / f.gdp[c], { goal, war } = spendingGoal(st, p, c), interest = interestRate(p, debt, f.debtRatio0[c]) * debt;
  return {
    taxes: f.revShare[c], civil: f.civShare[c], army: f.milexShare[c], interest, elder: f.elder[c],
    /** how much the balance before interest still has to improve (> 0) to reach the one it aims for */
    short: goal - (taxPlan(st, p, c) - f.milexShare[c] - f.civShare[c] - f.elder[c]),
    forDebt: p.bohn * debt, war, shutOut: f.shutOut[c],
    /** the army budget of an average country without enemies; what danger multiplies it by; and its own habit */
    army0: f.milex0[c], typical: Math.exp(st.g.milNorm), danger: Math.exp(p.budget.perRisk * f.risk[c]), risk: f.risk[c], from: f.riskFrom[c],
    held: f.held[c],
  };
}

export type BudgetPlan = ReturnType<typeof budgetPlan>;

/** Reports big changes of course: an army budget half as large again (or a third smaller) as when it last made news, and civil
 *  spending cut by 15%. Only observes. */
export function budgetNews(st: WorldState): void {
  const { f, milestones: m } = st, year = st.day / 365.25, news = (e: Omit<SimEvent, 'd'>) => { st.events.push({ d: st.day, ...e }); };
  for (let c = 0; c < st.n; c++) {
    const a = `army:${c}`, note = () => { m[a] = f.milex0[c]; m[`${a}:risk`] = f.risk[c]; m[`${a}:year`] = year; };
    if (m[a] === undefined) note();
    else if (Math.abs(Math.log(f.milex0[c] / m[a])) > Math.log(1.5) && Math.abs(f.milex0[c] - m[a]) > 0.005) {
      news({ k: 'army_budget', c, v: f.milex0[c], x: { from: m[a], against: f.riskFrom[c], years: year - m[`${a}:year`], risk: f.risk[c], riskFrom: m[`${a}:risk`], ...(f.held[c] & HELD.army && { told: 1 }) } });
      note();
    }
    const s = `civil:${c}`, top = () => { m[s] = f.civShare[c]; m[`${s}:year`] = year; m[`${s}:army`] = f.milexShare[c]; m[`${s}:taxes`] = f.revShare[c]; };
    if (!(f.civShare[c] < m[s])) top(); // cuts count from the last peak
    else if (m[s] - f.civShare[c] > Math.max(0.04, 0.15 * m[s])) {
      news({ k: 'spending_cut', c, v: f.civShare[c], x: { from: m[s], years: year - m[`${s}:year`], debt: f.debt[c] / f.gdp[c], shutOut: f.shutOut[c], army: f.milexShare[c] - m[`${s}:army`], taxes: f.revShare[c] - m[`${s}:taxes`], ...(f.held[c] & HELD.spending && { told: 1 }) } });
      top();
    }
  }
}
