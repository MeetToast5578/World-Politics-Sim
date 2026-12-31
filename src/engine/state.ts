// World state: struct-of-arrays. Every per-country dynamic variable is one Float64Array indexed by country.
// All mutable simulation state lives in WorldState so that save / load / hash / replay are complete by construction.
import type { Baseline } from './types';
import { parseDate } from './calendar';
import type { NewState } from './systems/secession';

export const FIELDS = [
  // demography: broad-age aggregates (derived from cohorts), vital rates, life-table and fertility parameters
  'p0', 'p1', 'p2', 'tfr', 'lifeExp', 'e0F', 'e0M', 'u5F', 'u5M', 'srb', 'mab', 'fertK',
  'silA1F', 'silA2F', 'silA1M', 'silA2M', 'births', 'deaths', 'netMig', 'phase3Years',
  // tfrLong: ln of the fertility it settles at; migration: what of its leaving and its pull has no reason in the model (ln), arrivals
  // a year over the people there (a five-year average) and at the start
  'tfrLong', 'leaveResid', 'drawResid', 'arrivals', 'arrivals0',
  'tfrResid', 'e0FResid', 'e0MResid', 'u5FResid', 'u5MResid', 'mabResid', 'urban',
  // economy (constant base-year USD, annualised flows)
  // trend: ln of the productivity its partners expect: grows as usual, takes years to follow a jump
  'gdp', 'gdpPrevQ', 'gdpPrevY', 'trend', 'K', 'A', 'tfpDrift', 'cycle', 'gap', 'cycleSd', 'sInv', 'sStruct', 'invResid', 'pppRatio', 'unemp', 'unempStar',
  'lfRate', 'negQ', 'absorb', 'inflation', 'piE', 'oilExp', 'rents', 'agriShare', 'indShare', 'agriResid', 'indResid', 'tradeShare',
  // public finance
  // levers: rev0 (tax take the government aims for), pb0 (primary balance it aims for without debt), milex0 (peacetime army budget);
  // revShare, civShare, milexShare: taxes, civil and military spending now (shares of GDP); *Used: the level people and
  // firms are used to; *Ref: the level the economy's growth has settled to
  'debt', 'revShare', 'civShare', 'pb0', 'debtRatio0', 'revUsed', 'civUsed', 'milUsed', 'revRef', 'civRef',
  'shutOut', // years until lenders return after a default
  // held: levers fixed by an order (bits, see HELD in systems/budget.ts); civGoal: the civil spending ordered
  'held', 'civGoal',
  'riskFrom', // the country it is likeliest to clash with, −1 if none
  // military
  // risk: chance of armed clashes within a year as the government sees it
  'milexShare', 'milCap', 'afRate', 'milex0', 'risk',
  // armed conflict: warLoad = log(1 + battle deaths per person-year on the territory / 1e-4); warMem: conflict-trap memory;
  // warUsed: the warLoad the economy has adapted to
  'warLoad', 'warLoad0', 'warUsed', 'warMem',
  // religion (indices of the composition in WorldState.religion)
  'relFrac', 'relPolar', 'secCeil',
  // politics
  // eroded: what this government has taken from democracy (index points)
  'demo', 'demo0', 'regime', 'approval', 'legit', 'legit0', 'perf', 'unrest', 'unrest0', 'ideology', 'govYears', 'govTerms',
  'nextElection', 'termYears', 'coupMem', 'eroded', 'growthEma', 'growthLong', 'misery0', 'youth0', 'polar0', 'rev0',
  // parties (systems/parties.ts): vote shares of the eight families, governing family (−1 military, −2 council),
  // governing coalition (bitmask), dominant religion family code, proportional representation (1) or not (0)
  'v0', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'govLead', 'govMask', 'relFam', 'propRep',
  // 1 while the real party that governed at the start (baseline rulingParty) is still in power
  'realParty',
  // leader (systems/leaders.ts): birth day, day in office, 1 while the real leader of the start is still in office
  'leaderBorn', 'leaderSince', 'leaderReal',
  // diplomacy: foreign-policy (UN voting) position, sanction pressure (share of world GDP sanctioning, × intensity)
  'fp', 'fp0', 'sanctionLoad', 'demoPrevY', 'unSanction',
  // education (systems/education.ts): adults' mean years of schooling (25+) and its start value, children's expected years
  // and residual, expected years ~15 years ago (pipeline), schooling of this year's 25-year-olds, test scores of pupils
  // and of the adult population, test-score residual
  // inequality and poverty (systems/poverty.ts): Gini (0-100) and its start value, log survey income per unit of GDP,
  // share of people below the poverty line and its start value
  'gini', 'gini0', 'povM', 'poverty', 'poverty0',
  // banking crises (systems/finance.ts): years into the current crisis (0 none), day the last one started
  'crisis', 'crisisLast',
  'eduYears', 'eduYears0', 'eduExp', 'eduExpResid', 'eduPipe', 'eduEntry0', 'learn', 'learnAdult', 'learnResid',
  // ageing (economy.ts): over-65s at work (share), old people per worker at the start and last year, extra spending on them (share of
  // GDP), what was cut from their pensions and what of it they are used to; workers last year; institutions beyond what income explains
  'oldWork', 'old0', 'oldPrev', 'elder', 'elderCut', 'elderUsed', 'workPrev', 'peoplePrev', 'pop0', 'instResid',
  // the best income in living memory (ln GDP per person, fading), as people compare
  'best',
  // the planet (systems/earth.ts): average temperature, share of people below 5 m, dry (uses more water than falls), what
  // El Niño did to this year's harvest (ln), this year's and last year's harvest (1 = normal), share of the people living off fields that failed; Mcal the fields give
  // in a normal year and could give at best; kcal a person needs a day (feed included) and at the start, income at the start;
  // share of GDP it can spend on food from abroad, net sales of food (share of GDP), share of a bare diet missing;
  // kg of CO2 per dollar; grief: share of the people lately killed by disasters, hunger, disease and war (fades in years)
  'temp', 'low', 'dry', 'nino', 'harvest', 'harvestPrev', 'parched', 'foodCap', 'foodPot', 'foodNeed', 'foodNeed0', 'incomeFood',
  'foodPay', 'foodBill', 'hunger', 'co2Int', 'grief',
  // the state itself (systems/states.ts): into: who took it in (country index + 1; 0: it exists); failed: years since it stopped working
  // (0: it works); popPeak: most people it ever had; men: men of 18 to 40
  'into', 'failed', 'popPeak', 'men',
  // governance (static in Phase 1, WGI scale ≈ -2.5..2.5)
  'wgiVoice', 'wgiStability', 'wgiEffectiveness', 'wgiRuleOfLaw', 'wgiCorruption',
] as const;
export type Field = (typeof FIELDS)[number];

