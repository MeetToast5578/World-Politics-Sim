import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Baseline } from '../engine/types';

/** The 2023 start, or an earlier one ('2000', '2010'). */
export function loadBaseline(year?: '2000' | '2010'): Baseline {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  return JSON.parse(fs.readFileSync(path.join(root, `public/data/baseline${year ? `-${year}` : ''}.json`), 'utf8'));
}
