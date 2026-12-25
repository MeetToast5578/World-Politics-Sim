// Refugees: who fled where, who goes back.
//
// Fleeing (monthly, from systems/conflict.ts): people per battle death, slowing as those able to leave have left. They go
//   where distance, a shared border, size and wealth draw them, and where people from their country already live.
// Return (yearly): a share goes home every year, more once the fighting has stopped; others settle for good.
// Not modelled: flight from persecution without a war, people displaced inside their own country.
import type { Baseline } from '../types';
import type { Params } from '../params';
import type { WorldState } from '../state';
import { cohortIndex, AGES, totalPop } from '../state';
import { aggregate, gdpPppPc } from './demography';

export function initRefugees(st: WorldState, b: Baseline): void {
  const idx = new Map(b.countries.map((c, k) => [c.id, k]));
  st.refugees = b.meta.refugees.stocks.map(([o, h, n]) => ({ o: idx.get(o)!, h: idx.get(h)!, n }));
}

/** Refugees from country o now abroad. */
export const abroad = (st: WorldState, o: number) => st.refugees.reduce((s, r) => s + (r.o === o ? r.n : 0), 0);

/** Move n people of `from` to `to`, with the age and religion mix of `origin` (their home country). */
export function movePeople(st: WorldState, from: number, to: number, n: number, origin = from): number {
  const co = st.cohorts, R = st.nRel, rel = st.religion;
  const total = totalPop(st, origin), Pf = totalPop(st, from), Pt = totalPop(st, to);
  if (!(n > 0) || !(total > 0)) return 0;
  const share = n / total;
  let moved = 0;
  for (const sex of [0, 1]) {
    const a = cohortIndex(from, sex), b = cohortIndex(to, sex), o = cohortIndex(origin, sex);
    for (let x = 0; x < AGES; x++) { const m = Math.min(co[o + x] * share, co[a + x]); co[a + x] -= m; co[b + x] += m; moved += m; }
  }
  if (origin !== to) for (let r = 0; r < R; r++) rel[to * R + r] = (rel[to * R + r] * Pt + rel[origin * R + r] * moved) / (Pt + moved);
  if (origin !== from) { // those who leave a host take their own mix with them
    let sum = 0;
    for (let r = 0; r < R; r++) sum += rel[from * R + r] = Math.max(0, rel[from * R + r] * Pf - rel[origin * R + r] * moved);
    for (let r = 0; r < R; r++) rel[from * R + r] /= sum;
  }
  return moved;
}

/** Where people fleeing o go: [host, share], hosts below 2% left out. */
function hosts(st: WorldState, p: Params, dist: Float64Array, contig: Uint8Array, o: number, enemy: number): [number, number][] {
  const P = p.refugees, n = st.n, w = new Float64Array(n);
  let sum = 0;
  for (let j = 0; j < n; j++) if (j !== o && j !== enemy) sum += w[j] = totalPop(st, j) ** P.pop * gdpPppPc(st, j) ** P.income * (dist[o * n + j] + 100) ** -P.distance * Math.exp(P.border * contig[o * n + j]);
  const there = abroad(st, o), k = there > 0 ? P.network : 0;
  for (let j = 0; j < n; j++) w[j] *= (1 - k) / sum;
  if (k) for (const r of st.refugees) if (r.o === o) w[r.h] += (k * r.n) / there;
  const big = Array.from(w, (x, j): [number, number] => [j, x]).filter(([, x]) => x >= 0.02), kept = big.reduce((s, [, x]) => s + x, 0);
  return big.map(([j, x]) => [j, x / kept]);
}

/** People flee country o because of `deaths` battle deaths this month. */
export function flee(st: WorldState, p: Params, dist: Float64Array, contig: Uint8Array, o: number, enemy: number, deaths: number): void {
  const P = p.refugees, home = totalPop(st, o), out = abroad(st, o);
  const n = Math.min(P.maxMonthly * home, deaths * P.perDeath) * Math.max(0, 1 - out / (P.maxAbroad * (home + out)));
  if (!(n >= 1)) return;
  for (const [h, share] of hosts(st, p, dist, contig, o, enemy)) {
    const moved = movePeople(st, o, h, n * share), known = st.refugees.find((r) => r.o === o && r.h === h);
    if (known) known.n += moved; else st.refugees.push({ o, h, n: moved });
    aggregate(st, h);
  }
  aggregate(st, o);
}

export function refugeesYearly(st: WorldState, p: Params): void {
  const P = p.refugees, f = st.f, home = new Float64Array(st.n), touched = new Set<number>();
  for (const r of st.refugees) {
    const back = movePeople(st, r.h, r.o, r.n * (f.warLoad[r.o] > 0 ? P.returnWar : P.returnPeace), r.o);
    r.n -= back + r.n * P.settle;
    home[r.o] += back; touched.add(r.h).add(r.o);
  }
  st.refugees = st.refugees.filter((r) => r.n >= 100);
  for (const c of touched) aggregate(st, c);
  // the first big return after a war (its memory fades from 1 when the fighting stops)
  for (let c = 0; c < st.n; c++) if (home[c] >= 1e5 && f.warLoad[c] === 0 && f.warMem[c] > Math.exp(-1 / p.conflict.memoryYears) - 1e-9 && f.warMem[c] < 1)
    st.events.push({ d: st.day, k: 'refugees_return', c, v: home[c], x: { abroad: abroad(st, c) } });
}
