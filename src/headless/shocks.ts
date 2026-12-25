// How far a lasting loss of productivity in one country spreads: npm run shocks -- [ISO3=CHN] [loss=0.3] [pairs=4]
// Pairs of runs share a seed, so the difference is caused by the shock (and by the events it sets off).
// Reference: a permanent 1% fall of China's GDP lowers world output by 0.23% in the short run (Cashin, Mohaddes & Raissi 2017).
import { loadBaseline } from './load';
import { Simulation } from '../engine/sim';
import { addMonths } from '../engine/calendar';

const b = loadBaseline(), iso = process.argv[2] ?? 'CHN', loss = +(process.argv[3] ?? 0.3), pairs = +(process.argv[4] ?? 4);
const C = b.countries.findIndex((c) => c.id === iso), at = [1, 3, 10], n = b.countries.length;
if (C < 0) throw new Error(`no country ${iso}`);
const run = (seed: number, hit: boolean) => {
  const s = new Simulation(b, { seed }), t0 = addMonths(s.st.day, 12);
  s.advanceTo(t0);
  if (hit) s.st.f.A[C] *= 1 - loss;
  return at.map((y) => { s.advanceTo(addMonths(t0, 12 * y)); return s.st.f.gdp.slice(0, n); });
};
const R = Array.from({ length: pairs }, (_, i) => [run(i + 1, false), run(i + 1, true)]);
console.log(`${iso} loses ${100 * loss}% of its productivity for good (${pairs} pairs of runs)`);
at.forEach((y, k) => {
  const sum = (hit: number, f: (c: number) => boolean) => R.reduce((a, r) => a + r[hit][k].reduce((q, g, c) => q + (f(c) ? g : 0), 0), 0);
  const change = (f: (c: number) => boolean) => 100 * (sum(1, f) / sum(0, f) - 1);
  const own = change((c) => c === C), world = change(() => true);
  const worst = b.countries.map((x, c) => ({ id: x.id, d: change((i) => i === c) })).filter((x) => x.id !== iso).sort((p, q) => p.d - q.d).slice(0, 6);
  console.log(`after ${y} years: ${iso} ${own.toFixed(1)}% | rest of world ${change((c) => c !== C).toFixed(2)}% | world ${(world / own).toFixed(2)}% per 1% | hardest hit ${worst.map((x) => `${x.id} ${x.d.toFixed(0)}%`).join(', ')}`);
});
