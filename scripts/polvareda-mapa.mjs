// POLVAREDA · builds juegos/polvareda-mapa.json, the map of Santiago del Estero used by the game.
// Data © OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright). The output file is a
// derived database and stays under the ODbL: the game credits OpenStreetMap on screen.
//
//   node scripts/polvareda-mapa.mjs [cache.json]
//
// One Overpass request (the public API is meant for this; run it rarely); with a cache file it is downloaded once
// and reused. Output: plain arrays in metres, x east and y north of the Plaza Libertad, simplified and rounded.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'juegos', 'polvareda-mapa.json');
const CACHE = process.argv[2];
const BBOX = [-27.818, -64.296, -27.748, -64.226];   // south, west, north, east: el centro, el oeste, la UNSE, la costanera y el puente
const LAT0 = -27.78795, LON0 = -64.25955;             // the middle of the Plaza Libertad
const KX = Math.cos(LAT0 * Math.PI / 180) * 111320, KY = 110574;

const Q = `[out:json][timeout:180];
(
  way["highway"](${BBOX});
  way["railway"~"rail|abandoned|disused"](${BBOX});
  way["building"](${BBOX});
  relation["building"](${BBOX});
  way["natural"~"water|wood|scrub|sand|grassland"](${BBOX});
  relation["natural"="water"](${BBOX});
  way["waterway"~"river|canal|riverbank|drain"](${BBOX});
  way["leisure"~"park|garden|pitch|stadium|sports_centre|playground|track"](${BBOX});
  relation["leisure"~"park|stadium"](${BBOX});
  way["landuse"~"grass|recreation_ground|forest|meadow|cemetery|railway|brownfield|village_green"](${BBOX});
  way["amenity"~"university|place_of_worship|hospital|school|parking|marketplace|bus_station"](${BBOX});
  relation["amenity"="university"](${BBOX});
);
out geom;`;

async function load() {
  if (CACHE && fs.existsSync(CACHE)) return JSON.parse(fs.readFileSync(CACHE, 'utf8'));
  const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'polvareda-map-build/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(Q) });
  if (!r.ok) throw new Error('Overpass ' + r.status + ' ' + (await r.text()).slice(0, 300));
  const d = await r.json();
  if (CACHE) fs.writeFileSync(CACHE, JSON.stringify(d));
  return d;
}

const P = g => [Math.round((g.lon - LON0) * KX * 10) / 10, Math.round((g.lat - LAT0) * KY * 10) / 10];
function simplify(pts, eps) {   // Douglas–Peucker
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L; if (d > md) { md = d; mi = i; } }
    if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const flat = pts => { const o = []; for (const [x, y] of pts) o.push(Math.round(x), Math.round(y)); return o; };
const area = pts => { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]); return a / 2; };
const closed = g => g.length > 3 && g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon;
function ring(geom, eps = 0.8) {   // closed way → counter-clockwise ring without the repeated last point
  let q = geom.map(P); if (q.length > 2 && q[0][0] === q[q.length - 1][0] && q[0][1] === q[q.length - 1][1]) q = q.slice(0, -1);
  // a closed ring: split it at the point farthest from the first one and simplify both halves
  let far = 0, fd = -1; for (let i = 1; i < q.length; i++) { const dd = (q[i][0] - q[0][0]) ** 2 + (q[i][1] - q[0][1]) ** 2; if (dd > fd) { fd = dd; far = i; } }
  let p = q.length < 4 ? q : simplify(q.slice(0, far + 1), eps).concat(simplify(q.slice(far).concat([q[0]]), eps).slice(1, -1));
  if (p.length < 3) return null; if (area(p) < 0) p.reverse(); return p;
}
function stitch(members) {   // a relation's outer ways → closed rings
  const segs = members.filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry).map(m => m.geometry.slice());
  const rings = [];
  while (segs.length) {
    let cur = segs.shift(), grew = true;
    while (grew && !(cur.length > 3 && cur[0].lat === cur[cur.length - 1].lat && cur[0].lon === cur[cur.length - 1].lon)) {
      grew = false;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i], e = cur[cur.length - 1], b = cur[0], same = (u, v) => u.lat === v.lat && u.lon === v.lon;
        if (same(s[0], e)) cur = cur.concat(s.slice(1)); else if (same(s[s.length - 1], e)) cur = cur.concat(s.slice().reverse().slice(1));
        else if (same(s[s.length - 1], b)) cur = s.concat(cur.slice(1)); else if (same(s[0], b)) cur = s.slice().reverse().concat(cur.slice(1));
        else continue;
        segs.splice(i, 1); grew = true; break;
      }
    }
    if (cur.length > 3) rings.push(cur);
  }
  return rings;
}

