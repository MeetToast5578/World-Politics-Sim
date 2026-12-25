// Data ingestion: downloads public datasets and writes the baseline world used by the engine.
//   public/data/world.topo.json   province geometry (Natural Earth 1:10m admin-1, simplified, public domain)
//   public/data/baseline.json     countries, regions, sourced indicators, fitted regressions
// Every country field is {v, y, s}: value, reference year, source id (see SOURCES).
// Run: npm run data                 -> baseline.json (reference year 2023) + world.topo.json
//      npm run data -- --year 2000   -> baseline-2000.json (for backtesting; same geometry and entities)
// Needs network; raw downloads are cached in .cache/.
import fs from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import readline from 'node:readline';
import path from 'node:path';
import zlib from 'node:zlib';
import { topology } from 'topojson-server';
import { neighbors, feature, quantize } from 'topojson-client';
import { geoArea, geoLength, geoCentroid } from 'd3-geo';
import { flagColours } from './flags.mjs';
import { buildProvinces } from './provinces.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CACHE = path.join(ROOT, '.cache');
const OUT = path.join(ROOT, 'public', 'data');
fs.mkdirSync(CACHE, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const yearArg = process.argv.indexOf('--year');
const REF_YEAR = yearArg > 0 ? Number(process.argv[yearArg + 1]) : 2023; // reference year; older observations accepted back to MIN_YEAR
const MIN_YEAR = REF_YEAR - 8;
const OUT_NAME = REF_YEAR === 2023 ? 'baseline.json' : `baseline-${REF_YEAR}.json`;
// Growth volatility window: the 20 years before the reference year, excluding the 2020 COVID shock.
const VOL_TO = Math.min(REF_YEAR - 1, 2019), VOL_FROM = VOL_TO - 19;
const AGE_GROUPS = ['0004', '0509', '1014', '1519', '2024', '2529', '3034', '3539', '4044', '4549', '5054', '5559', '6064', '6569', '7074', '7579', '80UP'];
const EARTH_R_KM = 6371.0088;

const SOURCES = {
  EPR: { name: 'Ethnic Power Relations 2021 and GeoEPR 2021 (Vogt et al. 2015, ETH Zürich)', url: 'https://icr.ethz.ch/data/epr/', license: 'Free for research and non-commercial use with citation' },
  NE: { name: 'Natural Earth 1:50m Admin 0 Countries (v5.x)', url: 'https://www.naturalearthdata.com/', license: 'Public domain' },
  WDI: { name: 'World Bank, World Development Indicators', url: 'https://data.worldbank.org/', license: 'CC BY 4.0 (some third-party series, e.g. SIPRI military data, carry their own terms)' },
  WGI: { name: 'World Bank, Worldwide Governance Indicators', url: 'https://www.worldbank.org/en/publication/worldwide-governance-indicators', license: 'CC BY 4.0' },
  IMF: { name: 'IMF DataMapper (World Economic Outlook / Fiscal Monitor)', url: 'https://www.imf.org/external/datamapper/', license: 'IMF copyright, reuse with attribution per IMF terms — verify before redistribution' },
  WD: { name: 'Wikidata, basic form of government (P122)', url: 'https://www.wikidata.org/', license: 'CC0' },
  NE_EST: { name: 'Natural Earth POP_EST / GDP_MD attribute (fallback)', url: 'https://www.naturalearthdata.com/', license: 'Public domain' },
  IMPUTED: { name: 'Imputed: median of countries in the same World Bank region', url: '', license: 'Model assumption' },
  DERIVED: { name: 'Derived from geometry (Natural Earth 1:50m)', url: '', license: 'Public domain' },
  ARCHIGOS: { name: 'Archigos 4.1, a data set on leaders 1875-2015 (Goemans, Gleditsch & Chiozza 2009)', url: 'http://ksgleditsch.com/archigos.html', license: 'Free for research with citation' },
  IMF_IMTS: { name: 'IMF International Trade in Goods (IMTS), exports FOB by partner', url: 'https://data.imf.org/', license: 'IMF terms: free reuse with attribution' },
  GFDD: { name: 'World Bank Global Financial Development Database, banking crisis dummy GFDD.OI.19 (from Laeven & Valencia 2018)', url: 'https://www.worldbank.org/en/publication/gfdr/data/global-financial-development-database', license: 'CC BY 4.0' },
  WPP: { name: 'UN World Population Prospects 2024, demographic indicators, medium variant', url: 'https://population.un.org/wpp/', license: 'CC BY 3.0 IGO' },
  HDR: { name: 'UNDP Human Development Report 2025, composite indices time series (mean and expected years of schooling, from Barro-Lee, UNESCO UIS and others)', url: 'https://hdr.undp.org/data-center/documentation-and-downloads', license: 'CC BY 3.0 IGO' },
  HCI: { name: 'World Bank Human Capital Index (harmonised test scores, Patrinos & Angrist)', url: 'https://www.worldbank.org/en/publication/human-capital', license: 'CC BY 4.0' },
  FLAGS: { name: 'Flag images, flagcdn.com (rendered from Wikimedia Commons flags), used only to derive map colours', url: 'https://flagcdn.com/', license: 'Public domain (national flags)' },
  VDEM: { name: 'V-Dem v14 via Our World in Data: Electoral Democracy Index, Regimes of the World', url: 'https://ourworldindata.org/democracy', license: 'CC BY-SA 4.0 (V-Dem); derived fields of baseline.json inherit share-alike' },
  WRP: { name: 'World Religion Project, national data (Maoz & Henderson 2013), via Correlates of War', url: 'https://correlatesofwar.org/data-sets/world-religion-data/', license: 'Free for research use with citation (COW terms)' },
  PROXY: { name: 'Proxy: composition of a named related state (documented in DATA_SOURCES.md)', url: '', license: 'Model assumption' },
  CIA_WFB: { name: 'CIA World Factbook (South Sudan religion shares)', url: 'https://www.cia.gov/the-world-factbook/', license: 'Public domain' },
  ATOP: { name: 'Alliance Treaty Obligations and Provisions (ATOP) 5.1, Leeds et al.', url: 'http://www.atopdata.org/', license: 'Free for research use with citation (ATOP terms)' },
  UNGA: { name: 'UN General Assembly ideal points (Bailey, Strezhnev & Voeten), Harvard Dataverse doi:10.7910/DVN/LEJUQZ', url: 'https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910/DVN/LEJUQZ', license: 'CC0' },
  MID: { name: 'Correlates of War Dyadic Militarized Interstate Disputes 4.03 (to 2014)', url: 'https://correlatesofwar.org/data-sets/mids/', license: 'Free for research use with citation (COW terms)' },
  UCDP: { name: 'UCDP/PRIO Armed Conflict Dataset v26.1 and UCDP Battle-Related Deaths Dataset v26.1', url: 'https://ucdp.uu.se/downloads/', license: 'CC BY 4.0' },
  UNHCR: { name: 'UNHCR Refugee Data Finder: refugees and others in need of international protection, by origin and host', url: 'https://www.unhcr.org/refugee-statistics/', license: 'CC BY 4.0' },
  ORGS: { name: 'Membership pages of the EU, African Union, ECOWAS, ASEAN, Mercosur, OPEC, OECD, BRICS and SCO (curated, see build script)', url: 'https://au.int/en/member_states/countryprofiles2', license: 'Facts cited' },
  SIPRI: { name: 'SIPRI Yearbook 2023: World nuclear forces; SIPRI Fact Sheet: Trends in World Military Expenditure 2024 (Taiwan)', url: 'https://www.sipri.org/yearbook/2023/07', license: 'Facts cited (list of nuclear-armed states, one budget figure)' },
  WMEAT: { name: 'US State Department, World Military Expenditures and Arms Transfers 2019 (North Korea; as reported by The Asia Business Daily)', url: 'https://cm.asiae.co.kr/en/article/2020011010545240444', license: 'Fact cited' },
  CURATED: { name: 'Curated from official sanctions lists (OFAC programmes, EU Sanctions Map, UK sanctions list, UN SC committees)', url: 'https://sanctionsmap.eu/', license: 'Facts compiled for this project' },
};

// --- Sanctions programmes (curated; the Global Sanctions Data Base requires registration) ---------------
// Only programmes with sectoral or economy-wide measures (plus Myanmar's post-2021-coup measures) are listed.
// intensity 1 = sectoral/comprehensive, 0.4 = targeted (individuals, arms, specific firms). 'UN' = all UN members.
const EU27 = ['AUT', 'BEL', 'BGR', 'HRV', 'CYP', 'CZE', 'DNK', 'EST', 'FIN', 'FRA', 'DEU', 'GRC', 'HUN', 'IRL', 'ITA', 'LVA', 'LTU', 'LUX', 'MLT', 'NLD', 'POL', 'PRT', 'ROU', 'SVK', 'SVN', 'ESP', 'SWE'];
const EU15 = ['AUT', 'BEL', 'DNK', 'FIN', 'FRA', 'DEU', 'GRC', 'IRL', 'ITA', 'LUX', 'NLD', 'PRT', 'ESP', 'SWE', 'GBR'];
const SANCTIONS = {
  2023: [
    { target: 'RUS', since: 2014, programme: 'Russia (Crimea 2014, invasion of Ukraine 2022)', senders: [['USA', 1], ['CAN', 1], ['GBR', 1], ...EU27.map((e) => [e, 1]), ['JPN', 1], ['AUS', 1], ['NZL', 1], ['NOR', 1], ['CHE', 1], ['ISL', 1], ['KOR', 0.4]] },
    { target: 'BLR', since: 2020, programme: 'Belarus (2020 election, support for the 2022 invasion)', senders: [['USA', 1], ['CAN', 1], ['GBR', 1], ...EU27.map((e) => [e, 1]), ['JPN', 0.4], ['AUS', 0.4], ['NOR', 1], ['CHE', 1]] },
    { target: 'IRN', since: 1995, programme: 'Iran (US comprehensive embargo; EU/UK/Canada/Australia targeted)', senders: [['USA', 1], ['CAN', 0.4], ['GBR', 0.4], ...EU27.map((e) => [e, 0.4]), ['AUS', 0.4]] },
    { target: 'PRK', since: 2006, programme: 'DPRK (UN Security Council resolution 1718 and successors)', senders: [['UN', 1]] },
    { target: 'SYR', since: 2011, programme: 'Syria (2011 crackdown)', senders: [['USA', 1], ['CAN', 1], ['GBR', 1], ...EU27.map((e) => [e, 1]), ['CHE', 1], ['AUS', 0.4]] },
    { target: 'VEN', since: 2017, programme: 'Venezuela (US financial and oil sanctions; others targeted)', senders: [['USA', 1], ['CAN', 0.4], ['GBR', 0.4], ...EU27.map((e) => [e, 0.4]), ['CHE', 0.4]] },
    { target: 'CUB', since: 1962, programme: 'Cuba (US embargo)', senders: [['USA', 1]] },
    { target: 'MMR', since: 2021, programme: 'Myanmar (2021 coup)', senders: [['USA', 0.4], ['CAN', 0.4], ['GBR', 0.4], ...EU27.map((e) => [e, 0.4]), ['AUS', 0.4]] },
  ],
  2000: [
    { target: 'IRQ', since: 1990, programme: 'Iraq (UN Security Council resolution 661 and successors)', senders: [['UN', 1]] },
    { target: 'CUB', since: 1962, programme: 'Cuba (US embargo)', senders: [['USA', 1]] },
    { target: 'IRN', since: 1995, programme: 'Iran (US embargo, Iran and Libya Sanctions Act 1996)', senders: [['USA', 1]] },
    { target: 'LBY', since: 1986, programme: 'Libya (US embargo; UN measures suspended 1999)', senders: [['USA', 1]] },
    { target: 'SDN', since: 1997, programme: 'Sudan (US embargo 1997)', senders: [['USA', 1]] },
    { target: 'PRK', since: 1950, programme: 'North Korea (US Trading with the Enemy Act)', senders: [['USA', 1]] },
    { target: 'MMR', since: 1997, programme: 'Myanmar (US 1997, EU 1996)', senders: [['USA', 0.4], ...EU15.map((e) => [e, 0.4])] },
    { target: 'SRB', since: 1998, programme: 'Federal Republic of Yugoslavia (Kosovo, 1998; EU/US)', senders: [['USA', 1], ...EU15.map((e) => [e, 1])] },
  ],
};
// Alliance membership changes after ATOP 5.1's last year (2018), applied when the reference year reaches them.
const ALLIANCE_UPDATES = [
  { year: 2020, treaty: 'NATO', add: 'MKD', note: 'North Macedonia joined NATO, 27 March 2020' },
  { year: 2020, treaty: 'EU mutual defence (TEU 42.7)', remove: 'GBR', note: 'United Kingdom left the EU, 31 January 2020' },
  { year: 2022, treaty: 'ATOP4778', add: 'GUY', note: 'Guyana joined the Regional Security System, September 2022' },
  { year: 2023, treaty: 'NATO', add: 'FIN', note: 'Finland joined NATO, 4 April 2023' },
  { year: 2021, treaty: { id: 'FRAGRC2021', label: 'France–Greece defence agreement', since: 2021, members: ['FRA', 'GRC'] }, note: 'France and Greece signed a mutual assistance clause, 28 September 2021' },
  { year: 2023, treaty: { id: 'AES2023', label: 'Alliance of Sahel States', since: 2023, members: ['BFA', 'MLI', 'NER'] }, note: 'Liptako-Gourma Charter (mutual defence), 16 September 2023' },
  // not a treaty: US law since 1979 (22 USC 3301) treats force against Taiwan as "of grave concern" and arms it; no duty to fight
  { year: 1979, treaty: { id: 'TRA1979', label: 'US security commitment to Taiwan (Taiwan Relations Act)', since: 1979, members: ['TWN', 'USA'], pledged: ['USA'] }, note: 'Taiwan Relations Act, 1979' },
];

// Quarrels no settlement has ended by the reference year: [a, b, weight, from, last year open (absent: still open), what about].
// Compiled by hand from general knowledge, not from a dataset. Check: of the 66 pairs of states with a militarised dispute over
// territory in 1995-2014 (COW MID 4.03, revision type "territory"), 44 are here; the others were single incidents or are settled.
const DISPUTES = [
  // 1 = one side claims all of the other, or does not recognise it as a state
  ['CHN', 'TWN', 1, 1949, , 'who governs Taiwan'], ['KOR', 'PRK', 1, 1948, , 'who governs Korea'], ['IND', 'PAK', 1, 1947, , 'Kashmir'], ['ISR', 'PSE', 1, 1948, , 'a Palestinian state'],
  ['SRB', 'XKX', 1, 2008, , 'Kosovo'], ['RUS', 'UKR', 1, 2014, , 'Crimea and eastern Ukraine'], ['CYP', 'CYN', 1, 1983, , 'Northern Cyprus'], ['CYP', 'TUR', 1, 1974, , 'Northern Cyprus'],
  ['MAR', 'ESH', 1, 1976, , 'Western Sahara'], ['SOM', 'SOL', 1, 1991, , 'Somaliland'], ['IRN', 'ISR', 1, 1979, , 'Israel\'s existence and Iran\'s nuclear programme'],
  // 0.5 = contested territory or a rivalry that has led to clashes or threats
  ['RUS', 'GEO', 0.5, 1992, , 'Abkhazia and South Ossetia'], ['RUS', 'MDA', 0.5, 1992, , 'Transnistria'], ['ISR', 'SYR', 0.5, 1967, , 'the Golan Heights'], ['ISR', 'LBN', 0.5, 1978, , 'their border'],
  ['CHN', 'IND', 0.5, 1959, , 'their Himalayan border'], ['CHN', 'JPN', 0.5, 1971, , 'the Senkaku/Diaoyu islands'], ['CHN', 'PHL', 0.5, 1995, , 'the South China Sea'], ['CHN', 'VNM', 0.5, 1974, , 'the South China Sea'],
  ['THA', 'KHM', 0.5, 2008, , 'the land around Preah Vihear'], ['AFG', 'PAK', 0.5, 1947, , 'the Durand Line'], ['KGZ', 'TJK', 0.5, 1991, 2024, 'their border'], ['ETH', 'ERI', 0.5, 1998, , 'their border and access to the sea'],
  ['ETH', 'SDN', 0.5, 1995, , 'al-Fashaga'], ['SDN', 'SSD', 0.5, 2011, , 'Abyei'], ['DZA', 'MAR', 0.5, 1975, , 'Western Sahara'], ['COD', 'RWA', 0.5, 1996, , 'armed groups in eastern Congo'],
  ['VEN', 'GUY', 0.5, 1962, , 'the Essequibo'], ['GRC', 'TUR', 0.5, 1973, , 'the Aegean Sea'], ['USA', 'IRN', 0.5, 1979, , 'Iran\'s nuclear programme'], ['USA', 'PRK', 0.5, 1950, , 'North Korea\'s nuclear programme'],
  ['JPN', 'PRK', 0.5, 1998, , 'North Korea\'s missiles'], ['USA', 'CUB', 0.5, 1960, , 'Cuba\'s government and the embargo'], ['USA', 'VEN', 0.5, 2017, , 'Venezuela\'s government'], ['USA', 'IRQ', 0.5, 1990, 2003, 'Iraq\'s weapons'],
  ['GBR', 'IRQ', 0.5, 1990, 2003, 'Iraq\'s weapons'], ['USA', 'LBY', 0.5, 1981, 2004, 'Libya\'s support for terrorism'], ['USA', 'SYR', 0.5, 2011, 2024, 'Syria\'s government'], ['IRQ', 'KWT', 0.5, 1961, 2003, 'Kuwait'],
  ['ECU', 'PER', 0.5, 1950, 1998, 'their border'], ['NGA', 'CMR', 0.5, 1981, 2008, 'Bakassi'], ['ERI', 'DJI', 0.5, 2008, , 'their border'], ['IRN', 'SAU', 0.5, 1979, , 'influence in the Middle East'],
  ['ARM', 'AZE', 0.5, 1991, 2024, 'Nagorno-Karabakh and their border'],
  // 0.25 = a standing claim, pursued by lawyers and speeches rather than force
  ['ARG', 'GBR', 0.25, 1833, , 'the Falkland Islands/Malvinas'], ['ESP', 'GBR', 0.25, 1713, , 'Gibraltar'], ['MAR', 'ESP', 0.25, 1956, , 'Ceuta and Melilla'], ['JPN', 'RUS', 0.25, 1945, , 'the southern Kurils'],
  ['JPN', 'KOR', 0.25, 1952, , 'Dokdo/Takeshima'], ['PHL', 'MYS', 0.25, 1962, , 'Sabah'], ['CHN', 'MYS', 0.25, 1979, , 'the South China Sea'], ['CHN', 'BTN', 0.25, 1959, , 'their border'], ['IND', 'NPL', 0.25, 1954, , 'Kalapani'],
  ['IND', 'BGD', 0.25, 1974, 2015, 'enclaves along their border'], ['IRN', 'ARE', 0.25, 1971, , 'Abu Musa and the Tunbs'], ['IRN', 'IRQ', 0.25, 1959, , 'the Shatt al-Arab'], ['IRQ', 'KWT', 0.25, 2004, , 'the Khor Abdullah waterway'],
  ['SYR', 'TUR', 0.25, 1939, , 'Hatay'], ['EGY', 'SDN', 0.25, 1958, , 'the Halaib Triangle'], ['EGY', 'ETH', 0.25, 2011, , 'the Nile dam'], ['SOM', 'KEN', 0.25, 2014, , 'their sea border'], ['SOM', 'ETH', 0.25, 1960, , 'the Ogaden'],
  ['COD', 'UGA', 0.25, 1996, , 'armed groups in eastern Congo'], ['VEN', 'COL', 0.25, 1952, , 'the Gulf of Venezuela'], ['COL', 'NIC', 0.25, 1980, , 'San Andrés and its waters'], ['CRI', 'NIC', 0.25, 2010, 2018, 'the San Juan river'],
  ['BOL', 'CHL', 0.25, 1884, , 'access to the sea'], ['CHL', 'PER', 0.25, 1985, 2014, 'their sea border'], ['GTM', 'BLZ', 0.25, 1981, , 'southern Belize'], ['HND', 'SLV', 0.25, 1969, , 'the Gulf of Fonseca'], ['SUR', 'GUY', 0.25, 1975, , 'the New River triangle'],
  ['HRV', 'SRB', 0.25, 1991, , 'the Danube border'], ['GRC', 'MKD', 0.25, 1991, 2018, 'the name Macedonia'], ['KGZ', 'UZB', 0.25, 1991, 2022, 'their border'], ['TJK', 'UZB', 0.25, 1992, 2018, 'their border and the Rogun dam'],
  ['QAT', 'BHR', 0.25, 1971, 2001, 'the Hawar islands'], ['SAU', 'YEM', 0.25, 1934, 2000, 'their border'], ['CHN', 'KOR', 0.25, 1996, , 'their sea border'], ['LBN', 'SYR', 0.25, 1976, 2008, 'Syrian troops in Lebanon'], ['NOR', 'RUS', 0.25, 1974, 2010, 'the Barents Sea'],
  ['MYS', 'SGP', 0.25, 1979, 2008, 'Pedra Branca'], ['ERI', 'YEM', 0.25, 1995, 1999, 'the Hanish islands'],
];
// Armies the World Bank series leaves out: [country, % of GDP, year, source]. Used only where it has no recent figure.
const ARMIES = [
  ['TWN', 1.9, 2015, 'SIPRI'], ['TWN', 2.1, 2024, 'SIPRI'], // SIPRI Fact Sheet, Trends in World Military Expenditure 2024, table 1
  ['PRK', 18, 2017, 'WMEAT'], // US State Department: 13.4-23.4% of GDP in 2007-2017; the middle
  // the last figure the World Bank (SIPRI) has, however old
  ['ARE', 5.64, 2014, 'WDI'], ['DJI', 2.63, 2008, 'WDI'], ['ERI', 20.87, 2003, 'WDI'], ['LAO', 0.19, 2013, 'WDI'], ['SYR', 4.06, 2010, 'WDI'], ['TKM', 3.11, 1999, 'WDI'], ['YEM', 3.97, 2014, 'WDI'],
];

// Religion categories of the World Religion Project, in model order: [WRP pct column, label, family].
const RELIGIONS = [
  ['chrstcatpct', 'Catholic', 'Christianity'], ['chrstprotpct', 'Protestant', 'Christianity'], ['chrstorthpct', 'Orthodox Christian', 'Christianity'],
  ['chrstangpct', 'Anglican', 'Christianity'], ['chrstothrpct', 'Other Christian', 'Christianity'],
  ['islmsunpct', 'Sunni', 'Islam'], ['islmshipct', 'Shia', 'Islam'], ['islmibdpct', 'Ibadi', 'Islam'], ['islmalwpct', 'Alawite', 'Islam'],
  ['islmahmpct', 'Ahmadiyya', 'Islam'], ['islmnatpct', 'Nation of Islam', 'Islam'], ['islmothrpct', 'Other Muslim', 'Islam'],
  ['judorthpct', 'Orthodox Jewish', 'Judaism'], ['judconspct', 'Conservative Jewish', 'Judaism'], ['judrefpct', 'Reform Jewish', 'Judaism'], ['judothrpct', 'Other Jewish', 'Judaism'],
  ['budmahpct', 'Mahayana', 'Buddhism'], ['budthrpct', 'Theravada', 'Buddhism'], ['budothrpct', 'Other Buddhist', 'Buddhism'],
  ['hindgenpct', 'Hindu', 'Hinduism'], ['sikhgenpct', 'Sikh', 'Sikhism'], ['jaingenpct', 'Jain', 'Jainism'], ['shntgenpct', 'Shinto', 'Shinto'],
  ['taogenpct', 'Taoist', 'Taoism'], ['confgenpct', 'Confucian', 'Confucianism'], ['bahgenpct', "Baha'i", "Baha'i"], ['zorogenpct', 'Zoroastrian', 'Zoroastrianism'],
  ['syncgenpct', 'Syncretic', 'Syncretic'], ['anmgenpct', 'Animist / folk', 'Folk religion'], ['othrgenpct', 'Other religion', 'Other'], ['nonreligpct', 'Non-religious', 'None'],
];
const FAMILY_TOTAL = { Christianity: 'chrstgenpct', Islam: 'islmgenpct', Judaism: 'judgenpct', Buddhism: 'budgenpct' };
// COW abbreviations whose country name does not match ours (2010 states); others match by name.
const COW_FIX = { BHM: 'BHS', SLU: 'LCA', SVG: 'VCT', AAB: 'ATG', SKN: 'KNA', CZR: 'CZE', MAC: 'MKD', YUG: 'SRB', CAP: 'CPV', STP: 'STP', CON: 'COG', TAZ: 'TZA', SWA: 'SWZ' };
// Entities absent from WRP: proxy state (documented) or a cited source.
const RELIGION_PROXY = { SOL: 'SOM', CYN: 'TUR', PSE: 'JOR', ESH: 'MAR' };
// South Sudan (independent 2011): CIA World Factbook 2020 est. Christian 60.5%, folk 32.9%, Muslim 6.2%, other 0.4%;
// denominations within Christianity and Islam are not given, so they go to 'Other Christian' / 'Other Muslim'.
const RELIGION_FIXED = {
  SSD: { s: 'CIA_WFB', y: 2020, shares: { chrstothrpct: 0.605, anmgenpct: 0.329, islmothrpct: 0.062, othrgenpct: 0.004 } },
  VAT: { s: 'PROXY', y: 2010, shares: { chrstcatpct: 1 } }, // the Holy See: Catholic by definition
};

// field -> [source, indicator code, aggregation]  ('sum' for stocks/counts, 'wavg' pop-weighted, 'gavg' GDP-weighted)
const WDI = {
  pop: ['WDI', 'SP.POP.TOTL', 'sum'],
  pop0014: ['WDI', 'SP.POP.0014.TO.ZS', 'wavg'],
  pop1564: ['WDI', 'SP.POP.1564.TO.ZS', 'wavg'],
  pop65: ['WDI', 'SP.POP.65UP.TO.ZS', 'wavg'],
  cbr: ['WDI', 'SP.DYN.CBRT.IN', 'wavg'],
  cdr: ['WDI', 'SP.DYN.CDRT.IN', 'wavg'],
  tfr: ['WDI', 'SP.DYN.TFRT.IN', 'wavg'],
  lifeExp: ['WDI', 'SP.DYN.LE00.IN', 'wavg'],
  urban: ['WDI', 'SP.URB.TOTL.IN.ZS', 'wavg'],
  netMigration: ['WDI', 'SM.POP.NETM', 'sum', 'mean'], // mean over the window: single years carry episodic flows (wars, returns)
  laborForce: ['WDI', 'SL.TLF.TOTL.IN', 'sum'],
  unemployment: ['WDI', 'SL.UEM.TOTL.ZS', 'wavg'],
  gdp: ['WDI', 'NY.GDP.MKTP.CD', 'sum'],
  gdpPpp: ['WDI', 'NY.GDP.MKTP.PP.CD', 'sum'],
  gini: ['WDI', 'SI.POV.GINI', 'wavg'],
  poverty: ['WDI', 'SI.POV.DDAY', 'wavg'], // % below $3.00 a day (2021 PPP)
  inflation: ['WDI', 'FP.CPI.TOTL.ZG', 'gavg'],
  investment: ['WDI', 'NE.GDI.TOTL.ZS', 'gavg'],
  trade: ['WDI', 'NE.TRD.GNFS.ZS', 'gavg'],
  agriShare: ['WDI', 'NV.AGR.TOTL.ZS', 'gavg'],
  industryShare: ['WDI', 'NV.IND.TOTL.ZS', 'gavg'],
  servicesShare: ['WDI', 'NV.SRV.TOTL.ZS', 'gavg'],
  milexShare: ['WDI', 'MS.MIL.XPND.GD.ZS', 'gavg'],
  armedForces: ['WDI', 'MS.MIL.TOTL.P1', 'sum'],
  arableShare: ['WDI', 'AG.LND.ARBL.ZS', 'wavg'],
  energyImportsShare: ['WDI', 'EG.IMP.CONS.ZS', 'wavg'],
  gdpReal: ['WDI', 'NY.GDP.MKTP.KD', 'sum'],
  femaleShare: ['WDI', 'SP.POP.TOTL.FE.ZS', 'wavg'],
  srb: ['WDI', 'SP.POP.BRTH.MF', 'wavg'],
  // SP.ADO.TFRT (adolescent fertility) would pin the fertility schedule's timing, but the API returns HTTP 400 for it (Nov 2026).
  lifeExpF: ['WDI', 'SP.DYN.LE00.FE.IN', 'wavg'],
  lifeExpM: ['WDI', 'SP.DYN.LE00.MA.IN', 'wavg'],
  u5mrF: ['WDI', 'SH.DYN.MORT.FE', 'wavg'],
  u5mrM: ['WDI', 'SH.DYN.MORT.MA', 'wavg'],
  oilRents: ['WDI', 'NY.GDP.PETR.RT.ZS', 'gavg'],
  gasRents: ['WDI', 'NY.GDP.NGAS.RT.ZS', 'gavg'],
  coalRents: ['WDI', 'NY.GDP.COAL.RT.ZS', 'gavg'],
  mineralRents: ['WDI', 'NY.GDP.MINR.RT.ZS', 'gavg'],
  // 5-year age groups, % of the female / male population
  ...Object.fromEntries(AGE_GROUPS.flatMap((g) => [[`f${g}`, ['WDI', `SP.POP.${g}.FE.5Y`, 'wavg']], [`m${g}`, ['WDI', `SP.POP.${g}.MA.5Y`, 'wavg']]])),
  wgiVoice: ['WGI', 'GOV_WGI_VA.EST', 'wavg'],
  wgiStability: ['WGI', 'GOV_WGI_PV.EST', 'wavg'],
  wgiEffectiveness: ['WGI', 'GOV_WGI_GE.EST', 'wavg'],
  wgiRegulatory: ['WGI', 'GOV_WGI_RQ.EST', 'wavg'],
  wgiRuleOfLaw: ['WGI', 'GOV_WGI_RL.EST', 'wavg'],
  wgiCorruption: ['WGI', 'GOV_WGI_CC.EST', 'wavg'],
};
const IMF = {
  govDebt: ['IMF', 'GGXWDG_NGDP', 'gavg'],
  govRevenue: ['IMF', 'GGR_G01_GDP_PT', 'gavg'],
  govBalance: ['IMF', 'GGXCNL_NGDP', 'gavg'],
};
// Fields where a missing value is better left missing than imputed (shown as "no data").
// milexShare: missing mostly means "no armed forces" (Iceland-type) or "no reliable data" (e.g. North Korea); neither is a regional median.
// Resource rents: missing almost always means no extraction (small islands, city states); a regional median would invent oil.
// gdpReal is only a backtest target.
const NO_IMPUTE = new Set(['armedForces', 'netMigration', 'milexShare', 'oilRents', 'gasRents', 'coalRents', 'mineralRents', 'gdpReal']);

// --- V-Dem via Our World in Data (ISO codes; a few OWID-specific codes) ----------------
const OWID_CODE = { OWID_KOS: 'XKX', OWID_SML: 'SOL' };
const ROW = { 'Closed autocracy': 0, 'Electoral autocracy': 1, 'Electoral democracy': 2, 'Liberal democracy': 3 };
async function vdem() {
  const parse = (txt) => txt.trim().split('\n').slice(1).map((l) => l.split(','));
  const edi = parse(await cached('owid_edi.csv', 'https://ourworldindata.org/grapher/electoral-democracy-index.csv?v=1&csvType=full&useColumnShortNames=true'));
  const row = parse(await cached('owid_row.csv', 'https://ourworldindata.org/grapher/political-regime.csv?v=1&csvType=full&useColumnShortNames=true'));
  const code = (r) => OWID_CODE[r[1]] || r[1] || (r[0] === 'Palestine/West Bank' ? 'PSE' : null);
  const latest = (rows, val) => {
    const out = {};
    for (const r of rows) {
      const c = code(r), y = +r[2], v = val(r[3]);
      if (!c || y > REF_YEAR || y < MIN_YEAR || v == null || Number.isNaN(v)) continue;
      if (!out[c] || y > out[c].y) out[c] = { v, y };
    }
    return out;
  };
  // base rates over the 23 years before the reference year: Regimes-of-the-World category changes per country-year,
  // and the median absolute yearly change of the democracy index
  const series = {};
  for (const r of row) { const c = code(r), y = +r[2]; if (c && y >= REF_YEAR - 23 && y <= REF_YEAR) (series[c] ??= {})[y] = ROW[r[3]]; }
  let changes = 0, cy = 0, cross = 0;
  for (const s of Object.values(series)) for (let y = REF_YEAR - 22; y <= REF_YEAR; y++) if (s[y] != null && s[y - 1] != null) {
    cy++; if (s[y] !== s[y - 1]) changes++; if ((s[y] >= 2) !== (s[y - 1] >= 2)) cross++;
  }
  const ediS = {};
  for (const r of edi) { const c = code(r), y = +r[2]; if (c && y >= REF_YEAR - 23 && y <= REF_YEAR) (ediS[c] ??= {})[y] = +r[3]; }
  const dif = [];
  for (const s of Object.values(ediS)) for (let y = REF_YEAR - 22; y <= REF_YEAR; y++) if (s[y] != null && s[y - 1] != null) dif.push(Math.abs(s[y] - s[y - 1]));
  dif.sort((a, b) => a - b);
  // the same democracy/autocracy rule the model uses (index crossing 0.50 upward, 0.46 downward) applied to real data
  let ruleCross = 0, ruleCy = 0;
  for (const s of Object.values(ediS)) {
    let dem = null;
    for (let y = REF_YEAR - 23; y <= REF_YEAR; y++) {
      if (s[y] == null) continue;
      if (dem === null) { dem = s[y] >= 0.48; continue; }
      ruleCy++; const nd = dem ? s[y] >= 0.46 : s[y] > 0.5; if (nd !== dem) ruleCross++; dem = nd;
    }
  }
  return {
    edi: latest(edi, Number), row: latest(row, (s) => ROW[s]),
    baseRates: { window: `${REF_YEAR - 22}-${REF_YEAR}`, regimeChangePerCountryYear: +(changes / cy).toFixed(4), democracyBoundaryPerCountryYear: +(cross / cy).toFixed(4), indexRuleCrossingsPerCountryYear: +(ruleCross / ruleCy).toFixed(4), demoAbsChangeMedian: +dif[dif.length >> 1].toFixed(4), demoAbsChangeP90: +dif[Math.floor(dif.length * 0.9)].toFixed(4) },
  };
}

// --- Correlates of War code crosswalk (abbreviation and number -> our id) ------------------
async function cowCrosswalk(countries) {
  const cowNames = {}, numToAbb = {};
  for (const l of (await cached('COW-country-codes.csv', 'https://correlatesofwar.org/wp-content/uploads/COW-country-codes.csv')).split(/\r?\n|\r/).slice(1)) {
    const [abb, num, name] = l.split(','); if (abb) { cowNames[abb] = name; numToAbb[+num] = abb; }
  }
  const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
  const byName = new Map(countries.map((c) => [norm(c.name), c.id]));
  const abb = (a) => COW_FIX[a] || byName.get(norm(cowNames[a] || '')) || (countries.some((c) => c.id === a) ? a : null);
  return { abb, num: (n) => (numToAbb[+n] ? abb(numToAbb[+n]) : null), name: (a) => cowNames[a] };
}

// --- ATOP defence treaties ----------------------------------------------------------------
async function alliances(countries) {
  const zip = path.join(CACHE, 'atop5_1_csv.zip');
  if (!fs.existsSync(zip)) {
    const r = await fetch('https://www.atopdata.org/uploads/6/9/1/3/69134503/atop_5.1__.csv_.zip', { signal: AbortSignal.timeout(120000) });
    if (!r.ok) throw new Error(`ATOP download ${r.status}`);
    fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
  }
  const read = (f) => execFileSync('unzip', ['-p', zip, `ATOP 5.1 (.csv)/${f}`], { maxBuffer: 1 << 28 }).toString();
  const parse = (txt) => { const [h, ...rows] = txt.trim().split(/\r?\n/); const k = h.split(','); return rows.map((l) => Object.fromEntries(l.split(',').map((v, i) => [k[i], v]))); };
  const cw = await cowCrosswalk(countries);
  const Y = Math.min(REF_YEAR, 2018), yr = (x) => +x || 0;
  const all = parse(read('atop5_1m.csv')), mem = all.filter((r) => r.defense === '1');
  const founded = {};
  for (const r of mem) founded[r.atopid] = Math.min(founded[r.atopid] ?? 9999, yr(r.yrent));
  const activeAt = (r, y) => yr(r.yrent) <= y && (yr(r.yrexit) === 0 || yr(r.yrexit) > y);
  // every active member of a treaty in which someone promises defence: one-sided guarantees (USA to Japan) count too
  const inForce = new Set(mem.filter((r) => activeAt(r, Y)).map((r) => r.atopid));
  const treaties = {};
  for (const r of all) {
    if (!inForce.has(r.atopid) || !activeAt(r, Y)) continue;
    const id = cw.num(r.member);
    if (!id) continue;
    const t = (treaties[r.atopid] ??= { id: `ATOP${r.atopid}`, since: founded[r.atopid], members: new Set(), pledged: new Set() });
    t.members.add(id); if (r.defense === '1') t.pledged.add(id);
  }
  // name treaties only where membership identifies them unambiguously
  for (const t of Object.values(treaties)) {
    const m = t.members;
    if (m.has('USA') && m.has('CAN') && m.has('GBR') && m.has('TUR')) t.label = 'NATO';
    else if (m.has('IRL') && m.has('AUT') && m.has('FRA') && !m.has('USA') && m.size >= 20) t.label = 'EU mutual defence (TEU 42.7)';
  }
  const notes = [];
  for (const u of ALLIANCE_UPDATES) {
    if (u.year > REF_YEAR) continue;
    notes.push(u.note);
    if (u.treaty.id) { const { members, pledged = members, ...t } = u.treaty; treaties[t.id] = { ...t, members: new Set(members), pledged: new Set(pledged) }; continue; }
    const t = Object.values(treaties).find((x) => x.label === u.treaty || x.id === u.treaty);
    if (!t) throw new Error('alliance update: treaty not found ' + u.treaty);
    if (u.add) { t.members.add(u.add); t.pledged.add(u.add); }
    if (u.remove) { t.members.delete(u.remove); t.pledged.delete(u.remove); }
  }
  // base rates over the 18 years up to Y: accessions to existing treaties, exits, new treaties
  let acc = 0, exits = 0, fresh = new Set();
  for (const r of mem) {
    const e = yr(r.yrent), x = yr(r.yrexit);
    if (e >= Y - 17 && e <= Y) { if (e > founded[r.atopid]) acc++; else fresh.add(r.atopid); }
    if (x >= Y - 17 && x <= Y) exits++;
  }
  // pledged: who promises to defend the others, kept only where not every member does
  const list = Object.values(treaties).filter((t) => t.members.size >= 2).map(({ pledged, ...t }) =>
    ({ ...t, members: [...t.members].sort(), ...(pledged.size < t.members.size && { pledged: [...pledged].sort() }) }));
  return {
    treaties: list, notes, atopYear: Y,
    rates: { window: `${Y - 17}-${Y}`, accessionsPerYear: +(acc / 18).toFixed(3), exitsPerYear: +(exits / 18).toFixed(3), newTreatiesPerYear: +(fresh.size / 18).toFixed(3) },
  };
}

// --- Conflict history -> initial grievance between pairs ------------------------------------------
// Each dispute-year adds a hostility weight, decayed by age with the model's grievance memory (15 years):
// MIDs (COW) for years up to 2014, UCDP interstate conflicts for later years (no double counting).
const MID_WEIGHT = { 2: 0.05, 3: 0.1, 4: 0.3, 5: 1.0 };   // threat, display, use of force, war (assumption)
const UCDP_WEIGHT = { 1: 0.5, 2: 1.5 };                    // minor (25-999 deaths/yr), war (1000+) (assumption)
const GW_FIX = { 678: 'YEM', 260: 'DEU', 340: 'SRB' };     // Gleditsch-Ward codes that differ from COW numbers
const gwId = (cw, x) => (/^[A-Z]{3}$/.test(x) ? x : GW_FIX[+x] ?? cw.num(x));
const unz = async (name, url, entry) => {
  const zip = path.join(CACHE, name);
  if (!fs.existsSync(zip)) { const r = await fetch(url, { signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error(`${r.status} ${url}`); fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer())); }
  return execFileSync('unzip', ['-p', zip, entry], { maxBuffer: 1 << 28 }).toString();
};
const csvRows = (txt) => {
  const lines = txt.trim().split(/\r?\n/), split = (l) => [...l.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map((m) => m[2] ?? m[1]).slice(0, -1);
  const h = split(lines[0]);
  return lines.slice(1).map((l) => Object.fromEntries(split(l).map((v, i) => [h[i], v])));
};
// UCDP files Israel's wars with Hamas and Hezbollah as civil wars inside Israel; here they are wars on a neighbour's soil.
const FOUGHT_ABROAD = { 234: 'PSE', 426: 'LBN' };
const abroad = (r) => (FOUGHT_ABROAD[r.conflict_id] ? { ...r, type_of_conflict: '2', gwno_b: FOUGHT_ABROAD[r.conflict_id], gwno_loc: FOUGHT_ABROAD[r.conflict_id], intl: true } : r);
const ucdpAcd = async () => csvRows(await unz('ucdp_acd_261.zip', 'https://ucdp.uu.se/downloads/ucdpprio/ucdp-prio-acd-261-csv.zip', 'UcdpPrioConflict_v26_1.csv')).map(abroad);
/** Battle deaths of the reference year from UCDP's single events: per conflict, in the last quarter and by country. */
async function lastQuarter(gw) {
  const name = `ucdp_ged_261_${REF_YEAR}.json`;
  if (!cachedSync(name)) {
    const zip = path.join(CACHE, 'ucdp_ged_261.zip'), out = {};
    if (!fs.existsSync(zip)) { const r = await fetch('https://ucdp.uu.se/downloads/ged/ged261-csv.zip', { signal: AbortSignal.timeout(600000) }); if (!r.ok) throw new Error(`GED ${r.status}`); fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer())); }
    let k = null, line = '';
    for await (const part of readline.createInterface({ input: spawn('unzip', ['-p', zip]).stdout, crlfDelay: Infinity })) {
      line += (line && ' ') + part;
      if (line.split('"').length % 2 === 0) continue; // a quoted field runs on into the next line
      const text = line; line = '';
      if (k && text.split(',', 3)[2] !== String(REF_YEAR)) continue;
      const [r] = parseCsv(text);
      if (!k) { k = Object.fromEntries(r.map((x, i) => [x, i])); continue; }
      if (r[k.type_of_violence] !== '1') continue;
      const o = (out[r[k.conflict_new_id]] ??= { q4: 0, at: {} }), n = +r[k.best];
      if (+r[k.date_end].slice(5, 7) >= 10) o.q4 += n;
      o.at[r[k.country_id]] = (o.at[r[k.country_id]] ?? 0) + n;
    }
    fs.writeFileSync(path.join(CACHE, name), JSON.stringify(out));
  }
  return new Map(Object.entries(JSON.parse(cachedSync(name))).map(([id, o]) => [id, { rate: 4 * o.q4, at: gw(Object.entries(o.at).sort((x, y) => y[1] - x[1])[0][0]) }]));
}
async function conflictHistory(countries) {
  const cw = await cowCrosswalk(countries);
  const g = new Map(), add = (a, b, w, y) => {
    if (!a || !b || a === b || y > REF_YEAR) return;
    const k = [a, b].sort().join('-');
    g.set(k, (g.get(k) ?? 0) + w * Math.exp(-(REF_YEAR - y) / 15));
  };
  const mids = csvRows(await unz('dyadic_mid403.zip', 'https://correlatesofwar.org/wp-content/uploads/dyadic_mid_4.03_update.zip', 'dyadic_mid_4.03_update/dyadic_mid_4.03.csv'));
  const starts = new Map(), counted = new Set(); // pair -> [clashes the first started minus those the second did, clashes]
  for (const r of mids) {
    if (+r.year < REF_YEAR - 45) continue;
    const a = cw.num(r.statea), b = cw.num(r.stateb);
    add(a, b, MID_WEIGHT[+r.hihost] ?? 0, +r.year);
    const k = [a, b].sort().join('-');
    if (!a || !b || +r.strtyr > REF_YEAR || r.orignata !== '1' || r.orignatb !== '1' || r.sideaa === r.sideab || counted.has(k + r.disno)) continue;
    counted.add(k + r.disno);
    const s = starts.get(k) ?? [0, 0]; s[0] += (r.sideaa === '1') === (a < b) ? 1 : -1; s[1]++; starts.set(k, s);
  }
  const ucdp = await ucdpAcd();
  const gw = (x) => gwId(cw, x);
  for (const r of ucdp) {
    if (r.type_of_conflict !== '2' || (+r.year <= 2014 && !r.intl)) continue; // earlier years come from COW's disputes, which leave out non-states
    for (const a of r.gwno_a.split(',')) for (const b of r.gwno_b.split(',')) add(gw(a.trim()), gw(b.trim()), UCDP_WEIGHT[+r.intensity_level] ?? 0, +r.year);
  }
  return [...g.entries()].filter(([, v]) => v >= 0.05).map(([k, v]) => { const [a, b] = k.split('-'), [d, n] = starts.get(k) ?? [0, 0]; return { a, b, g: +v.toFixed(3), first: +(d / (n + 2)).toFixed(2) }; });
}

