// Shape of public/data/baseline.json (produced by scripts/build-data.mjs).

/** Key of Baseline.meta.sources. */
export type SourceId = string;

/** A sourced observation: value, reference year, source. */
export interface Obs { v: number; y: number; s: SourceId }

export type GovForm =
  | 'parliamentary' | 'presidential' | 'semi_presidential' | 'constitutional_monarchy' | 'absolute_monarchy'
  | 'one_party' | 'military' | 'theocracy' | 'monarchy_other' | 'republic_other' | 'unclassified';

export interface BaselineCountry {
  id: string;
  name: string;
  status: 'recognized' | 'partially_recognized' | 'unrecognized' | 'non_self_governing';
  wbRegion: string;
  continent: string;
  regions: string[];
  fields: Partial<Record<string, Obs>>;
  government: { form: GovForm; basis: string; raw: string | null; s: SourceId | null };
  religion: { s: SourceId; y: number; reliability?: string; proxy?: string; shares: number[] } | null;
  geo: { areaKm2: number; coastKm: number; coreCoastKm: number; landlocked: boolean; centroid: [number, number]; s: SourceId };
  /** party of the head of government (head of state in presidential systems) at the end of the reference year,
   *  with its left-right position (Wikidata P1387) and model party family; null where there is none */
  rulingParty?: { name: string; family: number; pos: number; s: SourceId } | null;
  /** what the planet does to it (scripts/build-earth.mjs): kcal per person and day needed (feed included) and grown, s.d. of
   *  ln harvest and its change per °C of El Niño, average temperature where people live, share of people below 5 m, water used
   *  over what falls, ha of arable land, Mt CO2 a year; guess: 1 where FAO has no food balance */
  earth?: { need: number; grown: number; sd: number; nino: number; temp: number; low: number; water: number; arable: number; co2: number; guess: number };
  /** politically relevant ethnic groups at the reference year (EPR): population share, access to power (0 discriminated,
   *  1 powerless or self-excluded, 2 junior partner or contested, 3 senior partner, 4 dominant or monopoly), regional
   *  autonomy, homeland provinces (indices into Baseline.provinces; GeoEPR), regional = has a homeland */
  groups?: { name: string; size: number; status: number; aut: number; regional: boolean; provinces: number[]; down?: number | null }[]; // down: last year it lost power
  /** the leader at the end of the reference year (Wikidata; head of state in presidential, semi-presidential,
   *  one-party and military systems, head of government otherwise); null where unknown */
  leader?: { name: string; born: number; since: string | null; role: 'hos' | 'hog'; s: SourceId } | null;
  /** elections that decide who governs: the last before the start, the next due (null: overdue, none called), years between them */
  elections?: { last: string | null; next: string | null; term: number | null; s: SourceId } | null;
  /** map colour derived from the flag (FLAGS), toned for the map; new states inherit their parent's */
  colour?: string;
}

export interface BaselineRegion {
  id: string;
  name: string;
  owner: string | null;
  dataCode: string | null;
  status: string;
  areaKm2: number;
  coastKm: number;
  landNeighbors: string[];
  centroid: [number, number];
}

/** Piecewise-linear curve through [x, y] knots (binned medians), flat beyond the end knots. */
export interface Curve {
  knots: [number, number][]; n: number; x: string;
  /** Per-knot change per year not explained by income growth (log change if driftLog), from a 10-year panel. */
  drift?: number[]; driftLog?: boolean; driftFrom?: string;
}

/** A province (Natural Earth admin-1): the unit territory changes hands in. pop is an estimate for the reference
 *  year (Wikidata where available, scaled to the World Bank total). nb: land-neighbouring province indices. */
export interface BaselineProvince {
  id: string; name: string; region: string; pop: number; areaKm2: number; centroid: [number, number]; nb: number[];
  /** expected a year: earthquakes of magnitude 6.5 and above within 100 km, hurricanes passing over */
  quake?: number; storm?: number;
  /** kcal a day its fields give in a normal year; s.d. of ln harvest by its own weather; ln harvest per °C of El Niño */
  farm?: number; swing?: number; nino?: number;
}

