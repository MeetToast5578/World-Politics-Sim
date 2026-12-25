// Banking crises against Laeven & Valencia (via the World Bank, 1980-2017): npm run crises -- [seeds=10] [years=30]
import { loadBaseline } from './load';
import { Simulation } from '../engine/sim';
import { daysFromCivil, civilFromDays } from '../engine/calendar';

const b = loadBaseline(), C = b.meta.crises!;
const seeds = +(process.argv[2] ?? 10), years = +(process.argv[3] ?? 30);
let onsets = 0, atRisk = 0, maxWave = 0;
const spells: number[] = [], drops: number[] = [];
for (let s = 1; s <= seeds; s++) {
  const sim = new Simulation(b, { seed: s }), n0 = sim.st.n;
  const onsetYears: [number, number][] = [];
  for (let y = 1; y <= years; y++) {
    const inCrisis = Array.from(sim.st.f.crisis.subarray(0, n0), (x) => x > 0), ev0 = sim.st.events.length;
    sim.advanceTo(daysFromCivil(b.meta.referenceYear + 1 + y, 1, 1));
    atRisk += inCrisis.filter((x) => !x).length;
    let wave = 0;
    for (const e of sim.st.events.slice(ev0)) {
      if (e.k === 'banking_crisis' && e.c < n0) { onsets++; wave++; onsetYears.push([e.c, civilFromDays(e.d).y]); }
      if (e.k === 'banking_crisis_over') spells.push(e.v!);
    }
    maxWave = Math.max(maxWave, wave);
  }
  // growth in the onset year and the next, against the mean of the three years before (history: GDP at 1 Jan)
  const H = sim.st.history, n = sim.st.n, gdp = (c: number, yr: number) => { const i = H.years.indexOf(yr); return i >= 0 ? H.data.gdp[i * n + c] : NaN; };
  const gr = (c: number, yr: number) => 100 * (gdp(c, yr + 1) / gdp(c, yr) - 1);
  for (const [c, yr] of onsetYears) {
    const pre = [1, 2, 3].map((k) => gr(c, yr - k)), post = [gr(c, yr), gr(c, yr + 1)];
    if ([...pre, ...post].every(Number.isFinite)) drops.push((post[0] + post[1]) / 2 - (pre[0] + pre[1] + pre[2]) / 3);
  }
}
const med = (xs: number[]) => { const t = xs.slice().sort((a, z) => a - z); return t[t.length >> 1]; };
console.log(`onsets ${(onsets / seeds / years).toFixed(2)} a year; rate ${(100 * onsets / atRisk).toFixed(2)}% of country-years at risk (data ${(100 * C.rate).toFixed(2)}%, ${C.from}-${C.to})`);
console.log(`mean length ${(spells.reduce((a, x) => a + x, 0) / spells.length).toFixed(2)} years (data ${C.meanSpell}); largest yearly wave ${maxWave} (data ${C.maxWave} in ${C.maxWaveYear})`);
console.log(`growth in onset years vs the 3 before: ${med(drops).toFixed(2)} points (data ${C.growthDrop})`);