// --- UCDP armed conflicts: conflicts under way at the reference year, base rates, battle deaths ----------------
// Nuclear-armed states (SIPRI Yearbook 2023; Israel's arsenal is undeclared but documented there).
const NUCLEAR = ['USA', 'RUS', 'CHN', 'FRA', 'GBR', 'IND', 'PAK', 'ISR', 'PRK'];
async function conflicts(countries) {
  const cw = await cowCrosswalk(countries), gw = (x) => gwId(cw, x);
  const ids = (list) => [...new Set(list.split(',').map((x) => x.trim()).filter(Boolean).map(gw).filter(Boolean))];
  const acd = await ucdpAcd();
  const brd = csvRows(await unz('ucdp_brd_261.zip', 'https://ucdp.uu.se/downloads/brd/ucdp-brd-conf-261-csv.zip', 'BattleDeaths_v26_1_conf.csv')).map(abroad), quarter = await lastQuarter(gw);
  const deaths = new Map(brd.map((r) => [`${r.conflict_id}|${r.year}`, +r.bd_best]));
  const W1 = REF_YEAR, W0 = REF_YEAR - 33, D0 = Math.max(1989, W0); // battle deaths are recorded from 1989
  const q = (a, ps) => { a = a.slice().sort((x, y) => x - y); return Object.fromEntries(ps.map((p) => [`q${Math.round(p * 100)}`, +(a[Math.floor(p * (a.length - 1))] ?? NaN).toFixed(2)])); };
  // interstate: episodes (conflict id + episode start), durations from episode start to end date
  const eps = new Map();
  for (const r of acd) {
    if (+r.year > W1) continue;
    const k = `${r.conflict_id}|${r.start_date2}`, e = eps.get(k) ?? { r, years: [], end: null };
    e.years.push(+r.year); if (r.ep_end === '1') e.end = r.ep_end_date; eps.set(k, e);
  }
  const inter = [...eps.values()].filter((e) => e.r.type_of_conflict === '2' && +e.r.start_date2.slice(0, 4) >= W0);
  const interDur = inter.filter((e) => e.end).map((e) => (Date.parse(e.end) - Date.parse(e.r.start_date2)) / 864e5 / 365.25);
  // internal conflicts at country level: a spell is a run of consecutive calendar years with any internal conflict
  const byLoc = new Map();
  for (const r of acd) {
    if (!['3', '4'].includes(r.type_of_conflict) || +r.year > W1) continue;
    for (const g of ids(r.gwno_loc)) { const m = byLoc.get(g) ?? new Map(); m.set(+r.year, [...(m.get(+r.year) ?? []), r]); byLoc.set(g, m); }
  }
  const spells = [];
  for (const [loc, m] of byLoc) {
    const ys = [...m.keys()].sort((a, b) => a - b);
    let start = ys[0];
    for (let i = 0; i < ys.length; i++) if (i === ys.length - 1 || ys[i + 1] > ys[i] + 1) { spells.push({ loc, start, last: ys[i] }); start = ys[i + 1]; }
  }
  const civOn = spells.filter((s) => s.start >= W0);
  const civLen = civOn.filter((s) => s.last < W1).map((s) => s.last - s.start + 1);
  const bdYears = (types) => brd.filter((r) => types.includes(r.type_of_conflict) && +r.year >= D0 && +r.year <= W1).map((r) => +r.bd_best);
  // the model has one civil conflict per country: battle deaths summed over a country's internal conflicts per year
  const bdCountry = (() => {
    const m = new Map();
    for (const r of brd) if (['3', '4'].includes(r.type_of_conflict) && +r.year >= D0 && +r.year <= W1) for (const g of ids(r.gwno_loc)) m.set(`${g}|${r.year}`, (m.get(`${g}|${r.year}`) ?? 0) + +r.bd_best);
    return [...m.values()];
  })();
  // last year of internal conflict per country (conflict-trap memory at the start)
  const lastCivil = {};
  for (const sp of spells) if (sp.last < W1) lastCivil[sp.loc] = Math.max(lastCivil[sp.loc] ?? 0, sp.last);
  // under way at the reference year (active that year and the episode not ended within it)
  const active = [];
  for (const e of eps.values()) {
    const r = acd.find((x) => x.conflict_id === e.r.conflict_id && x.start_date2 === e.r.start_date2 && +x.year === W1), now = quarter.get(e.r.conflict_id);
    // UCDP closes a conflict only once a whole quiet year has followed: here a war is under way if its last quarter was bloody
    // enough for 25 deaths a year, goes on at that quarter's pace, and is fought where most people died
    if (!r || e.r.type_of_conflict !== '2' || r.ep_end === '1' || !(now?.rate >= 25)) continue;
    let a = ids(r.gwno_a), b = ids(r.gwno_b);
    if (!r.intl && a.includes(now.at)) [a, b] = [b, a];
    if (a.length && b.length) active.push({ kind: 'interstate', a, b, loc: r.intl || !b.includes(now.at) ? b[0] : now.at, start: e.r.start_date2, goal: r.incompatibility === '2' ? 'government' : 'territory', deaths: now.rate, name: r.territory_name || null, intensity: +r.intensity_level });
  }
  const r0ok = (t) => !/^(Islamic State|Fatah|Hamas)/i.test(t); // territory names, not group names
  for (const s of spells.filter((x) => x.last === W1)) {
    const rows = byLoc.get(s.loc).get(W1).filter((r) => !(r.ep_end === '1' && !byLoc.get(s.loc).has(W1 + 1)));
    if (!rows.length) continue;
    const d = rows.map((r) => deaths.get(`${r.conflict_id}|${W1}`) ?? 25), main = rows[d.indexOf(Math.max(...d))];
    const small = (list) => { const x = ids(list); return x.length <= 4 ? x : []; }; // large coalitions (e.g. against IS) are not modelled as belligerents
    active.push({
      kind: 'civil', a: [s.loc, ...new Set(rows.flatMap((r) => small(r.gwno_a_2nd)))].filter((v, i, arr) => arr.indexOf(v) === i), b: [...new Set(rows.flatMap((r) => small(r.gwno_b_2nd)))].filter((x) => x !== s.loc),
      loc: s.loc, start: `${s.start}-01-01`, goal: rows.some((r) => r.incompatibility !== '1') ? 'government' : 'territory',
      deaths: Math.max(25, rows.reduce((x, r) => x + (quarter.get(r.conflict_id)?.rate ?? 0), 0)), territory: rows.map((r) => r.territory_name).find((t) => t && r0ok(t)) ?? null, name: (() => { const g = main.side_b.split(',').map((x) => x.trim()); return g.length > 3 ? `${g.slice(0, 2).join(', ')} and others` : g.join(', '); })(), intensity: Math.max(...rows.map((r) => +r.intensity_level)),
    });
  }
  return {
    window: `${W0}-${W1}`, deathsWindow: `${D0}-${W1}`, nuclear: NUCLEAR.filter((x) => countries.some((c) => c.id === x)),
    interstate: { onsetsPerYear: +(inter.length / (W1 - W0 + 1)).toFixed(3), durationYears: q(interDur, [0.25, 0.5, 0.75, 0.9]), deaths: q(bdYears(['2']), [0.5, 0.75, 0.9, 0.99]) },
    civil: { onsetsPerYear: +(civOn.length / (W1 - W0 + 1)).toFixed(3), spellYears: q(civLen, [0.25, 0.5, 0.75, 0.9]), deaths: q(bdYears(['3', '4']), [0.5, 0.75, 0.9, 0.99]), countryDeaths: q(bdCountry, [0.5, 0.75, 0.9, 0.99]), lastYear: lastCivil,
      activeCountries: +(Array.from({ length: W1 - W0 + 1 }, (_, i) => [...byLoc.values()].filter((m) => m.has(W0 + i)).length).reduce((x, y) => x + y, 0) / (W1 - W0 + 1)).toFixed(1) },
    battleDeathsPerYear: Math.round(brd.filter((r) => +r.year >= D0 && +r.year <= W1).reduce((x, r) => x + +r.bd_best, 0) / (W1 - D0 + 1)),
    active,
  };
}