/** World-level variables (not per country). */
// oilLn: log real oil price relative to baseline; oilDln: its last quarterly change; demand: world output relative to trend (log)
// coupBase and off*: hazard offsets solved at t0 so world event rates match observed base rates
// offCivil: civil-conflict onset; offWar: how readily governments escalate a crisis (same method); warSeq, crisisSeq: next ids
// ethIn, ethEx: normalisers that make the groups' inclusion and exclusion hazards average to EPR's rates at t0
export const GLOBALS = ['oilLn', 'oilDln', 'demand', 'coupBase', 'offCrisis', 'offSanction', 'offJoin', 'offLeave', 'offPact', 'offCivil', 'offWar', 'milNorm', 'warSeq', 'crisisSeq', 'player', // player: the country somebody else decides for, −1 if none
   'ethIn', 'ethEx', 'offBank', 'finCycle',
  // demoTide: how fast democracy spreads (+) or retreats (-) worldwide, index points a year
  // knowledge: ln productivity of the best and the people who find ideas, at the start; good and bad spells of invention (ln)
  'lnAf0', 'minds0', 'demoTide', 'wave', 'instA', 'instB',
  // states: constants of the chances to fail and to join another country; milPerMan: arms per man of fighting age in the world at the start
  'offFail', 'offUnion', 'milPerMan', 'warming0',
  // the planet: °C above 1850-1900, sea level above the start (m), Gt CO2 a year now and at the start, how fast economies get
  // cleaner in the end (drawn per world), El Niño index this and last year, sunlight lost to eruptions (as ln harvest); world
  // food stores (share of a year's needs), ln food price and its last change; an epidemic under way (share killed), who it kills, its year
  'warming', 'sea', 'emitted', 'emitted0', 'decarb', 'enso', 'ensoPrev', 'dim', 'foodStock', 'foodPrice', 'foodDln', 'foodScale', 'plague', 'plagueOld', 'plagueYear'] as const;

