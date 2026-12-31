// How countries end, fail and merge. A state is not immortal: since 1945 South Vietnam was conquered, Germany, Yemen, Tanzania
// and Sikkim were united with a neighbour, Somalia had no government for 21 years, and Nauru or Tuvalu may empty.
//
// Failure     where the government is hated, weak and at war the state can stop working (yearly logit, constant solved so that the first
//             year's expected number is failed.perYear). Taxes, army and output collapse, regions with a people of their own can break
//             away; order returns with the years, sooner once the shooting stops.
// Union       a country joins a bigger one it trusts, that is close, similar and richer; more likely when it empties or is tiny
//             (constant solved the same way). The people, land, output and debts move; its nation stays as a group that may want out.
// Emptying    a country with a few hundred people left cannot run itself and is taken in by the one it is closest to.
// Conquest    decided in conflict.ts when an army has overrun a whole country; carried out here.
//
// The index of a country that ended stays (events and history point to it): `into` names who took it in (index + 1, 0: it exists).
// What is left of it in the arrays is a billionth of its people, so no formula divides by zero; it decides nothing and makes no news.
// Not modelled: governments in exile, restoration by the great powers (Kuwait 1991), protectorates.
import type { Baseline } from '../types';
import type { Params } from '../params';
import type { Rng } from '../rng';
import type { SimEvent, WorldState } from '../state';
import { alive, totalPop } from '../state';
import { gdpPppPc } from './demography';
import { rebelGroup, rescaleGroups } from './ethnic';
import { religionIndices } from './religion';
import { dropDead, pairOf, type PairNet } from './diplomacy';
import { provincesOf, solveOffset, transferTerritory, type ConflictNet, type EndRequest, type SecessionRequest } from './conflict';

const logistic = (x: number) => 1 / (1 + Math.exp(-x)), clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const emit = (st: WorldState, e: Omit<SimEvent, 'd'>) => { st.events.push({ d: st.day, ...e }); };
const LEFT = 1e-9; // share of a country that ended which stays in the arrays

/** Countries whose people largely speak one language and have been, or speak of being, one nation: nearly every union since 1945 was
 *  between such. After '>': the power that already looks after small islands. Curated; how strongly people feel it today is not known. */
const KIN = ['CHE LIE', 'KOR PRK', 'CHN TWN', 'ROU MDA', 'ALB XKX', 'TUR CYN', 'TUR AZE', 'GRC CYP', 'SRB MNE', 'CZE SVK', 'BLR RUS', 'ITA SMR VAT', 'FRA MCO', 'ESP AND', 'BEL NLD LUX', 'SAU ARE QAT BHR KWT OMN', 'SYR LBN',
  'JOR PSE', 'RWA BDI', 'SEN GMB', 'ZAF LSO SWZ', 'SOM SOL', 'GTM SLV HND NIC', 'ATG DMA GRD KNA LCA VCT BRB', 'NLD SUR', 'GBR IRL', 'IDN TLS', 'COD COG', 'AUS>TUV NRU KIR SLB', 'NZL>WSM TON', 'USA>PLW FSM MHL', 'IND>MDV BTN', 'FRA>COM', 'PRT>STP CPV'];
const kin = (c: string, to: string) => KIN.some((l) => l.includes(c) && (l.includes('>') ? l.startsWith(to) : l.includes(to)));

/** Log-odds that the state of c stops working within a year. */
const failing = (st: WorldState, p: Params, c: number) => {
  const f = st.f, F = p.states.failed;
  return F.legit * (0.5 - f.legit[c]) + F.war * f.warLoad[c] - F.works * f.wgiEffectiveness[c] - F.income * Math.log(gdpPppPc(st, c) / 5000) + F.unrest * (f.unrest[c] - 0.3) + F.hunger * f.hunger[c];
};

/** The country c would join, and the log-odds that it does within a year. */
function suitor(st: WorldState, p: Params, net: ConflictNet, pn: PairNet, c: number): { to: number; z: number } {
  const f = st.f, U = p.states.union, n = st.n, R = st.nRel, P = totalPop(st, c);
  if (f.pop0[c] < 1000) return { to: -1, z: -Infinity }; // the Vatican is not a people
  const empty = Math.log(Math.max(1, f.popPeak[c] / P));
  let to = -1, z = -Infinity;
  for (const q of pn.of[c]) {
    const j = pn.i[q] === c ? pn.j[q] : pn.i[q];
    const near = net.contig[c * n + j] === 1, same = kin(st.ids[c], st.ids[j]);
    if (!alive(st, j) || totalPop(st, j) < 2 * P || (!near && !same && P > U.tiny) || j === st.g.player) continue;
    let alike = 0; for (let r = 0; r < R; r++) alike += Math.min(st.religion[c * R + r], st.religion[j * R + r]);
    const s = U.trust * st.pair.trust[q] + U.alike * alike + U.richer * clamp(Math.log(gdpPppPc(st, j) / gdpPppPc(st, c)), -1, 2) + (same ? U.kin : 0) - U.far * net.dist[c * n + j] / 1000 - U.claim * st.pair.claim[q];
    if (s > z) { z = s; to = j; }
  }
  return { to, z: z + U.empty * empty - U.size * Math.log(P / 1e6) - U.hate * f.warLoad[c] };
}

