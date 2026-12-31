// Renders chronicle events as a plain headline plus a short "why" line. Every word is built only from values stored
// in the event, so the news can never claim something the simulation did not produce.
import type { SimEvent } from './state';
import { partyName } from './systems/parties';
import { treatyName } from './systems/diplomacy';
import { DEFAULT_PARAMS } from './params';

const BUDGET_PER_RISK = DEFAULT_PARAMS.budget.perRisk;

export interface Story { headline: string; why: string; weights: Weight[] }

const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;
const people = (v: number) => (v < 1e5 ? Math.round(v).toLocaleString('en') : v >= 1e9 ? `${+(v / 1e9).toFixed(1)} billion` : `${+(v / 1e6).toFixed(1)} million`);
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const deaths = (v: number) => (v >= 1e6 ? `${+(v / 1e6).toFixed(1)} million` : v >= 1e4 ? `${Math.round(v / 1e3)},000` : v >= 1000 ? `${(Math.round(v / 100) * 100).toLocaleString('en')}` : v >= 50 ? `${Math.round(v / 10) * 10}` : 'fewer than 50');
const years = (y: number) => (y < 1 ? `${Math.max(1, Math.round(y * 12))} month${Math.round(y * 12) === 1 ? '' : 's'}` : `${Math.round(y)} year${Math.round(y) === 1 ? '' : 's'}`);
const relation = (t: number) => (t < -0.5 ? 'deep distrust' : t < 0 ? 'mutual distrust' : t < 0.4 ? 'lukewarm relations' : 'good relations');

/** One reason that weighed on a decision. times: how much likelier (over 1) or less likely (under 1) it made it. */
export interface Weight { text: string; times: number }

/** What the reasons kept with an event (see `reasons` in systems/diplomacy.ts) mean in words. [made it likelier, less likely] */
const REASONS: Record<string, (more: boolean, c: string, o: string, x: Record<string, number>, name: (c: number) => string) => string> = {
  claim: () => 'an old claim to land',
  via: (_, _c, _o, x, name) => (x.over >= 0 ? `their quarrel over ${name(x.over)}` : 'a quarrel over another country'),
  grievance: () => 'a history of conflict',
  trust: (_, _c, _o, x) => ((x.trust ?? x.trustInMembers) < 0 ? 'distrust' : 'good relations'),
  unrest: (_, _c, _o, x, name) => (x.unrestIn >= 0 ? `unrest in ${name(x.unrestIn)}` : 'unrest at home'),
  democracy: () => 'checks on power in both countries',
  border: () => 'a common border',
  nuclear: () => 'nuclear weapons',
  push: (more, c) => (more ? `${c} is the one that wants change` : `${c} is not the one that wants change`),
  weaker: (more, _c, o) => (more ? `${o} has the weaker army` : `${o} has the stronger army`),
  audience: (_, _c, o) => `voters in ${o} punish a retreat`,
  coup: (_, _c, o) => `the overthrow of the government in ${o}`,
  threat: (_, c, o) => `${o} is a military threat to ${c}`,
  trade: () => 'trade it would lose',
  size: (_, c) => `${c} has the larger economy`,
  allies: () => 'allies that have done so already',
  fear: (_, c, _o, x, name) => (x.threatFrom >= 0 ? `${c} fears ${name(x.threatFrom)}` : 'a threat both of them fear'),
  region: () => 'they are close to each other',
};
function weights(e: SimEvent, c: string, o: string, name: (c: number) => string): Weight[] {
  const x = e.x ?? {};
  if (x.told) return [];
  return Object.entries(x).filter(([k, v]) => k[0] === '~' && REASONS[k.slice(1)] && Math.abs(v) >= 0.2).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 5)
    .map(([k, v]) => ({ text: REASONS[k.slice(1)](v > 0, c, o, x, name), times: Math.exp(v) }));
}

const since = (months: number, capital = false) => `${capital ? 'A' : 'a'}fter ${years(months / 12)} of crisis`;
const chance = (x: Record<string, number>, c: string) => (x.told ? `${c} did this on your orders.` : `The chance of this step was ${pct(x.chance)} that month. ${c} has ${pct(x.win)} of the two sides' military strength.`);

