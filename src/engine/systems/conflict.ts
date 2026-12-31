// Armed conflict: monthly fighting for wars under way, yearly civil-war onsets (after diplomacy).
//
// Onset (yearly). Civil conflict: a country-year logit (population, income, electoral autocracy, unrest, religious
//   polarisation, youth bulge, conflict trap, neighbours at war); its constant is solved at t0 so the expected world rate
//   equals the UCDP rate of the 34 years before the start. Wars between states come out of crises (systems/crises.ts).
// Fighting (monthly). The score (−1..1) drifts with the balance of strength: military capital × reach (falls with
//   distance), defenders fight at home with an advantage, a government's strength scales with its legitimacy and
//   rebels' with unrest. Battle deaths per year are lognormal (a level drawn per war, a monthly AR(1) deviation);
//   combatants die among men 18-40, civilians across ages; refugees flee (systems/refugees.ts). Capital and productivity
//   are destroyed in proportion to the war load on the territory. Belligerents mobilise (military spending rises).
//   An attacker that is winning occupies part of the defender's territory, province by province from the border.
// Termination: Lomax hazard α/(τ + t) (long wars become ever less likely to end in any given month, as in UCDP),
//   raised when one side is clearly winning. Outcomes follow the score: victory, ceasefire on the current line
//   (occupied provinces change hands with their people, capital and output), imposed regime change, rebel victory
//   (regime change or autonomy), peace agreement, or fighting fading out.
// Nuclear use is possible only for a nuclear state whose own territory is heavily occupied or whose government a
//   foreign army is overthrowing; its consequences are catastrophic and global.
import type { Baseline } from '../types';
import type { Params } from '../params';
import { Rng } from '../rng';
import type { WorldState, War, SimEvent } from '../state';
import { alive, cohortIndex, AGES, heir, totalPop, defenders } from '../state';
import { parseDate } from '../calendar';
import { aggregate, gdpPppPc } from './demography';
import { youthShare } from './politics';
import { religionIndices } from './religion';
import { pairOf, type PairNet } from './diplomacy';
import { seizePower } from './parties';
import { exclusion, rebelGroup } from './ethnic';
import { newLeader } from './leaders';
import { labour } from './economy';
import { flee, movePeople } from './refugees';

const MONTH = 1 / 12;
const logistic = (x: number) => 1 / (1 + Math.exp(-x));
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Geography for fighting, derived from the baseline only (rebuilt identically on load and replay). */
export interface ConflictNet {
  dist: Float64Array;   // n × n centroid distance, km
  contig: Uint8Array;   // n × n land neighbours
  nbrs: number[][];     // land neighbours per country
  nuclear: Uint8Array;  // nuclear-armed states
  sealed: Uint8Array;   // states whose people cannot leave (every border closed)
  provNb: number[][];   // land-neighbouring provinces
  provW: Float64Array;  // province population at the start (relative weights for territory)
  provC: [number, number][]; // province centroids
}

export function buildConflictNet(b: Baseline): ConflictNet {
  const n = b.countries.length, idx = new Map(b.countries.map((c, k) => [c.id, k]));
  const dist = new Float64Array(n * n), contig = new Uint8Array(n * n), nbrs: number[][] = Array.from({ length: n }, () => []);
  const r = Math.PI / 180;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const [lo1, la1] = b.countries[i].geo.centroid, [lo2, la2] = b.countries[j].geo.centroid;
    const h = Math.sin(((la2 - la1) * r) / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(((lo2 - lo1) * r) / 2) ** 2;
    dist[i * n + j] = 2 * 6371 * Math.asin(Math.sqrt(h));
  }
  const owner = new Map(b.regions.map((rg) => [rg.id, rg.owner]));
  for (const rg of b.regions) {
    const i = rg.owner ? idx.get(rg.owner) : undefined;
    if (i === undefined) continue;
    for (const nb of rg.landNeighbors) {
      const o = owner.get(nb), j = o ? idx.get(o) : undefined;
      if (j !== undefined && j !== i && !contig[i * n + j]) { contig[i * n + j] = contig[j * n + i] = 1; nbrs[i].push(j); nbrs[j].push(i); }
    }
  }
  nbrs.forEach((l) => l.sort((x, y) => x - y));
  const nuclear = new Uint8Array(n), sealed = Uint8Array.from(b.countries, (c) => +b.meta.refugees.sealed.includes(c.id));
  for (const id of b.meta.conflict.nuclear) nuclear[idx.get(id)!] = 1;
  return { dist, contig, nbrs, nuclear, sealed, provNb: b.provinces.map((p) => p.nb), provW: Float64Array.from(b.provinces.map((p) => p.pop)), provC: b.provinces.map((p) => p.centroid) };
}

