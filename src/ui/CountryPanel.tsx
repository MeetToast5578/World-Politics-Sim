// One country, explained in plain language. Tabs keep each view short; the Data tab keeps every number and source.
import { useState } from 'react';
import type { Baseline, Obs } from '../engine/types';
import type { CountryDetail } from '../worker/protocol';
import type { Action, SimEvent } from '../engine/state';
import { civilFromDays, formatDate } from '../engine/calendar';
import { LineChart } from './LineChart';
import { Pyramid } from './Pyramid';
import { NewsList } from './NewsList';
import type { NewsContext } from '../engine/describe';
import { WarList } from './WarList';
import { CrisisList } from './CrisisList';
import type { WarInfo, CrisisInfo } from '../worker/protocol';
import { fmtNum, fmtPct, fmtUsd } from './format';
import { GOV_LABELS } from './mapModes';
import { partyName, PARTY_POS, VOTE_FIELDS } from '../engine/systems/parties';
import { REGIME_WORDS, REGIME_EXPLAIN, incomeWord, unrestWord, approvalWord, relationWord, relationReasons, riskWord, trend } from './words';

interface Props {
  baseline: Baseline;
  detail: CountryDetail;
  events: SimEvent[];
  name: (c: number) => string;
  weight: (c: number) => number;
  /** names for the news text */
  ctx: NewsContext;
  coupRisk: number;
  wars: WarInfo[];
  crises: CrisisInfo[];
  startDay: number;
  onSelect: (c: number) => void;
  onClose: () => void;
  player: number;
  onOrder: (a: Action) => void;
}

const GROUP_STATUS = ['discriminated against', 'shut out of power', 'shares power', 'senior partner in power', 'holds power'];
const TABS = ['Overview', 'People', 'Economy', 'Politics', 'Relations', 'Data'] as const;
type Tab = (typeof TABS)[number];

function Stat({ label, value, note, tone, arrow }: { label: string; value: string; note?: string; tone?: 'good' | 'warn' | 'bad'; arrow?: string }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}{arrow ? <span className="arrow" aria-label={arrow === '↑' ? 'rising' : arrow === '↓' ? 'falling' : 'steady'}> {arrow}</span> : null}</span>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}

function Src({ o, b }: { o?: Obs; b: Baseline }) {
  if (!o) return <span className="src missing">no data</span>;
  const s = b.meta.sources[o.s];
  return <span className={`src ${o.s === 'IMPUTED' ? 'imputed' : ''}`} title={`${s?.name ?? o.s} (${s?.license ?? ''})`}>{o.s === 'IMPUTED' ? 'estimated' : o.s} {o.y}</span>;
}

