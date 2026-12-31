# WORLD — a geopolitical simulation you observe

An autonomous world simulator: start on 1 January 2026 from documented real data and watch it evolve on its own.
History is meant to emerge from interacting models, not from scripts. This repository currently contains the data pipeline, a deterministic simulation engine for people, economies, politics, diplomacy, war and the planet itself,
a 2000→2025 backtest, and an observer UI.

**What runs today:** 200 political entities on a 1:50m world map; cohort-component demography by single year of age
and sex (life tables solved per country, conserved migration, demographic transition); a quarterly economy (growth
with technology diffusion through trade, business cycles with a world shock and trade transmission, a world oil price,
inflation, sector shares, yearly budgets that follow real governments' habits, public debt and sovereign default, military capital); religion by
31 denominations and sects (World Religion Project) with secularisation and religious polarisation; domestic politics
(V-Dem democracy and regime types, approval, legitimacy, unrest, elections on their real dates, coups, uprisings, democratisation and
autocratisation, calibrated to observed base rates; parties and coalition governments, starting from each country's real
ruling party); international organisations (EU, African Union, ECOWAS, ASEAN, Mercosur, OPEC, OECD, BRICS, SCO) that
countries join, leave or are suspended from; diplomacy (trust, grievance and threat between countries,
ATOP defence treaties, sanctions, trade shaped by politics); crises in which governments decide each month whether to
escalate, talk or give in, fitted to the real crises since 1990; armed conflict (the 36 conflicts UCDP recorded at
the end of 2025, new civil and interstate wars at UCDP's historical rates, casualties, refugees, war damage, allies,
military aid, nuclear deterrence, peace deals, ceasefires, annexations of provinces shown on the map, rebel-held
territory, and new states born from secession); education (adults' years of schooling, children's expected years
and harmonised test scores, feeding productivity, fertility and civil-war risk); inequality and poverty
(World Bank surveys; the share under $3 a day moves with growth and inequality); banking crises that spread
through trade and come in waves; ethnic groups from Ethnic
Power Relations (745 groups, who holds power and who is shut out, homelands on the map), with exclusion driving
rebellion and separatism; real leaders at the start (Trump, Xi, Putin, Modi…) who age, die, retire or are replaced,
with succession crises in autocracies; the planet (warming, El Niño, harvests, food
prices, hunger, earthquakes, storms, floods, epidemics, rising seas); states that fail, unite, empty or are conquered; an event
chronicle that records the causes of each event; pause/play/speed/step, save/load, rewind and branching timelines.
You can also govern any country yourself: *Govern this country* gives you its taxes, army, pacts, sanctions, crises and wars.
The map is alive: country names, ripples where news happens, pulsing conflicts, front lines and occupied or rebel-held
provinces. The interface is written for people, not modellers: plain-language news with a "why" for every event, eight main maps
plus 33 more, a history bar to go back to any year, and a country view in tabs (overview, people, economy, politics,
relations, and a data tab with every source and the raw model state).
`docs/BACKTEST.md` reports how well the model reproduces 2000→2025 from 2000 data.

**What does not exist yet:** elites as separate political actors, technology by domain, ideology, seasons and droughts that last for years. The model does
not forecast growth better than the rule "every country grows like the world", and its worlds are still too much alike (see `docs/BACKTEST.md`). Constitutional form and WGI governance scores are static baseline data. See
[docs/DESIGN.md](docs/DESIGN.md) for the architecture, the models of every subsystem (implemented and planned), the
roadmap and the main uncertainties.

## Run it

```bash
npm install
```

```bash
npm run dev
```

Then open the printed URL. Headless and test tools:

```bash
npm test
```

```bash
npm run headless -- 300 42
```

```bash
npm run bench
```

```bash
npm run backtest -- 20
```

```bash
npm run calibrate
```

```bash
npm run un
```

```bash
npm run leaders
```

```bash
npm run trade
```

```bash
npm run crises
```

```bash
npm run score
```

```bash
npm run earth
```

`npm run headless -- <years> <seed>` prints world aggregates per decade, the largest economies and the state hash.
`npm run data` rebuilds the baseline from the public sources and `npm run data -- --year 2000` / `-- --year 2010` the backtest and calibration baselines
(needs network; see [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md)). `npm run backtest` regenerates `docs/BACKTEST.md`; `npm run calibrate` fits growth parameters on 2000→2010,
tests them on 2010→2025 and writes `docs/CALIBRATION.md`; `npm run un` compares 2050 and 2100 with the UN's
projections (`docs/UN_COMPARISON.md`); `npm run leaders` checks leader turnover against Archigos; `npm run trade` checks simulated trade partners in 2025
against the IMF, starting from 2010; `npm run crises` checks banking crises against Laeven & Valencia; `npm run earth` prints
harvests, disasters, food prices and warming; `npm run data:earth` adds the planet's data to the baselines (run it after `npm run data`).
`npm run score` prints the main measures next to the real figures in about a minute; it runs on every pull request, and the check fails when
one leaves its accepted range (the table at the top of `src/headless/score.ts`).

## Layout

```
scripts/build-data.mjs   data ingestion: Natural Earth, World Bank WDI/WGI, IMF, Wikidata → public/data/
scripts/build-earth.mjs  the planet's data: FAO, CRU, NOAA, USGS, IBTrACS, World Bank
scripts/facts.mjs        lists kept by hand, with sources: sanctions, disputes, alliances, organisations, armies
scripts/data/            our own copies: Taiwan's statistics, election dates, UN voting positions
src/engine/              simulation core (no DOM): state, calendar, rng, params, systems/, save, sim
src/worker/              Web Worker that owns the simulation and streams frames to the UI
src/ui/                  React observer interface (canvas map, panels, news feed)
src/headless/            CLI runner and benchmark
tests/                   invariants, accounting and reproducibility tests
docs/                    design document, data sources, and HANDOFF.md: where things stand and what is wrong
```

## Principles enforced in code

* Every baseline value carries its source and year; imputed values are flagged and shown as such in the UI.
* All model parameters live in `src/engine/params.ts`, each with its source or marked as an assumption.
* Same baseline + parameters + seed ⇒ bit-identical history (tested), including after save/load, rewind, branching and orders to governments.
* Events are generated from state and store the values that caused them; the news text is rendered from those values.

Data: Natural Earth countries, provinces and populated places (public domain), Wikidata province populations (CC0), World Bank (CC BY 4.0), IMF DataMapper (attribution), Wikidata (CC0),
V-Dem via Our World in Data (CC BY-SA 4.0), World Religion Project, MIDs and COW codes via Correlates of War and ATOP
(research use with citation), UN voting ideal points (CC0), UCDP/PRIO armed conflicts and UCDP battle-related deaths
(CC BY 4.0), the SIPRI Yearbook's list of nuclear-armed states, military budgets missing there from national budgets, the CIA World
Factbook and the US State Department (North Korea), Taiwan's statistics offices, election dates from V-Dem, IPU Parline
(CC BY-NC-SA: not for commercial use) and Wikipedia, and a hand-made list of open disputes.
The planet: FAO Food Balance Sheets and CRU TS 4.08 temperatures (CC BY 4.0), CRU TS 4.08 rainfall (Open Government Licence), NOAA's Oceanic Niño Index and IBTrACS, and the USGS earthquake
catalogue (public domain).
