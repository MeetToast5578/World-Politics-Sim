// Everything a government can be told to do, in one list. A player gives these orders (Simulation.order); the computer's
// governments do the same things with the same functions, but decide for themselves in systems/ (budget, crises,
// diplomacy, organisations, ethnic). So nobody has powers that others lack.
//
// Every order is kept in st.orders. World = start data + seed + branches + orders, so any moment can be rebuilt exactly.
// Orders use no shared random numbers: the luck of the rest of the world does not depend on what a player does.
import type { Simulation } from './sim';
import type { Action, Treaty, War, WorldState } from './state';
import { alive } from './state';
import { treatyLabel } from './systems/diplomacy';
import { HELD } from './systems/budget';
import { stopPaying } from './systems/economy';
import { fortunes, giveUp, interstateFlags, joinWar, makePeace } from './systems/conflict';
import { canEscalate, CHOICES, standBehind, threaten } from './systems/crises';
import { allied, bringsMembership, dropDead, joinTreaty, leaveTreaty, pactOffer, pairOf, sanctionsBy, setSanctions, signPact, standoff, threats, treatyRefusal } from './systems/diplomacy';
import { EXCLUDED, setAccess } from './systems/ethnic';
import { applied, leaveOrganisation } from './systems/organisations';

type World = Pick<Simulation, 'st' | 'params' | 'baseline' | 'trade' | 'pairs' | 'cnet'>;
interface Rule {
  o?: true;                                    // needs another country
  refuse(w: World, a: Action): string | null;  // why it cannot be done, in words; null if it can
  apply(w: World, a: Action): void;
}

const name = (w: World, c: number) => w.baseline.countries[c].name;
const pct = (x: number) => `${+(x * 100).toFixed(1)}%`;
const strangers = 'The two countries have hardly any relations.';
const known = (w: World, a: Action) => pairOf(w.pairs, w.st.n, a.c, a.o!) >= 0;
const atWar = (st: WorldState, c: number, o: number) => st.wars.some((w) => w.kind === 'interstate' && ((w.a.includes(c) && w.b.includes(o)) || (w.b.includes(c) && w.a.includes(o))));

/** A budget lever, as a share of GDP. It stays where it is put until 'budget.release'. */
const lever = (what: string, bit: number, range: (w: World, c: number) => [number, number], set: (st: WorldState, c: number, v: number) => void): Rule => ({
  refuse: (w, a) => { const [lo, hi] = range(w, a.c); return a.v! >= lo && a.v! <= hi ? null : `${what} must be between ${pct(lo)} and ${pct(hi)} of the economy.`; },
  apply: ({ st }, a) => { st.f.held[a.c] |= bit; set(st, a.c, a.v!); },
});
function release(w: World, c: number, bits: number): void {
  const f = w.st.f;
  if (f.held[c] & bits & HELD.taxes) f.rev0[c] /= 1 + w.params.politics.ideologyFiscal * f.ideology[c]; // the government goes on from here
  f.held[c] &= ~bits;
}

const treatyOf = (w: World, a: Action): Treaty | undefined => w.st.treaties[a.id!];
const warOf = (w: World, a: Action): War | undefined => w.st.wars.find((x) => x.id === a.id && x.kind === 'interstate');
const crisisOf = (w: World, a: Action) => w.st.crises.find((k) => k.id === a.id && k.level > 0);
const orgOf = (w: World, a: Action) => w.baseline.meta.organisations[a.id!];
const membership = (w: World, a: Action) => w.st.orgMember[a.c * w.st.nOrg + a.id!];