export function CountryPanel({ baseline: b, detail, events, name, weight, ctx, coupRisk, wars: allWars, crises: allCrises, startDay, onSelect, onClose, player, onOrder }: Props) {
  const [tab, setTab] = useState<Tab>('Overview');
  const bc = b.countries[detail.c], f = detail.fields, bf = bc.fields, h = detail.history.series, years = detail.history.years;
  const P = f.p0 + f.p1 + f.p2, gdpPc = f.gdp / P;
  const growth = h.gdp.length >= 2 ? h.gdp[h.gdp.length - 1] / h.gdp[h.gdp.length - 2] - 1 : NaN;
  const [unrest, unrestTone] = unrestWord(f.unrest), [appr, apprTone] = approvalWord(f.approval);
  const crises = allCrises.filter((k) => [k.a, k.b, ...k.back].includes(detail.c));
  const wars = allWars.filter((w) => w.loc === detail.c || w.a.includes(detail.c) || w.b.includes(detail.c));
  const treaties = [...detail.diplomacy.treaties].sort((x, y) => y.members - x.members);
  const summary = `${a(incomeWord(gdpPc))} ${incomeWord(gdpPc)} ${REGIME_WORDS[f.regime].toLowerCase()} of ${fmtNum(P)} people.`
    + ` ${treaties.length ? `Member of ${treaties.length > 2 ? `${treaties.slice(0, 2).map((t) => t.label).join(', ')} and ${treaties.length - 2} other alliance${treaties.length > 3 ? 's' : ''}` : treaties.map((t) => t.label).join(' and ')}.` : 'Not in any military alliance.'}`
    + `${f.sanctionLoad > 0.05 || f.unSanction > 0 ? ' Under international sanctions.' : ''}`
    + wars.map((w) => (w.kind === 'civil' ? (w.loc === detail.c ? ` ${w.rate >= 1000 ? 'Torn by civil war' : 'Fighting an armed rebellion'}.` : ` Has troops in ${name(w.loc)}.`)
      : ` At war with ${(w.a.includes(detail.c) ? w.b : w.a).map(name).join(' and ')}.`)).join('');

  return (
    <div className="panel country">
      <header className="country-head">
        <div>
          <h2>{bc.name}</h2>
          <p className="lede">{summary}</p>
        </div>
        <button className="close" onClick={onClose} aria-label="Back to the world view">✕</button>
      </header>

      <Orders detail={detail} name={name} player={player} onOrder={onOrder} />

      <div className="tabs" role="tablist" aria-label="Country details">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </div>

      {tab === 'Overview' && (
        <div role="tabpanel">
          {wars.length > 0 && <div className="callout war"><WarList wars={wars} name={name} onSelect={onSelect} startDay={startDay} /></div>}
          {crises.length > 0 && <div className="callout war"><CrisisList crises={crises} name={name} onSelect={onSelect} /></div>}
          <div className="stats">
            <Stat label="People" value={fmtNum(P)} arrow={trend(h.pop)} />
            <Stat label="Income per person" value={fmtUsd(gdpPc)} arrow={trend(h.gdpPc)} note={incomeWord(gdpPc)} />
            <Stat label="Government" value={REGIME_WORDS[f.regime]} note={`democracy score ${f.demo.toFixed(2)}`} />
            <Stat label="Mood of the country" value={unrest} tone={unrestTone} note={`government is ${appr.toLowerCase()}`} />
          </div>
          <div className="charts two">
            <LineChart label="People" years={years} values={h.pop} fmt={fmtNum} />
            <LineChart label="Income per person" years={years} values={h.gdpPc} fmt={fmtUsd} />
          </div>
          <h3>News from {bc.name}</h3>
          <NewsList events={events} name={name} ctx={ctx} weight={weight} onSelect={onSelect} country={detail.c} limit={12} />
        </div>
      )}

      {tab === 'People' && (
        <div role="tabpanel">
          <div className="stats">
            <Stat label="Children per woman" value={f.tfr.toFixed(1)} arrow={trend(h.tfr)} note={f.tfr < 2.1 ? 'not enough to replace each generation' : 'population growing'} />
            <Stat label="Life expectancy" value={`${f.lifeExp.toFixed(0)} years`} note={`women ${f.e0F.toFixed(0)}, men ${f.e0M.toFixed(0)}`} />
            <Stat label="Over 65" value={fmtPct(f.p2 / P)} arrow={trend(h.old)} />
            <Stat label="Migration last year" value={`${f.netMig >= 0 ? '+' : '−'}${fmtNum(Math.abs(f.netMig))}`} note={f.netMig >= 0 ? 'more arriving than leaving' : 'more leaving than arriving'} />
          </div>
          {detail.refugees.from.length + detail.refugees.living.length > 0 && (
            <p className="plain">{refugeePhrase('refugees from here live abroad, most of them in', detail.refugees.from, name)} {refugeePhrase('refugees live here, most of them from', detail.refugees.living, name)}</p>
          )}
          <h3>Food</h3>
          <div className="stats">
            <Stat label="Hunger" value={f.hunger < 0.005 ? 'none' : fmtPct(f.hunger)} note={f.hunger > 0.12 ? 'famine: people miss this much of a bare diet' : 'of a bare diet missing'} tone={f.hunger > 0.12 ? 'bad' : f.hunger > 0.03 ? 'warn' : 'good'} />
            <Stat label="Last harvest" value={fmtPct(f.harvest)} note="of a normal year" tone={f.harvest < 0.8 ? 'bad' : f.harvest < 0.93 ? 'warn' : undefined} />
          </div>
          <Pyramid f={detail.pyramid.f} m={detail.pyramid.m} />
          <h3>Education</h3>
          <div className="stats">
            <Stat label="Adults' schooling" value={`${f.eduYears.toFixed(1)} years`} arrow={trend(h.school)} note="average, age 25 and over" />
            <Stat label="Children's schooling" value={`${f.eduExp.toFixed(1)} years`} note="expected for a child starting today" />
            <Stat label="Learning" value={f.learn.toFixed(0)} note={`test scores; ${f.learn >= 550 ? 'among the best' : f.learn >= 475 ? 'above average' : f.learn >= 400 ? 'below the rich-country average' : 'many pupils lack basic skills'} (300-625)`} />
          </div>
          <h3>Ethnic groups</h3>
          {detail.groups.length ? (
            <>
              <ul className="bars">
                {detail.groups.slice(0, 8).map((g) => (
                  <li key={g.i}><span>{g.name}<em> {GROUP_STATUS[g.status]}{g.aut ? ', self-rule' : ''}</em></span><i style={{ width: `${Math.max(1, g.size * 100)}%` }} /><b>{fmtPct(g.size)}</b></li>
                ))}
              </ul>
              <p className="fine">Groups that matter in national politics and their access to power, from Ethnic Power Relations ({b.meta.ethnic?.year ?? 2021}), changed since by the simulation. Being shut out of power, not ethnicity, raises the risk of rebellion.</p>
            </>
          ) : <p className="fine">No politically relevant ethnic divisions are coded for this country (Ethnic Power Relations).</p>}
          <h3>Religion</h3>
          <ul className="bars">
            {detail.religion.map((s, i) => [s, i] as const).filter(([s]) => s >= 0.01).sort((x, y) => y[0] - x[0]).slice(0, 8).map(([s, i]) => (
              <li key={i}><span>{b.meta.religions[i].label}{b.meta.religions[i].family !== b.meta.religions[i].label && b.meta.religions[i].family !== 'None' ? <em> {b.meta.religions[i].family}</em> : null}</span><i style={{ width: `${Math.max(1, s * 100)}%` }} /><b>{fmtPct(s)}</b></li>
            ))}
          </ul>
          <p className="fine">Religious divisions: {f.relPolar < 0.3 ? 'low' : f.relPolar < 0.6 ? 'moderate' : 'deep'}. Data: World Religion Project {bc.religion?.y ?? ''}, changed since by the simulation.</p>
        </div>
      )}

      {tab === 'Economy' && (
        <div role="tabpanel">
          <div className="stats">
            <Stat label="Size of economy" value={fmtUsd(f.gdp)} arrow={trend(h.gdp)} />
            <Stat label="Growth last year" value={fmtPct(growth, 1)} tone={growth < 0 ? 'bad' : growth > 0.02 ? 'good' : 'warn'} />
            <Stat label="Unemployment" value={`${f.unemp.toFixed(1)}%`} tone={f.unemp > 12 ? 'bad' : f.unemp > 7 ? 'warn' : 'good'} />
            <Stat label="Inflation" value={`${f.inflation.toFixed(1)}%`} tone={f.inflation > 15 ? 'bad' : f.inflation > 6 ? 'warn' : 'good'} />
            <Stat label="Government debt" value={fmtPct(f.debt / f.gdp)} note="of the economy" tone={f.debt / f.gdp > 1.2 ? 'bad' : f.debt / f.gdp > 0.8 ? 'warn' : undefined} />
            <Stat label="Trade" value={`${f.tradeShare.toFixed(0)}%`} note="exports + imports, of the economy" />
 {f.crisis > 0 && <Stat label="Banking crisis" value="under way" tone="bad" note={`since ${civilFromDays(f.crisisLast).y}: credit is scarce and output has fallen`} />}
            <Stat label="Living in poverty" value={fmtPct(f.poverty, f.poverty < 0.1 ? 1 : 0)} arrow={trend(h.poverty)} note="under $3 a day" tone={f.poverty > 0.3 ? 'bad' : f.poverty > 0.1 ? 'warn' : 'good'} />
            <Stat label="Inequality (Gini)" value={f.gini.toFixed(0)} note={f.gini > 45 ? 'very unequal' : f.gini > 35 ? 'unequal' : 'fairly equal'} />
          </div>
          <div className="sectors" aria-label="What the economy is made of">
            <i style={{ flex: f.agriShare }} className="agri" title="Farming" /><i style={{ flex: f.indShare }} className="ind" title="Industry" /><i style={{ flex: Math.max(0, 1 - f.agriShare - f.indShare) }} className="serv" title="Services" />
          </div>
          <p className="fine">Farming {fmtPct(f.agriShare)}, industry {fmtPct(f.indShare)}, services {fmtPct(1 - f.agriShare - f.indShare)}.
            {f.oilExp > 0.03 ? ' A big oil and gas exporter: high oil prices help.' : f.oilExp < -0.02 ? ' Imports most of its energy: high oil prices hurt.' : ''}</p>
          <div className="charts two">
            <LineChart label="Income per person" years={years} values={h.gdpPc} fmt={fmtUsd} />
            <LineChart label="Government debt" years={years} values={h.debtRatio} fmt={(v) => fmtPct(v)} />
          </div>
          <Budget plan={detail.budget} name={name} hasArmy={!!bf.milexShare} />
        </div>
      )}

      {tab === 'Politics' && (
        <div role="tabpanel">
          <div className="callout">
            <b>{REGIME_WORDS[f.regime]}</b>
            <p>{REGIME_EXPLAIN[f.regime]}</p>
          </div>
          <div className="stats">
            <Stat label="Leader" value={f.leaderReal && bc.leader ? bc.leader.name : 'A new leader'}
              note={`age ${Math.floor((detail.day - f.leaderBorn) / 365.25)}, in office since ${civilFromDays(f.leaderSince).y}${f.leaderReal && bc.leader ? '' : ' (simulated)'}`} />
            <Stat label="Government approval" value={fmtPct(f.approval)} note={appr} tone={apprTone} />
            <Stat label="Unrest" value={unrest} tone={unrestTone} note={`${fmtPct(f.unrest)} (it started at ${fmtPct(f.unrest0)})`} />
            <Stat label="Legitimacy of the system" value={fmtPct(f.legit)} note="how much people accept how they are ruled" />
            <Stat label="Coup risk" value={riskWord(coupRisk)} note={`${fmtPct(coupRisk, 1)} chance this year`} tone={coupRisk > 0.06 ? 'bad' : coupRisk > 0.02 ? 'warn' : 'good'} />
          </div>
          <p className="plain">
            The current government has been in power for {f.govYears < 1 ? 'less than a year' : `${Math.floor(f.govYears)} year${Math.floor(f.govYears) === 1 ? '' : 's'}`}
            {f.govTerms > 0 ? ` and has been re-elected ${f.govTerms} time${f.govTerms > 1 ? 's' : ''}` : ''}.
            {f.regime < 1 || f.nextElection < 0 ? ' No elections are scheduled.' : f.nextElection <= detail.day ? ' Elections are overdue.' : ` Next election: ${formatDate(f.nextElection).slice(0, 7)}.`}
          </p>
          <Parliament b={b} detail={detail} />
          <p className="fine">Constitution: {GOV_LABELS[bc.government.form]} ({f.propRep ? 'seats shared out in proportion to votes' : 'winner-takes-most elections'}).</p>
        </div>
      )}

      {tab === 'Relations' && (
        <div role="tabpanel">
          <h3>Organisations</h3>
          {(() => {
            const rows = b.meta.organisations.map((o, k) => ({ o, s: detail.orgs[k] })).filter((r) => r.s === 1 || r.s === 2);
            const former = b.meta.organisations.filter((_, k) => detail.orgs[k] === 3).map((o) => o.name);
            return <>
              {rows.length ? <ul className="plain-list">{rows.map(({ o, s }) => <li key={o.id}>{o.name}{s === 2 && <span className="pill bad"> suspended</span>}</li>)}</ul> : <p className="plain">Not a member of the major unions and blocs.</p>}
              {former.length > 0 && <p className="fine">Former member of {former.join(', ')}.</p>}
            </>;
          })()}
          <h3>Alliances</h3>
          {treaties.length ? <ul className="plain-list">{treaties.map((t) => <li key={t.label}>{t.label}{t.members > 2 && <span className="fine"> ({t.members} members)</span>}</li>)}</ul> : <p className="plain">Not in any military alliance.</p>}
          <h3>Sanctions</h3>
          <p className="plain">
            {listPhrase('Sanctioned by', [...(f.unSanction > 0 ? ['the UN Security Council'] : []), ...detail.diplomacy.relations.filter((r) => r.sanctionsOn > 0).map((r) => name(r.c))])}
            {' '}{listPhrase('Sanctions', detail.diplomacy.relations.filter((r) => r.sanctionsBy > 0).map((r) => name(r.c)))}
          </p>
          <h3>Closest friends</h3>
          <RelList rows={detail.diplomacy.relations.slice(0, 5)} name={name} onSelect={onSelect} />
          <h3>Biggest rivals</h3>
          <RelList rows={detail.diplomacy.relations.slice(-5).reverse()} name={name} onSelect={onSelect} />
          <p className="fine">Tip: choose the “Friends &amp; rivals” map to see how every country feels about {bc.name}.</p>
        </div>
      )}

      {tab === 'Data' && <DataTab b={b} detail={detail} />}
    </div>
  );
}