// --- Refugees (UNHCR) ------------------------------------------------------------------------------------------
const SEALED = ['PSE']; // borders closed to those fleeing (UN OCHA, Gaza): people there cannot get out
/** Refugees by origin and host at the reference year; and net migration without them, since the simulation moves refugees itself. */
async function refugees(countries, regions, raw) {
  const owner = Object.fromEntries(regions.map((r) => [r.dataCode, r.owner]));
  const stocks = async (y) => {
    const m = new Map(), d = JSON.parse(await cached(`unhcr_${y}.json`, `https://api.unhcr.org/population/v1/population/?limit=10000&page=1&year=${y}&coo_all=true&coa_all=true`));
    if (d.maxPages > 1) throw new Error('UNHCR: more than one page');
    for (const r of d.items) {
      const o = owner[r.coo_iso], h = owner[r.coa_iso], n = (+r.refugees || 0) + (+r.oip || 0);
      if (o && h && o !== h && n > 0) m.set(`${o}|${h}`, (m.get(`${o}|${h}`) ?? 0) + n);
    }
    return m;
  };
  const now = await stocks(REF_YEAR), before = await stocks(MIN_YEAR - 1), years = REF_YEAR - MIN_YEAR + 1, flow = {}; // refugees arriving minus leaving, a year
  for (const [m, s] of [[now, 1 / years], [before, -1 / years]]) for (const [k, n] of m) { const [o, h] = k.split('|'); flow[h] = (flow[h] ?? 0) + s * n; flow[o] = (flow[o] ?? 0) - s * n; }
  for (const c of countries) {
    const obs = regions.filter((r) => r.owner === c.id).map((r) => raw[r.dataCode]).filter(Boolean);
    if (!obs.length) continue;
    // sources disagree, so flight can explain all of the recorded movement but never turn it round
    const v = obs.reduce((s, o) => s + o.v, 0), w = v - (flow[c.id] ?? 0);
    c.fields.netMigration = { v: Math.round(v > 0 ? Math.min(v, Math.max(0, w)) : Math.max(v, Math.min(0, w))), y: Math.max(...obs.map((o) => o.y)), s: 'WDI' };
  }
  return { stocks: [...now].filter(([, n]) => n >= 1000).sort((x, y) => y[1] - x[1]).map(([k, n]) => [...k.split('|'), n]), sealed: SEALED };
}

