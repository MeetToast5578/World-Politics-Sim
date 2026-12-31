// Model parameters. Every number here is an assumption, not data; the comment states where it comes from.
// Parameters are part of a world's identity: they are stored in saves, and changing one changes the timeline.
export const DEFAULT_PARAMS = {
  // --- demography ---
  /** Siler mortality shape (a1, a2 are solved per country/sex from data):
   *  b1 childhood decline rate — with 1.5, ~78% of under-5 deaths fall in the first year, typical of life tables;
   *  b2 Gompertz slope — adult mortality doubles every ~7.7 years (b2 = 0.09; literature 0.08-0.10);
   *  background hazard c = cA1·a1 + c0 (assumption: tied to the childhood level). */
  siler: { b1: 1.5, b2: 0.09, cA1: 0.02, c0: 2e-4 },
  /** Mean age and spread (years) of the age-specific fertility schedule. World mean age of childbearing is ~28
   *  (UN WPP); one value for all countries until a per-country timing source is available. Assumption. */
  fertMean: 28,
  fertSd: 6.0,
  /** Share of first-year infant mortality incurred within the calendar year of birth (most infant deaths are
   *  neonatal; assumption). */
  infantSeparation: 0.8,
  /** TFR curve drift (estimated in the data build from the 10-year panel before the baseline) applied with fading:
   *  effective drift years = fadeYears·(1 − e^(−t/fadeYears)). fadeYears is an assumption: a decade-long trend is not
   *  extrapolated indefinitely, but fertility has fallen at every income level for six decades. least: slowest fall a year (ln).
   *  crowding: change of ln fertility per ln of more people since the start (denser places have smaller families: Lutz,
   *  Testa & Penn 2006; size assumed). Long-run fertility is the largest demographic uncertainty (DESIGN.md §8). */
  fertilityDrift: { on: true, fadeYears: 150, least: 0.006, crowding: 0.1 },
  /** Years of life expectancy gained per year at a given income, beyond moving along the income curve: medicine and public
   *  health improve everywhere. Record life expectancy rose ~0.24 years a year 1840-2000 (Oeppen & Vaupel 2002), but gains slow
   *  as deaths move to old age; the UN WPP 2024 medium variant implies ~0.1 a year on average to 2100. */
  mortalityProgress: { perYear: 0.2, fadeYears: 60 },
  /** Fertility after the transition. Once below `entry`, a country drifts over `years` toward a level of its own. That level
   *  wanders (drift: yearly s.d. of its ln) and is pulled over `memory` years toward `level`: UN WPP 2024 expects about 1.6
   *  in the long run, but most countries that fell below replacement have not recovered (Korea 0.75), so today's low
   *  fertility lasts for generations. spread: ln s.d. between countries still above. */
  fertilityPhase3: { on: true, level: 1.6, entry: 2.0, years: 30, memory: 60, drift: 0.03, spread: 0.18 },
  /** Migration (systems/migration.ts). Leaving: share a year = base + hump × bell curve of ln income around humpAt (Clemens 2014: highest near
   *  $5,000-10,000), so that about 0.25% of mankind moves for good each year (Abel & Cohen 2019: 5-year flows of 67-87 million before
   *  returns). Going: elasticities of size, income, distance and a shared border as in gravity studies (Beine, Bertoli &
   *  Fernández-Huertas Moraga 2016); shortage: per unit of old people per worker; jobs: per point of unemployment; fast:
   *  arrivals a year above which voters want the door closed, backlash: how hard; fadeYears: how long unexplained habits last;
   *  viable, empty: below this many people a country's services fail and leaving speeds up; sea: per m on land below 5 m.
   *  Sizes of the last six are assumptions. */
  migration: { base: 0.001, hump: 0.0025, humpAt: 8000, humpWidth: 1.2, size: 0.75, income: 1, distance: 0.8, border: 3, shortage: 1, jobs: 0.02, unrest: 1.5, hunger: 5,
    fast: 0.008, backlash: 80, fadeYears: 20, viable: 20000, empty: 0.6, sea: 3 },
  /** Refugees, fitted to UNHCR stocks and returns 1991-2024 with UCDP battle deaths. perDeath: people leaving per battle
   *  death before saturation (20.6 on average with it); maxAbroad: share of a people that can be abroad (peaks: Afghanistan
   *  34%, Syria 25%, Ukraine 14%); maxMonthly: Ukraine 2022 ≈ 1.4% a month; yearly return in war 5.5%, in peace 8%;
   *  settle: naturalised or otherwise no longer refugees. Hosts: conditional logit on the stocks of 2000 and 2023
   *  (74% in neighbouring countries; real: 73%); network: share that follows those already abroad (assumption). */
  refugees: { perDeath: 25, maxAbroad: 0.35, maxMonthly: 0.015, returnWar: 0.055, returnPeace: 0.08, settle: 0.03,
    pop: 0.65, income: 0.36, distance: 1.58, border: 2.04, network: 0.5 },
  /** Cap on net emigration per year as a share of population (assumption; guards against frozen extreme rates). */
  maxEmigration: 0.04,
  /** Relaxation time (years) of TFR and life expectancy toward the income-implied level (assumption). */
  transitionYears: 15,
  /** Decay time (years) of each country's residual from the cross-sectional regression (assumption). */
  residualYears: 40,

  /** Education (systems/education.ts). returnPerYear: earnings return to a learning-adjusted year of school (World Bank
   *  Human Capital Index uses 8%; Psacharopoulos & Patrinos 2018 world mean ≈ 9%). replacement: multiplier on the share
   *  of 25-year-olds in the adult population, standing in for the faster exit of older, less schooled adults
   *  (assumption). pipelineYears: lag from school expectancy to adults' attainment (~15 years: school ages 5-25).
   *  attainment: years attained per year of school expectancy (HDR 2023: mean years ≈ 0.85 × expected years of the
   *  cohort in high-attainment countries; assumption). learningYears: relaxation time of test scores (assumption;
   *  HLO trends 2000-2017 move ~1 point a year). warLoss: proportional loss of school expectancy per unit warLoad
   *  (assumption; Syria's expected years fell by about a third during its war). fertility: change of log TFR per
   *  year of adult schooling gained (assumption, partial effect beyond income; Lutz & KC 2011 find strong effects of
   *  female education). No effect on democracy: V-Dem shows none within countries (docs/DESIGN.md 3.4).
   *  civil: change of civil-war log-odds per year of schooling above 8 (Thyne 2006; assumption). */
  education: { driftYears: 20, returnPerYear: 0.08, replacement: 1.3, pipelineYears: 15, attainment: 0.85, learningYears: 20, warLoss: 0.08, fertility: 0.05, civil: 0.08 },

  /** Ethnic groups (systems/ethnic.ts). Base rates of inclusion and exclusion come from EPR (data build). democracy*:
   *  log hazard change per unit of the democracy index (assumption: inclusion is far more common in democracies,
   *  Wimmer 2013); militaryExclusion: multiplier on exclusion under military or junta rule (assumption). */
  ethnic: { democracyInclusion: 2.0, democracyExclusion: 2.0, militaryExclusion: 2.0 },

  /** Leaders (systems/leaders.ts). entryAge, entryAgeSd: age of new leaders (Archigos 1975-2015 median 54; sd an
   *  assumption). eliteMortality: leaders' death rate relative to the country's men of the same age, set so deaths in
   *  office match Archigos' 5% of exits (leaders are richer and better treated). illHealth: retirements for ill health per natural death (Archigos
   *  1975-2015: 1.8% vs 5.0% of exits). handover: yearly chance that a democratic governing party replaces its leader,
   *  × handoverLong after handoverYears in office (term limits, leadership contests; set so tenures match Archigos'
   *  median of 3 years with npm run leaders). succession: effects of an autocrat's death in office (assumption). */
  leaders: { entryAge: 54, entryAgeSd: 9, eliteMortality: 0.5, illHealth: 0.36, handover: 0.15, handoverYears: 8, handoverLong: 3,
    succession: { legitimacy: 0.15, coupMemory: 0.5, unrest: 0.05 } },

  /** Poverty (systems/poverty.ts). line: $3.00 a day (2021 PPP) a year, the World Bank's international poverty line
   *  since 2025 (survey income per unit of GDP is solved at t0, so the line's units are absorbed there). giniYears:
   *  time for the Gini to return toward its start value (assumption: inequality changes slowly). giniWar: Gini points
   *  added per year per unit of warLoad (assumption; conflict raises inequality, Bircan, Brück & Vothknecht 2017). */
  poverty: { line: 3 * 365, giniYears: 20, giniWar: 0.3 },

  /** Banking crises (systems/finance.ts). Onset log-odds: −gap × output gap (recessions; Demirgüç-Kunt & Detragiache
   *  1998), + inflation per 10 points, + contagion × export-weighted share of
   *  partners in crisis (Kaminsky & Reinhart 2000); signs from the literature, sizes assumptions. Level solved at t0 to
   *  the observed onset rate. outputLoss / outputLossLater: cut to the business cycle at onset and in each later
   *  crisis year (lasting TFP loss), set so growth in onset years drops as observed (npm run crises). fiscalCost:
   *  share of GDP added to public debt at onset (Laeven & Valencia 2018: median direct fiscal cost ≈ 6-7% of GDP).
   *  cycleRho, cycleSd: yearly persistence and stationary s.d. (log-odds) of the global financial cycle, set so the
   *  largest yearly wave approaches 2008's (npm run crises). */
  finance: { gap: 8, inflation: 0.3, contagion: 3, outputLoss: 0.035, outputLossLater: 0.015, fiscalCost: 0.067, cycleRho: 0.5, cycleSd: 0.8 },

  // --- economy (Solow growth with technology diffusion) ---
  /** Capital share in Cobb-Douglas output. Gollin (2002) finds ~0.3-0.4 after correcting for self-employment. */
  alpha: 0.35,
  /** Initial capital-output ratio K/Y. Penn World Table capital stocks cluster around 3 (assumption for all countries). */
  capitalOutput: 3.0,
  /** Annual depreciation rate of physical capital (PWT averages ~4-5%). */
  delta: 0.05,
  /** Growth rate of frontier TFP per year. Long-run US TFP growth ~1% (Fernald 2014 range 0.5-1.5%), less the part
   *  that rising schooling contributed (Fernald & Jones 2014: ~0.3-0.4 pp of output growth), which human capital now
   *  carries (systems/education.ts): 0.01 − 0.0026 × (1 − α) = 0.0083 — plus what ageing (0.3 pp),
   *  disasters, epidemics and scarcer ideas (0.25 pp) already took off the growth that was measured, since the model takes them off itself. */
  frontierGrowth: 0.011,
  /** Growth of the frontier is not a law of nature. New ideas = frontierGrowth × researchers over the start × knowledge^-harder: each
   *  doubling of productivity makes the next idea 2^harder times harder to find (Bloom, Jones, Van Reenen & Webb 2020: 3.1 at a
   *  given number of researchers; half of that here, as the share of people in research still rises and machines do part of it), so
   *  growth fades unless more and better schooled people look for them, and falls when mankind shrinks (Jones 2022). wave,
   *  waveYears: s.d. (ln) and length of golden and lean ages of invention (electricity, chips, perhaps AI); an assumption, and the
   *  largest unknown of the long run. most: cap a year. workers: share of the world's workers that make up the frontier. */
  frontier: { harder: 1.5, wave: 0.5, waveYears: 25, most: 0.04, workers: 0.05 },
  /** Ageing. cost: share of GDP more for pensions, health and care per extra old person per worker; cut: what is saved by smaller
   *  pensions instead (public spending on the old in Italy is ≈ 0.45 per unit; the EU Ageing Report 2024 expects reforms to undo most of
   *  the rise). work, workPer: share of over-65s who end up working and how fast (Japan: a quarter). slower: ln productivity lost
   *  per ln of old people per worker (Maestas, Mullen & Powell 2023: 10% more over-60s cost 5.5% of income per head, two thirds of it
   *  productivity; about half of that is taken here, as the rest is contested). */
  ageing: { cost: 0.18, cut: 0.27, work: 0.25, workPer: 0.4, slower: 0.18 },
  /** crowding: ln productivity lost per ln of more people × share of farming (land earns about a third of farm income;
   *  denser places farm more intensively and win part of it back: Boserup 1965; size fitted to 2000-2025). subsistence:
   *  income per person (PPP) an economy does not fall below for long: the lowest ever measured is around $500-700. */
  crowding: 0.2, subsistence: 600,
  /** Share of a country's capital per worker lost that is abandoned (Japan's 9 million empty homes, eastern Germany). Assumption. */
  stranded: 0.7,
  /** Institutions move toward what is usual at a country's income over `years`, their own peculiarity fades over residualYears; war and
   *  unrest wear them down (points of the World Bank's scale). stability: how much calmer (log-odds) per point. Assumptions. */
  institutions: { years: 25, residualYears: 80, war: 0.25, unrest: 1, stability: 0.8 },
  /** Max share of the log-TFP gap (at equal prices) closed per year with perfect absorptive capacity; a middling state closes about half.
   *  Conditional convergence is ~2%/yr (Barro 1991). Size fitted to growth in 2000-2025, so the backtest from 2000 is no clean test of it. */
  catchUp: 0.045,
  /** Absorptive capacity = logistic(slope * WGI government effectiveness). Assumption linking institutions to diffusion; size fitted to
   *  growth in 2000-2025. */
  absorbSlope: 1.0,
  /** Labour force needed to count toward the TFP frontier (excludes micro-states and resource enclaves). */
  frontierMinLabor: 2e6,
  /** Persistent country growth shocks: an AR(1) deviation of TFP growth per year (growth accelerations and collapses
   *  last years, Hausmann, Pritchett & Rodrik 2005; Pritchett 2000). sd: stationary s.d. of the deviation; years: its
   *  persistence (e-folding time). Estimated in docs/CALIBRATION.md (npm run calibrate) on 2000→2010. */
  growthRegime: { sd: 0.01, years: 8 },
  /** Quarterly persistence of the business-cycle component (assumption). */
  cycleRho: 0.8,
  /** A country's own cycle supplies the part of its growth volatility that nothing else explains:
   *  other = yearly s.d. of growth from foreign demand, oil, banking crises, growth regimes and politics together;
   *  amplify = s.d. of growth per unit of own-cycle s.d. (employment and investment follow the cycle); both measured in
   *  the model. carryOver = how much of a country's past volatility, relative to the median country, lasts: regressing
   *  ln s.d. of growth in 2001-2019 on that of 1980-1999 gives 0.53 (136 countries, World Bank), 2001-2023 gives 0.44. */
  cycleOwn: { other: 0.035, amplify: 1.45, least: 0.3, carryOver: 0.5 },
  /** Tail of the falls in output (Tukey's h on the negative half of the shocks; 0 = bell-shaped). Real growth is mostly calm
   *  with rare deep falls (Dupraz, Nakamura & Steinsson 2019, "plucking"). Growth within 157 countries in 2001-2023 (World
   *  Bank) against the model from 2000: s.d. 3.3 / 3.0, skewness -0.8 / -0.5, kurtosis 4.9 / 3.1, worst 5% of years below
   *  -4.2% / -3.7%, output falling in 13% / 16% of country-years. Bell-shaped shocks gave -0.1, 2.6 and 21%. */
  shockTail: 0.4,
  /** Share of business-cycle innovation variance that is a common world shock. Kose, Otrok & Whiteman (2003) attribute
   *  roughly 10-40% of output-growth variance to a world factor (higher for advanced economies). Assumption: 0.25. */
  globalShockShare: 0.25,
  /** Investment-share response to the business cycle (pp per 1% output gap). Investment is ~2-3x as volatile as
   *  GDP in national accounts; 1.0 gives that order of magnitude with s ≈ 0.25. Assumption. */
  investCyclical: 1.0,
  /** Gravity trade network (systems/trade.ts). Distance elasticity ~0.9-1.0 and contiguity coefficient ~0.5-0.7 are
   *  the central estimates of Head & Mayer (2014). spillover = elasticity of imports to output when it departs from trend (above 1:
   *  trade swings more than output): a partner 1% below the output expected of it lowers the exporter's output by 1.5 ×
   *  (home-made exports to it / GDP) percent, and so on round by round. The home-made share of exports is taken as
   *  1 / (1 + exports/GDP): the more open, the more is re-exported (OECD TiVA: about 0.9 in the USA, 0.4 in Luxembourg);
   *  it also keeps what a country can lose below its whole output. trendYears: how fast a lasting change becomes the new normal (assumption).
   *  usualLoss: productivity lost to banking crises in an average year, which partners expect (measured in the model, so
   *  that demand is neither above nor below normal on average).
   *  scarring: share of each point-year of output lost to weak foreign demand that is never made up (hysteresis, DeLong
   *  & Summers 2012: 0 to 0.24). Together they put the effect of a lasting 1% loss in China near 0.23% of world output
   *  in the short run (Cashin, Mohaddes & Raissi 2017; npm run shocks). frontierWeight: share of the catch-up target given by the
   *  world frontier vs. the TFP of import sources (assumption, to calibrate). */
  trade: { partners: 20, distElasticity: 1.0, contiguity: 0.6, minDistKm: 150, spillover: 1.5, trendYears: 5, usualLoss: 0.002, scarring: 0.1, frontierWeight: 0.5 },
  /** World oil price: log deviation from baseline follows a quarterly AR(1). rho 0.95 ≈ 3.4-year half-life; sd 0.10 per
   *  quarter ≈ 20-30% annual volatility of real oil prices. energyCostShare ≈ energy spending / GDP (assumption),
   *  incomeEffect = share of the terms-of-trade windfall or loss (exposure × log price deviation) that shows up in output,
   *  cpiWeight ≈ energy weight in consumer price baskets. demand: price change per 1% of world output above trend =
   *  income elasticity of oil use (~0.6) / short-run price elasticities of supply and demand (0.06-0.15 plus 0.12-0.35,
   *  Baumeister & Hamilton 2019 and later). The rest are assumptions. */
  oil: { demand: 2, rho: 0.95, sd: 0.1, energyCostShare: 0.06, incomeEffect: 0.5, cpiWeight: 0.06 },
  /** Inflation: target 3%/yr; Phillips slope 0.25 pp per 1% gap (estimates 0.1-0.3); expectations converge to the
   *  target at anchorSpeed × credibility and to realised inflation at adaptSpeed × (1 − credibility), per year;
   *  credibility = absorptive capacity (WGI government effectiveness). Assumptions. */
  inflation: { target: 3, phillips: 0.25, anchorSpeed: 1.0, adaptSpeed: 1.0 },
  /** Okun coefficient: unemployment-rate change (pp) per 1% output gap. Okun's law estimates ~0.3-0.5. */
  okun: 0.4,

  // --- public finance ---
  /** Real interest rate on public debt: interest paid / debt − inflation, median of 151 countries 1995-2024 (IMF). */
  realRate: 0.008,
  /** Extra interest per unit of debt/GDP above 0.6: 2 basis points per percentage point (Neveu & Schafer 2024, used by the
   *  US Congressional Budget Office; Plante, Richter & Zubairy 2025 find 3). */
  riskPremium: 0.02,
  /** Sovereign default. burden: share of revenue taken by (real) interest above which a government stops paying, and what
   *  the most effective governments can bear on top: poor states default at debts that rich ones carry for decades
   *  ("debt intolerance", Reinhart, Rogoff & Savastano 2003). Both set so that the 2000 start has as many
   *  defaults as the 197 restructurings of 1975-2020 (4.3 a year, Asonuma & Trebesch); today's start then has 2.7. haircut: Cruces & Trebesch 2013, average 37%. outputLoss: log
   *  points, range 2-5% (Borensztein & Panizza 2009). shutOut: years without new loans (Gelos, Sahay & Sandleris 2011
   *  find about 4); adjustYears: how soon it then has to balance the budget (assumption). */
  default: { burden: 0.02, effective: 0.3, haircut: 0.37, bearable: 1.2, outputLoss: 0.03, shutOut: 4, adjustYears: 1 },
  /** The budget: civil spending is what taxes leave after the army and the balance the government aims for; it adjusts
   *  over adjustYears (multi-year consolidations), and until then borrowing fills the gap. warBorrowed: share of war
   *  spending above the peacetime level that is borrowed (assumption: about half, as in the world wars).
   *  Short run: 1% of GDP more spending raises output by spendMultiplier × government effectiveness (0-1) × (1 − imports/GDP):
   *  ≈ 0.75 in rich and 0.1-0.3 in emerging economies; 1% more taxes lowers it by taxMultiplier; both are up to 60%
   *  larger in slumps and 40% smaller in booms (perGap) and vanish within about five years (adaptYears), as in the IMF
   *  survey of 41 studies (Batini, Eyraud, Forni & Weber 2014).
   *  Long run: growth per year falls by taxDrag per unit of taxes and rises by civilGain per unit of civil spending above
   *  the start: 10% more taxes (3.5% of GDP) change growth by −0.2 pp if spent unproductively, +0.2 pp if spent
   *  productively (meta-analysis, Alinaghi & Reed 2021); civil spending is taken as half productive. growthYears: how
   *  slowly that wears off, as the economy settles at its new level (assumption: a decade or two, the pace at which
   *  economies converge). floor: least civil
   *  spending relative to the start (assumption). */
  fiscal: { adjustYears: 3, warBorrowed: 0.5, spendMultiplier: 1, taxMultiplier: 0.25, perGap: 10, adaptYears: 2, taxDrag: 0.057, civilGain: 0.057, growthYears: 15, floor: 0.4, mostTaxes: 0.55 },
  /** Fiscal reaction: the primary balance aimed for rises by this much per unit of debt/GDP (yearly balances of 151
   *  countries since 1990, IMF; Bohn 1998 finds 0.03-0.05 for the USA). */
  bohn: 0.02,
  /** Yearly budgets (systems/budget.ts). From the balances, taxes, spending and debts of 151 countries since 1990 (IMF
   *  Public Finances in Modern History) and army budgets since 1990 (World Bank, SIPRI).
   *  norm: balance before interest all governments drift to at no debt; habit: part of their own difference from it that
   *  lasts (what is left of it after 15-20 years; the rest fades by 27% a year, see fiscal.adjustYears). byTaxes: share of
   *  a correction made through taxes. offBudget: debt that grows outside the budget each year (bailouts, weaker
   *  currencies, public companies): debt rises by 1.8% of GDP a year (median) more than balances explain, 0.4% of it interest.
   *  surprise: ln s.d. of unplanned changes = base + rents × oil, gas and coal rents (share of GDP) + unsteady × s.d. of growth.
   *  army: ln budget = norm + perRisk × chance of armed clashes + habit. Each point of risk adds 3%: Nordhaus, Oneal &
   *  Russett 2012, 165 countries 1950-2000; across countries this model's own risk gives 3.1-4.3 at its three starts.
   *  years: how long governments take to believe that a risk has changed (assumption); fade: yearly loss of the habit (army
   *  shares correlate 0.96, 0.85, 0.77 and 0.64 after 1, 5, 10 and 20 years); base, size, effective: ln s.d. of the
   *  part of yearly changes that lasts, smaller in large economies and under effective governments; most: assumption. */
  budget: {
    norm: -0.013, habit: 0.15, byTaxes: 1 / 3, offBudget: 0.0135, surprise: { base: -4.1, rents: 2.66, unsteady: 9.24, most: 0.08 },
    perRisk: 3, army: { years: 4, fade: 0.02, base: -2.39, size: -0.135, effective: -0.17, most: 0.3 },
  },

  // --- the planet (systems/earth.ts) ---
  earth: {
    /** °C above 1850-1900 caused by people in 2025 (Forster et al. 2026: 1.37). tcre: °C per 1000 Gt CO2: 0.45 for CO2 alone
     *  (IPCC AR6) × 1.45 for methane, soot and the rest, which gives the 0.27 °C a decade measured now. warmed: °C a year from 2000 to 2025. */
    warming: 1.37, warmed: 0.023, tcre: 0.65,
    /** Yearly fall of CO2 per dollar of output: now (assumption near the trend since 2010), and where it ends up, drawn per
     *  world: at 3.4% emissions stay flat with 3% growth, at 6% they fall by half in 25 years. The s.d. is an assumption. */
    decarb: { now: 0.02, mean: 0.04, sd: 0.013, years: 10 },
    /** Coal, oil and gas income falls with emissions^pull; output and taxes lost per unit of it (assumptions). */
    fossil: { pull: 1.2, output: 0.5, taxes: 0.3 },
    /** Sea level: m a year per °C above `from`, through 4.3 mm a year now and about 0.55 m by 2100 at 2.7 °C (IPCC AR6). loss:
     *  share of the capital and fields of people below 5 m lost per m without dikes (assumption). */
    sea: { perDegree: 0.0034, from: 0.13, loss: 0.8 },
    /** El Niño: yearly mean of NOAA's index since 1950, autocorrelation 0.13 and -0.30, s.d. 0.58 °C. */
    enso: { last: 0.17, before: -0.32, sd: 0.55, strong: 0.8 },
    /** Harvests: °C where yields stop gaining and the loss per °C for each degree above it (Zhao et al. 2017: -3 to -7% per
     *  °C worldwide before adapting; tropics lose more). Same for output (Kalkuhl & Wenz 2020: about -4% per °C in hot
     *  places, nothing near 6-10 °C). wilder: swings grow with warming. diverse: a country's swings that are weather, not area planted or war.
     *  fail: a province's harvest below this share of normal is lost to the people who live off it; drought: share of a country's fields
     *  that has to fail to make the news; stranded: what those people lack when no help comes (assumptions). war: ln harvest per unit warLoad. */
    yieldBest: 11, yieldHeat: 0.005, workBest: 8, workHeat: 0.0022, wilder: 0.15, diverse: 0.85, fail: 0.7, drought: 0.2, stranded: 0.5, war: 0.05,
    /** bestYield: Mcal per ha of arable land and year: 9 t of grain, what the best farmed countries get. enough: kcal a day of
     *  crops a bare diet takes, waste and seed included; most: what the richest use; diet: income elasticity (assumptions fitted
     *  to FAO food balances: 4,000 in India, 7,500 in China, 10,800 in the USA). */
    bestYield: 29700, enough: 3000, most: 10800, diet: 0.18,
    /** Price of a Mcal at the start in dollars (wheat at 250 a t). pay: share of GDP a country can spend on food from abroad;
     *  aid: food given to the poorest, share of their needs; relief: share of what still lacks that
     *  emergency aid brings where no war stops it (assumptions). From 2000 famines still
     *  kill 2 to 3 million in the model; the real number is about 1 million, more if the Congo wars are counted. stock: world stores over a year's use (USDA: grain
     *  ≈ 0.3, half of it in China and not for sale). scarce: ln price per ln of emptier stores (a harvest 4% short raises prices by a third). thrift: demand elasticity 0.05
     *  and farm.price: supply elasticity 0.11 (Berry, Roberts & Schlenker 2012). farm.catchUp: share of the gap to the best
     *  closed a year; seeds: yearly gain of the best yields; wells: yearly loss where groundwater runs out (assumptions). */
    price: 0.076, pay: 0.1, aid: 0.08, relief: 0.7, stock: 0.2, scarce: 1.8, thrift: 0.05, siege: 0.35,
    farm: { price: 0.11, catchUp: 0.02 }, seeds: 0.003, wells: 0.006,
    /** Deaths a year = famine × hunger²: a third of a bare diet missing kills 5% (Somalia 2011 in its south: about 4%). */
    famine: 0.45,
    /** Eruptions a year: magnitude 7 one in 600, 6 one in 100 (Cassidy & Mani 2022), and the harvest they cost at first. */
    volcano: { huge: 1 / 600, big: 0.01, hugeHarvest: 0.15, bigHarvest: 0.02 },
    /** Epidemics: a year's chance of one that kills more than `least` of mankind, and the tail (Marani et al. 2021: 0.71): 1.1% a
     *  year for one like COVID-19 (0.3%), 0.25% for one like 1918 (2.5%). most: nothing since the Black Death took more
     *  than about a twentieth of mankind. output: lost in the first year (COVID-19: 6% below trend). */
    disease: { perYear: 0.04, least: 0.0005, tail: 0.71, most: 0.05, spread: 0.7, output: 0.08 },
    /** quake.reach: log10 km² badly shaken per magnitude, reach0 at 6.5; deaths: share of those people at $3,000 a head, falling
     *  with income^wealth (Kahn 2005 finds the poor die far more). storm, flood: share of capital and people lost in a province
     *  hit, at the median. warmer: more per °C. wet: ln chance of a flood per s.d. of a wetter year (assumption). Set to EM-DAT since 2000: storms cost about 0.1% of world output and 10,000 lives a year,
     *  floods 0.05% and 5,000, earthquakes 30,000 lives (npm run earth). */
    hazards: { wealth: 0.9, quake: { reach: 1.1, reach0: 2.6, deaths: 0.012, sd: 1.4, damage: 0.12 }, storm: { damage: 0.002, deaths: 5e-5, sd: 1.7, warmer: 0.1 }, flood: { rate: 0.03, damage: 0.0018, deaths: 3e-5, sd: 1.3, warmer: 0.25, wet: 0.8 } },
    /** Years until people get over a catastrophe. Assumption. */
    griefYears: 4,
  },

  // --- the end of states (systems/states.ts) ---
  states: {
    /** Failure. perYear: expected number in the first year; more follow as wars go on (Somalia 1991, Liberia, Sierra Leone, DR Congo, Haiti, Libya 2014, Yemen
     *  2014, Sudan 2023...: a dozen in 35 years). Log-odds per unit of lost legitimacy, war load, government effectiveness (WGI), ln income,
     *  unrest, hunger. What is lost at once: institutions (WGI points), output, army, taxes. recover: chance a year that order
     *  returns (Somalia took 21 years, Liberia 14). breakaway: a homeland leaves (Somaliland). already: failed at the start below
     *  this effectiveness. Signs as in the State Failure Task Force; sizes are assumptions. */
    failed: { perYear: 0.25, legit: 4, war: 0.8, works: 1.2, income: 0.6, unrest: 3, hunger: 4, institutions: 0.7, output: 0.15, army: 0.5, taxes: 0.4, recover: 0.1, breakaway: 0.02, already: -1.65 },
    /** Union with a bigger country. perYear: expected in the first year (Zanzibar 1964, Sikkim 1975, Vietnam 1976, Germany and Yemen 1990,
     *  Egypt-Syria 1958: one in 12 years; a little less here, as countries that empty add to it later). Log-odds: of being one nation in two
     *  states (KIN in states.ts), per unit of trust, shared religion, ln of how much richer the other is, 1,000 km,
     *  an open claim, ln people lost since the peak, ln size, war. tiny: below this many people the other need not be a neighbour. */
    union: { perYear: 0.055, kin: 4, trust: 4, alike: 1.5, richer: 1, far: 0.5, claim: 2, empty: 2.5, size: 0.35, hate: 1, tiny: 2e5 },
    /** A country with fewer than `people` left, and less than `share` of those it had, is taken in with this chance a year. */
    empty: { people: 3000, share: 0.4, chance: 0.1 },
    /** Grievance of every country against a conqueror (wars and sanctions grow from it). */
    outrage: 1,
  },

  // --- religion ---
  /** Secularisation speed relative to the rate fitted on the WRP panel (1 = as observed; scenario parameter). */
  religion: { rateScale: 1 },

  // --- politics (systems/politics.ts) ---
  politics: {
    termYears: 4,          // years between elections where the country's own term is unknown
    approvalYears: 0.5,    // approval adjusts to conditions within months
    approvalNoise: 0.03,   // quarterly news/scandal shocks to approval
    voteGrowth: 1.5,       // approval per unit growth surprise (1 pp growth ≈ 1.5 pp approval; economic-voting literature)
    voteMisery: 0.01,      // approval per misery-index point (unemployment + compressed inflation)
    /** approval lost per unit of GDP of recent cuts in civil spending and of tax rises (a consolidation of 1% of GDP
     *  costs ≈ 1.6 points within a year, Heimberger & Matzner 2026; mostly cuts, taxes little: Jacques & Haffert
     *  2021), and gained from recent spending increases (assumption) */
    voteCuts: 3, voteTaxes: 0.5, voteSpending: 1,
    /** Lost approval: per unit of a bare diet missing; per share of the people killed lately (1% dead: 6 points); per ln of income below
     *  the best in memory, which fades by `forget` a year; per share of GDP cut from pensions. Also raises unrest (unrestW.pain, log-odds)
     *  and undermines the regime. Hunger and dear food bring down governments (Bellemare 2015; Arab Spring 2011). Assumptions. */
    pain: { hunger: 1.5, grief: 6, fallen: 0.6, pensions: 4 }, forget: 0.03,
    newNormal: 30,         // years until a changed political order is what people take for granted (assumption)
    fatigue: 0.015,        // approval lost per year in office after two years ("cost of ruling")
    perfYears: 8, legitYears: 4,
    unrestYears: 0.5, unrestNoise: 0.02,
    /** Unrest log-odds per unit change from baseline. Signs follow the conflict literature (misery, legitimacy,
     *  youth bulges: Urdal 2006; religious polarisation: Montalvo & Reynal-Querol 2005); magnitudes are assumptions,
     *  except cuts (with approval, civil spending cuts of 5% of GDP double the odds: Ponticelli & Voth 2020). */
    unrestW: { cuts: 5, misery: 0.06, approval: 3, legitimacy: 3, polarisation: 4, youth: 8, poverty: 3, pain: 3, food: 6 },
    instabilityCost: 0.02, // annual output loss per unit of unrest above baseline (Aisen & Veiga 2013 order of magnitude)
    ideologyFiscal: 0.1,   // revenue/GDP moves ±10% of baseline with governing orientation (partisan theory; assumption)
    policyYears: 4,
    diffusion: 0.013,      // per year, pull of democracy toward partners' average (V-Dem 1950-2024, year effects taken out: 0.010-0.015)
    demoNoise: 0.005,      // yearly s.d. of democracy drift (median |change| ≈ 0.004 in V-Dem 2001-2023)
    /** The world's tide: s.d. (index points a year) and persistence of a spread or retreat of democracy that all share. V-Dem 1950-2025: the
     *  world average moves by 0.009 a year (s.d.), 0.045 a decade, and half a movement is left after five years. */
    tide: { sd: 0.006, years: 6 },
    /** Below 1 minus this a regime moves freely, above it ever less: over ten years V-Dem's index moves by 0.12-0.13 (s.d.) under
     *  0.6, by 0.06 at 0.8 and 0.05 above 0.85. */
    consolidated: 0.4,
    /** Episodes: probability per year and s.d. of a jump in the democracy index, plus a push away from the
     *  present regime when its legitimacy falls. Set so ~10% of country-years change by more than 0.034 (V-Dem 2001-2023 90th percentile). */
    episode: { perYear: 0.18, size: 0.08, legitimacy: 0.1 },
    /** putOff: war load on the territory above which an interstate war stops elections (1 ≈ 170 deaths a year per million). */
    election: { approval: 6, autocracy: 4, terms: 0.3, putOff: 1 },
    /** Coups: world attempts per year at baseline (Powell & Thyne data: roughly 2-5 a year since 2000), log-hazard
     *  weights (signs from the coup literature: autocracy, unrest, coup traps, recessions, low legitimacy, and log
     *  income — coups are rare in rich countries, Londregan & Poole 1990), base
     *  success rate ≈ 50% (Powell & Thyne 2011), output loss on success. */
    coup: { attemptsPerYear: 3, maxPerYear: 0.35, autocracy: 3, unrest: 2, memory: 0.5, income: 0.8, recession: 0.8, legitimacy: 2, success: 0.5, outputLoss: 0.02, memoryYears: 10, demoFactor: 0.6 },
    protestThreshold: 0.55,
    /** Uprising hazard per year at maximum unrest (assumption), polarisation multiplier, share ending in democracy. */
    uprising: { rate: 0.25, polarisation: 1.5, democraticShare: 0.3, outputLoss: 0.03 },
    /** Democracy erosion per year by a popular incumbent: × (approval − 0.5) × (0.75 − demo) × years in office (≤ 8).
     *  Mechanism from the autocratisation literature (Lührmann & Lindberg 2019); magnitude is an assumption. */
    aggrandisement: 0.12,
    /** Share of what a government took from democracy that its successor gives back (half of all such episodes are turned around, most
     *  of them completely: Nord et al. 2024). */
    uTurn: 0.6,
    /** Pull per year of the democracy index toward the country's baseline level (institutional persistence; 1/30). */
    persistence: 0.033,
    /** Regime categories from the democracy index, with a narrow hysteresis band around V-Dem's ~0.5 boundary. */
    thresholds: { democratise: 0.5, autocratise: 0.46, liberal: 0.75, electoral: 0.3 },
  },

  // --- diplomacy (systems/diplomacy.ts) ---
  diplomacy: {
    powers: 12,            // the largest military powers are all paired with each other
    trustYears: 5,         // trust adjusts toward its drivers over ~5 years (assumption)
    grievanceYears: 15,    // grievances fade slowly: decades-old conflicts still weigh (assumption)
    /** Quarrels no settlement has ended (baseline list): grievance never fades below floor × weight. settle: yearly
     *  chance of a settlement at neutral trust and weight 0, × (1 + trust)(1 − weight): a claim to a whole country does
     *  not end in a compromise. lost: weight of the quarrel left by annexed land or a breakaway state. All assumptions. */
    disputes: { floor: 1.5, settle: 0.02, lost: 0.5 },
    friendShoring: 0.3,    // bilateral trade × e^(0.3·Δtrust) (political relations shape trade; magnitude assumption)
    /** Trust = tanh(c + Σ drivers). Weights are assumptions; UN-voting distance is the dominant term because it is
     *  the best observed proxy of foreign-policy alignment (Bailey, Strezhnev & Voeten 2017). */
    trust: { c: 0.9, fp: 0.35, ideo: 0.5, trade: 0.5, ally: 0.8, rel: 0.4, grievance: 0.5, sanctions: 0.6 },
    /** Crises: 120 in the 32 years 1990-2021 (International Crisis Behavior project 14), of which 14% between a great power
     *  and a distant country. The weights are a Poisson fit of the crises of 2001-2021 on what the model knows about each
     *  pair in 2000 and 2010; fitted on 2001-10 alone, the 40 pairs it calls riskiest have 65% of the crises of 2011-21
     *  (35% with the hand-set weights used before). Caveat: the list of disputes was written with hindsight, so `claim` is
     *  probably somewhat too high. near: nearness; claim: weight of an unsettled dispute between them; via: of one with a
     *  country the other side has promised to defend; grievance: of ln(1 + grievance); democracy: of the less democratic
     *  side's index. stepIn: chance that the strongest great power pledged to defend one side is drawn in
     *  (the USA was in 6 of the 22 crises Taiwan, South Korea, Japan, the Philippines and Turkey had with outsiders). reach:
     *  nearness of a distant country to a great power (one of the `powers`) with a quarrel. steady: the first year's rate as
     *  a multiple of perYear, so that the average over the next 25 years matches (pairs at war or in a crisis have no new one). */
    crisis: { perYear: 3.75, steady: 1.0, reach: 0.5, near: 1.7, claim: 3.2, via: 1.8, grievance: 0.2, trust: 1, unrest: 1, democracy: 3.8, stepIn: 0.27, grievanceAdd: 0.4, trustLoss: 0.15 },
    /** Sanctions: new directed episodes per year (assumption, order of magnitude of the Global Sanctions Data Base,
     *  which counts a multilateral package once; here every sender counts); lifting ≈ 12%/yr at neutral trust;
     *  trade cut 60% for comprehensive measures (EU-Russia trade fell ~60% in 2021-23); productivity cost up to
     *  1%/yr (Neuenkirch & Neumeier 2015: −0.9 to −2 pp growth). */
    sanctions: { perYear: 20, max: 0.3, maxTrust: 0, trigger: 0.3, coup: 4, threat: 4, grievance: 1, trust: 4, trade: 0.5, size: 0.15, coalition: 4,
      grievanceAdd: 0.3, liftBase: 0.12, liftTrust: 1.5, tradeCut: 0.6, productivityCost: 0.01, loadScale: 1.5,
      /** UN Security Council regimes: lifting ≈ 3%/yr (regimes such as Iraq 1990-2003 and the DPRK since 2006 last
       *  decades), multiplied by e^(8·democratic gain) after regime change. Assumptions. */
      unLiftBase: 0.03, unLiftDemocracy: 8 },
    /** Alliances: hazards saturate at max/yr; rates calibrated to ATOP (data build). accept: members' mean trust
     *  needed; region: weight of mean proximity to the members (alliances are mostly regional). accession: yearly chance
     *  that a country which may join a multilateral treaty and is trusted by its members does so (10 of the 19 such
     *  European states of 2000, Russia and Belarus aside, were in NATO by 2018: 4.1% a year; 21 of 55 African Union
     *  states ratified its 2005 defence pact by 2018: 3.6%). fear: threat a country must feel to accept a pact that a
     *  player offers (in 90% of the 35 two-country pacts of 2026, the more threatened partner feels at least this). */
    alliances: { max: 0.3, accession: 0.04, trust: 3, threat: 3, accept: 0.3, region: 3, leaveTrust: 0.1, fear: 0.08 },
  },

  // --- military ---
  /** Annual depreciation of the military capital stock (equipment, training). Assumption. */
  milDepreciation: 0.08,

  // --- international organisations (systems/organisations.ts) ---
  organisations: {
    /** trust driver per organisation two countries newly share (lost when one leaves), relative to the start */
    trust: { EU: 0.3, AU: 0.1, ECOWAS: 0.1, ASEAN: 0.15, MERCOSUR: 0.15, OPEC: 0.1, OECD: 0.15, BRICS: 0.2, SCO: 0.15 } as Record<string, number>,
    /** trade between two members × e^w (customs unions and free-trade areas; EU membership raises trade by tens of
     *  per cent in gravity estimates, e.g. Baier & Bergstrand 2007 for FTAs; magnitudes are assumptions) */
    trade: { EU: 0.5, ASEAN: 0.2, MERCOSUR: 0.3, ECOWAS: 0.15 } as Record<string, number>,
    /** yearly accession hazard for eligible countries; suspension rules; walk-out of suspended members */
    rules: {
      EU: { join: 0.04, minDemocracy: 0.6, suspendCoup: false },
      AU: { join: 0.5, suspendCoup: true },
      ECOWAS: { join: 0.03, suspendCoup: true, suspendedExit: 0.25 },
      ASEAN: { join: 0.03 },
      MERCOSUR: { join: 0.01, minDemocracy: 0.4 },
      OPEC: { join: 0.01 },
      OECD: { join: 0.02, minDemocracy: 0.55 },
      BRICS: { join: 0.01 },
      SCO: { join: 0.005 },
    } as Record<string, { join: number; minDemocracy?: number; suspendCoup?: boolean; suspendedExit?: number }>,
    exitBase: 0.001, exitTrust: 2.5, readmit: 0.5,
    /** a former member's accession hazard is multiplied by this */
    formerRejoin: 0.1,
    /** OPEC: join above this oil-income weight, leave (10%/yr) below the other */
    opecJoin: 0.08, opecLeave: 0.02,
  },

  // --- crises (systems/crises.ts) ---
  /** What governments do in a crisis. start, steps, contiguity … firm, nuclearFirm and fade are a maximum-likelihood fit of
   *  this month-by-month model to the 201 pairs of countries in the 112 crises of 1990-2021 whose countries the model
   *  knows (International Crisis Behavior project 14): how violent each became, how it ended and how long it took.
   *  start: shares that break out as threats, with armies moving, with clashes. steps: log-odds of the first two steps
   *  over the last. Escalation: contiguity, ln(1 + grievance), unrest; against it a claim, and nuclear weapons (1 per
   *  side with its own, half for a promise of protection). first, stronger: which side escalates: whoever started the
   *  pair's clashes of the past 45 years (−1..1), and ln(ratio of military capital), fit on the 74 deadly clashes that began
   *  in 1985-2014 (COW MID 4.03).
   *  Giving in: firm (of a claim) and nuclearFirm: few give in over old claims or between nuclear powers. power: of the
   *  side's share of the combined strength (−1..1): since 1990 the clearly stronger governments won 30% of their crises and
   *  lost 1%, the weaker won 10% and lost 12%. audience: democracies lose a third fewer (851 governments since 1946).
   *  talk: nothing known about a pair told settlements from stalemates, so it is the same for all.
   *  prestige: approval won or lost with the crisis (assumption). */
  crises: { start: [0.5, 0.18, 0.32], steps: [0.85, 1.37, 0], contiguity: 0.72, grievance: 0.82, unrest: 1.59, claim: 1.05, nuclear: 0.26, first: 2.8, stronger: 0.19,
    talk: -0.9, yield: -3.28, power: 1.2, firm: 0.86, nuclearFirm: 0.49, audience: 0.4, fade: 0.073, prestige: 0.04 },

  // --- armed conflict (systems/conflict.ts) ---
  // Onset rates and duration / deaths distributions are targets from UCDP (data build); weights are assumptions
  // informed by the quantitative conflict literature cited per line.
  conflict: {
    /** Civil-conflict onset (country-year logit; Fearon & Laitin 2003, Hegre & Sambanis 2006 signs and rough sizes):
     *  population (log), income (log), electoral autocracy ("anocracy"), unrest (instability), religious polarisation,
     *  youth bulge (Urdal 2006), conflict trap (Collier et al. 2003), a neighbour at war (contagion); liberal
     *  democracies are rarely the site of armed conflict (Hegre et al. 2001); microstates are excluded. steady: the first
     *  year's onsets as a multiple of UCDP's rate, below 1 because the countries most at risk are at war at the start and relapse later. */
    civil: { steady: 0.7, max: 0.5, pop: 0.4, income: 0.9, anocracy: 0.6, liberal: 1.0, unrest: 3, polarisation: 0.8, youth: 4, memory: 1.5, neighbour: 0.5, minPop: 2e5,
      // ethnic exclusion (Cederman, Wimmer & Min 2010: excluded groups' onset odds ~2-3× included ones, discriminated and
      // recently downgraded groups higher still): log-odds per population share powerless / discriminated, and for a
      // group that lost power within downgradedYears; territorial: P(war over territory) with / without an excluded
      // group that has a homeland (UCDP 1990-2023: about half of civil conflicts are over territory)
      powerless: 1.0, discriminated: 2.5, downgraded: 1.0, downgradedYears: 10, territorial: [0.65, 0.3] },
    /** Wars between states grow out of crises (`crises` below). steady: the first year's rate, with the countries now at war
     *  counted as if at peace, as a multiple of UCDP's rate up to the start: the start is tenser than what follows, and the
     *  average over the next 25 years should match. projection: only this many of the largest militaries can fight a country
     *  without a shared border. motive: a grievance above this makes a distant country a quarrel for a great power. */
    interstate: { steady: 1.25, projection: 15, motive: 0.3 },
    /** An attacker does not talk before this many years. Assumption. */
    talks: 0.25,
    /** Duration: termination hazard α/(τ + t) per year (Lomax) times (1 + decisive·score²); fitted to UCDP medians
     *  and tails by the ensemble test. */
    duration: { civilAlpha: 0.95, civilTau: 2.5, interAlpha: 2.1, interTau: 1.0, decisive: 1,
      /** weary: chance a year to end that a war of ten years has on top (without it one in ten never ended); bled: the same per share
       *  of all men of 18-40 killed (assumptions) */
      weary: 0.02, bled: 1 },
    /** Battle deaths per year: lognormal; persistent part drawn per war plus a monthly AR(1) deviation (stationary sd
     *  ≈ 0.9). UCDP BRD 1990-2023, summed per country-year for internal conflicts: median 325, 90th percentile 3,034
     *  (total ln-sd ≈ 1.74); interstate conflict-years: median 138, 90th percentile 7,927 (ln-sd ≈ 3.2). */
    deaths: { civilMedian: 325, civilSd: 1.45, interMedian: 140, interSd: 3.0, lvlRho: 0.94, lvlSd: 0.3, sevYears: 12 },
    /** Fighting: score drift from the balance of strength (κ per year) plus noise; home advantage of defenders;
     *  strength = military capital × reach (1 / (1 + distance / reachKm)); governments' strength scales with legitimacy. */
    fight: { kappa: 0.3, noise: 0.5, home: 1.5, reachKm: 2000, rebelBase: 0.6, maxOccupation: 0.5, occSpeed: 0.1,
      /** men: weight of men of 18-40 against arms in fighting power; rout: how much faster an attacker far stronger wins (assumptions) */
      men: 0.3, rout: 10,
      /** Rebel-held territory (share of the population) when neither side is winning, in a war of 1,000+ deaths a
       *  year; × 2/(1 + e^(3·score)) with the rebels' fortunes, × √(deaths/1,000) below that. Only conflicts that
       *  have reached civil-war scale (1,000 deaths a year) hold territory. Display and history only: no effect on
       *  fighting yet. Assumption (RSF in Sudan, Myanmar's resistance ≈ ⅓). */
      rebelTerritory: 0.3,
      /** separatists (wars over territory) hold at most this share of the population, never the most populous province */
      maxSeparatist: 0.2,
      /** rebels' strength × (1 + this × share they hold): territory brings recruits and revenue (assumption) */
      rebelTerritoryStrength: 1.5 },
    /** Military aid in interstate wars: a non-belligerent m helps side s when trust(m, s) − trust(m, enemy) > min,
     *  with share × (difference − min) of its military capital (US aid to Ukraine ≈ 5% of US military spending in
     *  2022-23; magnitude assumption). Aid is shipped, so distance does not reduce it. */
    aid: { share: 0.03, min: 0.6 },
    /** Consequences per unit warLoad (≈ 3 for Ukraine 2023, ≈ 0.1 for a minor insurgency). capital, tfp: destroyed a year
     *  per unit the economy has not yet adapted to; it adapts within adaptYears. Real wars cost most at once (Ukraine −29%
     *  in 2022, then +5%, +3%, +2%; Sudan −29%, −14%, +3%; Yemen −28%, −9%, −5%). Over five years of steady war the loss
     *  is Collier's (1999) 2% a year. Civilians killed per battle death (assumption 0.3), unrest. */
    damage: { capital: 0.135, tfp: 0.027, adaptYears: 2, civiliansPerDeath: 0.3, unrest: 0.3,
      /** cap: battle deaths ≤ 1% of the population a year. */
      maxDeathShare: 0.01,
      /** rebel-held territory costs the state output (domestic cycle, per year per share held) and legitimacy */
      rebelOutput: 0.1, rebelLegitimacy: 0.2 },
    /** Mobilisation: in wars between states, military spending moves toward 4% of GDP plus up to 25% for the country
     *  fought over (Ukraine 2023 ≈ 37%, Russia ≈ 6%); a full civil war adds up to 8% (Sri Lanka spent 5-6% in its war,
     *  Angola 17% in 1999); it relaxes back to the peacetime level after (≈ 5 years). crisis: a crisis in which armies move
     *  costs 0.4% of GDP a year (India's mobilisation of 2001-02; order of magnitude). */
    mobilise: { crisis: 0.004, base: 0.04, home: 0.25, civil: 0.08, years: 1, demobYears: 5 },
    /** Allies: a defence-treaty partner joins the defender with probability join·(1 + trust)/2 × reach, halved for
     *  multilateral treaties. Leeds et al. (2000) find commitments honoured ≈ 75% of the time when formally invoked,
     *  but invocations are rare: since 1990 almost no UCDP interstate conflict had states joining as belligerents. */
    allies: { join: 0.2, attackerJoin: 0.05, multilateral: 0.3, grievance: 1.5,
      /** a great power that already stood behind the country attacked joins with probability backer·(1 + trust)/2 (the 75%) */
      backer: 0.75 },
    /** Outcome thresholds: a side wins outright when the score passes ±victory; otherwise a peace agreement with
     *  probability peace (civil; Kreutz 2010: of civil conflict terminations ≈ 16% victories, ≈ 18% peace
     *  agreements, ≈ 17% ceasefires, ≈ 46% low activity). */
    outcome: { victory: 0.75, peace: 0.35,
      /** overrun: a country occupied to this share is conquered. swallow: chance that a neighbour then annexes it whole instead of
       *  installing a government. Since 1945 about nine countries were overrun by another; three were annexed (South Vietnam, East
       *  Timor, Kuwait), and only South Vietnam for good (Fazal 2007 on the norm against conquest). */
      overrun: 0.85, swallow: 0.25,
      /** rebels who win a war over territory form their own state with this probability (otherwise self-rule);
       *  since 1990 a handful of states were born from conflict (Eritrea, East Timor, Kosovo, South Sudan), about one
       *  a decade (assumption). */
      secession: 0.4,
      /** a new state starts as a democracy with this probability, otherwise as an autocracy (assumption) */
      secessionDemocratic: 0.3 },
    /** Conflict-trap memory decays over ~10 years; rally-round-the-flag approval at the start of an interstate war. */
    memoryYears: 10, rally: 0.08,
    /** Nuclear use: only by a nuclear state whose own territory is substantially occupied or whose government is
     *  being overthrown by a foreign army; per month. Never observed since 1945, so tiny (assumption). */
    nuclear: { useMonthly: 0.005, occupied: 0.25, killShare: 0.02, capital: 0.25, tfp: 0.05, oilShock: 0.5, retaliate: 0.8 },
  },
};
export type Params = typeof DEFAULT_PARAMS;
