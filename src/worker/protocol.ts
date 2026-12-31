// Messages between the UI thread and the simulation worker. The worker owns the only Simulation instance.
import type { Action, SimEvent } from '../engine/state';
import type { Offer } from '../engine/actions';
import type { BaselineCountry } from '../engine/types';
import type { BudgetPlan } from '../engine/systems/budget';

export type StepUnit = 'day' | 'month' | 'year';

export type ToWorker =
  | { type: 'init'; baselineUrl: string; seed: number }
  | { type: 'restart'; seed: number }
  | { type: 'play' } | { type: 'pause' }
  | { type: 'speed'; daysPerSecond: number }
  | { type: 'step'; unit: StepUnit }
  | { type: 'select'; c: number | null }
  | { type: 'rewind'; day: number }
  | { type: 'branch'; seed: number }
  | { type: 'order'; action: Action }
  | { type: 'save' }
  | { type: 'load'; json: string };

export interface CountryDetail {
  c: number;
  day: number;                            // simulation day the detail was taken
  fields: Record<string, number>;
  history: { years: number[]; series: Record<string, number[]> };
  pyramid: { f: number[]; m: number[] }; // persons by single year of age 0..100+
  religion: number[];                     // shares by baseline.meta.religions category
  orgs: number[];                         // membership per baseline.meta.organisations: 0 none, 1 member, 2 suspended, 3 former
  refugees: { from: { c: number; n: number }[]; living: { c: number; n: number }[] }; // refugees from here by host; refugees here by origin; largest first
  budget: BudgetPlan;                     // public money and what the government is doing about it
  offers: Offer[];                        // what the player can do here
  groups: { i: number; name: string; size: number; status: number; aut: number }[]; // ethnic groups living there now (EPR), largest first
  diplomacy: {
    treaties: { label: string; members: number; since: number }[];
    /** every relation of the country, most trusted first; drivers decompose the trust target (the "why") */
    relations: { c: number; trust: number; grievance: number; sanctionsBy: number; sanctionsOn: number; drivers: Record<string, number> }[];
  };
}

/** An armed conflict under way (see engine War). */
export interface WarInfo {
  id: number; kind: 'interstate' | 'civil'; a: number[]; b: number[]; loc: number; start: number;
  goal: 'government' | 'territory'; name: string | null;
  deaths: number;  // battle deaths since the simulation started
  rate: number;    // battle deaths per year now
  score: number;   // −1..1, > 0: side a (attacker / government) winning
  occ: number;     // share of loc held by the attacker (interstate)
  held: number[];  // provinces of loc held by the attacker
}

/** A crisis between two governments (see engine Crisis). */
export interface CrisisInfo { id: number; a: number; b: number; level: number; start: number; over: number; back: [number, number]; danger: number /* chance that it ends in war */ }

export interface Frame {
  type: 'frame';
  day: number;
  startDay: number;
  seed: number;
  playing: boolean;
  branches: { day: number; seed: number }[];
  metrics: Record<string, number[]>; // map mode -> value per country
  world: { pop: number; gdp: number; old: number; oil: number; events: number; years: number[]; popSeries: number[]; gdpSeries: number[] };
  /** the planet (engine/systems/earth.ts): °C above 1850-1900, m of sea above the start, Gt CO2 a year, El Niño index, food price
   *  against normal, world stores in days, people without enough to eat */
  planet: { warming: number; sea: number; emitted: number; enso: number; foodPrice: number; foodDays: number; hungry: number };
  player: number;       // country the user decides for, -1 if none
  into: number[];       // per country: who took it in when it ended (country index), -1 while it exists
  blocLabels: string[]; // labels of multilateral defence treaties, index = metrics.bloc value
  wars: WarInfo[];
  crises: CrisisInfo[];
  /** owner (country index) per province; sent only when it changed (null otherwise) */
  provinceOwner: number[] | null;
  ownerVersion: number;
  /** per province: what this year's weather did to its harvest (0.1 = 10% more than normal), sent when it changed (null otherwise) */
  weather: number[] | null;
  /** countries born during the run (appended to the baseline's), sent when their number changed (null otherwise) */
  extraCountries: BaselineCountry[] | null;
  /** names of the ethnic groups in the engine's order, sent when their number changed (null otherwise) */
  groupNames: string[] | null;
  newEvents: SimEvent[];
  resetEvents: boolean; // true: newEvents is the full list (after load / rewind / restart)
  detail: CountryDetail | null;
  perf: { msPerSimYear: number };
}

export type FromWorker = Frame | { type: 'saved'; json: string } | { type: 'error'; message: string };
