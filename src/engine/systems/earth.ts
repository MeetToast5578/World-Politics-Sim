// The planet (yearly, on 1 January, before people are counted): climate, weather, harvests, food, disasters, epidemics.
//
// Climate    every economy emits CO2 per unit of output; how fast that falls is uncertain and drawn once per world. The
//            world warms in proportion to everything emitted so far (TCRE), and the sea rises faster the warmer it is.
// Weather    El Niño and La Niña swing by themselves (AR(2) fitted to NOAA's index since 1950). Every province has its own weather, alike
//            nearby and unrelated beyond 1500 km, as rain has been since 1950 (CRU). A country's harvest is what its provinces bring in,
//            and swings as much as FAO recorded there since 1975. Farmers whose fields fail lose food and income even in a
//            country that has enough (Sen 1981), and rivers flood where it is wettest.
// Food       a country grows what its fields can give (land × warmth × water × know-how) and needs more per person as it
//            gets richer. What it lacks it buys, if it can pay. World stocks set the price: a bad year empties them and
//            prices jump, which makes farmers plant more. Whoever cannot grow, buy or be given enough goes hungry: people
//            die, have fewer children, leave and rise up (demography.ts, politics.ts).
// Heat       lowers output and harvests where it is already hot, a little gain where it is cold.
// Disasters  earthquakes strike provinces as often as recorded there since 1900, hurricanes as since 1980 (more of them
//            with warming); floods anywhere. What they destroy depends on how many live there and how rich they are.
// Rare       giant eruptions cool the world for two years; new diseases follow the heavy tail of 400 years of epidemics.
// Sea        eats into coasts lower than 5 m, unless the country can afford to defend them.
// Not modelled: seasons, soil loss, fish, forests, tipping points, extinctions, geoengineering.
import type { Baseline } from '../types';
import type { Params } from '../params';
import type { Rng } from '../rng';
import type { SimEvent, WorldState } from '../state';
import { AGES, cohortIndex, totalPop } from '../state';
import { aggregate, gdpPppPc } from './demography';

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const emit = (st: WorldState, e: Omit<SimEvent, 'd'>) => { st.events.push({ d: st.day, ...e }); };
const YEAR = 365.25;

/** A share of the people dies; `frail`: how much likelier small children and people over 65 are among them. */
export function cull(st: WorldState, c: number, share: number, frail: number): number {
  const f = st.f, P = totalPop(st, c);
  if (!(share > 0) || !(P > 0)) return 0;
  let weak = 0;
  for (const sex of [0, 1]) { const o = cohortIndex(c, sex); for (let x = 0; x < AGES; x++) if (x < 5 || x >= 65) weak += st.cohorts[o + x]; }
  const base = share / (1 + (frail - 1) * (weak / P));
  let dead = 0;
  for (const sex of [0, 1]) {
    const o = cohortIndex(c, sex);
    for (let x = 0; x < AGES; x++) { const d = st.cohorts[o + x] * Math.min(0.9, base * (x < 5 || x >= 65 ? frail : 1)); st.cohorts[o + x] -= d; dead += d; }
  }
  f.grief[c] += dead / P;
  aggregate(st, c);
  return dead;
}

/** Change of ln harvest per °C of further warming where the yearly average is `temp`. */
export const heatOnFields = (p: Params, temp: number) => -clamp(p.earth.yieldHeat * (temp - p.earth.yieldBest), -0.02, 0.1);
/** Change of ln output per °C. */
export const heatOnWork = (p: Params, temp: number) => -clamp(p.earth.workHeat * (temp - p.earth.workBest), -0.01, 0.06);

/** The most a country's fields could give in a normal year, in Mcal: the best yields seen, less where it is cold or dry. */
const potential = (p: Params, e: { arable: number; temp: number; water: number }) =>
  e.arable * p.earth.bestYield * clamp((e.temp + 5) / 15, 0.35, 1) * (e.water > 1 ? 0.5 : 1);