export function initStates(st: WorldState, p: Params, net: ConflictNet, pn: PairNet): void {
  const f = st.f, S = p.states, ids = Array.from({ length: st.n }, (_, c) => c);
  for (const c of ids) { f.popPeak[c] = totalPop(st, c); f.failed[c] = f.wgiEffectiveness[c] < S.failed.already ? 1 : 0; }
  const zf = ids.filter((c) => !f.failed[c]).map((c) => failing(st, p, c)), zu = ids.map((c) => suitor(st, p, net, pn, c)).filter((s) => s.to >= 0).map((s) => s.z);
  st.g.offFail = solveOffset((o) => zf.reduce((s, z) => s + logistic(z + o), 0), S.failed.perYear);
  st.g.offUnion = solveOffset((o) => zu.reduce((s, z) => s + logistic(z + o), 0), S.union.perYear);
}

export function statesYearly(st: WorldState, p: Params, rng: Rng, net: ConflictNet, pn: PairNet): (SecessionRequest | EndRequest)[] {
  const f = st.f, S = p.states, out: (SecessionRequest | EndRequest)[] = [];
  for (let c = 0; c < st.n; c++) {
    const u = rng.next(), uUnion = rng.next(), uAway = rng.next(); // the same draws whatever happens
    if (!alive(st, c)) continue;
    const P = totalPop(st, c);
    f.popPeak[c] = Math.max(f.popPeak[c], P);
    if (f.failed[c]) {
      f.failed[c]++;
      // a part with a people of its own goes its own way, as Somaliland did
      const g = rebelGroup(st, c, true), W = provincesOf(st, c).reduce((s, i) => s + net.provW[i], 0), home = g < 0 ? [] : st.groups[g].home.filter((i) => st.provinceOwner[i] === c), share = home.reduce((s, i) => s + net.provW[i], 0) / W;
      if (uAway < S.failed.breakaway && home.length && share > 0.01 && share < 0.5) out.push({ parent: c, provinces: home, share, u: uAway / S.failed.breakaway, territory: null, group: g });
      else if (u < S.failed.recover * (f.warLoad[c] > 0.5 ? 0.4 : 1)) {
        emit(st, { k: 'state_restored', c, v: f.failed[c] });
        f.failed[c] = 0; f.legit[c] = Math.max(f.legit[c], 0.4); f.wgiEffectiveness[c] += S.failed.institutions / 2; f.instResid[c] += S.failed.institutions / 2;
      }
    } else if (u < logistic(failing(st, p, c) + st.g.offFail)) {
      f.failed[c] = 1;
      emit(st, { k: 'state_failed', c, x: { legit: f.legit[c], war: f.warLoad[c], unrest: f.unrest[c], hunger: f.hunger[c] } });
      f.wgiEffectiveness[c] = Math.max(-2.5, f.wgiEffectiveness[c] - S.failed.institutions); f.instResid[c] -= S.failed.institutions;
      f.A[c] *= 1 - S.failed.output; f.milCap[c] *= 1 - S.failed.army;
      for (const k of ['rev0', 'revShare', 'revRef', 'revUsed', 'civShare', 'civRef'] as const) f[k][c] *= 1 - S.failed.taxes;
      f.legit[c] = Math.min(f.legit[c], 0.1); f.unrest[c] = Math.max(f.unrest[c], 0.6); f.demo[c] *= 0.6; f.regime[c] = 0; f.nextElection[c] = -1;
    }
    if (c === st.g.player || st.wars.some((w) => w.kind === 'interstate' && (w.a.includes(c) || w.b.includes(c)))) continue;
    const { to, z } = suitor(st, p, net, pn, c);
    if (to < 0) continue;
    const empty = P < S.empty.people && P < S.empty.share * f.pop0[c];
    if (uUnion < (empty ? S.empty.chance : logistic(z + st.g.offUnion))) out.push({ end: c, to, how: empty ? 'empty' : 'union' });
  }
  return out;
}

/** Averages of two peoples merged into one, weighted by people or by output. */
const BY_PEOPLE = ['tfr', 'e0F', 'e0M', 'u5F', 'u5M', 'lifeExp', 'mab', 'fertK', 'silA1F', 'silA2F', 'silA1M', 'silA2M', 'tfrLong', 'eduYears', 'eduYears0', 'eduExp', 'eduPipe', 'eduEntry0', 'learn', 'learnAdult', 'lfRate', 'unemp', 'unempStar', 'oldWork', 'old0', 'oldPrev',
  'gini', 'poverty', 'foodNeed', 'foodNeed0', 'incomeFood', 'temp', 'low', 'hunger', 'legit', 'unrest', 'harvest', 'harvestPrev'] as const;
