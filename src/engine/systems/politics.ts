// Domestic politics (quarterly). Per country:
//   demo        V-Dem electoral democracy index (0-1); regime = Regimes of the World category
//               0 closed autocracy, 1 electoral autocracy, 2 electoral democracy, 3 liberal democracy
//   approval    government approval (0-1): economic voting (growth surprise, misery index), spending cuts and tax
//               rises, and tenure fatigue
//   legit       regime legitimacy (0-1): initialised from WGI political stability, moves with remembered
//               performance (long average of approval) and democratic change
//   unrest      (0-1): initialised from WGI political stability; moves with misery, low approval, lost legitimacy,
//               religious polarisation, the youth bulge and war on the territory, each relative to the country's own baseline
//   ideology    governing orientation, −1 left … +1 right (no open data: drawn at start); shifts government size
// Events (each records the values that produced it):
//   elections   on a fixed term in electoral regimes; incumbent survival = logistic(approval, regime openness, terms)
//   coups       hazard ∝ exp(autocracy, unrest, coup memory, recession, low legitimacy), with the constant set so the
//               world total at baseline matches the observed rate; success with probability falling in legitimacy
//   protests    when unrest first exceeds a threshold
//   uprisings   hazard while unrest is high, scaled by low legitimacy and religious polarisation; outcome is a
//               democratic revolution, an autocratic overthrow or (in democracies) the fall of the government
//   regime      categories follow the democracy index with hysteresis (democratisation / autocratisation events)
// Democracy  - diffuses slowly toward the average of trading partners and neighbours (Gleditsch & Ward 2006);
//            - rises and falls in waves shared by the world (Huntington 1991; V-Dem since 1900), with no lasting direction;
//            - does not follow schooling or income: within a country over time neither has brought more of it (Acemoglu et al. 2005, 2008;
//              since 1995 schooling rose everywhere and the world's average stood still);
//            - hardly moves any more once it is consolidated.
import type { Baseline } from '../types';
import { parseDate } from '../calendar';
import { newLeader } from './leaders';
import type { Params } from '../params';
import type { Rng } from '../rng';
import type { WorldState, SimEvent } from '../state';
import { cohortIndex, totalPop } from '../state';
import { gdpPppPc } from './demography';
import { foodWeight, slumpFactor, taxPlan } from './economy';
import { holdElection, seizePower } from './parties';
import type { TradeNet } from './trade';

const DT = 0.25;
const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const logistic = (x: number) => 1 / (1 + Math.exp(-x));
const logit = (p: number) => Math.log(clamp(p, 1e-4, 1 - 1e-4) / (1 - clamp(p, 1e-4, 1 - 1e-4)));

/** Misery index with inflation compressed (logarithmic above 10%) so hyperinflation does not swamp everything. */
export const misery = (st: WorldState, c: number) => st.f.unemp[c] + 10 * Math.log(1 + Math.max(0, st.f.inflation[c]) / 10);

/** Share of 15-24 year-olds among 15-64 year-olds (youth bulge, Urdal 2006). */
export function youthShare(st: WorldState, c: number): number {
  let y = 0, a = 0;
  for (const sex of [0, 1]) {
    const o = cohortIndex(c, sex);
    for (let x = 15; x < 65; x++) { a += st.cohorts[o + x]; if (x < 25) y += st.cohorts[o + x]; }
  }
  return a > 0 ? y / a : 0;
}

function coupLogHazard(st: WorldState, p: Params, c: number): number {
  const f = st.f, k = p.politics.coup;
  return k.autocracy * (1 - f.demo[c]) + k.unrest * f.unrest[c] + k.memory * f.coupMem[c]
    + k.recession * (f.growthEma[c] < 0 ? 1 : 0) - k.legitimacy * f.legit[c] - k.income * Math.log(gdpPppPc(st, c) / 10000);
}