// --- the weather map. Two layers of random numbers at points spread evenly over the globe, 250 and 500 km apart, each smoothed: together
// places are as alike as measured (alikeAt in scripts/build-earth.mjs). Where the points are never changes, so it is worked out once.
const maps = new WeakMap<object, { at: Int32Array; w: Float64Array; from: Int32Array; points: number }>();
function weatherMap(b: Baseline) {
  const known = maps.get(b.provinces); if (known) return known;
  const xyz = (lon: number, lat: number) => { const r = Math.PI / 180, k = Math.cos(lat * r); return [k * Math.cos(lon * r), k * Math.sin(lon * r), Math.sin(lat * r)]; };
  const P = b.provinces.map((p) => xyz(p.centroid[0], p.centroid[1])), mine: [number, number][][] = P.map(() => []); let points = 0;
  for (const [n, reach] of [[8000, 200], [2000, 700]]) {
    const near: [number, number][][] = P.map(() => []), s2 = (reach / Math.SQRT2 / 6371) ** 2;
    for (let k = 0; k < n; k++) {
      const z = 1 - (2 * k + 1) / n, r = Math.sqrt(1 - z * z), a = k * Math.PI * (3 - Math.sqrt(5)), x = r * Math.cos(a), y = r * Math.sin(a); let used = false;
      for (let i = 0; i < P.length; i++) { const d2 = 2 - 2 * (x * P[i][0] + y * P[i][1] + z * P[i][2]); if (d2 < 9 * s2) { near[i].push([points, Math.exp(-d2 / (2 * s2))]); used = true; } }
      if (used) points++; // points over the open sea touch nothing
    }
    near.forEach((q, i) => { const norm = Math.sqrt(2 * q.reduce((s, [, w]) => s + w * w, 0)); for (const [k, w] of q) mine[i].push([k, w / norm]); });
  }
  const from = Int32Array.from({ length: P.length + 1 }, () => 0); mine.forEach((q, i) => { from[i + 1] = from[i] + q.length; });
  const m = { at: Int32Array.from(mine.flat(), (q) => q[0]), w: Float64Array.from(mine.flat(), (q) => q[1]), from, points };
  maps.set(b.provinces, m); return m;
}
/** This year's weather of every province: standard normal, above 0 good for the fields and wet. */
export function drawWeather(b: Baseline, rng: Rng): Float64Array {
  const m = weatherMap(b), z = Float64Array.from({ length: m.points }, () => rng.normal());
  return Float64Array.from({ length: b.provinces.length }, (_, i) => { let s = 0; for (let k = m.from[i]; k < m.from[i + 1]; k++) s += m.w[k] * z[m.at[k]]; return s; });
}

/** Mcal a country grows this year, and needs. */
export const harvested = (st: WorldState, c: number) => st.f.foodCap[c] * st.f.harvest[c];
export const needed = (st: WorldState, c: number) => (st.f.foodNeed[c] * 365 * totalPop(st, c)) / 1000;

export function initEarth(st: WorldState, b: Baseline, p: Params, rng: Rng): void {
  const f = st.f, E = p.earth;
  b.countries.forEach((bc, c) => {
    const e = bc.earth;
    if (!e) throw new Error(`baseline: ${bc.id} has no earth data (npm run data:earth)`);
    f.temp[c] = e.temp; f.low[c] = e.low; f.dry[c] = e.water > 1 ? 1 : 0;
    f.foodNeed[c] = f.foodNeed0[c] = e.need; f.harvest[c] = 1;
    f.foodCap[c] = (e.grown * 365 * totalPop(st, c)) / 1000;
    f.foodPot[c] = Math.max(1.15 * f.foodCap[c], potential(p, e));
    f.incomeFood[c] = gdpPppPc(st, c);
    f.co2Int[c] = (e.co2 * 1e9) / f.gdp[c]; // kg per dollar
    // what it buys at the start it can evidently pay for
    f.foodPay[c] = Math.max(E.pay, (1.3 * Math.max(0, needed(st, c) - f.foodCap[c]) * E.price) / f.gdp[c]);
  });
  const w = world(st);
  st.g.foodScale = w.grown / w.need; // rounding of the food balances
  st.g.foodStock = E.stock;
  st.g.warming = st.g.warming0 = E.warming - E.warmed * (2025 - b.meta.referenceYear); st.g.enso = b.meta.earth!.oni; st.g.ensoPrev = 0;
  st.g.emitted0 = st.g.emitted = emissions(st);
  st.g.decarb = clamp(E.decarb.mean + E.decarb.sd * rng.normal(), 0.01, 0.08);
}