export const ACTIONS: Record<string, Rule> = {
  /** Decide for a country from now on (v 0: stop). Its ministers go on with the budget until told otherwise; on
   *  sanctions, treaties, organisations, ethnic groups and crises nobody else decides any more. */
  play: {
    refuse: () => null,
    apply: (w, a) => {
      if (w.st.g.player >= 0) release(w, w.st.g.player, w.st.f.held[w.st.g.player]);
      w.st.g.player = a.v === 0 ? -1 : a.c;
    },
  },

  // ---- budget (v: share of GDP). Changes take effect over a few years, as in real budgets.
  'budget.taxes': lever('Government revenue', HELD.taxes, () => [0.02, 0.6], (st, c, v) => { st.f.rev0[c] = v; }),
  'budget.spending': lever('Civil spending', HELD.spending, (w, c) => [w.params.fiscal.floor * w.st.f.civRef[c], 0.6], (st, c, v) => { st.f.civGoal[c] = v; }),
  'budget.army': lever('The military budget', HELD.army, () => [0.001, 0.4], (st, c, v) => { st.f.milex0[c] = v; }),
  /** Leave levers to the government again (id: sum of HELD bits). */
  'budget.release': { refuse: (w, a) => (w.st.f.held[a.c] & a.id! ? null : 'The government decides this itself already.'), apply: (w, a) => release(w, a.c, a.id!) },
  'budget.default': {
    refuse: ({ st: { f } }, a) => (f.shutOut[a.c] > 0 ? 'It has only just stopped paying; nobody lends to it.' : f.debt[a.c] < 0.05 * f.gdp[a.c] ? 'It has hardly any debt.' : null),
    apply: (w, a) => stopPaying(w.st, w.params, a.c),
  },

  // ---- diplomacy
  /** v: 0 lift, 0.4 targeted, 1 comprehensive */
  sanctions: {
    o: true,
    refuse: (w, a) => (!known(w, a) ? strangers : ![0, 0.4, 1].includes(a.v!) ? 'Sanctions are targeted, comprehensive or none.' : sanctionsBy(w.st, w.pairs, a.c, a.o!) === a.v ? (a.v ? 'These sanctions are in force already.' : 'There are no sanctions to lift.') : null),
    apply: (w, a) => setSanctions(w.st, w.params, w.trade, w.pairs, a.c, a.o!, a.v!),
  },
  pact: {
    o: true,
    refuse: (w, a) => pactOffer(w.st, w.params, w.pairs, a.c, a.o!),
    apply: (w, a) => { const { T } = threats(w.st, w.pairs); signPact(w.st, w.params, w.pairs, a.c, a.o!, T[a.c], T[a.o!]); },
  },
  /** id: position in st.treaties */
  'treaty.join': {
    refuse: (w, a) => { const t = treatyOf(w, a); return !t ? 'There is no such treaty.' : t.members.includes(a.c) ? 'It is a member already.' : treatyRefusal(w.st, w.baseline, w.params, w.pairs, a.c, t); },
    apply: (w, a) => { const { T, src } = threats(w.st, w.pairs); joinTreaty(w.st, w.params, w.pairs, a.c, treatyOf(w, a)!, T[a.c], src[a.c]); },
  },
  'treaty.leave': {
    refuse: (w, a) => { const t = treatyOf(w, a); return !t?.members.includes(a.c) ? 'It is not a member.' : bringsMembership(t) ? 'This promise comes with membership of the organisation.' : null; },
    apply: (w, a) => { const { T, src } = threats(w.st, w.pairs); leaveTreaty(w.st, w.params, w.pairs, a.c, treatyOf(w, a)!, T[a.c], src[a.c]); dropDead(w.st); },
  },
  /** An application (id: which organisation). The members decide in the years that follow, by the rules for everybody. */
  'org.join': {
    refuse: (w, a) => (!orgOf(w, a) ? 'There is no such organisation.' : [1, 2].includes(membership(w, a)) ? 'It is a member already.' : !w.params.organisations.rules[orgOf(w, a).id] ? 'It takes no new members.' : applied(w.st, a.c, a.id!) ? 'It has applied already.' : null),
    apply: () => {},
  },
  'org.leave': {
    refuse: (w, a) => (orgOf(w, a) && [1, 2].includes(membership(w, a)) ? null : 'It is not a member.'),
    apply: (w, a) => leaveOrganisation(w.st, w.pairs, a.c, a.id!),
  },

  // ---- crises and war
  threaten: {
    o: true,
    refuse: (w, a) => (!known(w, a) ? strangers : atWar(w.st, a.c, a.o!) ? 'They are at war already.'
      : w.st.crises.some((k) => k.level > 0 && [k.a, k.b].includes(a.c) && [k.a, k.b].includes(a.o!)) ? 'They are in a crisis already.'
      : !standoff(w.st, w.params, w.pairs, a.c, a.o!).near ? `${name(w, a.o!)} is too far away to take the threat seriously.` : null),
    apply: (w, a) => threaten(w.st, w.params, w.pairs, a.c, a.o!),
  },
  /** What to do this month in a crisis (id) of its own; v: position in CHOICES. Without an order a player holds firm. */
  crisis: {
    refuse: (w, a) => {
      const k = crisisOf(w, a);
      if (!k || (k.a !== a.c && k.b !== a.c)) return 'It is not in this crisis.';
      if (!CHOICES[a.v!]) return 'There is no such choice.';
      if (CHOICES[a.v!] !== 'escalate' || canEscalate(w.st, w.params, w.cnet, k, a.c)) return null;
      const busy = k.level === 3 && [k.a, k.b].find((c) => interstateFlags(w.st)[c]);
      return typeof busy === 'number' ? `${name(w, busy)} is fighting another war already.` : 'Its army cannot get there.';
    },
    apply: (w, a) => { const k = crisisOf(w, a)!; k.say[k.a === a.c ? 0 : 1] = a.v!; },
  },
  /** Stand behind one side (o) of somebody else's crisis (id). */
  'crisis.back': {
    o: true,
    refuse: (w, a) => {
      const k = crisisOf(w, a);
      if (!k || ![k.a, k.b].includes(a.o!)) return 'There is no such crisis.';
      if ([k.a, k.b, ...k.back].includes(a.c)) return 'It is part of this crisis already.';
      const side = k.a === a.o ? 0 : 1, enemy = side ? k.a : k.b;
      return k.back[side] >= 0 ? `${name(w, k.back[side])} stands behind ${name(w, a.o!)} already.` : allied(w.st, a.c, enemy) ? `It is an ally of ${name(w, enemy)}.` : pairOf(w.pairs, w.st.n, a.c, enemy) < 0 ? strangers : null;
    },
    apply: (w, a) => { const k = crisisOf(w, a)!, side = k.a === a.o ? 0 : 1; k.back[side] = a.c; standBehind(w.st, w.params, w.pairs, k, side); },
  },
  /** Enter a war (id) on the side of o. */
  'war.join': {
    o: true,
    refuse: (w, a) => {
      const war = warOf(w, a);
      if (!war || ![...war.a, ...war.b].includes(a.o!)) return 'There is no such war.';
      if (interstateFlags(w.st)[a.c]) return 'Its army is fighting a war already.';
      const enemy = (war.a.includes(a.o!) ? war.b : war.a).find((e) => allied(w.st, a.c, e));
      return enemy === undefined ? null : `It is an ally of ${name(w, enemy)}.`;
    },
    apply: (w, a) => joinWar(w.st, w.params, w.pairs, warOf(w, a)!, a.c, a.o!),
  },
  /** Offer to stop where the armies stand. shortcut: wars between states only; talks with rebels need data on real ones. */
  'war.peace': {
    refuse: (w, a) => {
      const war = warOf(w, a);
      if (!war || (war.a[0] !== a.c && war.b[0] !== a.c)) return 'It does not lead a side in such a war.';
      const enemy = war.a[0] === a.c ? war.b[0] : war.a[0], P = w.params.conflict;
      // an attacker stops when it no longer expects to win, a defender when it need not give up land or has lost
      if (enemy === war.a[0]) return (w.st.day - war.start) / 365.25 < P.talks || fortunes(war, enemy) > 0 ? `${name(w, enemy)} still expects to win.` : null;
      return war.goal === 'territory' && war.occ >= 0.05 && fortunes(war, enemy) > -P.outcome.victory ? `${name(w, enemy)} will not give up the land it has lost.` : null;
    },
    apply: (w, a) => makePeace(w.st, w.params, w.cnet, w.pairs, warOf(w, a)!),
  },
  /** Give up: an ally goes home, a leader accepts defeat. */
  'war.quit': {
    refuse: (w, a) => { const war = warOf(w, a); return war && [...war.a, ...war.b].includes(a.c) ? null : 'It is not in such a war.'; },
    apply: (w, a) => giveUp(w.st, w.params, w.cnet, w.pairs, warOf(w, a)!, a.c),
  },

  // ---- at home
  /** Give an ethnic group (id: position in st.groups) a share of power (v 1) or take it away (v 0). */
  group: {
    refuse: ({ st }, a) => {
      const g = st.groups[a.id!];
      return g?.c !== a.c ? 'This group does not live there.' : g.status === 4 ? 'This group rules the country.' : (g.status > EXCLUDED) === (a.v !== 0) ? 'That is so already.' : null;
    },
    apply: ({ st }, a) => setAccess(st, a.id!, a.v !== 0),
  },
};