const BY_OUTPUT = ['agriShare', 'indShare', 'rents', 'oilExp', 'co2Int', 'tradeShare', 'gap', 'cycle'] as const;

/** Moves the whole of `r.end` into `r.to`. The caller refreshes borders and trade. */
export function endState(st: WorldState, b: Baseline, p: Params, net: ConflictNet, pn: PairNet, r: EndRequest): void {
  const f = st.f, { end: c, to } = r, P = totalPop(st, c), Pt = totalPop(st, to), Y = f.gdp[c], Yt = f.gdp[to], force = r.how === 'conquest';
  const ppp = Y * f.pppRatio[c] + Yt * f.pppRatio[to], w = P / (P + Pt), wy = Y / (Y + Yt);
  emit(st, { k: force ? 'conquered' : r.how === 'empty' ? 'taken_in' : 'union', c: to, o: c, v: P, x: { peak: f.popPeak[c], lost: 1 - P / f.popPeak[c], income: (f.gdp[to] / Pt) / (Y / P), trust: (() => { const q = pairOf(pn, st.n, c, to); return q < 0 ? 0 : st.pair.trust[q]; })() } });
  // wars and crises: a rebellion goes on under the new flag, everything else about this country is over
  st.wars = st.wars.filter((x) => !(x.kind === 'interstate' && [x.loc, x.a[0], x.b[0]].includes(c)));
  for (const x of st.wars) {
    if (x.loc === c) { x.loc = to; x.a = [to]; } else x.a = x.a.filter((m) => m !== c);
    x.b = x.b.filter((m) => m !== c && (x.kind === 'interstate' || m !== x.loc));
  }
  st.crises = st.crises.filter((k) => k.a !== c && k.b !== c);
  for (const k of st.crises) { if (k.over === c) k.over = -1; k.back = k.back.map((m) => (m === c ? -1 : m)) as [number, number]; }
  for (const t of st.treaties) { t.members = t.members.filter((m) => m !== c); if (t.pledged) t.pledged = t.pledged.filter((m) => m !== c); }
  dropDead(st);
  for (let o = 0; o < st.nOrg; o++) st.orgMember[c * st.nOrg + o] = 0;
  for (const x of st.refugees) { if (x.o === c) x.o = to; if (x.h === c) x.h = to; }
  st.refugees = st.refugees.filter((x) => x.o !== x.h);
  for (const q of pn.of[c]) {
    const o = pn.i[q] === c ? pn.j[q] : pn.i[q], q2 = o === to ? -1 : pairOf(pn, st.n, to, o);
    if (q2 >= 0) { st.pair.claim[q2] = Math.max(st.pair.claim[q2], st.pair.claim[q]); if (force) st.pair.grievance[q2] += p.states.outrage; }
    st.pair.claim[q] = st.pair.grievance[q] = st.pair.sancIJ[q] = st.pair.sancJI[q] = 0;
  }
  // land, people, wealth and debts
  const home = provincesOf(st, c).slice();
  for (const k of BY_PEOPLE) f[k][to] += (f[k][c] - f[k][to]) * w;
  for (const k of BY_OUTPUT) f[k][to] += (f[k][c] - f[k][to]) * wy;
  for (const i of home) st.provinceOwner[i] = to;
  transferTerritory(st, p, c, to, 1 - LEFT);
  f.pppRatio[to] = ppp / f.gdp[to];
  for (const [k, part] of [['debt', 1], ['milCap', force ? 0.2 : 1]] as const) { f[k][to] += part * f[k][c]; f[k][c] *= LEFT; }
  // its groups live on in the new country; so does the nation itself
  const Pn = totalPop(st, to), had = st.groups.some((g) => g.c === c);
  rescaleGroups(st, to, Pt);
  for (const g of st.groups) if (g.c === c) { g.c = to; g.size = Math.min(1, (g.size * P) / Pn); g.status = Math.min(g.status, force ? 1 : 2); if (force) g.down = st.day; }
  if (!had && home.length && P > 1e4) st.groups.push({ name: `The people of ${b.countries[c].name}`, c: to, size: P / Pn, status: force ? 1 : 2, aut: 0, down: force ? st.day : -1e9, home });
  religionIndices(st, to);
  if (force) { f.unrest[to] = clamp(f.unrest[to] + 0.3 * w, 0, 0.98); f.warMem[to] = Math.max(f.warMem[to], 0.5); }
  if (st.g.player === c) st.g.player = -1;
  f.failed[c] = 0; f.into[c] = to + 1;
}
