import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Baseline } from '../engine/types';

/** The 2023 start, or an earlier one ('2000', '2010'). */
export function loadBaseline(year?: '2000' | '2010'): Baseline {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  return JSON.parse(fs.readFileSync(path.join(root, `public/data/baseline${year ? `-${year}` : ''}.json`), 'utf8'));
}

/** An observed value of the baseline; NaN where it is missing or a guess. */
export const obs = (bl: Baseline, c: number, k: string) => { const o = bl.countries[c].fields[k]; return o && o.s !== 'IMPUTED' && o.s !== 'NE_EST' ? o.v : NaN; };

export const quantile = (xs: number[], q: number) => { const t = xs.slice().sort((a, b) => a - b); const i = (t.length - 1) * q, lo = Math.floor(i); return t[lo] + (t[Math.ceil(i)] - t[lo]) * (i - lo); };
