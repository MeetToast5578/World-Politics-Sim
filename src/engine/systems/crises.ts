// Crises between governments (monthly). Diplomacy decides in January which pairs of countries will have one during the
// year; this file plays it out until one side gives in, both agree, it fades away, or it becomes a war. Every war between
// states starts here.
//
// A crisis stands at one of three levels (threats, armies on the move, clashes). Every month each government chooses:
//   escalate   to the next level; from clashes that is war. Likelier between neighbours with a history of conflict and in
//              times of unrest; an old claim and nuclear weapons hold governments back
//   give in    likelier the weaker the side; nobody gives up a claim lightly, and voters punish it
//   talk       when both do, they settle
//   hold firm  (what is left); when neither side moves, the crisis may fade away
// The chances are a softmax over these four. The weights come from fits to the 120 crises of 1990-2021 (International
// Crisis Behavior project 14, see params.ts). One constant (offWar) is solved at t0, so that as many crises become wars as
// UCDP counts. Each crisis has its own random numbers, so what happens in one never changes another.
import type { Baseline } from '../types';
import type { Params } from '../params';
import { Rng } from '../rng';
import type { Crisis, SimEvent, WorldState } from '../state';
import type { TradeNet } from './trade';
import { crisisHazards, crisisReasons, pairOf, reasons, standoff, sum, type PairNet } from './diplomacy';
import { effMil, interstateFlags, projectors, reach, solveOffset, startWar, umbrella, type ConflictNet } from './conflict';

const logistic = (x: number) => 1 / (1 + Math.exp(-x));
/** What a government can do about a crisis each month, for those who decide themselves and those who are told. */
export const CHOICES = ['escalate', 'talk', 'yield', 'hold'] as const;
type Choice = (typeof CHOICES)[number];
type Chances = Record<Exclude<Choice, 'hold'>, number>;

function emit(st: WorldState, e: Omit<SimEvent, 'd'>) { st.events.push({ d: st.day, ...e }); }

/** What every government sees when it decides, the same for all crises of a month. */
function lookAround(st: WorldState, p: Params, net: ConflictNet) {
  return { nuclear: umbrella(st, net), major: projectors(st, p), fighting: interstateFlags(st) };
}
type View = ReturnType<typeof lookAround>;

/** Can c attack o? Only a neighbour, unless c is among the largest militaries. */
const canReach = (st: WorldState, net: ConflictNet, v: View, c: number, o: number) => net.contig[c * st.n + o] === 1 || v.major[c] === 1;

/** Share of the moves towards war that come from a: usually whoever started their past clashes, a little more often the stronger. */
const pressing = (st: WorldState, p: Params, pn: PairNet, q: number, a: number, b: number) =>
  logistic(p.crises.first * (pn.i[q] === a ? 1 : -1) * pn.first[q] + p.crises.stronger * Math.log((effMil(st, p, a) + 1e6) / (effMil(st, p, b) + 1e6)));