/** Land borders as they are now: those of the start, of whoever holds the land since, and those of provinces that changed hands. */
export function refreshBorders(st: WorldState, b: Baseline, net: ConflictNet): void {
  const n = st.n, fresh = buildConflictNet(b), join = (i: number, j: number) => { if (i >= 0 && j >= 0 && i !== j) net.contig[i * n + j] = net.contig[j * n + i] = 1; };
  net.contig.fill(0); net.dist.set(fresh.dist); net.nuclear.set(fresh.nuclear);
  const now = Array.from({ length: n }, (_, c) => heir(st, c));
  now.forEach((h, c) => { if (h !== c) { net.nuclear[h] = Math.max(net.nuclear[h], fresh.nuclear[c]); net.nuclear[c] = 0; } });
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (fresh.contig[i * n + j]) join(now[i], now[j]);
    if (now[i] !== i || now[j] !== j) { const k = now[i] * n + now[j]; if (now[i] !== now[j]) net.dist[k] = Math.min(net.dist[k], fresh.dist[i * n + j]); }
  }
  const own = st.provinceOwner, first = firstOwners(b);
  own.forEach((c, i) => { if (c !== first[i]) for (const j of net.provNb[i]) join(c, own[j]); });
  net.nbrs = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => j).filter((j) => net.contig[i * n + j]));
}
const firstOwners = (b: Baseline) => { const idx = new Map(b.countries.map((c, k) => [c.id, k])), of = new Map(b.regions.map((r) => [r.id, r.owner ? idx.get(r.owner) ?? -1 : -1])); return b.provinces.map((x) => of.get(x.region) ?? -1); };

/** Fighting power: arms (military capital, with a floor of 1% of GDP accumulated: SIPRI has no figure for some states at war, e.g.
 *  Syria) and the men to use them. Money buys no army where the young are gone. */
export const effMil = (st: WorldState, p: Params, c: number) =>
  Math.max(st.f.milCap[c], (0.01 * st.f.gdp[c]) / p.milDepreciation) ** (1 - p.conflict.fight.men) * (st.f.men[c] * st.g.milPerMan) ** p.conflict.fight.men;
export const reach = (net: ConflictNet, p: Params, n: number, c: number, loc: number) =>
  c === loc || net.contig[c * n + loc] ? 1 : 1 / (1 + net.dist[c * n + loc] / p.conflict.fight.reachKm);

function emit(st: WorldState, e: Omit<SimEvent, 'd'>) { st.events.push({ d: st.day, ...e }); }

/** 1 for the largest militaries, the only ones that can fight a country without a shared border (power projection). */
export function projectors(st: WorldState, p: Params): Uint8Array {
  const out = new Uint8Array(st.n);
  for (const c of Array.from({ length: st.n }, (_, k) => k).sort((x, y) => effMil(st, p, y) - effMil(st, p, x) || x - y).slice(0, p.conflict.interstate.projection)) out[c] = 1;
  return out;
}

/** 1 for countries fighting an interstate war. */
export function interstateFlags(st: WorldState): Uint8Array {
  const out = new Uint8Array(st.n);
  for (const w of st.wars) if (w.kind === 'interstate') { for (const c of w.a) out[c] = 1; for (const c of w.b) out[c] = 1; }
  return out;
}
const inCivilWar = (st: WorldState, c: number) => st.wars.some((w) => w.kind === 'civil' && w.loc === c);

// ------------------------------------------------------------------ onset scores

function civilZ(st: WorldState, p: Params, net: ConflictNet, c: number): number {
  const f = st.f, k = p.conflict.civil;
  const nbrWar = net.nbrs[c].some((j) => f.warLoad[j] > 0.5) ? 1 : 0;
  return k.pop * Math.log(totalPop(st, c) / 1e7) - k.income * Math.log(gdpPppPc(st, c) / 5000) + k.anocracy * (f.regime[c] === 1 ? 1 : 0) - k.liberal * (f.regime[c] === 3 ? 1 : 0)
    + k.unrest * (f.unrest[c] - 0.3) + k.polarisation * f.relPolar[c] + k.youth * (youthShare(st, c) - 0.3) + k.memory * f.warMem[c] + k.neighbour * nbrWar
    - p.education.civil * (f.eduYears[c] - 8) // schooling lowers civil-war risk beyond income (Thyne 2006)
    + ethnicZ(st, k, c);
}

/** Ethnic exclusion term of the civil-war log-odds. */
function ethnicZ(st: WorldState, k: Params['conflict']['civil'], c: number): number {
  const e = exclusion(st, c, k.downgradedYears);
  return k.powerless * e.powerless + k.discriminated * e.discriminated + k.downgraded * e.downgraded;
}

/** Nuclear umbrella: own arsenal (1) or a nuclear state's promise of defence (0.5). */
export function umbrella(st: WorldState, net: ConflictNet): Float64Array {
  const u = new Float64Array(st.n);
  for (let c = 0; c < st.n; c++) if (net.nuclear[c]) u[c] = 1;
  for (const t of st.treaties) if (defenders(t).some((m) => net.nuclear[m])) for (const m of t.members) u[m] = Math.max(u[m], 0.5);
  return u;
}