/** World CO2 emissions, Gt a year. */
export function emissions(st: WorldState): number { let s = 0; for (let c = 0; c < st.n; c++) s += st.f.co2Int[c] * st.f.gdp[c]; return s / 1e12; }
function world(st: WorldState) { let grown = 0, need = 0; for (let c = 0; c < st.n; c++) { grown += harvested(st, c); need += needed(st, c); } return { grown, need }; }

export function earthYearly(st: WorldState, b: Baseline, p: Params, rng: Rng, provinces: (c: number) => number[]): void {
  const f = st.f, g = st.g, E = p.earth, n = st.n, t = (st.day - st.startDay) / YEAR;
  const income = Float64Array.from({ length: n }, (_, c) => (totalPop(st, c) > 0 ? gdpPppPc(st, c) : 0));

  // --- climate
  const before = g.warming, gt = emissions(st), wasEmitted = g.emitted;
  g.emitted = gt;
  g.warming += E.tcre * gt / 1000;
  const warmer = g.warming - before, rise = E.sea.perDegree * Math.max(0, g.warming - E.sea.from);
  g.sea += rise;
  const cleaner = E.decarb.now + (g.decarb - E.decarb.now) * (1 - Math.exp(-t / E.decarb.years));
  for (let c = 0; c < n; c++) f.co2Int[c] *= Math.exp(-cleaner * (0.7 + 0.5 * f.absorb[c]));
  // oil, gas and coal are worth less as the world stops burning them
  const demand = Math.min(1, (g.emitted / wasEmitted) ** E.fossil.pull);
  for (let c = 0; c < n; c++) {
    const lost = f.rents[c] * (1 - demand);
    if (!(lost > 0)) continue;
    f.rents[c] -= lost; f.oilExp[c] -= lost;
    f.A[c] *= Math.exp(-E.fossil.output * lost); f.rev0[c] = Math.max(0.03, f.rev0[c] - E.fossil.taxes * lost);
  }

  // --- the year's weather
  const oni = E.enso.last * g.enso + E.enso.before * g.ensoPrev + E.enso.sd * rng.normal();
  if (Math.abs(oni) > E.enso.strong && Math.abs(g.enso) <= E.enso.strong) emit(st, { k: oni > 0 ? 'el_nino' : 'la_nina', c: -1, v: oni });
  g.ensoPrev = g.enso; g.enso = oni;
  // giant eruptions: magnitude 7 dims the sun as Tambora did in 1815, magnitude 6 as Pinatubo in 1991
  const uVolcano = rng.next(), where = rng.next();
  if (uVolcano < E.volcano.big + E.volcano.huge) {
    const huge = uVolcano < E.volcano.huge, at = pickProvince(b, where), c = st.provinceOwner[at];
    g.dim += huge ? E.volcano.hugeHarvest : E.volcano.bigHarvest;
    if (c >= 0) { cull(st, c, Math.min(0.02, ((huge ? 8e4 : 3e3) * (3000 / Math.max(1000, income[c])) ** 0.5) / totalPop(st, c)), 1); emit(st, { k: 'eruption', c, v: huge ? 7 : 6, x: { province: at } }); }
  }
  const hot = g.warming - g.warming0, spread = E.diverse * (1 + E.wilder * hot), sky = drawWeather(b, rng);
  const fields = new Float64Array(n), crop = new Float64Array(n), failed = new Float64Array(n), driest = new Int32Array(n).fill(-1);
  f.nino.fill(0);
  for (let i = 0; i < b.provinces.length; i++) {
    const pr = b.provinces[i], c = st.provinceOwner[i], sd = pr.swing! * spread;
    st.weather[i] = Math.exp(sd * sky[i] - (sd * sd) / 2 + pr.nino! * oni);
    if (c < 0) continue;
    fields[c] += pr.farm!; crop[c] += pr.farm! * st.weather[i]; f.nino[c] += pr.farm! * pr.nino! * oni;
    if (st.weather[i] < E.fail) { failed[c] += pr.farm!; if (driest[c] < 0 || pr.farm! * (1 - st.weather[i]) > b.provinces[driest[c]].farm! * (1 - st.weather[driest[c]])) driest[c] = i; }
  }
  for (let c = 0; c < n; c++) {
    const adapted = 1 - 0.5 * f.absorb[c], weather = fields[c] > 0 ? crop[c] / fields[c] : 1;
    f.nino[c] = fields[c] > 0 ? f.nino[c] / fields[c] : 0;
    f.parched[c] = fields[c] > 0 ? (f.agriShare[c] ** 0.7 * failed[c]) / fields[c] : 0; // where farms make a tenth of output a fifth of the people live off them
    const x = Math.log(weather) + heatOnFields(p, f.temp[c]) * hot * adapted - g.dim - E.war * Math.max(0, f.warLoad[c] - f.warLoad0[c]);
    f.harvestPrev[c] = f.harvest[c];
    f.harvest[c] = clamp(Math.exp(x), 0.2, 1.6);
    f.A[c] *= Math.exp(heatOnWork(p, f.temp[c]) * warmer * adapted);
  }
  g.dim *= 0.5;

  food(st, p, income, failed.map((x, c) => (fields[c] > 0 ? x / fields[c] : 0)), driest);
  hazards(st, b, p, rng, income, provinces, sky);
  epidemic(st, p, rng, income);

  // --- the sea: land lost for good, less where dikes can be paid for
  for (let c = 0; c < n; c++) {
    if (!(f.low[c] > 0)) continue;
    const lost = f.low[c] * rise * E.sea.loss * (1 - 0.8 * f.absorb[c]) * clamp(1.2 - income[c] / 60000, 0.3, 1.2);
    f.K[c] *= 1 - Math.min(0.05, lost); f.foodCap[c] *= 1 - Math.min(0.05, lost); f.foodPot[c] *= 1 - Math.min(0.05, lost);
  }
  for (const [k, levels] of [['warming', [1.5, 2, 2.5, 3, 3.5, 4]], ['sea', [0.25, 0.5, 0.75, 1, 1.5, 2]]] as const) {
    const key = `earth:${k}`, at = levels.filter((l) => g[k] >= l).length, old = st.milestones[key];
    if (old !== undefined && at > old) emit(st, { k: k === 'sea' ? 'sea_level' : 'warming', c: -1, v: levels[at - 1], x: { emitted: gt, start: g.emitted0 } });
    st.milestones[key] = Math.max(at, old ?? 0);
  }
}