/** Why country a.c cannot do this now; null if it can. */
export function refusal(w: World, a: Action): string | null {
  const rule = Object.hasOwn(ACTIONS, a.k) ? ACTIONS[a.k] : null, isCountry = (c: unknown) => Number.isInteger(c) && (c as number) >= 0 && (c as number) < w.st.n && alive(w.st, c as number);
  if (!rule) return 'There is no such action.';
  if (!isCountry(a.c) || (rule.o && (!isCountry(a.o) || a.o === a.c))) return 'There is no such country.';
  return rule.refuse(w, a);
}

/** An order as a button: what it says, the order itself, and why it cannot be given now (null if it can). */
export interface Offer { group: string; label: string; action: Action; no: string | null }

/** What the player can do on the page of country c: at home, or towards c. */
export function offers(w: World, c: number): Offer[] {
  const { st } = w, f = st.f, me = st.g.player, out: Offer[] = [];
  const offer = (group: string, label: string, action: Omit<Action, 'c'>, hide = false) => {
    const a = { ...action, c: me }, no = refusal(w, a);
    if (!no || !hide) out.push({ group, label, action: a, no });
  };
  if (me < 0 || !alive(st, me) || !alive(st, c)) return out;
  if (c === me) {
    const step = (what: string, k: string, now: number, by: number) => { for (const d of [-by, by]) offer('Budget', `${what} ${pct(now)} of the economy: ${d < 0 ? 'cut' : 'raise'} to ${pct(Math.max(0, now + d))}`, { k, v: now + d }); };
    step('Taxes', 'budget.taxes', f.rev0[c], 0.01);
    step('Public services', 'budget.spending', f.held[c] & HELD.spending ? f.civGoal[c] : f.civShare[c], 0.01);
    step('Army', 'budget.army', f.milex0[c], 0.005);
    if (f.held[c]) offer('Budget', 'Leave the budget to the ministers again', { k: 'budget.release', id: f.held[c] });
    offer('Budget', 'Stop paying the public debt', { k: 'budget.default' });
    st.orgIds.forEach((_, id) => { const org = w.baseline.meta.organisations[id].name; offer('Organisations and alliances', `Apply to join ${org}`, { k: 'org.join', id }, true); offer('Organisations and alliances', `Leave ${org}`, { k: 'org.leave', id }, true); });
    st.treaties.forEach((t, id) => { const label = treatyLabel(t, (x) => name(w, x)); offer('Organisations and alliances', `Join ${label}`, { k: 'treaty.join', id }, true); offer('Organisations and alliances', `Leave ${label}`, { k: 'treaty.leave', id }, true); });
    st.groups.forEach((g, id) => { if (g.c === c) for (const v of [1, 0]) offer('Ethnic groups', v ? `Give the ${g.name} a share of power` : `Shut the ${g.name} out of power`, { k: 'group', id, v }, true); });
    for (const k of st.crises) if (k.level > 0 && (k.a === c || k.b === c)) {
      const it = `Crisis with ${name(w, k.a === c ? k.b : k.a)}: `, says = { escalate: 'escalate', talk: 'offer talks', yield: 'give in', hold: 'hold firm' };
      CHOICES.forEach((x, v) => offer('Crises and wars', it + says[x], { k: 'crisis', id: k.id, v }));
    }
    for (const x of st.wars) if (x.kind === 'interstate' && [...x.a, ...x.b].includes(c)) {
      const it = `War with ${name(w, x.a.includes(c) ? x.b[0] : x.a[0])}: `;
      if (x.a[0] === c || x.b[0] === c) offer('Crises and wars', `${it}offer peace where the armies stand`, { k: 'war.peace', id: x.id });
      offer('Crises and wars', it + (x.a[0] === c || x.b[0] === c ? 'give up' : 'go home'), { k: 'war.quit', id: x.id });
    }
    return out;
  }
  const here = name(w, c), towards = `Towards ${here}`;
  for (const [v, label] of [[0.4, 'Targeted sanctions'], [1, 'Full sanctions'], [0, 'Lift our sanctions']] as const) offer(towards, label, { k: 'sanctions', o: c, v });
  offer(towards, 'Offer a defence pact', { k: 'pact', o: c });
  offer(towards, 'Threaten', { k: 'threaten', o: c });
  for (const k of st.crises) if (k.level > 0 && [k.a, k.b].includes(c) && ![k.a, k.b].includes(me)) offer(towards, `Stand behind ${here} in its crisis with ${name(w, k.a === c ? k.b : k.a)}`, { k: 'crisis.back', o: c, id: k.id });
  for (const x of st.wars) if (x.kind === 'interstate' && [...x.a, ...x.b].includes(c) && ![...x.a, ...x.b].includes(me)) offer(towards, `Join the war on the side of ${here}`, { k: 'war.join', o: c, id: x.id });
  return out;
}