// --- International organisations (curated from the organisations' membership pages; joining year, leaving year) ---
// Members as ISO3:joined[-left]; suspended: members suspended at the end of the year (AU and ECOWAS suspend after coups).
const ORGS = [
  { id: 'EU', name: 'European Union', kind: 'trade', url: 'https://european-union.europa.eu/principles-countries-history/eu-countries_en',
    members: 'BEL:1958 FRA:1958 DEU:1958 ITA:1958 LUX:1958 NLD:1958 DNK:1973 IRL:1973 GBR:1973-2020 GRC:1981 ESP:1986 PRT:1986 AUT:1995 FIN:1995 SWE:1995 CYP:2004 CZE:2004 EST:2004 HUN:2004 LVA:2004 LTU:2004 MLT:2004 POL:2004 SVK:2004 SVN:2004 BGR:2007 ROU:2007 HRV:2013', suspended: {} },
  { id: 'AU', name: 'African Union', kind: 'political', url: 'https://au.int/en/member_states/countryprofiles2',
    members: 'DZA:1963 BEN:1963 BFA:1963 BDI:1963 CMR:1963 CAF:1963 TCD:1963 COG:1963 COD:1963 CIV:1963 EGY:1963 ETH:1963 GAB:1963 GHA:1963 GIN:1963 LBR:1963 LBY:1963 MDG:1963 MLI:1963 MRT:1963 NER:1963 NGA:1963 RWA:1963 SEN:1963 SLE:1963 SOM:1963 SDN:1963 TGO:1963 TUN:1963 UGA:1963 TZA:1963 KEN:1963 MWI:1964 ZMB:1964 GMB:1965 BWA:1966 LSO:1966 MUS:1968 SWZ:1968 GNQ:1968 GNB:1973 AGO:1975 CPV:1975 COM:1975 MOZ:1975 STP:1975 SYC:1976 DJI:1977 ZWE:1980 ESH:1982 NAM:1990 ERI:1993 ZAF:1994 SSD:2011 MAR:2017',
    suspended: { 2023: ['MLI', 'GIN', 'SDN', 'BFA', 'NER', 'GAB'] } },
  { id: 'ECOWAS', name: 'ECOWAS', kind: 'trade', url: 'https://ecowas.int/member-states/',
    members: 'BEN:1975 BFA:1975 CIV:1975 GMB:1975 GHA:1975 GIN:1975 GNB:1975 LBR:1975 MLI:1975 MRT:1975-2000 NER:1975 NGA:1975 SEN:1975 SLE:1975 TGO:1975 CPV:1977',
    suspended: { 2023: ['MLI', 'GIN', 'BFA', 'NER'] } },
  { id: 'ASEAN', name: 'ASEAN', kind: 'trade', url: 'https://asean.org/member-states/',
    members: 'IDN:1967 MYS:1967 PHL:1967 SGP:1967 THA:1967 BRN:1984 VNM:1995 LAO:1997 MMR:1997 KHM:1999', suspended: {} },
  { id: 'MERCOSUR', name: 'Mercosur', kind: 'trade', url: 'https://www.mercosur.int/en/about-mercosur/mercosur-countries/',
    members: 'ARG:1991 BRA:1991 PRY:1991 URY:1991 VEN:2012', suspended: { 2023: ['VEN'] } },
  { id: 'OPEC', name: 'OPEC', kind: 'economic', url: 'https://www.opec.org/opec_web/en/about_us/25.htm',
    members: 'IRN:1960 IRQ:1960 KWT:1960 SAU:1960 VEN:1960 QAT:1961-2019 IDN:1962-2016 LBY:1962 ARE:1967 DZA:1969 NGA:1971 ECU:1973-2020 GAB:2016 AGO:2007 GNQ:2017 COG:2018', suspended: {} },
  { id: 'OECD', name: 'OECD', kind: 'club', url: 'https://www.oecd.org/en/about/members-partners.html',
    members: 'AUT:1961 BEL:1961 CAN:1961 DNK:1961 FRA:1961 DEU:1961 GRC:1961 ISL:1961 IRL:1961 ITA:1961 LUX:1961 NLD:1961 NOR:1961 PRT:1961 ESP:1961 SWE:1961 CHE:1961 TUR:1961 GBR:1961 USA:1961 JPN:1964 FIN:1969 AUS:1971 NZL:1973 MEX:1994 CZE:1995 HUN:1996 POL:1996 KOR:1996 SVK:2000 CHL:2010 SVN:2010 ISR:2010 EST:2010 LVA:2016 LTU:2018 COL:2020 CRI:2021', suspended: {} },
  { id: 'BRICS', name: 'BRICS', kind: 'club', url: 'https://www.gov.br/mre/en/subjects/international-mechanisms/brics',
    members: 'BRA:2009 RUS:2009 IND:2009 CHN:2009 ZAF:2010', suspended: {} },
  { id: 'SCO', name: 'Shanghai Cooperation Organisation', kind: 'club', url: 'https://eng.sectsco.org/',
    members: 'CHN:2001 RUS:2001 KAZ:2001 KGZ:2001 TJK:2001 UZB:2001 IND:2017 PAK:2017 IRN:2023', suspended: {} },
];
function organisations(countries) {
  const ids = new Set(countries.map((c) => c.id));
  return ORGS.map(({ members, suspended, ...o }) => {
    const ms = members.split(' ').map((m) => { const [id, yrs] = m.split(':'); const [since, left] = yrs.split('-').map(Number); return { id, since, left: left || null }; })
      .filter((m) => m.since <= REF_YEAR && (!m.left || m.left > REF_YEAR));
    for (const m of ms) if (!ids.has(m.id)) throw new Error(`organisation ${o.id}: unknown member ${m.id}`);
    const susp = new Set(suspended[REF_YEAR] ?? []);
    const former = members.split(' ').map((m) => { const [id, yrs] = m.split(':'); const [, left] = yrs.split('-').map(Number); return { id, left: left || null }; }).filter((m) => m.left && m.left <= REF_YEAR && ids.has(m.id));
    return { ...o, members: ms.map((m) => ({ id: m.id, since: m.since, suspended: susp.has(m.id) })), former };
  }).filter((o) => o.members.length);
}