/** Harvests, world stocks and prices, who can buy, who goes hungry, and what farmers do next. */
function food(st: WorldState, p: Params, income: Float64Array, failed: Float64Array, driest: Int32Array): void {
  const f = st.f, g = st.g, E = p.earth, n = st.n;
  for (let c = 0; c < n; c++) {
    if (!(income[c] > 0)) continue;
    // richer people eat more meat, which takes more grain; nobody eats without limit
    const target = clamp(f.foodNeed0[c] * (income[c] / f.incomeFood[c]) ** E.diet, Math.min(E.enough, f.foodNeed0[c]), Math.max(E.most, f.foodNeed0[c]));
    f.foodNeed[c] += (target - f.foodNeed[c]) * 0.1;
  }
  const w = world(st), eaten = Math.exp(-E.thrift * g.foodPrice), balance = w.grown / g.foodScale / w.need;
  const wasPrice = g.foodPrice;
  const stock = g.foodStock + balance - eaten;
  g.foodStock = clamp(stock, 0.02, 0.8);
  const short = Math.max(0, 0.02 - stock); // what the world lacks once its stores are empty
  g.foodPrice = clamp(E.scarce * Math.log(E.stock / g.foodStock), -0.7, 1.6);
  g.foodDln = g.foodPrice - wasPrice;
  if (g.foodPrice > 0.45 && wasPrice <= 0.45) emit(st, { k: 'food_prices', c: -1, v: Math.exp(g.foodPrice) - 1, x: { stock: g.foodStock, balance, nino: g.enso } });
  const price = E.price * Math.exp(g.foodPrice);
  for (let c = 0; c < n; c++) {
    if (!(income[c] > 0)) { f.hunger[c] = 0; continue; }
    const need = needed(st, c), own = harvested(st, c), lack = Math.max(0, need * eaten - own);
    // only what falls short of a bare diet is hunger: the rich feed fewer animals first
    const bare = Math.min(1, E.enough / f.foodNeed[c]) * need;
    const reach = Math.exp(-E.siege * Math.max(0, f.warLoad[c] - f.warLoad0[c])); // food does not get through a war
    const buys = Math.min(lack, ((f.foodPay[c] * f.gdp[c] * reach) / price + E.aid * need * clamp(1.5 - income[c] / 4000, 0, 1) * reach) * (1 - Math.min(0.9, short * 5)));
    f.foodBill[c] = ((own - need * eaten) * price) / f.gdp[c]; // > 0: it sells
    // relief ships sail when people starve; today they fail where fighters stop them (de Waal 2018) or the world itself has nothing
    const relief = E.relief * Math.max(0, bare - own - buys) * reach * reach * (1 - Math.min(1, short * 5));
    // whose own fields fail and who has no savings goes without, however full the shops are elsewhere; relief finds most of them in peace
    const stranded = E.stranded * f.parched[c] * clamp(1.2 - income[c] / 5000, 0, 1) * (1 - E.relief * reach * reach);
    const hunger = clamp(1 - Math.min(1, (own + buys + relief) / bare) * (1 - stranded), 0, 0.8), was = f.hunger[c];
    f.hunger[c] = hunger;
    const dead = cull(st, c, Math.min(0.15, E.famine * hunger * hunger), 3);
    const lvl = `famine:${c}`;
    if (hunger > 0.12 && !st.milestones[lvl]) { st.milestones[lvl] = 1; emit(st, { k: 'famine', c, v: dead, x: { hunger, harvest: f.harvest[c], price: Math.exp(g.foodPrice), war: f.warLoad[c], own: own / need } }); }
    else if (hunger < 0.03 && st.milestones[lvl]) { delete st.milestones[lvl]; emit(st, { k: 'famine_over', c }); }
    else if (f.harvest[c] < 0.72 * f.harvestPrev[c] && f.agriShare[c] > 0.05 && was < 0.12) emit(st, { k: 'harvest_failed', c, v: 1 - f.harvest[c] / f.harvestPrev[c], x: { nino: f.nino[c], agri: f.agriShare[c], province: driest[c] } });
    else if (failed[c] > E.drought && f.parched[c] > 0.05) emit(st, { k: 'drought', c, v: failed[c], x: { province: driest[c], left: st.weather[driest[c]], people: f.parched[c] * totalPop(st, c), nino: f.nino[c] } });
    // farmers: know-how spreads, high prices make them plant more, the closer to what the land can give the harder it gets
    f.foodPot[c] *= Math.exp(E.seeds - (f.dry[c] ? E.wells : 0));
    const room = Math.log(f.foodPot[c] / f.foodCap[c]);
    f.foodCap[c] *= Math.exp(clamp(E.farm.price * g.foodPrice + E.farm.catchUp * (0.3 + f.absorb[c]) * room, -0.03, 0.04));
  }
}