/** Take charge of the country, or give orders: at home on its own page, towards others on theirs. */
function Orders({ detail, name, player, onOrder }: { detail: CountryDetail; name: (c: number) => string; player: number; onOrder: (a: Action) => void }) {
  const mine = player === detail.c, groups = [...new Set(detail.offers.map((o) => o.group))];
  return (
    <section className="orders" aria-label="Orders">
      {mine ? <p><b>You govern {name(detail.c)}.</b> <button onClick={() => onOrder({ k: 'play', c: detail.c, v: 0 })}>Step down</button></p>
        : <button onClick={() => onOrder({ k: 'play', c: detail.c, v: 1 })}>{player >= 0 ? `Govern ${name(detail.c)} instead of ${name(player)}` : `Govern ${name(detail.c)}`}</button>}
      {groups.map((g) => (
        <details key={g} open={g.startsWith('Crises') || g.startsWith('Towards')}>
          <summary>{g}</summary>
          <ul>{detail.offers.filter((o) => o.group === g).map((o) => (
            <li key={o.label}><button disabled={!!o.no} onClick={() => onOrder(o.action)}>{o.label}</button>{o.no && <span className="fine">{o.no}</span>}</li>
          ))}</ul>
        </details>
      ))}
    </section>
  );
}

const a = (word: string) => (/^[aeiou]/i.test(word) ? 'An' : 'A');

