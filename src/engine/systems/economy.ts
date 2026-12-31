// Economy (quarterly unless noted). Output Y = A K^α (hL)^(1-α) e^c, h = human capital (systems/education.ts), in constant base-year USD (annualised).
//  - capital: K' = K + (s·Y − δK)Δt; s = structural share (relaxes yearly toward an income curve + residual) plus a
//    procyclical term
//  - TFP: frontier growth plus catch-up on a gap measured against a mix of the world frontier and the TFP of the
//    country's import sources (technology diffuses through trade), scaled by absorptive capacity (institutions)
//  - output gap = domestic cycle u (AR(1) with a common world shock) + export-share-weighted output of trading partners
//    relative to what was expected of them (last quarter's, so shocks travel round by round; only home-made exports
//    count, a share of output below one, so they die out) + terms-of-trade effect of the oil price level (hydrocarbon rents vs.
//    energy-import costs); the oil price follows world demand; part of a lasting loss of export markets is never made up
//  - unemployment by Okun's law; labour = working-age pop × participation × (1 − u)
//  - inflation: Phillips curve on the cycle + energy pass-through; expectations anchored to a target in proportion
//    to institutional credibility, otherwise adaptive; surprise inflation erodes real public debt
//  - budget: taxes, civil spending, the army and interest; whatever taxes do not cover is borrowed. Civil spending adjusts
//    toward what the balance the government aims for (Bohn fiscal reaction) leaves room for. Recent changes move demand
//    (multipliers); lasting ones move growth. Sovereign default when interest/revenue is too high
//  - military capital = perpetual inventory of military spending
//  - yearly: sector shares (agriculture, industry, services) relax toward income curves; trade openness recomputed
// Not modelled yet: exchange rates (PPP ratio fixed), multiple goods, resource depletion, monetary policy rates.
import type { Baseline } from '../types';
import type { Params } from '../params';
import type { Rng } from '../rng';
import type { WorldState } from '../state';
import { HELD } from './budget';
import { curveAt, gdpPppPc } from './demography';
import { humanCapital } from './education';
import { exportShare, tradeOpenness, worldGdp, type TradeNet } from './trade';

const DT = 0.25;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** Converts annual growth s.d. to the AR(1) innovation s.d. so year-over-year changes of the cycle match it. */
export const cycleScale = (rho: number) => Math.sqrt((2 * (1 - rho ** 4)) / (1 - rho ** 2));

/** Turns a bell-shaped draw into a lopsided one of mean 0: small gains, rare deep falls. The negative half follows Tukey's h
 *  distribution, the positive half stays normal. Scaled to s.d. 1 before the cut at -8, which leaves 0.72 at h = 0.4. */
function shock(x: number, h: number): number {
  const mean = -h / (1 - h) / Math.sqrt(2 * Math.PI), square = ((1 - 2 * h) ** -1.5 + 1) / 2;
  return Math.max(-8, ((x < 0 ? x * Math.exp((h * x * x) / 2) : x) - mean) / Math.sqrt(square - mean * mean));
}

/** Fiscal changes bite harder in slumps and less in booms (IMF: +60% to −40%). */
export const slumpFactor = (p: Params, gap: number) => clamp(1 - p.fiscal.perGap * gap, 0.6, 1.6);

/** Weight of what farmers are paid in what people spend: most of it in poor countries, little in rich ones (Engel's law). */
export const foodWeight = (y: number) => 0.25 * clamp(0.5 * (y / 2000) ** -0.45, 0.06, 0.6);

/** Output gap from recent changes in taxes and spending. War spending of a country fought over is not a boost. */
function fiscalGap(st: WorldState, p: Params, c: number): number {
  const { f } = st, k = p.fiscal, m = k.spendMultiplier * f.absorb[c] * (1 - Math.min(0.9, f.tradeShare[c] / 200));
  const spend = f.civShare[c] - f.civUsed[c] + (f.warLoad[c] > 0 ? 0 : f.milexShare[c] - f.milUsed[c]);
  return slumpFactor(p, f.gap[c]) * (m * spend - k.taxMultiplier * (f.revShare[c] - f.revUsed[c]));
}