/** Per-pair diplomatic state (pair list in systems/diplomacy.ts PairNet; i < j). sancIJ: sanctions by i on j;
 *  claim: weight of a quarrel no settlement has ended (0 none, 1 a claim to the whole country). */
export const PAIR_FIELDS = ['trust', 'trust0', 'grievance', 'claim', 'sancIJ', 'sancJI'] as const;
export type PairField = (typeof PAIR_FIELDS)[number];
/** pledged: the members who promise to defend the others; absent when all of them do (one-sided: the USA for Japan). */
export interface Treaty { id: string; label: string | null; members: number[]; since: number; pledged?: number[] }
export const defenders = (t: Treaty) => t.pledged ?? t.members;
export type Global = (typeof GLOBALS)[number];

/** An armed conflict. Civil: a[0] is the government (a[1..] states fighting for it), b the rebels' state backers.
 *  Interstate: a attacks b; fighting is on loc's territory (the defender's). */
export interface War {
  id: number;
  kind: 'interstate' | 'civil';
  a: number[]; b: number[]; loc: number;
  start: number;            // day
  goal: 'government' | 'territory';
  name: string | null;      // rebel group or disputed territory (UCDP) for conflicts under way at the start
  territory?: string | null; // disputed territory (UCDP), for wars over territory under way at the start
  sev: number;              // ln of the war's typical battle deaths per year (drawn at onset)
  lvl: number;              // current deviation of ln deaths from sev (AR(1) month to month)
  score: number;            // −1..1: > 0 side a (government / attacker) is winning
  occ: number;              // interstate: share of loc's territory held by the attacker (0..maxOccupation)
  held: number[];           // interstate: provinces of loc the attacker holds, in the order taken (approximates occ)
  deaths: number;           // cumulative battle deaths
  rate: number;             // battle deaths per year, current
  group?: number;           // civil: the ethnic group the rebels recruit from (index into WorldState.groups), −1/absent: none
  peak: number;             // highest yearly rate so far
}

/** A crisis between two governments (systems/crises.ts). It is decided in January and breaks out on `start`. */
export interface Crisis {
  id: number;
  a: number; b: number;     // a: the side more inclined to press
  start: number;            // day it breaks out
  level: number;            // 0 not yet, 1 threats, 2 armies on the move, 3 clashes (the next step is war)
  months: number;           // months since it broke out
  over: number;             // the third country it is about, −1 if none
  back: [number, number];   // the great power standing behind a and behind b, −1 if none
  say: [number, number];    // what a and b were ordered to do this month (index in CHOICES), −1 if nobody gave an order
  seed: number;             // of its own random numbers
}

/** Single years of age 0..99 plus the open group 100+. */
export const AGES = 101;
/** Offset of (country, sex) in WorldState.cohorts; sex 0 = female, 1 = male. */
export const cohortIndex = (c: number, sex: number) => (c * 2 + sex) * AGES;

/** Yearly history series recorded for charts (Float32 to halve memory). */
export const HIST_FIELDS = ['pop', 'gdp', 'gdpPc', 'tfr', 'lifeExp', 'debtRatio', 'milCap', 'old', 'school', 'poverty'] as const;
export type HistField = (typeof HIST_FIELDS)[number];

/** A politically relevant ethnic group (Ethnic Power Relations). c: the country it lives in now; size: share of that
 *  country's population; status: 0 discriminated, 1 powerless, 2 junior partner, 3 senior partner, 4 dominant;
 *  aut: regional autonomy; down: day it last lost access to power; home: homeland provinces (GeoEPR). Groups are
 *  never added or removed, so an index names the same group for the whole run. */
export interface EthnicGroup { name: string; c: number; size: number; status: number; aut: number; down: number; home: number[] }

/** One thing a government does (actions.ts). o: the other country; v: how much; id: which treaty (index), war, organisation
 *  or ethnic group. */
export interface Action { k: string; c: number; o?: number; v?: number; id?: number }
export interface Order extends Action { day: number; after: number } // after: how many branches came before it

