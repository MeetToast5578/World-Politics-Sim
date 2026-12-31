# WORLD — Technical Design

This document answers the eight questions of the initial assignment and records what Phase 1 actually implements.
Sections marked **[implemented]** describe running code; **[design]** describes planned work that does not exist yet.

---

## 0. Status at a glance

| Area | Status |
|---|---|
| Baseline world from public data (200 political entities, 242 map regions, 4,595 provinces) | implemented |
| Deterministic engine: seeded RNG streams, integer-day calendar, boundary scheduler | implemented |
| Save / load, rewind (by replay), branching timelines | implemented |
| Demography: single-year age × sex cohort-component model, Siler life tables, migration, demographic transition | implemented (Phase 2, see §3.1) |
| Economy: growth + diffusion, business cycles with world shock, trade network, oil price, inflation, sectors, public debt, default | implemented (Phase 2, see §3.2) |
| Backtest 2000→2025 with naive benchmarks, ensemble coverage, sensitivity analysis | implemented (`docs/BACKTEST.md`) |
| Calibration: growth parameters fitted on 2000→2010 and tested out of sample on 2010→2025; persistent growth regimes sized by an accuracy budget | first round implemented (`docs/CALIBRATION.md`) |
| Military capital stock (perpetual inventory of spending) | implemented; sets fighting strength (§3.6) |
| Chronicle/news events carrying their causal inputs | implemented |
| Observer UI: light, plain-language atlas of provinces with country names, animated news ripples, pulsing conflicts, marching front lines, occupied and rebel-held hatching; 35 map modes (8 featured), history bar with rewind, tabbed country view, world summary, news with explanations | implemented |
| Religion: 31 denominations/sects per country, secularisation, fractionalisation and polarisation | implemented (Phase 3, see §3.3) |
| Domestic politics: democracy index and regime, approval, legitimacy, unrest, elections, coups, uprisings, regime change; parties (eight families, real ruling party at the start), coalitions, military and council rule | implemented (Phase 3, see §3.4); business, regional and religious elites as separate actors still design |
| Diplomacy: relations (trust, grievance, threat), defence treaties, sanctions, crises, friend-shoring, "why" inspector; international organisations (EU, AU, ECOWAS, ASEAN, Mercosur, OPEC, OECD, BRICS, SCO) with accession, exit, suspension | implemented (Phase 3b-c, see §3.5) |
| Armed conflict: civil and interstate wars, fighting, casualties, refugees, war damage, allies, military aid, nuclear deterrence, endings, territorial change by province, rebel-held territory, new states from secession | implemented (Phase 4, see §3.6) |
| Education and learning: adults' schooling by cohort replacement, children's expected years, harmonised test scores; human capital in production; effects on fertility and civil-war risk | implemented (see §3.9) |
| Ethnic groups (Ethnic Power Relations): 745 politically relevant groups with size, access to power and homeland provinces; exclusion raises civil-war risk, separatist wars start in homelands, groups gain and lose power, move with secession | implemented (see §3.10) |
| Leaders: the real leader of every country at the start (Wikidata), simulated successors after every change of government, party handovers, death and ill health in office, succession crises in autocracies; checked against Archigos | implemented (see §3.11); elites as separate actors still planned |
| Inequality and poverty: Gini from World Bank surveys, share under $3 a day from a lognormal income distribution that moves with growth and inequality; poverty raises unrest | implemented (see §3.12) |
| Banking crises: onsets driven by recessions, inflation, contagion through trade and a global financial cycle; lasting output loss and bank-rescue costs; checked against Laeven & Valencia | implemented (see §3.13) |
| Map colours from each country's flag, neighbours kept distinct | implemented |
| The planet: warming, El Niño, harvests, food trade and prices, hunger, earthquakes, storms, floods, epidemics, eruptions, sea level | implemented (see §3.7) |
| How states end: failure, union, emptying, conquest | implemented (see §3.16) |
| Migration with reasons to leave and to go; ageing that costs money and growth; uncertain fertility and invention | implemented (see §3.1, §3.2) |
| Governing a country from the app | implemented (see §3.14) |
| Technology by domain, culture/ideology | design only (Phase 5); full order of remaining work in `docs/REALISM_PLAN.md` |

Regime, democracy, approval, legitimacy, unrest, religion, relations, alliances and sanctions now evolve in the
simulation, and so do armed conflicts (starting from the 36 under way at the end of 2025). The constitutional form (Wikidata) and WGI governance scores remain static
baseline data, and the UI labels them as such. Governing-party orientation has no open data source and is drawn at the
start; the UI marks it "drawn".

---

## 1. Subsystems and dependencies

```
               ┌──────────── Geography (static + region ownership) ────────────┐
               │                                                               │
 Environment ──┼─▶ Demography ──▶ Economy ──▶ Public finance ──▶ Military capacity
  (Phase 5)    │      ▲  │           │  ▲            │                   │
               │      │  ▼           ▼  │            ▼                   ▼
               │   Society/Ideology ◀─ Domestic politics (actors, institutions) ──▶ Diplomacy ◀──▶ Conflict
               │      (Phase 5)            (Phase 3)          │                     (Phase 3)       (Phase 4)
               │                                              ▼                          │
               └──────────────── Technology diffusion ◀───────┴──────── Trade network ◀──┘
                                       (Phase 5)                          (Phase 5)
 Chronicle observes everything and writes events; it never changes state.
```

| Subsystem | Reads | Writes | Cadence |
|---|---|---|---|
| Demography [implemented] | cohorts, vital-rate targets, GDP per capita (transition), migration rates | cohorts, TFR, e0, u5, Siler parameters | yearly |
| Economy [implemented] | working-age pop, K, A, institutions (WGI), trade network, oil price, RNG | GDP, K, A, cycle, output gap, unemployment, inflation | quarterly (+ yearly structure) |
| World commodity market [implemented, minimal] | RNG | oil price | quarterly |
| Trade network [implemented] | baseline geography and GDP | partner sets and fit factors (derived cache) | built once |
| Public finance [implemented, inside economy] | GDP, debt, taxes, civil and military spending | debt, civil spending, demand and growth effects, default events | quarterly |
| Military capacity [implemented, minimal] | GDP, military spending share | military capital | quarterly |
| Chronicle [implemented] | everything | events, milestone memo | quarterly + yearly |
| Domestic politics [design] | economy, demography, institutions, events | government, policy levers, legitimacy, unrest | weekly / event-driven |
| Diplomacy [design] | relation graph, politics, military balance, trade | treaties, relation dimensions, sanctions | weekly / event-driven |
| Conflict [design] | military capacity, geography, politics | front lines, region ownership, casualties, damage | daily while active |
| Technology [design] | R&D, education, trade links | knowledge stocks, TFP frontier shifts | yearly |
| Environment [design] | climate scenario, geography, RNG | disaster shocks, yields, habitability | monthly / event |
| Society/ideology [design] | income, inequality, education, media, events | attitude distributions, movements | yearly |

**Rule that prevents feedback inconsistencies:** each subsystem owns the variables it writes; within one calendar
boundary, systems run in a fixed order and each reads the state as left by the systems before it (Gauss-Seidel
ordering). No system writes another system's variables. Policy levers (tax rates, spending shares, conscription) will be
written by politics and read by the economy/military on their next run.

---

## 2. State variables and data structures

### 2.1 Implemented

`WorldState` (src/engine/state.ts) holds **all** mutable state; save, hash and replay are complete by construction.

* **Per-country variables** — struct-of-arrays: one `Float64Array(n)` per field (`FIELDS`, ~80 fields). Country index is
  stable for a world's lifetime. Cache-friendly loops, trivially serialisable, maps 1:1 to a future Rust/WASM core.
* **Cohorts** — one `Float64Array(n × 2 × 101)`: persons by country, sex, single age 0..99 and 100+.
* **World variables** — `g` (oil price log deviation and its last change).
* **Trade network** — partner lists and fit factors; derived from the baseline only, so it is a cache rebuilt
  identically on load and replay rather than saved state.
* **Region ownership** — `regionOwner: Int16Array` (region → country). Territory is stored per region, not per country,
  so annexation, secession and unification become edits of this array plus creation/retirement of country slots.
* **RNG state** — one 128-bit xoshiro128\*\* state per named stream (`economy` now; `politics`, `conflict`… later).
  Streams are derived from (world seed, stream name), so adding draws to one system never perturbs another.
* **Branches** — list of (day, seed) reseed points; replay honours them.
* **Events** — append-only array of `{d, k, c, o?, v?, x?}`; `x` stores the numerical inputs that produced the event.
* **History** — yearly Float32-rounded series for 8 indicators × countries (charts, statistics, backtesting).
* **Static baseline** (public/data/baseline.json) — per country: every input as `{v, y, s}` (value, reference year,
  source id), government form with classification basis, geography (area, coastline, landlocked, neighbours).

### 2.2 Planned additions [design]

| Structure | Representation | Why |
|---|---|---|
| Relations | sparse adjacency: per pair with nonzero interaction, a small `Float32Array` of dimensions (trust, threat, trade dependence, ideological distance, grievance, alliance flags) | ~200² pairs but typically <15% matter; stored as CSR / hash map keyed `i*N+j` |
| Political actors | per country 3–8 actors (executive, legislature blocs, military, business, regional elites, opposition movement) in SoA tables: power, preferences (vector over policy dims), beliefs, risk tolerance, memory | bounded, inspectable, cheap |
| Treaties & organizations | entity tables with member lists, obligations, budgets | membership drives behaviour, not a scalar |
| Conflicts | implemented: entity per war (`WorldState.wars`): kind, sides, territory fought over, goal, score, occupied share, battle-death level and cumulative deaths; per country warLoad and conflict memory. Planned: front as contested provinces with control fractions | monthly while active |
| Beliefs | per actor estimates of others' capability/intent with noise and update lag | imperfect information |
| Provinces | implemented: Natural Earth admin-1 (4,595), owner per province in `WorldState.provinceOwner`; the map draws provinces | territory changes by province |