/** The chances of each choice for both sides this month, and what they weigh. */
function weigh(st: WorldState, p: Params, net: ConflictNet, pn: PairNet, v: View, k: Pick<Crisis, 'a' | 'b' | 'back' | 'level'>, peace = false) {
  const P = p.crises, f = st.f, n = st.n, { a, b, back, level } = k, q = pairOf(pn, n, a, b), claim = st.pair.claim[q];
  const strength = (c: number, o: number, helper: number) => effMil(st, p, c) * reach(net, p, n, c, o) + (helper < 0 ? 0 : effMil(st, p, helper) * reach(net, p, n, helper, o));
  const sa = strength(a, b, back[0]), sb = strength(b, a, back[1]), win = sa / (sa + sb);
  const nuclear = Math.max(v.nuclear[a], back[0] < 0 ? 0 : v.nuclear[back[0]]) + Math.max(v.nuclear[b], back[1] < 0 ? 0 : v.nuclear[back[1]]);
  const restless = f.unrest[a] > f.unrest[b] ? a : b, unrest = f.unrest[restless], press = pressing(st, p, pn, q, a, b);
  const push = [P.contiguity * net.contig[a * n + b], P.grievance * Math.log1p(st.pair.grievance[q]), P.unrest * unrest, -P.claim * claim, -P.nuclear * nuclear];
  const retreat = (w: number, c: number) => [-P.power * (2 * w - 1), -P.firm * claim, -P.nuclearFirm * nuclear, -P.audience * f.demo[c]];
  const danger = sum([st.g.offWar, P.steps[level - 1], ...push]);
  const side = (c: number, o: number, w: number, share: number): Chances => {
    // clashes need armies that can meet; a country already at war with another does not start a second war
    const can = level === 1 || (canReach(st, net, v, c, o) && (level < 3 || peace || !(v.fighting[c] || v.fighting[o])));
    const e = can ? share * Math.exp(danger) : 0, t = Math.exp(P.talk);
    const y = Math.exp(sum([P.yield, ...retreat(w, c)]));
    const all = 1 + e + t + y;
    return { escalate: e / all, talk: t / all, yield: y / all };
  };
  return { win, nuclear, unrest, restless, claim, press, A: side(a, b, win, press), B: side(b, a, 1 - win, 1 - press),
    whyEscalate: (c: number) => reasons(['border', 'grievance', 'unrest', 'claim', 'nuclear', 'push'], [...push, Math.log(2 * (c === a ? press : 1 - press))]),
    whyYield: (c: number) => reasons(['weaker', 'claim', 'nuclear', 'audience'], retreat(c === a ? win : 1 - win, c)) };
}

const choose = (u: number, c: Chances): Choice => (u < c.escalate ? 'escalate' : (u -= c.escalate) < c.talk ? 'talk' : u - c.talk < c.yield ? 'yield' : 'hold');

/** At which level the crisis breaks out: clashes only between armies that can meet. */
function firstLevel(st: WorldState, p: Params, net: ConflictNet, v: View, a: number, b: number, u: number): number {
  const [words, armies] = p.crises.start, level = u < words ? 1 : u < words + armies ? 2 : 3;
  return level === 3 && !canReach(st, net, v, a, b) && !canReach(st, net, v, b, a) ? 1 : level;
}

/** Chance that a crisis ends in war from each of the three levels, as things stand. peace: as if nobody else were at war. */
export function warChance(st: WorldState, p: Params, net: ConflictNet, pn: PairNet, k: Pick<Crisis, 'a' | 'b' | 'back'>, v = lookAround(st, p, net), peace = false): number[] {
  const out = [0, 0, 0];
  let on = 1;
  for (let level = 3; level >= 1; level--) {
    const { A, B } = weigh(st, p, net, pn, v, { ...k, level }, peace);
    const calm = (1 - A.escalate) * (1 - B.escalate), quiet = (1 - A.escalate - A.yield) * (1 - B.escalate - B.yield) - A.talk * B.talk;
    out[level - 1] = on *= (1 - calm) / (1 - quiet * (1 - p.crises.fade)); // up a level before anything else ends it
  }
  return out;
}

/** Chance of armed clashes with another country within a year, for every country, and with whom first of all (−1: nobody):
 *  what generals plan for. */
export interface Danger { risk: Float64Array; from: Int32Array }
export function conflictRisk(st: WorldState, b: Baseline, p: Params, trade: TradeNet, net: ConflictNet, pn: PairNet): Danger {
  const v = lookAround(st, p, net), h = crisisHazards(st, b, p, trade, pn), calm = new Float64Array(st.n).fill(1), [words, armies] = p.crises.start;
  const from = new Int32Array(st.n).fill(-1), most = new Float64Array(st.n);
  h.forEach((x, q) => {
    if (x < 1e-5) return;
    const [w1, w2, w3] = warChance(st, p, net, pn, { a: pn.i[q], b: pn.j[q], back: [-1, -1] }, v, true); // war is one step after clashes
    if (!(w3 > 0)) return;
    const r = x * ((words * w1 + armies * w2) / w3 + 1 - words - armies);
    for (const [c, o] of [[pn.i[q], pn.j[q]], [pn.j[q], pn.i[q]]]) { calm[c] *= 1 - r; if (r > most[c]) { most[c] = r; from[c] = o; } }
  });
  return { risk: calm.map((x) => 1 - x), from };
}

