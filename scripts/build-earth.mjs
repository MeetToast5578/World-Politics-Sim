// Adds what the planet does to each country to the existing baselines (npm run data:earth): harvests and food needs
// (FAO), how much a harvest swings from year to year and with El Niño (FAO, NOAA), average temperature (CRU),
// people living below 5 m, water use, arable land and CO2 (World Bank), and per province how often strong earthquakes
// (USGS) and hurricanes (IBTrACS) strike. Run it after build-data.mjs; it only writes `earth`, `quake` and `storm`.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import zlib from 'node:zlib';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), CACHE = path.join(ROOT, '.cache');
fs.mkdirSync(CACHE, { recursive: true });
async function get(name, url) {
  const f = path.join(CACHE, name);
  if (!fs.existsSync(f)) {
    const r = await fetch(url, { signal: AbortSignal.timeout(600000) });
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  return f;
}
const text = async (n, u) => fs.readFileSync(await get(n, u), 'utf8');
const mean = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;
const median = (xs) => xs.slice().sort((a, b) => a - b)[xs.length >> 1];
const round = (x, d = 3) => +x.toPrecision(d);

// --- FAO food balances: kcal of crops grown and needed (eaten as plants + fed to animals), per country and year
/** Mcal per kg of the primary crop groups (FAO food composition; sugar crops by the sugar in them). */
const CROPS = { 2905: 3.3, 2907: 0.8, 2908: 0.42, 2911: 3.4, 2912: 2.6, 2913: 3.5, 2577: 8.8, 2918: 0.25, 2919: 0.45 };
async function foodBalances() {
  const out = path.join(CACHE, 'fao-crops.json');
  if (fs.existsSync(out)) return JSON.parse(fs.readFileSync(out, 'utf8'));
  const iso = Object.fromEntries((await text('iso3166.csv', 'https://raw.githubusercontent.com/lukes/ISO-3166-Countries-with-Regional-Codes/master/all/all.csv')).trim().split('\n').slice(1)
    .map((l) => l.replace(/"[^"]*"/g, (q) => q.replace(/,/g, ';')).split(',')).map((c) => [c[3], c[2]]));
  const by = {}; // iso3 -> year -> { grown, fed, plants, pop }
  for (const name of ['FoodBalanceSheetsHistoric', 'FoodBalanceSheets']) {
    const file = `${name}_E_All_Data_(Normalized)`, zip = await get(`${name}.zip`, `https://bulks-faostat.fao.org/production/${file}.zip`);
    const rl = readline.createInterface({ input: spawn('unzip', ['-p', zip, `${file}.csv`.replace(/[()]/g, '?')]).stdout });
    let col;
    for await (const line of rl) {
      const v = line.slice(1).split(/","|",|,"/);
      if (!col) { const h = line.replace(/"/g, '').split(','); col = Object.fromEntries(h.map((k, i) => [k, i])); continue; }
      const item = +v[col['Item Code']], el = +v[col['Element Code']], id = iso[v[col['Area Code (M49)']].replace("'", '')];
      if (!id) continue;
      const y = +v[col.Year], x = +v[col.Value];
      if (!Number.isFinite(x)) continue;
      const kind = item === 2501 && el === 511 ? 'pop' : item === 2903 && (el === 664) ? 'plants' : CROPS[item] && el === 5511 ? 'grown' : CROPS[item] && (el === 5521 || el === 5520) ? 'fed' : null;
      if (!kind || (name.endsWith('Historic') && y >= 2010)) continue;
      const r = ((by[id] ??= {})[y] ??= { grown: 0, fed: 0, plants: 0, pop: 0 });
      r[kind] += kind === 'pop' || kind === 'plants' ? x : x * CROPS[item]; // 1000 t × Mcal/kg = 10^12 cal = 10^9 kcal
    }
  }
  fs.writeFileSync(out, JSON.stringify(by));
  return by;
}

// --- weather swings: deviation of ln(kcal grown) from a 9-year moving average, and the part El Niño explains
function swings(food, oni) {
  const out = {}, dev = {};
  for (const [id, ys] of Object.entries(food)) {
    const pts = Object.entries(ys).map(([y, r]) => [+y, r.grown]).filter(([y, g]) => g > 0 && y >= 1975).sort((a, b) => a[0] - b[0]);
    const d = [];
    for (let i = 4; i < pts.length - 4; i++) if (pts[i + 4][0] - pts[i - 4][0] === 8) d.push([pts[i][0], Math.log(pts[i][1]) - mean(pts.slice(i - 4, i + 5).map((p) => Math.log(p[1])))]);
    if (d.length < 20) continue;
    const mx = mean(d.map(([y]) => oni[y])), my = mean(d.map((p) => p[1]));
    let sxy = 0, sxx = 0; for (const [y, v] of d) { sxy += (oni[y] - mx) * (v - my); sxx += (oni[y] - mx) ** 2; }
    const slope = sxy / sxx, res = d.map(([y, v]) => v - my - slope * (oni[y] - mx)), s2 = res.reduce((a, r) => a + r * r, 0) / (d.length - 2);
    const t2 = (slope * slope * sxx) / s2;
    out[id] = { nino: slope * Math.max(0, 1 - 1 / t2), sd: Math.sqrt(s2) * Math.sqrt(9 / 8) }; // shrunk toward 0 by its own noise
    dev[id] = Object.fromEntries(d);
  }
  return { out, dev };
}

const wb = async (code, from, to) => {
  const rows = JSON.parse(await text(`wb_${code}_${from}_${to}.json`, `https://api.worldbank.org/v2/country/all/indicator/${code}?format=json&per_page=20000&date=${from}:${to}&source=2`))[1] || [];
  const by = {}; for (const r of rows) if (r.countryiso3code && r.value != null) (by[r.countryiso3code] ??= {})[+r.date] = r.value;
  return (id, y) => { const s = by[id]; if (!s) return null; const ys = Object.keys(s).map(Number).sort((a, b) => Math.abs(a - y) - Math.abs(b - y)); return s[ys[0]]; };
};
const km = ([x1, y1], [x2, y2]) => { const r = Math.PI / 180, a = Math.sin(((y2 - y1) * r) / 2) ** 2 + Math.cos(y1 * r) * Math.cos(y2 * r) * Math.sin(((x2 - x1) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(a)); };
/** Expected events a year within 100 km of a place: a Gaussian kernel (s.d. 100 km) over the recorded ones. */
const density = (points, years, at) => { let s = 0; for (const p of points) { if (Math.abs(p[1] - at[1]) > 3) continue; const d = km(p, at); if (d < 330) s += Math.exp((-d * d) / 2e4); } return s / 2 / years; };

async function main() {
  const oniRows = (await text('oni.txt', 'https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt')).trim().split('\n').slice(1).map((l) => l.trim().split(/\s+/));
  const oniSum = {}; for (const [, y, , a] of oniRows) (oniSum[y] ??= []).push(+a);
  const oni = Object.fromEntries(Object.entries(oniSum).filter(([, v]) => v.length === 12).map(([y, v]) => [y, mean(v)]));
  const oy = Object.keys(oni).map(Number).sort((a, b) => a - b), ac = (k) => { const m = mean(Object.values(oni)); let s = 0, v = 0; for (const y of oy) { v += (oni[y] - m) ** 2; if (oni[y + k] !== undefined) s += (oni[y] - m) * (oni[y + k] - m); } return s / v; };
  console.log('ENSO yearly mean: s.d.', round(Math.sqrt(mean(oy.map((y) => oni[y] ** 2)))), 'autocorrelation', [1, 2, 3, 4].map((k) => round(ac(k), 2)));
  const food = await foodBalances(), { out: swing, dev } = swings(food, oni);
  const [low, water, co2, arable] = await Promise.all([wb('EN.POP.EL5M.ZS', 2000, 2020), wb('ER.H2O.FWST.ZS', 2000, 2022), wb('EN.GHG.CO2.MT.CE.AR5', 1998, 2024), wb('AG.LND.ARBL.HA', 1998, 2023)]);
  const tas = JSON.parse(await text('cru-tas.json', 'https://cckpapi.worldbank.org/cckp/v1/cru-x0.5_climatology_tas_climatology_annual_1991-2020_mean_historical_cru_ts4.08_mean/all_countries?_format=json')).data;
  const quakes = [];
  for (const [a, z] of [['1900-01-01', '1960-01-01'], ['1960-01-01', '1990-01-01'], ['1990-01-01', '2026-01-01']])
    for (const l of (await text(`usgs-${a}.csv`, `https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv&starttime=${a}&endtime=${z}&minmagnitude=6.5&maxdepth=100&orderby=time-asc`)).trim().split('\n').slice(1)) { const c = l.split(','); quakes.push([+c[2], +c[1], +c[4]]); }
  // the strongest wind of each storm within reach of each 1-degree cell, so a slow storm counts once
  const ib = (await text('ibtracs.csv', 'https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/csv/ibtracs.since1980.list.v04r01.csv')).split('\n');
  const ih = ib[0].split(','), I = (k) => ih.indexOf(k), storms = new Map();
  for (const l of ib.slice(2)) { const c = l.split(','); if (+c[I('USA_WIND')] >= 64 && +c[I('SEASON')] <= 2025) (storms.get(c[0]) ?? storms.set(c[0], []).get(c[0])).push([+c[I('LON')], +c[I('LAT')]]); }

  const F = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/baseline.json'), 'utf8')), provinces = F.provinces;
  const hz = provinces.map((p) => {
    let s = 0; const reach = Math.min(250, 80 + Math.sqrt(p.areaKm2 / Math.PI) / 2);
    for (const pts of storms.values()) if (pts.some((q) => Math.abs(q[1] - p.centroid[1]) < 2.3 && km(q, p.centroid) < reach)) s++;
    return { quake: round(density(quakes, 126, p.centroid), 2), storm: round(s / 46, 2) };
  });
  // how much neighbours share their weather: correlation of harvest swings of bordering countries and of a World Bank region
  const cor = (a, b) => { const ys = Object.keys(dev[a] ?? {}).filter((y) => dev[b]?.[y] !== undefined); if (ys.length < 25) return NaN; const x = ys.map((y) => dev[a][y]), z = ys.map((y) => dev[b][y]), mx = mean(x), mz = mean(z); let s = 0, u = 0, v = 0; x.forEach((q, i) => { s += (q - mx) * (z[i] - mz); u += (q - mx) ** 2; v += (z[i] - mz) ** 2; }); return s / Math.sqrt(u * v); };
  const near = [], all = []; F.countries.forEach((a, i) => F.countries.forEach((b, j) => { if (j <= i) return; const r = cor(a.id, b.id); if (Number.isFinite(r)) (km(a.geo.centroid, b.geo.centroid) < 1500 ? near : all).push(r); }));
  console.log('harvest correlation: within 1500 km', round(mean(near)), 'others', round(mean(all)));

  const PARENT = { SOL: 'SOM', CYN: 'CYP', XKX: 'SRB', ESH: 'MAR', SSD: 'SDN' };
  for (const [file, year] of [['baseline.json', 2025], ['baseline-2010.json', 2010], ['baseline-2000.json', 2000]]) {
    const f = path.join(ROOT, 'public/data', file), b = JSON.parse(fs.readFileSync(f, 'utf8'));
    const at = (id) => { const s = food[id]; if (!s) return null; const ys = Object.keys(s).map(Number).filter((y) => s[y].plants > 0 && s[y].pop > 0 && Math.abs(y - Math.min(year, 2023)) <= 3).sort((p, q) => Math.abs(p - year) - Math.abs(q - year)).slice(0, 3); if (!ys.length) return null;
      const per = (k) => mean(ys.map((y) => (k === 'plants' ? s[y].plants : (s[y][k] * 1e9) / (s[y].pop * 1000) / 365))); return { grown: per('grown'), need: per('plants') + per('fed') }; };
    const got = b.countries.map((c) => at(c.id) ?? at(PARENT[c.id]));
    // what is grown and what is needed must match worldwide; the rest is seed, waste, fuel and industry
    let G = 0, N = 0; b.countries.forEach((c, i) => { if (got[i]) { G += got[i].grown * c.fields.pop.v; N += got[i].need * c.fields.pop.v; } });
    const k = G / N, temps = {};
    b.countries.forEach((c, i) => {
      const own = provinces.filter((p) => c.regions.includes(p.region)), P = own.reduce((a, p) => a + p.pop, 0), A = own.reduce((a, p) => a + p.areaKm2, 0);
      const lat = (w) => own.reduce((a, p) => a + w(p) * Math.abs(p.centroid[1]), 0);
      const t = Object.values(tas[c.id] ?? tas[PARENT[c.id]] ?? {})[0];
      // where people live: mean over the area, plus 0.7 °C per degree of latitude they live closer to the equator
      temps[c.id] = t === undefined ? null : t + (P && A ? 0.7 * (lat((p) => p.areaKm2) / A - lat((p) => p.pop) / P) : 0);
    });
    const med = (key, region) => median(b.countries.map((c, i) => ({ c, g: got[i] })).filter((x) => x.g && x.c.wbRegion === region).map((x) => x.g[key]));
    b.countries.forEach((c, i) => {
      const g = got[i], sw = swing[c.id] ?? swing[PARENT[c.id]], tm = temps[c.id] ?? median(b.countries.filter((x) => x.wbRegion === c.wbRegion && temps[x.id] != null).map((x) => temps[x.id]));
      const w = (fn, dflt) => { const v = fn(c.id, year) ?? fn(PARENT[c.id], year); return v == null ? dflt : v; };
      const ha = w(arable, (c.geo.areaKm2 * 100 * (c.fields.arableShare?.v ?? 5)) / 100);
      c.earth = {
        need: round((g?.need ?? med('need', c.wbRegion)) * k), grown: round(g?.grown ?? Math.min(med('grown', c.wbRegion), (ha * 8000) / c.fields.pop.v)),
        sd: round(Math.min(0.35, Math.max(0.03, sw?.sd ?? 0.12))), nino: round(sw?.nino ?? 0, 2), temp: round(tm), low: round(w(low, 0) / 100, 2), water: round(w(water, 40) / 100, 2),
        arable: Math.round(ha), co2: round(w(co2, (0.4 * c.fields.gdp.v) / 1e9), 3), guess: g ? 0 : 1,
      };
    });
    b.provinces.forEach((p, i) => { p.quake = hz[i].quake; p.storm = hz[i].storm; });
    b.meta.earth = { oni: round(oni[year] ?? 0, 2), food: Math.min(year, 2023) };
    Object.assign(b.meta.sources, {
      FAO_FBS: { name: 'FAO, Food Balance Sheets (2010-) and Food Balance Sheets Historic (1961-2013)', url: 'https://www.fao.org/faostat/en/#data/FBS', license: 'CC BY 4.0' },
      CRU: { name: 'CRU TS 4.08 mean temperature 1991-2020, via World Bank Climate Change Knowledge Portal', url: 'https://climateknowledgeportal.worldbank.org/', license: 'CC BY 4.0' },
      ONI: { name: 'NOAA Climate Prediction Center, Oceanic Niño Index', url: 'https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt', license: 'Public domain' },
      USGS: { name: 'USGS earthquake catalogue, magnitude 6.5 and above since 1900, depth to 100 km', url: 'https://earthquake.usgs.gov/', license: 'Public domain' },
      IBTRACS: { name: 'NOAA IBTrACS v04r01, tropical cyclones since 1980', url: 'https://www.ncei.noaa.gov/products/international-best-track-archive', license: 'Public domain' },
    });
    fs.writeFileSync(f, JSON.stringify(b));
    const s = (id) => { const c = b.countries.find((x) => x.id === id); return `${id} ${JSON.stringify(c.earth)}`; };
    console.log(file, 'scale of needs', round(k), 'world kcal', round(G / b.countries.reduce((a, c) => a + c.fields.pop.v, 0)), 'guessed', b.countries.filter((c) => c.earth.guess).map((c) => c.id).join(' '));
    if (year === 2025) for (const id of ['USA', 'CHN', 'IND', 'SOM', 'EGY', 'FRA', 'TUV', 'JPN', 'AUS', 'NGA', 'ARG', 'SAU', 'RUS', 'YEM', 'BGD']) console.log(s(id));
  }
  const top = (k) => provinces.map((p, i) => [p.name, hz[i][k]]).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x.join(' ')).join(', ');
  console.log('quakes', top('quake')); console.log('storms', top('storm'));
}
main().catch((e) => { console.error(e); process.exit(1); });
