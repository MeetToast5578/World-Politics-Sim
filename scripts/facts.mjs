// Facts gathered by hand, for which no open dataset exists: sanctions, treaties since ATOP's last year, quarrels between states,
// armies the World Bank leaves out, organisations. Used by build-data.mjs; a new start year needs its own sanctions and suspensions.
// Source links stand above the entries they support; UNCONFIRMED marks what no source settled.

// --- Sanctions programmes (curated; the Global Sanctions Data Base requires registration) ---------------
// Only programmes with sectoral or economy-wide measures (plus Myanmar's post-2021-coup measures) are listed.
// intensity 1 = sectoral/comprehensive, 0.4 = targeted (individuals, arms, specific firms). 'UN' = all UN members.
const EU27 = ['AUT', 'BEL', 'BGR', 'HRV', 'CYP', 'CZE', 'DNK', 'EST', 'FIN', 'FRA', 'DEU', 'GRC', 'HUN', 'IRL', 'ITA', 'LVA', 'LTU', 'LUX', 'MLT', 'NLD', 'POL', 'PRT', 'ROU', 'SVK', 'SVN', 'ESP', 'SWE'];
const EU27_2010 = [...EU27.filter((e) => e !== 'HRV'), 'GBR']; // Croatia joined in 2013, the UK left in 2020
const EU15 = ['AUT', 'BEL', 'DNK', 'FIN', 'FRA', 'DEU', 'GRC', 'IRL', 'ITA', 'LUX', 'NLD', 'PRT', 'ESP', 'SWE', 'GBR'];
export const SANCTIONS = {
  2025: [
    // EU https://www.eeas.europa.eu/delegations/ukraine/russia%E2%80%99s-war-aggression-against-ukraine-council-extends-economic-sanctions-further-6-months_en | CHE https://www.admin.ch/en/newnsb/l5HCiW6kfNJ4qTgzPacTk
    // USA https://ofac.treasury.gov/sanctions-programs-and-country-information | NZL https://www.mfat.govt.nz/en/countries-and-regions/europe/ukraine/russian-invasion-of-ukraine/sanctions/latest-updates (extended to March 2028)
    // JPN https://www.thomsonreuters.com/en-us/help/onesource-global-trade/regulatory-insights/2025/september-18th/japan-implements-sanctions-measures-ukraine.html | AUS https://www.foreignminister.gov.au/minister/penny-wong/media-release/australia-imposes-sanctions-russian-shadow-fleet-vessels
    // NOR, ISL https://www.brusselstimes.com/eu-affairs/2277414/european-countries-join-eu-in-tightening-sanctions-against-russia/ | KOR https://www.koreatimes.co.kr/foreignaffairs/20261008/korea-says-no-confirmed-fuel-exports-to-russia-vows-strict-enforcement-of-export-controls
    // CAN, GBR: carried over from the 2023 list, end-2025 status UNCONFIRMED by a page of their own
    { target: 'RUS', since: 2014, programme: 'Russia (Crimea 2014, invasion of Ukraine 2022)', senders: [['USA', 1], ['CAN', 1], ['GBR', 1], ...EU27.map((e) => [e, 1]), ['JPN', 1], ['AUS', 1], ['NZL', 1], ['NOR', 1], ['CHE', 1], ['ISL', 1], ['KOR', 0.4]] },
    // USA still 1, but eased for Belavia and potash: https://www.bloomberg.com/news/articles/2025-12-13/us-to-end-sanctions-on-belarus-potash-belta-says-citing-envoy
    // CAN https://www.international.gc.ca/world-monde/international_relations-relations_internationales/sanctions/belarus.aspx?lang=eng | CHE https://www.admin.ch/en/newnsb/LAD9Sv5nVjNj | GBR, JPN, AUS, NOR carried over, UNCONFIRMED for end 2025
    { target: 'BLR', since: 2020, programme: 'Belarus (2020 election, support for the 2022 invasion)', senders: [['USA', 1], ['CAN', 1], ['GBR', 1], ...EU27.map((e) => [e, 1]), ['JPN', 0.4], ['AUS', 0.4], ['NOR', 1], ['CHE', 1]] },
    // UN snapback 27/28 Sept 2025 (Russia and China reject it): https://www.jurist.org/news/2025/09/un-security-council-revives-iran-sanctions-after-breaches-of-nuclear-non-proliferation-treaty/
    // EU 0.4 -> 1 (oil, gas, banking bans back 29 Sept 2025): https://sanctionsnews.bakermckenzie.com/sanctions-on-iran-reinstated-following-triggering-of-jcpoa-snapback-by-e3/
    // GBR still 0.4 (its sectoral rules came in 2026): https://www.ashurst.com/en/insights/uk-and-eu-reimpose-iranian-sanctions-following-un-snapback/
    // CAN https://www.international.gc.ca/world-monde/international_relations-relations_internationales/sanctions/iran.aspx?lang=eng | AUS https://www.dfat.gov.au/international-relations/security/sanctions/sanctions-regimes/iran-sanctions-regime
    { target: 'IRN', since: 1995, programme: 'Iran (US embargo; UN and EU measures restored in 2025; UK/Canada/Australia targeted)', senders: [['UN', 0.4], ['USA', 1], ['CAN', 0.4], ['GBR', 0.4], ...EU27.map((e) => [e, 1]), ['AUS', 0.4]] },
    // committee still at work, panel of experts gone since April 2024: https://press.un.org/en/2025/sc16058.doc.htm
    { target: 'PRK', since: 2006, programme: 'DPRK (UN Security Council resolution 1718 and successors)', senders: [['UN', 1]] },
    // USA 1 -> 0.4: programme ended 30 June 2025 https://www.federalregister.gov/documents/2025/07/03/2025-12506/providing-for-the-revocation-of-syria-sanctions , Caesar Act repealed 18 Dec 2025
    //   https://www.pbs.org/newshour/world/syria-welcomes-permanent-repeal-of-sweeping-u-s-sanctions-imposed-during-assad-regime ; Assad listings and export licensing remain https://sanctionsnews.bakermckenzie.com/ofac-and-bis-issue-final-rules-removing-syria-sanctions-regulations-and-relaxing-export-controls-for-syria/
    // EU, GBR 1 -> 0.4 https://www.whitecase.com/insight-alert/status-update-eu-and-uk-easing-sanctions-syria | CHE 1 -> 0.4 https://www.thestar.com.my/news/world/2025/06/20/switzerland-lifts-economic-sanctions-on-syria
    // AUS https://www.dfat.gov.au/international-relations/security/sanctions/sanctions-regimes/syria-sanctions-regime | CAN still 1: trade and finance bans repealed only in Feb 2026 https://gazette.gc.ca/rp-pr/p2/2026/2026-02-25/html/sor-dors23-eng.html
    { target: 'SYR', since: 2011, programme: 'Syria (2011 crackdown; mostly lifted in 2025, listings of the Assad circle remain)', senders: [['USA', 0.4], ['CAN', 1], ['GBR', 0.4], ...EU27.map((e) => [e, 0.4]), ['CHE', 0.4], ['AUS', 0.4]] },
    // EU renewed 15 Dec 2025 https://www.aljazeera.com/news/2025/12/15/venezuela-slams-european-councils-renewed-sanctions-as-futile | USA oil blockade 16 Dec 2025 https://www.npr.org/2025/12/16/nx-s1-5646721/trump-orders-blockade-of-sanctioned-oil-tankers-into-venezuela | CAN, GBR, CHE carried over, UNCONFIRMED
    { target: 'VEN', since: 2017, programme: 'Venezuela (US financial and oil sanctions; others targeted)', senders: [['USA', 1], ['CAN', 0.4], ['GBR', 0.4], ...EU27.map((e) => [e, 0.4]), ['CHE', 0.4]] },
    // https://ofac.treasury.gov/sanctions-programs-and-country-information
    { target: 'CUB', since: 1962, programme: 'Cuba (US embargo)', senders: [['USA', 1]] },
    // EU to 30 Apr 2026 https://eur-lex.europa.eu/eli/dec/2025/820/oj/eng | CAN https://www.international.gc.ca/world-monde/international_relations-relations_internationales/sanctions/myanmar.aspx?lang=eng | GBR https://www.gov.uk/government/publications/ofsi-general-licence-int20258257372
    // CHE added (also in force in 2023) https://www.seco.admin.ch/fr/mesures-a-l-encontre-du-myanmar | AUS https://www.dfat.gov.au/international-relations/security/sanctions/sanctions-regimes/Pages/myanmar
    { target: 'MMR', since: 2021, programme: 'Myanmar (2021 coup)', senders: [['USA', 0.4], ['CAN', 0.4], ['GBR', 0.4], ...EU27.map((e) => [e, 0.4]), ['AUS', 0.4], ['CHE', 0.4]] },
    // political trade embargoes between neighbours, economy-wide
    // https://www.aljazeera.com/news/2025/8/29/turkiye-closes-airspace-to-israel-entirely-cutting-ties-over-gaza-war | still enforced: https://www.fdd.org/analysis/despite-sitting-on-board-of-peace-turkey-implements-new-measures-to-block-trade-with-israel/
    { target: 'ISR', since: 2024, programme: 'Israel (Turkish trade embargo over the war in Gaza)', senders: [['TUR', 1]] },
    // import, shipping and mail ban of 2 May 2025: https://www.tribuneindia.com/news/india/india-slaps-ban-on-pak-imports-suspends-shipping-postal-links
    { target: 'PAK', since: 2025, programme: 'Pakistan (Indian import and shipping ban after the Pahalgam attack)', senders: [['IND', 1]] },
    // https://www.arabnews.com/node/2622280 ; leaks (medicines): https://www.aljazeera.com/news/2026/11/11/how-are-pakistans-imports-from-india-growing-again-despite-tensions
    { target: 'IND', since: 2019, programme: 'India (Pakistani trade ban over Kashmir)', senders: [['PAK', 1]] },
  ],
  2010: [
    // UN res. 1929, overview https://www.armscontrol.org/act/2010-09/global-sanctions-iran-intensify | USA (CISADA), EU oil and gas https://jonesday.com/fr/insights/2010/08/us-and-eu-expand-sanctions-against-iran
    // CAN https://www.canada.ca/en/news/archive/2010/07/backgrounder-sanctions-against-iran-special-economic-measures-act-sema-.html | AUS https://www.iranwatch.org/node/259
    // JPN https://www.mofa.go.jp/region/middle_e/iran/measures_unsc_1009.html | KOR https://www.spacedaily.com/reports/South_Korea_announces_sanctions_against_Iran_999.html | NOR and CHE followed only in January 2011
    { target: 'IRN', since: 1995, programme: 'Iran (US embargo; UN resolution 1929 and allied energy and banking measures of 2010)', senders: [['UN', 0.4], ['USA', 1], ['CAN', 1], ...EU27_2010.map((e) => [e, 1]), ['AUS', 1], ['JPN', 1], ['KOR', 1]] },
    // res. 1718 and 1874: https://www.securitycouncilreport.org/dprk-north-korea/
    { target: 'PRK', since: 2006, programme: 'DPRK (UN Security Council resolutions 1718 and 1874)', senders: [['UN', 1]] },
    // https://ofac.treasury.gov/sanctions-programs-and-country-information
    { target: 'CUB', since: 1962, programme: 'Cuba (US embargo)', senders: [['USA', 1]] },
    // USA import ban renewed July 2010 https://www.govinfo.gov/content/pkg/PLAW-111publ210/html/PLAW-111publ210.htm | EU timber, metals, gems https://www.legislation.gov.uk/eur/2008/194/pdfs/eur_20080194_2011-04-19_en.pdf
    // CAN trade ban https://laws.justice.gc.ca/eng/regulations/SOR-2007-285/20071213/P1TT3xt3.html | CHE https://www.swissinfo.ch/eng/swiss-politics/sanctions-on-myanmar-rulers-tightened/6943426 | AUS targeted, eased only in 2012 https://www.dfat.gov.au/international-relations/security/sanctions/sanctions-regimes/Pages/myanmar
    { target: 'MMR', since: 1997, programme: 'Myanmar (US import ban 2003; EU, Canadian and Swiss sector bans 2007)', senders: [['USA', 1], ['CAN', 1], ...EU27_2010.map((e) => [e, 1]), ['CHE', 1], ['AUS', 0.4]] },
    // USA https://www.skuld.com/topics/legal/sanctions/sudan/insight-sudan-sanctions/ | EU arms embargo https://www.sipri.org/databases/embargoes/eu_arms_embargoes/sudan
    { target: 'SDN', since: 1997, programme: 'Sudan (US embargo 1997; EU arms embargo)', senders: [['USA', 1], ...EU27_2010.map((e) => [e, 0.4])] },
    // export ban of May 2004: https://www.presidency.ucsb.edu/documents/executive-order-13338-blocking-property-certain-persons-and-prohibiting-the-export-certain
    { target: 'SYR', since: 2004, programme: 'Syria (US export ban, Syria Accountability Act)', senders: [['USA', 1]] },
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
export const ALLIANCE_UPDATES = [
  { year: 2020, treaty: 'NATO', add: 'MKD', note: 'North Macedonia joined NATO, 27 March 2020' },
  { year: 2020, treaty: 'EU mutual defence (TEU 42.7)', remove: 'GBR', note: 'United Kingdom left the EU, 31 January 2020' },
  { year: 2022, treaty: 'ATOP4778', add: 'GUY', note: 'Guyana joined the Regional Security System, September 2022' },
  { year: 2023, treaty: 'NATO', add: 'FIN', note: 'Finland joined NATO, 4 April 2023' },
  { year: 2021, treaty: { id: 'FRAGRC2021', label: 'France–Greece defence agreement', since: 2021, members: ['FRA', 'GRC'] }, note: 'France and Greece signed a mutual assistance clause, 28 September 2021' },
  { year: 2023, treaty: { id: 'AES2023', label: 'Alliance of Sahel States', since: 2023, members: ['BFA', 'MLI', 'NER'] }, note: 'Liptako-Gourma Charter (mutual defence), 16 September 2023' },
  // not a treaty: US law since 1979 (22 USC 3301) treats force against Taiwan as "of grave concern" and arms it; no duty to fight
  { year: 1979, treaty: { id: 'TRA1979', label: 'US security commitment to Taiwan (Taiwan Relations Act)', since: 1979, members: ['TWN', 'USA'], pledged: ['USA'] }, note: 'Taiwan Relations Act, 1979' },
  // https://www.pbs.org/newshour/world/sweden-officially-joins-nato
  { year: 2024, treaty: 'NATO', add: 'SWE', note: 'Sweden joined NATO, 7 March 2024' },
  // ATOP3895 = ECOWAS defence protocol (Mali is not in it in ATOP) https://ecowas.int/press-statement-2/
  { year: 2025, treaty: 'ATOP3895', remove: 'BFA', note: 'Burkina Faso left ECOWAS, 29 January 2025' },
  { year: 2025, treaty: 'ATOP3895', remove: 'NER', note: 'Niger left ECOWAS, 29 January 2025' },
  // art. 4(1) https://www.auswaertiges-amt.de/blob/2192638/ccd486958222bd5a490d42c57dd7ed03/treaty-of-aachen-data.pdf ; in force https://www.diplomatie.gouv.fr/en/country-files/germany/france-and-germany/franco-german-treaty-of-aachen
  { year: 2020, treaty: { id: 'FRADEU2019', label: 'Treaty of Aachen (France–Germany)', since: 2020, members: ['DEU', 'FRA'] }, note: 'Treaty of Aachen (mutual assistance, article 4) in force, 22 January 2020' },
  // art. 2 https://www.assemblee-nationale.fr/dyn/16/textes/l16b0012_accord-international ; in force https://www.esteri.it/en/sala_stampa/archivionotizie/comunicati/2023/02/entrata-in-vigore-del-trattato-del-quirinale-1-febbraio-2023/
  { year: 2023, treaty: { id: 'FRAITA2021', label: 'Quirinal Treaty (France–Italy)', since: 2023, members: ['FRA', 'ITA'] }, note: 'Quirinal Treaty (mutual assistance, article 2) in force, 1 February 2023' },
  // https://www.themoscowtimes.com/2024/12/05/russia-north-korea-defense-pact-enters-force-a87233
  { year: 2024, treaty: { id: 'PRKRUS2024', label: 'Russia–North Korea strategic partnership treaty', since: 2024, members: ['PRK', 'RUS'] }, note: 'Russia–North Korea treaty (military aid if attacked) in force, 4 December 2024' },
  // https://www.pm.gov.au/media/entry-force-historic-australia-tuvalu-falepili-union , https://www.dfat.gov.au/countries/tuvalu/explanatory-memorandum-falepili-union-between-tuvalu-and-australia
  { year: 2024, treaty: { id: 'AUSTUV2024', label: 'Falepili Union (Australia–Tuvalu)', since: 2024, members: ['AUS', 'TUV'], pledged: ['AUS'] }, note: 'Falepili Union (Australia helps Tuvalu if attacked) in force, 28 August 2024' },
  // text unpublished, entry into force not stated: https://www.dawn.com/news/1942611/pakistan-saudi-arabia-ink-strategic-mutual-defence-agreement
  { year: 2025, treaty: { id: 'PAKSAU2025', label: 'Saudi–Pakistani mutual defence agreement', since: 2025, members: ['PAK', 'SAU'] }, note: 'Pakistan and Saudi Arabia signed a mutual defence agreement, 17 September 2025' },
  // not a treaty but an executive order (like the Taiwan Relations Act entry, with a stronger promise): https://www.govinfo.gov/content/pkg/FR-2025-10-06/html/2025-19483.htm
  { year: 2025, treaty: { id: 'QATUSA2025', label: 'US security guarantee to Qatar (Executive Order 14353)', since: 2025, members: ['QAT', 'USA'], pledged: ['USA'] }, note: 'US executive order guaranteeing the security of Qatar, 29 September 2025' },
  // In force long before 2019 but missing from ATOP; also applies to the 2000 and 2010 starts. s. 311: "the obligation to defend ... from attack or threats thereof"
  // https://www.govinfo.gov/content/pkg/PLAW-108publ188/html/PLAW-108publ188.htm ; since 1986, defence part unchanged: https://www.congress.gov/crs_external_products/IF/PDF/IF12194/IF12194.45.pdf
  { year: 1986, treaty: { id: 'FSMUSA1986', label: 'Compact of Free Association (US–Micronesia)', since: 1986, members: ['FSM', 'USA'], pledged: ['USA'] }, note: 'Compact of Free Association with Micronesia, 1986' },
  { year: 1986, treaty: { id: 'MHLUSA1986', label: 'Compact of Free Association (US–Marshall Islands)', since: 1986, members: ['MHL', 'USA'], pledged: ['USA'] }, note: 'Compact of Free Association with the Marshall Islands, 1986' },
  // left out: signed but not in force at the end of 2025 (France–Poland, UK–Germany, Australia–Papua New Guinea), and pacts whose duty to
  // defend no source settles (US–Palau, Greece–UAE, Azerbaijan–Uzbekistan)
];

// Quarrels no settlement has ended by the reference year: [a, b, weight, from, last year open (absent: still open), what about].
// Compiled by hand from general knowledge, not from a dataset. Check: of the 66 pairs of states with a militarised dispute over
// territory in 1995-2014 (COW MID 4.03, revision type "territory"), 44 are here; the others were single incidents or are settled.
export const DISPUTES = [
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
  ['ECU', 'PER', 0.5, 1950, 1998, 'their border'], ['NGA', 'CMR', 0.5, 1981, 2008, 'Bakassi'], ['ERI', 'DJI', 0.5, 2008, , 'their border'], ['IRN', 'SAU', 0.5, 1979, 2022, 'influence in the Middle East'],
  ['ARM', 'AZE', 0.5, 1991, 2024, 'Nagorno-Karabakh and their border'],
  // Border shut since January 2024 https://www.aljazeera.com/news/2024/1/12/burundi-closes-border-with-rwanda-in-latest-east-africa-row ; on opposite sides in South Kivu, December 2025 https://www.standardmedia.co.ke/entertainment/africa/article/2001536176/rwanda-accuses-drc-burundi-of-violations-days-after-peace-deal
  ['BDI', 'RWA', 0.5, 2024, , 'armed groups and the war in eastern Congo'],
  // 0.25 = a standing claim or a broken relationship, pursued by lawyers and speeches rather than force
  ['ARG', 'GBR', 0.25, 1833, , 'the Falkland Islands/Malvinas'], ['ESP', 'GBR', 0.25, 1713, , 'Gibraltar'], ['MAR', 'ESP', 0.25, 1956, , 'Ceuta and Melilla'], ['JPN', 'RUS', 0.25, 1945, , 'the southern Kurils'],
  ['JPN', 'KOR', 0.25, 1952, , 'Dokdo/Takeshima'], ['PHL', 'MYS', 0.25, 1962, , 'Sabah'], ['CHN', 'MYS', 0.25, 1979, , 'the South China Sea'], ['CHN', 'BTN', 0.25, 1959, , 'their border'], ['IND', 'NPL', 0.25, 1954, , 'Kalapani'],
  ['IND', 'BGD', 0.25, 1974, 2015, 'enclaves along their border'], ['IRN', 'ARE', 0.25, 1971, , 'Abu Musa and the Tunbs'], ['IRN', 'IRQ', 0.25, 1959, , 'the Shatt al-Arab'], ['IRQ', 'KWT', 0.25, 2004, , 'the Khor Abdullah waterway'],
  ['SYR', 'TUR', 0.25, 1939, , 'Hatay'], ['EGY', 'SDN', 0.25, 1958, , 'the Halaib Triangle'], ['EGY', 'ETH', 0.25, 2011, , 'the Nile dam'], ['SOM', 'KEN', 0.25, 2014, , 'their sea border'], ['SOM', 'ETH', 0.25, 1960, , 'the Ogaden'],
  ['COD', 'UGA', 0.25, 1996, , 'armed groups in eastern Congo'], ['VEN', 'COL', 0.25, 1952, , 'the Gulf of Venezuela'], ['COL', 'NIC', 0.25, 1980, , 'San Andrés and its waters'], ['CRI', 'NIC', 0.25, 2010, 2018, 'the San Juan river'],
  ['BOL', 'CHL', 0.25, 1884, , 'access to the sea'], ['CHL', 'PER', 0.25, 1985, 2014, 'their sea border'], ['GTM', 'BLZ', 0.25, 1981, , 'southern Belize'], ['HND', 'SLV', 0.25, 1969, , 'the Gulf of Fonseca'], ['SUR', 'GUY', 0.25, 1975, , 'the New River triangle'],
  ['HRV', 'SRB', 0.25, 1991, , 'the Danube border'], ['GRC', 'MKD', 0.25, 1991, 2018, 'the name Macedonia'], ['KGZ', 'UZB', 0.25, 1991, 2022, 'their border'], ['TJK', 'UZB', 0.25, 1992, 2018, 'their border and the Rogun dam'],
  ['QAT', 'BHR', 0.25, 1971, 2001, 'the Hawar islands'], ['SAU', 'YEM', 0.25, 1934, 2000, 'their border'], ['CHN', 'KOR', 0.25, 1996, , 'their sea border'], ['LBN', 'SYR', 0.25, 1976, 2008, 'Syrian troops in Lebanon'], ['NOR', 'RUS', 0.25, 1974, 2010, 'the Barents Sea'],
  ['MYS', 'SGP', 0.25, 1979, 2008, 'Pedra Branca'], ['ERI', 'YEM', 0.25, 1995, 1999, 'the Hanish islands'],
  // relations restored in March 2023 and confirmed in Dec 2025 https://www.arabnews.pk/node/2625589
  ['IRN', 'SAU', 0.25, 2023, , 'influence in the Middle East'],
  // the peace treaty was only initialled on 8 Aug 2025 https://jamestown.org/armenia-and-azerbaijan-agree-on-next-steps-at-white-house-summit/ , https://www.rand.org/pubs/commentary/2026/01/what-prospects-for-lasting-peace-between-armenia-and-azerbaijan.html
  ['ARM', 'AZE', 0.25, 2025, , 'their border and the unsigned peace treaty'],
  // https://opb.org/article/2025/01/07/trump-refuses-to-rule-out-use-of-military-force-to-take-control-of-greenland-and-the-panama-canal ; envoy named 21 Dec 2025 https://www.pbs.org/newshour/world/trumps-envoy-appointment-sparks-new-tension-with-leaders-of-greenland-and-denmark
  ['USA', 'DNK', 0.25, 2025, , 'Greenland'],
  // https://aljazeera.com/news/2025/8/5/colombias-president-petro-accuses-peru-of-annexing-disputed-amazon-island (state in December 2025 UNCONFIRMED)
  ['COL', 'PER', 0.25, 2025, , 'Santa Rosa island in the Amazon'],
  // Drone shot down, airspace closed, ICJ filing https://www.aljazeera.com/news/2025/4/7/alliance-of-sahel-states-recall-ambassadors-as-tension-with-algeria-rises , https://www.newarab.com/news/mali-takes-algeria-icj-over-downed-military-drone
  ['DZA', 'MLI', 0.25, 2025, , 'armed groups along their border'],
  // Relations cut 6 May 2025 https://www.newarab.com/news/sudan-government-declares-uae-aggressor-state-cuts-ties
  ['SDN', 'ARE', 0.25, 2025, , 'support for the Rapid Support Forces'],
  // Recognition of Somaliland 26 Dec 2025 https://www.aljazeera.com/news/2025/12/27/state-aggression-somalia-demands-israel-withdraw-somaliland-recognition
  ['SOM', 'ISR', 0.25, 2025, , 'the recognition of Somaliland'],
  // the ICJ gave the islands to Equatorial Guinea on 19 May 2025 https://www.jurist.org/news/2025/05/un-top-court-sides-with-equatorial-guinea-in-island-dispute-with-gabon/ , 1972 https://www.courthousenews.com/icj-backs-east-guinea-in-spat-with-gabon-over-oil-rich-islands/
  ['GAB', 'GNQ', 0.25, 1972, 2024, 'Mbanié island'],
];
// Armies the World Bank series leaves out: [country, % of GDP, year, source]. Used only where it has no recent figure.
export const ARMIES = [
  ['PRK', 18, 2017, 'WMEAT'], // US State Department: 13.4-23.4% of GDP in 2007-2017; the middle
  // the last figure the World Bank (SIPRI) has, however old
  ['ARE', 5.64, 2014, 'WDI'], ['DJI', 2.63, 2008, 'WDI'], ['ERI', 20.87, 2003, 'WDI'], ['ERI', 10, 2019, 'CIA_WFB'], ['LAO', 0.19, 2013, 'WDI'], ['SYR', 4.06, 2010, 'WDI'], ['TKM', 3.11, 1999, 'WDI'], ['TKM', 1.9, 2019, 'CIA_WFB'], ['YEM', 3.97, 2014, 'WDI'],
  // never in the World Bank series
  ['PSE', 6.66, 2025, 'AMAN'], // the Palestinian Authority's security forces, mostly police: an upper bound. Hamas (20,000-30,000 fighters before 2023) publishes no budget
  ['SOL', 2.05, 2025, 'SOL_BUDGET'], ['CYN', 1.63, 2025, 'CYN_BUDGET'], ['MDV', 2.08, 2025, 'MDV_BUDGET'], ['BTN', 0.97, 2016, 'GMSD'], ['COM', 0.4, 2016, 'GMSD'],
  ['BHS', 0.7, 2024, 'CIA_WFB'], ['BRB', 0.7, 2024, 'CIA_WFB'], ['TON', 1.8, 2024, 'CIA_WFB'], ['SUR', 1.2, 2019, 'CIA_WFB'],
  // no army (Kiribati, the Marshall Islands, Solomon Islands: only police listed; San Marino and the Holy See: guards, Italy defends them)
  ...['AND', 'DMA', 'FSM', 'GRD', 'KIR', 'LCA', 'LIE', 'MCO', 'MHL', 'NRU', 'PLW', 'SLB', 'SMR', 'TUV', 'VAT', 'VCT', 'VUT', 'WSM'].map((c) => [c, 0, 2025, 'CIA_WFB']),
];

// --- International organisations (curated from the organisations' membership pages; joining year, leaving year) ---
// Members as ISO3:joined[-left]; suspended: members suspended at the end of the year (AU and ECOWAS suspend after coups).
export const ORGS = [
  { id: 'EU', name: 'European Union', kind: 'trade', url: 'https://european-union.europa.eu/principles-countries-history/eu-countries_en',
    members: 'BEL:1958 FRA:1958 DEU:1958 ITA:1958 LUX:1958 NLD:1958 DNK:1973 IRL:1973 GBR:1973-2020 GRC:1981 ESP:1986 PRT:1986 AUT:1995 FIN:1995 SWE:1995 CYP:2004 CZE:2004 EST:2004 HUN:2004 LVA:2004 LTU:2004 MLT:2004 POL:2004 SVK:2004 SVN:2004 BGR:2007 ROU:2007 HRV:2013', suspended: {} },
  // 2025: Gabon back 30 Apr 2025 https://unoau.unmissions.org/sites/default/files/1277.comm_en.pdf ; Madagascar https://www.africanews.com/2025/10/16/african-union-suspends-madagascar-from-the-bloc-following-military-coup/ ;
  //   Guinea-Bissau https://www.pbs.org/newshour/world/african-union-suspends-guinea-bissau-after-military-coup ; Guinea back only on 22 Jan 2026 https://amaniafrica-et.org/wp-content/uploads/1325.comm_en.pdf ; MLI, SDN, BFA, NER https://en.wikipedia.org/wiki/Member_states_of_the_African_Union
  // 2010: Madagascar and Niger https://en.wikipedia.org/wiki/Member_states_of_the_African_Union ; Ivory Coast in, Guinea out, 9 Dec 2010 https://www.voanews.com/a/african-union-suspends-ivory-coast-reinstates-guinea--111622784/157016.html
  // 2000: DOUBTFUL, left empty. Comoros was barred from the July 2000 OAU summit http://en.people.cn/english/200007/13/eng20000713_45437.html , but no source calls it a suspension or says it lasted to December; if wanted: 2000: ['COM']
  { id: 'AU', name: 'African Union', kind: 'political', url: 'https://au.int/en/member_states/countryprofiles2',
    members: 'DZA:1963 BEN:1963 BFA:1963 BDI:1963 CMR:1963 CAF:1963 TCD:1963 COG:1963 COD:1963 CIV:1963 EGY:1963 ETH:1963 GAB:1963 GHA:1963 GIN:1963 LBR:1963 LBY:1963 MDG:1963 MLI:1963 MRT:1963 NER:1963 NGA:1963 RWA:1963 SEN:1963 SLE:1963 SOM:1963 SDN:1963 TGO:1963 TUN:1963 UGA:1963 TZA:1963 KEN:1963 MWI:1964 ZMB:1964 GMB:1965 BWA:1966 LSO:1966 MUS:1968 SWZ:1968 GNQ:1968 GNB:1973 AGO:1975 CPV:1975 COM:1975 MOZ:1975 STP:1975 SYC:1976 DJI:1977 ZWE:1980 ESH:1982 NAM:1990 ERI:1993 ZAF:1994 SSD:2011 MAR:2017',
    suspended: { 2010: ['MDG', 'NER', 'CIV'], 2025: ['MLI', 'GIN', 'SDN', 'BFA', 'NER', 'MDG', 'GNB'] } },
  // BFA, MLI, NER left 29 Jan 2025 https://ecowas.int/press-statement-2/ , https://www.aljazeera.com/amp/news/2025/1/29/military-governments-lead-west-african-trio-out-of-ecowas-regional-bloc
  // 2025: Guinea back only on 28 Jan 2026 https://www.africanews.com/2026/01/29/ecowas-lifts-all-sanctions-against-guinea/ ; Guinea-Bissau 27 Nov 2025 (PBS link above)
  // 2010: Guinea and Niger back in March 2011 https://www.sipri.org/sites/default/files/2016-03/20110325_ECOWAS_Press_Release_Guinea.pdf ; Ivory Coast https://www.aljazeera.com/news/2010/12/7/cote-divoire-expelled-from-ecowas . 2000: none found
  { id: 'ECOWAS', name: 'ECOWAS', kind: 'trade', url: 'https://ecowas.int/member-states/',
    members: 'BEN:1975 BFA:1975-2025 CIV:1975 GMB:1975 GHA:1975 GIN:1975 GNB:1975 LBR:1975 MLI:1975-2025 MRT:1975-2000 NER:1975-2025 NGA:1975 SEN:1975 SLE:1975 TGO:1975 CPV:1977',
    suspended: { 2010: ['GIN', 'NER', 'CIV'], 2025: ['GIN', 'GNB'] } },
  // Timor-Leste 26 Oct 2025 https://www.aljazeera.com/news/2025/10/26/dream-realised-east-timor-becomes-aseans-11th-member
  { id: 'ASEAN', name: 'ASEAN', kind: 'trade', url: 'https://asean.org/member-states/',
    members: 'IDN:1967 MYS:1967 PHL:1967 SGP:1967 THA:1967 BRN:1984 VNM:1995 LAO:1997 MMR:1997 KHM:1999 TLS:2025', suspended: {} },
  // Bolivia 2024 https://agenciabrasil.ebc.com.br/en/internacional/noticia/2024-07/bolivias-entry-full-member-should-set-tone-mercosur-summit ; Venezuela still suspended https://www.imidaily.com/supranational-settlement-blocs/venezuela-pushes-for-mercosur-reinstatement-as-bloc-launches-eu-trade-deal/
  { id: 'MERCOSUR', name: 'Mercosur', kind: 'trade', url: 'https://www.mercosur.int/en/about-mercosur/mercosur-countries/',
    members: 'ARG:1991 BRA:1991 PRY:1991 URY:1991 VEN:2012 BOL:2024', suspended: { 2025: ['VEN'] } },
  // Angola out 2024 https://www.aljazeera.com/news/2023/12/21/angola-to-leave-opec-over-disagreement-on-oil-production-quotas ; UAE left only in May 2026 https://www.newarab.com/news/which-other-countries-have-left-opec-uae-announces-exit
  // Also FIXES older history (https://en.wikipedia.org/wiki/OPEC): Ecuador was out 1993-2007 (wrongly a member in the 2000 baseline), Indonesia out from 2009 but for 2016 (wrongly a member in 2010), Gabon in 1975-1995
  { id: 'OPEC', name: 'OPEC', kind: 'economic', url: 'https://www.opec.org/opec_web/en/about_us/25.htm',
    members: 'IRN:1960 IRQ:1960 KWT:1960 SAU:1960 VEN:1960 QAT:1961-2019 IDN:1962-2009 LBY:1962 ARE:1967 DZA:1969 NGA:1971 ECU:1973-1993 ECU:2007-2020 GAB:1975-1995 GAB:2016 AGO:2007-2024 GNQ:2017 COG:2018', suspended: {} },
  { id: 'OECD', name: 'OECD', kind: 'club', url: 'https://www.oecd.org/en/about/members-partners.html',
    members: 'AUT:1961 BEL:1961 CAN:1961 DNK:1961 FRA:1961 DEU:1961 GRC:1961 ISL:1961 IRL:1961 ITA:1961 LUX:1961 NLD:1961 NOR:1961 PRT:1961 ESP:1961 SWE:1961 CHE:1961 TUR:1961 GBR:1961 USA:1961 JPN:1964 FIN:1969 AUS:1971 NZL:1973 MEX:1994 CZE:1995 HUN:1996 POL:1996 KOR:1996 SVK:2000 CHL:2010 SVN:2010 ISR:2010 EST:2010 LVA:2016 LTU:2018 COL:2020 CRI:2021', suspended: {} },
  // https://en.wikipedia.org/wiki/BRICS . Saudi Arabia left out: invited and listed on the BRICS site, but had not formally joined https://www.yahoo.com/news/saudi-arabia-sits-fence-over-104620855.html ; to count it, add SAU:2024
  { id: 'BRICS', name: 'BRICS', kind: 'club', url: 'https://www.gov.br/mre/en/subjects/international-mechanisms/brics',
    members: 'BRA:2009 RUS:2009 IND:2009 CHN:2009 ZAF:2010 EGY:2024 ETH:2024 IRN:2024 ARE:2024 IDN:2025', suspended: {} },
  // Belarus 4 July 2024 https://en.wikipedia.org/wiki/Member_states_of_the_Shanghai_Cooperation_Organisation
  { id: 'SCO', name: 'Shanghai Cooperation Organisation', kind: 'club', url: 'https://eng.sectsco.org/',
    members: 'CHN:2001 RUS:2001 KAZ:2001 KGZ:2001 TJK:2001 UZB:2001 IND:2017 PAK:2017 IRN:2023 BLR:2024', suspended: {} },
];