function pickProvince(b: Baseline, u: number): number {
  let s = 0; for (const x of b.provinces) s += x.quake! * x.areaKm2;
  let r = u * s;
  for (let i = 0; i < b.provinces.length; i++) if ((r -= b.provinces[i].quake! * b.provinces[i].areaKm2) <= 0) return i;
  return 0;
}

/** Earthquakes where they happen; hurricanes and floods where they strike. Every province draws the same numbers every year. */
function hazards(st: WorldState, b: Baseline, p: Params, rng: Rng, income: Float64Array, provinces: (c: number) => number[], sky: Float64Array): void {
  const f = st.f, H = p.earth.hazards, n = st.n, hot = st.g.warming - st.g.warming0;
  const share = new Float64Array(b.provinces.length);
  for (let c = 0; c < n; c++) { const own = provinces(c); let W = 0; for (const i of own) W += b.provinces[i].pop; for (const i of own) share[i] = W > 0 ? b.provinces[i].pop / W : 1 / own.length; }
  const frail = (c: number) => (Math.max(500, income[c]) / 3000) ** -H.wealth;
  const sum = { storm: new Float64Array(n), flood: new Float64Array(n) }, worst = { storm: new Int32Array(n).fill(-1), flood: new Int32Array(n).fill(-1) };
  for (let i = 0; i < b.provinces.length; i++) {
    const pr = b.provinces[i], c = st.provinceOwner[i], uQ = rng.next(), uM = rng.next(), z = rng.normal(), uS = rng.next(), uF = rng.next();
    if (c < 0 || !(income[c] > 0)) continue;
    const people = share[i] * totalPop(st, c);
    if (uQ < (pr.quake! * pr.areaKm2) / 31416) { // the rate is per 100 km around a place
      const m = Math.min(9.3, 6.5 - Math.log10(1 - uM)); // Gutenberg-Richter, ten times rarer per magnitude
      const area = Math.PI * 10 ** (H.quake.reach * (m - 6.5) + H.quake.reach0);
      const hit = Math.min(people * 1.5, (people * area) / Math.max(area * 0.3, pr.areaKm2));
      const dead = Math.min(0.3 * hit, hit * H.quake.deaths * frail(c) * Math.exp(H.quake.sd * z)), lost = Math.min(0.5, (hit / totalPop(st, c)) * H.quake.damage * (1 + (m - 6.5)) * Math.exp(0.3 * z));
      cull(st, c, dead / totalPop(st, c), 1); f.K[c] *= 1 - lost;
      if (dead > 1500 || lost > 0.01) emit(st, { k: 'earthquake', c, v: dead, x: { magnitude: m, province: i, capital: lost } });
    }
    for (const [k, u, rate] of [['storm', uS, pr.storm! * (1 + H.storm.warmer * hot)], ['flood', uF, H.flood.rate * (1 + H.flood.warmer * hot) * Math.exp(H.flood.wet * sky[i] - H.flood.wet ** 2 / 2)]] as const)
      if (u < 1 - Math.exp(-rate)) { sum[k][c] += share[i]; if (worst[k][c] < 0 || share[worst[k][c]] < share[i]) worst[k][c] = i; }
  }
  for (const k of ['storm', 'flood'] as const) for (let c = 0; c < n; c++) {
    const z = rng.normal(), u = rng.next(), S = H[k];
    if (!(sum[k][c] > 0) || !(income[c] > 0)) continue;
    const lost = Math.min(0.6, sum[k][c] * S.damage * Math.exp(S.sd * z)), dead = Math.min(0.05, sum[k][c] * S.deaths * frail(c) * Math.exp(S.sd * z + 0.5 * (u - 0.5)));
    const people = cull(st, c, dead, 1.5); f.K[c] *= 1 - lost;
    if (lost * (f.K[c] / f.gdp[c]) > 0.04 || people > 2000) emit(st, { k: k === 'storm' ? 'hurricane' : 'flood', c, v: people, x: { capital: lost, damage: lost * (f.K[c] / f.gdp[c]), province: worst[k][c], hit: sum[k][c] } });
  }
}