export function initPolitics(st: WorldState, b: Baseline, p: Params, rng: Rng): void {
  const f = st.f, P = p.politics;
  b.countries.forEach((bc, c) => {
    const v = (k: string) => bc.fields[k]!.v;
    f.demo[c] = f.demo0[c] = v('vdemEdi');
    f.regime[c] = Math.round(v('regimeRow'));
    f.approval[c] = 0.5;
    f.govYears[c] = bc.leader?.since ? (st.day - parseDate(bc.leader.since)) / 365.25 : 0;
    f.legit[c] = f.legit0[c] = f.perf[c] = logistic(0.3 + 1.2 * f.wgiStability[c]);
    f.unrest[c] = f.unrest0[c] = logistic(-1.5 - 1.2 * f.wgiStability[c]);
    f.misery0[c] = misery(st, c);
    f.youth0[c] = youthShare(st, c);
    f.polar0[c] = f.relPolar[c];
    f.rev0[c] = f.revShare[c];
    f.eroded[c] = 0;
    f.growthEma[c] = f.growthLong[c] = NaN; // set from the first quarter's growth
    // no open dataset of governing-party orientation for all countries: drawn, and labelled as such in the UI
    f.ideology[c] = (rng.next() * 2 - 1) * 0.6;
    // the real calendar; without one a random date; -1: no elections
    const el = bc.elections, drawn = Math.floor(rng.next() * P.termYears * 365.25);
    f.termYears[c] = el?.term ?? P.termYears;
    f.nextElection[c] = f.regime[c] < 1 ? -1 : el?.next ? parseDate(el.next) : st.day + (el ? 0 : drawn);
  });
  st.g.demoTide = b.meta.baseRates.demoTide;
  // coup hazard constant: solve c so the world's expected attempts per year at baseline equal the observed rate
  const z = Array.from({ length: st.n }, (_, c) => coupLogHazard(st, p, c));
  let lo = -40, hi = 10;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2, tot = z.reduce((s, zc) => s + P.coup.maxPerYear * logistic(zc + mid), 0);
    if (tot > P.coup.attemptsPerYear) hi = mid; else lo = mid;
  }
  st.g.coupBase = (lo + hi) / 2;
}

/** Annual coup-attempt hazard: saturating in the risk score, so coup traps stay bounded (max = coup.maxPerYear). */
export const coupHazard = (st: WorldState, p: Params, c: number) => p.politics.coup.maxPerYear * logistic(coupLogHazard(st, p, c) + st.g.coupBase);

function emit(st: WorldState, e: Omit<SimEvent, 'd'>) { st.events.push({ d: st.day, ...e }); }

/** New government: ideology swings away from the predecessor (plus noise), honeymoon approval, tenure reset. */
function changeGovernment(st: WorldState, p: Params, c: number, noise: number, approval: number) {
  const f = st.f;
  f.ideology[c] = clamp(-0.5 * f.ideology[c] + 0.35 * noise, -1, 1);
  f.approval[c] = approval;
  f.govYears[c] = f.govTerms[c] = f.eroded[c] = 0;
  newLeader(st, p, c);
}