// --- Ruling parties at the end of the reference year (Wikidata) -----------------------------------------------
// The party of the head of government (head of state in presidential systems) on 31 December, from office-holder
// statements with start/end dates and the holder's party membership at that date; its political alignment (P1387)
// gives a left-right position, mapped to the model's party families. Countries without a party (monarchs,
// independents, juntas) get none and keep a drawn orientation.
const ALIGN_POS = [[/far-left|left-wing extremism|communism/, -0.9], [/centre-left/, -0.3], [/left-wing/, -0.6], [/centre-right/, 0.3], [/far-right|right-wing extremism|alt-right/, 0.9], [/right-libertarianism/, 0.5], [/right-wing/, 0.6], [/centrism|centre|big tent/, 0]];
async function rulingParties(regions, countries) {
  const at = `"${REF_YEAR}-12-31T00:00:00Z"^^xsd:dateTime`;
  const qids = [...new Set(regions.filter((r) => r.wikidata && r.owner === r.id).map((r) => r.wikidata))];
  const byQ = new Map(regions.map((r) => [r.wikidata, r.owner]));
  const sparql = async (name, q) => JSON.parse(await cached(name, 'https://query.wikidata.org/sparql', { method: 'POST', body: 'query=' + encodeURIComponent(q), headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' } })).results.bindings;
  const rows = [];
  for (const [role, prop] of [['hog', 'P6'], ['hos', 'P35']]) for (let k = 0; k < qids.length; k += 40) {
    const res = await sparql(`wd_party_${REF_YEAR}_${role}_${k}.json`, `SELECT ?c ?party ?partyLabel WHERE { VALUES ?c { ${qids.slice(k, k + 40).map((x) => 'wd:' + x).join(' ')} }
      ?c p:${prop} ?s . ?s ps:${prop} ?p . OPTIONAL { ?s pq:P580 ?s0 } OPTIONAL { ?s pq:P582 ?s1 }
      FILTER((!BOUND(?s0) || ?s0 <= ${at}) && (!BOUND(?s1) || ?s1 > ${at}))
      ?p p:P102 ?m . ?m ps:P102 ?party . OPTIONAL { ?m pq:P580 ?m0 } OPTIONAL { ?m pq:P582 ?m1 }
      FILTER((!BOUND(?m0) || ?m0 <= ${at}) && (!BOUND(?m1) || ?m1 > ${at}))
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`);
    for (const x of res) rows.push({ id: byQ.get(x.c.value.split('/').pop()), role, party: x.party.value.split('/').pop(), name: x.partyLabel.value });
  }
  const parties = [...new Set(rows.map((r) => r.party))], align = {};
  for (let k = 0; k < parties.length; k += 80) {
    const res = await sparql(`wd_party_${REF_YEAR}_align_${k}.json`, `SELECT ?party ?aLabel WHERE { VALUES ?party { ${parties.slice(k, k + 80).map((x) => 'wd:' + x).join(' ')} } ?party wdt:P1387 ?a . SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`);
    for (const x of res) if (x.aLabel) (align[x.party.value.split('/').pop()] ??= []).push(x.aLabel.value.toLowerCase());
  }
  const out = {};
  for (const c of countries) {
    const mine = rows.filter((r) => r.id === c.id && !/independent politician|military dictatorship|nonpartisan/i.test(r.name));
    if (!mine.length) continue;
    const pres = ['presidential', 'semi_presidential', 'one_party', 'military'].includes(c.government.form);
    const order = pres ? ['hos', 'hog'] : ['hog', 'hos'];
    const cand = mine.filter((r) => r.role === order[0]).length ? mine.filter((r) => r.role === order[0]) : mine;
    const both = cand.find((r) => mine.some((o) => o.role !== r.role && o.party === r.party));
    const pick = both ?? cand.find((r) => align[r.party]) ?? cand[0];
    const labels = align[pick.party] ?? [];
    const pos = labels.map((l) => ALIGN_POS.find(([re]) => re.test(l))?.[1]).filter((v) => v !== undefined);
    let p = pos.length ? pos.reduce((a, b) => a + b, 0) / pos.length : /communist|workers'|socialist/i.test(pick.name) ? -0.7 : null;
    let family = p === null ? null : p <= -0.7 ? 0 : p <= -0.2 ? 1 : p < 0.15 ? 3 : p < 0.45 ? 4 : p < 0.75 ? 5 : 6;
    if (/islam|christian democra|hindu|buddhist/i.test(pick.name)) { family = 7; p ??= 0.5; }
    if (family === null) continue;
    out[c.id] = { name: pick.name, family, pos: +p.toFixed(2), s: 'WD' };
  }
  return out;
}

// --- Leaders: the person in charge at the end of the reference year (Wikidata), and Archigos base rates -----------
// The effective leader follows the same rule as the ruling party: head of state in presidential, semi-presidential,
// one-party and military systems, head of government otherwise.
async function leaders(regions, countries) {
  const at = `"${REF_YEAR}-12-31T00:00:00Z"^^xsd:dateTime`;
  const qids = [...new Set(regions.filter((r) => r.wikidata && r.owner === r.id).map((r) => r.wikidata))];
  const byQ = new Map(regions.map((r) => [r.wikidata, r.owner]));
  const rows = [];
  for (const [role, prop] of [['hog', 'P6'], ['hos', 'P35']]) for (let k = 0; k < qids.length; k += 40) {
    const txt = await cached(`wd_leader_${REF_YEAR}_${role}_${k}.json`, 'https://query.wikidata.org/sparql', { method: 'POST', headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'query=' + encodeURIComponent(`SELECT ?c ?p ?pLabel ?born ?s0 WHERE { VALUES ?c { ${qids.slice(k, k + 40).map((x) => 'wd:' + x).join(' ')} }
      ?c p:${prop} ?s . ?s ps:${prop} ?p . OPTIONAL { ?s pq:P580 ?s0 } OPTIONAL { ?s pq:P582 ?s1 }
      FILTER((!BOUND(?s0) || ?s0 <= ${at}) && (!BOUND(?s1) || ?s1 > ${at})) OPTIONAL { ?p wdt:P569 ?born }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". } }`) });
    for (const x of JSON.parse(txt).results.bindings) {
      const id = byQ.get(x.c.value.split('/').pop());
      if (!id || /^Q\d+$/.test(x.pLabel.value)) continue;
      rows.push({ id, role, name: x.pLabel.value, born: x.born ? +x.born.value.slice(0, 4) : null, since: x.s0 ? x.s0.value.slice(0, 10) : null });
    }
  }
  const out = {};
  for (const c of countries) {
    const pres = ['presidential', 'semi_presidential', 'one_party', 'military'].includes(c.government.form);
    const mine = rows.filter((r) => r.id === c.id), order = pres ? ['hos', 'hog'] : ['hog', 'hos'];
    const pick = mine.filter((r) => r.role === order[0]).sort((a, b) => (b.since ?? '').localeCompare(a.since ?? ''))[0] ?? mine.find((r) => r.role === order[1]);
    if (pick && pick.born && pick.born > REF_YEAR - 100) out[c.id] = { name: pick.name, born: pick.born, since: pick.since, role: pick.role, s: 'WD' };
  }
  return out;
}

/** Archigos 4.1 (Goemans, Gleditsch & Chiozza 2009): leaders who left office 1975-2015, by how they left, their tenure
 *  and their age at entry and exit (validation targets for systems/leaders.ts). */
async function archigos() {
  const [h, ...rows] = (await cached('archigos41.txt', 'http://ksgleditsch.com/data/1March_Archigos_4.1.txt')).trim().split(/\r?\n/).map((l) => l.split('\t'));
  const k = Object.fromEntries(h.map((x, i) => [x, i]));
  const exits = {}, tenure = [], entryAge = [], exitAge = [];
  for (const r of rows) {
    const end = +r[k.enddate].slice(0, 4), start = +r[k.startdate].slice(0, 4), born = +r[k.yrborn];
    if (!(end >= 1975 && end <= 2015) || r[k.exit] === 'Still in Office') continue;
    exits[r[k.exit]] = (exits[r[k.exit]] ?? 0) + 1;
    tenure.push((Date.parse(r[k.enddate]) - Date.parse(r[k.startdate])) / 3.15576e10);
    if (born > 1800) { entryAge.push(start - born); exitAge.push(end - born); }
  }
  const med = (xs) => { const t = xs.slice().sort((a, b) => a - b); return +t[t.length >> 1].toFixed(1); };
  const n = tenure.length;
  return { period: '1975-2015', exits: n, exitShares: Object.fromEntries(Object.entries(exits).map(([e, x]) => [e, +(x / n).toFixed(3)])), medianTenure: med(tenure), medianEntryAge: med(entryAge), medianExitAge: med(exitAge) };
}

// --- UN General Assembly ideal points (foreign-policy position) ----------------------------
async function ungaIdeal() {
  const txt = await cached('unga_ideal.csv', 'https://dataverse.harvard.edu/api/access/datafile/14098429');
  const [h, ...rows] = txt.trim().split(/\r?\n/);
  const k = h.split(',').map((x) => x.replace(/"/g, '')), iIso = k.indexOf('iso3c'), iY = k.indexOf('year'), iV = k.indexOf('IdealPointFP');
  const out = {};
  for (const l of rows) {
    const r = l.split(',').map((x) => x.replace(/"/g, ''));
    const iso = r[iIso], y = +r[iY], v = +r[iV];
    if (!iso || iso === 'NA' || y > REF_YEAR || y < MIN_YEAR || !Number.isFinite(v)) continue;
    if (!out[iso] || y > out[iso].y) out[iso] = { v, y };
  }
  return out;
}

// --- World Religion Project (COW codes) ----------------------------------------------
async function religion(countries) {
  const lines = (await cached('WRP_national.csv', 'https://correlatesofwar.org/wp-content/uploads/WRP_national.csv')).trim().split('\n');
  const head = lines[0].split(','), col = Object.fromEntries(head.map((h, i) => [h, i]));
  const cw = await cowCrosswalk(countries);
  const year = [...new Set(lines.slice(1).map((l) => +l.split(',')[0]))].filter((y) => y <= REF_YEAR).sort((a, b) => b - a)[0];
  const out = {};
  // rows of the reference WRP year first; states that did not exist yet (e.g. Montenegro, Timor-Leste in 2000) take
  // their own earliest later observation, flagged by its year
  const rows = lines.slice(1).map((l) => l.split(',')).filter((r) => +r[0] >= year)
    .sort((a, b) => (+a[0] === year ? 0 : +a[0]) - (+b[0] === year ? 0 : +b[0]));
  for (const r of rows) {
    const id = cw.abb(r[2]);
    if (!id) { if (+r[0] === year) console.warn('WRP: unmatched', r[2], cw.name(r[2])); continue; }
    if (out[id]) continue;
    const sh = RELIGIONS.map(([k]) => +r[col[k]] || 0);
    // a family total above the sum of its denominations goes to that family's "other" category
    for (const [fam, tot] of Object.entries(FAMILY_TOTAL)) {
      const idx = RELIGIONS.map((x, i) => (x[2] === fam ? i : -1)).filter((i) => i >= 0);
      const gap = (+r[col[tot]] || 0) - idx.reduce((s, i) => s + sh[i], 0);
      if (gap > 0) sh[idx[idx.length - 1]] += gap;
    }
    const tot = sh.reduce((a, b) => a + b, 0);
    out[id] = { s: 'WRP', y: +r[0], reliability: r[col.reliabilevel], shares: sh.map((x) => +(x / tot).toFixed(5)) };
  }
  for (const [id, f] of Object.entries(RELIGION_FIXED)) out[id] = { s: f.s, y: f.y, shares: RELIGIONS.map(([k]) => f.shares[k] || 0) };
  for (const [id, src] of Object.entries(RELIGION_PROXY)) if (out[src]) out[id] = { ...out[src], s: 'PROXY', proxy: src };
  return { year, byId: out };
}

const cachedSync = (name) => (fs.existsSync(path.join(CACHE, name)) ? fs.readFileSync(path.join(CACHE, name), 'utf8') : null);
async function cached(name, url, opts = {}) {
  const f = path.join(CACHE, name);
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(url, { method: opts.method, body: opts.body, signal: AbortSignal.timeout(90000), headers: { 'User-Agent': 'world-sim-data-build/0.1', ...(opts.headers || {}) } });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      const t = await r.text();
      fs.writeFileSync(f, t);
      return t;
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((res) => setTimeout(res, 2000 * (attempt + 1)));
    }
  }
}

// --- World Bank -------------------------------------------------------------
const WB_NAME_FIX = { 'Taiwan, China': 'TWN' };
async function wbIndicator(code, source, stat = 'latest', from = MIN_YEAR, to = REF_YEAR) {
  const src = source === 'WGI' ? '&source=3' : '&source=2'; // explicit source avoids slow/hanging API routes
  const url = (d) => `https://api.worldbank.org/v2/country/all/indicator/${code}?format=json&per_page=20000&date=${d}${src}`;
  let rows;
  try {
    rows = JSON.parse(await cached(`wb_${code}_${from}_${to}.json`, url(`${from}:${to}`)))[1] || [];
  } catch {
    // some series return 502 for multi-year ranges; fall back to one request per year
    rows = [];
    for (let y = to; y >= from; y--) rows.push(...(JSON.parse(await cached(`wb_${code}_${y}.json`, url(y)))[1] || []));
  }
  const best = {}, sum = {}; // iso3 -> {v, y}
  for (const r of rows) {
    const iso = r.countryiso3code || WB_NAME_FIX[r.country.value];
    if (!iso || r.value == null) continue;
    const y = +r.date;
    if (!best[iso] || y > best[iso].y) best[iso] = { v: r.value, y };
    (sum[iso] ??= []).push(r.value);
  }
  if (stat === 'mean') for (const iso of Object.keys(best)) best[iso].v = sum[iso].reduce((a, b) => a + b, 0) / sum[iso].length;
  return best;
}

// Education: adults' mean years of schooling (25+, Barro-Lee based) and children's expected years from the UNDP
// Human Development Report time series; harmonised test scores (learning) from the World Bank Human Capital Index.
async function education() {
  const [h, ...rows] = (await cached('hdr25.csv', 'https://hdr.undp.org/sites/default/files/2025_HDR/HDR25_Composite_indices_complete_time_series.csv'))
    .trim().split(/\r?\n/).map((l) => l.replace(/"[^"]*"/g, 'x').split(','));
  const col = Object.fromEntries(h.map((k, i) => [k, i]));
  const latest = (prefix, hi = REF_YEAR, lo = MIN_YEAR) => {
    const out = {};
    for (const r of rows) for (let y = hi; y >= lo; y--) {
      const v = r[col[`${prefix}_${y}`]];
      if (v !== undefined && v !== '') { out[r[0]] = { v: +v, y }; break; }
    }
    return out;
  };
  // HCI test scores exist for 2010-2020 only: the latest up to the reference year, or the earliest (2010) for an
  // earlier start (learning moves about one point a year, so this is a small, documented approximation)
  const hci = JSON.parse(await cached('wb_HD.HCI.HLOS.json', 'https://api.worldbank.org/v2/country/all/indicator/HD.HCI.HLOS?format=json&per_page=20000&source=63&date=2010:2020'))[1] || [];
  const learning = {};
  for (const r of hci) {
    const iso = r.countryiso3code, y = +r.date;
    if (!iso || r.value == null) continue;
    const better = !learning[iso] || (y <= REF_YEAR ? y > learning[iso].y || learning[iso].y > REF_YEAR : y < learning[iso].y && learning[iso].y > REF_YEAR);
    if (better) learning[iso] = { v: r.value, y };
  }
  // trend of adults' schooling over the ten years before the latest observation (calibrates cohort replacement)
  const mys = latest('mys'), schoolTrend = {};
  for (const r of rows) {
    const o = mys[r[0]], old = o && r[col[`mys_${o.y - 10}`]];
    if (old) schoolTrend[r[0]] = { v: +((o.v - +old) / 10).toFixed(4), y: o.y };
  }
  const early = REF_YEAR - 10; // for the curve drift (same window as the demographic curves)
  // school expectancy of the generation now entering adulthood (~15 years earlier; the series starts in 1990)
  const lagHi = Math.max(1990, REF_YEAR - 15);
  return { schoolYears: mys, expectedYears: latest('eys'), learning, schoolTrend, expectedYearsEarly: latest('eys', early, early - 5), expectedYearsLag: latest('eys', lagHi, lagHi - 5) };
}

// --- Ethnic groups: Ethnic Power Relations 2021 (politically relevant groups, size, access to power) and GeoEPR
// (settlement areas) -------------------------------------------------------------------------------------------
const EPR_STATUS = { DISCRIMINATED: 0, POWERLESS: 1, 'SELF-EXCLUSION': 1, 'JUNIOR PARTNER': 2, 'STATE COLLAPSE': 2, 'SENIOR PARTNER': 3, DOMINANT: 4, MONOPOLY: 4 };
const parseCsv = (txt) => txt.trim().split(/\r?\n/).map((l) => {
  const out = []; let cur = '', q = false;
  for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; }
  out.push(cur); return out;
});
/** Planar point-in-polygon (even-odd) over a GeoJSON Polygon/MultiPolygon; fine at province-centroid scale. */
function inPolygon(geom, [x, y]) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  let inside = false;
  for (const poly of polys) for (const ring of poly) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
async function ethnicGroups(countries, regions, provinces) {
  const cw = await cowCrosswalk(countries), gw = (x) => GW_FIX[+x] ?? cw.num(x);
  const [h, ...rows] = parseCsv(await cached('EPR-2021.csv', 'https://icr.ethz.ch/data/epr/core/EPR-2021.csv'));
  const k = Object.fromEntries(h.map((x, i) => [x, i]));
  const Y = Math.min(REF_YEAR, 2021); // EPR 2021 ends in 2021: later reference years use 2021 statuses
  const ids = new Set(countries.map((c) => c.id)), byCountry = {}, unmatched = new Set();
  // yearly status of every group over the 21 years up to Y, for the base rates of inclusion and exclusion
  const series = {};
  for (const r of rows) {
    const st = EPR_STATUS[r[k.status]], from = +r[k.from], to = +r[k.to];
    if (st === undefined) continue; // IRRELEVANT: not politically relevant
    for (let y = Math.max(from, Y - 21); y <= Math.min(to, Y); y++) (series[r[k.gwgroupid]] ??= {})[y] = st;
    if (from > Y || to < Y) continue;
    const id = gw(r[k.gwid]);
    if (!id || !ids.has(id)) { unmatched.add(r[k.statename]); continue; }
    (byCountry[id] ??= []).push({ name: r[k.group], gid: +r[k.gwgroupid], size: +r[k.size], status: st, aut: r[k.reg_aut] === 'true' ? 1 : 0, provinces: [] });
  }
  let inc = 0, exc = 0, atRiskEx = 0, atRiskIn = 0;
  for (const s of Object.values(series)) for (let y = Y - 20; y <= Y; y++) {
    if (s[y] == null || s[y - 1] == null) continue;
    if (s[y - 1] <= 1) { atRiskEx++; if (s[y] >= 2) inc++; } else { atRiskIn++; if (s[y] <= 1) exc++; }
  }
  // homelands: province centroids inside the group's GeoEPR polygon (regional groups only)
  const geo = JSON.parse(await cached('GeoEPR-2021.geojson', 'https://icr.ethz.ch/data/epr/geoepr/GeoEPR-2021.geojson'));
  const ownerOf = Object.fromEntries(regions.map((r) => [r.id, r.owner]));
  const provOf = {};
  provinces.forEach((p, i) => (provOf[ownerOf[p.region]] ??= []).push(i));
  const REGIONAL = new Set(['Regionally based', 'Regional & urban', 'Aggregate']);
  for (const f of geo.features) {
    const p = f.properties;
    if (p.from > Y || p.to < Y || !REGIONAL.has(p.type) || !f.geometry) continue;
    const id = gw(p.gwid), g = byCountry[id]?.find((x) => x.gid === p.gwgroupid);
    if (!g) continue;
    for (const i of provOf[id] ?? []) if (inPolygon(f.geometry, provinces[i].centroid)) g.provinces.push(i);
  }
  // last year each group lost access to power (included → excluded), for the "recently downgraded" risk
  for (const gs of Object.values(byCountry)) for (const g of gs) {
    const s = series[g.gid] ?? {};
    let down = null;
    for (let y = Y - 20; y <= Y; y++) if (s[y] != null && s[y - 1] != null && s[y - 1] >= 2 && s[y] <= 1) down = y;
    g.down = down; g.regional = g.provinces.length > 0; delete g.gid;
  }
  return {
    byCountry, year: Y, unmatched: [...unmatched],
    rates: { include: +(inc / atRiskEx).toFixed(4), exclude: +(exc / atRiskIn).toFixed(4), groupYears: atRiskEx + atRiskIn, from: Y - 20, to: Y },
  };
}

// Bilateral goods trade: IMF International Trade in Goods (IMTS, successor of DOTS), exports FOB by reporter and
// partner at the reference year. Pair totals X_ij + X_ji (each direction as its exporter reports it); each country keeps
// its largest partners (the simulation's partner sets are drawn from these).
async function bilateralTrade(countries) {
  const txt = await cached(`imts_XG_${REF_YEAR}.csv`, `https://api.imf.org/external/sdmx/2.1/data/IMTS/.XG_FOB_USD..A?startPeriod=${REF_YEAR}&endPeriod=${REF_YEAR}`, { headers: { Accept: 'application/vnd.sdmx.data+csv;version=1.0.0' } });
  const [h, ...rows] = parseCsv(txt);
  const k = Object.fromEntries(h.map((x, i) => [x, i]));
  const byCode = new Map(countries.flatMap((c) => c.members.map((m) => [m.dataCode, c.id])));
  const x = new Map(); // "A|B" -> exports A→B
  for (const r of rows) {
    const a = byCode.get(r[k.COUNTRY]), b = byCode.get(r[k.COUNTERPART_COUNTRY]), v = +r[k.OBS_VALUE];
    if (!a || !b || a === b || !(v > 0)) continue;
    x.set(`${a}|${b}`, (x.get(`${a}|${b}`) ?? 0) + v);
  }
  const total = new Map();
  for (const [key, v] of x) { const [a, b] = key.split('|'), pk = a < b ? `${a}|${b}` : `${b}|${a}`; total.set(pk, (total.get(pk) ?? 0) + v); }
  const per = {};
  for (const [pk, v] of total) for (const id of pk.split('|')) (per[id] ??= []).push([pk, v]);
  const keep = new Set();
  for (const list of Object.values(per)) for (const [pk] of list.sort((p, q) => q[1] - p[1]).slice(0, 40)) keep.add(pk);
  const pairs = [...keep].sort().map((pk) => [...pk.split('|'), Math.round(total.get(pk))]);
  return { year: REF_YEAR, s: 'IMF_IMTS', reporters: new Set([...x.keys()].map((key) => key.split('|')[0])).size, pairs };
}

// Systemic banking crises (Laeven & Valencia, via the World Bank's Global Financial Development Database, GFDD.OI.19,
// 1970-2017): base rate of onsets per country-year at risk, spell lengths, the largest yearly wave, the growth drop in
// onset years, and each country's last crisis year. Only years up to the reference year are used.
async function bankingCrises(countries) {
  const to = Math.min(REF_YEAR, 2017), from = 1980;
  const rows = JSON.parse(await cached('wb_GFDD.OI.19.json', 'https://api.worldbank.org/v2/country/all/indicator/GFDD.OI.19?format=json&per_page=20000&date=1970:2017&source=32'))[1] || [];
  const growthRows = JSON.parse(await cached('wb_growth_1977_2017.json', 'https://api.worldbank.org/v2/country/all/indicator/NY.GDP.MKTP.KD.ZG?format=json&per_page=20000&date=1977:2017&source=2'))[1] || [];
  const s = {}, g = {};
  for (const r of rows) if (r.countryiso3code && r.value != null) (s[r.countryiso3code] ??= {})[+r.date] = r.value;
  for (const r of growthRows) if (r.countryiso3code && r.value != null) (g[r.countryiso3code] ??= {})[+r.date] = r.value;
  const codes = new Set(countries.flatMap((c) => c.members.map((m) => m.dataCode)));
  let onsets = 0, atRisk = 0;
  const spells = [], perYear = {}, drops = [], last = {};
  for (const [iso, ys] of Object.entries(s)) {
    if (!codes.has(iso)) continue;
    for (let y = from; y <= to; y++) {
      if (ys[y] === 1) last[iso] = y;
      if (ys[y] == null || ys[y - 1] == null || ys[y - 1] === 1) continue;
      atRisk++;
      if (ys[y] !== 1) continue;
      onsets++; perYear[y] = (perYear[y] ?? 0) + 1;
      let len = 0; while (ys[y + len] === 1 && y + len <= to) len++;
      spells.push(len);
      const gr = g[iso], pre = [1, 2, 3].map((k) => gr?.[y - k]).filter((v) => v != null);
      if (gr?.[y] != null && gr?.[y + 1] != null && pre.length === 3) drops.push((gr[y] + gr[y + 1]) / 2 - pre.reduce((a, v) => a + v, 0) / 3);
    }
  }
  const med = (xs) => { const t = xs.slice().sort((a, b) => a - b); return t.length ? t[t.length >> 1] : null; };
  const byId = {};
  for (const c of countries) { const y = Math.max(...c.members.map((m) => last[m.dataCode] ?? -Infinity)); if (y > 0) byId[c.id] = y; }
  return {
    from, to, onsets, rate: +(onsets / atRisk).toFixed(4), medianSpell: med(spells), meanSpell: +(spells.reduce((a, x) => a + x, 0) / spells.length).toFixed(2),
    maxWave: Math.max(...Object.values(perYear)), maxWaveYear: +Object.entries(perYear).sort((a, b) => b[1] - a[1])[0][0],
    growthDrop: +(med(drops) ?? 0).toFixed(2), lastCrisis: byId,
  };
}

// UN World Population Prospects 2024 (medium variant): mean age of childbearing at the reference year (model input),
// and the UN's projections for 2050 and 2100 (validation only; never read by the simulation)
async function wpp() {
  const gz = path.join(CACHE, 'wpp24_indicators.csv.gz');
  if (!fs.existsSync(gz)) {
    const r = await fetch('https://population.un.org/wpp/assets/Excel%20Files/1_Indicator%20(Standard)/CSV_FILES/WPP2024_Demographic_Indicators_Medium.csv.gz', { signal: AbortSignal.timeout(300000) });
    if (!r.ok) throw new Error(`WPP ${r.status}`);
    fs.writeFileSync(gz, Buffer.from(await r.arrayBuffer()));
  }
  const [h, ...rows] = parseCsv(zlib.gunzipSync(fs.readFileSync(gz)).toString('utf8').replace(/^\uFEFF/, ''));
  const k = Object.fromEntries(h.map((x, i) => [x, i]));
  const mac = {}, proj = {};
  for (const r of rows) {
    const iso = r[k.ISO3_code], y = +r[k.Time];
    if (!iso || r[k.LocTypeName] !== 'Country/Area') continue;
    if (y === REF_YEAR) mac[iso] = { v: +r[k.MAC], y };
    if (y === 2050 || y === 2100) Object.assign(proj[iso] ??= {}, { [`pop${y}`]: +r[k.TPopulation1July] * 1000, [`tfr${y}`]: +r[k.TFR], [`e0${y}`]: +r[k.LEx] });
  }
  return { mac, proj };
}

// Standard deviation of annual real GDP growth over VOL_FROM..VOL_TO (excludes the COVID shock). Needs >= 10 observations.
async function growthVolatility() {
  const txt = await cached(`wb_growth_${VOL_FROM}_${VOL_TO}.json`, `https://api.worldbank.org/v2/country/all/indicator/NY.GDP.MKTP.KD.ZG?format=json&per_page=20000&date=${VOL_FROM}:${VOL_TO}&source=2`);
  const by = {};
  for (const r of JSON.parse(txt)[1] || []) if (r.countryiso3code && r.value != null) (by[r.countryiso3code] ??= []).push(r.value);
  const out = {};
  for (const [iso, xs] of Object.entries(by)) {
    if (xs.length < 10) continue;
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    out[iso] = { v: Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)), y: VOL_TO };
  }
  return out;
}

// --- IMF --------------------------------------------------------------------
async function imfIndicator(code) {
  const txt = await cached(`imf_${code}.json`, `https://www.imf.org/external/datamapper/api/v1/${code}`);
  const vals = JSON.parse(txt).values?.[code] || {};
  const best = {};
  for (const [iso, series] of Object.entries(vals)) {
    for (let y = REF_YEAR; y >= MIN_YEAR; y--) {
      if (series[y] != null) { best[iso] = { v: series[y], y }; break; }
    }
  }
  return best;
}
const IMF_ALIAS = { UVK: 'XKX', WBG: 'PSE' }; // IMF code -> our data code

// --- Wikidata: form of government -------------------------------------------
// Queried by the Wikidata QID that Natural Earth stores for each feature. Collects:
//  gov  = labels of "basic form of government" (P122)
//  kind = labels of "instance of" (P31), e.g. "communist state", "Commonwealth realm"
//  sameOffice = head of state office (P1906) equals head of government office (P1313)
async function wikidataGov(qids) {
  const q = `SELECT ?c (GROUP_CONCAT(DISTINCT ?gl; separator="; ") AS ?gov) (GROUP_CONCAT(DISTINCT ?kl; separator="; ") AS ?kind)
    (GROUP_CONCAT(DISTINCT STR(?hos); separator=" ") AS ?hosO) (GROUP_CONCAT(DISTINCT STR(?hog); separator=" ") AS ?hogO) WHERE {
    VALUES ?c { ${qids.map((q) => 'wd:' + q).join(' ')} }
    OPTIONAL { ?c wdt:P122 ?g . ?g rdfs:label ?gl FILTER(lang(?gl)="en") }
    OPTIONAL { ?c wdt:P31 ?k . ?k rdfs:label ?kl FILTER(lang(?kl)="en") }
    OPTIONAL { ?c wdt:P1906 ?hos } OPTIONAL { ?c wdt:P1313 ?hog }
  } GROUP BY ?c`;
  const txt = await cached('wd_gov_v2.json', 'https://query.wikidata.org/sparql', {
    method: 'POST', body: 'query=' + encodeURIComponent(q),
    headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  const out = {};
  for (const b of JSON.parse(txt).results.bindings) {
    const hos = (b.hosO?.value || '').split(' ').filter(Boolean), hog = (b.hogO?.value || '').split(' ').filter(Boolean);
    out[b.c.value.split('/').pop()] = { gov: b.gov?.value || '', kind: b.kind?.value || '', sameOffice: hos.length > 0 && hos.some((h) => hog.includes(h)) };
  }
  return out;
}
// Keyword classification. Order = priority. Raw labels are kept in the output so every classification is auditable.
const GOV_RULES = [
  ['military', /military junta|military dictatorship|stratocracy/],
  ['one_party', /one-party|single-party|communist state|socialist state|juche|marxist/],
  ['absolute_monarchy', /absolute monarchy/],
  ['theocracy', /theocracy|islamic republic/],
  ['constitutional_monarchy', /constitutional monarchy|parliamentary monarchy|commonwealth realm|federal monarchy|elective monarchy/],
  ['semi_presidential', /semi-presidential/],
  ['presidential', /presidential system|presidential republic/],
  ['parliamentary', /parliamentary/],
  ['monarchy_other', /monarchy/],
];
// Curated corrections where Wikidata labels are missing or misleading. Each states its basis; keep this list short.
const GOV_OVERRIDE = {
  CHN: ['one_party', 'curated: Constitution of the PRC, Art. 1 (leadership of the Communist Party of China)'],
  LAO: ['one_party', 'curated: Constitution of the Lao PDR, Art. 3 (Lao People\'s Revolutionary Party)'],
  MMR: ['military', 'curated: military State Administration Council governing since the February 2021 coup'],
  AUS: ['constitutional_monarchy', 'curated: Commonwealth realm, Australian Constitution s.2/s.61'],
  IND: ['parliamentary', 'curated: Constitution of India, Art. 74-75 (council of ministers responsible to Lok Sabha)'],
  KEN: ['presidential', 'curated: Constitution of Kenya 2010, Art. 130-131'],
};
function classifyGov(w) {
  if (!w) return { form: 'unclassified', basis: 'no Wikidata entry' };
  const s = `${w.gov}; ${w.kind}`.toLowerCase();
  for (const [k, re] of GOV_RULES) if (re.test(s)) return { form: k, basis: 'P122/P31 labels' };
  // Fallback: a republic whose head of state also heads the government is presidential; otherwise unknown.
  if (/republic/.test(s) && w.sameOffice) return { form: 'presidential', basis: 'head of state office = head of government office (P1906/P1313)' };
  if (/republic|democracy/.test(s)) return { form: 'republic_other', basis: 'P122/P31 labels' };
  return { form: 'unclassified', basis: 'no matching labels' };
}

// --- Regions and entities from Natural Earth ---------------------------------
// Natural Earth groups features by sovereignty (SOV_A3). We follow it, with explicit overrides where the
// NE grouping does not match the entity we want to simulate. Each override is documented in DATA_SOURCES.md.
// flags flagcdn does not carry, as HSL of their main colour: Northern Cyprus (red on white), Somaliland (green band)
const FLAG_FALLBACK = { CYN: [0, 0.8, 0.45], SOL: [140, 0.7, 0.35] };

const ENTITY_OVERRIDE = {
  PSX: { entity: 'PSE', status: 'partially_recognized' }, // NE files Palestine under Israel's sovereignty group
  SAH: { entity: 'ESH', status: 'non_self_governing' },   // Western Sahara: status unresolved; de facto Moroccan administration of most of it is NOT modelled yet
  KAS: { entity: null, status: 'contested_unowned' },     // Siachen Glacier
  ATA: { entity: null, status: 'antarctic_treaty' },
};
const STATUS_BY_SOV = { TWN: 'partially_recognized', KOS: 'partially_recognized', CYN: 'partially_recognized', SOL: 'unrecognized' };
const WB_ALIAS = { KSV: 'XKX', WBG: 'PSE', IMY: 'IMN', CHI: null };
const dataCode = (p) => {
  const c = [p.ISO_A3_EH, p.ISO_A3, p.WB_A3, p.ADM0_A3].find((x) => x && x !== '-99'); // NE's WB_A3 uses some retired codes (ROM, ZAR, TMP, ADO)
  return c in WB_ALIAS ? WB_ALIAS[c] : c;
};

async function main() {
  const ne = JSON.parse(await cached('ne50.geojson', 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson'));
  const feats = ne.features.sort((a, b) => a.properties.ADM0_A3.localeCompare(b.properties.ADM0_A3));

  // Entity code for each sovereignty group = data code of its HOMEPART core feature.
  const sovCore = {};
  for (const f of feats) {
    const p = f.properties;
    if (p.ADMIN === p.SOVEREIGNT && !ENTITY_OVERRIDE[p.ADM0_A3]) sovCore[p.SOV_A3] = { code: dataCode(p) || p.ADM0_A3, name: p.SOVEREIGNT };
  }
  const missingCore = [...new Set(feats.map((f) => f.properties.SOV_A3))].filter((s) => !sovCore[s] && !feats.every((f) => f.properties.SOV_A3 !== s || ENTITY_OVERRIDE[f.properties.ADM0_A3]));
  if (missingCore.length) throw new Error('no core feature for sovereignty ' + missingCore);

  const regions = feats.map((f, i) => {
    const p = f.properties;
    const ov = ENTITY_OVERRIDE[p.ADM0_A3];
    const owner = ov ? ov.entity : sovCore[p.SOV_A3].code;
    return {
      id: p.ADM0_A3, name: p.NAME, owner, dataCode: dataCode(p), wbRegion: p.REGION_WB, continent: p.CONTINENT,
      neType: p.TYPE, homepart: p.HOMEPART === 1, wikidata: p.WIKIDATAID, iso2: p.ISO_A2_EH,
      status: ov?.status ?? (p.TYPE === 'Dependency' ? 'dependency' : 'integral'),
      nePop: p.POP_EST, nePopYear: p.POP_YEAR, neGdpMd: p.GDP_MD, neGdpYear: p.GDP_YEAR, idx: i,
    };
  });

  // Geometry: build a topology so shared arcs give land borders and unshared arcs give coastline.
  const fc = { type: 'FeatureCollection', features: feats.map((f, i) => ({ type: 'Feature', id: regions[i].id, properties: { name: regions[i].name }, geometry: f.geometry })) };
  const topo = topology({ regions: fc });
  const geoms = topo.objects.regions.geometries;
  const nb = neighbors(geoms);
  const arcUse = new Map();
  const collectArcs = (g, fn) => {
    const walk = (a) => (Array.isArray(a) ? a.forEach(walk) : fn(a < 0 ? ~a : a));
    walk(g.arcs || []);
  };
  geoms.forEach((g, i) => collectArcs(g, (a) => arcUse.set(a, (arcUse.get(a) || 0) + 1)));
  const arcLenKm = (a) => geoLength(feature(topo, { type: 'LineString', arcs: [a] })) * EARTH_R_KM;
  const gj = feature(topo, topo.objects.regions);
  regions.forEach((r, i) => {
    const f = gj.features[i];
    r.areaKm2 = Math.round(geoArea(f) * EARTH_R_KM ** 2);
    const c = geoCentroid(f);
    r.centroid = [+c[0].toFixed(3), +c[1].toFixed(3)];
    let coast = 0;
    collectArcs(geoms[i], (a) => { if (arcUse.get(a) === 1) coast += arcLenKm(a); });
    r.coastKm = Math.round(coast);
    r.landNeighbors = nb[i].map((j) => regions[j].id);
  });

  // Indicators
  const ind = {};
  // fetch World Bank series 6 at a time (the API is slow per request, not rate-limited at this level)
  const queue = Object.entries(WDI);
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) { const [field, [src, code, , stat]] = job; ind[field] = await wbIndicator(code, src, stat); process.stdout.write('.'); }
  }));
  for (const [field, [, code]] of Object.entries(IMF)) {
    const raw = await imfIndicator(code);
    ind[field] = {};
    for (const [k, v] of Object.entries(raw)) ind[field][IMF_ALIAS[k] || k] = v;
    process.stdout.write('.');
  }
  ind.growthSd = await growthVolatility();
  const vd = await vdem();
  ind.vdemEdi = vd.edi; ind.regimeRow = vd.row;
  ind.unIdeal = await ungaIdeal();
  Object.assign(ind, await education());
  const un = await wpp();
  ind.mac = un.mac;
  const gov = await wikidataGov([...new Set(regions.map((r) => r.wikidata).filter(Boolean))]);
  console.log();

  // Aggregate member regions into entities.
  const entityIds = [...new Set(regions.map((r) => r.owner).filter(Boolean))].sort();
  const countries = entityIds.map((id) => {
    const members = regions.filter((r) => r.owner === id);
    const core = members.find((r) => r.dataCode === id) || members.find((r) => r.homepart) || members[0];
    const sov = Object.values(sovCore).find((s) => s.code === id);
    const status = members.map((m) => ENTITY_OVERRIDE[m.id]?.status).find(Boolean) || STATUS_BY_SOV[feats[core.idx].properties.SOV_A3] || 'recognized';
    return {
      id, name: sov?.name || core.name, status, wbRegion: core.wbRegion, continent: core.continent,
      regions: members.map((m) => m.id), fields: {}, members: [core, ...members.filter((m) => m !== core)],
    };
  });

  const allFields = {
    ...WDI, ...IMF, growthSd: ['WDI', `NY.GDP.MKTP.KD.ZG (sd ${VOL_FROM}-${VOL_TO})`, 'gavg'],
    // political fields come from the core territory only (China's regime is not averaged with Hong Kong's)
    vdemEdi: ['VDEM', 'electdem_vdem (v2x_polyarchy)', 'core'], regimeRow: ['VDEM', 'regime_row_owid (v2x_regime)', 'core'],
    unIdeal: ['UNGA', 'IdealPointFP', 'core'],
    schoolYears: ['HDR', 'mys (mean years of schooling, age 25+)', 'wavg'], expectedYears: ['HDR', 'eys (expected years of schooling)', 'wavg'],
    expectedYearsLag: ['HDR', 'eys 15 years before the reference year (1990 at the earliest)', 'wavg'],
    schoolTrend: ['HDR', 'mys: change per year over the previous ten years', 'wavg'],
    mac: ['WPP', 'MAC (mean age of mothers at childbirth)', 'wavg'],
    learning: ['HCI', 'HD.HCI.HLOS (harmonised test scores, 300-625)', 'wavg'],
  };
  for (const c of countries) {
    // weights for averages: data population / GDP of each member (or NE estimate)
    const w = (m, key) => ind[key][m.dataCode]?.v ?? (key === 'pop' ? m.nePop : m.neGdpMd * 1e6) ?? 0;
    for (const [field, [src, , agg]] of Object.entries(allFields)) {
      const obs = (agg === 'core' ? c.members.slice(0, 1) : c.members).map((m) => ({ m, o: ind[field][m.dataCode] })).filter((x) => x.o);
      if (!obs.length) continue;
      let v;
      if (agg === 'sum') v = obs.reduce((s, x) => s + x.o.v, 0);
      else if (agg === 'core') v = obs[0].o.v;
      else {
        const key = agg === 'wavg' ? 'pop' : 'gdp';
        const tw = obs.reduce((s, x) => s + w(x.m, key), 0);
        v = tw > 0 ? obs.reduce((s, x) => s + x.o.v * w(x.m, key), 0) / tw : obs[0].o.v;
      }
      // core member's year represents the field; mixed years across members are rare (small dependencies)
      const y = (obs.find((x) => x.m === c.members[0]) || obs[0]).o.y;
      c.fields[field] = { v: +v.toPrecision(6), y, s: src };
    }
    // Fallbacks for population and GDP: Natural Earth estimates (e.g. Taiwan, N. Cyprus, Somaliland, W. Sahara).
    for (const [field, neKey, neYear, mult] of [['pop', 'nePop', 'nePopYear', 1], ['gdp', 'neGdpMd', 'neGdpYear', 1e6]]) {
      if (c.fields[field]) continue;
      const v = c.members.reduce((s, m) => s + (m[neKey] > 0 ? m[neKey] * mult : 0), 0);
      if (v > 0) c.fields[field] = { v, y: c.members[0][neYear], s: 'NE_EST' };
    }
    const wd = gov[c.members[0].wikidata];
    const ov = GOV_OVERRIDE[c.id];
    c.government = { ...(ov ? { form: ov[0], basis: ov[1] } : classifyGov(wd)), raw: wd ? `${wd.gov} | ${wd.kind}` : null, s: wd ? 'WD' : null };
    const core = c.members[0];
    c.geo = {
      areaKm2: c.members.reduce((s, m) => s + m.areaKm2, 0),
      coastKm: c.members.reduce((s, m) => s + m.coastKm, 0),
      coreCoastKm: core.coastKm,
      landlocked: core.coastKm === 0,
      centroid: core.centroid,
      s: 'DERIVED',
    };
  }

  // Imputation: regional median for fields still missing. Flagged with s: 'IMPUTED'.
  for (const field of Object.keys(allFields)) {
    if (NO_IMPUTE.has(field)) continue;
    for (const c of countries) {
      if (c.fields[field]) continue;
      const peers = countries.filter((d) => d.wbRegion === c.wbRegion && d.fields[field] && d.fields[field].s !== 'IMPUTED');
      const vals = peers.map((d) => d.fields[field].v).sort((a, b) => a - b);
      if (!vals.length) continue;
      let v = vals[vals.length >> 1];
      if (allFields[field][2] === 'sum') { // per-capita median scaled by own population, never copy an absolute
        const pc = peers.map((d) => d.fields[field].v / d.fields.pop.v).sort((a, b) => a - b);
        v = pc[pc.length >> 1] * (c.fields.pop?.v || 0);
      }
      c.fields[field] = { v: +v.toPrecision(6), y: REF_YEAR, s: 'IMPUTED' };
    }
  }

  // Cross-sectional income curves used by the demographic-transition model (descriptive, not causal):
  // countries with >= 500k people and non-imputed data, sorted by log PPP GDP per capita, split into 10 equal-count
  // bins; each knot = (median x, median y) of a bin. Non-parametric so the rich-country plateau is not extrapolated.
  const curve = (yField) => {
    const pts = countries.filter((c) => c.fields.pop?.v >= 5e5 && c.fields.gdpPpp && c.fields[yField] && c.fields[yField].s !== 'IMPUTED' && c.fields.gdpPpp.s !== 'IMPUTED')
      .map((c) => [Math.log(c.fields.gdpPpp.v / c.fields.pop.v), c.fields[yField].v]).sort((p, q) => p[0] - q[0]);
    const med = (xs) => { const t = xs.slice().sort((p, q) => p - q); const m = t.length >> 1; return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2; };
    const knots = [];
    for (let i = 0; i < 10; i++) {
      const bin = pts.slice(Math.floor((i * pts.length) / 10), Math.floor(((i + 1) * pts.length) / 10));
      knots.push([+med(bin.map((p) => p[0])).toFixed(4), +med(bin.map((p) => p[1])).toFixed(3)]);
    }
    return { knots, n: pts.length, x: 'ln(PPP GDP per capita, current intl $)' };
  };
  const curves = Object.fromEntries(['tfr', 'lifeExpF', 'lifeExpM', 'u5mrF', 'u5mrM', 'agriShare', 'industryShare', 'investment', 'expectedYears', 'learning', 'mac'].map((k) => [k, curve(k)]));
  // UN projections per entity (sums over member territories; TFR and life expectancy of the core territory)
  const unProjections = {};
  for (const c of countries) {
    const ps = c.members.map((m) => un.proj[m.dataCode]).filter(Boolean), core = un.proj[c.members[0].dataCode];
    if (!core) continue;
    unProjections[c.id] = { pop2050: Math.round(ps.reduce((s, x) => s + x.pop2050, 0)), pop2100: Math.round(ps.reduce((s, x) => s + x.pop2100, 0)), tfr2050: core.tfr2050, tfr2100: core.tfr2100, e02050: core.e02050, e02100: core.e02100 };
  }

  // Curve drift: the same binned curves from a cross-section EARLY_YEAR = REF_YEAR - 10 (latest observation in the five
  // years up to it), interpolated at the later knots. drift[k] = change per year at knot k (log change for TFR and
  // under-5 mortality). Only information up to REF_YEAR is used, so the 2000 baseline's drift (1990 -> 2000) keeps the
  // backtest out-of-sample.
  const EARLY = REF_YEAR - 10;
  const early = {};
  for (const k of ['pop', 'gdpPpp', 'tfr', 'lifeExpF', 'lifeExpM', 'u5mrF', 'u5mrM']) early[k] = await wbIndicator(WDI[k][1], 'WDI', 'latest', EARLY - 5, EARLY);
  const interp = (knots, x) => {
    if (x <= knots[0][0]) return knots[0][1];
    for (let i = 1; i < knots.length; i++) if (x <= knots[i][0]) { const t = (x - knots[i - 1][0]) / (knots[i][0] - knots[i - 1][0]); return knots[i - 1][1] + t * (knots[i][1] - knots[i - 1][1]); }
    return knots[knots.length - 1][1];
  };
  early.expectedYears = ind.expectedYearsEarly;
  for (const k of ['tfr', 'lifeExpF', 'lifeExpM', 'u5mrF', 'u5mrM', 'expectedYears']) {
    // within-country change not explained by moving along today's curve, per year
    const log = k === 'tfr' || k.startsWith('u5');
    const tr = (y) => (log ? Math.log(y) : y);
    const pts = [];
    for (const c of countries) {
      const code = c.members[0].dataCode, f = c.fields;
      if (!(early.pop[code]?.v >= 5e5 && early.gdpPpp[code] && early[k][code] && (f[k]?.s === 'WDI' || f[k]?.s === 'HDR') && f.gdpPpp?.s === 'WDI')) continue;
      const x0 = Math.log(early.gdpPpp[code].v / early.pop[code].v), x1 = Math.log(f.gdpPpp.v / f.pop.v);
      const years = f[k].y - early[k][code].y;
      if (years < 5) continue;
      const unexplained = tr(f[k].v) - tr(early[k][code].v) - (tr(interp(curves[k].knots, x1)) - tr(interp(curves[k].knots, x0)));
      pts.push([x0, unexplained / years]);
    }
    pts.sort((p, q) => p[0] - q[0]);
    const med = (xs) => { const t = xs.slice().sort((p, q) => p - q); const m = t.length >> 1; return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2; };
    const terc = [0, 1, 2].map((i) => med(pts.slice(Math.floor((i * pts.length) / 3), Math.floor(((i + 1) * pts.length) / 3)).map((p) => p[1])));
    const cut = [pts[Math.floor(pts.length / 3)][0], pts[Math.floor((2 * pts.length) / 3)][0]];
    curves[k].drift = curves[k].knots.map(([x]) => +terc[x < cut[0] ? 0 : x < cut[1] ? 1 : 2].toFixed(5));
    curves[k].driftLog = log;
    curves[k].driftFrom = `within-country change ${EARLY}-${REF_YEAR} not explained by income growth; median by income tercile (n=${pts.length})`;
  }

  // Religion: composition by denomination, and a secularisation law fitted on the WRP panel: for every state with
  // data at both ends of the 15 years before the WRP year, regress the yearly change of the non-religious share s on
  // [s, s²] without intercept (logistic growth ds/dt = r·s·(1 − s/K) ⇔ a·s + b·s², r = a, K = −a/b).
  const rel = await religion(countries);
  for (const c of countries) c.religion = rel.byId[c.id] ?? null;
  const secularisation = (() => {
    const L = (cachedSync('WRP_national.csv') || '').trim().split('\n');
    const head = L[0].split(','), iNone = head.indexOf('nonreligpct'), y1 = rel.year, y0 = rel.year - 15;
    const by = {};
    for (const l of L.slice(1)) { const r = l.split(','); if (+r[0] === y0 || +r[0] === y1) (by[r[2]] ??= {})[+r[0]] = +r[iNone]; }
    let sxx = 0, sxy = 0, syy = 0, sx = 0, sy = 0, n = 0;
    for (const v of Object.values(by)) {
      if (v[y0] == null || v[y1] == null || v[y0] > 0.5) continue; // exclude regime-driven collapses of irreligion
      const s0 = v[y0], d = (v[y1] - s0) / 15, x1 = s0, x2 = s0 * s0;
      sxx += x1 * x1; sxy += x1 * x2; syy += x2 * x2; sx += x1 * d; sy += x2 * d; n++;
    }
    const det = sxx * syy - sxy * sxy, a = (sx * syy - sy * sxy) / det, bq = (sy * sxx - sx * sxy) / det;
    return { r: +a.toFixed(5), K: +(-a / bq).toFixed(4), n, window: `${y0}-${y1}` };
  })();
  console.log('secularisation', JSON.stringify(secularisation));
  // Diplomacy: defence treaties, sanctions programmes in force, and the cross-sectional link between democracy and
  // UN voting position (used to move a country's foreign-policy position when its regime changes).
  const al = await alliances(countries);
  const grievances = await conflictHistory(countries);
  const conflict = await conflicts(countries);
  const orgs = organisations(countries);
  const crises = await bankingCrises(countries), refugee = await refugees(countries, regions, ind.netMigration);
  console.log('banking crises', JSON.stringify({ ...crises, lastCrisis: Object.keys(crises.lastCrisis).length }));
  const tradeFlows = await bilateralTrade(countries);
  console.log('bilateral trade', tradeFlows.pairs.length, 'pairs from', tradeFlows.reporters, 'reporters');
  const ruling = await rulingParties(regions, countries);
  for (const c of countries) c.rulingParty = ruling[c.id] ?? null;
  const lead = await leaders(regions, countries), arch = await archigos();
  for (const c of countries) c.leader = lead[c.id] ?? null;
  console.log('leaders', Object.keys(lead).length, ['USA', 'CHN', 'RUS', 'IND', 'GBR', 'DEU', 'SAU', 'FRA'].map((id) => `${id}:${lead[id]?.name}`).join(' '), 'archigos', JSON.stringify(arch));
  console.log('ruling parties', Object.keys(ruling).length, ['IND', 'DEU', 'USA', 'GBR', 'TUR', 'CHN'].map((id) => `${id}:${ruling[id]?.name}/${ruling[id]?.family}`).join(' '));
  console.log('organisations', orgs.map((o) => `${o.id}:${o.members.length}${o.members.some((m) => m.suspended) ? '(' + o.members.filter((m) => m.suspended).length + ' suspended)' : ''}`).join(' '));
  console.log('conflict', JSON.stringify({ ...conflict, active: conflict.active.length }), conflict.active.map((x) => `${x.kind[0]}:${x.loc}${x.kind === 'interstate' ? '<' + x.a : ''}:${x.deaths}`).join(' '));
  console.log('grievances', grievances.length, 'pairs; top', grievances.sort((x, y) => y.g - x.g).slice(0, 8).map((x) => `${x.a}-${x.b} ${x.g}`).join(', '));
  const ids = new Set(countries.map((c) => c.id));
  const sanctionYear = REF_YEAR >= 2022 ? 2023 : 2000;
  if (REF_YEAR !== sanctionYear) console.warn(`sanctions list is for ${sanctionYear}, reference year ${REF_YEAR}`);
  const sanctions = SANCTIONS[sanctionYear].flatMap((p) => p.senders.flatMap(([s, intensity]) =>
    [{ sender: s, target: p.target, intensity, since: p.since, programme: p.programme }]));
  // 'UN' = Security Council regime: one collective sender (the model treats it as a country-level status)
  for (const s of sanctions) if ((s.sender !== 'UN' && !ids.has(s.sender)) || !ids.has(s.target)) throw new Error(`sanction: unknown country ${s.sender}->${s.target}`);
  const foreignPolicy = (() => {
    const pts = countries.filter((c) => c.fields.unIdeal?.s === 'UNGA' && c.fields.vdemEdi?.s === 'VDEM').map((c) => [c.fields.vdemEdi.v, c.fields.unIdeal.v]);
    const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
    return { slopeOnDemocracy: +(sxy / sxx).toFixed(3), r2: +((sxy * sxy) / (sxx * syy)).toFixed(3), n };
  })();
  console.log('alliances', al.treaties.length, 'treaties;', JSON.stringify(al.rates), al.notes.join('; '));
  console.log('sanctions', sanctions.length, 'directed pairs; foreign policy', JSON.stringify(foreignPolicy));

  const relMissing = countries.filter((c) => !c.religion).map((c) => c.id);
  if (relMissing.length) console.warn('religion missing for', relMissing.join(' '));

  fillArmies(countries);
  const coverage = {};
  for (const field of Object.keys(allFields)) {
    const by = {};
    for (const c of countries) by[c.fields[field]?.s ?? 'missing'] = (by[c.fields[field]?.s ?? 'missing'] || 0) + 1;
    coverage[field] = by;
  }

  const prov = await buildProvinces(cached, regions, countries);
  const eth = await ethnicGroups(countries, regions, prov.provinces);
  for (const c of countries) c.groups = eth.byCountry[c.id] ?? [];
  console.log('ethnic groups', Object.values(eth.byCountry).flat().length, 'in', Object.keys(eth.byCountry).length, 'countries; rates', JSON.stringify(eth.rates), 'unmatched', eth.unmatched.join('; '));

  // map colours from flags; land neighbours (between entities) are kept distinguishable
  const ownerOf = Object.fromEntries(regions.map((r) => [r.id, r.owner]));
  const nbOf = Object.fromEntries(countries.map((c) => [c.id, new Set(c.members.flatMap((m) => m.landNeighbors.map((n) => ownerOf[n])).filter((o) => o && o !== c.id))]));
  const iso2 = Object.fromEntries(countries.map((c) => [c.id, c.members[0].iso2 && c.members[0].iso2 !== '-99' ? c.members[0].iso2.toLowerCase() : null]));
  const colours = await flagColours(CACHE, countries.map((c) => ({ id: c.id, pop: c.fields.pop?.v ?? 0 })), iso2, nbOf, FLAG_FALLBACK);
  for (const c of countries) c.colour = colours[c.id];

  const baseline = {
    meta: {
      referenceYear: REF_YEAR, minYear: MIN_YEAR, startDate: `${REF_YEAR + 1}-01-01`,
      generated: new Date().toISOString().slice(0, 10), sources: SOURCES,
      indicators: Object.fromEntries(Object.entries(allFields).map(([k, [s, code, agg]]) => [k, { source: s, code, agg }])),
      curves, coverage, baseRates: { ...vd.baseRates, alliances: al.rates }, secularisation,
      diplomacy: { treaties: al.treaties, atopYear: al.atopYear, allianceUpdates: al.notes, sanctions, sanctionsAsOf: sanctionYear, foreignPolicy, grievances, disputes: openDisputes(countries) },
      refugees: refugee, tradeFlows, crises, unProjections, leaders: { archigos: arch }, conflict, organisations: orgs, ethnic: { year: eth.year, rates: eth.rates },
      religions: RELIGIONS.map(([, label, family]) => ({ label, family })),
    },
    countries: countries.map(({ members, ...c }) => c),
    regions: regions.map(({ idx, iso2, nePop, nePopYear, neGdpMd, neGdpYear, ...r }) => r),
    provinces: prov.provinces,
  };
  fs.writeFileSync(path.join(OUT, OUT_NAME), JSON.stringify(baseline));
  if (OUT_NAME === 'baseline.json') fs.writeFileSync(path.join(OUT, 'world.topo.json'), JSON.stringify(prov.topo));
  console.log(`countries=${countries.length} regions=${regions.length}`);
  for (const [k, cv] of Object.entries(curves)) if (cv.drift) console.log('drift', k, cv.drift.join(' '));
  for (const [k, v] of Object.entries(coverage)) console.log(k.padEnd(20), JSON.stringify(v));
}

/** Disputes open in the reference year. */
function openDisputes(countries) {
  const ids = new Set(countries.map((c) => c.id));
  return DISPUTES.filter(([, , , from, until]) => from <= REF_YEAR && (until ?? 9999) >= REF_YEAR).map(([a, b, w, since, , over]) => {
    if (!ids.has(a) || !ids.has(b)) throw new Error(`dispute: unknown country ${a}-${b}`);
    return { a, b, w, since, over };
  });
}

/** Fill in armies missing from the World Bank series with the figure closest to the reference year. */
function fillArmies(countries) {
  for (const c of countries) {
    if (c.fields.milexShare?.s === 'WDI' && c.fields.milexShare.y >= MIN_YEAR) continue;
    const [best] = ARMIES.filter(([id]) => id === c.id).sort((x, y) => Math.abs(x[2] - REF_YEAR) - Math.abs(y[2] - REF_YEAR));
    if (best) c.fields.milexShare = { v: best[1], y: best[2], s: best[3] };
  }
}

/** Refresh only the treaties, disputes, missing armies, wars and refugees of an existing baseline
 *  (npm run data -- [--year Y] --relations): needs ATOP, COW, UCDP, UNHCR and one World Bank series. */
async function refreshRelations() {
  const f = path.join(OUT, OUT_NAME), b = JSON.parse(fs.readFileSync(f, 'utf8')), al = await alliances(b.countries);
  fillArmies(b.countries); b.meta.sources = SOURCES; b.meta.diplomacy.disputes = openDisputes(b.countries);
  Object.assign(b.meta.diplomacy, { treaties: al.treaties, atopYear: al.atopYear, allianceUpdates: al.notes });
  b.meta.baseRates.alliances = al.rates;
  b.meta.diplomacy.grievances = await conflictHistory(b.countries); b.meta.conflict = await conflicts(b.countries);
  b.meta.refugees = await refugees(b.countries, b.regions, await wbIndicator(WDI.netMigration[1], 'WDI', 'mean'));
  fs.writeFileSync(f, JSON.stringify(b));
  console.log(OUT_NAME, b.meta.diplomacy.disputes.length, 'disputes;', al.treaties.length, 'treaties;', JSON.stringify(al.rates), al.notes.join('; '));
}

(process.argv.includes('--relations') ? refreshRelations() : main()).catch((e) => { console.error(e); process.exit(1); });