const PARTY_COLORS = ['#b3261e', '#e07b7b', '#5aa469', '#e8c547', '#6f9fd8', '#2e5c9e', '#5b4a8a', '#9a7b4f'];

/** Vote shares of the eight party families, governing parties marked; the real ruling party's name while it governs. */
function Parliament({ b, detail }: { b: Baseline; detail: CountryDetail }) {
  const f = detail.fields, bc = b.countries[detail.c], lead = f.govLead, mask = f.govMask | 0;
  const v = VOTE_FIELDS.map((k) => f[k]), order = v.map((_, i) => i).filter((i) => v[i] >= 0.01).sort((x, y) => PARTY_POS[x] - PARTY_POS[y]);
  const label = (i: number) => (f.realParty && i === lead && bc.rulingParty ? bc.rulingParty.name : partyName(i, f.relFam));
  if (lead < 0) return <div className="callout"><b>{lead === -1 ? 'Military rule' : 'Ruled by a council, not by parties'}</b><p>Parties have no say until elections return.</p></div>;
  return (
    <>
      <h3>{f.regime >= 1 ? 'Parliament' : 'Ruling party'}</h3>
      <p className="plain">Governed by <b>{label(lead)}</b>{(mask & ~(1 << lead)) ? ` with ${order.filter((i) => i !== lead && (mask >> i) & 1).map(label).join(' and ')}` : ''}.</p>
      {f.regime >= 1 && <>
        <div className="parliament" aria-label="Vote shares from left to right">
          {order.map((i) => <i key={i} style={{ flex: v[i], background: PARTY_COLORS[i], outline: (mask >> i) & 1 ? '2px solid #1f2f3a' : 'none' }} title={`${label(i)}: ${fmtPct(v[i])}`} />)}
        </div>
        <ul className="party-key">{order.map((i) => <li key={i} className={(mask >> i) & 1 ? 'gov' : ''}><i style={{ background: PARTY_COLORS[i] }} />{label(i)} <span>{fmtPct(v[i])}</span></li>)}</ul>
      </>}
      <p className="fine">{f.realParty && bc.rulingParty ? `${bc.rulingParty.name} governed at the start (Wikidata). ` : ''}The other parties are simulated families of parties, not real ones: no open dataset covers party systems worldwide.</p>
    </>
  );
}