export interface SimEvent {
  d: number;          // day
  k: string;          // kind
  c: number;          // country index
  o?: number;         // other country index
  v?: number;         // headline value
  x?: Record<string, number>; // causal inputs recorded at emission time
}

export interface WorldState {
  version: 1;
  seed: number;
  startDay: number;
  day: number;
  n: number;
  ids: string[];                 // country ids, index = country index (stable for the lifetime of a world)
  f: Record<Field, Float64Array>;
  cohorts: Float64Array;         // persons by country × sex × single age, see cohortIndex
  g: Record<Global, number>;
  nRel: number;                  // religion categories (baseline.meta.religions)
  religion: Float64Array;        // population shares by country × religion category
  pair: Record<PairField, Float64Array>; // diplomatic relations per pair (allocated once the pair list is built)
  treaties: Treaty[];            // defence treaties, members as country indices
  wars: War[];                   // armed conflicts under way
  crises: Crisis[];              // crises between governments, under way or about to break out
  refugees: { o: number; h: number; n: number }[]; // refugees by country of origin and host
  newStates: NewState[];         // countries born during the simulation (index = baseline count + position)
  groups: EthnicGroup[];         // ethnic groups (systems/ethnic.ts)
  nOrg: number;                  // international organisations (baseline.meta.organisations)
  orgIds: string[];              // their ids, in that order
  orgMember: Uint8Array;         // country × organisation: 0 none, 1 member, 2 suspended
  orgMember0: Uint8Array;        // the same at the start (effects are relative to it)
  regionOwner: Int16Array;       // map region (admin-0 unit) -> country index at the start (-1 = none)
  weather: Float64Array;         // province -> what this year's weather made of its harvest (1 = normal)
  provinceOwner: Int16Array;     // province -> country index; territorial change edits this
  rng: Record<string, Uint32Array>;
  branches: { day: number; seed: number }[]; // reseeds applied during the timeline (replay honours them)
  orders: Order[];               // everything a player decided, in order (replay honours them too)
  events: SimEvent[];
  history: { years: number[]; data: Record<HistField, number[]> }; // data[f][yearIdx * n + c]
  milestones: Record<string, number>; // memo for chronicle threshold crossings (key -> last level)
}

export function createState(baseline: Baseline, seed: number, startDate?: string): WorldState {
  const cs = baseline.countries;
  const n = cs.length;
  const f = Object.fromEntries(FIELDS.map((k) => [k, new Float64Array(n)])) as Record<Field, Float64Array>;
  const idx = new Map(cs.map((c, i) => [c.id, i]));
  const startDay = parseDate(startDate ?? baseline.meta.startDate);
  const st: WorldState = {
    version: 1, seed: seed >>> 0, startDay, day: startDay, n, ids: cs.map((c) => c.id), f, cohorts: new Float64Array(n * 2 * AGES), g: { ...(Object.fromEntries(GLOBALS.map((k) => [k, 0])) as Record<Global, number>), warSeq: 1, crisisSeq: 1, player: -1, ethIn: 1, ethEx: 1 },
    pair: Object.fromEntries(PAIR_FIELDS.map((k) => [k, new Float64Array(0)])) as Record<PairField, Float64Array>, treaties: [], wars: [], crises: [], refugees: [], newStates: [], groups: [], nOrg: 0, orgIds: [], orgMember: new Uint8Array(0), orgMember0: new Uint8Array(0),
    nRel: baseline.meta.religions.length, religion: new Float64Array(n * baseline.meta.religions.length),
    regionOwner: Int16Array.from(baseline.regions.map((r) => (r.owner == null ? -1 : idx.get(r.owner) ?? -1))),
    provinceOwner: (() => { const ro = new Map(baseline.regions.map((r) => [r.id, r.owner == null ? -1 : idx.get(r.owner) ?? -1])); return Int16Array.from(baseline.provinces.map((p) => ro.get(p.region) ?? -1)); })(),
    weather: new Float64Array(baseline.provinces.length).fill(1),
    rng: {}, branches: [], orders: [], events: [], history: { years: [], data: Object.fromEntries(HIST_FIELDS.map((k) => [k, []])) as any },
    milestones: {},
  };
  return st;
}