export interface Baseline {
  meta: {
    referenceYear: number;
    earth?: { oni: number; food: number };
    startDate: string;
    generated: string;
    sources: Record<string, { name: string; url: string; license: string }>;
    indicators: Record<string, { source: string; code: string; agg: string }>;
    curves: Record<'tfr' | 'lifeExpF' | 'lifeExpM' | 'u5mrF' | 'u5mrM' | 'agriShare' | 'industryShare' | 'investment' | 'expectedYears' | 'learning', Curve> & { mac?: Curve };
    coverage: Record<string, Record<string, number>>;
    baseRates: { demoTide: number; alliances: { window: string; accessionsPerYear: number; exitsPerYear: number; newTreatiesPerYear: number };
      window: string; regimeChangePerCountryYear: number; democracyBoundaryPerCountryYear: number; indexRuleCrossingsPerCountryYear: number; demoAbsChangeMedian: number; demoAbsChangeP90: number };
    religions: { label: string; family: string }[];
    diplomacy: {
      treaties: { id: string; label?: string | null; since: number; members: string[]; /** who promises to defend the others; absent: every member */ pledged?: string[] }[];
      atopYear: number; allianceUpdates: string[]; sanctionsAsOf: number;
      /** sender 'UN' = UN Security Council regime (a country-level status in the model) */
      sanctions: { sender: string; target: string; intensity: number; since: number; programme: string }[];
      foreignPolicy: { slopeOnDemocracy: number; r2: number; n: number };
      /** Initial grievance per pair from conflict history (MIDs to 2014, UCDP interstate conflicts after). */
      grievances: { a: string; b: string; g: number; /** who used to start their clashes: 1 always a, -1 always b */ first: number }[];
      /** Quarrels no settlement has ended. w: 1 a claim to the whole country (or its existence), 0.5 contested, 0.25 dormant. */
      disputes: { a: string; b: string; w: number; since: number; over: string }[];
    };
    /** Refugees at the reference year (UNHCR): [origin, host, people]; sealed: countries nobody can leave. */
    refugees: { stocks: [string, string, number][]; sealed: string[] };
    /** UCDP armed conflicts: those under way at the reference year, and observed rates over the 34 years before it. */
    /** UN WPP 2024 medium-variant projections per country (validation only; the simulation never reads them) */
    /** Bilateral goods trade at the reference year (IMF IMTS): [country id, country id, X_ab + X_ba in USD], each
     *  country's 40 largest partners */
    tradeFlows?: { year: number; s: string; reporters: number; pairs: [string, string, number][] };
    /** Systemic banking crises 1980 to min(reference year, 2017) (Laeven & Valencia via GFDD): onset rate per
     *  country-year at risk, spell lengths, the largest yearly wave, the median growth drop in onset years (percentage
     *  points), each country's last crisis year */
    crises?: { from: number; to: number; onsets: number; rate: number; medianSpell: number; meanSpell: number; maxWave: number; maxWaveYear: number; growthDrop: number; lastCrisis: Record<string, number> };
    /** Archigos base rates (validation of systems/leaders.ts) */
    leaders?: { archigos: { period: string; exits: number; exitShares: Record<string, number>; medianTenure: number; medianEntryAge: number; medianExitAge: number } };
    unProjections?: Record<string, { pop2050: number; pop2100: number; tfr2050: number; tfr2100: number; e02050: number; e02100: number }>;
    conflict: {
      window: string; deathsWindow: string; nuclear: string[]; battleDeathsPerYear: number;
      interstate: { onsetsPerYear: number; durationYears: Record<string, number>; deaths: Record<string, number> };
      civil: { onsetsPerYear: number; spellYears: Record<string, number>; deaths: Record<string, number>; countryDeaths: Record<string, number>; activeCountries: number;
        /** last calendar year of internal conflict, for countries at peace at the reference year */
        lastYear: Record<string, number> };
      /** a: government / first side (with state supporters), b: other side (states; rebels' state backers in civil conflicts) */
      active: { kind: 'interstate' | 'civil'; a: string[]; b: string[]; loc: string; start: string; goal: 'government' | 'territory'; deaths: number; name: string | null; territory?: string | null; intensity: number }[];
    };
    /** International organisations: members at the reference year (suspended: suspended at its end). */
    /** Ethnic Power Relations: status year, and observed yearly rates at which excluded groups gain access to power
     *  (include) and included groups lose it (exclude), per group-year over the 20 years before */
    ethnic?: { year: number; rates: { include: number; exclude: number; groupYears: number; from: number; to: number } };
    organisations: { id: string; name: string; kind: 'trade' | 'political' | 'economic' | 'club'; url: string; members: { id: string; since: number; suspended: boolean }[]; former: { id: string; left: number }[] }[];
    /** Logistic secularisation ds/dt = r·s·(1 − s/K) fitted on the World Religion Project panel. */
    secularisation: { r: number; K: number; n: number; window: string };
  };
  countries: BaselineCountry[];
  regions: BaselineRegion[];
  provinces: BaselineProvince[];
}