/** New diseases: size drawn from the tail of the epidemics since 1600 (Marani et al. 2021), felt over two years. */
function epidemic(st: WorldState, p: Params, rng: Rng, income: Float64Array): void {
  const f = st.f, g = st.g, D = p.earth.disease, u = rng.next(), uSize = rng.next(), old = rng.next() < 0.5 ? 6 : 1.5;
  if (g.plague <= 0 && u < D.perYear) {
    g.plague = Math.min(D.most, D.least * uSize ** (-1 / D.tail)); g.plagueOld = old; g.plagueYear = 0;
    emit(st, { k: 'pandemic', c: -1, v: g.plague * worldPop(st), x: { perThousand: 1000 * g.plague, old: old > 2 ? 1 : 0 } });
  }
  const part = g.plague > 0 ? (g.plagueYear === 0 ? 0.6 : 0.4) : 0;
  for (let c = 0; c < st.n; c++) {
    const z = rng.normal();
    if (!part || !(income[c] > 0)) continue;
    // closed or lucky countries lose less, places with weak health care more
    cull(st, c, part * g.plague * Math.exp(D.spread * z - (D.spread * D.spread) / 2) * clamp((income[c] / 15000) ** -0.2, 0.7, 1.6), g.plagueOld);
    f.cycle[c] -= part * D.output * Math.min(1.5, (g.plague / 0.003) ** 0.8);
  }
  if (part && ++g.plagueYear >= 2) g.plague = 0;
}
const worldPop = (st: WorldState) => { let s = 0; for (let c = 0; c < st.n; c++) s += totalPop(st, c); return s; };
