// Crises between governments under way, most dangerous first: what they are doing, who stands behind them, how likely war is.
import type { CrisisInfo } from '../worker/protocol';
import { civilFromDays } from '../engine/calendar';
import { fmtPct, monthName } from './format';

const since = (day: number) => { const { y, m } = civilFromDays(day); return `${monthName(m)} ${y}`; };
const LEVEL = ['', 'Threats', 'Armies on the move', 'Clashes'];

export function CrisisList({ crises, name, onSelect }: { crises: CrisisInfo[]; name: (c: number) => string; onSelect?: (c: number) => void }) {
  if (!crises.length) return <p className="plain">No governments are close to a clash.</p>;
  return (
    <ul className="wars">
      {[...crises].sort((x, y) => y.danger - x.danger).map((k) => (
        <li key={k.id} className={k.level === 3 ? 'civil' : ''}>
          <button onClick={() => onSelect?.(k.b)}>
            <b>{name(k.a)} and {name(k.b)}{k.over >= 0 ? ` over ${name(k.over)}` : ''}</b>
            <span>{LEVEL[k.level]}. Since {since(k.start)}. Chance of war: {k.danger < 0.01 ? 'under 1%' : fmtPct(k.danger)}.</span>
            {([[0, k.a], [1, k.b]] as const).map(([i, side]) => k.back[i] >= 0 && <span key={i} className="fine">{name(k.back[i])} stands behind {name(side)}.</span>)}
          </button>
        </li>
      ))}
    </ul>
  );
}