---

## 3. Mathematical and decision models

### 3.1 Demography [implemented, Phase 2]

Cohort-component projection, yearly on 1 January, single years of age 0..99 and 100+, by sex:

```
mortality   Siler hazard μ(x) = a1·e^(−1.5x) + c + a2·e^(0.09x),   c = 0.02·a1 + 0.0002
            a1, a2 solved per country and sex (Newton in log space) so the life table reproduces WDI under-5
            mortality and life expectancy; q(x) = 1 − exp(−∫ μ over [x, x+1))
ageing      P(x+1, t+1) = P(x, t)·(1 − q(x)),  open group 100+ accumulates
births      B = κ_f · TFR · Σ g(x) F(x),  g = discretised normal schedule (mean = the country's mean age of
            childbearing, UN WPP 2024, relaxing toward its income curve; sd 6) over ages 15-49
            κ_f calibrated so baseline births equal the WDI crude birth rate; sex ratio at birth from WDI
newborns    P(0) = B_sex · (1 − 0.8·q(0))
migration   leavers = people × usual(income) × e^(unrest, hunger, lost jobs, rising sea, emptying), highest at middle incomes
            (Clemens 2014); they go where size, income, a shortage of workers, few troubles, distance and a common border
            pull them, less where many came fast. Each country's own residual reproduces its observed net migration at
            the start and fades over 20 years. World population is conserved (tested). `systems/migration.ts`
crises      hunger, epidemics and disasters kill (mostly small children and the old) and lower births that year
transition  TFR, e0 and under-5 mortality (each sex) relax with τ = 15 y toward income curves (binned medians across
            countries vs. log PPP GDP per capita) plus a country residual decaying with τ = 40 y
            TFR curve drifts at the rate estimated from the decade before the baseline (fading, τ = 20 y)
            after TFR first falls below 2.0 the target blends toward a long-run level of 1.6 on average (τ = 30 y), drawn for
            every country and drifting: nobody knows whether fertility settles near 1.8 or 1.2, so worlds differ
            e0 targets rise 0.1 year a year at every income (mortality progress), capped at 97 (women) and 94 (men)
```

Initial single-year ages come from WDI 5-year groups (uniform within each group; the 80+ group is spread by
life-table survivorship).