export function initCrises(st: WorldState, b: Baseline, p: Params, trade: TradeNet, net: ConflictNet, pn: PairNet): void {
  const v = lookAround(st, p, net), h = crisisHazards(st, b, p, trade, pn), risky = h.flatMap((x, q) => (x > 1e-5 ? [q] : []));
  // countries now at war count as if they were not: their war will end while the constant stays
  st.g.offWar = solveOffset((c) => {
    st.g.offWar = c;
    return risky.reduce((s, q) => s + h[q] * warChance(st, p, net, pn, { a: pn.i[q], b: pn.j[q], back: [-1, -1] }, v, true).reduce((x, w, i) => x + w * p.crises.start[i], 0), 0);
  }, p.conflict.interstate.steady * b.meta.conflict.interstate.onsetsPerYear);
}

function relations(st: WorldState, q: number, grievance: number, trust: number) {
  st.pair.grievance[q] = Math.max(0, st.pair.grievance[q] + grievance); st.pair.trust[q] = Math.min(1, Math.max(-1, st.pair.trust[q] + trust));
}

/** The crisis becomes public, at the level k.level: k.a makes the threats. */
function breakOut(st: WorldState, p: Params, pn: PairNet, k: Crisis): void {
  const q = pairOf(pn, st.n, k.a, k.b), { grievanceAdd, trustLoss } = p.diplomacy.crisis;
  emit(st, { k: 'diplomatic_crisis', c: k.a, o: k.b, v: k.level, x: { id: k.id, trust: st.pair.trust[q], grievance: st.pair.grievance[q], unrest: Math.max(st.f.unrest[k.a], st.f.unrest[k.b]), claim: st.pair.claim[q], over: k.over, ...crisisReasons(st, p, pn, q) } });
  relations(st, q, grievanceAdd, -trustLoss);
  standBehind(st, p, pn, k, 0); standBehind(st, p, pn, k, 1);
}

/** The great power behind one side (0: k.a, 1: k.b), if any, says so to the other side. */
export function standBehind(st: WorldState, p: Params, pn: PairNet, k: Crisis, side: 0 | 1): void {
  const d = k.back[side], [x, enemy] = side ? [k.b, k.a] : [k.a, k.b], q = d < 0 ? -1 : pairOf(pn, st.n, d, enemy), { grievanceAdd, trustLoss } = p.diplomacy.crisis;
  if (q < 0) return;
  emit(st, { k: 'diplomatic_crisis', c: d, o: enemy, x: { id: k.id, trust: st.pair.trust[q], grievance: st.pair.grievance[q], claim: 0, over: x, stepIn: 1 } });
  relations(st, q, grievanceAdd, -trustLoss);
}

/** c threatens o, today. A great power that promised to defend one of them may stand behind it, as in any other crisis. */
export function threaten(st: WorldState, p: Params, pn: PairNet, c: number, o: number): void {
  const id = st.g.crisisSeq++, seed = (Math.imul(st.rng.diplomacy[0] ^ st.day, 0x9e3779b1) + id) >>> 0, // reads the stream, never moves it
    { back, over } = standoff(st, p, pn, c, o);
  const k: Crisis = { id, a: c, b: o, start: st.day, level: 1, months: 0, over, back: new Rng(seed).next() < p.diplomacy.crisis.stepIn ? back : [-1, -1], say: [-1, -1], seed };
  st.crises.push(k);
  breakOut(st, p, pn, k);
}

/** Can c take its crisis with o one step further: are its armies in reach, and free? */
export function canEscalate(st: WorldState, p: Params, net: ConflictNet, k: Crisis, c: number): boolean {
  const v = lookAround(st, p, net), o = c === k.a ? k.b : k.a;
  return k.level === 1 || (canReach(st, net, v, c, o) && (k.level < 3 || !(v.fighting[c] || v.fighting[o])));
}

