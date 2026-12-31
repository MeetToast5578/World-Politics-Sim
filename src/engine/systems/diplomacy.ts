// Diplomacy (yearly). Relations live on a sparse set of country pairs: trading partners, land neighbours, treaty
// co-members, sanction pairs and all pairs among the largest military powers. Per pair:
//   trust      (−1..1) relaxes toward tanh(c + D), D = −fp·|UN-voting position gap| − ideo·|democracy gap|
//              + trade·ln(1 + 10·trade dependence) + ally·[co-members] + rel·(religious similarity − ½)
//              − grievance·g − sanctions·s. Initial trust is the same formula at baseline (no separate data).
//   grievance  accumulates from crises and sanctions, decays slowly (long memory of conflicts), but not below what an
//              unresolved dispute keeps alive
//   claim      weight of such a dispute (baseline list; annexed land and breakaway states add new ones); may be settled
//   threat     i's perception of j = proximity × j's share of their combined military capital × (1 − trust)/2
// Decisions, each a saturating hazard whose constant is solved at t0 to the observed base rate:
//   crises     between threatening, distrustful pairs that are near each other, or where a great power has a quarrel or has
//              promised to defend a country the other side has a quarrel with (target: ICB rate). Here only whether one
//              breaks out during the year: what the two governments make of it is in systems/crises.ts
//   sanctions  directed; driven by threat, grievance, the target's recent coups (democratic senders), allies already
//              sanctioning (coalitions), relative size; deterred by trade dependence and trust. Lifted at a rate
//              rising with trust. Effects: bilateral trade cut, productivity loss for the target, grievance.
//              UN Security Council regimes are a country-level status (unSanction): they cut trade with every partner
//              and are lifted only collectively (regime change makes lifting more likely); none are imposed anew yet.
//   alliances  joining an existing defence treaty (trust in members + protection against the main threat),
//              leaving one (distrust of members), forming a new bilateral pact (trust + shared threat); targets from
//              ATOP 2001-2018 accession, exit and formation rates. TREATIES says who may join each treaty; treaties
//              of an organisation (EU, ECOWAS, African Union) are open to its members only
// Trust also moves trade ("friend-shoring"): pair flows scale with exp(friendShoring·(trust − baseline trust)).
// Every decision event stores the inputs of its utility, which the UI shows as the reason.
import type { Baseline } from '../types';
import type { Params } from '../params';
import { Rng } from '../rng';
import { alive, defenders, type WorldState, type SimEvent, type Treaty } from '../state';
import { addMonths } from '../calendar';
import { contiguity, worldGdp, exportShare, type TradeNet } from './trade';
import { sharedOrgs } from './organisations';

// per-organisation weights in baseline order (cached per organisation list)
let orgW: { key: string; trust: number[]; trade: number[] } | null = null;
function orgWeights(st: WorldState, p: Params) {
  const ids = st.orgIds ?? [];
  const key = ids.join();
  if (!orgW || orgW.key !== key) orgW = { key, trust: ids.map((id) => p.organisations.trust[id] ?? 0), trade: ids.map((id) => p.organisations.trade[id] ?? 0) };
  return orgW;
}
const orgTrust = (st: WorldState, p: Params) => orgWeights(st, p).trust;
const orgTrade = (st: WorldState, p: Params) => orgWeights(st, p).trade;

const logistic = (x: number) => 1 / (1 + Math.exp(-x));

/** Structural pair list (derived from the baseline, identical on load and replay). */
export interface PairNet {
  i: Int32Array; j: Int32Array;           // i < j
  prox: Float64Array;                     // 1 if land neighbours, else exp(−distance / 2500 km)
  first: Float64Array;                    // who started the pair's past clashes: 1 always i, −1 always j (COW MID)
  of: number[][];                         // pair indices per country
  idx: Int32Array;                        // dense n × n lookup: a * n + b → pair index, −1 if none (both orders)
  tradeK: Int32Array[];                   // [ki, kj]: index of j in i's trade partners and vice versa, −1 if none
}

export const pairOf = (net: PairNet, n: number, a: number, b: number) => net.idx[a * n + b];