const ROAD = { motorway: 16, trunk: 15, primary: 14, secondary: 12, tertiary: 10, unclassified: 8, residential: 8, living_street: 7, service: 5, pedestrian: 6, track: 4, footway: 3, path: 2.5, cycleway: 3, steps: 3 };
const ROAD_KIND = { motorway: 0, trunk: 0, primary: 0, secondary: 1, tertiary: 1, unclassified: 2, residential: 2, living_street: 2, service: 3, pedestrian: 4, track: 5, footway: 4, path: 5, cycleway: 4, steps: 4 };
const GREEN = t => t.leisure === 'park' || t.leisure === 'garden' || t.leisure === 'playground' || t.landuse === 'grass' || t.landuse === 'recreation_ground' || t.landuse === 'village_green' || t.landuse === 'meadow' || t.natural === 'grassland' ? 1
  : t.natural === 'wood' || t.landuse === 'forest' || t.natural === 'scrub' ? 2 : t.leisure === 'pitch' || t.leisure === 'track' ? 3 : t.leisure === 'stadium' || t.leisure === 'sports_centre' ? 4
  : t.landuse === 'cemetery' ? 5 : t.landuse === 'railway' || t.landuse === 'brownfield' ? 6 : t.natural === 'sand' ? 7 : t.amenity === 'parking' ? 8 : t.amenity === 'university' || t.amenity === 'school' || t.amenity === 'hospital' ? 9 : 0;

const d = await load();
const names = [], nameIx = new Map();
const nm = s => { if (!s) return -1; if (!nameIx.has(s)) { nameIx.set(s, names.length); names.push(s); } return nameIx.get(s); };
const out = { v: 1, credit: '© OpenStreetMap contributors · ODbL', origin: [LAT0, LON0], bbox: BBOX, names, roads: [], rails: [], water: [], rivers: [], areas: [], buildings: [] };
const marks = {};

for (const e of d.elements) {
  const t = e.tags || {};
  if (e.type === 'way' && t.highway && ROAD[t.highway] !== undefined && e.geometry) {
    if ((t.highway === 'footway' || t.highway === 'path' || t.highway === 'steps') && t.footway === 'sidewalk') continue;
    const pts = simplify(e.geometry.map(P), 0.8); if (pts.length < 2) continue;
    const lanes = +t.lanes || 0, w = Math.max(ROAD[t.highway], lanes ? lanes * 3.4 : 0);
    // [kind, width, flags (1 bridge, 2 oneway, 4 area), name, ...xy]
    out.roads.push([ROAD_KIND[t.highway], Math.round(w), (t.bridge && t.bridge !== 'no' ? 1 : 0) | (t.oneway === 'yes' ? 2 : 0) | (t.area === 'yes' ? 4 : 0), nm(t.name), ...flat(pts)]);
    if (t.name === 'Puente Carretero' || /puente/i.test(t.name || '')) (marks[t.name] = marks[t.name] || []).push(flat(pts));
    continue;
  }
  if (e.type === 'way' && t.railway && e.geometry) { const pts = simplify(e.geometry.map(P), 1); if (pts.length > 1) out.rails.push([t.railway === 'rail' ? 0 : 1, ...flat(pts)]); continue; }
  if (e.type === 'way' && t.waterway && !closed(e.geometry || []) && e.geometry) {
    const pts = simplify(e.geometry.map(P), 1); const w = +t.width || (t.waterway === 'river' ? 30 : t.waterway === 'canal' ? 8 : 3);
    if (pts.length > 1) out.rivers.push([t.waterway === 'river' ? 0 : t.waterway === 'canal' ? 1 : 2, Math.round(w), nm(t.name), ...flat(pts)]);
    continue;
  }
  const isWater = t.natural === 'water' || t.waterway === 'riverbank';
  if (isWater) {
    const rings = e.type === 'relation' ? stitch(e.members || []) : e.geometry && closed(e.geometry) ? [e.geometry] : [];
    for (const g of rings) { const r = ring(g, 1.5); if (r && Math.abs(area(r)) > 30) out.water.push([nm(t.name), ...flat(r)]); }
    continue;
  }
  if (t.building || (e.type === 'way' && t['building:part'])) {
    const rings = e.type === 'relation' ? stitch(e.members || []) : e.geometry && closed(e.geometry) ? [e.geometry] : [];
    for (const g of rings) {
      const r = ring(g, 0.6); if (!r || Math.abs(area(r)) < 12) continue;
      const lv = parseFloat(t['building:levels']), h = parseFloat(t.height);
      const height = Math.round(h > 0 ? h : lv > 0 ? lv * 3.2 + 1 : 0);   // 0 = unknown: the game decides
      const kind = t.amenity === 'place_of_worship' || t.building === 'church' || t.building === 'cathedral' ? 1 : t.building === 'train_station' ? 2 : t.building === 'stadium' || t.building === 'grandstand' ? 3 : t.building === 'roof' ? 4 : 0;
      out.buildings.push([kind, height, nm(t.name), ...flat(r)]);
    }
    continue;
  }
  const g = GREEN(t);
  if (g) {
    const rings = e.type === 'relation' ? stitch(e.members || []) : e.geometry && closed(e.geometry) ? [e.geometry] : [];
    for (const gg of rings) { const r = ring(gg, 1); if (r && Math.abs(area(r)) > 40) out.areas.push([g, nm(t.name), ...flat(r)]); }
  }
}

