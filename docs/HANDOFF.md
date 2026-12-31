# Handoff

State on 31 December 2026, after pull request #24. For whoever continues, person or agent. How each part of the model works is in
[DESIGN.md](DESIGN.md); this page says where things stand, what is wrong and how to work here without breaking things.

## What the owner wants

A realistic world engine that shows how the world might change, not a statistics simulator. Anything may be changed if it makes the
world more realistic. Reports must be brutally honest about what is still inaccurate.

## Where it stands

Everything is merged to `main`; no work is half done. 75 of 75 tests pass and the scoreboard is in range.

* **#23:** states can end (union, absorption, conquest, collapse), population decline has costs, the planet (climate, harvests, food,
  hunger, disasters, epidemics), orders to governments.
* **#24:** democracy no longer drifts one way (world tides, firm democracies hold); every province has its own weather; crisis and war
  base rates set again; a country can no longer "leave" an alliance with no other members.

| Measured 31 December 2026 | Model | Real |
|---|---|---|
| GDP 2000→2025, typical error | 31% | "everybody grows like the world" gets 26% |
| Population 2000→2025, typical error | 7.9% | the simple forecast gets 7.9% |
| Democracy index 2000→2025, typical error | 0.08 | "nothing changes" gets 0.07 |
| Share of real outcomes inside the 10-90% band: GDP / population / democracy | 49 / 21 / 72% | should be 80% |
| Diplomatic crises a year | 3.6 | 3.75 |
| Wars between states, new a year | 1.0 | 0.82 |

## What is wrong, most important first

1. **It does not forecast growth.** The model loses to the simplest rule. Policy, luck and commodity booms are missing.
2. **Worlds are too much alike**, population above all: only 21% of real outcomes fall inside the band.
3. **Weather has no memory.** Droughts that last for years, like the Sahel's, come only by luck.
4. **Drought does too little.** It costs food and income and, through hunger, causes unrest. It does not move people inside a country or steer
   where rebels fight.
5. **Where the fields are is a guess** from rain, latitude and settlement (`fields` in `scripts/build-earth.mjs`). Primorye and the Ogaden weigh too
   much, Western Australia's wheat too little.
6. **The democratic tide is random.** Nothing says why it turns.
7. **Famines from a 2000 start kill about 2.8 million in 25 years**, two to three times too many.

More in DESIGN.md §3.7 (limitations) and §8. Planned steps that nobody has started: I, J, K and L in [REALISM_PLAN.md](REALISM_PLAN.md).

## Suggested next step

Not agreed with the owner yet, only proposed: droughts that last for years, and people who leave the land because of them.

* Weather is drawn in `drawWeather` and used in `earthYearly` (`src/engine/systems/earth.ts`). Memory would mean carrying the field over from
  year to year, so the state would have to keep it. Measure first how alike one year's rain is to the next in the CRU data;
  it differs by region.
* `f.parched` already holds the share of a country's people whose own fields failed. Province populations do not change in the model, so
  moving people inside a country needs that first.

## Rules that are easy to break

* **Same baseline, parameters and seed give the same history to the last bit.** Every country and province must draw the same random
  numbers whatever happens to it: draw first, then decide. Tests check this.
* **Any change reshuffles the luck.** One seed proves nothing. Compare old and new code on at least 20 worlds: the GDP error of a
  20-world sample ranges from 29 to 33% by chance alone.
* **When the score leaves its range, find the cause.** Do not widen the range. In #24 crises rose to 4.8 a year because their base rate had been
  tuned to a world that kept getting more democratic; the `steady` parameters were set again.
* A new state field goes into `FIELDS` or into `createState`, `cloneState`, `hashState` and `save.ts`. If the format changes, raise `VERSION` in
  `save.ts`; old saves then no longer load.
* Parameters belong in `params.ts`, with a source or the word "assumption". Events store numbers; the words are in `describe.ts`.
* Change the docs with the model. `npm run backtest -- 20` and `npm run un -- 5` rewrite their own pages.

## Checks

`npm run build`, `npm test` (about 2.5 minutes) and `npm run score` (about 1 minute) are what GitHub runs on every pull request. Do not run several
heavy ones at once: tests have timed out only because others were using the processor. `npm run earth -- 6 25`
and `npm run conflicts` compare the planet and wars with the record.

## Data

* `npm run data` first, then `npm run data:earth`, which adds the planet to all three baselines. Downloads are kept in `.cache/`, which is not in
  git; the rainfall file alone is 218 MB.
* **Cropland:** EarthStat's map may not be passed on without permission, so it must not go into this repository. MapSPAM (CC BY, Harvard
  Dataverse, doi 10.7910/DVN/PRFF8V) would do, but the server answered "too many requests" each time. Worth another try.
* HYDE, another source of land use, is behind a bot check. The World Bank's climate portal gave no data below country level.