/** Taxes (share of GDP) the government is heading for: its aim, leaning with its place between left and right. */
export const taxPlan = (st: WorldState, p: Params, c: number) => st.f.rev0[c] * (st.f.held[c] & HELD.taxes ? 1 : 1 + p.politics.ideologyFiscal * st.f.ideology[c]);

/** Military spending above the peacetime level that is paid by borrowing. */
const warBorrowing = (st: WorldState, p: Params, c: number) => p.fiscal.warBorrowed * Math.max(0, st.f.milexShare[c] - st.f.milex0[c]);

/** The balance before interest a government aims for (share of GDP), and what it borrows for a war or a crisis (war). */
export function spendingGoal(st: WorldState, p: Params, c: number): { goal: number; war: number } {
  const war = warBorrowing(st, p, c);
  return { goal: st.f.pb0[c] + p.bohn * (st.f.debt[c] / st.f.gdp[c]) - war, war };
}

export function labour(st: WorldState, c: number): number {
  return (st.f.p1[c] * st.f.lfRate[c] + st.f.p2[c] * st.f.oldWork[c]) * (1 - st.f.unemp[c] / 100);
}

/** Old people nobody works for but others: over-65s who do not work, per worker of 15 to 64 or older. */
const elderly = (st: WorldState, c: number) => (st.f.p2[c] * (1 - st.f.oldWork[c])) / (st.f.p1[c] + st.f.p2[c] * st.f.oldWork[c]);

/** ln productivity of c at the same prices everywhere (PPP). A is in market dollars, which make a poor country look several times
 *  further behind than it is, as rents and haircuts are cheap there. */
export const lnReal = (st: WorldState, p: Params, c: number) => Math.log(st.f.A[c]) + (1 - p.alpha) * Math.log(st.f.pppRatio[c]);

/** How productive the best economies are: average ln A of the most productive ones, together a twentieth of the world's
 *  workers. One country's lucky decade does not move the world's knowledge. */
export function frontier(st: WorldState, p: Params): number {
  const { f, n } = st, L = Float64Array.from({ length: n }, (_, c) => labour(st, c)), all = L.reduce((s, x) => s + x, 0);
  let left = p.frontier.workers * all, s = 0, w = 0;
  for (const [c, ln] of Array.from({ length: n }, (_, c) => c).filter((c) => L[c] >= p.frontierMinLabor).map((c) => [c, lnReal(st, p, c)]).sort((a, b) => b[1] - a[1] || a[0] - b[0])) {
    const l = Math.min(left, L[c]); s += l * ln; w += l; left -= l;
    if (left <= 0) break;
  }
  return w > 0 ? s / w : 0;
}
/** People who can find new ideas: workers × schooling², counting for less the further their country is behind. */
function minds(st: WorldState, p: Params, lnAf: number): number {
  const { f } = st; let s = 0;
  for (let c = 0; c < st.n; c++) if (f.A[c] > 0) s += labour(st, c) * (f.eduYears[c] / 13) ** 2 * Math.min(1, Math.exp(2 * (lnReal(st, p, c) - lnAf)));
  return s;
}
/** After the schooling data is in. */
export function initFrontier(st: WorldState, p: Params): void { st.g.lnAf0 = frontier(st, p); st.g.minds0 = minds(st, p, st.g.lnAf0); }