/** One month of every crisis under way. Returns true if relations between countries changed. */
export function crisesMonthly(st: WorldState, p: Params, net: ConflictNet, pn: PairNet): boolean {
  if (!st.crises.length) return false;
  const P = p.crises, n = st.n, f = st.f, before = st.events.length, over = new Set<Crisis>();
  let v = lookAround(st, p, net);
  const at = (x: number, y: number) => pairOf(pn, n, x, y);
  const cheer = (c: number, by: number) => { f.approval[c] = Math.min(0.98, Math.max(0.02, f.approval[c] + by)); };
  for (const k of st.crises) {
    if (k.start > st.day) continue;
    if (st.wars.some((w) => w.kind === 'interstate' && ((w.a.includes(k.a) && w.b.includes(k.b)) || (w.a.includes(k.b) && w.b.includes(k.a))))) { over.add(k); continue; } // drawn into a war against each other
    const rng = new Rng((k.seed + Math.imul(++k.months, 0x9e3779b1)) >>> 0), q = at(k.a, k.b);
    if (k.level === 0) {
      if (rng.next() >= pressing(st, p, pn, q, k.a, k.b)) { [k.a, k.b] = [k.b, k.a]; k.back.reverse(); }
      if (k.a === st.g.player) { over.add(k); continue; } // nobody threatens in a player's name
      k.level = firstLevel(st, p, net, v, k.a, k.b, rng.next());
      breakOut(st, p, pn, k);
      continue;
    }
    const w = weigh(st, p, net, pn, v, k), uA = rng.next(), uB = rng.next(), uFade = rng.next(), uFirst = rng.next();
    /** A player who says nothing stands firm; what can no longer be done is not done. */
    const decide = (side: 0 | 1, c: number, u: number, chances: Chances): Choice => {
      const told = k.say[side] >= 0 ? CHOICES[k.say[side]] : c === st.g.player ? 'hold' : null;
      return told === null ? choose(u, chances) : told === 'escalate' && !chances.escalate ? 'hold' : told;
    };
    const A = decide(0, k.a, uA, w.A), B = decide(1, k.b, uB, w.B), told = [k.a, k.b].map((c, i) => k.say[i] >= 0 || c === st.g.player);
    k.say = [-1, -1];
    const why = { id: k.id, win: w.win, claim: w.claim, nuclear: w.nuclear, unrest: w.unrest, unrestIn: w.restless, grievance: st.pair.grievance[q], months: k.months, level: k.level, over: k.over };
    /** The reasons of the government that made the choice, or that it was told to. */
    const because = (c: number, chance: number, own: Record<string, number>): Record<string, number> => (told[c === k.a ? 0 : 1] ? { told: 1 } : { chance, ...own });
    /** c, o: the winner and the loser, or both sides of a settlement (v: 1 given in, 2 settled, 3 faded) */
    const end = (how: number, c: number, o: number, own = {}) => { over.add(k); emit(st, { k: 'crisis_over', c, o, v: how, x: { ...why, win: c === k.a ? w.win : 1 - w.win, ...own } }); };
    if (A === 'escalate' || B === 'escalate') {
      const first = A === B ? uFirst < w.press : A === 'escalate', [c, o] = first ? [k.a, k.b] : [k.b, k.a], win = first ? w.win : 1 - w.win, own = because(c, (first ? w.A : w.B).escalate, w.whyEscalate(c));
      if (++k.level <= 3) { emit(st, { k: 'crisis_escalated', c, o, v: k.level, x: { ...why, win, ...own } }); continue; }
      over.add(k);
      startWar(st, p, net, pn, c, o, k.back[first ? 1 : 0], rng, { ...why, win, ...own });
      v = lookAround(st, p, net);
    } else if ((A === 'yield') !== (B === 'yield')) {
      const [winner, loser] = B === 'yield' ? [k.a, k.b] : [k.b, k.a];
      cheer(winner, P.prestige); cheer(loser, -P.prestige);
      end(1, winner, loser, because(loser, (loser === k.a ? w.A : w.B).yield, w.whyYield(loser)));
    } else if (A !== 'hold' && B !== 'hold') {
      relations(st, q, -p.diplomacy.crisis.grievanceAdd / 2, p.diplomacy.crisis.trustLoss);
      end(2, k.a, k.b);
    } else if (uFade < P.fade) end(3, k.a, k.b);
  }
  if (over.size) st.crises = st.crises.filter((k) => !over.has(k));
  return st.events.length > before;
}