// landmarks: where the game puts its hand-made pieces, and the names it shows when you get close
const find = (list, re, off) => list.find(a => re.test(names[a[off]] || ''));
const centroid = a => { let x = 0, y = 0, n = 0; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; n++; } return [Math.round(x / n), Math.round(y / n)]; };
const L = {};
const putArea = (key, re, label) => { const a = find(out.areas, re, 1); if (a) L[key] = { name: label, at: centroid(a.slice(2)) }; else console.warn('missing', key); };
const putBld = (key, re, label) => { const a = find(out.buildings, re, 2); if (a) L[key] = { name: label, at: centroid(a.slice(3)) }; else console.warn('missing', key); };
putArea('plaza', /^Plaza Libertad$/i, 'Plaza Libertad');
putBld('catedral', /Catedral/i, 'Catedral');
putBld('forum', /^Forum$/i, 'Forum');
putArea('estadio', /Estadio Único Madre de Ciudades/i, 'Estadio Madre de Ciudades');
putArea('central', /Alfredo Terrera/i, 'Cancha de Central Córdoba');
putArea('poeste', /Parque Oeste/i, 'Parque Oeste');
putArea('aguirre', /^Parque Aguirre/i, 'Parque Aguirre');
putArea('unse', /Universidad Nacional de Santiago/i, 'UNSE');
const pc = out.roads.filter(r => names[r[3]] === 'Puente Carretero');
if (pc.length) L.puente = { name: 'Puente Carretero', at: centroid(pc[0].slice(4)) }; else console.warn('missing puente');
// la Costanera: the avenue on the river bank, halfway between the stadium and the Parque Aguirre
{ let best = null, bd = 1e18; const tx = -130, ty = 1720;
  for (const r of out.roads) { if (r[0] > 1 || r[2] & 1) continue; for (let i = 4; i < r.length; i += 2) { const dd = (r[i] - tx) ** 2 + (r[i + 1] - ty) ** 2; if (dd < bd) { bd = dd; best = [r[i], r[i + 1]]; } } }
  if (best) L.costanera = { name: 'Costanera', at: best }; }
out.landmarks = L;
// round out: a smaller file
fs.writeFileSync(OUT, JSON.stringify(out));
const kb = fs.statSync(OUT).size / 1024;
console.log(`roads ${out.roads.length} · rails ${out.rails.length} · water ${out.water.length} · rivers ${out.rivers.length} · areas ${out.areas.length} · buildings ${out.buildings.length} · names ${names.length}`);
console.log('landmarks', JSON.stringify(L));
console.log(OUT, kb.toFixed(0) + ' KB');