/** Additive constant at which a rate that rises with it reaches the target. */
export function solveOffset(rate: (c: number) => number, target: number): number {
  let lo = -40, hi = 20;
  for (let it = 0; it < 60; it++) {
    const mid = (lo + hi) / 2;
    if (rate(mid) > target) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

// ------------------------------------------------------------------ init

export function initConflict(st: WorldState, b: Baseline, p: Params, net: ConflictNet): void {
  const f = st.f, idx = new Map(b.countries.map((c, k) => [c.id, k])), C = b.meta.conflict;
  st.g.milPerMan = f.milCap.reduce((s, x) => s + x, 0) / f.men.reduce((s, x) => s + x, 0);
  for (const a of C.active) {
    const loc = idx.get(a.loc);
    if (loc === undefined) continue;
    const side = (l: string[]) => l.map((x) => idx.get(x)).filter((x): x is number => x !== undefined);
    const A = side(a.a), B = side(a.b).filter((x) => !A.includes(x));
    if (a.kind === 'interstate' && (!A.length || !B.length)) continue;
    st.wars.push({
      id: st.g.warSeq++, kind: a.kind, a: a.kind === 'civil' ? [loc, ...A.filter((x) => x !== loc)] : A, b: B, loc,
      start: parseDate(a.start), goal: a.goal, name: a.name, territory: a.territory ?? null, sev: Math.log(Math.max(25, a.deaths)), lvl: 0, score: 0,
      occ: 0, held: [], group: a.kind === 'civil' ? rebelGroup(st, loc, a.goal === 'territory') : -1,
      deaths: 0, rate: Math.max(25, a.deaths), peak: Math.max(25, a.deaths),
    });
    f.warMem[loc] = 1;
  }
  // shortcut: occupation is curated only for Russia-Ukraine; UCDP has no front lines. At the end of 2023 and of 2025 Russia held
  // most of Luhansk and Donetsk and much of Zaporizhzhia (Crimea and Sevastopol are already Russian provinces in
  // Natural Earth's admin-1 data); here those three provinces. Other wars start with no occupation.
  for (const w of st.wars) {
    if (w.kind !== 'interstate' || st.ids[w.a[0]] !== 'RUS' || st.ids[w.loc] !== 'UKR') continue;
    w.held = b.provinces.map((pr, i) => (st.provinceOwner[i] === w.loc && /Luhansk|Donetsk|Zaporizh/.test(pr.name) ? i : -1)).filter((i) => i >= 0);
    w.occ = heldShare(st, net, w);
  }
  // conflict trap: memory of internal conflicts that ended before the start
  for (const [id, last] of Object.entries(C.civil.lastYear)) {
    const c = idx.get(id);
    if (c !== undefined && !f.warMem[c]) f.warMem[c] = Math.exp(-(b.meta.referenceYear - last) / p.conflict.memoryYears);
  }
  updateWarLoad(st);
  for (let c = 0; c < st.n; c++) {
    f.warLoad0[c] = f.warLoad[c];
    const since = Math.min(st.day, ...st.wars.map((w) => (w.loc === c ? w.start : st.day)));
    f.warUsed[c] = f.warLoad[c] * (1 - Math.exp(-(st.day - since) / 365.25 / p.conflict.damage.adaptYears));
  }
  // onset constant: the expected world rate at t0 equals the UCDP rate
  const zc: number[] = [];
  for (let c = 0; c < st.n; c++) if (!inCivilWar(st, c) && totalPop(st, c) >= p.conflict.civil.minPop) zc.push(civilZ(st, p, net, c));
  st.g.offCivil = solveOffset((c) => zc.reduce((s, x) => s + p.conflict.civil.max * logistic(x + c), 0), p.conflict.civil.steady * C.civil.onsetsPerYear);
}

/** warLoad = ln(1 + battle deaths per person-year on the territory / 1e-4). */
function updateWarLoad(st: WorldState): void {
  const f = st.f;
  f.warLoad.fill(0);
  const rate = new Float64Array(st.n);
  for (const w of st.wars) rate[w.loc] += w.rate;
  for (let c = 0; c < st.n; c++) if (rate[c] > 0) f.warLoad[c] = Math.log1p(rate[c] / totalPop(st, c) / 1e-4);
}

// ------------------------------------------------------------------ people and territory

/** Remove n people from country c: combatants among men 18-40, civilians across all ages and both sexes. */
function kill(st: WorldState, c: number, n: number, combatants: boolean): void {
  const co = st.cohorts;
  if (combatants) {
    const o = cohortIndex(c, 1);
    let tot = 0;
    for (let x = 18; x <= 40; x++) tot += co[o + x];
    if (tot <= 0) return;
    const s = Math.min(0.5, n / tot);
    for (let x = 18; x <= 40; x++) co[o + x] *= 1 - s;
  } else {
    const P = totalPop(st, c);
    if (P <= 0) return;
    const s = Math.min(0.5, n / P);
    for (const sex of [0, 1]) { const o = cohortIndex(c, sex); for (let x = 0; x < AGES; x++) co[o + x] *= 1 - s; }
  }
}

// provinces per owner, rebuilt lazily whenever ownership may have changed (annexation, independence, load)
let ownedCache: { of: Int16Array; key: string; lists: number[][] } | null = null;
export function provincesOf(st: WorldState, c: number): number[] {
  const own = st.provinceOwner, key = `${st.n}:${st.day}:${st.events.length}`;
  if (!ownedCache || ownedCache.of !== own || ownedCache.key !== key) {
    const lists: number[][] = Array.from({ length: st.n }, () => []);
    for (let i = 0; i < own.length; i++) if (own[i] >= 0) lists[own[i]].push(i);
    ownedCache = { of: own, key, lists };
  }
  return ownedCache.lists[c] ?? [];
}

/** Share of loc's (start-of-history) population living in the provinces the attacker holds. */
function heldShare(st: WorldState, net: ConflictNet, w: War): number {
  let W = 0, H = 0;
  for (const i of provincesOf(st, w.loc)) W += net.provW[i];
  for (const i of w.held) H += net.provW[i];
  return W > 0 ? H / W : 0;
}

/** Move the front so the provinces held approximate the occupied share: advance from the border (provinces touching
 *  the attacker's territory or what it already holds, most-surrounded first), retreat in reverse order of capture. */
function updateHeld(st: WorldState, net: ConflictNet, w: War): void {
  const own = st.provinceOwner, loc = w.loc;
  w.held = w.held.filter((i) => own[i] === loc);
  const mine = provincesOf(st, loc);
  let W = 0;
  for (const i of mine) W += net.provW[i];
  if (W <= 0) { w.held.length = 0; return; }
  const held = new Set(w.held), side = new Set(w.kind === 'interstate' ? w.a : []); // rebels have no territory outside
  const home = w.kind === 'civil' && w.group != null && w.group >= 0 ? new Set(st.groups[w.group].home) : null; // rebels gain most easily at home
  // separatists never take the heartland (the most populous province); rebels fighting for the government may
  let capital = -1;
  if (w.kind === 'civil' && w.goal === 'territory') for (const i of mine) if (capital < 0 || net.provW[i] > net.provW[capital]) capital = i;
  let share = w.held.reduce((s, i) => s + net.provW[i], 0) / W;
  while (w.held.length && share - w.occ > net.provW[w.held[w.held.length - 1]] / W / 2) { const i = w.held.pop()!; held.delete(i); share -= net.provW[i] / W; }
  if (w.occ <= share) return; // the front holds: nothing to take this month
  for (let guard = 0; guard < 400; guard++) {
    let best = -1, bestScore = 0;
    for (const i of mine) {
      if (held.has(i) || i === capital) continue;
      let sc = 0;
      for (const j of net.provNb[i]) if (held.has(j) || side.has(own[j])) sc++;
      if (sc && home?.has(i)) sc += 3;
      if (sc > bestScore) { best = i; bestScore = sc; }
    }
    if (best < 0 && w.kind === 'civil') best = rebelSeed(st, net, w, held);
    if (best < 0) { // no land front (across the sea): the province nearest the attacker's territory
      let d = Infinity;
      const ac = net.provC.filter((_, i) => side.has(own[i]));
      for (const i of mine) if (!held.has(i)) for (const [lo, la] of ac) {
        const dd = (net.provC[i][0] - lo) ** 2 + (net.provC[i][1] - la) ** 2;
        if (dd < d) { d = dd; best = i; }
      }
    }
    if (best < 0 || w.occ - share <= net.provW[best] / W / 2) break;
    w.held.push(best); held.add(best); share += net.provW[best] / W;
  }
}

/** Where a rebellion takes hold: the province farthest from the country's most populous one (the periphery). */
function rebelSeed(st: WorldState, net: ConflictNet, w: War, held: Set<number>): number {
  const mine = provincesOf(st, w.loc);
  let core = -1, best = -1, d = -1;
  for (const i of mine) if (core < 0 || net.provW[i] > net.provW[core]) core = i;
  if (core < 0) return -1;
  const [lo0, la0] = net.provC[core], k = Math.cos((la0 * Math.PI) / 180);
  // a rebellion rooted in an ethnic group starts in its homeland
  const home = w.group != null && w.group >= 0 ? new Set(st.groups[w.group].home) : null;
  const inHome = home && mine.some((i) => home.has(i) && !held.has(i) && i !== core);
  for (const i of mine) {
    if (held.has(i) || i === core || (inHome && !home!.has(i))) continue;
    const dd = ((net.provC[i][0] - lo0) * k) ** 2 + (net.provC[i][1] - la0) ** 2;
    if (dd > d) { d = dd; best = i; }
  }
  return best;
}

/** Territory changes hands: a share of the population, capital and output moves from `from` to `to`.
 *  Public debt stays with the state that owed it. Productivity becomes the average of old and new land, so that output is the
 *  sum of both. Returns the number of people moved. */
export function transferTerritory(st: WorldState, p: Params, from: number, to: number, share: number): number {
  const f = st.f, a = p.alpha, L = labour(st, to), gain = share * labour(st, from), YA = (c: number, k: number, l: number) => f.A[c] * k ** a * l ** (1 - a);
  if (f.K[to] > 0 && L > 0) {
    const both = YA(to, f.K[to], L) + YA(from, share * f.K[from], gain), was = f.A[to];
    f.A[to] = both / ((f.K[to] + share * f.K[from]) ** a * (L + gain) ** (1 - a)); f.trend[to] += Math.log(f.A[to] / was);
  }
  const moved = movePeople(st, from, to, share * totalPop(st, from));
  for (const k of ['K', 'gdp', 'gdpPrevQ', 'gdpPrevY', 'foodCap', 'foodPot', 'workPrev', 'peoplePrev', 'pop0', 'popPeak'] as const) { const m = f[k][from] * share; f[k][from] -= m; f[k][to] += m; }
  aggregate(st, from); aggregate(st, to);
  religionIndices(st, from); religionIndices(st, to);
  return moved;
}

// ------------------------------------------------------------------ monthly fighting

/** Military aid to `lead` from non-belligerents that trust it much more than its enemy. */
function aid(st: WorldState, p: Params, pn: PairNet, w: War, lead: number, enemy: number): number {
  const A = p.conflict.aid;
  let s = 0;
  for (const q of pn.of[lead]) {
    const m = pn.i[q] === lead ? pn.j[q] : pn.i[q];
    if (w.a.includes(m) || w.b.includes(m)) continue;
    const qe = pairOf(pn, st.n, m, enemy), d = st.pair.trust[q] - (qe >= 0 ? st.pair.trust[qe] : 0);
    if (d > A.min) s += A.share * (d - A.min) * effMil(st, p, m);
  }
  return s;
}

function strength(st: WorldState, p: Params, net: ConflictNet, pn: PairNet, w: War): [number, number] {
  const f = st.f, F = p.conflict.fight, n = st.n;
  let A = 0, B = 0;
  if (w.kind === 'civil') {
    for (const c of w.a) A += effMil(st, p, c) * reach(net, p, n, c, w.loc) * (c === w.loc ? 0.5 + f.legit[c] : 0.5);
    B = F.rebelBase * effMil(st, p, w.loc) * (0.5 + f.unrest[w.loc]) * (1 + F.rebelTerritoryStrength * w.occ); // territory brings recruits and revenue
    for (const c of w.b) B += 0.5 * effMil(st, p, c) * reach(net, p, n, c, w.loc); // backers send aid and advisers, not armies
  } else {
    for (const c of w.a) A += effMil(st, p, c) * reach(net, p, n, c, w.loc);
    for (const c of w.b) B += effMil(st, p, c) * reach(net, p, n, c, w.loc) * (c === w.loc ? F.home : 1);
    A += aid(st, p, pn, w, w.a[0], w.b[0]); B += aid(st, p, pn, w, w.b[0], w.a[0]);
  }
  return [A, B];
}

function changeGovernment(st: WorldState, p: Params, c: number) {
  const f = st.f;
  newLeader(st, p, c);
  f.govYears[c] = 0; f.govTerms[c] = 0; f.approval[c] = 0.5; f.legit[c] = Math.min(f.legit[c], 0.4);
}

/** Rebels who won a war over territory ask for a state of their own (handled by the simulation, which owns the
 *  structures a new country must be added to). */
export interface SecessionRequest { parent: number; provinces: number[]; share: number; u: number; territory: string | null; group: number }

/** A country that stops existing (carried out by systems/states.ts). */
export interface EndRequest { end: number; to: number; how: 'conquest' | 'union' | 'empty' }

function endWar(st: WorldState, p: Params, net: ConflictNet, pn: PairNet, w: War, u: number, out: (SecessionRequest | EndRequest)[], uSec = 1, forceCeasefire = false): void {
  const f = st.f, x = { score: w.score, deaths: w.deaths, years: (st.day - w.start) / 365.25, occ: w.occ, id: w.id, group: w.group ?? -1 };
  const loser = w.loc, att = w.a[0], O = p.conflict.outcome;
  if (w.kind === 'civil') {
    if (w.score > O.victory) emit(st, { k: 'civil_war_won', c: loser, v: w.deaths, x });
    else if (w.score < -O.victory) {
      if (w.goal === 'government') {
        const democratic = u < 0.25;
        emit(st, { k: 'rebels_won', c: loser, v: democratic ? 1 : 0, x });
        changeGovernment(st, p, loser);
        // the rebels' group takes power; the groups that held it lose it
        if (w.group != null && w.group >= 0 && st.groups[w.group].c === loser) {
          for (const g of st.groups) if (g.c === loser && g.status >= 3) { g.status = 1; g.down = st.day; }
          st.groups[w.group].status = 3;
        }
        if (democratic) { f.regime[loser] = 2; f.demo[loser] = Math.max(f.demo[loser], 0.5); f.nextElection[loser] = st.day + 365; }
        else { f.regime[loser] = 0; f.demo[loser] *= 0.6; f.nextElection[loser] = -1; seizePower(st, loser, false); }
      } else {
        const share = heldShare(st, net, w);
        if (w.held.length && share >= 0.005 && uSec < O.secession) out.push({ parent: loser, provinces: w.held.slice(), share, u, territory: w.territory ?? null, group: w.group ?? -1 });
        else {
          emit(st, { k: 'autonomy_won', c: loser, v: w.deaths, x }); f.unrest[loser] = Math.max(0.05, f.unrest[loser] * 0.8);
          if (w.group != null && w.group >= 0) st.groups[w.group].aut = 1;
        }
      }
    } else if (u < O.peace) {
      emit(st, { k: 'peace_deal', c: loser, v: w.deaths, x });
      // settlements of separatist wars usually grant self-rule; of wars over government, a share of power
      if (w.group != null && w.group >= 0 && st.groups[w.group].c === loser) { if (w.goal === 'territory') st.groups[w.group].aut = 1; else st.groups[w.group].status = Math.max(2, st.groups[w.group].status); }
      f.demo[loser] = Math.min(0.95, f.demo[loser] + 0.02); f.unrest[loser] = Math.max(0.05, f.unrest[loser] * 0.8);
    } else emit(st, { k: 'conflict_faded', c: loser, v: w.deaths, x });
  } else {
    const ceasefire = forceCeasefire || Math.abs(w.score) <= O.victory;
    if (!ceasefire && w.score > 0) emit(st, { k: 'war_won', c: att, o: loser, v: w.deaths, x });
    else if (!ceasefire) emit(st, { k: 'war_won', c: loser, o: att, v: w.deaths, x });
    else emit(st, { k: 'ceasefire', c: att, o: loser, v: w.deaths, x });
    // a country overrun as a whole: swallowed, or given a new government. Its neighbour does the first, a distant power the second
    const whole = w.held.length > 0 && w.held.length === provincesOf(st, loser).length, taken = !ceasefire && w.score > 0 && (whole || w.occ >= O.overrun);
    const swallowed = taken && u < (net.contig[att * st.n + loser] ? O.swallow : 0);
    if (swallowed) out.push({ end: loser, to: att, how: 'conquest' });
    // the attacker keeps what it holds unless it lost; a victorious attacker fighting over government imposes one
    if (!taken && !whole && w.held.length && w.occ >= 0.05 && (ceasefire || w.score > 0) && w.goal === 'territory') { // small gains are handed back in the settlement
      const share = heldShare(st, net, w), provinces = w.held.length;
      for (const i of w.held) st.provinceOwner[i] = att;
      const moved = transferTerritory(st, p, loser, att, share);
      emit(st, { k: 'territory_annexed', c: att, o: loser, v: moved, x: { ...x, share, provinces } });
      const q = pairOf(pn, st.n, att, loser); // the land is taken, not forgotten
      if (q >= 0) st.pair.claim[q] = Math.max(st.pair.claim[q], p.diplomacy.disputes.lost);
    }
    if (!swallowed && !ceasefire && w.score > 0 && (taken || w.goal === 'government')) {
      emit(st, { k: 'regime_imposed', c: att, o: loser, x });
      changeGovernment(st, p, loser);
      f.demo[loser] = (f.demo[loser] + f.demo[att]) / 2;
      f.regime[loser] = f.demo[loser] > 0.5 ? 2 : f.demo[att] > 0.5 ? 1 : 0;
    }
  }
  st.wars.splice(st.wars.indexOf(w), 1);
}

function nuclearStrike(st: WorldState, p: Params, user: number, target: number, w: War): void {
  const N = p.conflict.nuclear, f = st.f;
  const dead = N.killShare * totalPop(st, target);
  kill(st, target, dead, false); aggregate(st, target);
  f.K[target] *= 1 - N.capital; f.A[target] *= 1 - N.tfp;
  st.g.oilLn += N.oilShock;
  for (let c = 0; c < st.n; c++) { f.cycle[c] -= 0.02; f.unrest[c] = Math.min(0.99, f.unrest[c] + 0.05); }
  emit(st, { k: 'nuclear_strike', c: user, o: target, v: dead, x: { score: w.score, occ: w.occ } });
}

export function conflictMonthly(st: WorldState, p: Params, rng: Rng, net: ConflictNet, pn: PairNet): (SecessionRequest | EndRequest)[] {
  const secessions: (SecessionRequest | EndRequest)[] = [];
  const f = st.f, P = p.conflict, n = st.n, M = P.mobilise;
  const belligerent = new Uint8Array(n), home = new Uint8Array(n), warBudget = new Float64Array(n);
  for (const w of st.wars.slice()) {
    // fixed draws per war per month
    const u1 = rng.normal(), u2 = rng.normal(), uEnd = rng.next(), uOut = rng.next(), uNuc = rng.next(), uRet = rng.next(), uSec = rng.next();
    const [A, B] = strength(st, p, net, pn, w);
    const bal = A + B > 0 ? (A - B) / (A + B) : 0;
    // a side many times stronger overruns the other within months (Kuwait 1990, Iraq 2003)
    const rout = w.kind === 'interstate' ? P.fight.rout * Math.max(0, Math.abs(bal) - 0.7) / 0.3 : 0;
    w.score = clamp(w.score + P.fight.kappa * (1 + rout) * bal * MONTH + P.fight.noise * Math.sqrt(MONTH) * u1, -1, 1);
    w.lvl = P.deaths.lvlRho * w.lvl + P.deaths.lvlSd * u2;
    // no war burns at the same heat for decades: its intensity wanders around what is usual, as widely as wars differ
    const [usual, sd] = w.kind === 'civil' ? [P.deaths.civilMedian, P.deaths.civilSd] : [P.deaths.interMedian, P.deaths.interSd], back = MONTH / P.deaths.sevYears;
    w.sev += (Math.log(usual) - w.sev) * back + sd * Math.sqrt(2 * back) * u2;
    const wasMinor = w.peak < 1000;
    // at most maxDeathShare of the population a year (Syria's worst years ≈ 0.35%, Ukraine 2023 ≈ 0.2%)
    w.rate = Math.min(Math.exp(w.sev + w.lvl), P.damage.maxDeathShare * totalPop(st, w.loc)); w.peak = Math.max(w.peak, w.rate);
    if (w.kind === 'civil' && wasMinor && w.peak >= 1000) emit(st, { k: 'civil_war_escalated', c: w.loc, v: w.rate });
    const md = w.rate * MONTH;
    w.deaths += md;
    if (w.kind === 'interstate') { w.occ = clamp(w.occ + P.fight.occSpeed * (1 + 2 * rout) * w.score * MONTH, 0, Math.max(w.occ, bal > 0.6 ? 1 : P.fight.maxOccupation)); updateHeld(st, net, w); }
    else {
      // rebel-held territory: grows with the rebels' fortunes and the war's intensity, relaxes over ~6 months
      // insurgencies below civil-war scale hold no territory; separatists hold at most their region (maxSeparatist)
      const target = w.peak < 1000 ? 0 : Math.min(w.goal === 'territory' ? P.fight.maxSeparatist : 1, P.fight.rebelTerritory / (1 + Math.exp(3 * w.score)) * Math.sqrt(Math.min(1, w.rate / 1000)));
      w.occ += (target - w.occ) * (1 - Math.exp(-MONTH / 0.5));
      updateHeld(st, net, w);
      // the state loses output, taxes and authority over what the rebels hold
      f.cycle[w.loc] -= P.damage.rebelOutput * w.occ * MONTH;
      f.legit[w.loc] = Math.max(0.02, f.legit[w.loc] - P.damage.rebelLegitimacy * w.occ * MONTH);
    }
    // casualties: in civil wars all on the territory; in interstate wars split by the other side's strength
    if (w.kind === 'civil') kill(st, w.loc, md, true);
    else {
      const sa = A + B > 0 ? B / (A + B) : 0.5;
      kill(st, w.a[0], md * sa, true); kill(st, w.loc, md * (1 - sa), true);
    }
    kill(st, w.loc, md * P.damage.civiliansPerDeath, false);
    if (!net.sealed[w.loc]) flee(st, p, net.dist, net.contig, w.loc, w.kind === 'civil' ? -1 : w.a[0], md);
    for (const c of w.a) belligerent[c] = 1;
    for (const c of w.b) belligerent[c] = 1;
    home[w.loc] = 1;
    if (w.kind === 'interstate') for (const c of [...w.a, ...w.b]) warBudget[c] = Math.max(warBudget[c], M.base + (c === w.loc ? M.home * Math.min(1, f.warLoad[c] / 3) : 0));
    else if (w.peak >= 1000) warBudget[w.loc] = Math.max(warBudget[w.loc], f.milex0[w.loc] + M.civil * Math.min(1, f.warLoad[w.loc] / 3));
    // nuclear use by a nuclear defender facing occupation or a foreign-imposed change of government
    if (w.kind === 'interstate' && net.nuclear[w.loc] && (w.occ > P.nuclear.occupied || (w.goal === 'government' && w.score > 0.7)) && uNuc < P.nuclear.useMonthly) {
      nuclearStrike(st, p, w.loc, w.a[0], w);
      if (net.nuclear[w.a[0]] && uRet < P.nuclear.retaliate) nuclearStrike(st, p, w.a[0], w.loc, w);
      w.occ = 0; w.held = [];
      endWar(st, p, net, pn, w, uOut, secessions, 1, true);
      continue;
    }
    const t = (st.day - w.start) / 365.25, D = P.duration;
    const h = (w.kind === 'civil' ? D.civilAlpha / (D.civilTau + t) : D.interAlpha / (D.interTau + t)) * (1 + D.decisive * w.score * w.score)
      // nobody fights for ever: people tire, and men of fighting age run out; a country overrun has lost
      + D.weary * Math.min(1, t / 10) + D.bled * w.deaths / Math.max(1, Math.min(f.men[w.a[0]], f.men[w.loc])) + (w.kind === 'interstate' && w.occ > P.outcome.overrun ? 12 : 0);
    if (uEnd < 1 - Math.exp(-h * MONTH)) endWar(st, p, net, pn, w, uOut, secessions, uSec);
  }
  for (let c = 0; c < n; c++) if (home[c] || belligerent[c]) aggregate(st, c);
  updateWarLoad(st);
  const mem = Math.exp(-MONTH / P.memoryYears);
  for (const k of st.crises) if (k.level >= 2) for (const c of [k.a, k.b]) warBudget[c] = Math.max(warBudget[c], f.milex0[c] + M.crisis);
  for (let c = 0; c < n; c++) {
    f.warMem[c] = home[c] ? 1 : f.warMem[c] * mem;
    const hit = Math.max(0, f.warLoad[c] - f.warUsed[c]) * MONTH;
    if (hit > 0) { f.K[c] *= Math.exp(-P.damage.capital * hit); f.A[c] *= Math.exp(-P.damage.tfp * hit); }
    f.warUsed[c] += (f.warLoad[c] - f.warUsed[c]) * (1 - Math.exp(-MONTH / P.damage.adaptYears));
    // mobilisation: belligerents raise military spending; afterwards it returns to the peacetime level
    const target = Math.max(f.milex0[c], warBudget[c]);
    f.milexShare[c] += (target - f.milexShare[c]) * (1 - Math.exp(-MONTH / (target > f.milexShare[c] ? M.years : M.demobYears)));
  }
  return secessions;
}

// ------------------------------------------------------------------ yearly onsets

export function conflictYearly(st: WorldState, p: Params, rng: Rng, net: ConflictNet): void {
  const f = st.f, P = p.conflict, n = st.n;
  // civil conflicts: every country draws the same numbers whatever happens (keeps branches comparable)
  for (let c = 0; c < n; c++) {
    const u = rng.next(), uSev = rng.normal(), uGoal = rng.next();
    if (inCivilWar(st, c) || totalPop(st, c) < P.civil.minPop) continue;
    const z = civilZ(st, p, net, c) + st.g.offCivil;
    if (u >= P.civil.max * logistic(z)) continue;
    const sev = Math.log(P.deaths.civilMedian) + P.deaths.civilSd * uSev;
    // separatism needs a people with a homeland: likelier where an excluded group has one
    const homeland = rebelGroup(st, c, true), territorial = uGoal < P.civil.territorial[homeland >= 0 ? 0 : 1];
    const group = territorial ? homeland : rebelGroup(st, c, false);
    st.wars.push({ id: st.g.warSeq++, kind: 'civil', a: [c], b: [], loc: c, start: st.day, goal: territorial ? 'territory' : 'government', name: null,
      sev, lvl: 0, score: 0, occ: 0, held: [], deaths: 0, rate: Math.exp(sev), peak: Math.exp(sev), group });
    f.warMem[c] = 1;
    emit(st, { k: 'civil_war_started', c, v: Math.exp(sev), x: { unrest: f.unrest[c], income: gdpPppPc(st, c), regime: f.regime[c], polar: f.relPolar[c], hazard: P.civil.max * logistic(z), group } });
  }
}

function enlist(st: WorldState, side: number[], m: number, enemy: number, lead: number, trust: number, chance?: number): void {
  side.push(m);
  emit(st, { k: 'war_joined', c: m, o: enemy, x: { trust, ally: lead, ...(chance && { chance }) } });
}
function enemies(st: WorldState, p: Params, pn: PairNet, x: number, y: number): void {
  const q = pairOf(pn, st.n, x, y);
  if (q >= 0) { st.pair.grievance[q] += p.conflict.allies.grievance; st.pair.trust[q] = Math.max(-1, st.pair.trust[q] - 0.3); }
}

/** c enters a war between two other states on the side of `lead`. */
export function joinWar(st: WorldState, p: Params, pn: PairNet, w: War, c: number, lead: number): void {
  const [side, other] = w.a.includes(lead) ? [w.a, w.b] : [w.b, w.a], q = pairOf(pn, st.n, c, lead);
  enlist(st, side, c, other[0], lead, q >= 0 ? st.pair.trust[q] : 0);
  for (const y of other) enemies(st, p, pn, c, y);
}

/** How the war goes for the side of c, −1 (losing) to 1 (winning). */
export const fortunes = (w: War, c: number) => (w.a.includes(c) ? w.score : -w.score);

/** Two states agree to stop where the armies stand. */
export const makePeace = (st: WorldState, p: Params, net: ConflictNet, pn: PairNet, w: War): void => endWar(st, p, net, pn, w, 0, [], 1, true);

/** c gives up a war between states: a helper goes home, an attacker leaves what it holds, a defender accepts the attacker's terms. */
export function giveUp(st: WorldState, p: Params, net: ConflictNet, pn: PairNet, w: War, c: number): void {
  const side = w.a.includes(c) ? w.a : w.b;
  if (side[0] !== c) { side.splice(side.indexOf(c), 1); emit(st, { k: 'war_left', c, o: side[0], x: { id: w.id } }); return; }
  w.score = side === w.a ? -1 : 1;
  if (side === w.a) { w.occ = 0; w.held = []; }
  endWar(st, p, net, pn, w, 0, []);
}

/** att goes to war with def. backer: a great power that already stood behind def in the crisis (−1 if none). */
export function startWar(st: WorldState, p: Params, net: ConflictNet, pn: PairNet, att: number, def: number, backer: number, rng: Rng, why: Record<string, number>): void {
  const P = p.conflict, n = st.n, f = st.f, sev = Math.log(P.deaths.interMedian) + P.deaths.interSd * rng.normal(), fighting = interstateFlags(st), q = pairOf(pn, n, att, def);
  const w: War = { id: st.g.warSeq++, kind: 'interstate', a: [att], b: [def], loc: def, start: st.day, goal: net.contig[att * n + def] ? 'territory' : 'government',
    name: null, sev, lvl: 0, score: 0, occ: 0, held: [], deaths: 0, rate: Math.exp(sev), peak: Math.exp(sev) };
  emit(st, { k: 'war_started', c: att, o: def, v: Math.exp(sev), x: { trust: st.pair.trust[q], grievance: st.pair.grievance[q], ...why } });
  // allies who promised it honour defence treaties with a probability rising in trust; members of a treaty with both sides stay out
  for (const [side, enemy, pJoin] of [[w.b, att, P.allies.join], [w.a, def, P.allies.attackerJoin]] as const) {
    const lead = side[0], cand = new Set<number>();
    const bilateral = new Set<number>();
    for (const t of st.treaties) if (t.members.includes(lead) && !t.members.includes(enemy)) for (const m of defenders(t)) { cand.add(m); if (t.members.length === 2) bilateral.add(m); }
    for (const m of [...cand].sort((x, y) => x - y)) {
      const um = rng.next();
      if (m === att || m === def || w.a.includes(m) || w.b.includes(m) || fighting[m] || m === st.g.player) continue; // a player is not dragged in
      const qm = pairOf(pn, n, m, lead), tr = qm >= 0 ? st.pair.trust[qm] : 0;
      const pm = ((1 + tr) / 2) * (m === backer ? P.allies.backer : pJoin * reach(net, p, n, m, w.loc) * (bilateral.has(m) ? 1 : P.allies.multilateral));
      if (um < pm) { fighting[m] = 1; enlist(st, side, m, enemy, lead, tr, pm); }
    }
  }
  for (const x of w.a) for (const y of w.b) enemies(st, p, pn, x, y);
  f.approval[att] = Math.min(0.98, f.approval[att] + P.rally); f.approval[def] = Math.min(0.98, f.approval[def] + P.rally);
  st.wars.push(w);
}