export function initEconomy(st: WorldState, b: Baseline, p: Params): void {
  const { f } = st, atWar = new Set(b.meta.conflict.active.flatMap((w) => (w.kind === 'interstate' ? [...w.a, ...w.b] : [])));
  const sds = b.countries.map((c) => c.fields.growthSd!.v).sort((x, y) => x - y), usualSd = sds[sds.length >> 1] / 100;
  b.countries.forEach((bc, c) => {
    const v = (k: string, dflt?: number) => {
      const o = bc.fields[k];
      if (!o) { if (dflt !== undefined) return dflt; throw new Error(`baseline: ${bc.id} has no ${k}`); }
      return o.v;
    };
    const Y = v('gdp');
    f.gdp[c] = f.gdpPrevQ[c] = f.gdpPrevY[c] = Y;
    f.pppRatio[c] = v('gdpPpp') / Y;
    f.unemp[c] = f.unempStar[c] = v('unemployment');
    f.lfRate[c] = clamp(v('laborForce') / f.p1[c], 0.2, 1.0);
    f.K[c] = p.capitalOutput * Y;
    f.A[c] = Y / (f.K[c] ** p.alpha * labour(st, c) ** (1 - p.alpha));
    f.sStruct[c] = f.sInv[c] = clamp(v('investment') / 100, 0.05, 0.6);
    const own = p.cycleOwn, sd = usualSd * (clamp(v('growthSd') / 100, 0.005, 0.08) / usualSd) ** own.carryOver;
    f.cycleSd[c] = Math.max(own.least * sd, Math.sqrt(Math.max(0, sd * sd - own.other ** 2 - ((v('agriShare') / 100) * bc.earth!.sd) ** 2))) / own.amplify / cycleScale(p.cycleRho);
    f.wgiVoice[c] = v('wgiVoice'); f.wgiStability[c] = v('wgiStability'); f.wgiEffectiveness[c] = v('wgiEffectiveness');
    f.wgiRuleOfLaw[c] = v('wgiRuleOfLaw'); f.wgiCorruption[c] = v('wgiCorruption');
    f.absorb[c] = 1 / (1 + Math.exp(-p.absorbSlope * f.wgiEffectiveness[c]));
    // public finance
    f.debt[c] = (v('govDebt') / 100) * Y;
    f.debtRatio0[c] = f.debt[c] / Y;
    f.revShare[c] = f.revUsed[c] = f.revRef[c] = v('govRevenue') / 100;
    f.milexShare[c] = f.milUsed[c] = v('milexShare', 0) / 100;
    // the peacetime army budget; of countries already in an interstate war, at most what mobilisation starts from
    f.milex0[c] = atWar.has(bc.id) ? Math.min(f.milexShare[c], p.conflict.mobilise.base) : f.milexShare[c];
    // balance before interest; where nobody publishes it, add back interest at the real rate plus inflation
    const pb = bc.fields.govPrimary ? bc.fields.govPrimary.v / 100 : v('govBalance') / 100 + (p.realRate + clamp(v('inflation') / 100, 0, 0.1)) * f.debtRatio0[c];
    // the balance aimed for: mostly the norm of all countries, a little its own habit, once a war is over
    f.pb0[c] = p.budget.norm + p.budget.habit * (pb + warBorrowing(st, p, c) - p.budget.norm - p.bohn * f.debtRatio0[c]);
    f.civShare[c] = f.civUsed[c] = f.civRef[c] = Math.max(0, f.revShare[c] - pb - f.milexShare[c]);
    f.milCap[c] = (f.milexShare[c] * Y) / p.milDepreciation; // steady state of the perpetual inventory
    f.afRate[c] = v('armedForces', 0) / f.p1[c];
    f.inflation[c] = f.piE[c] = v('inflation');
    // energy exposure: hydrocarbon rents (exporters) minus energy import dependence × energy cost share (importers)
    f.rents[c] = (v('oilRents', 0) + v('gasRents', 0) + v('coalRents', 0)) / 100;
    f.oilExp[c] = f.rents[c] - p.oil.energyCostShare * Math.max(0, v('energyImportsShare') / 100);
    f.agriShare[c] = v('agriShare') / 100;
    f.indShare[c] = v('industryShare') / 100;
    f.tradeShare[c] = v('trade');
  });
}

