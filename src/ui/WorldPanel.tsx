// The world at a glance: a plain summary, two trend charts, the biggest economies and the news.
import type { Frame } from '../worker/protocol';
import type { SimEvent } from '../engine/state';
import { civilFromDays } from '../engine/calendar';
import { LineChart } from './LineChart';
import { WarList } from './WarList';
import { CrisisList } from './CrisisList';
import { NewsList } from './NewsList';
import type { NewsContext } from '../engine/describe';
import { fmtNum, fmtPct, fmtUsd } from './format';

interface Props { frame: Frame; events: SimEvent[]; name: (c: number) => string; news: NewsContext; weight: (c: number) => number; onSelect: (c: number) => void }

export function WorldPanel({ frame, events, name, news, weight, onSelect }: Props) {
  const w = frame.world, m = frame.metrics, { y } = civilFromDays(frame.day);
  const top = m.gdp.map((_, i) => i).sort((a, b) => m.gdp[b] - m.gdp[a]).slice(0, 6);
  const democracies = m.regime.filter((r, c) => r >= 2 && frame.into[c] < 0).length, states = frame.into.filter((x) => x < 0).length;
  const e = frame.planet;
  const inter = frame.wars.filter((x) => x.kind === 'interstate').length, civil = frame.wars.length - inter;
  const warSentence = frame.wars.length
    ? ` ${inter ? `${inter} war${inter > 1 ? 's' : ''} between countries and ` : ''}${civil} civil conflict${civil === 1 ? ' is' : 's are'} going on.`
    : ' The whole world is at peace.';
  return (
    <div className="panel">
      <h2 className="panel-title">The world in {y}</h2>
      <p className="lede">
        {fmtNum(w.pop)} people produce {fmtUsd(w.gdp)} a year. {democracies} of {states} countries are democracies,
        and {fmtPct(w.old)} of people are over 65.{warSentence}
      </p>
      <div className="charts two">
        <LineChart label="People" years={w.years} values={w.popSeries} fmt={fmtNum} />
        <LineChart label="Economy" years={w.years} values={w.gdpSeries} fmt={fmtUsd} />
      </div>
      <h3>The planet</h3>
      <dl className="planet">
        <dt>Warming</dt><dd>{e.warming.toFixed(2)} °C since 1850-1900</dd>
        <dt>Sea level</dt><dd>{e.sea < 0.005 ? 'as at the start' : `${(100 * e.sea).toFixed(0)} cm higher than at the start`}</dd>
        <dt>Emissions</dt><dd>{e.emitted.toFixed(0)} billion tonnes of CO2 a year</dd>
        <dt>Pacific</dt><dd>{Math.abs(e.enso) < 0.5 ? 'neutral' : `${Math.abs(e.enso) >= 1 ? 'strong ' : ''}${e.enso > 0 ? 'El Niño' : 'La Niña'}`}</dd>
        <dt>Food price</dt><dd>{fmtPct(e.foodPrice)} of normal; stores for {Math.round(e.foodDays)} days</dd>
        <dt>Hunger</dt><dd>{e.hungry < 1e5 ? 'no famine anywhere' : `food for ${fmtNum(e.hungry)} people is missing`}</dd>
      </dl>
      <h3>Wars and armed conflicts</h3>
      <WarList wars={frame.wars} name={name} onSelect={onSelect} startDay={frame.startDay} limit={6} />
      <h3>Crises that could become wars</h3>
      <CrisisList crises={frame.crises} name={name} onSelect={onSelect} />
      <h3>Largest economies</h3>
      <ol className="ranking">
        {top.map((c) => (
          <li key={c}><button onClick={() => onSelect(c)}><span>{name(c)}</span><span className="num">{fmtUsd(m.gdp[c])}</span></button></li>
        ))}
      </ol>
      <h3>What's happening</h3>
      <NewsList events={events} name={name} ctx={news} weight={weight} onSelect={onSelect} />
    </div>
  );
}