**Drift estimation.** For each country, the 10-year change in TFR (or e0, u5) not explained by its income growth
along the curve is computed; the median per income tercile is the drift. For TFR the estimate is consistent in sign
across 1990-2000 and 2013-2023 (−0.6 to −1.5 %/yr), and it is applied. For life expectancy and child mortality it
changes sign between the two windows (AIDS in the 1990s, COVID in 2020-22), so the measured mortality drift is **not**
applied. Instead life expectancy gains a fixed 0.1 year a year at every income level (Oeppen & Vaupel 2002; the pace
the UN's medium variant implies to 2100). This cut the backtest's life-expectancy error from 4.3 to 3.3 years.

**Long run against the UN** (`npm run un`, `docs/UN_COMPARISON.md`): 9.5 billion people in 2050 and 9.75 billion in 2100
against the UN's 9.7 and 10.2. Per country the median gap is 4% in 2050 and 21% in 2100; fertility is lower than the UN's
by 0.17-0.26 children per woman, as measured declines have been faster than its forecasts.

**Does an empty country die?** Yes, since December 2026. Fewer workers per pensioner cost taxes, growth and votes;
empty houses and factories decay; people leave a country that empties faster; and a country that has become small joins
a neighbour or is taken in (§3.16). With no births at all, Bulgaria is gone after about 125 years in the model.
South Korea is still there after 150 years with 8 million people, because immigrants replace part of them. Shrinking alone never
kills quickly, and that is realistic: no modern state has ended by low births yet, so the pace is an assumption.

**Limitations:** mortality progress is one rate for all (a health-technology model would make it endogenous); the
fertility schedule has one shape (normal, sd 6), only its mean differs between countries; migrants have no skills or quotas of their own; income curves are cross-sectional correlations.

### 3.2 Economy, trade, prices and public finance [implemented, Phase 2]

Quarterly, values in constant base-year USD (annualised flows):

```
L   = P(15-64) · participation · (1 − u)
Y   = A · K^α · L^(1−α) · e^gap                       α = 0.35
K'  = K + (s·Y − δK)·Δt                               δ = 0.05, K₀ = 3·Y₀
s   = s_struct + 1.0·gap                              s_struct relaxes yearly to the investment income curve
ln A' = ln A + [g + λ·θ·max(0, ω(ln A_F − ln A) + (1−ω)(ln Ā_imports − ln A)) + regime]·Δt
        λ = 4.5%, θ = logistic(1.0·WGI effectiveness), ω = 0.5; all A at equal prices (PPP), else poor countries look several
        times further behind than they are; ln A_F = the most productive 5% of the world's workers; who leads them falls back
g     = 1.1% · (researchers / researchers at the start) · e^(−1.5·(ln A_F − ln A_F,0) + wave), at most 4%: ideas come from people and
        get harder to find (Bloom et al. 2020); the wave (25 years, s.d. 0.5) makes golden and lean ages of invention
WGI   moves over 25 years toward what is usual at a country's income; war and unrest wear it down
ageing: more pensions and care, half of it paid by smaller pensions and longer work (both cost votes), slower growth as the
        workforce ages (Maestas, Mullen & Powell 2023); 70% of the capital per worker that vanishes is abandoned
land    more farmers on the same fields each produce less: ln A −0.2 × share of farming per ln of people
u_c' = ρ u_c + σ_c(√w ε_world + √(1−w) ε_c)            domestic cycle; ρ = 0.8, w = 0.25, σ_c = growth volatility
        that foreign demand, oil, crises and politics do not already explain; half of a country's past distance from the
        usual volatility carries over (slope 0.53 between 1980-2000 and 2001-2019, World Bank)
        ε is lopsided: small gains, rare deep falls (Tukey's h = 0.4 on the negative half, cut at −8)
D_j  = ln A_j + gap_j − expected_j                      expected grows as usual and follows a jump over 5 years
gap  = u_c + 1.5·Σ_j (X_cj / Y_c) D_j / (1 + X_c / Y_c) + 0.5·oilExp_c·ln(P_oil)     last quarter's D: round by round
ln P_oil' = AR(1) with ρ = 0.95 and s.d. 0.10, + 2·(world D)    oilExp = hydrocarbon rents − 0.06 × energy-import share
g_A  += 0.1·(foreign-demand part of the gap)               part of lost export markets is never made up
unemployment u = clamp(u* − 0.4·100·gap, 0.5, 60)      Okun
π_q  = π_e + 0.25·100·gap + 0.06·400·Δln P_oil          Phillips curve + energy pass-through (annual %)
π_e' = π_e + Δt[θ(3 − π_e) + (1−θ)(π_q − π_e)]           credibility θ anchors expectations to a 3% target
Debt' = Debt·e^(−(π_q − π_e)Δt/100) + [(G_civil + G_military − T) + r·Debt]·Δt      surprise inflation erodes real debt
r = 0.8% + 2%·max(0, d − max(0.6, d_ref)),  default if r·Debt/T > 0.02 + 0.30 θ, then 4 years without new loans
budgets: see "Yearly budgets" below; + 1.35% of GDP of debt a year outside the budget; in a slump G_civil weighs more
gap  += m·Δ(G_civil + G_military) − 0.25·ΔT             Δ = share of GDP above what the country is used to (2-year memory);
        m = effectiveness × (1 − imports/GDP); × 0.6-1.6 from boom to slump
g_A  += 0.057·(G_civil − G_civil,ref) − 0.057·(T − T_ref)   ref follows over 15 years: growth settles at a new level
yearly: agriculture / industry shares relax to income curves; trade openness recomputed
```

**Trade network.** Bilateral exports X_ij = a_i b_j Y_i Y_j / Y_W · τ_ij over each country's 20 largest observed
partners (symmetrised). τ_ij is the pair's observed intensity (X_ij + X_ji)/(Y_i Y_j) from IMF bilateral goods trade
(IMTS) at the reference year; pairs and countries without data (8 small entities) use the gravity factor
D_ij^(−1) · e^(0.6·contiguity) scaled to the same units by the median ratio over observed pairs. A new state inherits
its parent's partner intensities. a, b are fitted by iterative proportional fitting so every country's exports and
imports match its observed trade/GDP ratio. Out of sample (`npm run trade`: start 2010, compare 2025) 67% of each
country's actual top-5 partners are in the model's top 5, against 43% with the gravity estimate used before. Dividing by world GDP (structural gravity) keeps shares stable under uniform
growth. The first version omitted this, and over two centuries export shares grew with world GDP until spillovers
blew up; the 300-year NaN test now guards this.

A is calibrated so baseline Y equals WDI GDP; A_F is the highest A among countries with ≥ 2 m workers. Every
parameter, with its source or the word "assumption", is in `src/engine/params.ts`.

**Limitations:** one good; no exchange rates (PPP ratio frozen) or monetary policy rates; resource rents are a fixed
share of GDP (no reserves or depletion).

**The levers.** `rev0` (the tax take the government aims for), `milex0` (the peacetime army budget) and `pb0` (the balance
it aims for) are what a government decides; civil spending follows, because every dollar has to come from somewhere.
Measured with the same seeds and one decision changed (medians of 7 worlds): taxes +10 points of GDP in the USA cut
output 3% in the first quarter and debt by 33 points of GDP in five years, and are then spent or partly given back; an army
three times as large costs the USA 21 points of extra debt and 3.5 points of civil spending after five years and 3% of
output after ten.
Each size and its source is in `params.fiscal`. Not yet split into health, schools and roads, and lower civil spending
does not yet shorten lives or schooling directly.

**Yearly budgets** (`systems/budget.ts`). Until December 2026 every country kept the balance of its first year for ever: from
2000, US debt fell to 13% of GDP by 2025. Budgets now follow what 151 countries did since 1990 (IMF, *Public Finances in
Modern History*):

* The balance before interest drifts to a common norm, −1.3% of GDP + 2% of debt, and closes 28% of the difference a year
  (measured 27%); 15% of a country's own difference stays. A third of a correction comes from taxes, two thirds from spending.
* Every year brings surprises, larger where growth is unsteady and oil and gas pay the bills.
* Debt also grows outside the budget (bailouts, weaker currencies, public companies), by 1.35% of GDP a year.
* A government that defaults gets no new loans for four years and has to balance its books. Effective governments carry
  far more debt before they default.
* The army budget follows the chance of armed clashes, which the crisis model of section 3.5 gives for every country: 3%
  more for every point of risk (Nordhaus, Oneal & Russett 2012). Across countries that risk explains army budgets with a
  weight of 4.3, 4.7 and 3.1 at the three starts. The rest is habit, which fades by 2% a year.

| | Model | Real |
|---|---|---|
| balance now against 1 / 5 / 10 years ago (slope), 2000-25 | 0.77 / 0.28 / 0.05 | 0.72 / 0.37 / 0.19 |
| change of debt over 10 years, lowest 10% / highest 10% (points of GDP) | −32 / +37 | −32 / +41 |
| typical error of debt 2000-25 (24 worlds; before: 33) | 23 | 0; if nothing changed: 25 |
| army budgets now against 1 / 5 / 10 / 20 years ago (slope, log) | 0.98 / 0.88 / 0.78 / 0.64 | 0.97 / 0.89 / 0.83 / 0.68 |
| typical error of army budgets 2000-25 (log, 16 worlds) | 0.36 | 0; if nothing changed: 0.40 |
| debt in 2031: USA, Japan, China, Germany, UK, France, India, Italy (% of GDP) | 149, 194, 114, 70, 108, 125, 82, 134 | IMF forecast: 145, 189, 122, 76, 100, 124, 75, 136 |

Not in it: elections and coalitions do not yet change the balance a government aims for, and armies react to risk only
through this model's crises, so Poland's doubling after 2022 does not happen.

### 3.3 Religion [implemented, Phase 3]

Each country holds population shares over the World Religion Project's 31 categories: Catholic, Protestant, Orthodox,
Anglican, other Christian; Sunni, Shia, Ibadi, Alawite, Ahmadiyya, Nation of Islam, other Muslim; Orthodox,
Conservative, Reform and other Jewish; Mahayana, Theravada, other Buddhist; Hindu, Sikh, Jain, Shinto, Taoist,
Confucian, Baha'i, Zoroastrian, syncretic, animist/folk, other, non-religious. Yearly:

```
secularisation   ds/dt = r·s·(1 − s/K)   s = non-religious share; r, K fitted by least squares on within-country WRP
                 changes over the 15 years before the WRP year (2023 baseline: 1995→2010, r = 0.030, K = 0.29;
                 2000 baseline: 1985→2000, r = 0.029, K = 0.20). Countries already above K are not pushed down.
                 Religious groups lose proportionally, so each country's denominational mix is preserved.
indices          fractionalisation F = 1 − Σ s²;  polarisation RQ = 4 Σ s²(1 − s) (Montalvo & Reynal-Querol 2005)
```

Population change carries the composition: world shares shift as countries grow at different rates (Islam reaches
parity with Christianity around 2100 in seed 1, the direction Pew's projections also show). Religion enters politics
through polarisation, which raises unrest and uprising risk (§3.4). It is a structural property; the model gives no
religion its own behaviour.

**Limitations:** WRP ends in 2010 (simulated forward from there), and its quality varies by country (reliability is
shown in the UI). Within-country fertility and migration do not differ by religion, and conversion only happens into
and out of non-religion. State religion policy and post-communist religious revival are not modelled. An earlier
version used an income cross-section instead of the panel fit and made the world *less* secular over time, which is
why the panel fit is used.

### 3.4 Domestic politics [implemented at aggregate level, Phase 3]

Quarterly, per country (`systems/politics.ts`; every weight is in `params.ts` with its source or "assumption"):

```
approval   → 0.5 + 1.5·(growth surprise) − 0.01·Δmisery − 0.015·max(0, years in office − 2) + noise    (economic voting)
legitimacy → baseline (WGI political stability) + 0.6·(remembered approval − 0.5) + 0.3·Δdemocracy
unrest     → logit⁻¹( logit(baseline) + 0.06·Δmisery + 3·(0.5 − approval) + 3·Δlegitimacy loss
                      + 4·Δreligious polarisation + 8·Δyouth share )                    each relative to the baseline
elections  every 4 years in electoral regimes; incumbent survives with p = logistic(6(approval − ½) + 4(1 − demo) − 0.3·terms)
coups      h = 0.35·logistic(3(1 − demo) + 2·unrest + 0.5·coup memory + 0.8·recession − 2·legitimacy − 0.8·ln(income/10k) + c)
           c solved at t0 so the world total is 3 attempts / year; success ≈ 50%; a success brings military rule,
           democracy × 0.6 and an output loss
uprisings  while unrest > 0.5: h ∝ (unrest − 0.5)·(1.5 − legitimacy)·e^(1.5(polarisation − 0.5)); outcome is a
           democratic revolution, an authoritarian overthrow or (in democracies) the fall of the government
democracy  drift toward partners' average (diffusion), a world tide that all countries share (it comes and goes: half is left
           after 4-5 years), noise, fat-tailed episodes (18%/yr, sd 0.08) that push away from whatever regime has lost its
           legitimacy, erosion by popular incumbents in weak electoral regimes (aggrandisement), and a recovery of 60% of what
           a government took when it loses (U-turns). Above an index of 0.6 all of this moves a country less and less
elections  the real calendar at the start (last date, term and next date per country, `scripts/data/elections.json`), then
           every term; put off while a foreign army fights a large war in the country (Ukraine since 2024); a country
           without a known date draws one
regime     categories from the democracy index with hysteresis (democratise > 0.50, autocratise < 0.46)
policy     governing orientation moves revenue/GDP ±10% of its baseline; unrest above baseline costs output
```

**Calibration against base rates** (2024-2046, 8 seeds; V-Dem figures computed in the data build):

| Quantity | Simulated | Observed |
|---|---|---|
| coup attempts per year, world | ≈ 2.5 (2.4 in the 2000-2023 backtest) | ≈ 3 (Powell & Thyne, order of magnitude since 2000) |
| democracy/autocracy crossings per country-year | 0.015 | 0.0195 with the same index rule on V-Dem 2001-2023 (0.025 with RoW's extra criteria) |
| democratisations vs autocratisations | 1.1 vs 1.2 per year | 55 vs 49 over 2001-2023 |
| incumbent defeat in elections in democracies | 34% | no single comparable figure; order of magnitude of incumbent-party turnover |
| democracy index 2025 (backtest) | error 0.08, bias +0.04, 72% inside the 10-90% band | persistence forecast error 0.07 |
| s.d. of ten-year changes, by index now: under 0.4 / 0.4-0.6 / 0.6-0.8 / above 0.85 | 0.11-0.15 / 0.11 / 0.09 / 0.04 | 0.13 / 0.12 / 0.10-0.12 / 0.05 (V-Dem 1950-2025) |

Until December 2026 the world drifted one way: after 200 years 80-90% of all countries were democracies, in every world. Three
causes, found by adding up what each term did: a lost election gave back more than the government had taken; schooling pushed
every country up for ever, although V-Dem shows no such effect inside countries since 1995; and lost legitimacy always moved
democracies down and nobody up. Now the share of democracies has no fixed destination: after 200 years it was 33% in one world and
79% in another. Which way the tide turns is luck here; what turns it in reality (great powers, slumps, the internet) is not modelled.
The model still does **not** beat simple persistence over 25 years. Its remaining bias, +0.04, is about the retreat of
democracy since 2010, which it cannot know from 2000. The coup hazard saturates because an exponential version produced runaway coup traps (the
Central African Republic had 117 coups in 50 simulated years); coups now concentrate where they occur in reality
(Sahel, Central Africa) and become rarer as countries grow richer.

**Parties and governments** (`systems/parties.ts`). The party of the head of government (head of state in
presidential systems) at the end of the reference year comes from Wikidata (office holder and party membership valid
on 31 December, political alignment P1387; 116 countries for 2023, 72 for 2000); its alignment sets the government's
left-right orientation and its party family. All other parties are **simulated**, eight families with left-right
positions (Left −0.8, Social Democrats −0.45, Greens −0.35, Liberals 0.05, Centre-Right 0.3, Conservatives 0.55,
Nationalists 0.85, a religious party 0.6 named after the dominant religion); no open dataset covers party systems
worldwide (ParlGov: ~40 countries), and the interface says so.
```
start      vote shares from income (social democrats, liberals, greens), religiosity (conservatives, the religious
           party), polarisation and poverty (nationalists, left), + 0.18 for the governing family (0.35 in electoral
           and closed autocracies), × lognormal(0.25)
election   the calibrated model above decides whether the government survives; then governing families × e^0.05 (won)
           or × e^−0.4 (lost); nationalists × e^(0.04·Δhardship + 1.0·Δpolarisation + 0.6·Δunrest), left × e^(0.02·Δhardship),
           greens × e^(0.5·(income − 0.8)); noise sd 0.12. Seats: proportional with a 5% threshold (parliamentary,
           semi-presidential, constitutional monarchy) or the cube law (others). Government: the incumbent family (if
           it won) or the largest opposition family, plus the nearest families until a majority (at most four
           parties); orientation = seat-weighted position, which drives fiscal policy as before.
takeover   coups install military rule, overthrows and autocratic rebel victories a ruling council: no party governs
           until elections return
```
The real party's name is shown while it governs; it loses it at its first defeat. **Still design:** business, regional
and religious elites as separate veto players with their own preferences.

### 3.5 Diplomacy [implemented, Phase 3b]

Relations live on a sparse set of ~5,000 country pairs: trading partners, land neighbours, treaty co-members,
sanction pairs, pairs with a conflict history and all pairs among the 12 largest military powers. Yearly
(`systems/diplomacy.ts`, weights in `params.ts`):

```
trust      → tanh(0.9 − 0.35·|UN-voting gap| − 0.5·|democracy gap| + 0.5·ln(1 + 10·trade dependence of the less dependent)
                  + 0.8·[same defence treaty] + 0.4·(religious similarity − ½) − 0.5·grievance − 0.6·sanctions)
             relaxes over ~5 years; initial trust is the same formula at baseline
grievance  initial: conflict history (COW MIDs to 2014, UCDP interstate conflicts 2015-2023), each dispute-year
           weighted by hostility and decayed with a 15-year memory; adds from crises and sanctions; decays, but never
           below 1.5 × claim
claim      weight of a dispute no settlement has ended, from a list of the 64 open ones (1 a claim to the whole country,
           0.5 contested, 0.25 dormant); annexed land and breakaway states add new ones (0.5); settled with yearly
           probability 0.02 · (1 + trust) · (1 − claim), so a claim to a whole country never ends in a compromise
threat     i's view of j = proximity × j's share of their combined military capital × (1 − trust)/2
UN voting  position moves with democratic change (cross-sectional slope 2.05, R² 0.50)
trade      bilateral flows × (1 − 0.6·sanction intensity) × e^(0.3·Δtrust)   ("friend-shoring")
```

Decisions are saturating hazards whose constants are solved at t0 to a base rate. Each records its inputs, and the
country panel shows the decomposition of every relationship's trust (the "why did X do Y" inspector).

| Decision | Drivers | Base rate | Simulated (2024-46) |
|---|---|---|---|
| Diplomatic crisis | neighbours, or a great power with a quarrel or a promise to defend; open dispute, distrust, unrest, no democracy; a protector stands behind one side in 27% (see below) | 3.75/yr (ICB 14, 1990-2021) | ≈ 3.5/yr |
| Sanctions | need a trigger (coup, democratic crackdown, threat to the sender, serious conflict history); larger sender, distrust, allies already sanctioning (coalitions); deterred by trade at stake | 20 directed/yr (assumption, GSDB inaccessible) | ≈ 18/yr imposed, 16 lifted |
| UN sanctions | country-level status; lifted collectively, faster after democratisation | — | — |
| Join a treaty | open to the applicant by the treaty's own rules (NATO: European states; ECOWAS, African Union and EU pacts: members of that organisation), no foreign army on its soil; trust in members, protection against the main threat, proximity; no member may distrust it (unanimity) | 4% a year per country that may join (NATO 2000-18: 10 of 19; African Union pact 2005-18: 21 of 55) | ≈ 0.5/yr |
| Leave a treaty | only members that distrust their partners; protection keeps them | 1.8/yr | ≈ 0 |
| New bilateral pact | trust, shared threat, proximity | 0.39/yr | ≈ 0.1/yr |

**Great-power crises.** Distance alone used to rule out any crisis between the USA, China and Taiwan. Now a great power
(12 largest militaries) can clash anywhere it has a quarrel, has promised to defend a country the other side has a dispute
with (USA-China over Taiwan), or arms a country the other side is fighting (USA-Russia over Ukraine). The weights are a
Poisson fit of the 128 crises that the 2000 and 2010 starts see up to 2021 (79 + 49, years overlap). Fitted on 2001-10
alone, the 40 pairs called riskiest have 65% of the crises of 2011-21; with the drivers used before, 35%. Crises per year in 24 worlds × 25
years, against ICB 1990-2021 (counting those in which one of the two stands behind another country):

| Pair | Model | ICB | Pair | Model | ICB |
|---|---|---|---|---|---|
| China-Taiwan | 0.07 | 0.09 | N. Korea-S. Korea | 0.22 | 0.28 |
| USA-China | 0.07 | 0.03 | USA-N. Korea | 0.19 | 0.19 |
| USA-Russia | 0.01 | 0.13 | India-Pakistan | 0.16 | 0.28 |
| USA-Iran | 0.03 | 0.13 | Iran-Israel | 0.12 | 0.13 |

USA-Russia and USA-Iran still have far too few. The dispute list was written with hindsight, so its weight in the fit is
probably somewhat too high.

**What governments make of a crisis** (`systems/crises.ts`). The yearly draw only decides that two countries will have a
crisis and in which month. From then on it stands at one of three levels (threats, armies on the move, clashes) and both
governments choose every month: *escalate* one level (from clashes, that is war), *talk*, *give in* or *hold firm*. When
both talk they settle; when one gives in the other wins; when neither moves the crisis may fade away. The four choices
are a softmax:

```
escalate   c + steps[level] + 0.72 [contiguous] + 0.82 ln(1 + grievance) + 1.59 max unrest − 1.05 claim
             − 0.26 nuclear sides, split between the two by who started their past clashes (2.8) and ln(strength) (0.19).
             Clashes and war need a common border or one of the 15 largest militaries, and nobody starts a second war
give in    −3.28 − 1.2 (2 · own share of the combined strength − 1) − 0.86 claim − 0.49 nuclear sides − 0.4 democracy
talk −0.9, hold 0; fading away: 7.3% a month in which nobody moves
```

The weights are a maximum-likelihood fit of exactly this month-by-month model to the 201 pairs of countries in ICB's crises
since 1990: how violent each became, how it ended and how long it took. Power and democracy come from the outcomes of
individual governments, who escalates first from COW MID. c is solved at t0 so that as many crises become wars as UCDP
counts new wars between states (0.82 a year × 1.6, because the start is tenser than what follows). A great power that has
promised to defend one side stands behind it in 27% of crises: its army counts in the balance, its nuclear weapons
restrain both, and it may join the war. A crisis costs trust and leaves a grievance, half of which a settlement removes;
moving armies costs 0.4% of GDP a year; winning or giving in moves approval by 4 points. Every step stores the balance of
strength, the unrest and the chance the government gave it, which is what the news shows as the reason.

| 24 worlds × 25 years | Model | ICB 1990-2021 |
|---|---|---|
| crises a year | 3.6 | 3.75 |
| no violence / clashes / war | 45 / 31 / 24% | 37 / 35 / 28% (serious clashes or war; by UCDP's threshold 22%) |
| ends without war: one side wins / settled / fades | 15 / 46 / 39% | 20 / 44 / 36% |
| the stronger side wins, when one does | 83% | clearly stronger: almost always |
| length in days, q25/q50/q75/q90 | 61/121/213/335 | 20/87/219/412 |
| wars in 600 years: China-Taiwan, Iran-Israel, Iran-Iraq, N.-S. Korea | 4, 2, 11, 25 | |

What it still gets wrong: crises move once a month, so none lasts a few days; and the two Koreas go to war about once
in 24 years, more often than since 1990.

**Findings and limits.** The 2001-2018 alliance base rates include post-Cold-War enlargement waves and post-Soviet
realignments. Today's data offer few candidates that meet the conditions, so the calibrated hazards cannot reach those
rates. That is reported, not forced. UN voting is the only observed alignment measure; it makes the US look distant
from most of the Global South (hence a low weight) and misses strategic partnerships (US–Saudi Arabia comes out cool,
Saudi Arabia–Iran warm). Without wars (Phase 4), grievances decay and the world drifts friendlier: mean trust rises
from 0.46 to 0.59 in 150 years and the sanctions stock falls from ~200 to ~50 directed pairs. Early versions showed
why the trigger and size rules exist: rich states sanctioned random small countries, and Malawi "lifted its
sanctions" on North Korea when UN sanctions were modelled as 199 bilateral ones.

**International organisations** (`systems/organisations.ts`, Phase 3c). Membership at the reference year is curated
from the organisations' membership pages, with joining (and leaving) years so the 2000 baseline is right too: EU
(27 in 2025), African Union (55; 7 suspended after coups), ECOWAS (12; 2 suspended), ASEAN (11), Mercosur (Venezuela
suspended), OPEC, OECD, BRICS (10), SCO (10). Status per country and organisation: none, member, suspended, former.
```
effects    relative to the start: trust + w per organisation two countries newly share (EU 0.3, BRICS 0.2, others
           0.1-0.15; a trust driver shown in the inspector), trade × e^w between members of a trade bloc (EU 0.5,
           Mercosur 0.3, ASEAN 0.2, ECOWAS 0.15) — so joining or leaving moves trust and trade, and the start is reproduced
suspend    AU and ECOWAS after a coup, an overthrow or an autocratic rebel victory in the past year; EU, Mercosur and
           OECD when democracy falls below half their threshold; readmission 50%/yr once elections are back; suspended
           ECOWAS members walk out at 25%/yr (Mali, Burkina Faso, Niger announced it in January 2024)
join       yearly hazard for eligible countries, at most one accession per organisation a year (the AU admits all):
           EU (European, democracy > 0.65, income $15k to 1.2 × the members' median, trust > 0.3, 1M+ people),
           OECD (democracy > 0.6, income > $25k, 1M+), ASEAN (Southeast Asia), Mercosur (South America), ECOWAS (West
           Africa, elections), AU (African and not unrecognised), OPEC (oil-income weight > 0.08), BRICS (30M+ people,
           close to China, not close to the US, not OECD), SCO (Asian, close to China and Russia); BRICS, SCO and ASEAN
           admit only fully recognised states; former members rejoin at a tenth of the rate
leave      0.1%/yr × e^(2.5·(0.3 − mean trust in the members)); OPEC members whose oil income fades
```
In 4 × 30 simulated years: EU accessions ≈ 0.07/yr (Moldova, North Macedonia, Albania, Kosovo), OECD ≈ 0.18/yr
(Romania, Croatia, Bulgaria, Argentina, Indonesia, Peru: the current applicants), BRICS ≈ 0.3/yr (Saudi Arabia,
Egypt, Iran, Algeria, Indonesia...), the Sahel juntas leave ECOWAS. Rates are assumptions of the observed order.

### 3.6 Armed conflict [implemented, Phase 4]

Unit: an armed conflict in UCDP's sense (organised violence with at least 25 battle deaths a year), either **civil**
(a government against rebels, at most one per country; foreign states may fight for the government or back the
rebels) or **interstate** (an attacker against a defender, each with allies; fighting is on the defender's territory).
Territory is held and transferred by **province** (Natural Earth 1:10m admin-1, 4,595 units; population per
province from Wikidata P1082 where available, 3,856 of them, scaled to the World Bank total; otherwise estimated from
city populations and area). Initial state: the 36 conflicts under way at the end of 2025 in the UCDP/PRIO Armed Conflict Dataset v26.1 (Russia
against Ukraine, Israel in Gaza and Lebanon, Thailand against Cambodia, Pakistan against Afghanistan, and 31 civil
conflicts), with their 2025 battle deaths (UCDP Battle-Related Deaths
v26.1) as each conflict's intensity. Only Russia's occupation of Ukraine is curated (Donetsk, Luhansk and
Zaporizhzhia; Crimea and Sevastopol are Russian provinces in Natural Earth's admin-1 data, which follows control on the
ground); UCDP has no front lines.

```
onset      civil, per country-year (Fearon & Laitin 2003; Hegre & Sambanis 2006):
             p = 0.5 · logistic(c + 0.4 ln(pop/10M) − 0.9 ln(GDP pc PPP/5000) + 0.6 [electoral autocracy]
                 − 1.0 [liberal democracy] + 3 (unrest − 0.3) + 0.8 polarisation + 4 (youth share − 0.3)
                 + 1.5 conflict memory + 0.5 [a neighbour at war])
           interstate: only out of a crisis whose clashes go one step too far (§3.5)
           c is solved at t0 so the expected world rate equals UCDP's 1990-2025 rate (4.2 country onsets a year).
           Conflict memory starts from the last year of internal conflict (UCDP) and decays over 10 years.
allies     defence-treaty partners of the defender join with probability 0.2 · (1 + trust)/2 · reach (× 0.3 for
           multilateral treaties); of the attacker 0.05 ·…; members of a treaty with both sides stay out; a great power
           that already stood behind the defender in the crisis joins with probability 0.75 · (1 + trust)/2
fighting   monthly. Strength = military capital (floor: 1% of GDP accumulated) × reach (1 if contiguous, else
           1/(1 + km/2000)); defenders ×1.5 at home; a government ×(0.5 + legitimacy), rebels 0.6 × the state's
           capital × (0.5 + unrest); military aid from non-belligerents with trust(m, side) − trust(m, enemy) > 0.6
           (3% of their capital per unit above). score += 0.3 · (A − B)/(A + B) · dt + 0.5 √dt · ε, clamped to ±1.
           A winning attacker occupies the defender's territory at 0.1 × score a year (at most 50%): province by
           province from the border (most-surrounded first; across the sea, the nearest), given back in reverse
           order when the defender pushes back.
deaths     battle deaths per year = exp(sev + lvl): sev drawn per war (civil: ln 325 + 1.45 ε; interstate:
           ln 140 + 3.0 ε) and drifting over 12 years, lvl an AR(1) (0.94 monthly, sd 0.3). Combatants die among men 18-40; 0.3 civilians per
           battle death across ages; 30 refugees per battle death move to land neighbours at peace, by population.
           Caps: battle deaths ≤ 1% of the population a year, refugees ≤ 0.4% a month (Syria's worst years ≈ 0.35%
           and ≈ 0.5%); without them, heavy-tailed draws emptied small countries in 300-year runs.
damage     warLoad = ln(1 + battle deaths per person-year / 10⁻⁴) on the territory (≈ 3.8 for Ukraine in 2026):
           capital × e^(−0.135·x·dt), productivity × e^(−0.027·x·dt), with x = the warLoad the economy has not adapted to
           yet (it adapts within 2 years: Ukraine −29% in 2022, then +5%, +3%, +2%); unrest rises 0.3 per unit above the
           level at the start. Belligerents' military spending moves toward 4% of GDP (+ up to 25% where the war is fought),
           then back to the pre-war level over ~5 years. Interstate wars add grievance (+1.5) and cut trust (−0.3)
           between the sides; both governments get a rally-round-the-flag bonus.
ending     monthly hazard α/(τ + t) · (1 + score²): civil α = 0.95, τ = 2.5 years; interstate α = 2.1, τ = 1 year
           (Lomax: the longer a war lasts, the less likely it ends in any given month, as in UCDP).
           civil: score > 0.75 government victory; < −0.75 rebel victory (a change of government, democratic with
           probability 0.25, or self-rule for a region if the war was over territory); otherwise a peace agreement
           (35%) or the fighting fades.
           interstate: |score| > 0.75 victory, otherwise a ceasefire on the current line. The attacker keeps the
           provinces it holds (if ≥ 5% of the defender's people) unless it lost: they change owner on the map, and
           their share of the defender's people, capital and output moves with them (public debt stays). A
           victorious attacker in a war over government imposes a new one.
rebels     in conflicts that have reached civil-war scale (1,000 battle deaths a year), rebels hold provinces: a
           share of the population 0.3 · 2/(1 + e^(3·score)) · √(min(1, deaths/1,000)), approached over ~6 months,
           starting from the province farthest from the most populous one and growing to its neighbours. Shown on
           the map; no effect on fighting yet.
nuclear    a nuclear-armed state (SIPRI 2023 list) whose own territory is > 25% occupied, or whose government a
           foreign army is about to overthrow, uses nuclear weapons with probability 0.5% a month: 2% of the
           target's population killed, a quarter of its capital destroyed, a world oil shock and recession; the
           target retaliates if it can (80%). Once in 600 simulated years (Israel, a quarter occupied by Iran).
```

**Calibration** (10 worlds × the first 20 years, `npm run conflicts -- 10 20`; targets from the
data build, UCDP 1990-2025):

| Measure | Model | UCDP |
|---|---|---|
| civil conflict onsets per year (country level) | 4.68 | 4.2 |
| countries with a civil conflict (average) | 29.9 | 29.2 |
| civil spell length in calendar years, q25/q50/q75/q90 (wars started in the simulation) | 1/2/4/7 | 1/2/4/7 |
| interstate onsets per year | 0.95 | 0.82 |
| interstate duration in years, q25/q50/q75/q90 | 0.08/0.25/0.75/1.58 | 0.01/0.44/1.38/6.89 |
| battle deaths per year (mean; median 48,000) | 69,700 | 69,400 |
| civil endings: faded / peace agreement / government won / rebels won (incl. self-rule) | 45 / 26 / 18 / 7% (+ 4% self-rule) | ≈ 46 / 35 (agreements + ceasefires) / 10 / 6% (Kreutz 2010) |

Long wars wear both sides down: chances to end rise with the years and with the share of its people a side has lost, and armies
shrink with the men who are left. A country whose whole land is overrun is conquered (§3.16).

Over 50 years both onset rates fall because incomes rise and old grievances
fade; this is the model's mechanism, not a target. Extrapolated for centuries it ends in a world without armed
conflict (around 2400 in a typical run), because income strongly lowers the civil-conflict hazard and incomes keep
growing; whether conflict risk should depend on absolute or relative income is a question for Phase 6 calibration. The test suite checks these rates on 4 worlds × 20 years.

**New states.** Rebels who win a war over territory found a state with probability 0.4 (otherwise self-rule): the
provinces they hold (separatists hold at most 20% of the population and never the most populous province), their share
of the people, capital and output, half the rebels' share of the military, no debt, a new government (democratic with
probability 0.3), hostile relations with the old state (trust −0.6, grievance 2). It is named after the disputed
territory UCDP records (Kurdistan, Balochistan, Ambazonia...) or the rebels' heartland province. The engine grows by
one country in place (`systems/secession.ts`): the baseline copy, the trade network (the new state trades with its
parent's partners; others append it, so pair indices stay valid), the diplomatic pairs, the conflict geography, every
per-country array and the history (NaN before independence); saves record each new state and rebuild it on load.
In 6 worlds × 60 years: 11 new states (Kurdistan from Turkey, Duhok from Iraq, Al Mahrah from Yemen...), fewer than
the ~1 per decade since 1990. Rebel-held territory adds to the rebels' strength (× 1 + 1.5 × share held) and costs the
state output (0.1 × share a year on the cycle) and legitimacy.

**Limitations.** Province populations are fixed weights from the start (people moved with a province are the
province's share of the country's population at the time); land contiguity between existing countries is not updated
after annexations; one civil conflict per country stands for all of UCDP's dyads there; non-state and one-sided
violence (UCDP's other datasets) are not modelled. A country fights one war with another state at a time.

### 3.7 The planet [implemented]

`systems/earth.ts`, yearly, before people are counted. Real data per country: FAO food balances 1975-2023, CRU temperature, World Bank
land, water, coast and CO2; per province: earthquakes since 1900 (USGS), hurricanes since 1980 (IBTrACS), rain since 1950 (CRU).

```
climate    CO2 = output × intensity; how fast intensity falls is drawn once per world. warming = 1.37 °C + 0.65 °C per 1,000 Gt
           (IPCC TCRE with the other gases); the sea rises faster the warmer it is
weather    El Niño / La Niña: AR(2) fitted to NOAA's index. Every province has its own weather: a random field on the globe, as alike
           between two places as yearly rain has been since 1950 (0.9 next door, 0.5 at 500 km, 0.1 at 1,250, nothing at 2,000).
           How hard it hits depends on how unsteady the rain of that province is and how it follows El Niño
harvest    the provinces' harvests added up by where the fields are, scaled so that each country swings as much as FAO recorded
food       grown = land × know-how × warmth × water × weather × peace; needed = people × diet(income); what is missing is bought if
           there is money. World stocks set the price; dear food means inflation, hunger, unrest and more planting
drought    a province that brings in under 70% of normal: the poor who live off its fields lack food even if the country has
           enough (Sen 1981), and relief finds 70% of them where there is no war
hunger     deaths, fewer births, people leaving, unrest; relief reaches countries at peace, little of it a war zone
heat       lowers output and harvests where it is already hot, small gains where it is cold
hazards    earthquakes, storms, floods: chance from the record of each province, floods where the year is wet, damage from people and wealth there
rare       eruptions that cool the world for two years; epidemics with the heavy tail of 400 years of records (Marani 2021),
           at most 5% of mankind; rising seas eat into low coasts that cannot pay for walls
```

`npm run earth` (6 worlds × 25 years) against the record:

| | Model | Real |
|---|---|---|
| warming around 2051 | 1.9 °C | 2.05 °C if today's 0.27 °C a decade simply goes on; in the model emissions fall |
| earthquake deaths a year | 28,300 | about 30,000 (EM-DAT since 2000) |
| storm deaths a year | 6,400 | about 10,000 (EM-DAT since 2000) |
| world food price, 10% / 50% / 90% of years | 0.73 / 0.96 / 1.32 | not compared |
| droughts that hit a fifth of a country's fields, a year | 3 | not compared: EM-DAT counts about 15, by other rules |
| famine deaths, start 2000, 25 years | 2.8 million | about 1 million, more if Congo's war years count |

**Limitations.** Where the fields are is an estimate from rain, latitude and settlement: no map of cropland with a free licence could be
fetched, so Primorye weighs too much in Russia, the Ogaden too much in Ethiopia and Western Australia's wheat too little. The weather has no memory: a
drought of several years, like the Sahel's, happens only by luck. A province's harvest follows its yearly rain; seasons, frost, heat waves, rivers and
irrigation from afar are missing (the Nile countries swing as FAO says, but for the wrong reason). Drought hurts food, income and through
hunger unrest; it does not yet make people move inside a country or decide where rebels fight. No soil loss, fish,
forests, groundwater running dry, energy from sun and wind as such, tipping points or extinctions. An extra 1.5 °C costs hot
countries 5-10% of output here; newer studies find up to twice as much or more (Bilal & Känzig 2024). Famines kill two to three times too many.

Still design: knowledge by domain (energy, computing, medicine...), and attitudes that change with generations.

### 3.9 Education and learning [implemented]

Data: adults' mean years of schooling (age 25+) and children's expected years of school from the UNDP Human
Development Report 2025 time series (Barro-Lee and UNESCO based); harmonised test scores (PISA, TIMSS, PIRLS and
regional tests on one 300-625 scale) from the World Bank Human Capital Index. Test scores, not national "IQ" tables:
see `docs/REALISM_PLAN.md` for why.

Yearly (`systems/education.ts`):

* expected years relax toward their income curve (with the curve drift measured over the decade before the start,
  as for fertility: schooling spread faster than income in 1990-2010) plus a fading residual, times
  e^(−0.08·warLoad) (war keeps children out of school);
* test scores relax toward their income curve plus residual with a 20-year time constant;
* adults' schooling changes by cohort replacement: Δyears = r·(entrants − years), r = 1.3 × the share of 25-year-olds
  in the 25+ population (the extra 0.3 stands for older, less-schooled adults dying). Entrants' schooling at the
  start is set so the stock follows its observed trend of the previous ten years, then moves with 0.85 × the change of
  a 15-year pipeline that starts from expected years 15 years before the start (HDR) and follows today's;
* adults' learning is replaced the same way.

Effects: human capital per worker h = exp(0.08 · years · learning/625) (learning-adjusted years; 8% return per
year as in the Human Capital Index) enters production Y = A K^α (hL)^(1−α); TFP is calibrated net of h at the start,
and the frontier growth rate excludes the share of rich-country growth that came from rising schooling. Schooling
gained since the start lowers fertility (log TFR −0.05 per year), and schooling above 8 years lowers civil-war log-odds (−0.08 per year; Thyne 2006).

Validation (2000→2023, `docs/BACKTEST.md`): adults' schooling median error 0.62 years against 1.00 for the 1990s
linear trend; expected years 1.21 against 2.23 for no change. Both are biased low: the expansion of schooling in the
poorest countries after 2000 (Education for All, Millennium Development Goals) was faster than income predicts. With
human capital in production the GDP growth error is 28% (25% without; the model already overshot growth and now
overshoots more in Latin America and East Asia); the macro return to schooling is contested (Pritchett 2001 against
Cohen & Soto 2007) and is a target of the planned calibration step (A).

### 3.10 Ethnic groups [implemented]

Data: Ethnic Power Relations 2021 (ETH Zürich): every politically relevant ethnic group of every state with 250,000+
people, its population share and its access to executive power (monopoly/dominant, senior or junior partner;
powerless, discriminated or self-excluded), regional autonomy; GeoEPR settlement areas, mapped to provinces by centroid
(420 of 745 groups have a homeland). Statuses at min(reference year, 2021); each group's last loss of power within the
20 years before; the observed yearly rates at which excluded groups were included (1.1%) and included groups excluded
(1.3%) in 2001-2021. Ethnic groups, not "race": see `docs/REALISM_PLAN.md`.

Groups act through access to power only (Cederman, Wimmer & Min 2010). Nothing else in the model (income, health,
schooling, fertility, behaviour) depends on ethnicity.

* civil-war log-odds + 1.0 × population share of powerless groups + 2.5 × share of discriminated groups + 1.0 if a
  group lost power within 10 years (the world rate is re-solved at t0, so these shift risk between countries);
* a new civil war is over territory with probability 0.65 if an excluded group has a homeland (and no autonomy),
  0.3 otherwise; the rebels recruit from that group (or the largest excluded group for wars over government), seize
  their first province in its homeland and expand there first;
* yearly, excluded groups are included at EPR's rate × e^(2·democracy), included ones (not dominant) excluded at EPR's
  rate × e^(−2·democracy) × 2 under military rule, normalised at t0;
* rebels who win a war over government bring their group into power and push the old rulers out; a peace deal over
  territory or a war ending in self-rule gives the group autonomy (no longer a separatist base); after secession,
  groups whose homeland lies mostly in the new state move to it, and the rebels' group rules it.

Validation (`npm run conflicts`, 10 seeds × 20 years): civil-war onsets are 2.8 times as frequent in countries where
5%+ of people are in excluded groups (literature: excluded groups ×2-3); half of new civil wars are over territory
(UCDP: about half); 74% are rooted in an excluded group. World onsets 5.3 a year against UCDP's 4.8 (4.96 before this
step): exclusions after rebel victories feed later wars.

Limitations: one group per rebellion; group sizes are shares fixed at the start (no differential growth or
assimilation); annexation moves provinces but not groups; EPR's statewide and dispersed groups have no homeland.

### 3.11 Leaders [implemented]

Data: the person in charge on 31 December of the reference year (Wikidata: head of state in presidential,
semi-presidential, one-party and military systems, head of government otherwise; name, birth year, start in office;
190 entities); Archigos 4.1 (leaders 1875-2015) for validation.

* Every change of government (election lost, coup, revolution, overthrow, rebel victory, new state) installs a new,
  simulated leader, aged 54 ± 9 (Archigos median entry age).
* Yearly: the leader dies at 0.5 × the country's male Siler mortality at their age, or retires ill at 0.36 times that
  rate (Archigos ratio); a death under an autocracy opens a succession crisis (legitimacy −0.15, coup memory +0.5,
  unrest +0.05). In democracies the governing party replaces its leader at 15% a year, 45% after 8 years.
* The interface names the real leader while they remain in office and marks successors as simulated.

Validation (`npm run leaders`, 10 worlds × 30 years, against Archigos 1975-2015): exits regular 83% (77%), irregular
9.5% (14.5%: the model's coups follow the calmer 2000s), natural death 5.3% (5.0%), ill health 2.2% (1.8%); age at
entry 54 (54) and exit 59 (59); median tenure 3.8 years (3.0).

### 3.12 Inequality and poverty [implemented]

Data: World Bank Gini index and share of people below $3.00 a day (2021 PPP, the international line since 2025),
latest survey in the 8 years before the reference year (151 countries for 2023, 124 for 2000; others regional
medians, flagged).

Incomes are lognormal: σ from the Gini (G = 2Φ(σ/√2) − 1), mean = m × GDP per person (PPP). m, survey income per unit
of GDP, is solved at t0 so the headcount matches the survey (median m where there is no usable survey). Poverty is
then Φ(ln(z/mean)/σ + σ/2): it falls with growth, faster where inequality is low. The Gini returns toward its start
value (τ = 20 years) and rises by 0.3 points a year per unit of warLoad. A rise in poverty since the start raises
unrest (log-odds +3 per unit share).

Validation (2000→2023 backtest): median error 2.9 percentage points against 12.9 for "no change since 2000"; rank
correlation 0.80. The largest misses (Uzbekistan, Myanmar, Tajikistan) start from old or since-revised surveys.

### 3.13 Banking crises [implemented]

Data: systemic banking crises 1980 to min(reference year, 2017) (Laeven & Valencia, World Bank GFDD.OI.19): onset
rate 1.9% of country-years at risk, mean length 3.2 years, largest wave 22 (2008), growth in onset years 2.4 points
below the three years before; each country's last crisis.

Yearly onset log-odds = −8 × output gap + 0.3 per 10 points of inflation + 3 × export-weighted
share of partners in crisis + a global financial cycle (AR(1), ρ = 0.5, s.d. 0.8; Rey 2013) + an offset solved at t0
(averaged over the cycle, with the usual number of partners in crisis) so the onset rate matches. Public debt plays no
part: it does not foretell banking crises, private lending does (Jordà, Schularick & Taylor 2016), and lending is not
modelled yet. A crisis cuts TFP by 3.5% at onset and 1.5% in each later year
(lasting losses, Cerra & Saxena 2008; catch-up recovers part), adds 6.7% of GDP to public debt (bank rescue), and
ends with hazard 1/3.2 a year. Unemployment, approval and unrest follow through the existing channels.

Validation (`npm run crises -- 8 25`): onset rate 1.72% (1.92%), largest yearly wave 17 (22), growth drop 2.63 points (2.43), mean
length 2.9 years (3.2; runs end mid-crisis).

### 3.14 Orders: one list of actions [implemented]

`src/engine/actions.ts` lists everything a government can be told to do. Each action says in words why it cannot be done
now, or does it. `Simulation.order({ k, c, … })` checks and carries out an order for any country.

In the app, *Govern this country* in the country view turns these into buttons (`offers()` lists the ones that make sense now).

| Action | What it does | When it is refused, for example |
|---|---|---|
| `play` | decide for this country from now on | |
| `budget.taxes`, `.spending`, `.army` | set a lever as a share of GDP. It stays there until `budget.release` | outside 2–60% (army: 0.1–40%), or spending below the floor |
| `budget.default` | stop paying the debt: 37% written off, 3% of output lost, four years without loans | hardly any debt, or still shut out |
| `sanctions` | targeted, comprehensive or none | |
| `pact` | offer a defence pact | the other does not trust you, fears nobody, or one of you is at war |
| `treaty.join`, `treaty.leave` | join or leave an existing defence treaty | its rules, or one member against it |
| `org.join`, `org.leave` | apply to an organisation, or leave it. Members decide on applications in later years | it takes no new members |
| `threaten` | start a crisis | too far away |
| `crisis` | this month's choice in your own crisis: escalate, talk, give in, hold firm | armies cannot meet, or one side already fights a war |
| `crisis.back` | stand behind one side of another crisis | you are allied to the other side |
| `war.join`, `war.quit` | enter a war between states, go home, or accept defeat | you fight one already |
| `war.peace` | offer to stop where the armies stand | the attacker still expects to win, or the defender lost land |
| `group` | give an ethnic group a share of power, or take it away | |

- **Same deeds for everybody.** The computer's governments call the same functions (`setSanctions`, `joinTreaty`,
  `standBehind`, `setAccess` …), but decide with the measured chances of the sections above. Moving to this list changed
  nothing for them: 40 years in three worlds are the same to the last digit.
- **Nobody decides for a player.** The player's country does not impose or lift sanctions, sign or leave treaties, join
  or leave organisations, change who shares power, start or back crises, or join its allies' wars by itself. Without an
  order it holds firm in a crisis. Its ministers do go on with every part of the budget it has not fixed. Lenders still cut
  it off when interest gets too heavy, and an attacked country is still at war.
- **Fixed levers move the others.** With taxes fixed, all of a correction falls on civil spending. After a default no order can
  spend money that nobody lends.
- **Orders never touch shared random numbers**, so the luck of the rest of the world stays the same with and without them.

Two rules are assumptions: an attacker does not talk in the first three months, and a defender does not sign away
occupied land unless it has lost. The fear needed to accept a pact is measured: in 90% of today's two-country pacts, the
more threatened partner feels a threat of at least 0.08. Not there yet: talks with rebels, interest rates, spending by
area, and a price for breaking a promise. Military aid still follows trust, for a player's country too.

### 3.15 Why? [implemented]

A decision is a sum of terms, each adding to its log-odds. The same terms go into the event as its reasons, so the news can't
give a reason that did not count. Open a story to see them, strongest first: "a history of conflict, 3.8× likelier".
Terms under a factor of 1.2 are left out, and at most five are shown.

| Decision | Reasons kept |
|---|---|
| a crisis breaks out | claim to land, quarrel over a third country, conflict history, trust, unrest, democracy |
| a side escalates, up to war | common border, conflict history, unrest, claim, nuclear weapons, who wants change, plus the chance that month |
| a side gives in | balance of armies, claim, nuclear weapons, voters, plus the chance that month |
| sanctions | coup, crackdown on democracy, threat, conflict history, trust, trade at stake, size, allies already doing it |
| pacts; joining or leaving a treaty | trust, fear and of whom, closeness |
| army budget changes by half | the danger of clashes now and before, with whom most of all, and how much of the change that explains |
| public services cut by 15% | debt, default, army costs, tax rises |
| joining a war, organisations, ethnic groups, defaults | the numbers behind them, in a sentence |

What a player ordered says "on your orders" instead of giving a chance. Every country also has a "Government budget"
section (Economy tab) with what the ministers are aiming for and why. This part only explains: with and without it, 40
years in three worlds are identical.

It found a mistake at once. Trade dependence was that of whichever country came first in the list, so the USA seemed to risk
3.9% of its GDP by sanctioning Ethiopia. Sanctions now look at the sender's own trade, and trust at the less dependent of
the two countries (an assumption). The scoreboard stays within its ranges on 16 worlds; wars and crises are in the
table of section 3.5.

### 3.16 How states end [implemented]

`systems/states.ts`. A country keeps its index for ever; `into` says who took it in, so old news still points to it.

| | How | Rate |
|---|---|---|
| failure | hated, poor, ill-governed, at war, hungry: the state stops working. Institutions, taxes, army and output drop, regions may leave; order returns with 10% a year | 0.25 in the first year, about a dozen in 35 years as since 1990 |
| union | joins a bigger country it trusts, is like, close to and poorer than; much likelier for one nation in two states (Korea, Romania and Moldova) and for one that empties | 0.055 a year at the start |
| emptying | a few hundred people left: taken in by the closest | when it happens |
| conquest | an army holds the whole country | rare |

People, land, output, debts, beliefs and quarrels move over; the nation stays as an ethnic group that may want out again.

**Limitations.** Unions are the weakest part: about ten cases since 1960 cannot pin down eleven weights. The list of
one-nation pairs is made by hand. No restoration by great powers (Kuwait 1991), no governments in exile, no breakup of a giant into many at once
(the Soviet Union), and how many end is a figure nothing can check:
of the 200 countries of 2026, 5-9 are gone by 2126, 21-28 by 2226 and 57-65 by 2326 (3 worlds). By then mankind is down to about 2 billion and four
in five countries have lost more than half of their people.

### 3.8 Optional narrative layer

An LLM may later turn recorded events into prose. It receives only event records and state values and cannot write
state. Phase 1 already renders the news feed from event records with templates (`src/engine/describe.ts`).

---

## 4. Update order and time-step architecture [implemented]

The clock is an integer day (days since 1970-01-01, proleptic Gregorian; no `Date` objects). `advanceTo(day)` jumps
from calendar boundary to boundary:

```
1st of every month           crises.monthly (governments escalate, talk, give in; wars start) → conflict.monthly (fighting, casualties, refugees, war damage, mobilisation, endings)
1 Jan / Apr / Jul / Oct      economy.quarterly (oil price → TFP → domestic cycles → gaps → output, prices, debt)
                             → politics.quarterly (approval → legitimacy → unrest → elections → coups → uprisings
                               → regime categories) → chronicle.quarterly
every 1 Jan                  earth.yearly (climate → weather → harvests → food → disasters → epidemics)
                             → demography.yearly (cohort step → migration → transition) → economy.yearly → education.yearly → poverty.yearly → finance.yearly
                             → religion.yearly (secularisation, indices) → diplomacy.yearly (UN position →
                               trust → which pairs get a crisis, sanctions, alliances → trade multipliers, sanction costs)
                             → leaders.yearly (deaths, handovers) → ethnic.yearly (inclusion, exclusion) → conflict.yearly (civil-war onsets)
                             → budgets.yearly (surprises, the army budget)
                             → chronicle.yearly → states.yearly (failure, union, emptying) → history.record
```

Conflicts run monthly (cost ∝ wars under way). A **daily phase** and an **event queue** (priority queue keyed by day) for
discrete happenings: elections on their constitutional dates, treaty expiries, scheduled summits, hazard-drawn events.
Days without boundaries or queued events cost nothing.

**Determinism**: fixed iteration order; RNG streams per system; every country draws in index order regardless of
state; no wall-clock or `Math.random` inside the engine. JS arithmetic is IEEE-754, but `Math.exp/log/pow` are not
specified bit-exactly across engines, so bit-identical replay is guaranteed for the same JS engine family (V8 for Node
and Chrome); a Rust/WASM core would make it cross-platform.

**Rewind and branching**: rewind = rebuild from the baseline with the same seed and replay to the target day,
re-applying recorded branch points and orders (`st.orders`) in the order they were given. A branch reseeds every stream at the current day. Replaying 300 years costs
~24 s now (see §5); yearly snapshots as a replay cache are the next step if
politics/conflict raise the cost further (the replay path stays authoritative).

---

## 5. Computational cost and optimisation

Measured with `npm run bench` (Node 22, one core of a 2.1 GHz Xeon):

| Measurement | Result |
|---|---|
| 300 simulated years, 200 countries | 22 s (74 ms / year) on a slower machine than before, December 2026. On that same machine the version before the planet, migration and states took 74 ms over 50 years where this one takes 90: about 20% slower. Older figures: Phase 1 0.84, Phase 2 5.2, Phase 3b 13.4 ms / year |
| per year: demography / economy / politics / religion / diplomacy / conflict / chronicle | 13.4 / 2.3 / 1.5 / 0.02 / 7.0 / 13.6 / 0.3 ms |
| scaling: 200 / 400 / 800 entities | 68 / 133 / 296 ms per year (≈ linear) |
| save (300 years of history and 55k events) | 303 ms, 15.5 MB JSON |
| load / full replay of 300 years | 1.5 s / 24 s |
| determinism, 3 runs | identical hashes |

Demography dominates: each year every country re-solves two Siler parameters per sex (warm-started Newton with
precomputed age terms; the first version used bisection and cost 54 ms / year).

In the browser the worker posts a frame every 50 ms; the UI stays responsive at 50 simulated years per second.

**Expected expensive operations (future) and the plan for each**

| Operation | Naïve cost | Plan |
|---|---|---|
| Dyadic diplomacy | O(N²) per tick | done: ~5,000 relevant pairs, yearly; dense n×n pair index (the first version used a hash map and per-pair treaty scans and cost 26 ms / year) |
| Actor decisions | optimisation per actor per tick | small candidate sets, logit choice, decisions only on triggers or weekly |
| Trade network | O(N²) gravity flows | done: top-20 partners per country, flows computed on demand from GDP |
| Warfare | per-region daily | only for regions on active fronts; admin-1 detail loaded on demand |
| Events / history growth | unbounded | importance filtering; history thinning for very long runs; binary save format |
| Map rendering | re-projection | Path2D cached per region; only fills recomputed (already done) |

Optimisations must keep the hash test green; a profile must show a hotspot before code is made more complex.
The chronicle currently uses string-keyed memo maps and is the most expensive system — the first candidate if needed.

---

## 6. Data requirements and limitations

See `docs/DATA_SOURCES.md` for every source, licence, coverage count and override. Key points:

* Baseline reference year 2025 (latest observation 2017–2025 per field, year recorded). Start date 2026-01-01.
* A second baseline for 2000 (`npm run data -- --year 2000`, observations 1992–2000) drives the backtest; it uses
  today's borders and entities and current Wikidata government forms (not used by the dynamics).
* 200 political entities: 194 widely recognised states (UN members plus the Holy See), 4 partially recognised
  (Taiwan, Kosovo, Palestine, Northern Cyprus), 1 unrecognised de facto state (Somaliland) and 1 non-self-governing
  territory (Western Sahara). Dependencies are regions of their sovereign state.
* Missing values are explicit. Population/GDP fall back to Natural Earth estimates (flagged `NE_EST`); other fields to
  the regional median (flagged `IMPUTED`; extensive quantities use a per-capita median × own population so no two
  countries receive identical absolute values). Military spending and armed forces are **not** imputed.
* Country data and land neighbours come from Natural Earth's 1:50m countries (Crimea, Kashmir, etc. as in Natural
  Earth's default view). The map and territory are Natural Earth's 1:10m provinces, which follow control on the ground:
  Crimea and Sevastopol are Russian provinces there, so the map shows them as Russia from the start, while
  country statistics are the World Bank's. Maritime neighbours are not yet computed.

**Data still missing for later phases**: UN WPP fertility/mortality schedules (Phase 2 uses WDI aggregates and
parametric schedules), trade matrices (UN Comtrade /
CEPII BACI), IGO membership (COW), regime histories (V-Dem — CC BY-SA,
licence compatibility to check), terrain/elevation rasters (Natural Earth / ETOPO), energy and mineral reserves
(EIA / USGS), infrastructure (OpenStreetMap — ODbL), admin-1 boundaries (Natural Earth).

---

## 7. Roadmap

| Phase | Deliverable | Exit test |
|---|---|---|
| 1 ✅ | Baseline data pipeline, engine core, demography & economy prototypes, save/load/rewind/branch, map UI | invariants + reproducibility tests green; UI drives the worker |
| 2 ✅ | Single-year age × sex cohorts; Siler life tables; sectors; oil price; inflation; procyclical investment; gravity trade network; 2000 baseline and backtest | backtest 2000→2023 reported per region with naive benchmarks and sensitivity (`docs/BACKTEST.md`). Deferred: resource reserves and depletion, exchange rates (bilateral trade data added with realism step F) |
| 3 (part) ✅ | Religion (31 denominations, secularisation, polarisation); aggregate domestic politics: democracy, regimes, approval, legitimacy, unrest, elections, coups, uprisings | coup and regime-transition rates vs. Powell & Thyne and V-Dem 2001-2023 (§3.4); democracy in the backtest |
| 3b ✅ | Diplomacy: relations graph, ATOP defence treaties, sanctions (curated 2023 programmes, UN regimes), crises, friend-shoring; trust inspector | alliance and crisis rates vs. ATOP / ICB (§3.5) |
| 3c ✅ | Parties (real ruling party from Wikidata, simulated party families, seats, coalitions), military and council rule; international organisations with accession, exit and suspension | consistency tests; organisation rates of the observed order (§3.4, §3.5). Deferred: elites as separate veto players |
| 4 ✅ | Civil and interstate conflict from UCDP 2023, onset, fighting, casualties, refugees, war damage, allies, military aid, nuclear deterrence, endings; provinces (Natural Earth admin-1, Wikidata populations) as the map and the unit of occupation and annexation | onset, duration and battle-death distributions vs. UCDP 1990-2023 across seeds (§3.6) |
| 4c ✅ | New states from secession (variable number of countries), rebel-held territory with effects | exact save/load and replay with new states; conservation tests |
| 5 | Technology domains & diffusion; environment & disasters; migration push/pull; ideology & society | sensitivity analysis of long-run outcomes |
| 6 | Calibration (simulated method of moments over many seeds), pathology hunting, profiling-driven optimisation; Rust/WASM core if profiling justifies | 500-year runs without degenerate outcomes; ensemble statistics |
| 7 | Rich country histories, timeline replay scrubber, scenario comparison across branches, narrative generation | — |

---

## 8. Scientific and technical uncertainties

1. **Long-run fertility.** The dominant long-run driver, and unknown. Fertility settles near 1.6 here with a wide spread per country; world
   population peaks near 10 billion and falls to about 2 billion by 2326. The UN assumes a recovery to about 1.75 and lands higher in 2100.
2. **Growth over centuries.** Growth depends on researchers, on how much harder ideas get and on a random wave of invention. The size of that wave
   and the exponent decide the long run, and neither can be measured for the future. Nothing here knows about artificial intelligence.
3. **Political behaviour is the least constrained component.** Utility parameters for actors cannot be measured
   directly; they must be calibrated to aggregate base rates (coups, wars, transitions), which are rare events — wide
   parameter uncertainty is unavoidable and must be reported.
4. **Rare-event calibration.** World wars and state collapses are too rare to calibrate per country; calibration has
   to target distributions across many seeds and accept that any single timeline is one draw.
5. **Imputation bias.** ~5–20% of entries for some fields are imputed; small and conflict-affected states are
   over-represented among them. Their trajectories are less trustworthy and the UI marks those fields.
6. **Determinism across platforms** (see §4) — acceptable now, solvable with a WASM core.
7. **Aggregation level.** Country-level aggregates hide sub-national conflict and inequality; admin-1 resolution
   on demand is planned but its data quality varies widely.
8. **Cross-sectional relationships used as dynamics** (income → fertility/longevity, institutions → technology
   absorption) are correlations; treating them as causal mechanisms is an explicit modelling assumption.
9. **The model is over-confident.** In the 2000→2025 backtest 49% of actual GDP outcomes, 21% of populations and 72%
   of democracy scores (47% before the world tide) fall inside the ensemble's 10-90% band, where 80% should: single timelines understate uncertainty.
10. **Growth is not forecast.** The typical GDP error 2000→2025 is about 31% (32 worlds; samples of 20 give 29 to 33%); "everybody grows like the world" gets 26.4%. The biggest misses are the
   post-Soviet recoveries, China, commodity booms, Myanmar and Venezuela: policy and luck the model does not contain.
11. **Political parameters are weakly identified.** The politics weights reproduce aggregate base rates but many
   combinations would; the backtest shows the model does not beat persistence for democracy. Political outcomes
   should be read as plausible distributions, never as forecasts for a given country.
12. **Religion data age and definitions.** The composition is from 2010 (WRP) and definitions differ from Pew's
   (WRP counts China as 42% syncretic and 33% non-religious; Pew counts 52% unaffiliated), so the world
   non-religious share starts at ~10% rather than Pew's ~24%.
13. **Diplomacy calibration is thin.** Sanction rates have no validated target (the Global Sanctions Data Base needs
   registration), the alliance base rates come from an unusual period, and trust weights are assumptions anchored on one
   observed measure (UN voting). Relations are best read as directions and orders of magnitude.