/** Residuals against the income curves (must run after demography init so GDP per capita is defined). */
export function initEconomyResiduals(st: WorldState, b: Baseline): void {
  const cv = b.meta.curves, f = st.f;
  // government effectiveness against ln income across countries (least squares)
  let mx = 0, my = 0, sxy = 0, sxx = 0;
  for (let c = 0; c < st.n; c++) { mx += Math.log(gdpPppPc(st, c)) / st.n; my += f.wgiEffectiveness[c] / st.n; }
  for (let c = 0; c < st.n; c++) { const d = Math.log(gdpPppPc(st, c)) - mx; sxy += d * (f.wgiEffectiveness[c] - my); sxx += d * d; }
  st.g.instB = sxy / sxx; st.g.instA = my - st.g.instB * mx;
  for (let c = 0; c < st.n; c++) {
    f.instResid[c] = f.wgiEffectiveness[c] - st.g.instA - st.g.instB * Math.log(gdpPppPc(st, c));
    f.old0[c] = elderly(st, c); f.oldPrev[c] = f.p2[c] / f.p1[c]; f.workPrev[c] = labour(st, c); f.pop0[c] = f.peoplePrev[c] = f.p0[c] + f.p1[c] + f.p2[c];
  }
  for (let c = 0; c < st.n; c++) {
    const y = gdpPppPc(st, c);
    f.agriResid[c] = f.agriShare[c] - curveAt(cv.agriShare, y) / 100;
    f.indResid[c] = f.indShare[c] - curveAt(cv.industryShare, y) / 100;
    f.invResid[c] = f.sStruct[c] - curveAt(cv.investment, y) / 100;
  }
}

/** Real rate on public debt: base rate plus a premium on debt above the higher of 60% of GDP and the country's
 *  reference ratio (baseline, or post-restructuring level). Baseline high-debt countries thus start at the base rate. */
export function interestRate(p: Params, debtRatio: number, refRatio: number): number {
  return p.realRate + p.riskPremium * Math.max(0, debtRatio - Math.max(0.6, refRatio));
}

/** Interest on the debt as a share of what the state takes in. */
export const interestBurden = (st: WorldState, p: Params, c: number) => { const d = st.f.debt[c] / st.f.gdp[c]; return (interestRate(p, d, st.f.debtRatio0[c]) * d) / st.f.revShare[c]; };

/** A government stops paying its debts: part of them is written off, output falls and lenders stay away for years. */
export function stopPaying(st: WorldState, p: Params, c: number, burden = interestBurden(st, p, c)): void {
  const { f } = st, D = p.default, Y = f.gdp[c], d = f.debt[c] / Y;
  st.events.push({ d: st.day, k: 'sovereign_default', c, v: d, x: { debtRatio: d, burden } });
  f.debt[c] = Math.min(f.debt[c] * (1 - D.haircut), D.bearable * Y); // a hopeless debt is written off further
  f.shutOut[c] = D.shutOut;
  f.debtRatio0[c] = f.debt[c] / Y; // new reference: premium and fiscal reaction re-anchor after restructuring
  f.cycle[c] -= D.outputLoss;
}

