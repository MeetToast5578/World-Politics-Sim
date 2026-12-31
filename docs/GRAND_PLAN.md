# Grand plan: the most believable world simulator, and a game where you run a country

*Written 25 December 2026. Phase 0 is done ([what changed](#3-where-the-simulator-stands-today)); the rest isn't built yet. It continues [REALISM_PLAN.md](REALISM_PLAN.md), which
lists the realism steps already finished.*

## 1. The plan in one page

**The goal.** One simulated world with three ways to use it:

- **Watch**: today's app. The world runs and you look around.
- **Govern**: you pick any country and run it. You set taxes, pass laws, sign treaties, face crises, win or lose
  elections, and live with the results.
- **Ask**: you pose a question ("what if China blockaded Taiwan in 2028?") and get hundreds of simulated answers with
  honest odds.

![Concept of the Govern screen: a decision about nickel exports, with the range of results advisers expect, who is for
and against, and three decisions waiting](img/play-concept.jpg)

*A concept picture drawn over the real app. The numbers are invented.*

**What will make it the best.** Games with every country and real data already exist; four of them came out this year
(section 2). Players complain about the same thing in nearly all of them: the world makes no sense and the game can't
say why. So the aim is the one thing none of them seem to offer, a game that can **show its work**:

1. **Every result has a traceable cause.** Click any number and see what moved it.
2. **You can see the world without you.** The engine can run the same world again with one decision removed. I tested
   this: with the same random seed, the two runs differ only by the decision (section 3).
3. **Its accuracy is published.** The simulator is scored against real history, next to simple forecasts, and the
   score is on the page.

**The one change everything depends on.** Today countries don't decide anything; things happen to them at realistic
rates. The plan replaces that with governments that choose from a list of actions, for reasons you can read. You pick
from the same list, at the same cost. Realism and the game need the same piece of work, so it comes first.

**The order.** Fix what's wrong, connect the levers, make one complete playable slice, then deepen every system in
parallel. Section 8 has the phases and section 10 the decisions I need from you.

## 2. What this is up against

I checked the store pages on 25 December 2026.

| Game | What it offers | Rating | What players complain about |
|---|---|---|---|
| [Geoplanetical](https://store.steampowered.com/app/940230/) (Oct 2026) | 212 countries, starts 1 Jan 2026, World Bank and IMF data, laws, opposition play, up to 8 players | 81% of 958 | Doesn't explain causes; the computer's countries are passive |
| [Hegemony](https://store.steampowered.com/app/5531750) (Dec 2026) | 214 countries, 3,126 provinces, 115 areas of law, parliament | 82% of 29 | Too new to say |
| [Global Protocol](https://store.steampowered.com/app/4500270) (Jun 2026) | 221 countries, UN votes, vassals, nuclear war, up to 8 players | 76% of 109 | Wars with no motive (Canada against Cyprus); the UK nukes Luxembourg |
| [Geo-Political Simulator 2027](https://store.steampowered.com/app/5218850) (Nov 2026) | 175 countries, very broad | 57% of 45 | Sudden collapses nobody can explain, crashes, a new full price each year |

By players' accounts, older games fail the same way. In SuperPower 2 a 90% tax has no downside and China nukes Zimbabwe. In Realpolitiks,
Somalia plays like "Germany with a weaker economy". What people praise is also consistent: seeing cause and effect,
real problems specific to a country, wars that cost something, and carrying on in opposition after losing office.

So "all countries, real data, elections" is the entry ticket. This is where we can win:

| Where the others are weak | What we do | Why we can |
|---|---|---|
| "Why did this happen?" | Every number opens into its causes | Events already store their causes |
| "Was it my decision or bad luck?" | Rerun the world without the decision | Same seed gives the identical world |
| Absurd wars and nukes | Governments need a motive, and war rates are checked against history | Event rates are already matched to real datasets |
| Every country plays the same | Start from each country's real problems: patrons, debts, armed groups, ageing, minerals | About 50 real figures per country, plus groups, parties and treaties |
| "Is this realistic?" | A public scoreboard, including where we lose | The backtests exist |

I read a sample of reviews and store pages and played none of these games. I found no game that reruns the world
without your decision, but I can't prove none does.

## 3. Where the simulator stands today

I read all the code, ran the tests, and ran 20 simulated worlds for 30 years each to see where it goes wrong.

**What is already strong**

- About 200 countries, 4,595 provinces, real trade links, religions, ethnic groups, parties, leaders, treaties and wars.
- Started in 2000 and run to 2023, it beats simple forecasts for fertility, life expectancy, schooling and poverty, and
  ties for population.
- It's fast: 28 milliseconds per simulated year, in the browser, nothing to install.
- The same seed always gives the same world. All 36 tests pass.

**What is wrong, with evidence**

| Problem | What I measured | Why it matters |
|---|---|---|
| **The levers aren't connected** | Tripling Turkey's military budget costs nothing. Raising taxes by 10% of GDP changes nothing. | There's no game until this is fixed |
| **Great powers never clash** | No US–China or China–Taiwan crisis in 600 simulated years. The real China–Taiwan rate would give about 56. | The biggest risk in the real world is missing |
| **The same wars every time** | 273 wars started, among only 51 pairs of countries. Russia–Ukraine restarted 31 times, Iran–Iraq 29. | Old disputes drive wars; current interests don't |
| **Odd alliances** | Syria joins the Gulf states' defence pact 40 times. Norway joins the EU's defence clause without joining the EU. | Nobody checks who may join what |
| **Permanent shocks barely spread** | Cut China's productivity by 30% for good, and the rest of the world loses 0.05% after three years | No goods, no commodity prices, no supply chains |
| **Slumps spread too weakly** | A 16% slump in China costs the rest of the world 0.5%, about 0.03% for each 1%. Studies cited by the [IMF](https://www.imf.org/en/publications/wp/issues/2025/01/24/spillovers-from-large-emerging-economies-how-dominant-is-china-561220/index.md) put it at 0.2–0.5% of world output, China included | A crisis abroad should hurt |
| **Too much recession** | GDP shrinks in 25% of country-years; the real figure is 15% | Growth looks worse and jumpier than it is |
| **Overconfident** | Only 36% of real GDP outcomes fall inside the band that should hold 80% | The forecasts can't be trusted as odds |
| **Refugees never return** | Ukraine falls from 38 million to 13–16 million in 20 years | Wrong for every war |
| **Poor data for some key places** | 83% of Taiwan's figures are regional guesses. North Korea and Taiwan have no military. | Taiwan is one of the most important places on the map |
| **An old start** | Data to 2023, with Biden, Sunak and Scholz in office | The world has moved on |
| **Not much happens to you** | A typical country sees 2 events a year | Too quiet to play |

**Fixed since this was written** (same day; same 20 worlds of 30 years unless noted)

| Problem | Before | After | Real world |
|---|---|---|---|
| Raising US taxes by 10% of GDP | No effect | GDP −3.3% in the first quarter, approval −3.5 points; debt 30 points of GDP lower after five years | GDP falls [in the short run](https://www.imf.org/external/pubs/ft/tnm/2014/tnm1404.pdf) |
| Tripling the US army | Free | Debt +19 points of GDP and civil spending −5.5 points after five years | Not compared |
| China–Taiwan crises | 0 | 32 | About 56 at the 1990–2021 rate |
| US–China crises | 0 | 42 | About 19 |
| US–Russia crises | 0 | 9 | About 75: still far too few |
| US–Japan alliance | Missing | In place, with who protects whom | In place |
| China loses 30% of its productivity for good | Rest of the world −0.05% after three years | −2.3%; 0.24% of world output for each 1% | [0.23%](https://www.imf.org/en/Publications/WP/Issues/2016/12/31/China-s-Slowdown-and-Global-Financial-Market-Volatility-Is-World-Growth-Losing-Out-43791) |
| The same wars every time | 273 wars, 51 pairs, Russia–Ukraine 31 times | 510 wars, Russia–Ukraine restarts about 7 times, but Iran–Iraq fight 41 times | 0.82 new wars a year; the model has 0.85 |
| Armies missing | 41 countries, North Korea and Taiwan among them | 4 very small states without a figure | |
| Taiwan's figures that are regional guesses | 83% | None but its UN votes, which it can't cast | |
| Ukraine's people 20 years on | 13–16 million | 26–31 million; refugees fall from 5–7 to about 1 million abroad (6 worlds) | The UN expects 32 million in 2050 |
| The start | End of 2023 | 1 January 2026, with today's leaders, wars, sanctions and election dates | |
| Country-years with shrinking GDP | 25% | 14.9% (40 worlds) | 15% |

The typical GDP error of the backtest, now 2000 to 2025, is 26.8%, level with the simple forecast (26.5%): still no win.
Some things got worse or stay wrong: governments default less often than in reality (3.0 a year against 4.3), the largest
wave of banking crises is smaller (17 countries against 22), Ukraine's economy falls by more than 20% in a single year in
four of six worlds, and US–Russia crises are far too rare. Wars still start from old quarrels rather than from crises:
Iran and Iraq fight too often, while Iran and Israel, who really did in 2024 and 2025, have crises but never a war. That
comes first in phase 1, where governments decide whether a crisis becomes a war.

**The most encouraging test.** I gave Turkey three more years of schooling and ran 24 worlds with and without it. The
effect on GDP after five years was +0.19% every time. Between different worlds, luck alone moves Turkey's GDP by about
6%. A normal experiment would need thousands of runs to find that effect, and this engine needs one pair. That's what
makes "the world without your decision" possible. The effects will get noisier once decisions trigger crises and wars,
and part of the work is keeping them readable.

## 4. The game

### What it feels like

You pick a country and get a one-page briefing built from its data: three problems, three strengths, who your friends
and enemies are, and who keeps you in power. You choose up to three ambitions. Then time runs, by day, week, month or
year, and stops when something needs you.

Most of what reaches you is the ordinary work of government: the budget is due, a coalition partner wants a ministry,
a treaty expires, a bond has to be refinanced, a neighbour invites you to a summit. Some of it is urgent. For every
decision you see the same five things, as in the picture above:

1. What is being decided, in plain words.
2. What your advisers expect, as a range rather than one number.
3. Who is for it and who is against it.
4. What it takes: political capital, money, votes and time.
5. What to do: go ahead, bargain, or leave it.

Later you can open the decision again and see what it really did.

### Seeing why

Click any number and it opens into what moved it. For example, *unemployment 9.1%, up 1.4*:

> +1.2 because Chinese buyers cut their orders. +0.6 from your spending cuts of 2027. −0.4 from the new battery plants.

Each line opens again, back to the event or decision that started it. The same goes for other countries: "why did Turkey
leave the talks?" shows what Turkey wanted, what it was offered and what it feared. Small effects are recorded as each part of the
simulation runs. For big decisions, the game reruns the world without them, because effects that pass through ten other things
can't be added up any other way.

### What limits you

Unlimited power is what makes strategy games dull halfway through. Three limits prevent it:

- **Political capital.** You gain it by winning elections, being popular and handling crises well. You spend it on
  anything somebody opposes. It fades, so you can't hoard it.
- **Votes and vetoes.** Parliament, courts, coalition partners, the army or the ruling party can block you, depending on
  the country's real institutions.
- **State capacity.** A strong state carries out a reform quickly. In a weak one, half the money leaks and it takes
  years. You can build capacity, but slowly.

**Your ministers run whatever you ignore.** You give each ministry an instruction ("keep the deficit under 3%", "stay out
of the Gulf") and it acts on it, using the same decision code as the computer's countries. You can manage everything or
only foreign policy. This keeps a big country from turning into paperwork.

### Who keeps you in power

Every government rests on six to ten groups: voters of each party, the army, the security services, business, unions,
clergy, regions, excluded ethnic groups, the civil service, a foreign patron. Each has a weight, a mood, a list of
wants and a red line. Their weights come from the country's real institutions. In Norway, voters and parties count for
nearly everything. In a military regime, it's the officers.

That gives each country its own way of losing power: an election, a no-confidence vote, a party revolt, a coup, an
uprising, an invasion, or the end of a term limit you failed to change.

**Losing isn't the end.** You continue as the opposition, take over as the next leader, go into exile and plot, switch
country, or just watch. By default you play the state across governments. A harder option ties you to one leader.

### Every country should be a different problem

These come from the data, not from hand-written scripts:

| Playing as | The central problem | Your main tools |
|---|---|---|
| United States | You can do almost anything abroad and almost nothing through Congress | Alliances, the dollar, sanctions, primaries |
| China | Ageing, debt and the Taiwan question under a party that can't be seen to fail | Industrial policy, patience, control |
| Taiwan | Being worth defending and too costly to attack | Chips, reserves, conscription, quiet diplomacy |
| Ukraine | Surviving a war of supplies with partners who may tire | Mobilisation, production, diplomacy, a peace you can sell |
| Saudi Arabia | Oil money now, no oil money later | Oil output, investment, religion, rivalry with Iran |
| Nigeria | A huge young population, weak state, many regions | Federal bargains, security, fuel subsidies |
| Singapore | No land, no resources, two giant partners who dislike each other | Trade, neutrality, talent, reserves |
| Djibouti | Poor and tiny, on a strait everyone needs | Renting bases to rivals, ports, debt |
| Kiribati | The sea is taking your land, but you have a vote and a huge ocean | UN votes, fishing licences, climate law, migration deals |

Small countries are the weak spot of this genre: they get annexed or have nothing to do. Here they trade on what they
really have: location, votes, bases, minerals, neutrality, flags, banks and mediation.

### Goals and how you're judged

There's no "you win" screen. You choose ambitions suited to your country ("lift 10 million people out of poverty", "join
the EU", "survive with your borders intact"). When a government ends, you get its record:

> **Your seven years, against the same world without you.** Income per person 6% higher (likely 3–9%). Life
> expectancy the same. The press is less free. Two crises avoided and one caused. Debt is much higher; your successor
> will deal with it.

Because the comparison is with the same country run by the computer, Chad can score better than the United States.

### Diplomacy

- **Treaties are made of clauses**: tariffs, bases, transit, water, prisoners, debt relief, troops, votes, inspections.
  You see how much the other side values each one and why. Treaties are stored, can be broken, and breaking one
  costs trust everywhere.
- **Crises are climbed one step at a time**: demand, sanctions, threat, show of force, limited force, war, and above that
  the nuclear steps. Each side can go up, hold, go down, or talk in secret. A public threat is stronger, but backing down
  from it costs more at home. You see an estimate of how far the other side will go, and it can be wrong.
- **Institutions matter**: the UN Security Council with real vetoes, IMF loans with conditions, the EU's rules and
  accession, courts, OPEC, climate summits.
- **Quiet tools**: spying to narrow your estimates, cyber attacks, election meddling, arming rebels. Each can be exposed.

### War

War should be a decision you dread. It has aims, supplies, public patience and an end you have to negotiate. You set the
aims, the limits and the priorities; generals handle the units. Details are in section 5.

### Learning it

The first hour teaches through a real situation in an easy country, with "how" and "why" beside each task. Paradox's
own [data on Crusader Kings III](https://www.gamedeveloper.com/design/deep-dive-refreshing-the-crusader-kings-iii-tutorial-mode-through-optimized-ux)
showed that a 67-step tutorial wasn't what kept players. They cut two thirds of it and explained things when
they came up, and so should we.

### Ask: the laboratory

Choose a starting date, force an event ("China blockades Taiwan in March 2028"), and run hundreds of worlds. You see how often it
ends in talks, retreat or war, what it costs whom, and which conditions tip it. Every answer carries the simulator's record on similar
questions, so you know how much to trust it. Watching and playing use the same worlds, so you can step into any of them and take
over.

### Where a language model helps, and where it must not

The game works fully without one. If you turn it on, it may do three things: turn what you type ("offer them our port if
they drop the tariffs") into a proposal, put the engine's decision into words, and write newspaper articles from the
event log.

It never decides what a country does. In [one study](https://arxiv.org/abs/2401.03408) all five models tested escalated
conflicts, and in rare cases used nuclear weapons. Its texts are saved with the game so that replays stay exact, and it
runs on your own key. Players also punish AI writing: strategy games that disclose it are [recommended less
often](https://arxiv.org/abs/2608.11539) (68% of the time, against 86% for games with ordinary procedural generation).

## 5. The world, system by system

For each system: what's wrong today, what we'd build, and how we'd know it's right. Every data source named here was
downloaded or queried from this environment unless I say otherwise. The appendix lists them with their licences.

### The first big exam: the world in 2026

I recommend starting the world on **1 January 2026** for one special reason. In March 2026 the Strait of Hormuz largely
closed. The IMF's [ship tracking](https://portwatch.imf.org/) shows it going from about 80 ships a day in February to
about 3 in March, and still about that in December. Other counts show more
ships, though still some 80% below normal. Oil went from about $71 a barrel in February to about $120 in April.

The simulator would start before that happened. So we can close the strait in the simulated world and compare
what follows with what really followed: oil and gas prices, fertiliser, growth, who got hurt. It's a test on events
the model has never seen, and I know of no other game that has tried one. After that, the crisis also becomes a scenario you can play from any
side.

### Economy and trade

**Today:** one number for all goods. A country's economy grows, slumps and trades, but nobody can run out of gas, cut off
chips or profit from a drought abroad.

**What we'd build**

- **Twelve goods**: oil, gas, coal, staple food, other food, fertiliser, critical minerals, metals, chips, machinery and
  vehicles, other manufactures, arms.
- **World prices** for oil, gas, coal, food, fertiliser and minerals. When supply falls, the price rises until demand fits,
  so everyone feels it.
- **Trade links** for the rest, from [real 2024 trade](https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37)
  between countries. A tariff shifts purchases to other sellers, slowly at first and more over seven to ten years, as
  research on real tariffs finds.
- **Chokepoints**: 28 real straits and canals with their daily traffic. Closing one cuts what can be delivered.
- **Shortages that bite.** An industry short of gas or chips slows down but doesn't stop dead. Germany cut its gas use by about 20% in
  2022 and still grew.
- **Reserves in the ground** that run down, for oil, gas and 90 minerals.
- **Factories you can attract**, with money, time and risk. No open data on chip plants or industrial policy exists,
  so those start from estimates, marked as such.

I had this tested for speed: the goods model adds 2 to 3 milliseconds per simulated year. It's cheap.

**How we'd know:** the 2026 closure, the 2022 gas crisis, and the 2018 and 2025 tariffs. Also a slump in China should
cost the world what the studies say.

### Money, budgets and debt

**Today:** taxes and spending do nothing, there are no exchange rates, and banks arrive with PR 16.

**What we'd build**

- **A real budget**: defence, health, education, social protection, infrastructure, everything else, and interest. Health and
  schooling pay off years later. Cuts hurt now.
- **A central bank** that sets rates, more or less independent of you. Printing money works until it doesn't.
- **Exchange rates**: floating, pegged or shared like the euro, with reserves that can run out. Currency crises
  should hit about 1.4% of country-years, the real rate since 2000 (calculated from World Bank rates).
- **Lenders with opinions**: credit ratings, IMF programmes with conditions, Chinese loans, defaults with long
  memories.
- **Sanctions on money**, including frozen reserves.

**How we'd know:** the frequency of recessions, currency crises and defaults; whether cuts and stimulus move output by
the amounts in published studies.

### Energy, climate, disasters and disease

*Built in December 2026, in a simpler form, along with migration, ageing and states that end: see DESIGN.md §3.1, §3.7 and §3.16. Energy
is still open.*

**Today:** none of it exists, except an oil price that wanders at random.

**What we'd build**

- **An electricity mix** per country. Solar gets about 20% cheaper each time the world's total doubles, so it spreads
  by itself, and oil states see the end coming.
- **Warming** that follows from the world's emissions, using published temperature paths for each country to 2100.
- **An honest answer about damage.** Economists don't agree. At 3 °C, serious estimates run from about 3% of world output
  to well over 20%. A widely used 2024 study was [retracted in December 2025](https://retractionwatch.com/2025/12/03/authors-retract-nature-paper-projecting-high-costs-of-climate-change). We'd use a middle estimate and let you choose a
  lower or higher one.
- **Disasters at real rates**: about 163 floods, 110 storms, 27 earthquakes and 16 droughts a year. Damage depends on
  how rich and well prepared a country is.
- **Epidemics**: one on the scale of COVID roughly once in 59 years, by [one team's estimate](https://sciencedaily.com/releases/2021/08/210823151033.htm),
  spreading along travel and trade links.

**How we'd know:** disaster deaths and losses against real totals; emissions and temperature inside published
ranges.

### Technology

**What we'd build:** know-how in five fields (energy, computing and AI, medicine, military, space) that grows with
research spending and spreads through trade, study abroad, allies and spying. Chips are a chain: design, machines, factories
and materials are each controlled by a few countries, and each can be cut off. AI raises productivity, displaces work
and changes war, but nobody knows by how much. So it runs as a setting with a slow, a middle and a fast path, clearly
labelled as an assumption.

**How we'd know:** catch-up of real countries since 2000 and the real spread of nuclear weapons. AI's future can't be
tested, and the app will say so.

### Politics at home

**Today:** each country has a democracy score, an approval rating and party shares. Elections fall on random dates, governments
lean left or right at random, and there's nobody to persuade.

**What we'd build**

- **Ten power groups per country, from real measurements.** The [V-Dem](https://www.v-dem.net/) project already rates which
  groups each government depends on, up to 2025, for 172 of our 200 countries. We fold them into ten: ruling party,
  army, civil service, business, clergy, ethnic and local leaders, urban middle class, urban workers, rural people, and a
  foreign patron. The army matters about four times as much in dictatorships as in liberal democracies, and that comes straight
  from the data.
- **One rule for staying in power.** Each group's mood follows policy, its own economic fortunes and the favours it gets. The
  same moods feed every way out: the election, the no-confidence vote, the coup, the uprising. An uprising wins only if
  the soldiers have had enough too.
- **Real parliaments**: seats by party for 153 countries and the next election date for 196, from the world's parliaments'
  own [database](https://data.ipu.org/).
- **Laws that need votes.** A law passes only if everyone with a veto prefers it to what exists now. A decree gets
  round that but costs you the courts and the civil service.
- **About 40 laws and policies** with real starting positions: tax, health, pensions, conscription, abortion, same-sex
  marriage, the death penalty, press freedom, immigration, carbon price. No single dataset has them all, and I found
  none for immigration, so part of this is hand work.
- **A cabinet** of ministers with skill, loyalty and a following. Sacking one has a price.
- **Term limits** you can respect or try to break.
- **A free press or not.** A muzzled press protects you from scandals and hides problems from you as well.
- **Regions and ethnic groups**, already in the model, become partners you can include, pay, ignore or repress.

**How we'd know:** how leaders leave office compared with the real record, coups per year, and elections held on time.
One useful check from history: of 303 dictators who were forced out, only 32 fell to a popular uprising. Most fell to people
close to them.

### People, migration and opinion

**Today:** births, deaths, schooling, religion and poverty are strong. Refugees leave and never return.

**What we'd build**

- **Migration that goes both ways**: work, study, family and war, along existing communities abroad, with money sent
  home. Refugees return after peace, more if they left recently. The UN's table of who lives where blocks automatic
  download, so I'd need to get it by hand.
- **Generations with different values** on religion, nation, trust and democracy. People keep much of what they learned
  young, so countries change as generations replace each other. Survey data here has strict terms, so we'd use at most
  national averages, after checking.
- **Cities**: urbanisation, housing and jobs for the young. A large, idle young population makes unrest more likely.
- **Ageing** that hits budgets, armies and growth.

**How we'd know:** UN population figures, refugee returns after past wars, and how attitudes really changed since 1990.

### War

**Today:** two countries fight along a border according to their overall strength. The stronger one always attacks.
There's no navy, no air force, no supply, no ammunition, and no terrain.

**The key finding.** I had a simple model fitted to 366 real battles from 1914 to 1982. Knowing only who had more forces
barely beats a coin toss at naming the winner (a score of 0.56, where 0.5 is chance and 1 is perfect). Adding prepared defences, terrain, air power,
surprise and troop quality raises it to 0.73. So those matter more than size, and even then war stays uncertain. The
game should feel like that.

**What we'd build**

- **Forces by type**: troops, reserves, armour, air, air defence, navy, sealift, missiles and drones, ammunition, and quality.
  They're built by spending and industry and lost in fighting. Equipment since 2014 is an estimate (old counts plus known
  deliveries), and the app will say so.
- **Honest budgets.** A dollar buys more soldiers in some countries. By [one published estimate](https://militaryppp.com/)
  China's real military spending is 63% of America's instead of 35%, and Russia's 44% instead of 20%.
- **Fronts, by province**, with roads and terrain. Most move one to three kilometres a month, as in Ukraine now. A
  few break open when the defender has no depth or reserves, as at Kharkiv in 2022.
- **Reach**: bases, host countries, fuel and ships decide where you can fight. A landing needs control of the air and sea
  and enough ships for the first wave.
- **Blockades** that close real straits. Taiwan has gas for about ten days, and oil and coal for 7 to 20 weeks
  ([a 2025 war-game study](https://www.csis.org/analysis/lights-out-wargaming-chinese-blockade-taiwan)). A blockade is a clock, for both sides.
- **Allies who may not come.** By one count, allies honoured their promises 66% of the time before 1945 and only 22% in
  1945–2003. Promises become directed (who protects whom) and get a credibility you can raise with bases and troops, or lose
  by backing down.
- **Endings.** Wars end as both sides come to agree about who is winning, or run out of means. About half end within a year;
  the rest tend to drag on. You negotiate land, prisoners, sanctions, guarantees and money.
- **The bill**: a country fought over loses about 30% of its output after five years, refugees leave, some come back, and
  veterans vote.
- **Nuclear weapons** as a ladder of posture and signals. Use stays extremely rare, and the consequences are world-changing.
- **Civil wars and armed groups** with patrons, money from drugs or minerals, and territory they really run.

**How we'd know:** replay wars it wasn't tuned on. Fast wins: 1967, 1991, 2003, Karabakh 2020. Stalemates: Iran–Iraq, Ukraine.
At sea: the Falklands, the Red Sea, Hormuz. It has to beat "the stronger side wins" on winner, length, losses and land.

### Diplomacy, alliances and secret services

**Today:** relations drift, pacts and sanctions appear at realistic rates, and nobody intends anything.

**What we'd build**

- **Interests you can read.** Each government has goals (security, growth, staying in power, status, ideology) and a view
  of each other country. "Why won't they sign?" always has an answer.
- **Rivalry through reach and promises**, as in section 6, so that great powers meet in third countries.
- **Alliances up to date.** Our data ends in 2018 with a few additions, so we'd add what came later: Sweden in NATO, Russia–North
  Korea 2024, Saudi Arabia–Pakistan 2025, France–Poland 2025. And we'd fix a bug: our import drops treaties where only
  one side promises to defend the other. That's why the United States and **Japan aren't allies** in the simulator today.
- **Commitments that aren't treaties**, like America's to Taiwan and Israel, as a separate, weaker kind.
- **About 80 live territorial disputes**, reviewed by hand.
- **Real arms deals**: 5,027 of them since 2016, so buying weapons creates dependence.
- **Troops and bases abroad**, for 173 countries that send them.
- **Sanctions that usually fail.** About 30% reach their aim. They hurt both sides, leak through third countries, and
  bite harder with company.
- **Secret services** that buy you better estimates, or do things you can deny until you can't.

**How we'd know:** crises among great powers at the real rate, how often crises become wars (7.5%), alliance changes, and
votes in the UN.

## 6. How it works underneath

*This section is for whoever builds it. Skip to section 7 if you like.*

### One list of actions, shared by everyone

Everything a government can do becomes an entry in one list:

```ts
interface Action<A> {
  id: string;                                          // 'budget.tax', 'crisis.threaten', 'treaty.offer'
  check(w: World, who: number, a: A): Reason[];        // why it isn't allowed, in words; empty = allowed
  cost(w: World, who: number, a: A): Cost;             // political capital, money, capacity, days
  value(w: World, who: number, a: A): Term[];          // what it's worth to this government, term by term
  apply(w: World, who: number, a: A): void;            // changes policy fields and records the cause
}
```

- **The computer's countries** score the actions open to them and pick one, with some randomness. "Do nothing" usually
  wins. The terms in `value` are the explanation you read when you ask "why did they do that?".
- **You** send the same action from the screen. There are no special powers and no hidden bonuses.
- **Your ministers** are the same code with your instructions added.
- **Randomness stays in fixed order.** Every country draws the same random numbers whatever happens, as today. This is
  what keeps two runs comparable.

Every place where the engine now acts on a country's behalf moves into this list: tax and spending drift, defaults,
mobilisation, starting and joining wars, peace terms, sanctions, pacts, joining and leaving organisations, sharing
power with ethnic groups, succession and coalitions.

### Keeping it realistic when countries choose

1. Fit the weights in `value` to history first (which pairs of countries fought, sanctioned, allied, 1946–2014) with
   ordinary logistic regression. That needs no simulation. A 1999 paper argues a simple model like this misses strategic
   behaviour; [a later reply](https://pure.psu.edu/en/publications/in-defense-of-comparative-statics-specifying-empirical-tests-of-m/)
   finds it performs almost the same.
2. Then tune only 8–12 constants in simulation, so that wars, crises, sanctions and pacts happen as often as in the
   real world. One round of 200 settings with 50 worlds each takes about 1.1 hours here.
3. Fit on data to 2007 and test on 2008–2023, so we don't fool ourselves.

**Great powers.** A crisis today needs two countries to be close to each other. The new rule: they are neighbours, or
one of them can project power that far, or one has promised to protect the other's target. The third part is what
brings the United States into Taiwan. With major powers included, that rule covers 82% of the pairs that had real
disputes in 1990–2014; being neighbours alone covers 66%. The rest keep a small chance.

### Time

| Step | What runs |
|---|---|
| Day | Crises, battles, votes, elections, deadlines: only when one is active |
| Month | Every government reviews its agenda; diplomacy; war; prices |
| Quarter | The economy |
| Year | Population, education, religion, technology, climate |

### Saves, rewind and "without you"

- Your decisions are stored as a list (day, country, action, details). World = start data + seed + that list, so any
  moment can be rebuilt exactly.
- Snapshots every few years make rewinding quick. Replaying 300 years takes 8 seconds today.
- "Without you" replays the same list minus your entries, with the computer deciding instead.
- **Forecasts** run pairs of futures, with and without the decision, on spare processor cores. The first answer comes
  from a few pairs and the range sharpens while you read. A five-year future takes about 0.15 seconds now. The budget
  is 100 milliseconds per simulated year once everything is added.

**Staying in TypeScript.** I had this tested: compiling the hot part to WebAssembly helps a single calculation 2 to 7
times, but no one function takes more than 9% of the time, so the gain overall would be small. Using four cores gives
2.35 times the speed for little work.

## 7. The reality scoreboard

This page is what separates a realistic simulator from one that says it is. It runs automatically on every change,
and no change may make it worse without a written reason.

| # | What we compare | Real figure or simple forecast to beat | Today |
|---|---|---|---|
| 1 | GDP after 25 years (2000 to 2025), typical error | 26.5% (assume world-average growth) | 26.8% (to 2023: 30.0% before [PR 16](https://github.com/MeetToast5578/World-Politics-Sim/pull/16)) |
| 2 | Share of real outcomes inside our 80% band | 80% | 49% |
| 3 | Share of country-years with shrinking GDP | 15% | 14.9% |
| 4 | Population after 25 years, typical error | 7.9% (constant growth) | 8.2% |
| 5 | Democracy score error | 0.07 (assume no change) | 0.10 |
| 6 | Crises between major powers | 0.16 a year (1990–2021) | 0.09 a year |
| 7 | All international crises; share that become full wars | 3.75 a year; 7.5% | 3.7 a year; share not measured |
| 8 | Coup attempts | 2.2 a year in the 2010s, 3.3 in 2020–25 | 2.8 a year |
| 9 | War sizes | Many small wars, a few huge ones, with a [known pattern](https://arxiv.org/html/2503.03945v1) | not measured |
| 10 | Battle deaths by country and month | Repeating the last 12 months, which won the [ViEWS forecasting contest](https://viewsforecasting.org/leaderboard/) | not measured |
| 11 | How a slump in China spreads | 0.2–0.5% of world output for each 1% | 0.24% |
| 12 | Live questions on forecasting sites | The sites' own odds | not measured |

**An honest claim to aim for** is "beats simple forecasts on most of twelve measures, with odds you can trust". Nobody can
honestly claim to predict wars: in row 10, no submitted model beat simply repeating last year.

## 8. The order of work

Each phase ends with something you can see and a test it must pass. I don't move on until it passes.

### Phase 0: fix the ground

- Merge [PR 16](https://github.com/MeetToast5578/World-Politics-Sim/pull/16) (banking crises). It already improves the GDP
  error from 30.0% to 26.7%.
- Fix the faults in the appendix: who may join which alliance, refugees who return, wars restarted by old grudges,
  election dates, the missing armies, Taiwan's data.
- Move the start to **1 January 2026**, with today's leaders and wars. Keep 2000 and 2010 for testing and as scenarios.
  A "Today" start follows later (appendix C).
- Run tests and the scoreboard automatically on every change. Today there's no automatic check at all.
- Split the five files that every feature has to touch, so that many agents can work at once. *(Only the data lists are
  split off so far; the engine files follow when several agents need them at the same time.)*

**Done when:** no alliance breaks its own membership rules in 600 simulated years, Ukraine's refugees partly return after
peace, recessions fall from 25% to under 18% of country-years, and Taiwan has real data.

**Result (25 December 2026): passed.** No broken membership rule in 1,440 simulated years; four in five of Ukraine's
refugees are back or settled after 20 years; output shrinks in 14.9% of country-years; only one of Taiwan's 86 figures is
still a guess. The scoreboard runs on every pull request.

### Phase 1: governments that decide

- The shared action list, with the first 25 or so actions: tax, spending by area, interest rates, military budget,
  sanctions, treaties, crisis steps, mobilisation, peace offers.
- Connect the levers: taxes and spending affect growth, debt, services and approval, after realistic delays.
- Great-power rivalry through reach and promises rather than distance.
- "Why?" on every decision by every government.

**Done when:** tripling the military budget visibly hurts something; China–Taiwan and US–China crises happen at close to
their real rate; event rates and the scoreboard are no worse than before.

**Done so far.** Crises are now decided month by month: governments threaten, move armies, talk or give in, and every war
between states starts as a crisis that nobody stopped. The choices are fitted to the 201 pairs of countries in real crises
since 1990 ([design, section 3.5](DESIGN.md)). In 600 simulated years China and Taiwan have 37 crises (real rate: 56) and four wars, and
Iran and Iraq fight 11 times instead of 41. While checking it I found Australia counted three times over in the data, as the
world's third-largest economy; it is fixed.

Governments also make a budget every January now, the way 151 real governments have since 1990. Before, a surplus or deficit
of the first year lasted for ever. From 2000 to 2025 public debt now misses by 23 points of GDP instead of 33 (25 if nothing
changed), and five years ahead the large countries' debts come close to the IMF's own forecast. A government that sees more
danger spends more on its army, by the amount found in 165 real countries.

There is now one list of 19 actions ([design, section 3.14](DESIGN.md)): taxes, civil spending, army, default, sanctions, pacts,
treaties, organisations, threats, crisis choices, wars, peace offers and sharing power with ethnic groups. The engine can already hand
a country to a player, and orders are saved and replayed. The buttons come in Phase 2. Interest rates, spending by area and
talks with rebels are still missing.

Every decision now answers "Why?" in the news, with the reasons that made it likelier or less likely, and every country explains
its budget ([design, section 3.15](DESIGN.md)). That ends Phase 1, except for the missing actions above, which move to Phases 2 and 3.

### Phase 2: the first playable version

- Pick a country, get a briefing, choose ambitions.
- The decision screen from the picture, the inbox, ministers with instructions, power groups, elections, losing office.
- Forecasts, and "the same world without you" at the end of a government.
- Works on a phone. (The map already moves by touch.)

**Done when:** you can play ten years as five very different countries (I suggest the United States, Taiwan, Nigeria,
Saudi Arabia and Singapore), something meaningful asks for you at least once a month, and no single strategy wins
everywhere. This is the point to stop, play it and change the plan.

### Phase 3: depth, in parallel

Five teams of agents, each on its own part of section 5: goods and energy; war; domestic politics; diplomacy,
institutions and intelligence; money and crises.

**Done when:** each part passes its own check against history and the whole scoreboard hasn't got worse.

### Phase 4: the long future

Climate, disasters and epidemics; technology and AI; how each generation thinks; migration.

**Done when:** a run to 2075 stays inside the published UN and climate ranges, and the bands on the scoreboard hold
60–80% of real outcomes.

### Phase 5: finish and share

Scenarios (Cold War tension, "what if" questions, live 2026 crises), Ask mode, the public scoreboard page, country
histories, the optional language model, sound and art, modding by editing data files. Playing with friends becomes
possible because every decision is a stored list, but I'd leave it until the single game is great.

## 9. How a swarm builds this

You said to use many agents. They only help if they don't trip over each other, so:

1. **Clear the bottleneck first.** Every feature today edits the same five files (the state, the parameters, the main
   loop, the event texts, the country panel). Phase 0 splits them so each system has its own folder: state, rules,
   actions, texts, screen, data and tests.
2. **One agent, one system, one branch, one pull request.** Each gets a brief with its data, its history check and the
   files it may touch.
3. **The scoreboard is the referee.** A change that makes the world less realistic doesn't get merged, however good the
   code looks.
4. **A second agent tries to break each change** before you see it. It looks for ways to exploit the game and for
   countries behaving absurdly.
5. **Robot players.** Agents play whole games as different countries with simple greedy strategies. If "raise taxes to 90%"
   wins, the model is wrong and it gets fixed.
6. **One integrator** merges in order and handles the save format, so that old saves keep working.

Phase 1 is mostly one careful piece of work and gains little from a swarm. Phase 3 is where it pays off.

## 10. Decisions I need from you

I've marked what I'd do. If you just say "go", I'll follow these.

| Question | My recommendation | Why |
|---|---|---|
| Merge PR 16 first? | **Yes** | It's finished and improves accuracy |
| Start date? | **1 January 2026** | The data exists for most countries |
| Play the state or one leader? | **The state**, with "one leader" as a harder option | Losing an election shouldn't end your game |
| Real politicians? | **Named only while in office at the start.** Their successors are invented, and scandals happen only to invented people | Avoids making false claims about real people |
| Language model? | **Optional and late** | The game must be good without it |
| Free, or for sale one day? | **Free and without ads**, for now | Some of the best datasets aren't allowed in a commercial product (appendix B). If you may sell it, tell me before Phase 0 and I'll pick others |

## What I would not do

- **3D units and tactical battles.** Others do that better, and it isn't what makes this special.
- **A language model running the countries.** It can't be repeated exactly, it costs money on every turn, and in tests it
  escalates.
- **Scripted history.** The world starts real and then anything can happen.
- **Multiplayer before the single-player game works.**
- **National stereotypes as traits.** Groups act through power, money, history and place, as the project already does.

## The main risks

| Risk | What I'd do about it |
|---|---|
| It becomes a spreadsheet instead of a game | Play the Phase 2 version before building any more depth |
| Too many moving parts, and nobody can explain a result | Every change must store its cause, or it isn't merged |
| Choosing governments break the realistic event rates | Tune a few constants after each change; the scoreboard blocks the rest |
| It gets slow | A fixed budget of 100 ms a year, measured on every change |
| False confidence | Show ranges, publish the misses, say which figures are guesses |

## Appendix A: what to fix first

Found by running the simulator and then traced to the code. ✅ = fixed on 25 December 2026; line numbers are from before.

| Fault | Where | Fix |
|---|---|---|
| ✅ Taxes and spending have no effect | `systems/economy.ts:143-147`: spending is set to revenue minus a fixed balance | A real budget with effects on growth, services and mood |
| ✅ Military spending is free | `systems/economy.ts:156`: it builds the army but isn't in the budget | Make it a budget line |
| ✅ Great powers can't have crises | `systems/diplomacy.ts:214`: countries must be close | Reach and promises (section 6) |
| ✅ Old grudges drive wars | `systems/conflict.ts:79-86` | A current motive: territory, regime, fear, an ally |
| ✅ The stronger side always attacks | `systems/conflict.ts:515-516` | The side that wants change attacks; the target may be the stronger one |
| ✅ Anyone can join a pact | `systems/diplomacy.ts:229-243` | Membership rules by organisation and region |
| ✅ US treaties with Japan, Pakistan and Turkey are dropped | `scripts/build-data.mjs:250` keeps only those who promise to defend | Keep every member, and store who protects whom |
| ✅ Refugees never return, and those from islands disappear | `systems/conflict.ts:452-458` | Return flows; routes by sea |
| ✅ Random election dates (leanings are real for 114 countries, drawn for the rest) | `systems/politics.ts:68-69` | Real dates and parties |
| ✅ (4 small ones left) 41 countries have no military, North Korea and Taiwan among them | `systems/economy.ts:59-60` treats missing as zero | Other sources, and say "unknown" where none exist |
| ✅ The Gaza war counts as a civil war inside Israel, so a second Palestine appears in about a quarter of runs | Conflict data import | Treat it as a war between Israel and Palestinian armed groups |
| ✅ Rebuilding the data fails today | Two sources now refuse the script. The alliance site works with a normal request header; Harvard's Dataverse was refusing everything on 25 December | Fix the header, keep our own copies |
| ✅ The map can't be moved by touch | Only mouse events are handled | Touch gestures |

## Appendix B: the data

"Not checked" means I haven't confirmed the licence. Our use is fine for a free project in every case marked
non-commercial, but not if the game earns money, and one source counts a site with ads as commercial.

| Source | What it gives | Licence |
|---|---|---|
| BACI trade by product (CEPII) | Who sells what to whom, 226 economies, 2022–24; older files for 2000 and 2010 | Open (Etalab 2.0) |
| World Development Indicators (World Bank) | GDP for 199 countries in 2025, population for 218, military spending 151, reserves 138. Inequality is thin: use the latest survey since 2019 | Open |
| IMF World Economic Outlook, exchange rates, government spending | 2025 for ~195 countries; spending by function for 90 | **Permission needed if commercial** |
| BIS | Central bank rates for 38 areas, exchange rates for 173, to December 2026 | Free if users aren't charged for it |
| USGS minerals 2026 | Output and reserves of 90+ minerals | Public domain |
| Our World in Data and Ember | Oil, gas, coal, electricity mix, ~200 countries | Open |
| FAOSTAT and USDA | Food production, trade and grain stocks | Open |
| IMF PortWatch | Daily ships through 28 chokepoints, to December 2026 | Not checked |
| WITS tariffs | Tariffs of 140 countries, 2023 | Not checked |
| World Bank climate | Temperature paths to 2100 for 246 areas, four scenarios | Not checked |
| INFORM, EM-DAT | Disaster risk and history | Open; **EM-DAT non-commercial** |
| Epoch AI, ETO, UNESCO | Computing clusters, chip supply chain, research spending | Open |
| SIPRI military spending, arms transfers | 168 countries to 2025, including Taiwan; no data for North Korea, Syria, Eritrea and Cuba | **Non-commercial only**; even a site with ads counts as commercial |
| Global Military Spending Dataset | Fills 15 of our 41 gaps, North Korea and Taiwan among them | Not checked |
| COW military capabilities v7 | Troops for 195 states to 2022 | Research use, not checked |
| rDMC equipment counts | Tanks, aircraft, ships, submarines for 170 countries, but only to 2014 | **No licence stated**; ask the author |
| FAS and Our World in Data | Nuclear warheads to 2026 | Open |
| International military deployments (IMDT) | Who has troops where, 1962–2022 | Open |
| ATOP alliances | Defence treaties to 2018, newer ones added by hand | Research use |
| GRIP roads, WorldClim elevation, shipping lanes | Terrain and routes | Open, one not checked |
| V-Dem v16 | Democracy, institutions and power groups, 179 countries to 2025 | Open, share alike |
| IPU Parline | Parliament seats, terms, next elections | **Non-commercial.** The CIA Factbook's final edition is a free but messier fallback |
| WhoGov v4 | 5,599 ministers in 171 countries, 2025 | Ask the authors |
| V-Party, PartyFacts | What parties stand for, to 2019 | Not checked |
| Powell and Thyne | Coups to August 2026, leaders, elections | None stated |
| Comparative Constitutions Project | Term limits, 197 countries, 2023 | Not checked |
| OpenSanctions, EU sanctions map | Sanctions in force | **OpenSanctions non-commercial** |

**Avoid:** the Global Macro Database (its licence forbids use in products), Global Trade Alert (non-commercial), and the
widely shared "national IQ" tables, for the reasons already given in REALISM_PLAN.

**Couldn't reach from here:** UN migrant stocks, UN voting records, the World Values Survey, and lists of chip factories.
Some need a form or a manual download.

## Appendix C: the world to start from

**1 January 2026 is the main start.** Most sources reach 2025, and 2026 stays free as a test. A second start, **"Today"**, comes
later as a hand-made update, because so much changed in 2026: the Iran war and the Hormuz closure, Maduro's capture, new
governments in the United Kingdom, Hungary, Israel and elsewhere. Most of my notes on 2026 come from Wikipedia, so every item
would be checked against a second source before it goes in.

For January 2026 the data must also include: Merz, Carney, Takaichi and Lee in office; al-Sharaa in Syria; about
19% of Ukraine under Russian control; the ceasefire in Gaza; Goma and Bukavu held by M23; the RSF in El Fasher; Indonesia in
BRICS; Bulgaria in the euro; and Mali, Niger and Burkina Faso out of ECOWAS.

## Appendix D: how I got the numbers

- I read all of the code and documents, ran the tests (36 of 36 pass) and the speed test, and opened the app.
- Problem rates come from 20 simulated worlds of 30 years each. The spill-over figures come from 4 pairs of runs per shock,
  and the schooling test from 24 pairs over five years.
- Five research agents tested data sources and read the literature. I rechecked the claims that decide something: the
  competitors on Steam, the Hormuz traffic, the missing US–Japan treaty, the blocked downloads and the retracted climate study.
  The others, including most figures from academic papers, come from abstracts or summaries and should be
  checked again before they become parameters.
- The war model and the goods model were tried as small experiments outside the project. Neither is in the simulator yet.