export function totalPop(st: WorldState, c: number): number {
  return st.f.p0[c] + st.f.p1[c] + st.f.p2[c];
}

/** Does the country still exist? */
export const alive = (st: WorldState, c: number): boolean => !(st.f.into[c] > 0);
/** The country that holds what was once c. */
export const heir = (st: WorldState, c: number): number => { while (!alive(st, c)) c = st.f.into[c] - 1; return c; };

/** Deep copy (used for snapshots and tests). */
export function cloneState(st: WorldState): WorldState {
  return {
    ...st,
    ids: st.ids.slice(),
    f: Object.fromEntries(FIELDS.map((k) => [k, st.f[k].slice()])) as Record<Field, Float64Array>,
    cohorts: st.cohorts.slice(),
    g: { ...st.g },
    religion: st.religion.slice(),
    pair: Object.fromEntries(PAIR_FIELDS.map((k) => [k, st.pair[k].slice()])) as Record<PairField, Float64Array>,
    treaties: st.treaties.map((t) => ({ ...t, members: t.members.slice(), ...(t.pledged && { pledged: t.pledged.slice() }) })),
    wars: st.wars.map((w) => ({ ...w, a: w.a.slice(), b: w.b.slice(), held: w.held.slice() })),
    crises: st.crises.map((k) => ({ ...k, back: [...k.back], say: [...k.say] })),
    refugees: st.refugees.map((r) => ({ ...r })),
    newStates: st.newStates.map((s) => ({ ...s, provinces: s.provinces.slice(), neighbors: s.neighbors.slice() })),
    groups: st.groups.map((g) => ({ ...g, home: g.home.slice() })),
    orgIds: st.orgIds.slice(), orgMember: st.orgMember.slice(), orgMember0: st.orgMember0.slice(),
    regionOwner: st.regionOwner.slice(),
    provinceOwner: st.provinceOwner.slice(), weather: st.weather.slice(),
    rng: Object.fromEntries(Object.entries(st.rng).map(([k, v]) => [k, v.slice()])),
    branches: st.branches.map((b) => ({ ...b })), orders: st.orders.map((o) => ({ ...o })),
    events: st.events.map((e) => ({ ...e, x: e.x && { ...e.x } })),
    history: { years: st.history.years.slice(), data: Object.fromEntries(HIST_FIELDS.map((k) => [k, st.history.data[k].slice()])) as any },
    milestones: { ...st.milestones },
  };
}

/** FNV-1a over every byte of mutable state. Equal hashes => identical worlds (used by reproducibility tests). */
export function hashState(st: WorldState): string {
  let h = 0x811c9dc5;
  const mix = (bytes: Uint8Array) => { for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193); };
  const enc = new TextEncoder();
  mix(enc.encode(`${st.seed}|${st.day}|${st.n}|${JSON.stringify(st.branches)}|${JSON.stringify(st.orders)}|${JSON.stringify(st.g)}`));
  for (const k of FIELDS) mix(new Uint8Array(st.f[k].buffer, st.f[k].byteOffset, st.f[k].byteLength));
  mix(new Uint8Array(st.cohorts.buffer));
  mix(new Uint8Array(st.religion.buffer));
  for (const k of PAIR_FIELDS) mix(new Uint8Array(st.pair[k].buffer));
  mix(enc.encode(JSON.stringify(st.treaties)));
  mix(enc.encode(JSON.stringify(st.wars)));
  mix(enc.encode(JSON.stringify(st.crises)));
  mix(enc.encode(JSON.stringify(st.refugees)));
  mix(enc.encode(JSON.stringify(st.newStates)));
  mix(enc.encode(JSON.stringify(st.groups)));
  mix(st.orgMember); mix(st.orgMember0);
  mix(new Uint8Array(st.regionOwner.buffer));
  mix(new Uint8Array(st.provinceOwner.buffer));
  mix(new Uint8Array(st.weather.buffer));
  for (const k of Object.keys(st.rng).sort()) mix(new Uint8Array(st.rng[k].buffer));
  mix(enc.encode(JSON.stringify(st.events)));
  mix(enc.encode(JSON.stringify(st.history)));
  return (h >>> 0).toString(16).padStart(8, '0');
}