/** What the state takes in and spends, and the reasons behind it. Shares of the economy. */
function Budget({ plan: g, name, hasArmy }: { plan: CountryDetail['budget']; name: (c: number) => string; hasArmy: boolean }) {
  const balance = g.taxes - g.civil - g.army - g.interest, habit = g.army0 / (g.typical * g.danger), pts = (x: number) => `${(Math.abs(x) * 100).toFixed(1)} points`;
  return (
    <>
      <h3>Government budget</h3>
      <div className="stats">
        <Stat label="Takes in" value={fmtPct(g.taxes, 1)} note="taxes and other income, of the economy" />
        <Stat label="Public services" value={fmtPct(g.civil, 1)} note="everything but the army and interest" />
        <Stat label="Army" value={hasArmy ? fmtPct(g.army, 1) : 'no data'} note={g.army > g.army0 * 1.1 ? `${fmtPct(g.army0, 1)} in peacetime` : undefined} />
        <Stat label="Balance" value={`${balance < 0 ? '−' : '+'}${fmtPct(Math.abs(balance), 1)}`} note={`after ${fmtPct(g.interest, 1)} interest`} tone={balance < -0.06 ? 'bad' : balance < -0.03 ? 'warn' : undefined} />
      </div>
      <h4>Why?</h4>
      <ul className="plain-list">
        <li>{g.shutOut > 0 ? `Nobody lends to it for another ${g.shutOut < 1 ? 'few months' : `${Math.ceil(g.shutOut)} years`} after its default, so it has to live on what it takes in.`
          : g.short > 0.005 ? `It spends more than it can keep up. It wants to improve its balance by ${pts(g.short)}, about a third of it through taxes and the rest through cuts, over several years.`
          : g.short < -0.005 ? `It has ${pts(g.short)} to spare, and lets spending grow and taxes fall over several years.` : 'Its budget is about where the government wants it.'}</li>
        {g.forDebt > 0.008 && <li>Its debt makes it save {pts(g.forDebt)} more a year than a government without debt.</li>}
        {g.war > 0.002 && <li>It borrows {pts(g.war)} for its armies on alert or at war.</li>}
        {hasArmy && g.army0 > 0 && <li>An average country without enemies spends {fmtPct(g.typical, 1)} on its army.{' '}
          {g.risk >= 0.005 && g.from >= 0 ? `This one sees a ${fmtPct(g.risk, 1)} chance of armed clashes within a year, most of all with ${name(g.from)}, and spends ${fmtPct(g.danger - 1)} more because of it.` : 'This one sees hardly any danger.'}
          {habit > 1.15 ? ` By habit it spends ${habit >= 1.95 ? `${habit.toFixed(1)} times as much` : `${fmtPct(habit - 1)} more`}.` : habit < 0.87 ? ` By habit it spends ${fmtPct(1 - habit)} less.` : ''}</li>}
      </ul>
    </>
  );
}

