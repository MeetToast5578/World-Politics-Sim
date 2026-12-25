import { loadBaseline } from '../src/headless/load';
import { Simulation } from '../src/engine/sim';
import { addMonths } from '../src/engine/calendar';
import { totalPop } from '../src/engine/state';

export const b = loadBaseline();
export const years = (sim: Simulation, n: number) => sim.advanceTo(addMonths(sim.st.day, 12 * n));
export const worldPop = (sim: Simulation) => { let P = 0; for (let c = 0; c < sim.st.n; c++) P += totalPop(sim.st, c); return P; };