/** Names the news needs besides countries: organisations, and the real ruling party of a country (start data). */
export interface NewsContext { org?: (o: number) => string; party?: (c: number) => string | null | undefined; group?: (g: number) => string; leader?: (c: number) => string | null | undefined; dispute?: (a: number, b: number) => string | undefined; province?: (i: number) => string | undefined }

export function describeEvent(e: SimEvent, name: (c: number) => string, ctx: NewsContext = {}): Story {
  const org = ctx.org ?? (() => 'an international organisation');
  const party = (fam: number, rel: number, real: number) => (real && ctx.party?.(e.c)) || partyName(fam, rel);
  const c = e.c >= 0 ? name(e.c) : 'World', o = e.o !== undefined && e.o >= 0 ? name(e.o) : '', x = e.x ?? {};
  const s = (headline: string, why = ''): Story => ({ headline, why: x.told && !why.includes('your orders') ? `${why} ${c} did this on your orders.`.trim() : why, weights: weights(e, c, o, name) });
  const grp = (g: number | undefined) => (g !== undefined && g >= 0 && ctx.group ? ctx.group(g) : null);
  const place = (i: number, land: string) => { const at = ctx.province?.(i); return at && at !== land ? `${at}, ${land}` : land; };
  const rebels = grp(x.group), treaty = treatyName(x.treaty), pact = treaty && (treaty === 'NATO' ? treaty : `the ${treaty}`);
  switch (e.k) {
    case 'oil_shock':
      return s(`Oil prices ${e.v! > 0 ? 'surge' : 'collapse'} ${pct(Math.abs(e.v!))} in a year`, `The oil price index is now ${(x.price * 100).toFixed(0)} (100 at the start). Exporters gain, importers pay more.`);
    case 'el_nino':
      return s('A strong El Niño warms the Pacific', 'Rains fail in southern Africa, India and Australia and flood the coast of Peru. Harvests change all over the world.');
    case 'la_nina':
      return s('A strong La Niña cools the Pacific', 'Harvests change all over the world, the other way round from an El Niño.');
    case 'eruption':
      return s(`A giant volcano erupts in ${c}`, e.v! >= 7 ? 'Its ash dims the sun over the whole planet, as Tambora did in 1815. Harvests will fail everywhere for two years.' : 'Its ash cools the planet a little for two years, as Pinatubo did in 1991.');
    case 'warming':
      return s(`The world is now ${e.v} °C warmer than before the industrial age`, `Mankind emits ${x.emitted.toFixed(0)} billion tonnes of CO2 a year (${x.start.toFixed(0)} at the start). Hot countries lose harvests and work first.`);
    case 'sea_level':
      return s(`The sea has risen by ${(100 * e.v!).toFixed(0)} cm since the start`, 'Low coasts and islands lose land and buildings; rich countries hold it back with dikes.');
    case 'food_prices':
      return s(`Food prices jump: ${pct(e.v!)} above normal`, `${x.balance < 1 ? `The world grew ${pct(1 - x.balance, 1)} less than it eats` : 'The world has been eating into its stores'}; they are down to ${Math.round(x.stock * 365)} days.${Math.abs(x.nino) > 0.8 ? ` ${x.nino > 0 ? 'El Niño' : 'La Niña'} played a part.` : ''} Poor countries that buy their food suffer most.`);
    case 'famine':
      return s(`Famine in ${c}`, `People miss ${pct(x.hunger)} of the food they need to live; about ${deaths(e.v!)} died within a year. ${[x.war > 0.5 ? 'War keeps food from getting through.' : '', x.harvest < 0.9 ? `The harvest was ${pct(1 - x.harvest)} below normal.` : '', x.price > 1.2 ? `Food costs ${pct(x.price - 1)} more than normal.` : '', x.own < 0.6 ? `Its fields feed only ${pct(x.own)} of its people, and it cannot pay for the rest.` : ''].filter(Boolean).join(' ')}`);
    case 'famine_over':
      return s(`The famine in ${c} is over`);
    case 'harvest_failed':
      return s(`Harvest fails in ${c}`, `It brought in ${pct(e.v!)} less than last year.${place(x.province, c) !== c ? ` ${ctx.province!(x.province)} was hit worst.` : ''}${Math.abs(x.nino) > 0.05 ? ` The Pacific's ${x.nino < 0 ? 'swing hurt' : 'swing helped'}.` : ''} Farming makes up ${pct(x.agri)} of the economy.`);
    case 'drought':
      return s(`Drought in ${place(x.province, c)}`, `Fields there gave ${pct(1 - x.left)} less than normal. Harvests failed on ${pct(e.v!)} of the country's farmland; about ${people(x.people)} people live off it.${x.nino < -0.02 ? " The Pacific's swing played a part." : ''}`);
    case 'earthquake':
      return s(`Magnitude ${x.magnitude.toFixed(1)} earthquake strikes ${place(x.province, c)}`, `About ${deaths(e.v!)} people are dead${x.capital > 0.005 ? ` and ${pct(x.capital, 1)} of everything the country has built is destroyed` : ''}.`);
    case 'hurricane': case 'flood':
      return s(`${e.k === 'flood' ? 'Floods devastate' : 'A great storm devastates'} ${place(x.province, c)}`, `About ${deaths(e.v!)} people are dead; the damage comes to ${pct(x.damage, 1)} of a year's output.`);
    case 'pandemic':
      return s('A new disease spreads around the world', `It will kill about ${deaths(e.v!)} people, ${x.perThousand < 1 ? 'fewer than one' : `about ${x.perThousand.toFixed(0)}`} in a thousand${x.old ? ', most of them old' : ', young and old alike'}. (The Spanish flu killed about 20 in a thousand, COVID-19 about 3.)`);
    case 'state_failed':
      return s(`The state collapses in ${c}`, `Officials and soldiers go unpaid and nobody governs the whole country. ${[x.legit < 0.35 ? `Only ${pct(x.legit)} still saw the government as legitimate.` : '', x.war > 0.5 ? 'War had worn it out.' : '', x.hunger > 0.05 ? 'People are hungry.' : ''].filter(Boolean).join(' ')}`);
    case 'state_restored':
      return s(`${c} has a working government again`, `After ${years(e.v!)} without one.`);
    case 'union':
      return s(`${o} becomes part of ${c}`, `${people(e.v!)} people give up their own state.${x.lost > 0.15 ? ` ${o} had lost ${pct(x.lost)} of its people since its peak.` : ''}${x.income > 1.3 ? ` People in ${c} earn ${x.income.toFixed(1)} times as much.` : ''} The two had ${relation(x.trust)}.`);
    case 'taken_in':
      return s(`${o} is given up: its last ${Math.round(e.v!).toLocaleString('en')} people come under ${c}`, `${pct(x.lost)} of its people have gone since its peak. Too few are left to run a country.`);
    case 'conquered':
      return s(`${c} swallows ${o} whole`, `${o} no longer exists as a state. Its ${people(e.v!)} people live under foreign rule, and the world will not forget it.`);
    case 'inflation_high':
      return s(`Inflation tops 25% in ${c}`, `Prices are rising ${e.v!.toFixed(0)}% a year; people expected ${x.expected.toFixed(0)}%.`);
    case 'inflation_tamed':
      return s(`${c} gets inflation back under control`, `Inflation is down to ${e.v!.toFixed(1)}%.`);
    case 'recession_start':
      return s(`${c} falls into recession`, `The economy has shrunk by ${pct(-e.v!, 1)} since its peak. Unemployment is ${x.unemp.toFixed(1)}%.`);
    case 'recession_end':
      return s(`${c}'s economy is growing again`, `After ${e.v} quarters of decline. Unemployment is ${x.unemp.toFixed(1)}%.`);
    case 'pop_above':
      return s(`${c} passes ${people(e.v!)} people`, `Women have ${x.tfr.toFixed(1)} children on average; life expectancy is ${x.lifeExp.toFixed(0)} years.`);
    case 'pop_below':
      return s(`${c}'s population falls below ${people(e.v!)}`, `Women have ${x.tfr.toFixed(1)} children on average, fewer than needed to replace each generation.`);
    case 'pop_peak':
      return s(`${c}'s population starts to shrink`, `It peaked at ${people(e.v!)}. Women have ${x.tfr.toFixed(1)} children on average and ${pct(x.old)} of people are over 65.`);
    case 'debt_above':
      return s(`${c}'s government debt passes ${pct(e.v!)} of its economy`, `It spends ${pct(x.primSpend)} of GDP before interest and collects ${pct(x.rev)}.`);
    case 'sovereign_default':
      return s(`${c} defaults on its debt`, `Interest payments took ${pct(x.burden)} of government revenue, with debt at ${pct(e.v!)} of GDP. Creditors take losses and the economy contracts.`);
    case 'army_budget': {
      const up = e.v! > x.from, more = Math.exp(BUDGET_PER_RISK * (x.risk - x.riskFrom)) - 1;
      return s(`${c} ${up ? 'raises' : 'cuts'} its army budget from ${pct(x.from, 1)} to ${pct(e.v!, 1)} of its economy`,
        `Over ${years(x.years)}. ${x.against >= 0 && x.risk >= 0.005 ? `It sees a ${pct(x.risk, 1)} chance of armed clashes within a year, most of all with ${name(x.against)}` : 'It sees hardly any danger of armed clashes'}; it was ${pct(x.riskFrom, 1)} before.${Math.abs(more) >= 0.05 ? ` That alone would ${more > 0 ? 'raise' : 'lower'} the budget by ${pct(Math.abs(more))}.` : ' The change is a choice of its own, not a response to danger.'}`);
    }
    case 'spending_cut':
      return s(`${c} cuts public services from ${pct(x.from)} to ${pct(e.v!)} of its economy`, [`Over ${years(x.years)}.`,
        x.shutOut > 0 ? 'Nobody lends to it since its default, so it has to live on what it takes in.' : x.debt > 0.6 ? `Its debt has reached ${pct(x.debt)} of the economy.` : 'It was spending more than it could keep up.',
        x.army > 0.01 ? `The army costs ${pct(x.army, 1)} of the economy more than before.` : '', x.taxes > 0.01 ? `Taxes went up as well, by ${pct(x.taxes, 1)} of the economy.` : ''].filter(Boolean).join(' '));
    case 'gdp_rank_up':
      return s(`${c} overtakes ${o} as the world's ${ordinal(e.v!)} largest economy`);
    case 'election_won':
      return x.party !== undefined && x.party >= 0
        ? s(`${party(x.party, x.rel, x.real)} stay${x.real ? 's' : ''} in power in ${c}`, `${x.real ? 'It' : 'They'} won ${pct(x.share)} of the vote${x.parties > 1 ? ` and govern${x.real ? 's' : ''} with ${x.parties - 1} partner${x.parties > 2 ? 's' : ''}` : ''}. Approval was ${pct(x.approval)}.`)
        : s(`Government re-elected in ${c}`, `Approval was ${pct(x.approval)}.`);
    case 'election_lost':
      return x.party !== undefined && x.party >= 0
        ? s(`${party(x.party, x.rel, x.real)} win${x.real ? 's' : ''} the election in ${c}`, `With ${pct(x.share)} of the vote${x.parties > 1 ? `, leading a coalition of ${x.parties} parties` : ''}. The outgoing government had ${pct(x.approval)} approval; growth was ${pct(x.growth, 1)}.`)
        : s(`Voters throw out the government in ${c}`, `Approval had fallen to ${pct(x.approval)}; growth was ${pct(x.growth, 1)} and the hardship index ${x.misery.toFixed(0)}.`);
    case 'coup':
      return s(`Military seizes power in ${c}`, `Unrest was at ${pct(x.unrest)} and the government had little legitimacy left (${pct(x.legit)}).`);
    case 'coup_failed':
      return s(`Coup attempt fails in ${c}`, `Unrest ${pct(x.unrest)}, legitimacy ${pct(x.legit)}.`);
    case 'protests':
      return s(`Mass protests in ${c}`, `Approval ${pct(x.approval)}, hardship index ${x.misery.toFixed(0)}${x.polar > 0.6 ? ', deep religious divisions' : ''}.`);
    case 'government_collapse':
      return s(`${c}'s government falls amid protests`, 'Early elections have been called.');
    case 'revolution':
      return s(`Revolution in ${c} opens the way to democracy`, `Unrest reached ${pct(x.unrest)}; the old regime's legitimacy was ${pct(x.legit)}.`);
    case 'regime_overthrown':
      return s(`Uprising topples the government of ${c}`, 'New authoritarian leaders take over.');
    case 'democratization':
      return s(`${c} becomes a democracy`, `Its democracy score rose to ${e.v!.toFixed(2)} (0 = none, 1 = full).`);
    case 'autocratization':
      return s(`${c} slides into authoritarian rule`, `Its democracy score fell to ${e.v!.toFixed(2)}${x.approval > 0.55 ? `; a popular government (approval ${pct(x.approval)}) weakened the checks on its power` : ''}.`);
    case 'elections_restored':
      return s(`${c}'s rulers bring back elections`);
    case 'diplomatic_crisis':
      if (x.stepIn) return s(`${c} stands behind ${name(x.over)} against ${o}`, `It has promised to defend ${name(x.over)}.`);
      return s(`${e.v === 3 ? 'Clashes' : e.v === 2 ? 'Armies on the move in a crisis' : 'Crisis'} between ${c} and ${o}${x.over >= 0 ? ` over ${name(x.over)}` : ''}`, x.over >= 0 ? `One is in conflict with ${name(x.over)}, the other stands behind it.`
        : x.claim > 0 ? `They have never settled ${ctx.dispute?.(e.c, e.o!) ?? 'who owns land one took from the other'}.` : x.trust > 0 && x.grievance <= 0.5 ? `It comes as a surprise: the two had ${relation(x.trust)}.` : `The two have ${relation(x.trust)}${x.grievance > 0.5 ? ' and a history of conflict' : ''}.`);
    case 'crisis_escalated':
      return s(e.v === 3 ? `${c} and ${o} exchange fire` : `${c} moves its army against ${o}`, `${c} raised the stakes ${since(x.months)}. ${chance(x, c)}`);
    case 'crisis_over':
      return e.v === 1 ? s(`${o} gives in to ${c}`, `${since(x.months, true)}. ${c}${x.win > 0.5 ? ' was the stronger side, with' : ' prevailed with only'} ${pct(x.win)} of the two sides' military strength. ${x.told ? `${o} gave in on your orders.` : `The chance that ${o} would give in was ${pct(x.chance)} that month.`}`)
        : e.v === 2 ? s(`${c} and ${o} settle their crisis`, `Both sides agreed to talk ${since(x.months)}.`)
        : s(`The crisis between ${c} and ${o} fades away`, `Neither side gave in, and neither went further. It lasted ${years(x.months / 12)}.`);
    case 'dispute_settled':
      return s(`${c} and ${o} settle their dispute`, `They agreed on ${ctx.dispute?.(e.c, e.o!) ?? 'the land one took from the other'}.`);
    case 'sanctions_imposed':
      return s(`${c} imposes ${e.v! >= 1 ? 'broad economic' : 'targeted'} sanctions on ${o}`,
        [x.coupMemory > 0.3 ? `After a coup in ${o}.` : x.crackdown > 0.03 ? `After a crackdown on democracy in ${o}: its democracy score fell by ${x.crackdown.toFixed(2)} in a year.` : '', x.allies > 0 ? `${pct(x.allies)} of ${c}'s allies already sanction ${o}.` : '', x.tradeDep > 0.005 ? `Trade worth ${pct(x.tradeDep, 1)} of ${c}'s GDP is at stake.` : ''].filter(Boolean).join(' '));
    case 'un_sanctions_lifted':
      return s(`UN lifts sanctions on ${c}`, x.demo > x.demo0 ? 'After democratic reforms.' : '');
    case 'sanctions_lifted':
      return s(`${c} lifts sanctions on ${o}`, `The two have ${relation(x.trust)}.`);
    case 'alliance_joined':
      return s(`${c} joins ${pact ?? `an alliance with ${o} and others`}`, `The alliance now has ${e.v} members${x.threatFrom >= 0 ? `; ${c} feels threatened by ${name(x.threatFrom)}` : ''}.`);
    case 'alliance_left':
      return s(`${c} leaves ${pact ?? `its alliance with ${o || 'its partners'}`}`, x.trustInMembers < 0.4 ? 'Relations with the other members had soured.' : '');
    case 'alliance_formed':
      return s(`${c} and ${o} sign a defence pact`, `The two have ${relation(x.trust)}.`);
    case 'civil_war_started':
      return s(rebels ? `${rebels} rise up in arms in ${c}` : `Armed rebellion breaks out in ${c}`, `${rebels ? `They are excluded from power. ` : ''}Unrest was ${pct(x.unrest)}${x.regime === 1 ? ' under an electoral autocracy' : ''}${x.polar > 0.5 ? ', with deep religious divisions' : ''}${x.income < 5000 ? ' in a poor country' : ''}. The chance of this in a given year was ${pct(x.hazard, 1)}.`);
    case 'civil_war_escalated':
      return s(`Fighting in ${c} becomes a full civil war`, `Battles are now killing about ${deaths(e.v!)} people a year.`);
    case 'civil_war_won':
      return s(`${c}'s government defeats the rebels`, `After ${years(x.years)} of fighting and ${deaths(x.deaths)} battle deaths.`);
    case 'rebels_won':
      return s(rebels ? `Rebels take power in ${c}; ${rebels} now share in government` : `Rebels take power in ${c}`, `After ${years(x.years)} of civil war and ${deaths(x.deaths)} battle deaths. ${e.v ? 'They promise elections.' : 'They rule without elections.'}`);
    case 'autonomy_won':
      return s(rebels ? `${rebels} in ${c} win self-rule for their homeland` : `Rebels in ${c} win self-rule for their region`, `After ${years(x.years)} of fighting. ${c} keeps its borders, but the region governs itself.`);
    case 'peace_deal':
      return s(`Peace agreement ends the fighting in ${c}`, `After ${years(x.years)} and ${deaths(x.deaths)} battle deaths.`);
    case 'conflict_faded':
      return s(`Fighting dies down in ${c}`, `No side won; the conflict lasted ${years(x.years)} and cost ${deaths(x.deaths)} lives in battle.`);
    case 'refugees_return':
      return s(`Refugees return to ${c}`, `${people(e.v!)} came home in the first year of peace; ${people(x.abroad)} are still abroad.`);
    case 'war_started':
      return s(`${c} goes to war with ${o}`, `It would not back down ${since(x.months)}. ${chance(x, c)}`);
    case 'war_joined':
      return s(`${c} enters the war against ${o}`, `To defend ${name(x.ally)}.${x.chance ? ` The chance of this was ${pct(x.chance)}.` : ''}`);
    case 'war_left':
      return s(`${c} pulls out of the war`, `${o} fights on without it.`);
    case 'war_won':
      return s(`${c} wins its war with ${o}`, `After ${years(x.years)} and ${deaths(x.deaths)} battle deaths.`);
    case 'ceasefire':
      return s(`Ceasefire between ${c} and ${o}`, `Neither side could win. The war lasted ${years(x.years)} and cost ${deaths(x.deaths)} lives in battle.`);
    case 'territory_annexed':
      return s(`${c} annexes territory from ${o}`, `It keeps the ${x.provinces > 1 ? `${x.provinces} provinces` : 'province'} its army holds, home to ${people(e.v!)} people (${pct(x.share)} of ${o}'s population).`);
    case 'regime_imposed':
      return s(`${c} installs a new government in ${o}`, `After defeating ${o}'s army.`);
    case 'banking_crisis':
      return s(`Banking crisis in ${c}`, `Banks fail and the state steps in to rescue them.${x.contagion > 0.2 ? ` The crisis spread from trading partners (${pct(x.contagion)} of exports go to countries in crisis).` : ''}${x.gap < -0.02 ? ' The economy was already in recession.' : ''} The chance of this in a given year was ${pct(e.v!, 1)}.`);
    case 'banking_crisis_over':
      return s(`${c}'s banking crisis is over`, `After ${years(e.v!)} of credit crunch.`);
    case 'leader_died': {
      const who = (x.real && ctx.leader?.(e.c)) || `${c}'s leader`;
      return s(`${who} dies in office at ${Math.floor(e.v!)}`, x.autocracy ? `After ${years(x.tenure)} in power. With no settled way to choose a successor, a struggle for power begins.` : `After ${years(x.tenure)} in office. A successor takes over.`);
    }
    case 'leader_retired':
      return s(`${(x.real && ctx.leader?.(e.c)) || `${c}'s leader`} steps down for health reasons`, `At ${Math.floor(e.v!)}, after ${years(x.tenure)} in office.`);
    case 'leader_handover':
      return s(`${(x.real && ctx.leader?.(e.c)) || `${c}'s leader`} hands over to a successor`, `After ${years(e.v!)} in office; the governing party stays in power.`);
    case 'group_included':
      return s(`${grp(e.v) ?? 'An excluded group'} gain a share of power in ${c}`, `${pct(x.size)} of the population, until now kept out of government.${x.demo > 0.5 ? ' Democracies include more groups.' : ''}`);
    case 'group_excluded':
      return s(`${grp(e.v) ?? 'A group'} pushed out of power in ${c}`, `${pct(x.size)} of the population lose their place in government${x.military ? ' under military rule' : ''}. Groups that lose power often take up arms within a few years.`);
    case 'org_joined':
      return s(`${c} joins ${org(e.v!)}`, x.trust !== undefined ? `It has ${relation(x.trust)} with the members.` : '');
    case 'org_left':
      return s(`${c} leaves ${org(e.v!)}`, x.suspended ? 'It had been suspended and chose to walk out.' : `Relations with the other members had soured (${relation(x.trust)}).`);
    case 'org_suspended':
      return s(`${org(e.v!)} suspends ${c}`, x.coup ? 'After an unconstitutional change of government.' : `Democracy has collapsed (score ${x.demo.toFixed(2)}).`);
    case 'org_readmitted':
      return s(`${org(e.v!)} readmits ${c}`, 'Constitutional rule is back.');
    case 'independence':
      return s(`${c} declares independence from ${o}`, `Rebels won their war for ${x.provinces > 1 ? `${x.provinces} provinces` : 'their province'}, home to ${people(e.v!)} people. The new state ${x.democratic ? 'promises elections' : 'is ruled by its former rebel commanders'}.`);
    case 'nuclear_strike':
      return s(`${c} uses nuclear weapons against ${o}`, `An estimated ${deaths(e.v!)} people are killed. ${c} was facing ${x.occ > 0.2 ? `the occupation of ${pct(x.occ)} of its territory` : 'defeat'}. Markets crash and fear spreads around the world.`);
    default:
      return s(`${c}: ${e.k.replace(/_/g, ' ')}`);
  }
}

/** One-line text (headless runner, logs). */
export const eventText = (e: SimEvent, name: (c: number) => string, ctx?: NewsContext) => { const t = describeEvent(e, name, ctx); return t.why ? `${t.headline}. ${t.why}` : t.headline; };

/** How newsworthy an event is: 3 = world-changing, 2 = major, 1 = routine. Scaled by the countries' size in the UI. */
export const IMPORTANCE: Record<string, number> = {
  conquered: 3, union: 3, taken_in: 3, state_failed: 3, state_restored: 2, pandemic: 3, famine: 3, famine_over: 1, food_prices: 3, eruption: 3, warming: 3, sea_level: 2, earthquake: 2, hurricane: 2, flood: 2, harvest_failed: 1, drought: 1, el_nino: 2, la_nina: 1,
  oil_shock: 3, war_started: 3, war_joined: 3, war_left: 2, war_won: 3, ceasefire: 3, territory_annexed: 3, regime_imposed: 3, nuclear_strike: 3,
  rebels_won: 3, civil_war_escalated: 3, independence: 3,
  army_budget: 2, spending_cut: 1, banking_crisis: 2, banking_crisis_over: 1, leader_died: 2, leader_retired: 1, leader_handover: 1, group_included: 2, group_excluded: 2, org_joined: 2, org_left: 2, org_suspended: 2, org_readmitted: 1, coup: 3, revolution: 3, regime_overthrown: 3, sovereign_default: 3, alliance_joined: 3, alliance_left: 3, alliance_formed: 3,
  gdp_rank_up: 2, democratization: 2, autocratization: 2, government_collapse: 2, election_lost: 2, diplomatic_crisis: 2, crisis_escalated: 2, crisis_over: 1, dispute_settled: 2, sanctions_imposed: 2, un_sanctions_lifted: 2,
  civil_war_started: 2, civil_war_won: 2, autonomy_won: 2, peace_deal: 2, conflict_faded: 1, refugees_return: 1,
  pop_peak: 2, inflation_high: 2, recession_start: 2, protests: 2, coup_failed: 2, elections_restored: 2,
  election_won: 1, recession_end: 1, debt_above: 1, pop_above: 1, pop_below: 1, sanctions_lifted: 1, inflation_tamed: 1,
};