function refugeePhrase(what: string, list: { c: number; n: number }[], name: (c: number) => string): string {
  const total = list.reduce((s, r) => s + r.n, 0);
  return total >= 1000 ? `${fmtNum(total)} ${what} ${list.slice(0, 3).map((r) => name(r.c)).join(', ')}.` : '';
}
function listPhrase(lead: string, names: string[]): string {
  if (!names.length) return lead === 'Sanctioned by' ? 'Not under sanctions.' : 'Imposes no sanctions.';
  return `${lead} ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} others` : ''}.`;
}

function RelList({ rows, name, onSelect }: { rows: CountryDetail['diplomacy']['relations']; name: (c: number) => string; onSelect: (c: number) => void }) {
  return (
    <ul className="rel-list">
      {rows.map((r) => {
        const [word, tone] = relationWord(r.trust), why = relationReasons(r.drivers);
        return (
          <li key={r.c}>
            <button onClick={() => onSelect(r.c)}><b>{name(r.c)}</b><span className={`pill ${tone}`}>{word}</span></button>
            {why && <span className="fine">{why}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** Every number with its source, then the raw model state: for people who want to check the simulation. */
function DataTab({ b, detail }: { b: Baseline; detail: CountryDetail }) {
  const bc = b.countries[detail.c], f = detail.fields, bf = bc.fields, P = f.p0 + f.p1 + f.p2;
  const rows: [string, string, string, string | undefined][] = [
    ['Population', fmtNum(P), fmtNum(bf.pop?.v ?? NaN), 'pop'],
    ['Children per woman', f.tfr.toFixed(2), fmtNum(bf.tfr?.v ?? NaN), 'tfr'],
    ['Life expectancy (women / men)', `${f.e0F.toFixed(1)} / ${f.e0M.toFixed(1)}`, `${fmtNum(bf.lifeExpF?.v ?? NaN)} / ${fmtNum(bf.lifeExpM?.v ?? NaN)}`, 'lifeExpF'],
    ['Child deaths before 5, per 1,000', `${(f.u5F * 1000).toFixed(0)} / ${(f.u5M * 1000).toFixed(0)}`, `${fmtNum(bf.u5mrF?.v ?? NaN)} / ${fmtNum(bf.u5mrM?.v ?? NaN)}`, 'u5mrF'],
    [`GDP (${b.meta.referenceYear} dollars)`, fmtUsd(f.gdp), fmtUsd(bf.gdp?.v ?? NaN), 'gdp'],
    ['GDP per person, purchasing power', fmtUsd((f.gdp * f.pppRatio) / P), fmtUsd((bf.gdpPpp?.v ?? NaN) / (bf.pop?.v ?? NaN)), 'gdpPpp'],
    ['Unemployment %', f.unemp.toFixed(1), fmtNum(bf.unemployment?.v ?? NaN), 'unemployment'],
    ['Inflation %', f.inflation.toFixed(1), fmtNum(bf.inflation?.v ?? NaN), 'inflation'],
    ['Government debt % of GDP', (100 * f.debt / f.gdp).toFixed(0), fmtNum(bf.govDebt?.v ?? NaN), 'govDebt'],
    ['Military spending % of GDP', bf.milexShare ? (100 * f.milexShare).toFixed(1) : '—', bf.milexShare ? fmtNum(bf.milexShare.v) : '—', 'milexShare'],
    ['Living under $3 a day %', (100 * f.poverty).toFixed(1), fmtNum(bf.poverty?.v ?? NaN), 'poverty'],
    ['Inequality (Gini)', f.gini.toFixed(1), fmtNum(bf.gini?.v ?? NaN), 'gini'],
    ["Adults' years of schooling", f.eduYears.toFixed(1), fmtNum(bf.schoolYears?.v ?? NaN), 'schoolYears'],
    ["Children's expected years of school", f.eduExp.toFixed(1), fmtNum(bf.expectedYears?.v ?? NaN), 'expectedYears'],
    ['Learning (harmonised test scores)', f.learn.toFixed(0), fmtNum(bf.learning?.v ?? NaN), 'learning'],
    ['Democracy score (V-Dem)', f.demo.toFixed(2), fmtNum(bf.vdemEdi?.v ?? NaN), 'vdemEdi'],
    ['UN voting position', f.fp.toFixed(2), fmtNum(bf.unIdeal?.v ?? NaN), 'unIdeal'],
  ];
  return (
    <div role="tabpanel">
      <p className="fine">“Start” is the real value from public data, for {b.meta.referenceYear} or the latest year before it; “Now” is the simulation. “Estimated” means the data was missing and filled in from similar countries.</p>
      {bc.id.startsWith('NS') && <p className="fine">This country did not exist at the start: it broke away during the simulation, so “Start” shows the figures of the country it left.</p>}
      <table className="data">
        <thead><tr><th scope="col"></th><th scope="col">Now</th><th scope="col">Start</th><th scope="col">Source</th></tr></thead>
        <tbody>{rows.map(([l, now, base, k]) => <tr key={l}><th scope="row">{l}</th><td>{now}</td><td>{base}</td><td>{k ? <Src o={bf[k]} b={b} /> : ''}</td></tr>)}</tbody>
      </table>
      <details>
        <summary>Model internals (every variable)</summary>
        <table className="data mono"><tbody>{Object.entries(f).map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{Math.abs(v) >= 1e4 ? v.toExponential(3) : v.toPrecision(4)}</td></tr>)}</tbody></table>
      </details>
      <details>
        <summary>Why each relationship is what it is</summary>
        <table className="data mono">
          <tbody>{detail.diplomacy.relations.slice(0, 40).map((r) => <tr key={r.c}><th scope="row">{b.countries[r.c].name}</th><td>{r.trust.toFixed(2)}</td><td>{Object.entries(r.drivers).filter(([, v]) => Math.abs(v) >= 0.05).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v.toFixed(2)}`).join(', ')}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}