export function economyQuarterly(st: WorldState, p: Params, rng: Rng, oilRng: Rng, trade: TradeNet): void {
  const { f, n } = st;
  // output relative to what was expected of each country (last quarter's), and of the world
  // shortcut: capital and people lost in wars are not in it (only war's productivity loss is); add them if war economies matter more
  const W = worldGdp(f.gdp), dev = Float64Array.from({ length: n }, (_, c) => clamp(Math.log(f.A[c]) + f.gap[c] - f.trend[c], -0.7, 0.7));
  let demand = 0;
  for (let c = 0; c < n; c++) demand += (f.gdp[c] / W) * dev[c];
  // world oil price: a mean-reverting log deviation from baseline plus the pull of world demand
  const oilPrev = st.g.oilLn;
  st.g.oilLn = p.oil.rho * (oilPrev - p.oil.demand * st.g.demand) + p.oil.demand * demand + p.oil.sd * oilRng.normal();
  st.g.demand = demand;
  st.g.oilDln = st.g.oilLn - oilPrev;

  // new ideas come from people, and get harder to find the more is known (Jones 1995, Bloom et al. 2020)
  const lnAf = frontier(st, p), F = p.frontier, rhoW = Math.exp(-DT / F.waveYears);
  st.g.wave = rhoW * st.g.wave + F.wave * Math.sqrt(1 - rhoW * rhoW) * oilRng.normal();
  const newIdeas = Math.min(F.most, p.frontierGrowth * (minds(st, p, lnAf) / st.g.minds0) * Math.exp(-F.harder * (lnAf - st.g.lnAf0) + st.g.wave));
  // foreign demand: export-share-weighted output of partners relative to what was expected of them
  const spill = Float64Array.from({ length: n }, (_, c) => {
    let s = 0, x = 0;
    for (let k = 0; k < trade.partners[c].length; k++) { const e = exportShare(trade, f.gdp, W, c, k); x += e; s += e * dev[trade.partners[c][k]]; }
    return p.trade.spillover * s / (1 + x); // only the home-made part of exports counts
  });
  // 1. TFP catch-up target: mix of world frontier and import-weighted TFP of trading partners (all read before any update)
  const growthA = new Float64Array(n), real = Float64Array.from({ length: n }, (_, c) => lnReal(st, p, c));
  for (let c = 0; c < n; c++) {
    const ps = trade.partners[c], lnA = real[c];
    let impW = 0, impLnA = 0;
    for (let k = 0; k < ps.length; k++) { const w = trade.a[ps[k]] * f.gdp[ps[k]] * trade.dist[c][k] * trade.mult[c][k]; impW += w; impLnA += w * real[ps[k]]; } // w ∝ imports of c from j
    const partnerGap = impW > 0 ? impLnA / impW - lnA : 0;
    // whoever is ahead of the rest has less to copy and more to lose: luck does not add up forever
    const gap = Math.max(Math.min(0, lnAf - lnA), p.trade.frontierWeight * (lnAf - lnA) + (1 - p.trade.frontierWeight) * partnerGap);
    growthA[c] = newIdeas + p.catchUp * f.absorb[c] * gap
      - p.fiscal.taxDrag * (f.revShare[c] - f.revRef[c]) + p.fiscal.civilGain * (f.civShare[c] - f.civRef[c]) + p.trade.scarring * spill[c];
  }
  // persistent growth regimes: AR(1) deviation of TFP growth (one draw per country per quarter, in index order)
  const rhoG = Math.exp(-DT / p.growthRegime.years), sdG = p.growthRegime.sd * Math.sqrt(1 - rhoG * rhoG);
  for (let c = 0; c < n; c++) { f.tfpDrift[c] = rhoG * f.tfpDrift[c] + sdG * rng.normal(); growthA[c] += f.tfpDrift[c]; }
  // 2. domestic cycles; one world shock per quarter is shared by all countries (synchronised downturns can emerge).
  //    Draws happen for every country in index order, so the random sequence never depends on state.
  const world = shock(rng.normal(), p.shockTail), wg = Math.sqrt(p.globalShockShare), wi = Math.sqrt(1 - p.globalShockShare);
  for (let c = 0; c < n; c++) f.cycle[c] = p.cycleRho * f.cycle[c] + f.cycleSd[c] * (wg * world + wi * shock(rng.normal(), p.shockTail));
  // 3. output gaps: own cycle + foreign demand + oil terms of trade + fiscal impulse
  const gapNew = Float64Array.from({ length: n }, (_, c) => f.cycle[c] + spill[c] + p.oil.incomeEffect * f.oilExp[c] * st.g.oilLn + fiscalGap(st, p, c)
    // a bad harvest is lost output where many farm (crops are about half of what farmers earn, and dearer when scarce); dear food is good for those who sell it and bad for those who buy
    + clamp(0.35 * f.agriShare[c] * (f.harvest[c] - 1) + 0.3 * f.foodBill[c] * (1 - Math.exp(-st.g.foodPrice)), -0.15, 0.1));
  const adapt = 1 - Math.exp(-DT / p.fiscal.adaptYears), adjust = 1 - Math.exp(-DT / p.fiscal.adjustYears), settle = 1 - Math.exp(-DT / p.fiscal.growthYears), learn = 1 - Math.exp(-DT / p.trade.trendYears);
  for (let c = 0; c < n; c++) {
    f.A[c] *= Math.exp(growthA[c] * DT);
    f.gap[c] = gapNew[c];
    // physical bounds: unemployment cannot reach 100%; 60% exceeds any recorded national rate
    f.unemp[c] = Math.min(60, Math.max(0.5, f.unempStar[c] - p.okun * f.gap[c] * 100));
    const Yprev = f.gdp[c];
    const Y = f.A[c] * f.K[c] ** p.alpha * (humanCapital(st, p, c) * labour(st, c)) ** (1 - p.alpha) * Math.exp(f.gap[c]);
    f.gdpPrevQ[c] = Yprev;
    f.gdp[c] = Y;
    f.trend[c] += (growthA[c] - p.trade.usualLoss) * DT; // normal growth is expected at once, jumps only with time
    f.trend[c] += (Math.log(f.A[c]) + f.gap[c] - f.trend[c]) * learn;
    f.negQ[c] = Y < Yprev ? f.negQ[c] + 1 : 0;
    f.sInv[c] = clamp(f.sStruct[c] + p.investCyclical * f.gap[c], 0.05, 0.6);
    f.K[c] += (f.sInv[c] * Y - p.delta * f.K[c]) * DT;
    // inflation (annual %): expectations + Phillips curve + energy pass-through (annualised quarterly log change)
    const piQ = f.piE[c] + p.inflation.phillips * 100 * f.gap[c] + p.oil.cpiWeight * st.g.oilDln * 400 + 100 * foodWeight(gdpPppPc(st, c)) * st.g.foodDln;
    const surprise = piQ - f.piE[c];
    f.inflation[c] += (piQ - f.inflation[c]) * 0.25; // smoothed to approximate a year-on-year rate
    const cred = f.absorb[c];
    f.piE[c] += DT * (cred * p.inflation.anchorSpeed * (p.inflation.target - f.piE[c]) + (1 - cred) * p.inflation.adaptSpeed * (piQ - f.piE[c]));
    // budget identity: Δdebt = (civil + military spending − revenue) + interest; unexpected inflation erodes real debt
    const d = f.debt[c] / Y;
    f.revRef[c] += (f.revShare[c] - f.revRef[c]) * settle; f.civRef[c] += (f.civShare[c] - f.civRef[c]) * settle;
    f.revUsed[c] += (f.revShare[c] - f.revUsed[c]) * adapt; f.civUsed[c] += (f.civShare[c] - f.civUsed[c]) * adapt; f.milUsed[c] += (f.milexShare[c] - f.milUsed[c]) * adapt;
    const interest = interestRate(p, d, f.debtRatio0[c]) * f.debt[c], D = p.default, shut = f.shutOut[c] > 0;
    // how far the balance is from the one the government aims for, once its tax plans are carried out. After a default
    // nobody lends to it for years: it has to live within its means, and soon
    const { goal } = spendingGoal(st, p, c), speed = shut ? 1 - Math.exp(-DT / D.adjustYears) : adjust;
    const short = (shut ? Math.max(goal, interest / Y) : goal) - (taxPlan(st, p, c) - f.milexShare[c] - f.civShare[c] - f.elder[c]);
    f.shutOut[c] = Math.max(0, f.shutOut[c] - DT);
    // what an order fixed stays; the rest has to make up for it. Nobody can order money that lenders refuse
    const byTaxes = f.held[c] & HELD.taxes ? 0 : p.budget.byTaxes, told = f.held[c] & HELD.spending && !(shut && short > 0);
    if (byTaxes) f.rev0[c] = Math.max(0.02, Math.min(Math.max(p.fiscal.mostTaxes, f.rev0[c]), f.rev0[c] + byTaxes * speed * short));
    f.civShare[c] = Math.max(p.fiscal.floor * f.civRef[c], told ? f.civShare[c] + (f.civGoal[c] - f.civShare[c]) * adjust : f.civShare[c] - (1 - byTaxes) * speed * short);
    // shortcut: gross debt floors at 0; surpluses beyond that are not tracked as sovereign assets.
    // In a slump output falls but what was promised is still paid, so the same spending is a larger share of it.
    const primary = (f.civShare[c] + f.elder[c]) * (1 - f.gap[c]) + f.milexShare[c] - f.revShare[c] + (shut ? 0 : p.budget.offBudget);
    f.debt[c] = Math.max(0, f.debt[c] * Math.exp((-surprise / 100) * DT) + (primary * Y + interest) * DT);
    // Sovereign default: when interest absorbs more revenue than the state can spare, debt is restructured with a haircut
    // and output falls.
    const burden = interest / (f.revShare[c] * Y);
    if (!shut && burden > D.burden + D.effective * f.absorb[c]) stopPaying(st, p, c, burden);
    f.milCap[c] += (f.milexShare[c] * Y - p.milDepreciation * f.milCap[c]) * DT;
  }
}