const R = 6371;
function km([lon1, lat1]: [number, number], [lon2, lat2]: [number, number]): number {
  const r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Baseline sanction intensity between two countries (either direction), for the trade fit. */
export function baselineSanction(b: Baseline): (i: number, j: number) => number {
  const idx = new Map(b.countries.map((c, k) => [c.id, k]));
  const m = new Map<number, number>();
  const n = b.countries.length;
  const un = new Float64Array(n);
  for (const s of b.meta.diplomacy.sanctions) {
    const t = idx.get(s.target)!;
    if (s.sender === 'UN') { un[t] = Math.max(un[t], s.intensity); continue; }
    const a = idx.get(s.sender)!, k = Math.min(a, t) * n + Math.max(a, t);
    m.set(k, Math.max(m.get(k) ?? 0, s.intensity));
  }
  return (i, j) => Math.max(m.get(Math.min(i, j) * n + Math.max(i, j)) ?? 0, un[i], un[j]);
}

export function buildPairs(b: Baseline, trade: TradeNet, milCap: Float64Array, p: Params): PairNet {
  const n = b.countries.length, idx = new Map(b.countries.map((c, k) => [c.id, k]));
  const set = new Set<number>();
  const add = (a: number, c: number) => { if (a !== c) set.add(Math.min(a, c) * n + Math.max(a, c)); };
  trade.partners.forEach((ps, a) => ps.forEach((c) => add(a, c)));
  contiguity(b).forEach((s, a) => s.forEach((id) => add(a, idx.get(id)!)));
  for (const t of b.meta.diplomacy.treaties) for (const x of t.members) for (const y of t.members) add(idx.get(x)!, idx.get(y)!);
  for (const s of b.meta.diplomacy.sanctions) if (s.sender !== 'UN') add(idx.get(s.sender)!, idx.get(s.target)!);
  for (const g of [...b.meta.diplomacy.grievances, ...b.meta.diplomacy.disputes]) add(idx.get(g.a)!, idx.get(g.b)!);
  const powers = Array.from({ length: n }, (_, k) => k).sort((x, y) => milCap[y] - milCap[x] || x - y).slice(0, p.diplomacy.powers);
  for (const x of powers) for (const y of powers) add(x, y);
  const keys = [...set].sort((x, y) => x - y), P = keys.length;
  const net: PairNet = { i: new Int32Array(P), j: new Int32Array(P), prox: new Float64Array(P), first: new Float64Array(P), of: Array.from({ length: n }, () => []), idx: new Int32Array(n * n).fill(-1), tradeK: [] };
  const contig = contiguity(b);
  keys.forEach((k, q) => {
    const a = Math.floor(k / n), c = k % n;
    net.i[q] = a; net.j[q] = c; net.idx[a * n + c] = q; net.idx[c * n + a] = q; net.of[a].push(q); net.of[c].push(q);
    net.prox[q] = contig[a].has(b.countries[c].id) ? 1 : Math.exp(-km(b.countries[a].geo.centroid, b.countries[c].geo.centroid) / 2500);
    net.tradeK.push(Int32Array.from([trade.partners[a].indexOf(c), trade.partners[c].indexOf(a)]));
  });
  for (const g of b.meta.diplomacy.grievances) { const a = idx.get(g.a)!, c = idx.get(g.b)!; net.first[net.idx[a * n + c]] = a < c ? g.first : -g.first; }
  return net;
}

/** Cosine similarity of two countries' religious compositions. */
function relSim(st: WorldState, a: number, c: number): number {
  const R = st.nRel;
  let ab = 0, aa = 0, cc = 0;
  for (let r = 0; r < R; r++) { const x = st.religion[a * R + r], y = st.religion[c * R + r]; ab += x * y; aa += x * x; cc += y * y; }
  return aa > 0 && cc > 0 ? ab / Math.sqrt(aa * cc) : 0;
}

/** Share of c's GDP traded with the other country of pair q (exports + imports), with current GDPs and multipliers. */
function tradeDep(st: WorldState, trade: TradeNet, net: PairNet, q: number, W: number, c: number): number {
  const k = net.tradeK[q][c === net.i[q] ? 0 : 1];
  return k < 0 ? 0 : 2 * exportShare(trade, st.f.gdp, W, c, k);
}

/** 1 for pairs that share a defence treaty (recomputed whenever treaties may have changed). */
export function allyFlags(st: WorldState, net: PairNet): Uint8Array {
  const out = new Uint8Array(net.i.length);
  for (const t of st.treaties) for (let x = 0; x < t.members.length; x++) for (let y = x + 1; y < t.members.length; y++) {
    const q = pairOf(net, st.n, t.members[x], t.members[y]);
    if (q >= 0) out[q] = 1;
  }
  return out;
}

const DRIVERS = ['foreignPolicy', 'regime', 'trade', 'alliance', 'religion', 'grievance', 'sanctions', 'organisations'] as const;
const scratch = new Float64Array(DRIVERS.length);

/** Trust drivers of pair q written into `out` (order of DRIVERS); returns the trust target's argument c + Σ. */
function driverValues(st: WorldState, p: Params, trade: TradeNet, net: PairNet, q: number, W: number, ally: Uint8Array, out: Float64Array): number {
  const f = st.f, a = net.i[q], c = net.j[q], k = p.diplomacy.trust;
  out[0] = -k.fp * Math.abs(f.fp[a] - f.fp[c]);
  out[1] = -k.ideo * Math.abs(f.demo[a] - f.demo[c]);
  out[2] = k.trade * Math.log(1 + 10 * Math.min(tradeDep(st, trade, net, q, W, a), tradeDep(st, trade, net, q, W, c)));
  out[3] = ally[q] ? k.ally : 0;
  out[4] = k.rel * (relSim(st, a, c) - 0.5);
  out[5] = -k.grievance * st.pair.grievance[q];
  out[6] = -k.sanctions * Math.max(st.pair.sancIJ[q], st.pair.sancJI[q]);
  out[7] = st.nOrg ? sharedOrgs(st, orgTrust(st, p), a, c) : 0; // organisations joined or left since the start
  return k.c + out[0] + out[1] + out[2] + out[3] + out[4] + out[5] + out[6] + out[7];
}

/** Trust drivers D for pair q as named parts (the inspector's "why"). */
export function trustDrivers(st: WorldState, p: Params, trade: TradeNet, net: PairNet, q: number, W: number, ally: Uint8Array) {
  const total = driverValues(st, p, trade, net, q, W, ally, scratch);
  return { parts: Object.fromEntries(DRIVERS.map((k, i) => [k, scratch[i]])) as Record<(typeof DRIVERS)[number], number>, total };
}

/** i's perception of threat from j over pair q. */
const threatOf = (st: WorldState, net: PairNet, q: number, from: number, to: number) =>
  net.prox[q] * (st.f.milCap[to] / (st.f.milCap[from] + st.f.milCap[to] + 1)) * (1 - st.pair.trust[q]) / 2;

// What a decision weighs is written as a list of terms, each adding to its log-odds: their sum decides, and the same terms
// go into the event as its reasons ('~' plus the name), so the "why" is what the government really decided on.
export const sum = (terms: number[]): number => { let s = terms[0]; for (let i = 1; i < terms.length; i++) s += terms[i]; return s; };
export const reasons = (names: readonly string[], terms: number[]): Record<string, number> =>
  Object.fromEntries(names.flatMap((k, i) => (Math.abs(terms[i]) >= 0.1 ? [[`~${k}`, terms[i]]] : [])));

const CRISIS = ['near', 'claim', 'via', 'grievance', 'trust', 'unrest', 'democracy'];
function crisisTerms(st: WorldState, p: Params, net: PairNet, near: Float64Array, via: Float64Array, q: number): number[] {
  const k = p.diplomacy.crisis, a = net.i[q], c = net.j[q], f = st.f;
  return [k.near * near[q], k.claim * st.pair.claim[q], k.via * via[q], k.grievance * Math.log1p(st.pair.grievance[q]), -k.trust * st.pair.trust[q],
    k.unrest * Math.max(f.unrest[a], f.unrest[c]), -k.democracy * Math.min(f.demo[a], f.demo[c])];
}
/** Why these two are likelier, or less likely, to have a crisis than others. */
export function crisisReasons(st: WorldState, p: Params, net: PairNet, q: number): Record<string, number> {
  const { near, via } = contact(st, p, net, allyFlags(st, net));
  return reasons(CRISIS, crisisTerms(st, p, net, near, via, q));
}

const SANCTION = ['coup', 'threat', 'grievance', 'trust', 'trade', 'size', 'allies'];
function sanctionTerms(st: WorldState, p: Params, trade: TradeNet, net: PairNet, q: number, W: number, s: number, t: number): number[] {
  const ks = p.diplomacy.sanctions, f = st.f;
  return [ks.coup * f.demo[s] * f.coupMem[t], ks.threat * threatOf(st, net, q, s, t), ks.grievance * st.pair.grievance[q], -ks.trust * st.pair.trust[q],
    -ks.trade * tradeDep(st, trade, net, q, W, s) * 10, ks.size * Math.log(f.gdp[s] / f.gdp[t]), ks.coalition * allySanctioning(st, net, s, t)];
}

const PROMISE = ['trust', 'fear', 'region'];
const pactTerms = (st: WorldState, p: Params, net: PairNet, q: number, Ta: number, Tc: number): number[] => {
  const A = p.diplomacy.alliances;
  return [A.trust * st.pair.trust[q], A.threat * Math.sqrt(Ta * Tc) * 10, A.region * net.prox[q]];
};
/** What a treaty is worth to c: trust in its members and protection from its main threat. */
function protection(st: WorldState, c: number, t: Treaty, threatFrom: number): number {
  let cap = 0;
  for (const m of t.members) if (m !== c) cap += st.f.milCap[m];
  return threatFrom >= 0 ? cap / (cap + st.f.milCap[threatFrom] + 1) : 0;
}
const joinTerms = (st: WorldState, p: Params, net: PairNet, c: number, t: Treaty, T: number, src: number, trust: number): number[] => {
  const A = p.diplomacy.alliances;
  return [A.trust * trust, A.threat * T * protection(st, c, t, src) * 10, A.region * treatyProx(st, net, c, t)];
};
const leaveTerms = (st: WorldState, p: Params, c: number, t: Treaty, T: number, src: number, trust: number): number[] => {
  const A = p.diplomacy.alliances;
  return [-A.trust * trust, -A.threat * T * protection(st, c, t, src) * 10];
};

/** Solve the additive constant so a set of saturating hazards sums to a target rate. */
function solveOffset(z: number[], hmax: number, target: number): number {
  let lo = -60, hi = 30;
  for (let it = 0; it < 80; it++) {
    const mid = (lo + hi) / 2, tot = z.reduce((s, x) => s + hmax * logistic(x + mid), 0);
    if (tot > target) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

export function initDiplomacy(st: WorldState, b: Baseline, p: Params, trade: TradeNet, net: PairNet): void {
  const idx = new Map(b.countries.map((c, k) => [c.id, k])), f = st.f;
  st.treaties = b.meta.diplomacy.treaties.map((t) => ({ id: t.id, label: t.label ?? null, members: t.members.map((m) => idx.get(m)!).sort((x, y) => x - y), since: t.since,
    ...(t.pledged && { pledged: t.pledged.map((m) => idx.get(m)!).sort((x, y) => x - y) }) }));
  for (let c = 0; c < st.n; c++) { f.fp[c] = f.fp0[c] = b.countries[c].fields.unIdeal!.v; f.demoPrevY[c] = f.demo[c]; }
  for (const s of b.meta.diplomacy.sanctions) {
    if (s.sender === 'UN') { f.unSanction[idx.get(s.target)!] = s.intensity; continue; }
    const a = idx.get(s.sender)!, c = idx.get(s.target)!, q = pairOf(net, st.n, a, c);
    if (a < c) st.pair.sancIJ[q] = Math.max(st.pair.sancIJ[q], s.intensity); else st.pair.sancJI[q] = Math.max(st.pair.sancJI[q], s.intensity);
  }
  for (const g of b.meta.diplomacy.grievances) st.pair.grievance[pairOf(net, st.n, idx.get(g.a)!, idx.get(g.b)!)] = g.g;
  for (const d of b.meta.diplomacy.disputes) {
    const q = pairOf(net, st.n, idx.get(d.a)!, idx.get(d.b)!);
    st.pair.claim[q] = d.w; st.pair.grievance[q] = Math.max(st.pair.grievance[q], p.diplomacy.disputes.floor * d.w);
  }
  const W = worldGdp(f.gdp), ally = allyFlags(st, net);
  for (let q = 0; q < net.i.length; q++) st.pair.trust[q] = st.pair.trust0[q] = Math.tanh(driverValues(st, p, trade, net, q, W, ally, scratch));
  applyTradeEffects(st, p, trade, net);
  // hazard constants: world totals at baseline = observed base rates
  const P = p.diplomacy, z = scores(st, b, p, trade, net, W, ally);
  st.g.offCrisis = solveOffset(z.crisis, 1, P.crisis.steady * P.crisis.perYear);
  st.g.offSanction = solveOffset(z.sanction, P.sanctions.max, P.sanctions.perYear);
  st.g.offJoin = solveOffset(z.join, P.alliances.max, P.alliances.accession * z.join.filter(Number.isFinite).length);
  st.g.offLeave = solveOffset(z.leave, P.alliances.max, b.meta.baseRates.alliances.exitsPerYear);
  st.g.offPact = solveOffset(z.pact, P.alliances.max, b.meta.baseRates.alliances.newTreatiesPerYear);
}

/** Yearly chance of a crisis per pair. */
export function crisisHazards(st: WorldState, b: Baseline, p: Params, trade: TradeNet, net: PairNet): number[] {
  return scores(st, b, p, trade, net, worldGdp(st.f.gdp), allyFlags(st, net)).crisis.map((z, q) => (alive(st, net.i[q]) && alive(st, net.j[q]) ? logistic(z + st.g.offCrisis) : 0));
}

/** Recompute the political trade multipliers from sanctions and trust (also called after load). */
export function applyTradeEffects(st: WorldState, p: Params, trade: TradeNet, net: PairNet): void {
  const un = st.f.unSanction;
  for (let q = 0; q < net.i.length; q++) {
    const [ka, kc] = net.tradeK[q];
    if (ka < 0) continue;
    const m = (1 - p.diplomacy.sanctions.tradeCut * Math.max(st.pair.sancIJ[q], st.pair.sancJI[q], un[net.i[q]], un[net.j[q]]))
      * Math.exp(p.diplomacy.friendShoring * (st.pair.trust[q] - st.pair.trust0[q]) + (st.nOrg ? sharedOrgs(st, orgTrade(st, p), net.i[q], net.j[q]) : 0));
    trade.mult[net.i[q]][ka] = m; trade.mult[net.j[q]][kc] = m;
  }
}

/** Main threat of each country (max perceived threat from non-allies) and its source. */
function mainThreats(st: WorldState, net: PairNet, ally: Uint8Array) {
  const T = new Float64Array(st.n), src = new Int32Array(st.n).fill(-1);
  for (let q = 0; q < net.i.length; q++) {
    const a = net.i[q], c = net.j[q];
    if (ally[q]) continue;
    const ta = threatOf(st, net, q, a, c), tc = threatOf(st, net, q, c, a);
    if (ta > T[a]) { T[a] = ta; src[a] = c; }
    if (tc > T[c]) { T[c] = tc; src[c] = a; }
  }
  return { T, src };
}

/** near: how close each pair's quarrels bring it: neighbours by distance, great powers with a quarrel wherever they are.
 *  via: weight of a dispute one side has with a country the other, a great power, has promised to defend (the USA and
 *  China over Taiwan), or of a war against a country it arms (the USA and Russia over Ukraine); over: that country, −1 if
 *  there is none. */
function contact(st: WorldState, p: Params, net: PairNet, ally: Uint8Array) {
  const P = p.diplomacy, n = st.n, g = st.pair.grievance, motive = p.conflict.interstate.motive, power = new Uint8Array(n);
  Array.from({ length: n }, (_, c) => c).sort((x, y) => st.f.milCap[y] - st.f.milCap[x] || x - y).slice(0, P.powers).forEach((c) => { power[c] = 1; });
  const over = new Int32Array(g.length).fill(-1), via = new Float64Array(g.length);
  const near = Float64Array.from(net.prox, (x, q) => Math.max(x < 0.3 ? 0 : x, (power[net.i[q]] || power[net.j[q]]) && g[q] > motive ? P.crisis.reach : 0));
  for (const t of st.treaties) for (const a of defenders(t)) if (power[a]) for (const x of t.members) if (x !== a) for (const q of net.of[x]) {
    const c = net.i[q] === x ? net.j[q] : net.i[q], qa = c === a ? -1 : pairOf(net, n, a, c);
    if (qa < 0 || ally[qa]) continue;
    const s = st.pair.claim[q] * net.prox[q];
    if (s > via[qa]) { via[qa] = s; over[qa] = x; near[qa] = Math.max(near[qa], P.crisis.reach); }
  }
  for (const w of st.wars) if (w.kind === 'interstate') for (let a = 0; a < n; a++) {
    const qa = pairOf(net, n, a, w.a[0]), qd = pairOf(net, n, a, w.loc);
    if (!power[a] || qa < 0 || qd < 0 || w.a.includes(a) || w.b.includes(a) || !(st.pair.trust[qd] - st.pair.trust[qa] > p.conflict.aid.min)) continue;
    via[qa] = Math.max(via[qa], P.crisis.reach); over[qa] = w.loc; near[qa] = Math.max(near[qa], P.crisis.reach);
  }
  return { near, via, over, power };
}

/** The strongest great power that has promised to defend x and is not allied to its enemy; −1 if none. */
function protector(st: WorldState, net: PairNet, ally: Uint8Array, power: Uint8Array, x: number, enemy: number): number {
  let best = -1;
  for (const t of st.treaties) if (t.members.includes(x)) for (const d of defenders(t))
    if (d !== x && d !== enemy && power[d] && !ally[pairOf(net, st.n, d, enemy)] && (best < 0 || st.f.milCap[d] > st.f.milCap[best])) best = d;
  return best;
}

/** The strongest great power pledged to defend each side of a crisis may stand behind it; a player decides that for themselves. */
function backers(st: WorldState, net: PairNet, ally: Uint8Array, power: Uint8Array, a: number, c: number): [number, number] {
  const free = (d: number) => (d === st.g.player ? -1 : d);
  return [free(protector(st, net, ally, power, a, c)), free(protector(st, net, ally, power, c, a))];
}

/** What c risks by threatening o: whether the two can clash at all, and which great powers would stand behind each side. */
export function standoff(st: WorldState, p: Params, net: PairNet, c: number, o: number): { near: boolean; back: [number, number]; over: number } {
  const ally = allyFlags(st, net), { near, over, power } = contact(st, p, net, ally), q = pairOf(net, st.n, c, o);
  return { near: q >= 0 && near[q] > 0, back: backers(st, net, ally, power, c, o), over: q >= 0 && !st.pair.claim[q] ? over[q] : -1 };
}

/** Risk scores (before the calibrated constant) for every candidate decision, in a fixed order. */
function scores(st: WorldState, b: Baseline, p: Params, trade: TradeNet, net: PairNet, W: number, ally: Uint8Array) {
  const f = st.f, P = p.diplomacy, n = st.n;
  const crisis: number[] = [], sanction: number[] = [], join: number[] = [], leave: number[] = [], pact: number[] = [];
  const { T, src } = mainThreats(st, net, ally), { near, via, over, power } = contact(st, p, net, ally);
  // share of each country's treaty partners already sanctioning a target (coalitions)
  for (let q = 0; q < net.i.length; q++) {
    const a = net.i[q], c = net.j[q], tr = st.pair.trust[q], g = st.pair.grievance[q];
    crisis.push(near[q] ? sum(crisisTerms(st, p, net, near, via, q)) : -Infinity);
    for (let dir = 0; dir < 2; dir++) {
      const s = dir ? c : a, t = dir ? a : c, on = dir ? st.pair.sancJI[q] : st.pair.sancIJ[q];
      // sanctions need a trigger on the target (a coup, a democratic crackdown, a security threat to the sender or an
      // active conflict); distrust alone (e.g. different UN voting) is not one. Senders are almost always the larger
      // economy, and do not sanction partners they trust; sanctions in force cannot start again.
      const trigger = f.coupMem[t] + 5 * Math.max(0, f.demoPrevY[t] - f.demo[t]) + threatOf(st, net, q, s, t) + Math.max(0, g - 1); // only serious conflict history
      if (on > 0 || f.gdp[s] < f.gdp[t] || tr > P.sanctions.maxTrust || trigger < P.sanctions.trigger) { sanction.push(-Infinity); continue; }
      sanction.push(sum(sanctionTerms(st, p, trade, net, q, W, s, t)));
    }
    pact.push(ally[q] || tr < P.alliances.accept ? -Infinity : sum(pactTerms(st, p, net, q, T[a], T[c])));
  }
  for (let c = 0; c < n; c++) {
    for (const t of st.treaties) {
      const meanTrust = treatyTrust(st, net, c, t);
      // members weigh distrust of their partners against the protection the treaty gives
      // exits come from members whose alignment has changed (distrust of partners); trusted alliances do not decay by noise
      if (t.members.includes(c)) { leave.push(meanTrust > P.alliances.leaveTrust || TREATIES[t.id]?.all ? -Infinity : sum(leaveTerms(st, p, c, t, T[c], src[c], meanTrust))); join.push(-Infinity); continue; }
      leave.push(-Infinity);
      // the treaty must be open to the applicant, the members must trust it on average and none may distrust it:
      // accession is by unanimous agreement (checked here so the calibrated rate already includes acceptance)
      if (treatyRefusal(st, b, p, net, c, t, meanTrust)) { join.push(-Infinity); continue; }
      join.push(sum(joinTerms(st, p, net, c, t, T[c], src[c], meanTrust)));
    }
  }
  return { crisis, sanction, join, leave, pact, T, src, over, power };
}

/** Why the members would not let c into a treaty; null if they would. */
export function treatyRefusal(st: WorldState, b: Baseline, p: Params, net: PairNet, c: number, t: Treaty, trust = treatyTrust(st, net, c, t)): string | null {
  if (!(trust > p.diplomacy.alliances.accept)) return 'Its members do not trust this country enough.';
  if (!mayJoin(st, b, c, t)) return 'Its rules do not allow it.';
  const against = t.members.find((m) => { const q = pairOf(net, st.n, c, m); return q >= 0 && st.pair.trust[q] < 0; });
  return against === undefined ? null : `${b.countries[against].name} is against it, and every member has to agree.`;
}

/** Mean trust between c and a treaty's (other) members; members without a relation count as neutral (0).
 *  NaN if c has no relation with any member. */
function treatyTrust(st: WorldState, net: PairNet, c: number, t: Treaty): number {
  let s = 0, k = 0, known = 0;
  for (const m of t.members) {
    if (m === c) continue;
    k++;
    const q = pairOf(net, st.n, c, m);
    if (q >= 0) { s += st.pair.trust[q]; known++; }
  }
  return known ? s / k : NaN;
}

/** Mean proximity between c and a treaty's members (alliances are mostly regional). */
function treatyProx(st: WorldState, net: PairNet, c: number, t: Treaty): number {
  let s = 0, k = 0;
  for (const m of t.members) { if (m === c) continue; k++; const q = pairOf(net, st.n, c, m); if (q >= 0) s += net.prox[q]; }
  return k ? s / k : 0;
}

function allySanctioning(st: WorldState, net: PairNet, s: number, t: number): number {
  let allies = 0, on = 0;
  for (const tr of st.treaties) {
    if (!tr.members.includes(s)) continue;
    for (const m of tr.members) {
      if (m === s || m === t) continue;
      allies++;
      const q = pairOf(net, st.n, m, t);
      if (q >= 0 && (m < t ? st.pair.sancIJ[q] : st.pair.sancJI[q]) > 0) on++;
    }
  }
  return allies ? on / allies : 0;
}

function emit(st: WorldState, e: Omit<SimEvent, 'd'>) { st.events.push({ d: st.day, ...e }); }

/** The deeds of diplomacy. Governments decide on them below, a player through actions.ts; the effects are the same. */
export function setSanctions(st: WorldState, p: Params, trade: TradeNet, net: PairNet, s: number, t: number, intensity: number): void {
  const q = pairOf(net, st.n, s, t), a = net.i[q], c = net.j[q], lifted = intensity === 0, W = worldGdp(st.f.gdp), P = p.diplomacy.sanctions;
  const why = lifted ? reasons(['trust'], [P.liftTrust * st.pair.trust[q]]) : reasons(SANCTION, sanctionTerms(st, p, trade, net, q, W, s, t));
  st.pair[s === a ? 'sancIJ' : 'sancJI'][q] = intensity;
  if (!lifted) st.pair.grievance[q] += P.grievanceAdd;
  emit(st, { k: lifted ? 'sanctions_lifted' : 'sanctions_imposed', c: s, o: t, ...(!lifted && { v: intensity }), x: { ...relation(st, net, q, a, c),
    ...(!lifted && { coupMemory: st.f.coupMem[t], crackdown: Math.max(0, st.f.demoPrevY[t] - st.f.demo[t]), allies: allySanctioning(st, net, s, t), tradeDep: tradeDep(st, trade, net, q, W, s) }), ...why } });
}
export const sanctionsBy = (st: WorldState, net: PairNet, s: number, t: number): number => { const q = pairOf(net, st.n, s, t); return q < 0 ? 0 : st.pair[s === net.i[q] ? 'sancIJ' : 'sancJI'][q]; };

const relation = (st: WorldState, net: PairNet, q: number, a: number, c: number) => ({ trust: st.pair.trust[q], grievance: st.pair.grievance[q], threatAB: threatOf(st, net, q, a, c), threatBA: threatOf(st, net, q, c, a) });

export function signPact(st: WorldState, p: Params, net: PairNet, a: number, c: number, threatA: number, threatB: number): void {
  const q = pairOf(net, st.n, a, c);
  st.treaties.push({ id: `SIM${st.events.length}`, label: null, members: [a, c].sort((x, y) => x - y), since: Math.floor(st.day / 365.25) + 1970 });
  emit(st, { k: 'alliance_formed', c: a, o: c, x: { ...relation(st, net, q, a, c), threatA, threatB, ...reasons(PROMISE, pactTerms(st, p, net, q, threatA, threatB)) } });
}

export function joinTreaty(st: WorldState, p: Params, net: PairNet, c: number, t: Treaty, threat: number, threatFrom: number): void {
  const why = reasons(PROMISE, joinTerms(st, p, net, c, t, threat, threatFrom, treatyTrust(st, net, c, t)));
  t.members = [...t.members, c].sort((x, y) => x - y); if (t.pledged) t.pledged.push(c);
  emit(st, { k: 'alliance_joined', c, o: t.members.find((m) => m !== c) ?? -1, v: t.members.length, x: { trustInMembers: treatyTrust(st, net, c, t), threat, threatFrom, treaty: treatyIndex(t), ...why } });
}

export function leaveTreaty(st: WorldState, p: Params, net: PairNet, c: number, t: Treaty, threat: number, threatFrom: number): void {
  const why = reasons(['trust', 'fear'], leaveTerms(st, p, c, t, threat, threatFrom, treatyTrust(st, net, c, t)));
  t.members = t.members.filter((m) => m !== c); if (t.pledged) t.pledged = t.pledged.filter((m) => m !== c);
  emit(st, { k: 'alliance_left', c, o: t.members[0] ?? -1, v: t.members.length, x: { trustInMembers: treatyTrust(st, net, c, t), threatFrom, treaty: treatyIndex(t), ...why } });
}

/** Treaties with nobody left to defend are over. */
export const dropDead = (st: WorldState): void => { st.treaties = st.treaties.filter((t) => t.members.length >= 2 && defenders(t).length); };

/** Why o would not sign a defence pact offered by c; null if it would. */
export function pactOffer(st: WorldState, p: Params, net: PairNet, c: number, o: number): string | null {
  const A = p.diplomacy.alliances, q = pairOf(net, st.n, c, o), fighting = st.wars.find((w) => w.kind === 'interstate' && [...w.a, ...w.b].some((x) => x === c || x === o));
  return q < 0 ? 'The two countries have hardly any relations.' : allied(st, c, o) ? 'They are allies already.' : st.pair.trust[q] < A.accept ? 'It does not trust this country enough.'
    : fighting ? 'Nobody signs a defence pact in the middle of a war.' : threats(st, net).T[o] < A.fear ? 'It sees no threat it would need an ally against.' : null;
}

/** Do they share a defence treaty? */
export const allied = (st: WorldState, a: number, c: number) => st.treaties.some((t) => t.members.includes(a) && t.members.includes(c));
/** What every country fears most (T) and from whom (src). */
export const threats = (st: WorldState, net: PairNet) => mainThreats(st, net, allyFlags(st, net));
/** The EU's promise of mutual defence binds every member of the EU. */
export const bringsMembership = (t: Treaty) => !!TREATIES[t.id]?.all;

export function diplomacyYearly(st: WorldState, b: Baseline, p: Params, rng: Rng, trade: TradeNet, net: PairNet): void {
  const f = st.f, P = p.diplomacy, n = st.n, W = worldGdp(f.gdp);
  const relax = 1 - Math.exp(-1 / P.trustYears), gDecay = Math.exp(-1 / P.grievanceYears);
  // foreign-policy position moves with regime change (cross-sectional UN-voting slope on democracy)
  for (const t of st.treaties) syncWithOrganisation(st, t);
  for (let c = 0; c < n; c++) f.fp[c] = f.fp0[c] + b.meta.diplomacy.foreignPolicy.slopeOnDemocracy * (f.demo[c] - f.demo0[c]);
  // 1. relations
  const ally = allyFlags(st, net);
  for (let q = 0; q < net.i.length; q++) {
    const floor = P.disputes.floor * st.pair.claim[q];
    st.pair.grievance[q] = floor + (st.pair.grievance[q] - floor) * gDecay;
    st.pair.trust[q] += (Math.tanh(driverValues(st, p, trade, net, q, W, ally, scratch)) - st.pair.trust[q]) * relax;
  }
  // 2. decisions: scores are computed once from the state at the start of the step (order independence);
  //    every candidate always consumes one random number
  const z = scores(st, b, p, trade, net, W, ally);
  const busy = new Set(st.crises.map((k) => pairOf(net, n, k.a, k.b)));
  for (const w of st.wars) if (w.kind === 'interstate') for (const x of w.a) for (const y of w.b) busy.add(pairOf(net, n, x, y));
  let iC = 0, iS = 0, iP = 0;
  for (let q = 0; q < net.i.length; q++) {
    const a = net.i[q], c = net.j[q];
    const uC = rng.next(), uS1 = rng.next(), uS2 = rng.next(), uL1 = rng.next(), uL2 = rng.next(), uP = rng.next(), uD = rng.next();
    const tr = st.pair.trust[q], claim = st.pair.claim[q];
    // crises: one at a time, and none between countries at war with each other. Given a crisis, uC / hC is a fresh uniform number
    const gone = !alive(st, a) || !alive(st, c); // a country that ended has no relations left
    const hC = busy.has(q) || gone ? 0 : logistic(z.crisis[iC] + st.g.offCrisis); iC++;
    if (uC < hC) {
      const seed = (uC * 4294967296) >>> 0;
      st.crises.push({ id: st.g.crisisSeq++, a, b: c, start: addMonths(st.day, new Rng(seed).int(12)), level: 0, months: 0, over: claim > 0 ? -1 : z.over[q],
        back: uC < hC * P.crisis.stepIn ? backers(st, net, ally, z.power, a, c) : [-1, -1], say: [-1, -1], seed });
    } else if (claim > 0 && uD < P.disputes.settle * (1 + tr) * (1 - claim)) {
      st.pair.claim[q] = 0;
      emit(st, { k: 'dispute_settled', c: a, o: c, v: claim, x: { trust: tr } });
    }
    // sanctions, both directions
    for (const [s, t, field, uS, uL] of [[a, c, 'sancIJ', uS1, uL1], [c, a, 'sancJI', uS2, uL2]] as const) {
      const zs = z.sanction[iS++];
      if (st.pair[field][q] > 0) {
        if (uL < P.sanctions.liftBase * Math.exp(P.sanctions.liftTrust * tr)) {
          if (s !== st.g.player) setSanctions(st, p, trade, net, s, t, 0);
        }
      } else if (!gone && s !== st.g.player && uS < P.sanctions.max * logistic(zs + st.g.offSanction)) setSanctions(st, p, trade, net, s, t, tr < -0.5 ? 1 : 0.4);
    }
    // new bilateral defence pact
    const zp = z.pact[iP++];
    if (!gone && a !== st.g.player && c !== st.g.player && uP < P.alliances.max * logistic(zp + st.g.offPact)) signPact(st, p, net, a, c, z.T[a], z.T[c]);
  }
  // treaty accession / exit (per country × treaty, fixed order; treaty list may grow above, new ones are skipped)
  let iT = 0;
  const nT = z.join.length / n;
  for (let c = 0; c < n; c++) {
    for (let k = 0; k < nT; k++, iT++) {
      const uJ = rng.next(), uX = rng.next(), t = st.treaties[k];
      if (c === st.g.player || !alive(st, c)) continue;
      if (t.members.includes(c)) {
        if (t.members.length > 1 && uX < P.alliances.max * logistic(z.leave[iT] + st.g.offLeave)) leaveTreaty(st, p, net, c, t, z.T[c], z.src[c]);
      } else if (Number.isFinite(z.join[iT]) && uJ < P.alliances.max * logistic(z.join[iT] + st.g.offJoin)) joinTreaty(st, p, net, c, t, z.T[c], z.src[c]);
    }
  }
  dropDead(st);
  // UN Security Council regimes: lifted collectively, more likely after democratisation (fixed draw per country)
  for (let c = 0; c < n; c++) {
    const u = rng.next();
    if (f.unSanction[c] > 0 && u < P.sanctions.unLiftBase * Math.exp(P.sanctions.unLiftDemocracy * Math.max(0, f.demo[c] - f.demo0[c]))) {
      f.unSanction[c] = 0;
      emit(st, { k: 'un_sanctions_lifted', c, x: { demo: f.demo[c], demo0: f.demo0[c] } });
    }
  }
  // 3. consequences: trade multipliers, productivity loss of sanctioned countries
  applyTradeEffects(st, p, trade, net);
  const load = Float64Array.from(f.unSanction, (u, c) => u * (1 - f.gdp[c] / W));
  for (let q = 0; q < net.i.length; q++) {
    load[net.j[q]] += st.pair.sancIJ[q] * f.gdp[net.i[q]] / W;
    load[net.i[q]] += st.pair.sancJI[q] * f.gdp[net.j[q]] / W;
  }
  for (let c = 0; c < n; c++) {
    f.demoPrevY[c] = f.demo[c];
    f.sanctionLoad[c] = load[c];
    f.A[c] *= Math.exp(-P.sanctions.productivityCost * Math.min(1, P.sanctions.loadScale * load[c]));
  }
}

const EX_SOVIET = 'ARM AZE BLR GEO KAZ KGZ MDA RUS TJK TKM UKR UZB', CARIBBEAN = 'ATG BHS BRB BLZ DMA GRD GUY HTI JAM KNA LCA SUR TTO VCT';
const ARAB = 'ARE BHR COM DJI DZA EGY IRQ JOR KWT LBN LBY MAR MRT OMN PSE QAT SAU SDN SOM SYR TUN YEM', AMERICAS = '@North_America @South_America';
/** The multilateral treaties: common name, and who may join. open: country ids or @continents, minus ids after a '-'
 *  (treaties not listed here take no new members); org: only members of this organisation (all: every one of them).
 *  NATO is open to "any other European State" (Article 10); constitutionally neutral and micro-states are left out. */
const TREATIES: Record<string, { name: string; open?: string; org?: string; all?: boolean }> = {
  ATOP3075: { name: 'Rio Treaty', open: AMERICAS }, ATOP3130: { name: 'Western European Union' }, ATOP3150: { name: 'Organization of American States', open: AMERICAS },
  ATOP3180: { name: 'NATO', open: '@Europe TUR CYP GEO USA CAN -AUT -CHE -IRL -MLT -MDA -AND -LIE -MCO -SMR -VAT' },
  ATOP3205: { name: 'Arab League defence treaty', open: ARAB }, ATOP3895: { name: 'ECOWAS defence protocol', org: 'ECOWAS' },
  ATOP3900: { name: 'Organisation of Eastern Caribbean States' }, ATOP3995: { name: 'Arab Maghreb Union', open: 'DZA EGY LBY MAR MRT TUN' },
  ATOP4175: { name: 'EU mutual defence (TEU 42.7)', org: 'EU', all: true },
  ATOP4220: { name: 'CSTO', open: EX_SOVIET }, ATOP4400: { name: 'Commonwealth of Independent States', open: EX_SOVIET },
  ATOP4678: { name: 'Central American security treaty', open: 'BLZ CRI DOM GTM HND NIC PAN SLV' },
  ATOP4778: { name: 'Eastern Caribbean Regional Security System', open: CARIBBEAN },
  ATOP4945: { name: 'Central African mutual assistance pact', open: 'AGO BDI CAF CMR COD COG GAB GNQ RWA STP TCD' },
  ATOP4965: { name: 'Gulf Cooperation Council defence pact', open: 'ARE BHR KWT OMN QAT SAU JOR MAR YEM' }, // Jordan and Morocco were invited in 2011, Yemen applied
  ATOP4985: { name: 'SADC mutual defence pact', open: 'AGO BWA COD COM LSO MDG MOZ MUS MWI NAM SWZ SYC TZA ZAF ZMB ZWE' },
  ATOP5055: { name: 'African Union common defence pact', org: 'AU' },
  ATOP5090: { name: 'Great Lakes defence pact', open: 'AGO BDI CAF COD COG KEN RWA SDN SSD TZA UGA ZMB' },
  AES2023: { name: 'Alliance of Sahel States', open: 'BFA MLI NER TCD GIN TGO' }, // neighbours whose governments have shown interest
};

/** Position of a treaty in TREATIES (−1: not listed) and its name back; events store the number. */
const treatyIndex = (t: Treaty) => Object.keys(TREATIES).indexOf(t.id);
export const treatyName = (i: number): string | undefined => Object.values(TREATIES)[i]?.name;

/** May country c join treaty t? By the treaty's own rules, and never with a foreign army on its soil. */
export function mayJoin(st: WorldState, b: Baseline, c: number, t: Treaty): boolean {
  const r = TREATIES[t.id];
  if (!r || st.wars.some((w) => w.kind === 'interstate' && w.loc === c)) return false;
  if (r.org) return st.orgMember[c * st.nOrg + st.orgIds.indexOf(r.org)] === 1;
  // states born during a run are judged by their parent's place on the map
  const bc = b.countries[c], open = r.open?.split(' ') ?? [];
  return !open.includes(`-${bc.id}`) && (open.includes(bc.id) || open.includes(`@${bc.continent.replace(' ', '_')}`));
}

/** Treaties of an organisation follow its membership: leaving it ends them, and (all) joining it brings them. */
function syncWithOrganisation(st: WorldState, t: Treaty): void {
  const r = TREATIES[t.id];
  if (!r?.org) return;
  const o = st.orgIds.indexOf(r.org), status = (c: number) => st.orgMember[c * st.nOrg + o];
  t.members = Array.from({ length: st.n }, (_, c) => c).filter((c) => (t.members.includes(c) ? status(c) === 1 || status(c) === 2 : r.all && status(c) === 1));
}

/** Treaty label for display: the curated or common name, else the members. */
export function treatyLabel(t: Treaty, name: (c: number) => string): string {
  const known = t.label ?? TREATIES[t.id]?.name;
  if (known) return known;
  if (t.members.length === 2 && t.pledged) return `${name(t.pledged[0])}'s promise to defend ${name(t.members.find((m) => m !== t.pledged![0])!)}`;
  if (t.members.length === 2) return `${name(t.members[0])}–${name(t.members[1])} defence pact`;
  return `Defence treaty of ${t.members.slice(0, 2).map(name).join(', ')} and ${t.members.length - 2} others`;
}