export function politicsQuarterly(st: WorldState, p: Params, rng: Rng, trade: TradeNet): void {
  const f = st.f, P = p.politics, n = st.n;
  const ra = 1 - Math.exp(-DT / P.approvalYears), rl = 1 - Math.exp(-DT / P.legitYears), ru = 1 - Math.exp(-DT / P.unrestYears);
  const rp = 1 - Math.exp(-DT / P.perfYears), rr = 1 - Math.exp(-DT / P.policyYears), memDecay = Math.exp(-DT / P.coup.memoryYears);
  const invaded = new Set(st.wars.filter((w) => w.kind === 'interstate').map((w) => w.loc));
  // diffusion target read before any update (order independence)
  const nbr = new Float64Array(n);
  for (let c = 0; c < n; c++) {
    const ps = trade.partners[c];
    let s = 0;
    for (let k = 0; k < ps.length; k++) s += f.demo[ps[k]];
    nbr[c] = ps.length ? s / ps.length : f.demo[c];
  }
  const T = P.tide, rt = Math.exp(-DT / T.years);
  st.g.demoTide = rt * st.g.demoTide + T.sd * Math.sqrt(1 - rt * rt) * rng.normal();
  for (let c = 0; c < n; c++) {
    // every country draws the same random numbers each quarter whatever happens, so one country's events never
    // shift another country's draws (keeps branches comparable)
    const uA = rng.normal(), uU = rng.normal(), uD = rng.normal(), uGov = rng.normal();
    const uCoup = rng.next(), uCoupOk = rng.next(), uUp = rng.next(), uUpKind = rng.next(), uElec = rng.next();
    const uEp = rng.next(), uEpSize = rng.normal();

    const gq = (f.gdp[c] / f.gdpPrevQ[c]) ** 4 - 1;
    if (Number.isNaN(f.growthEma[c])) f.growthEma[c] = f.growthLong[c] = gq;
    f.growthEma[c] += (gq - f.growthEma[c]) * (1 - Math.exp(-DT / 1));
    f.growthLong[c] += (gq - f.growthLong[c]) * (1 - Math.exp(-DT / 8));
    const mis = misery(st, c);

    // approval: economic voting + tenure fatigue + news shocks
    const cut = f.civUsed[c] - f.civShare[c], slump = slumpFactor(p, f.gap[c]);
    // people compare with the best they have known, and do not forgive hunger or mass death
    const lnY = Math.log(f.gdp[c] / totalPop(st, c));
    if (!f.best[c]) f.best[c] = lnY;
    f.best[c] = Math.max(lnY, f.best[c] - P.forget * DT);
    const fallen = Math.min(1, f.best[c] - lnY), pain = P.pain.hunger * f.hunger[c] + P.pain.grief * Math.min(0.1, f.grief[c]) + P.pain.fallen * fallen + P.pain.pensions * (f.elderCut[c] - f.elderUsed[c]);
    f.grief[c] *= Math.exp(-DT / p.earth.griefYears);
    const aTarget = clamp(0.5 - pain + clamp(P.voteGrowth * (f.growthEma[c] - f.growthLong[c]), -0.3, 0.15) - P.voteMisery * (mis - f.misery0[c])
      - (cut > 0 ? P.voteCuts * slump : P.voteSpending) * cut - P.voteTaxes * slump * (f.revShare[c] - f.revUsed[c]) - P.fatigue * Math.max(0, f.govYears[c] - 2), 0.05, 0.95);
    f.approval[c] = clamp(f.approval[c] + (aTarget - f.approval[c]) * ra + P.approvalNoise * uA, 0.02, 0.98);

    // legitimacy: remembered performance and democratic change, anchored at the baseline level
    f.perf[c] += (f.approval[c] - f.perf[c]) * rp;
    const lTarget = clamp(f.legit0[c] + 0.6 * (f.perf[c] - 0.5) + 0.3 * (f.demo[c] - f.demo0[c]) - 0.5 * pain, 0.02, 0.98);
    f.legit[c] += (lTarget - f.legit[c]) * rl;

    // unrest, relative to the country's own baseline
    const u = P.unrestW;
    const uLogit = logit(f.unrest0[c]) + u.cuts * Math.max(0, cut) + u.misery * (mis - f.misery0[c]) + u.approval * (0.5 - f.approval[c]) + u.poverty * (f.poverty[c] - f.poverty0[c])
      + u.legitimacy * (f.legit0[c] - f.legit[c]) + u.polarisation * (f.relPolar[c] - f.polar0[c]) + u.youth * (youthShare(st, c) - f.youth0[c])
      + u.pain * pain + u.food * foodWeight(gdpPppPc(st, c)) * Math.max(0, st.g.foodPrice)
      + p.conflict.damage.unrest * (f.warLoad[c] - f.warLoad0[c]); // fighting on the territory, relative to the start
    const prevUnrest = f.unrest[c];
    f.unrest[c] = clamp(f.unrest[c] + (logistic(uLogit) - f.unrest[c]) * ru + P.unrestNoise * uU, 0.01, 0.99);
    // instability costs output (Aisen & Veiga 2013): unrest above baseline lowers the domestic cycle
    f.cycle[c] -= P.instabilityCost * Math.max(0, f.unrest[c] - f.unrest0[c]) * DT;

    // fiscal orientation of the government drifts government size
    f.revShare[c] += (taxPlan(st, p, c) - f.revShare[c]) * rr;

    // democracy: diffusion from partners, small drift, and occasional episodes of regime change (contested
    // elections, executive aggrandisement, crackdowns, openings): V-Dem yearly changes are fat-tailed
    const loose = Math.min(1, (1 - f.demo[c]) / P.consolidated); // established democracies hardly move
    // a regime that loses its legitimacy gives way to its opposite: a democracy erodes, an autocracy opens
    let dDemo = DT * loose * (P.diffusion * (nbr[c] - f.demo[c]) + st.g.demoTide) + P.demoNoise * Math.sqrt(DT) * uD;
    if (uEp < P.episode.perYear * DT) dDemo += loose * (P.episode.size * uEpSize + P.episode.legitimacy * (f.legit[c] - f.legit0[c]) * (2 * f.demo[c] - 1));
    // institutional persistence: regimes drift back toward their long-run institutional level after shocks
    dDemo += DT * P.persistence * (f.demo0[c] - f.demo[c]);
    f.demo0[c] += (f.demo[c] - f.demo0[c]) * (1 - Math.exp(-DT / P.newNormal)); // what has lasted a generation is the new normal
    // executive aggrandisement: popular incumbents in weakly institutionalised electoral regimes erode constraints
    if (f.regime[c] >= 1 && f.demo[c] < 0.75) {
      const taken = DT * P.aggrandisement * Math.max(0, f.approval[c] - 0.5) * (0.75 - f.demo[c]) * Math.min(f.govYears[c], 8);
      dDemo -= taken; f.eroded[c] += taken;
    }
    f.demo[c] = clamp(f.demo[c] + dDemo, 0.005, 0.95);

    f.govYears[c] += DT;
    f.coupMem[c] *= memDecay;
    const x = () => ({ approval: f.approval[c], legit: f.legit[c], unrest: f.unrest[c], demo: f.demo[c], polar: f.relPolar[c], misery: mis, growth: f.growthEma[c] });

    // elections; put off while a foreign army fights a large war in the country (Britain 1940-45, Ukraine since 2024)
    if (f.regime[c] >= 1 && f.nextElection[c] >= 0 && st.day >= f.nextElection[c] && !(f.warLoad[c] > P.election.putOff && invaded.has(c))) {
      while (f.nextElection[c] <= st.day) f.nextElection[c] += Math.round(f.termYears[c] * 365.25);
      const pWin = logistic(P.election.approval * (f.approval[c] - 0.5) + P.election.autocracy * (1 - f.demo[c]) - P.election.terms * f.govTerms[c]);
      if (uElec < pWin) { f.govTerms[c] += 1; const res = holdElection(st, c, true, uElec); emit(st, { k: 'election_won', c, v: pWin, x: { ...x(), ...res } }); }
      else {
        const before = f.ideology[c], taken = f.eroded[c];
        changeGovernment(st, p, c, uGov, 0.6);
        const res = holdElection(st, c, false, uElec); // the parties decide who governs and the new orientation
        emit(st, { k: 'election_lost', c, v: pWin, x: { ...x(), ideology: before, ...res } });
        // turnover restores part of what the outgoing government took ("U-turns", Nord et al. 2024), and no more than that
        f.demo[c] = Math.min(0.95, f.demo[c] + P.uTurn * taken);
      }
    }

    // coups
    const hCoup = coupHazard(st, p, c);
    if (uCoup < 1 - Math.exp(-hCoup * DT)) {
      const pSuccess = clamp(P.coup.success + 0.5 * (0.5 - f.legit[c]), 0.15, 0.85);
      const ev = { ...x(), hazard: hCoup, pSuccess };
      if (uCoupOk < pSuccess) {
        emit(st, { k: 'coup', c, x: ev });
        f.regime[c] = 0; f.demo[c] *= P.coup.demoFactor; f.legit[c] = Math.min(f.legit[c], 0.35); f.coupMem[c] += 1;
        f.unrest[c] = clamp(f.unrest[c] + 0.1); f.cycle[c] -= P.coup.outputLoss; f.nextElection[c] = -1;
        changeGovernment(st, p, c, uGov, 0.45); seizePower(st, c, true);
      } else {
        emit(st, { k: 'coup_failed', c, x: ev });
        f.coupMem[c] += 0.5; f.unrest[c] = clamp(f.unrest[c] + 0.05);
      }
    }

    // mass protests and uprisings
    if (prevUnrest < P.protestThreshold && f.unrest[c] >= P.protestThreshold) emit(st, { k: 'protests', c, v: f.unrest[c], x: x() });
    if (f.unrest[c] > 0.5) {
      const hUp = P.uprising.rate * ((f.unrest[c] - 0.5) / 0.5) * (1.5 - f.legit[c]) * Math.exp(P.uprising.polarisation * (f.relPolar[c] - 0.5));
      if (uUp < 1 - Math.exp(-hUp * DT)) {
        const ev = { ...x(), hazard: hUp };
        if (f.regime[c] >= 2) {
          emit(st, { k: 'government_collapse', c, x: ev });
          f.nextElection[c] = st.day + 180; // early elections
          changeGovernment(st, p, c, uGov, 0.55);
        } else if (uUpKind < P.uprising.democraticShare + 0.4 * f.demo[c]) {
          emit(st, { k: 'revolution', c, x: ev });
          f.regime[c] = 2; f.demo[c] = Math.max(f.demo[c], 0.55); f.nextElection[c] = st.day + 365;
          changeGovernment(st, p, c, uGov, 0.65);
        } else {
          emit(st, { k: 'regime_overthrown', c, x: ev });
          f.regime[c] = Math.min(f.regime[c], 1);
          changeGovernment(st, p, c, uGov, 0.5); seizePower(st, c, false);
        }
        f.unrest[c] = 0.4; f.legit[c] = 0.4; f.cycle[c] -= P.uprising.outputLoss;
      }
    }

    // regime categories follow the democracy index, with hysteresis
    const d = f.demo[c], r = f.regime[c];
    if (r <= 1 && d > P.thresholds.democratise) {
      f.regime[c] = 2; if (f.nextElection[c] < 0) f.nextElection[c] = st.day + 365;
      emit(st, { k: 'democratization', c, v: d, x: x() });
    } else if (r >= 2 && d < P.thresholds.autocratise) {
      f.regime[c] = 1; emit(st, { k: 'autocratization', c, v: d, x: x() });
    } else if (r === 2 && d > P.thresholds.liberal) f.regime[c] = 3;
    else if (r === 3 && d < P.thresholds.liberal - 0.07) f.regime[c] = 2;
    else if (r === 0 && d > P.thresholds.electoral) { f.regime[c] = 1; f.nextElection[c] = st.day + 365; emit(st, { k: 'elections_restored', c, v: d, x: x() }); }
  }
}