/** Yearly structural update: sector shares and structural investment relax toward income curves. */
export function economyYearly(st: WorldState, b: Baseline, p: Params, trade: TradeNet): void {
  const cv = b.meta.curves, f = st.f, W = worldGdp(f.gdp);
  const relax = 1 - Math.exp(-1 / p.transitionYears), decay = Math.exp(-1 / p.residualYears);
  for (let c = 0; c < st.n; c++) {
    f.agriResid[c] *= decay; f.indResid[c] *= decay; f.invResid[c] *= decay;
    const y = gdpPppPc(st, c);
    f.agriShare[c] += (clamp(curveAt(cv.agriShare, y) / 100 + f.agriResid[c], 0.002, 0.8) - f.agriShare[c]) * relax;
    f.indShare[c] += (clamp(curveAt(cv.industryShare, y) / 100 + f.indResid[c], 0.05, 0.85) - f.indShare[c]) * relax;
    f.sStruct[c] += (clamp(curveAt(cv.investment, y) / 100 + f.invResid[c], 0.05, 0.6) - f.sStruct[c]) * relax;
    f.tradeShare[c] = tradeOpenness(trade, f.gdp, c, W);
    // ageing: pensions and care for more old people per worker than at the start, as far as the state looks after them at all.
    // Governments make people work longer and cut what each gets; both hurt them at the polls (politics.ts)
    const G = p.ageing, ratio = elderly(st, c), more = Math.max(0, ratio - f.old0[c]), covered = clamp((y / 25000) ** 0.7, 0.1, 1);
    f.oldWork[c] += (Math.min(G.work, G.workPer * more) - f.oldWork[c]) * 0.1;
    f.elder[c] += (G.cost * covered * more - f.elder[c]) * 0.3;
    f.elderCut[c] = G.cut * covered * more;
    f.elderUsed[c] += (f.elderCut[c] - f.elderUsed[c]) * 0.1;
    // the same fields for more farmers: each has less (diminishing returns), which the next generation's growth has to make up for
    const people = f.p0[c] + f.p1[c] + f.p2[c];
    f.A[c] *= Math.exp(-p.crowding * f.agriShare[c] * clamp(Math.log(people / f.peoplePrev[c]), -0.05, 0.05)); f.peoplePrev[c] = people;
    if (y < p.subsistence) f.A[c] *= 1.08; // below this people barter and grow their own: an economy does not vanish while they live
    // older workforces adopt and start less
    const old = f.p2[c] / f.p1[c], work = labour(st, c);
    f.A[c] *= Math.exp(-G.slower * clamp(Math.log(old / f.oldPrev[c]), -0.05, 0.05)); f.oldPrev[c] = old;
    // where workers vanish, houses, shops and factories stand empty and fall apart
    const gone = Math.max(0, 1 - work / f.workPrev[c]); f.workPrev[c] = work;
    f.K[c] *= 1 - p.stranded * gone;
    // institutions: slowly toward what is usual at the country's income, undone by war and disorder
    const I = p.institutions, was = f.wgiEffectiveness[c];
    f.instResid[c] *= Math.exp(-1 / I.residualYears);
    const usual = st.g.instA + st.g.instB * Math.log(y) + f.instResid[c] - I.war * f.warLoad[c] - I.unrest * Math.max(0, f.unrest[c] - 0.4);
    f.wgiEffectiveness[c] = clamp(was + (usual - was) / I.years, -2.5, 2.5);
    f.absorb[c] = 1 / (1 + Math.exp(-p.absorbSlope * f.wgiEffectiveness[c]));
    // a state that works better is also more trusted and calmer
    const step = I.stability * (f.wgiEffectiveness[c] - was), lg = (x: number) => Math.log(x / (1 - x)), lo = (z: number) => 1 / (1 + Math.exp(-z));
    f.legit0[c] = clamp(lo(lg(clamp(f.legit0[c], 0.02, 0.98)) + step), 0.02, 0.98); f.unrest0[c] = clamp(lo(lg(clamp(f.unrest0[c], 0.02, 0.98)) - step), 0.02, 0.98);
  }
}
