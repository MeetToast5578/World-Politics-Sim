// What the planet does in the model against what was recorded: npm run earth -- [worlds=6] [years=25] [from=today|2000]
import { Simulation } from '../engine/sim';
import { totalPop } from '../engine/state';
import { gdpPppPc } from '../engine/systems/demography';
import { loadBaseline, quantile } from './load';

const worlds = Number(process.argv[2] ?? 6), years = Number(process.argv[3] ?? 25), b = loadBaseline(process.argv[4] as '2000' | undefined);
const sum: Record<string, number> = {}, add = (k: string, v: number) => { sum[k] = (sum[k] ?? 0) + v; };
const count: Record<string, number> = {}, end: Record<string, number[]> = {}, price: number[] = [], hungry: number[] = [];
const famines: string[] = [];
for (let s = 1; s <= worlds; s++) {
  const sim = new Simulation(b, { seed: s }), f = sim.st.f;
  let last = 0;
  for (let y = 1; y <= years; y++) {
    sim.advanceDays(365.25 * y - (sim.st.day - sim.st.startDay) | 0);
    price.push(Math.exp(sim.st.g.foodPrice));
    let h = 0; for (let c = 0; c < sim.st.n; c++) if (f.hunger[c] > 0.05) h += totalPop(sim.st, c) || 0;
    hungry.push(h / 1e6);
  }
  for (const e of sim.st.events) {
    if (['earthquake', 'hurricane', 'flood', 'famine', 'pandemic', 'eruption', 'harvest_failed', 'food_prices', 'el_nino', 'la_nina'].includes(e.k)) { count[e.k] = (count[e.k] ?? 0) + 1; add(e.k, e.v!); }
    if (e.k === 'famine' && s <= 2) famines.push(`${sim.st.ids[e.c]} ${2026 + (((e.d - sim.st.startDay) / 365.25) | 0)} h${e.x!.hunger.toFixed(2)} own${e.x!.own.toFixed(2)} war${e.x!.war.toFixed(1)}`);
  }
  const w = (fn: (c: number) => number) => { let t = 0; for (let c = 0; c < sim.st.n; c++) t += fn(c) || 0; return t; };
  for (const [k, v] of Object.entries({ warming: sim.st.g.warming, sea: sim.st.g.sea, Gt: sim.st.g.emitted, population: w((c) => totalPop(sim.st, c)) / 1e9, grown: w((c) => f.foodCap[c]) / 1e13, need: w((c) => (f.foodNeed[c] * 0.365 * totalPop(sim.st, c))) / 1e13, potential: w((c) => f.foodPot[c]) / 1e13, stock: sim.st.g.foodStock, income: w((c) => gdpPppPc(sim.st, c) * totalPop(sim.st, c)) / w((c) => totalPop(sim.st, c)) })) (end[k] ??= []).push(v);
  void last;
}
const per = worlds * years;
console.log('per year:', Object.keys(count).map((k) => `${k} ${(count[k] / per).toFixed(2)}x, ${(sum[k] / per).toPrecision(3)}`).join('; '));
console.log('food price: 10% below', quantile(price, 0.1).toFixed(2), 'median', quantile(price, 0.5).toFixed(2), '90%', quantile(price, 0.9).toFixed(2), 'highest', Math.max(...price).toFixed(2), '; people in hungry countries (m)', quantile(hungry, 0.5).toFixed(0));
console.log('end:', Object.entries(end).map(([k, v]) => `${k} ${v.map((x) => x.toPrecision(3)).join('/')}`).join('; '));
console.log(famines.slice(0, 40).join(' | '));
