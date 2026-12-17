/* DRUS · POLVAREDA — explore and survive in Santiago del Estero after the long drought.
   The streets, rivers, parks and many buildings are real, from OpenStreetMap (polvareda-mapa.json, built by
   scripts/polvareda-mapa.mjs); the rest of the city is grown along every street, the same each time (a fixed seed).
   Low-poly, own WebGL2 renderer: chunks of 160 m built around you, dust fog, a dry river bed, storms of dust.
   Stage 1: walk the city, find its places; a radio gives you a line of the story at each one. */
(function () {
  'use strict';
  const J = window.__juegos || (() => {
    let en = false; try { en = (localStorage.getItem('pudrus_lang') || navigator.language || 'es').slice(0, 2) === 'en'; } catch (e) { /* private mode */ }
    return { tr: (a, b) => (en ? b : a), GAMES: [], store: { best: {} }, save() {}, route: null,
      el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; },
      mulberry(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; } };
  })();
  const { tr, el } = J;
  const MAP_URL = 'polvareda-mapa.json?v=1';
  const SAVE_KEY = 'pudrus_polvareda_v1';

  /* ═══════════════ the story: what the radio says at each place ═══════════════ */
  const PLACES = {
    plaza: { r: 60, es: 'Acá se juntaba la gente los domingos. Ahora el viento amontona hojas secas contra la retreta. Sobre un banco, una radio a pilas todavía hace ruido: la levantás.', en: 'People used to meet here on Sundays. Now the wind piles dry leaves against the bandstand. On a bench, a battery radio still crackles: you pick it up.' },
    catedral: { r: 50, es: 'Las campanas no suenan desde la última lluvia. Adentro la sombra es fresca: el mejor refugio del centro cuando sopla. La radio capta una voz: «…si alguien escucha, vamos hacia el agua…».', en: 'The bells haven’t rung since the last rain. Inside, the shade is cool: the best shelter downtown when the wind blows. The radio catches a voice: “…if anyone hears this, we’re heading for the water…”.' },
    forum: { r: 70, es: 'La vieja estación. Las vías se pierden bajo la arena. Alguien pintó en el andén: EL TREN VUELVE CUANDO VUELVA EL AGUA.', en: 'The old station. The tracks vanish under the sand. Someone painted on the platform: THE TRAIN COMES BACK WHEN THE WATER DOES.' },
    estadio: { r: 140, es: 'El estadio quedó como un cráter de cemento. Desde lo alto de las tribunas se ven venir las polvaredas desde muy lejos. La voz de la radio se oye más clara acá.', en: 'The stadium is a concrete crater now. From the top of the stands you can see the dust storms coming from far away. The voice on the radio is clearer here.' },
    central: { r: 80, es: 'En las tribunas de Central todavía se leen los colores, gastados por el sol. Los arcos siguen en pie, sin redes.', en: 'On Central’s stands the colours can still be read, worn by the sun. The goals are still standing, without nets.' },
    poeste: { r: 70, es: 'Los árboles del Parque Oeste aguantaron más que la gente. Debajo de ellos el aire baja dos grados. Alguien dejó marcas de tiza en un tronco: flechas hacia el norte.', en: 'The trees of Parque Oeste held out longer than the people. Under them the air is two degrees cooler. Someone left chalk marks on a trunk: arrows pointing north.' },
    aguirre: { r: 120, es: 'El parque más grande de la ciudad es un bosque gris al borde del cauce. Entre los árboles hay restos de un campamento: alguien estuvo acá hace poco.', en: 'The city’s biggest park is a grey wood on the edge of the river bed. Among the trees, the remains of a camp: someone was here not long ago.' },
    unse: { r: 90, es: 'En la terraza de la universidad quedó una antena. Si alguien la hace andar, la ciudad podría volver a hablar.', en: 'On the university roof there is still an antenna. If someone gets it working, the city could talk again.' },
    puente: { r: 70, es: 'El Puente Carretero todavía une las dos orillas, sobre un río que ya no está. Del otro lado, La Banda. La voz de la radio viene de allá.', en: 'The Puente Carretero still joins the two banks, over a river that is gone. On the far side, La Banda. The voice on the radio comes from there.' },
    costanera: { r: 70, es: 'La Costanera mira a un río de barro partido. Los faroles torcidos marcan hasta dónde llegaba el agua.', en: 'The Costanera looks out on a river of cracked mud. The bent street lamps mark how far the water used to reach.' },
  };
  const INTRO = tr('Santiago del Estero. Hace nueve años que no llueve en serio. El Río Dulce es una grieta de barro y las polvaredas tapan el sol días enteros. La ciudad quedó vacía, pero no muerta: dicen que una radio vieja capta voces desde distintos lugares. Recorrela.',
    'Santiago del Estero. It hasn’t properly rained for nine years. The Río Dulce is a crack of mud and dust storms hide the sun for days. The city is empty, but not dead: they say an old radio picks up voices from different places. Go and explore it.');

  /* ═══════════════ small maths ═══════════════ */
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const hash2 = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const M4 = {
    persp(f, asp, n, far) { const t = 1 / Math.tan(f / 2), nf = 1 / (n - far); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (far + n) * nf, -1, 0, 0, 2 * far * n * nf, 0]; },
    look(e, c, u) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
      let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1];
    },
    mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
    trs(x, y, z, ry, rx) {   // translate · rotate Y · rotate X
      const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx || 0), sx = Math.sin(rx || 0);
      return [cy, 0, -sy, 0, sy * sx, cx, cy * sx, 0, sy * cx, -sx, cy * cx, 0, x, y, z, 1];
    },
  };

  /* ═══════════════ polygons ═══════════════ */
  function fillPoly(f, o, x0, y0, c, gw, gh, set) {   // scanline at cell centres; f = flat [x, y, …] from offset o
    const n = (f.length - o) >> 1; if (n < 3) return;
    let miny = 1e9, maxy = -1e9; for (let k = 0; k < n; k++) { const y = f[o + 2 * k + 1]; if (y < miny) miny = y; if (y > maxy) maxy = y; }
    const j0 = Math.max(0, Math.ceil((miny - y0) / c - 0.5)), j1 = Math.min(gh - 1, Math.floor((maxy - y0) / c - 0.5)), xs = [];
    for (let j = j0; j <= j1; j++) {
      const y = y0 + (j + 0.5) * c; xs.length = 0;
      for (let k = 0, m = n - 1; k < n; m = k++) { const ay = f[o + 2 * m + 1], by = f[o + 2 * k + 1]; if ((ay <= y) !== (by <= y)) { const ax = f[o + 2 * m], bx = f[o + 2 * k]; xs.push(ax + (y - ay) / (by - ay) * (bx - ax)); } }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) { const i0 = Math.max(0, Math.ceil((xs[q] - x0) / c - 0.5)), i1 = Math.min(gw - 1, Math.floor((xs[q + 1] - x0) / c - 0.5)); for (let i = i0; i <= i1; i++) set(i, j); }
    }
  }
  function earcut(p) {   // simple ear clipping: p = flat [x, y, …]; returns triangle indices
    const n = p.length >> 1; if (n < 3) return [];
    let s = 0; for (let i = 0, j = n - 1; i < n; j = i++) s += p[2 * j] * p[2 * i + 1] - p[2 * i] * p[2 * j + 1];
    const V = []; for (let i = 0; i < n; i++) V.push(s > 0 ? i : n - 1 - i);
    const X = i => p[2 * i], Y = i => p[2 * i + 1], cr = (a, b, c) => (X(b) - X(a)) * (Y(c) - Y(a)) - (Y(b) - Y(a)) * (X(c) - X(a));
    const out = []; let k = 0, miss = 0;
    while (V.length > 3) {
      const m = V.length, a = V[(k + m - 1) % m], b = V[k % m], c = V[(k + 1) % m];
      let ear = cr(a, b, c) > 1e-7;
      if (ear) for (const q of V) { if (q === a || q === b || q === c) continue; if (cr(a, b, q) >= 0 && cr(b, c, q) >= 0 && cr(c, a, q) >= 0) { ear = false; break; } }
      if (ear) { out.push(a, b, c); V.splice(k % m, 1); miss = 0; } else { k++; if (++miss > m) { for (let q = 1; q + 1 < V.length; q++) out.push(V[0], V[q], V[q + 1]); return out; } }
    }
    out.push(V[0], V[1], V[2]); return out;
  }
  const centroid = (f, o) => { let x = 0, y = 0, n = 0; for (let i = o; i < f.length; i += 2) { x += f[i]; y += f[i + 1]; n++; } return [x / n, y / n]; };
  const polyArea = (f, o) => { let s = 0; const n = (f.length - o) >> 1; for (let i = 0, j = n - 1; i < n; j = i++) s += f[o + 2 * j] * f[o + 2 * i + 1] - f[o + 2 * i] * f[o + 2 * j + 1]; return Math.abs(s) / 2; };

  /* ═══════════════ the city: grids, generated buildings, trees, cars ═══════════════ */
  // area classes (cls): 0 earth, 1 grass, 2 wood, 3 pitch, 4 sports ground, 5 cemetery, 6 gravel (railways), 7 sand, 8 parking, 9 school / hospital / university, 10 paved plaza
  const CLS_RGB = [[0.66, 0.58, 0.45], [0.55, 0.54, 0.34], [0.43, 0.46, 0.28], [0.5, 0.55, 0.31], [0.64, 0.58, 0.45], [0.6, 0.57, 0.5], [0.48, 0.43, 0.38], [0.78, 0.69, 0.52], [0.5, 0.48, 0.45], [0.63, 0.58, 0.48], [0.7, 0.65, 0.56]];
  const ROAD_RGB = [[0.27, 0.26, 0.25], [0.3, 0.29, 0.27], [0.34, 0.32, 0.3], [0.38, 0.36, 0.33], [0.6, 0.57, 0.52], [0.55, 0.46, 0.35]];
  const PLASTER = [[0.86, 0.8, 0.66], [0.82, 0.66, 0.48], [0.8, 0.6, 0.52], [0.66, 0.72, 0.72], [0.7, 0.74, 0.6], [0.9, 0.88, 0.82], [0.78, 0.52, 0.42], [0.72, 0.68, 0.62], [0.84, 0.74, 0.5]];
  const CAR_RGB = [[0.62, 0.6, 0.56], [0.55, 0.2, 0.16], [0.2, 0.28, 0.4], [0.78, 0.76, 0.7], [0.24, 0.24, 0.24], [0.6, 0.5, 0.25], [0.35, 0.42, 0.3]];

  function buildCity(D) {
    const t0 = performance.now();
    const KX = Math.cos(D.origin[0] * Math.PI / 180) * 111320, KY = 110574, [bs, bw, bn, be] = D.bbox;
    const X0 = Math.floor((bw - D.origin[1]) * KX), X1 = Math.ceil((be - D.origin[1]) * KX), Y0 = Math.floor((bs - D.origin[0]) * KY), Y1 = Math.ceil((bn - D.origin[0]) * KY);
    const C = 4, GW = Math.ceil((X1 - X0) / C), GH = Math.ceil((Y1 - Y0) / C), N = GW * GH;
    const SW = X1 - X0, SH = Y1 - Y0;
    const W = { D, X0, Y0, X1, Y1, C, GW, GH, SW, SH, cls: new Uint8Array(N), road: new Uint8Array(N), wat: new Uint8Array(N), roadIx: new Uint16Array(N).fill(65535), areaIx: new Uint16Array(N).fill(65535), solid: new Uint8Array(Math.ceil(SW * SH / 8)) };
    const { cls, road, wat, roadIx, areaIx, solid } = W;
    const setSolid = (i, j) => { const k = j * SW + i; solid[k >> 3] |= 1 << (k & 7); };
    W.isSolid = (x, y) => { const i = Math.floor(x - X0), j = Math.floor(y - Y0); if (i < 0 || j < 0 || i >= SW || j >= SH) return true; const k = j * SW + i; return (solid[k >> 3] >> (k & 7) & 1) === 1; };
    const cell = (x, y) => { const i = Math.floor((x - X0) / C), j = Math.floor((y - Y0) / C); return i < 0 || j < 0 || i >= GW || j >= GH ? -1 : j * GW + i; };
    W.cell = cell;
    const bil = (g, x, y) => { const fx = (x - X0) / C - 0.5, fy = (y - Y0) / C - 0.5, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j; const at = (a, b) => g[clamp(b, 0, GH - 1) * GW + clamp(a, 0, GW - 1)]; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
    function stamp(ax, ay, bx, by, reach, fn) {   // every cell within reach of the segment: fn(k, distance)
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - X0) / C)), i1 = Math.min(GW - 1, Math.floor((Math.max(ax, bx) + reach - X0) / C));
      const j0 = Math.max(0, Math.floor((Math.min(ay, by) - reach - Y0) / C)), j1 = Math.min(GH - 1, Math.floor((Math.max(ay, by) + reach - Y0) / C));
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = X0 + (i + 0.5) * C, py = Y0 + (j + 0.5) * C, t = clamp(((px - ax) * dx + (py - ay) * dy) / L2, 0, 1), d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
        if (d <= reach) fn(j * GW + i, d);
      }
    }
    // areas: the big ones first, the small ones (plazas inside parks) on top
    const areas = D.areas.map((a, k) => ({ a, k, A: polyArea(a, 2) })).sort((p, q) => q.A - p.A);
    for (const { a, k } of areas) {
      let c = a[0]; const nm = D.names[a[1]] || '';
      if (c === 1 && /^(Plaza|Plazoleta|Paseo)/i.test(nm)) c = 10;
      fillPoly(a, 2, X0, Y0, C, GW, GH, (i, j) => { const q = j * GW + i; cls[q] = c; if (a[1] >= 0) areaIx[q] = k; });
    }
    for (const r of D.rails) for (let i = 1; i + 3 < r.length; i += 2) stamp(r[i], r[i + 1], r[i + 2], r[i + 3], 3, q => { cls[q] = 6; });
    // water (the dry bed): polygons, rivers, canals
    for (const w of D.water) fillPoly(w, 1, X0, Y0, C, GW, GH, (i, j) => { wat[j * GW + i] = 255; });
    for (const r of D.rivers) { if (r[0] > 1) continue; const hw = r[1] / 2; for (let i = 3; i + 3 < r.length; i += 2) stamp(r[i], r[i + 1], r[i + 2], r[i + 3], hw, q => { wat[q] = 255; }); }
    // blur the water twice: the banks slope down to the bed
    const tmp = new Uint8Array(N);
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < GH; j++) { let s = 0; const R = 3; for (let i = -R; i <= R; i++) s += wat[j * GW + clamp(i, 0, GW - 1)]; for (let i = 0; i < GW; i++) { tmp[j * GW + i] = s / (2 * R + 1); s += wat[j * GW + Math.min(GW - 1, i + R + 1)] - wat[j * GW + Math.max(0, i - R)]; } }
      for (let i = 0; i < GW; i++) { let s = 0; const R = 3; for (let j = -R; j <= R; j++) s += tmp[clamp(j, 0, GH - 1) * GW + i]; for (let j = 0; j < GH; j++) { wat[j * GW + i] = s / (2 * R + 1); s += tmp[Math.min(GH - 1, j + R + 1) * GW + i] - tmp[Math.max(0, j - R) * GW + i]; } }
    }
    W.waterAt = (x, y) => bil(wat, x, y) / 255;
    // roads: a field, 128 at the kerb and more towards the middle (so the edges stay sharp at any distance)
    const roadsByKind = D.roads.map((r, k) => k).sort((a, b) => D.roads[a][0] - D.roads[b][0]);
    for (const k of roadsByKind) {
      const r = D.roads[k]; if (r[2] & 4) continue; const hw = r[1] / 2;
      for (let i = 4; i + 3 < r.length; i += 2) stamp(r[i], r[i + 1], r[i + 2], r[i + 3], hw + 10, (q, d) => { const v = clamp(Math.round(128 + (hw - d) * 12), 0, 255); if (v > road[q]) { road[q] = v; if (v > 96) roadIx[q] = k; } });
    }
    W.roadAt = (x, y) => bil(road, x, y);
    W.onBridge = (x, y) => { const q = cell(x, y); if (q < 0 || road[q] < 128) return false; const r = D.roads[roadIx[q]]; return !!r && (r[2] & 1) === 1; };
    W.groundH = (x, y) => -6 * smooth(0.28, 0.85, W.waterAt(x, y));
    W.heightAt = (x, y) => (W.onBridge(x, y) ? Math.max(0.6, W.groundH(x, y)) : W.groundH(x, y));

    /* ── the buildings from OpenStreetMap ── */
    const OB = [];   // { f (flat poly), o (offset), h, mat, col, skip }
    const special = new Set();
    D.buildings.forEach((b, k) => {
      const nm = D.names[b[2]] || '', A = polyArea(b, 3), [cx, cy] = centroid(b, 3), dc = Math.hypot(cx, cy), r = hash2(k, 77);
      let h = b[1];
      if (/Estadio Único/i.test(nm)) { special.add('estadio'); h = -1; }
      else if (!h) h = b[0] === 1 ? 15 : b[0] === 2 ? 9 : b[0] === 3 ? 12 : b[0] === 4 ? 4 : A > 3000 ? 9 + r * 3 : dc < 500 ? 6 + Math.floor(r * r * 7) * 3.2 : dc < 1200 ? 3.6 + Math.floor(r * 3) * 3.2 : 3.6 + (r < 0.3 ? 3.2 : 0);
      const mat = b[0] === 1 ? 1 : A > 3000 ? 5 : r < 0.25 ? 2 : r < 0.55 && dc < 900 ? 3 : 1;
      const col = /Catedral/i.test(nm) ? [0.93, 0.86, 0.72] : nm === 'Forum' ? [0.86, 0.74, 0.52] : mat === 5 ? [0.62, 0.6, 0.56] : mat === 2 ? [0.62, 0.36, 0.26] : PLASTER[Math.floor(hash2(k, 3) * PLASTER.length)];
      OB.push({ f: b, o: 3, h, mat, col, nm, k, cx, cy });
      if (h > 0) fillPoly(b, 3, X0, Y0, 1, SW, SH, setSolid);
    });

    /* ── generated buildings along every street (a fixed seed: always the same city) ── */
    const PB = [];   // x, y, angle, width, depth, height, mat, seed, ruin
    const rnd = J.mulberry(20260916);
    const okLot = (cx, cy, ca, sa, w, d) => {
      for (let u = -w / 2 + 0.4; u <= w / 2 - 0.39; u += Math.min(1.5, w / 2)) for (let v = -d / 2 + 0.4; v <= d / 2 - 0.39; v += 1.5) {
        const x = cx + u * ca - v * sa, y = cy + u * sa + v * ca;
        if (W.isSolid(x, y)) return false;
        const q = cell(x, y); if (q < 0) return false;
        const c = cls[q]; if (c !== 0 && c !== 8 && c !== 9) return false;
        if (wat[q] > 30 || W.roadAt(x, y) > 101) return false;
      }
      return true;
    };
    const lotPoly = (cx, cy, ca, sa, w, d) => { const o = [], hw = w / 2, hd = d / 2; for (const [u, v] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) o.push(cx + u * ca - v * sa, cy + u * sa + v * ca); return o; };
    for (const k of roadsByKind) {
      const r = D.roads[k], kind = r[0]; if (kind > 3 || (r[2] & 5)) continue; const hw = r[1] / 2;
      for (let i = 4; i + 3 < r.length; i += 2) {
        const ax = r[i], ay = r[i + 1], bx = r[i + 2], by = r[i + 3], L = Math.hypot(bx - ax, by - ay); if (L < 7) continue;
        const dx = (bx - ax) / L, dy = (by - ay) / L, ang = Math.atan2(dy, dx), mid = Math.hypot((ax + bx) / 2, (ay + by) / 2);
        for (const s of [1, -1]) {
          let t = rnd() * 2;
          while (t < L - 4) {
            const ctr = mid < 900, big = rnd() < (kind <= 1 ? 0.12 : 0.05);
            const f = big ? 16 + rnd() * 14 : ctr ? 6 + rnd() * 6 : 7 + rnd() * 7, d = big ? 18 + rnd() * 16 : ctr ? 14 + rnd() * 14 : 9 + rnd() * 11;
            if (t + f > L + 1) break;
            const off = hw + 2.6 + d / 2, cx = ax + dx * (t + f / 2) - dy * s * off, cy = ay + dy * (t + f / 2) + dx * s * off;
            if (okLot(cx, cy, dx, dy, f, d)) {
              const dc = Math.hypot(cx, cy), q = rnd(); let fl;
              if (dc < 450) fl = q < 0.05 ? 10 + Math.floor(rnd() * 6) : 2 + Math.floor(q * q * 8);
              else if (dc < 900) fl = 1 + Math.floor(Math.pow(q, 1.6) * 5);
              else if (dc < 2000) fl = q < 0.72 ? 1 : q < 0.95 ? 2 : 3;
              else fl = q < 0.85 ? 1 : 2;
              if (big && dc > 900) fl = Math.min(fl, 2);
              const h = fl * 3.2 + 0.5 + (fl === 1 ? rnd() * 0.8 : 0);
              const mat = big && dc > 900 ? 5 : fl >= 4 && rnd() < 0.5 ? 4 : (kind <= 1 || dc < 700) && rnd() < 0.6 ? 3 : rnd() < 0.22 ? 2 : 1;
              const ruin = rnd() < (dc < 700 ? 0.06 : 0.1) ? 1 : 0;
              PB.push(cx, cy, ang, f - (ctr ? 0 : 0.6), d, h, mat, Math.floor(rnd() * 1e6), ruin);
              fillPoly(lotPoly(cx, cy, dx, dy, f, d), 0, X0, Y0, 1, SW, SH, setSolid);
              t += f + (ctr ? 0 : rnd() * 2.5);
            } else t += 2.5;
          }
        }
      }
    }

    /* ── trees: parks, plazas and the sidewalks ── */
    const TR = [];   // x, y, size, kind (0 leafy, 1 dead, 2 palm)
    const trOk = (x, y) => !W.isSolid(x, y) && !W.isSolid(x + 0.8, y) && !W.isSolid(x, y + 0.8) && W.roadAt(x, y) < 112 && W.waterAt(x, y) < 0.2;
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const q = j * GW + i, c = cls[q], p = c === 2 ? 0.2 : c === 1 ? 0.06 : c === 10 ? 0.08 : c === 5 ? 0.05 : c === 9 ? 0.02 : 0;
      if (!p || hash2(i, j) > p) continue;
      const x = X0 + (i + hash2(i + 7, j)) * C, y = Y0 + (j + hash2(i, j + 7)) * C; if (!trOk(x, y)) continue;
      const h = hash2(i * 3, j * 5); TR.push(x, y, 0.8 + hash2(j, i) * 0.6, c === 10 && h < 0.25 ? 2 : h < 0.35 ? 1 : 0);
    }
    for (const r of D.roads) {
      if (r[0] > 2 || (r[2] & 5)) continue; const hw = r[1] / 2;
      for (let i = 4; i + 3 < r.length; i += 2) {
        const ax = r[i], ay = r[i + 1], bx = r[i + 2], by = r[i + 3], L = Math.hypot(bx - ax, by - ay); if (L < 6) continue;
        const dx = (bx - ax) / L, dy = (by - ay) / L;
        for (const s of [1, -1]) for (let t = 3 + rnd() * 6; t < L - 2; t += 7 + rnd() * 9) {
          if (rnd() > 0.38) continue;
          const off = hw + 1.9, x = ax + dx * t - dy * s * off, y = ay + dy * t + dx * s * off; if (!trOk(x, y)) continue;
          TR.push(x, y, 0.75 + rnd() * 0.45, rnd() < 0.4 ? 1 : 0);
        }
      }
    }

    /* ── cars left where they stopped, and the street lamps ── */
    const CARS = [], LAMPS = [];
    for (const r of D.roads) {
      const kind = r[0]; if (kind > 2 || (r[2] & 4)) continue; const hw = r[1] / 2, bridge = r[2] & 1;
      for (let i = 4; i + 3 < r.length; i += 2) {
        const ax = r[i], ay = r[i + 1], bx = r[i + 2], by = r[i + 3], L = Math.hypot(bx - ax, by - ay); if (L < 5) continue;
        const dx = (bx - ax) / L, dy = (by - ay) / L, ang = Math.atan2(dy, dx);
        for (let t = rnd() * 40; t < L; t += 30 + rnd() * 70) {
          if (rnd() > (kind === 0 ? 0.6 : 0.42)) continue;
          const lane = (rnd() < 0.5 ? -1 : 1) * (hw - 1.6) * (0.4 + rnd() * 0.6), x = ax + dx * t - dy * lane, y = ay + dy * t + dx * lane;
          if (W.isSolid(x, y)) continue;
          const turn = rnd() < 0.12 ? (rnd() - 0.5) * 2.6 : (rnd() - 0.5) * 0.35;
          CARS.push(x, y, ang + (rnd() < 0.5 ? Math.PI : 0) + turn, kind === 0 && rnd() < 0.08 ? 1 : rnd() < 0.15 ? 2 : 0, Math.floor(rnd() * 1e6));
        }
        if (kind <= 1 || bridge) for (let t = 6; t < L; t += 30) for (const s of (kind === 0 || bridge ? [1, -1] : [1])) {
          const off = hw + (bridge ? 0.3 : 0.7), x = ax + dx * t - dy * s * off, y = ay + dy * t + dx * s * off;
          if (!bridge && W.isSolid(x, y)) continue;
          LAMPS.push(x, y, ang + (s > 0 ? Math.PI / 2 : -Math.PI / 2), (rnd() < 0.25 ? (rnd() - 0.5) * 0.7 : (rnd() - 0.5) * 0.08), bridge ? 0.6 : 0);
        }
      }
    }

    /* ── chunks: what to build around you ── */
    const CH = 160, NCX = Math.ceil(SW / CH), NCY = Math.ceil(SH / CH);
    const chunks = Array.from({ length: NCX * NCY }, () => ({ pb: [], ob: [], tr: [], car: [], lamp: [], spec: [] }));
    const chunkOf = (x, y) => clamp(Math.floor((y - Y0) / CH), 0, NCY - 1) * NCX + clamp(Math.floor((x - X0) / CH), 0, NCX - 1);
    for (let k = 0; k < PB.length; k += 9) chunks[chunkOf(PB[k], PB[k + 1])].pb.push(k);
    OB.forEach((b, k) => { if (b.h > 0) chunks[chunkOf(b.cx, b.cy)].ob.push(k); });
    for (let k = 0; k < TR.length; k += 4) chunks[chunkOf(TR[k], TR[k + 1])].tr.push(k);
    for (let k = 0; k < CARS.length; k += 5) chunks[chunkOf(CARS[k], CARS[k + 1])].car.push(k);
    for (let k = 0; k < LAMPS.length; k += 5) chunks[chunkOf(LAMPS[k], LAMPS[k + 1])].lamp.push(k);
    // the bridges, and the places that get pieces of their own
    D.roads.forEach((r, k) => { if (!(r[2] & 1)) return; for (let i = 4; i + 3 < r.length; i += 2) chunks[chunkOf((r[i] + r[i + 2]) / 2, (r[i + 1] + r[i + 3]) / 2)].spec.push({ t: 'bridge', r, i }); });
    const L = D.landmarks;
    const stad = D.buildings.find(b => /Estadio Único/i.test(D.names[b[2]] || ''));
    if (stad) chunks[chunkOf(L.estadio.at[0], L.estadio.at[1])].spec.push({ t: 'bowl', f: stad, o: 3, h: 22, roof: true });
    const terr = D.areas.find(a => /Alfredo Terrera/i.test(D.names[a[1]] || ''));
    if (terr) chunks[chunkOf(L.central.at[0], L.central.at[1])].spec.push({ t: 'bowl', f: terr, o: 2, h: 9, roof: false, inner: 0.72 });
    const cat = OB.find(b => /Catedral/i.test(b.nm));
    if (cat) { cat.h = 17; chunks[chunkOf(cat.cx, cat.cy)].spec.push({ t: 'cathedral', b: cat, toward: L.plaza.at }); }
    chunks[chunkOf(L.plaza.at[0], L.plaza.at[1])].spec.push({ t: 'bandstand', x: L.plaza.at[0], y: L.plaza.at[1] });
    Object.assign(W, { OB, PB: new Float32Array(PB), TR: new Float32Array(TR), CARS: new Float32Array(CARS), LAMPS: new Float32Array(LAMPS), chunks, CH, NCX, NCY, chunkOf });
    W.stats = { pb: PB.length / 9, ob: OB.length, tr: TR.length / 4, cars: CARS.length / 5, lamps: LAMPS.length / 5, ms: Math.round(performance.now() - t0) };
    return W;
  }

  /* ═══════════════ meshes ═══════════════ */
  // vertex: x, h, -y (GL: Y up, north = −Z), u, v, r, g, b, material
  // materials: 0 flat · 1 plaster · 2 brick · 3 shops below · 4 concrete flats · 5 sheet metal · 6 roof · 7 rubble · 8 bark · 9 leaves · 10 stands · 11 glass-less windows (vehicles)
  function MB() { return { v: [], i: [], n: 0 }; }
  function vt(m, x, y, h, u, v, c, mat) { m.v.push(x, h, -y, u, v, c[0], c[1], c[2], mat); return m.n++; }
  function quad(m, a, b, c, d) { m.i.push(a, b, c, a, c, d); }
  function wall(m, ax, ay, bx, by, h0, h1, u0, c, mat) {
    const L = Math.hypot(bx - ax, by - ay);
    quad(m, vt(m, ax, ay, h0, u0, h0, c, mat), vt(m, bx, by, h0, u0 + L, h0, c, mat), vt(m, bx, by, h1, u0 + L, h1, c, mat), vt(m, ax, ay, h1, u0, h1, c, mat));
    return L;
  }
  function flatPoly(m, f, o, h, c, mat) { const p = f.slice(o), base = m.n; for (let i = 0; i < p.length; i += 2) vt(m, p[i], p[i + 1], h, p[i], p[i + 1], c, mat); for (const k of earcut(p)) m.i.push(base + k); }
  function prism(m, f, h0, h1, c, mat, roofC, u0 = 0) {   // walls of a polygon + its roof
    const n = f.length >> 1; let u = u0;
    for (let k = 0; k < n; k++) { const a = k * 2, b = ((k + 1) % n) * 2; u += wall(m, f[a], f[a + 1], f[b], f[b + 1], h0, h1, u, c, mat); }
    if (roofC) flatPoly(m, f, 0, h1, roofC, 6);
  }
  const rect = (cx, cy, ang, w, d) => { const ca = Math.cos(ang), sa = Math.sin(ang), o = [], hw = w / 2, hd = d / 2; for (const [u, v] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) o.push(cx + u * ca - v * sa, cy + u * sa + v * ca); return o; };
  const ngon = (cx, cy, r, n, rot = 0) => { const o = []; for (let k = 0; k < n; k++) { const a = rot + k / n * Math.PI * 2; o.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } return o; };
  function boxAt(m, cx, cy, ang, w, d, h0, h1, c, mat = 0, top = c) { prism(m, rect(cx, cy, ang, w, d), h0, h1, c, mat, null); flatPoly(m, rect(cx, cy, ang, w, d), 0, h1, top, mat === 0 ? 0 : 6); }
  function cone(m, cx, cy, r, n, h0, h1, c, mat = 0) { const top = vt(m, cx, cy, h1, 0, h1, c, mat); for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2; m.i.push(vt(m, cx + Math.cos(a) * r, cy + Math.sin(a) * r, h0, 0, h0, c, mat), vt(m, cx + Math.cos(b) * r, cy + Math.sin(b) * r, h0, 0, h0, c, mat), top); } }
  function dome(m, cx, cy, r, n, h0, hh, c, mat = 0) {   // a low-poly half sphere
    const rings = 3; let prev = null;
    for (let s = 0; s <= rings; s++) {
      const a = s / rings * Math.PI / 2, rr = Math.cos(a) * r, h = h0 + Math.sin(a) * hh, cur = [];
      for (let k = 0; k < n; k++) { const b = k / n * Math.PI * 2; cur.push(vt(m, cx + Math.cos(b) * rr, cy + Math.sin(b) * rr, h, 0, h, c, mat)); }
      if (prev) for (let k = 0; k < n; k++) quad(m, prev[k], prev[(k + 1) % n], cur[(k + 1) % n], cur[k]);
      prev = cur;
    }
  }
  function blob(m, cx, cy, h0, r, rh, c, mat, seed) {   // a canopy: a squashed octahedron with a bit of noise
    const n = 6, mid = [], top = vt(m, cx, cy, h0 + rh * 2, 0, h0, c, mat), bot = vt(m, cx, cy, h0, 0, h0, c, mat);
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2 + seed, rr = r * (0.8 + 0.4 * hash2(seed * 99 | 0, k)); mid.push(vt(m, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, h0 + rh * (0.8 + 0.4 * hash2(k, seed * 31 | 0)), 0, h0, c, mat)); }
    for (let k = 0; k < n; k++) { const a = mid[k], b = mid[(k + 1) % n]; m.i.push(a, b, top, b, a, bot); }
  }

  function buildChunk(W, ci) {
    const m = MB(), ch = W.chunks[ci], D = W.D;
    // generated buildings
    for (const k of ch.pb) {
      const P = W.PB, x = P[k], y = P[k + 1], ang = P[k + 2], w = P[k + 3], d = P[k + 4], h = P[k + 5], mat = P[k + 6], seed = P[k + 7], ruin = P[k + 8];
      const r = s => hash2(seed, s), f = rect(x, y, ang, w, d);
      const col = mat === 2 ? [0.6 + r(1) * 0.08, 0.34 + r(2) * 0.06, 0.24] : mat === 4 ? [0.68 + r(1) * 0.1, 0.66 + r(1) * 0.1, 0.62 + r(1) * 0.08] : mat === 5 ? [0.55 + r(3) * 0.15, 0.55 + r(3) * 0.12, 0.52 + r(3) * 0.1] : PLASTER[Math.floor(r(4) * PLASTER.length)];
      let u = r(5) * 40;
      if (ruin) {   // a ruin: jagged walls, no roof, a heap of rubble inside
        for (let e = 0; e < 4; e++) { const a = e * 2, b = ((e + 1) % 4) * 2; u += wall(m, f[a], f[a + 1], f[b], f[b + 1], 0, h * (0.3 + 0.7 * r(10 + e)), u, col, mat); }
        cone(m, x, y, Math.min(w, d) * 0.45, 5, 0, Math.min(3, h * 0.4), [0.55, 0.5, 0.44], 7);
        continue;
      }
      prism(m, f, 0, h, col, mat, null, u);
      flatPoly(m, f, 0, h, mat === 5 ? [0.5, 0.48, 0.44] : [0.56 + r(6) * 0.1, 0.53 + r(6) * 0.08, 0.48], 6);
      if (mat !== 5 && r(7) < 0.55) {   // a water tank on the roof (black plastic or old fibre cement)
        const tx = x + (r(8) - 0.5) * w * 0.5, ty = y + (r(9) - 0.5) * d * 0.5, tc = r(11) < 0.6 ? [0.12, 0.12, 0.13] : [0.62, 0.6, 0.56];
        boxAt(m, tx, ty, ang, 1.4, 1.4, h, h + 0.5, [0.35, 0.33, 0.3]);
        prism(m, ngon(tx, ty, 0.7, 7), h + 0.5, h + 1.6, tc, 0, tc);
      }
    }
    // OpenStreetMap buildings
    for (const k of ch.ob) { const b = W.OB[k]; prism(m, b.f.slice(b.o), 0, b.h, b.col, b.mat, [0.56, 0.53, 0.48], hash2(k, 5) * 40); }
    // trees
    for (const k of ch.tr) {
      const T = W.TR, x = T[k], y = T[k + 1], s = T[k + 2], kind = T[k + 3], sd = hash2(x | 0, y | 0);
      const bark = [0.36, 0.3, 0.24], th = kind === 2 ? 7 * s : 2.6 * s;
      prism(m, ngon(x, y, 0.22 * s, 4, sd * 6), 0, th, bark, 8, null);
      if (kind === 0) {
        const g = [0.38 + sd * 0.12, 0.42 + sd * 0.08, 0.22 + sd * 0.06];
        blob(m, x, y, th - 0.4, 2.4 * s, 1.5 * s, g, 9, sd * 10);
      } else if (kind === 2) {   // a palm: six drooping leaves
        const g = [0.45, 0.46, 0.25];
        for (let q = 0; q < 6; q++) { const a = q / 6 * Math.PI * 2 + sd * 6, ex = x + Math.cos(a) * 2.6 * s, ey = y + Math.sin(a) * 2.6 * s, px = -Math.sin(a) * 0.5, py = Math.cos(a) * 0.5;
          m.i.push(vt(m, x, y, th + 0.3, 0, th - 1, g, 9), vt(m, ex + px, ey + py, th - 1.2 * s, 0, th - 1, g, 9), vt(m, ex - px, ey - py, th - 1.2 * s, 0, th - 1, g, 9)); }
      } else {   // dead: a few bare branches
        for (let q = 0; q < 3; q++) { const a = q * 2.1 + sd * 6, ex = x + Math.cos(a) * 1.6 * s, ey = y + Math.sin(a) * 1.6 * s; const b0 = vt(m, x, y, th - 0.6, 0, 0, bark, 8), b1 = vt(m, x + 0.12, y, th - 0.6, 0, 0, bark, 8), b2 = vt(m, ex, ey, th + 1.4 * s, 0, 0, bark, 8); m.i.push(b0, b1, b2); }
      }
    }
    // cars
    for (const k of ch.car) {
      const A = W.CARS, x = A[k], y = A[k + 1], ang = A[k + 2], type = A[k + 3], sd = A[k + 4], r = s => hash2(sd, s);
      const burnt = r(1) < 0.18, c0 = burnt ? [0.2, 0.17, 0.15] : CAR_RGB[Math.floor(r(2) * CAR_RGB.length)], c = c0.map(v => v * (0.8 + r(3) * 0.2));
      const ca = Math.cos(ang), sa = Math.sin(ang), at = (u, v) => [x + u * ca - v * sa, y + u * sa + v * ca];
      if (type === 1) { boxAt(m, x, y, ang, 11, 2.5, 0.4, 3.1, c, 11); continue; }   // a bus
      if (type === 2) { boxAt(m, x, y, ang, 1.9, 0.5, 0.35, 0.95, c); boxAt(m, ...at(-0.2, 0), ang, 0.6, 0.35, 0.9, 1.15, [0.12, 0.12, 0.12]); continue; }   // a motorbike, on its side or not
      boxAt(m, x, y, ang, 4.2, 1.75, 0.3, 0.95, c);
      boxAt(m, ...at(-0.25, 0), ang, 2.2, 1.55, 0.95, 1.45, burnt ? c : c.map(v => v * 0.9), 11);
      if (!burnt) for (const [u, v] of [[1.3, 0.85], [-1.3, 0.85], [1.3, -0.85], [-1.3, -0.85]]) boxAt(m, ...at(u, v), ang, 0.62, 0.2, 0, 0.62, [0.1, 0.1, 0.1]);
    }
    // street lamps (a few bent)
    for (const k of ch.lamp) {
      const A = W.LAMPS, x = A[k], y = A[k + 1], ang = A[k + 2], tilt = A[k + 3], h0 = A[k + 4], c = [0.32, 0.31, 0.3];
      const ex = x + Math.cos(ang) * tilt * 8, ey = y + Math.sin(ang) * tilt * 8, top = h0 + 7.5 - Math.abs(tilt) * 2;
      const p = ngon(0, 0, 0.09, 4, 0.78), base = m.n;
      for (let q = 0; q < 4; q++) { vt(m, x + p[q * 2], y + p[q * 2 + 1], h0, 0, 0, c, 0); vt(m, ex + p[q * 2], ey + p[q * 2 + 1], top, 0, 0, c, 0); }
      for (let q = 0; q < 4; q++) { const a = base + q * 2, b = base + ((q + 1) % 4) * 2; quad(m, a, b, b + 1, a + 1); }
      const ax = ex + Math.cos(ang) * 1.6, ay = ey + Math.sin(ang) * 1.6;
      boxAt(m, (ex + ax) / 2, (ey + ay) / 2, ang, 1.7, 0.12, top - 0.1, top + 0.05, c);
      boxAt(m, ax, ay, ang, 0.7, 0.32, top - 0.3, top - 0.05, [0.4, 0.4, 0.38]);
    }
    // bridges, the stadiums, the cathedral, the bandstand
    for (const s of ch.spec) {
      if (s.t === 'bridge') {
        const r = s.r, i = s.i, ax = r[i], ay = r[i + 1], bx = r[i + 2], by = r[i + 3], L = Math.hypot(bx - ax, by - ay), hw = r[1] / 2 + 1; if (L < 0.5) continue;
        const ang = Math.atan2(by - ay, bx - ax), cx = (ax + bx) / 2, cy = (ay + by) / 2, conc = [0.62, 0.6, 0.56];
        boxAt(m, cx, cy, ang, L + 0.6, hw * 2, -1.1, 0.6, conc, 0, [0.34, 0.33, 0.31]);
        for (const sd of [1, -1]) { const ox = -Math.sin(ang) * sd * (hw - 0.15), oy = Math.cos(ang) * sd * (hw - 0.15); boxAt(m, cx + ox, cy + oy, ang, L + 0.6, 0.3, 0.6, 1.7, [0.55, 0.53, 0.5]); }
        for (let t = 14; t < L; t += 28) { const px = ax + (bx - ax) * t / L, py = ay + (by - ay) * t / L, gh = W.groundH(px, py); if (gh < -0.8) boxAt(m, px, py, ang, 2.2, hw * 1.6, gh - 0.2, -1.1, [0.5, 0.48, 0.44]); }
      } else if (s.t === 'bowl') {   // stands that rise from an inner ring to the outer wall; a roof ring for the big stadium
        const f = s.f.slice(s.o), n = f.length >> 1, [cx, cy] = centroid(f, 0), kIn = s.inner || 0.6, H = s.h, seat = [0.62, 0.6, 0.57];
        const inner = []; for (let k = 0; k < n; k++) inner.push(cx + (f[2 * k] - cx) * kIn, cy + (f[2 * k + 1] - cy) * kIn);
        for (let k = 0; k < n; k++) {
          const a = k * 2, b = ((k + 1) % n) * 2;
          quad(m, vt(m, inner[a], inner[a + 1], 1.2, k, 1.2, seat, 10), vt(m, inner[b], inner[b + 1], 1.2, k + 1, 1.2, seat, 10), vt(m, f[b], f[b + 1], H, k + 1, H, seat, 10), vt(m, f[a], f[a + 1], H, k, H, seat, 10));
          wall(m, inner[a], inner[a + 1], inner[b], inner[b + 1], 0, 1.2, 0, [0.5, 0.48, 0.45], 0);
          wall(m, f[a], f[a + 1], f[b], f[b + 1], 0, H + 1, k * 7, [0.7, 0.68, 0.64], 4);
        }
        flatPoly(m, inner, 0, 0.05, [0.46, 0.5, 0.3], 0);
        if (s.roof) {
          const rk = 0.82, rh = H + 7, white = [0.86, 0.85, 0.8];
          for (let k = 0; k < n; k++) {
            const a = k * 2, b = ((k + 1) % n) * 2, ix = q => cx + (f[q] - cx) * rk, iy = q => cy + (f[q + 1] - cy) * rk;
            quad(m, vt(m, f[a], f[a + 1], rh, 0, 0, white, 0), vt(m, f[b], f[b + 1], rh, 0, 0, white, 0), vt(m, ix(b), iy(b), rh - 1.2, 0, 0, white, 0), vt(m, ix(a), iy(a), rh - 1.2, 0, 0, white, 0));
            if (k % 3 === 0) prism(m, ngon(f[a] + (cx - f[a]) * 0.02, f[a + 1] + (cy - f[a + 1]) * 0.02, 0.5, 4), 0, rh, [0.6, 0.58, 0.55], 0, null);
          }
        }
      } else if (s.t === 'cathedral') {   // two towers on the side that faces the plaza, a dome behind
        const b = s.b, f = b.f.slice(b.o), n = f.length >> 1; let best = 0, bd = 1e18;
        for (let k = 0; k < n; k++) { const a = k * 2, c = ((k + 1) % n) * 2, mx = (f[a] + f[c]) / 2, my = (f[a + 1] + f[c + 1]) / 2, dd = (mx - s.toward[0]) ** 2 + (my - s.toward[1]) ** 2; if (dd < bd) { bd = dd; best = k; } }
        const a = best * 2, c = ((best + 1) % n) * 2, ex = f[c] - f[a], ey = f[c + 1] - f[a + 1], el2 = Math.hypot(ex, ey), ux = ex / el2, uy = ey / el2;
        const [cx, cy] = [b.cx, b.cy], ang = Math.atan2(uy, ux), cream = [0.93, 0.87, 0.74], ochre = [0.84, 0.66, 0.44];
        for (const t of [3.6, el2 - 3.6]) {
          let tx = f[a] + ux * t, ty = f[a + 1] + uy * t; tx += (cx - tx) * 0.12; ty += (cy - ty) * 0.12;
          boxAt(m, tx, ty, ang, 6.5, 6.5, 0, 28, cream, 1, ochre);
          boxAt(m, tx, ty, ang, 5, 5, 28, 32, ochre, 0);
          dome(m, tx, ty, 2.6, 8, 32, 3.4, cream);
          cone(m, tx, ty, 0.5, 4, 35.3, 38, [0.4, 0.38, 0.35]);
        }
        const dx = cx + (cx - (f[a] + f[c]) / 2) * 0.35, dy = cy + (cy - (f[a + 1] + f[c + 1]) / 2) * 0.35;
        prism(m, ngon(dx, dy, 5.5, 8), 17, 23, cream, 1, null);
        dome(m, dx, dy, 5.5, 8, 23, 6, ochre);
        prism(m, ngon(dx, dy, 1.2, 6), 29, 31.5, cream, 0, cream);
        cone(m, dx, dy, 1.2, 6, 31.5, 33.5, ochre);
      } else if (s.t === 'bandstand') {   // la retreta: an octagon platform, columns, a roof
        const c = [0.9, 0.88, 0.82], g = [0.42, 0.44, 0.4];
        prism(m, ngon(s.x, s.y, 6, 8, Math.PI / 8), 0, 1.1, c, 0, c);
        const ring = ngon(s.x, s.y, 5.3, 8, Math.PI / 8);
        for (let k = 0; k < 8; k++) prism(m, ngon(ring[2 * k], ring[2 * k + 1], 0.18, 4), 1.1, 5, [0.95, 0.94, 0.9], 0, null);
        prism(m, ngon(s.x, s.y, 6.3, 8, Math.PI / 8), 5, 5.5, c, 0, null);
        cone(m, s.x, s.y, 6.3, 8, 5.5, 8.2, g);
      }
    }
    // the ground: a grid every 8 m that follows the river bed
    const g = { v: [], i: [] }, x0 = W.X0 + (ci % W.NCX) * W.CH, y0 = W.Y0 + Math.floor(ci / W.NCX) * W.CH, S = 8, n = W.CH / S + 1;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = x0 + i * S, y = y0 + j * S; g.v.push(x, W.groundH(x, y), -y); }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; g.i.push(a, a + 1, a + n + 1, a, a + n + 1, a + n); }
    return { m, g, cx: x0 + W.CH / 2, cy: y0 + W.CH / 2 };
  }

  /* ═══════════════ shaders ═══════════════ */
  const NOISE = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }`;
  const LIGHT = `
uniform vec3 u_eye, u_sunD, u_sunC, u_skyC, u_gndC, u_fogC; uniform float u_fogD, u_time, u_storm;
vec3 shade(vec3 c, vec3 n, vec3 w) {
  float sun = max(dot(n, u_sunD), 0.0);
  vec3 amb = mix(u_gndC, u_skyC, n.y * 0.5 + 0.5);
  vec3 col = c * (u_sunC * sun * (1.0 - 0.6 * u_storm) + amb);
  vec3 V = w - u_eye; float d = length(V);
  float f = 1.0 - exp(-pow(d * u_fogD, 1.35));
  float s = pow(max(dot(V / d, u_sunD), 0.0), 6.0);
  return mix(col, u_fogC + u_sunC * s * 0.25 * (1.0 - u_storm), clamp(f, 0.0, 1.0));
}`;
  const WORLD_VS = `#version 300 es
layout(location=0) in vec3 a_p; layout(location=1) in vec2 a_uv; layout(location=2) in vec4 a_c;
uniform mat4 u_vp, u_model; uniform float u_time, u_wind;
out vec3 vW; out vec2 vUV; out vec3 vC; flat out int vM;
void main() {
  vec4 w = u_model * vec4(a_p, 1.0); int m = int(a_c.w + 0.5);
  if (m == 9) { float k = max(0.0, w.y - a_uv.y); w.x += sin(u_time * 1.9 + w.x * 0.21 + w.z * 0.17) * k * (0.05 + u_wind * 0.18); w.z += cos(u_time * 1.5 + w.x * 0.13) * k * (0.03 + u_wind * 0.1); }
  vW = w.xyz; vUV = a_uv; vC = a_c.rgb; vM = m; gl_Position = u_vp * w;
}`;
  const WORLD_FS = `#version 300 es
precision highp float;
in vec3 vW; in vec2 vUV; in vec3 vC; flat in int vM; out vec4 o;
${NOISE}
${LIGHT}
void main() {
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(n, u_eye - vW) < 0.0) n = -n;
  vec3 c = vC; int m = vM;
  if (m >= 1 && m <= 5 && abs(n.y) < 0.5) {   // a facade: storeys of 3.2 m, a window every 3.3 m
    float u = vUV.x, v = vUV.y, fl = floor(v / 3.2), fy = fract(v / 3.2), cx = floor(u / 3.3), fx = fract(u / 3.3);
    float sd = h21(vec2(cx, fl) + floor(c.rg * 64.0 + 0.5));   // (the colour rounded: interpolation noise would change the window type from pixel to pixel)
    if (m == 2) c *= 0.88 + 0.12 * step(0.1, fract(v * 4.0)) * step(0.05, fract(u * 2.0 + 0.5 * floor(v * 4.0)));
    if (m == 5) { c *= 0.85 + 0.15 * step(0.5, fract(u * 3.0)); c = mix(c, vec3(0.5, 0.3, 0.18), smoothstep(0.55, 0.8, vn(vec2(u * 0.6, v * 1.5)))); }
    else if (m == 3 && fl < 1.0 && v > 0.15) {   // a shop: a rolled-down metal shutter
      if (fx > 0.06 && fx < 0.94 && fy < 0.82) c = mix(vec3(0.5, 0.48, 0.44), vec3(0.52, 0.32, 0.2), vn(vec2(u * 1.7, v * 0.6))) * (0.86 + 0.14 * step(0.5, fract(v * 7.0)));
    } else if (fx > 0.27 && fx < 0.73 && fy > 0.3 && fy < 0.8 && v > 0.8) {
      float k = (m == 4) ? 0.15 : 0.0;
      c = sd < 0.45 + k ? vec3(0.06, 0.06, 0.07) : sd < 0.7 ? vec3(0.17, 0.19, 0.21) : sd < 0.88 ? vec3(0.38, 0.27, 0.17) : c * 0.72;
    }
    c *= 0.74 + 0.26 * smoothstep(0.0, 1.6, v);
    c *= 0.86 + 0.14 * vn(vec2(u * 1.1, v * 0.12));
  } else if (m == 6) { c *= 0.82 + 0.18 * vn(vW.xz * 0.45); }
  else if (m == 7) { c *= 0.75 + 0.25 * h21(floor(vW.xz * 1.5)); }
  else if (m == 10) { c *= 0.8 + 0.2 * step(0.35, fract(vW.y * 1.4)); }
  else if (m == 11 && abs(n.y) < 0.6) { c *= 0.35 + 0.65 * step(0.5, fract(vW.y * 2.0 + 0.2)); }
  c = mix(c, vec3(0.74, 0.62, 0.46), 0.28 * max(n.y, 0.0));   // dust settles on every top
  o = vec4(shade(c, n, vW), 1.0);
}`;
  const GROUND_VS = `#version 300 es
layout(location=0) in vec3 a_p; uniform mat4 u_vp; out vec3 vW;
void main() { vW = a_p; gl_Position = u_vp * vec4(a_p, 1.0); }`;
  const GROUND_FS = `#version 300 es
precision highp float;
in vec3 vW; out vec4 o;
uniform sampler2D u_map; uniform vec4 u_box;
${NOISE}
${LIGHT}
void main() {
  vec2 p = vec2(vW.x, -vW.z);
  vec4 t = texture(u_map, (p - u_box.xy) / u_box.zw);
  vec3 c = t.rgb;
  float a = t.a, road = smoothstep(0.495, 0.51, a), walk = smoothstep(0.375, 0.39, a) * (1.0 - road);
  float tile = step(0.06, fract(p.x * 0.8)) * step(0.06, fract(p.y * 0.8));
  c = mix(c, vec3(0.63, 0.6, 0.55) * (0.9 + 0.1 * tile), walk * 0.8);
  if (road > 0.0) {
    float cr = abs(vn(p * 1.6) - 0.5) + 0.35 * (1.0 - vn(p * 0.21));   // thin cracks, only in some stretches
    c *= mix(1.0, 0.9 + 0.2 * vn(p * 0.3), road); c = mix(c, c * 0.62, road * (1.0 - smoothstep(0.0, 0.012, cr - 0.3)) * step(0.3, cr));
    c = mix(c, c * 0.8 + 0.06, road * smoothstep(0.62, 0.7, vn(p * 0.09 + 3.0)));   // patches
  }
  float curb = smoothstep(0.47, 0.49, a) * (1.0 - smoothstep(0.5, 0.515, a)); c = mix(c, vec3(0.72, 0.7, 0.64), curb * 0.7);
  float sand = smoothstep(0.5, 0.82, vn(p * 0.035) * 0.65 + vn(p * 0.27) * 0.35); c = mix(c, vec3(0.77, 0.65, 0.48), sand * 0.55);
  if (vW.y < -0.3) {   // the dry river bed: mud cracked in plates
    vec2 q = p * 0.55, i = floor(q), f = fract(q); float d1 = 8.0, d2 = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), r = vec2(h21(i + g), h21(i + g + 7.3)); float d = length(g + r - f); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    vec3 mud = vec3(0.52, 0.42, 0.32) * (0.9 + 0.2 * h21(i));
    mud = mix(mud * 0.45, mud, smoothstep(0.02, 0.07, d2 - d1));
    c = mix(c, mud, smoothstep(-0.3, -1.6, vW.y));
  }
  c *= 0.94 + 0.12 * (vn(p * 1.3) - 0.5);
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); if (n.y < 0.0) n = -n;
  o = vec4(shade(c, n, vW), 1.0);
}`;
  const SKY_VS = `#version 300 es
uniform vec3 u_fw, u_rt, u_up; uniform vec2 u_tan; out vec3 vD;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0; vD = u_fw + p.x * u_tan.x * u_rt + p.y * u_tan.y * u_up; gl_Position = vec4(p, 0.9999, 1.0); }`;
  const SKY_FS = `#version 300 es
precision highp float;
in vec3 vD; out vec4 o; uniform vec3 u_sunD, u_sunC, u_fogC, u_zenC; uniform float u_storm, u_time;
${NOISE}
void main() {
  vec3 d = normalize(vD); float y = d.y;
  vec3 c = mix(u_fogC, u_zenC, smoothstep(0.0, 0.55, y));
  float s = max(dot(d, u_sunD), 0.0);
  c += u_sunC * (pow(s, 900.0) * 2.5 * (1.0 - u_storm) + pow(s, 10.0) * 0.35 * (1.0 - 0.6 * u_storm));
  float band = vn(vec2(atan(d.z, d.x) * 6.0 + u_time * 0.02, y * 18.0)) * smoothstep(0.35, 0.0, abs(y - 0.05));
  c = mix(c, u_fogC * 1.08, band * 0.3);
  if (y < 0.0) c = u_fogC;
  o = vec4(c, 1.0);
}`;
  const DUST_VS = `#version 300 es
layout(location=0) in vec4 a_p; uniform mat4 u_vp; uniform vec3 u_cam, u_off; uniform float u_size, u_box;
out float vA;
void main() {
  vec3 p = mod(a_p.xyz * u_box + u_off - u_cam + u_box * 0.5, u_box) - u_box * 0.5 + u_cam;
  vec4 c = u_vp * vec4(p, 1.0); gl_Position = c;
  float d = length(p - u_cam); vA = smoothstep(u_box * 0.5, u_box * 0.2, d) * smoothstep(0.3, 2.0, d) * (0.5 + 0.5 * a_p.w);
  gl_PointSize = clamp(u_size * (0.6 + a_p.w) / c.w, 1.0, 40.0);
}`;
  const DUST_FS = `#version 300 es
precision mediump float; in float vA; out vec4 o; uniform vec3 u_col; uniform float u_alpha;
void main() { vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.1, length(q)) * vA * u_alpha; o = vec4(u_col * a, a); }`;

  /* ═══════════════ the game ═══════════════ */
  const GAME = {
    id: 'polvareda', solo: true, title: 'Polvareda', tag: tr('Exploración · 3D', 'Exploration · 3D'),
    desc: tr('Santiago del Estero después de la Seca: recorré la ciudad y encontrá sus lugares.', 'Santiago del Estero after the Drought: walk the city and find its places.'),
    how: tr('Santiago del Estero, años después de la Seca. Recorré la ciudad real (calles de OpenStreetMap) y encontrá sus lugares: en cada uno, la radio dice algo.\n• Celular: palanca a la izquierda para caminar · arrastrá a la derecha para mirar · botón » para correr · ◎ para el mapa.\n• Compu: W A S D caminar · mouse (arrastrando) mirar · Shift correr · M mapa · Esc pausa.\n• Cuando se viene una polvareda, el horizonte se pone naranja y no se ve nada: esperá a que pase.\n• Lo que descubrís queda guardado en este navegador.',
      'Santiago del Estero, years after the Drought. Walk the real city (streets from OpenStreetMap) and find its places: at each one, the radio says something.\n• Phone: stick on the left to walk · drag on the right to look · » to run · ◎ for the map.\n• Computer: W A S D walk · mouse (dragging) look · Shift run · M map · Esc pause.\n• When a dust storm comes, the horizon turns orange and you can’t see a thing: wait for it to pass.\n• What you discover is saved in this browser.'),
    get brief() { return tr('Recorré Santiago del Estero después de la Seca y encontrá sus lugares.', 'Walk Santiago del Estero after the Drought and find its places.'); },
    better: null,
    start: ctx => run(ctx),
  };
  J.GAMES.push(GAME);
  if (J.route && /^#polvareda/.test(location.hash)) J.route();

  let mapPromise = null;
  const loadMap = () => (mapPromise = mapPromise || fetch(MAP_URL).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }));

  function run(ctx) {
    const stage = ctx.stage;
    stage.classList.add('nc-stage');
    const wrap = el('div', 'nc-wrap pv-wrap'), cv = el('canvas', 'nc-cv pv-cv');
    wrap.append(cv); stage.append(wrap);
    const touch = /[?&]nctouch=1/.test(location.search) || (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches);
    if (touch) wrap.classList.add('touch');
    const gl = cv.getContext('webgl2', { antialias: !touch, alpha: false, depth: true, powerPreference: 'high-performance' });
    const loading = el('div', 'pv-load', tr('Levantando la ciudad…', 'Raising the city…')); wrap.append(loading);
    if (!gl) { loading.textContent = tr('Este navegador no tiene WebGL 2: Polvareda no puede correr acá.', 'This browser has no WebGL 2: Polvareda can’t run here.'); return () => stage.classList.remove('nc-stage'); }
    let alive = true, raf = 0, W = null;
    const cleanups = [];
    const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); cleanups.push(() => t.removeEventListener(ev, fn, o)); };

    /* ── save ── */
    let save = { seen: [] }; try { save = Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { /* none yet */ }
    const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ } };

    /* ── GL ── */
    function prog(vs, fs) {
      const p = gl.createProgram();
      [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, src]) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('Polvareda shader:', gl.getShaderInfoLog(s)); gl.attachShader(p, s); });
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.warn('Polvareda link:', gl.getProgramInfoLog(p));
      const L = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); L[u.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, u.name); }
      return { p, L };
    }
    const P = { world: prog(WORLD_VS, WORLD_FS), ground: prog(GROUND_VS, GROUND_FS), sky: prog(SKY_VS, SKY_FS), dust: prog(DUST_VS, DUST_FS) };
    const emptyVao = gl.createVertexArray();
    function upload(m) {   // a world mesh → VAO
      const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 36, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 20);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.i), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, vb, ib, n: m.i.length };
    }
    function uploadGround(g) {
      const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.v), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(g.i), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, vb, ib, n: g.i.length };
    }
    const free = o => { if (!o) return; gl.deleteVertexArray(o.vao); gl.deleteBuffer(o.vb); gl.deleteBuffer(o.ib); };
    let mapTex = null;
    function makeMapTexture() {   // the ground colours, every 4 m; alpha = the road field
      const { GW, GH, cls, road, roadIx, D, solid, SW } = W, px = new Uint8Array(GW * GH * 4);
      // soft contact shade around the buildings (how much of each 4 m cell is built)
      const occ = new Float32Array(GW * GH);
      for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { let s = 0; for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) { const k = (j * 4 + b) * SW + i * 4 + a; s += solid[k >> 3] >> (k & 7) & 1; } occ[j * GW + i] = s / 16; }
      for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
        const q = j * GW + i; let c = CLS_RGB[cls[q]];
        if (road[q] > 120) { const r = D.roads[roadIx[q]]; c = ROAD_RGB[r ? Math.min(5, r[0]) : 2]; }
        let o = 0, nn = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < GW && jj < GH) { o += occ[jj * GW + ii]; nn++; } }
        const k = 1 - 0.5 * Math.min(1, o / nn * 1.6), v = 0.98 + 0.04 * hash2(i, j);
        px[q * 4] = clamp(c[0] * k * v * 255, 0, 255); px[q * 4 + 1] = clamp(c[1] * k * v * 255, 0, 255); px[q * 4 + 2] = clamp(c[2] * k * v * 255, 0, 255); px[q * 4 + 3] = road[q];
      }
      mapTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, mapTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, GW, GH, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    // the walker: a low-poly survivor with a hat, a scarf over the mouth and a backpack
    const BODY = {};
    function makeBody() {
      const part = (fn) => { const m = MB(); fn(m); return upload(m); };
      const jacket = [0.42, 0.4, 0.3], trousers = [0.3, 0.28, 0.26], skin = [0.72, 0.55, 0.42], scarf = [0.62, 0.24, 0.18], hat = [0.6, 0.5, 0.34], bag = [0.36, 0.3, 0.22], boot = [0.22, 0.18, 0.15];
      BODY.leg = part(m => { boxAt(m, 0, 0, 0, 0.16, 0.18, -0.82, 0, trousers); boxAt(m, 0, 0.04, 0, 0.17, 0.26, -0.9, -0.74, boot); });
      BODY.arm = part(m => { boxAt(m, 0, 0, 0, 0.12, 0.13, -0.62, 0, jacket); boxAt(m, 0, 0, 0, 0.1, 0.11, -0.72, -0.62, skin); });
      BODY.torso = part(m => {
        boxAt(m, 0, 0, 0, 0.44, 0.26, 0.85, 1.45, jacket);
        boxAt(m, 0, -0.21, 0, 0.34, 0.18, 0.92, 1.4, bag);
        boxAt(m, 0, 0, 0, 0.22, 0.22, 1.45, 1.72, skin);
        boxAt(m, 0, 0.005, 0, 0.25, 0.25, 1.45, 1.58, scarf);
        boxAt(m, 0, 0, 0, 0.56, 0.56, 1.72, 1.76, hat);
        boxAt(m, 0, 0, 0, 0.27, 0.27, 1.76, 1.9, hat);
      });
    }
    // dust particles
    const NDUST = touch ? 500 : 900, dustData = new Float32Array(NDUST * 4);
    for (let k = 0; k < NDUST; k++) { dustData[k * 4] = Math.random(); dustData[k * 4 + 1] = Math.random() * 0.35; dustData[k * 4 + 2] = Math.random(); dustData[k * 4 + 3] = Math.random(); }
    const dustVao = gl.createVertexArray(), dustBuf = gl.createBuffer();
    gl.bindVertexArray(dustVao); gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf); gl.bufferData(gl.ARRAY_BUFFER, dustData, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); gl.bindVertexArray(null);

    /* ── HUD ── */
    const hud = el('div', 'nc-hud pv-hud');
    const compass = el('canvas', 'pv-compass'), street = el('div', 'pv-street'), place = el('div', 'pv-place'), radio = el('div', 'pv-radio'), warn = el('div', 'pv-warn'), credit = el('div', 'pv-credit', '© OpenStreetMap');
    const counter = el('div', 'pv-count'), tools = el('div', 'pv-tools'), mapBtn = el('button', 'pv-tb', '◎'), soundBtn = el('button', 'pv-tb', '🔊'), fsBtn = el('button', 'pv-tb', '⛶'), pauseBtn = el('button', 'pv-tb', 'II');
    mapBtn.title = tr('Mapa (M)', 'Map (M)'); soundBtn.title = tr('Sonido', 'Sound'); fsBtn.title = tr('Pantalla completa', 'Full screen'); pauseBtn.title = tr('Pausa (Esc)', 'Pause (Esc)');
    tools.append(mapBtn, soundBtn, fsBtn, pauseBtn);
    hud.append(compass, street, place, radio, warn, credit, counter, tools); wrap.append(hud);
    const mapEl = el('div', 'pv-map'), mapCv = el('canvas'), mapClose = el('button', 'pv-tb pv-mapx', '✕'); mapEl.append(mapCv, mapClose); mapEl.hidden = true; wrap.append(mapEl);
    const pauseEl = el('div', 'pv-pause'); pauseEl.hidden = true; wrap.append(pauseEl);
    const intro = el('div', 'pv-intro'); intro.hidden = true; wrap.append(intro);
    // touch controls
    const stickEl = el('div', 'nc-stick'), knob = el('i'), runBtn = el('button', 'pv-run', '»');
    if (touch) { stickEl.append(knob); wrap.append(stickEl, runBtn); }

    /* ── state ── */
    const pl = { x: 0, y: 0, h: 0, yaw: 0, camYaw: 0, pitch: 0.2, dist: 5.6, walk: 0, speed: 0, running: false, stepT: 0 };
    const S = { t: 0, storm: 0, stormPhase: 'calm', stormT: 150 + Math.random() * 90, paused: false, map: false, radioT: 0, placeT: 0, near: null };
    const K = {}; let stick = null, look = null, drag = null, runHeld = false;
    const chunksGL = new Map();

    /* ── audio: wind, cicadas, steps ── */
    let A = null, muted = false; try { muted = localStorage.getItem('pudrus_polvareda_mute') === '1'; } catch (e) { /* ignore */ }
    function audioStart() {
      if (A || muted) return;
      try {
        const ac = new (window.AudioContext || window.webkitAudioContext)(), master = ac.createGain(); master.gain.value = 0.7; master.connect(ac.destination);
        const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0); let b = 0;
        for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 3; }
        const noise = ac.createBufferSource(); noise.buffer = buf; noise.loop = true;
        const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 0.6;
        const wind = ac.createGain(); wind.gain.value = 0.2; noise.connect(bp); bp.connect(wind); wind.connect(master); noise.start();
        const cic = ac.createOscillator(); cic.type = 'sawtooth'; cic.frequency.value = 4300;
        const cbp = ac.createBiquadFilter(); cbp.type = 'bandpass'; cbp.frequency.value = 4500; cbp.Q.value = 8;
        const am = ac.createGain(); am.gain.value = 0; const lfo = ac.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 31; const lg = ac.createGain(); lg.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain);
        const cg = ac.createGain(); cg.gain.value = 0; cic.connect(cbp); cbp.connect(am); am.connect(cg); cg.connect(master); cic.start(); lfo.start();
        const stepBuf = ac.createBuffer(1, ac.sampleRate * 0.08, ac.sampleRate), sd = stepBuf.getChannelData(0); for (let i = 0; i < sd.length; i++) sd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / sd.length, 3);
        A = { ac, master, bp, wind, cg, stepBuf };
      } catch (e) { A = null; }
    }
    function step() {
      if (!A) return; const s = A.ac.createBufferSource(), f = A.ac.createBiquadFilter(), g = A.ac.createGain();
      s.buffer = A.stepBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = 0.25; s.connect(f); f.connect(g); g.connect(A.master); s.start();
    }
    function audioTick() {
      if (!A) return; const t = A.ac.currentTime, w = 0.12 + S.storm * 0.55 + Math.sin(S.t * 0.37) * 0.04 + Math.sin(S.t * 1.3) * 0.03;
      A.wind.gain.setTargetAtTime(w, t, 0.3); A.bp.frequency.setTargetAtTime(380 + S.storm * 500 + Math.sin(S.t * 0.7) * 120, t, 0.3);
      const c = (1 - S.storm) * (0.5 + 0.5 * Math.sin(S.t * 0.21)) * (Math.sin(S.t * 0.9) > -0.2 ? 0.05 : 0.0);
      A.cg.gain.setTargetAtTime(c, t, 0.6);
    }
    function setMute(v) { muted = v; try { localStorage.setItem('pudrus_polvareda_mute', v ? '1' : '0'); } catch (e) { /* ignore */ } soundBtn.textContent = v ? '🔇' : '🔊'; if (A) A.master.gain.value = v ? 0 : 0.7; else if (!v) audioStart(); }
    soundBtn.textContent = muted ? '🔇' : '🔊';

    /* ── the map overlay (drawn once) ── */
    let mapImg = null;
    function drawMapImage() {
      const D = W.D, w = 900, h = Math.round(w * W.SH / W.SW), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      const sx = w / W.SW, X = x => (x - W.X0) * sx, Y = y => h - (y - W.Y0) * sx;
      g.fillStyle = '#c9b48f'; g.fillRect(0, 0, w, h);
      const poly = (f, o) => { g.beginPath(); for (let i = o; i < f.length; i += 2) (i === o ? g.moveTo : g.lineTo).call(g, X(f[i]), Y(f[i + 1])); g.closePath(); g.fill(); };
      const AC = ['', '#9da56a', '#7c8752', '#91a35f', '#b9a67f', '#a39a88', '#9a8b78', '#d9c79c', '#a8a196', '#bba98a', '#c7baa0'];
      for (const a of D.areas) { g.fillStyle = AC[a[0]] || '#bbb'; poly(a, 2); }
      g.fillStyle = '#8c7358'; for (const wt of D.water) poly(wt, 1);
      g.strokeStyle = '#8c7358'; g.lineCap = 'round'; for (const r of D.rivers) { if (r[0] > 1) continue; g.lineWidth = Math.max(1, r[1] * sx); g.beginPath(); for (let i = 3; i < r.length; i += 2) (i === 3 ? g.moveTo : g.lineTo).call(g, X(r[i]), Y(r[i + 1])); g.stroke(); }
      for (const r of D.roads) { if (r[0] > 4) continue; g.strokeStyle = r[0] <= 1 ? '#5d5249' : '#776a5e'; g.lineWidth = Math.max(0.6, r[1] * sx * 1.3); g.beginPath(); for (let i = 4; i < r.length; i += 2) (i === 4 ? g.moveTo : g.lineTo).call(g, X(r[i]), Y(r[i + 1])); g.stroke(); }
      g.fillStyle = '#6d4f3e'; for (const b of D.buildings) poly(b, 3);
      mapImg = { c, w, h, X, Y };
    }
    function drawMap() {
      if (!mapImg) drawMapImage();
      const r = mapEl.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), cw = Math.max(100, r.width), chh = Math.max(100, r.height);
      mapCv.width = cw * dpr; mapCv.height = chh * dpr; mapCv.style.width = cw + 'px'; mapCv.style.height = chh + 'px';
      const g = mapCv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const k = Math.min(cw / mapImg.w, chh / mapImg.h) * 1.0, ox = (cw - mapImg.w * k) / 2, oy = (chh - mapImg.h * k) / 2;
      g.fillStyle = '#1b1410'; g.fillRect(0, 0, cw, chh); g.drawImage(mapImg.c, ox, oy, mapImg.w * k, mapImg.h * k);
      const at = (x, y) => [ox + mapImg.X(x) * k, oy + mapImg.Y(y) * k];
      g.font = '600 12px "IBM Plex Mono", monospace'; g.textBaseline = 'middle';
      for (const key in W.D.landmarks) {
        const L = W.D.landmarks[key], [x, y] = at(L.at[0], L.at[1]), seen = save.seen.includes(key);
        g.fillStyle = seen ? '#ffd23f' : 'rgba(255,255,255,0.75)'; g.strokeStyle = '#000'; g.lineWidth = 3;
        g.beginPath(); g.arc(x, y, seen ? 5 : 4, 0, Math.PI * 2); g.fill();
        const label = seen ? L.name : '?'; g.strokeText(label, x + 8, y); g.fillText(label, x + 8, y);
      }
      const [px, py] = at(pl.x, pl.y); g.save(); g.translate(px, py); g.rotate(pl.yaw);
      g.fillStyle = '#ff3355'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke(); g.restore();
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, chh - 20, cw, 20); g.fillStyle = '#d8c8aa'; g.font = '11px "IBM Plex Mono", monospace';
      g.fillText(tr('Mapa: © colaboradores de OpenStreetMap (ODbL)', 'Map: © OpenStreetMap contributors (ODbL)'), 8, chh - 10);
    }
    function toggleMap(v) { S.map = v === undefined ? !S.map : v; mapEl.hidden = !S.map; if (S.map) drawMap(); }

    /* ── compass ── */
    function drawCompass() {
      const dpr = Math.min(2, devicePixelRatio || 1), w = compass.clientWidth || 320, h = compass.clientHeight || 34;
      if (compass.width !== w * dpr) { compass.width = w * dpr; compass.height = h * dpr; }
      const g = compass.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      const span = Math.PI * 0.9, X = a => { let d = a - pl.camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); return Math.abs(d) > span / 2 ? null : w / 2 + d / span * w; };
      g.font = '700 12px "IBM Plex Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const card = tr(['N', 'E', 'S', 'O'], ['N', 'E', 'S', 'W']);
      for (let k = 0; k < 16; k++) { const x = X(k / 16 * Math.PI * 2); if (x === null) continue; if (k % 4 === 0) { g.fillStyle = k === 0 ? '#ff6a4d' : '#f2e6cf'; g.fillText(card[k / 4], x, h / 2 + 5); } else { g.fillStyle = 'rgba(242,230,207,0.5)'; g.fillRect(x - 0.5, h / 2 + (k % 2 ? 4 : 1), 1, k % 2 ? 6 : 10); } }
      let best = null, bd = 1e9;
      for (const key in W.D.landmarks) {
        const L = W.D.landmarks[key], dx = L.at[0] - pl.x, dy = L.at[1] - pl.y, a = Math.atan2(dx, dy), x = X(a); if (x === null) continue;
        const seen = save.seen.includes(key); g.fillStyle = seen ? '#ffd23f' : '#ffffff';
        g.beginPath(); g.moveTo(x, 4); g.lineTo(x + 4, 9); g.lineTo(x, 14); g.lineTo(x - 4, 9); g.closePath(); g.fill();
        const off = Math.abs(x - w / 2); if (off < bd) { bd = off; best = { key, L, d: Math.hypot(dx, dy), seen }; }
      }
      if (best && bd < 40) { g.font = '600 10px "IBM Plex Mono", monospace'; g.fillStyle = best.seen ? '#ffd23f' : '#fff'; g.fillText((best.seen ? best.L.name : '?') + ' · ' + (best.d > 1000 ? (best.d / 1000).toFixed(1) + ' km' : Math.round(best.d) + ' m'), w / 2, h - 3); }
      g.fillStyle = '#ff6a4d'; g.fillRect(w / 2 - 1, 0, 2, 4);
    }

    /* ── chunks ── */
    function want() {   // the chunks around you, nearest first; build one (or two) per frame
      const R = 340, out = [];
      const ci = Math.floor((pl.x - W.X0) / W.CH), cj = Math.floor((pl.y - W.Y0) / W.CH), n = Math.ceil(R / W.CH) + 1;
      for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
        if (i < 0 || j < 0 || i >= W.NCX || j >= W.NCY) continue;
        const cx = W.X0 + (i + 0.5) * W.CH, cy = W.Y0 + (j + 0.5) * W.CH, d = Math.hypot(cx - pl.x, cy - pl.y);
        if (d < R + W.CH * 0.71) out.push({ k: j * W.NCX + i, d });
      }
      return out.sort((a, b) => a.d - b.d);
    }
    function updateChunks(budget) {
      const list = want(), keep = new Set(list.map(o => o.k)); let built = 0;
      for (const o of list) { if (chunksGL.has(o.k)) continue; if (built >= budget) break; const c = buildChunk(W, o.k); chunksGL.set(o.k, { w: upload(c.m), g: uploadGround(c.g), cx: c.cx, cy: c.cy }); built++; }
      for (const [k, c] of chunksGL) if (!keep.has(k)) { const d = Math.hypot(c.cx - pl.x, c.cy - pl.y); if (d > 600) { free(c.w); free(c.g); chunksGL.delete(k); } }
      return built;
    }

    /* ── moving ── */
    function collide(o, r) {
      for (let it = 0; it < 2; it++) {
        const ci = Math.floor(o.x - W.X0), cj = Math.floor(o.y - W.Y0);
        for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
          const x0 = W.X0 + i, y0 = W.Y0 + j; if (!W.isSolid(x0 + 0.5, y0 + 0.5)) continue;
          const nx = clamp(o.x, x0, x0 + 1), ny = clamp(o.y, y0, y0 + 1), dx = o.x - nx, dy = o.y - ny, d2 = dx * dx + dy * dy;
          if (d2 < r * r) { if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (r - d) / d; o.x += dx * k; o.y += dy * k; } else { o.x += (o.x - (x0 + 0.5)) > 0 ? r : -r; } }
        }
      }
    }
    function spawn() {
      let x = save.x, y = save.y;
      if (typeof x !== 'number' || W.isSolid(x, y)) { x = W.D.landmarks.plaza.at[0] - 30; y = W.D.landmarks.plaza.at[1] - 26; }
      for (let r = 0; r < 60 && W.isSolid(x, y); r++) { x += 1.3; y += 0.7; }
      pl.x = x; pl.y = y; pl.h = W.heightAt(x, y);
      const L = W.D.landmarks.catedral.at; pl.camYaw = pl.yaw = Math.atan2(L[0] - x, L[1] - y);
    }

    /* ── input ── */
    on(window, 'keydown', e => {
      if (!alive) return; const k = e.key.toLowerCase(); K[k] = true;
      if (k === 'escape') {   // map open → close it · playing → pause · paused → let DRUS take you back (a second Esc leaves)
        if (S.map) { toggleMap(false); e.preventDefault(); e.stopImmediatePropagation(); }
        else if (!S.paused && intro.hidden) { setPause(true); e.preventDefault(); e.stopImmediatePropagation(); }
        return;
      }
      if (k === 'm' && !e.repeat) toggleMap();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      audioStart();
    }, true);
    on(window, 'keyup', e => { K[e.key.toLowerCase()] = false; });
    on(window, 'blur', () => { for (const k in K) K[k] = false; });
    on(cv, 'pointerdown', e => {
      audioStart(); if (S.paused || S.map) return;
      const r = wrap.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (touch && x < r.width * 0.45 && !stick) { stick = { id: e.pointerId, x0: x, y0: y, x: 0, y: 0 }; stickEl.style.left = x + 'px'; stickEl.style.top = y + 'px'; stickEl.classList.add('on'); knob.style.transform = ''; }
      else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { cv.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    });
    on(cv, 'pointermove', e => {
      if (stick && e.pointerId === stick.id) {
        const r = wrap.getBoundingClientRect(); let dx = e.clientX - r.left - stick.x0, dy = e.clientY - r.top - stick.y0; const d = Math.hypot(dx, dy), max = 46;
        if (d > max) { dx *= max / d; dy *= max / d; } stick.x = dx / max; stick.y = dy / max; knob.style.transform = `translate(${dx}px, ${dy}px)`;
      } else if (look && e.pointerId === look.id) {
        const k = touch ? 0.0065 : 0.0045; pl.camYaw += (e.clientX - look.x) * k; pl.pitch = clamp(pl.pitch + (e.clientY - look.y) * k * 0.8, -0.15, 1.2); look.x = e.clientX; look.y = e.clientY;
      }
    });
    const up = e => { if (stick && e.pointerId === stick.id) { stick = null; stickEl.classList.remove('on'); } if (look && e.pointerId === look.id) look = null; };
    on(cv, 'pointerup', up); on(cv, 'pointercancel', up);
    on(cv, 'wheel', e => { e.preventDefault(); pl.dist = clamp(pl.dist * (1 + Math.sign(e.deltaY) * 0.1), 2.5, 14); }, { passive: false });
    on(runBtn, 'pointerdown', e => { e.preventDefault(); runHeld = !runHeld; runBtn.classList.toggle('on', runHeld); });
    on(radio, 'click', () => { radio.classList.remove('on'); S.radioT = 0; });
    on(mapBtn, 'click', () => toggleMap()); on(mapClose, 'click', () => toggleMap(false));
    on(soundBtn, 'click', () => setMute(!muted));
    on(pauseBtn, 'click', () => setPause(!S.paused));
    on(fsBtn, 'click', () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => {}); });
    function setPause(v) {
      S.paused = v; pauseEl.hidden = !v; pauseEl.innerHTML = '';
      if (!v) return;
      const box = el('div', 'pv-pbox'); box.append(el('b', null, tr('Pausa', 'Paused')), el('p', null, tr(`Lugares encontrados: ${save.seen.length} de ${Object.keys(W.D.landmarks).length}`, `Places found: ${save.seen.length} of ${Object.keys(W.D.landmarks).length}`)));
      const go = el('button', 'jg-btn primary', tr('Seguir', 'Resume')), quit = el('button', 'jg-btn', tr('Salir', 'Leave')), home = el('button', 'jg-btn', tr('Volver a la plaza', 'Back to the plaza')), reset = el('button', 'jg-btn', tr('Empezar de cero', 'Start over'));
      go.onclick = () => setPause(false); quit.onclick = () => { location.hash = ''; };
      home.onclick = () => { save.x = undefined; spawn(); setPause(false); };
      reset.onclick = () => { if (!confirm(tr('¿Borrar los lugares encontrados?', 'Forget the places you found?'))) return; save = { seen: [] }; persist(); spawn(); updateCount(); setPause(false); };
      box.append(go, home, reset, quit); pauseEl.append(box);
    }
    function updateCount() { const n = Object.keys(W.D.landmarks).length; counter.textContent = tr(`Lugares ${save.seen.length}/${n}`, `Places ${save.seen.length}/${n}`); }

    /* ── the frame ── */
    let last = performance.now(), saveT = 0, fpsAcc = 0, fpsN = 0, scale = 1, nearName = '';
    const SUN = (() => { const el2 = 0.3, az = -1.15; return [Math.sin(az) * Math.cos(el2), Math.sin(el2), -Math.cos(az) * Math.cos(el2)]; })();
    function frame(now) {
      if (!alive) return; raf = requestAnimationFrame(frame);
      let dt = Math.min(0.05, (now - last) / 1000); last = now;
      fpsAcc += dt; fpsN++;
      if (fpsAcc > 2) { const fps = fpsN / fpsAcc; if (fps < 32 && scale > 0.6) scale -= 0.1; else if (fps > 55 && scale < 1) scale = Math.min(1, scale + 0.05); fpsAcc = 0; fpsN = 0; }
      if (S.paused) dt = 0;
      S.t += dt;
      // the dust storm cycle
      S.stormT -= dt;
      if (S.stormT <= 0) {
        if (S.stormPhase === 'calm') { S.stormPhase = 'coming'; S.stormT = 22; warn.textContent = tr('Se viene una polvareda…', 'A dust storm is coming…'); warn.classList.add('on'); }
        else if (S.stormPhase === 'coming') { S.stormPhase = 'storm'; S.stormT = 40 + Math.random() * 30; warn.classList.remove('on'); }
        else if (S.stormPhase === 'storm') { S.stormPhase = 'going'; S.stormT = 25; }
        else { S.stormPhase = 'calm'; S.stormT = 160 + Math.random() * 140; }
      }
      const target = S.stormPhase === 'coming' ? 0.35 : S.stormPhase === 'storm' ? 1 : S.stormPhase === 'going' ? 0.15 : 0;
      S.storm += (target - S.storm) * Math.min(1, dt * 0.25);
      // walking
      let fx = 0, fy = 0;
      if (K.w || K.arrowup) fy += 1; if (K.s || K.arrowdown) fy -= 1; if (K.d || K.arrowright) fx += 1; if (K.a || K.arrowleft) fx -= 1;
      if (stick) { fx += stick.x; fy -= stick.y; }
      if (K.q) pl.camYaw -= dt * 1.8; if (K.e) pl.camYaw += dt * 1.8;
      const mag = Math.min(1, Math.hypot(fx, fy)), running = (K.shift || runHeld) && mag > 0.2;
      const spd = mag * (running ? 7.2 : 3.6) * (1 - S.storm * 0.35);
      if (mag > 0.05 && dt > 0) {
        const cy = Math.cos(pl.camYaw), sy = Math.sin(pl.camYaw), dx = (fx * cy + fy * sy) / Math.max(1, Math.hypot(fx, fy)), dy = (fy * cy - fx * sy) / Math.max(1, Math.hypot(fx, fy));
        const o = { x: pl.x + dx * spd * dt, y: pl.y + dy * spd * dt }; collide(o, 0.35);
        if (o.x > W.X0 + 5 && o.x < W.X1 - 5 && o.y > W.Y0 + 5 && o.y < W.Y1 - 5) { pl.x = o.x; pl.y = o.y; }
        const want = Math.atan2(dx, dy); let d = want - pl.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); pl.yaw += d * Math.min(1, dt * 10);
        if (!look && touch) { let dc = pl.yaw - pl.camYaw; dc = Math.atan2(Math.sin(dc), Math.cos(dc)); pl.camYaw += dc * Math.min(1, dt * 0.9 * mag); }
        pl.walk += spd * dt * 1.25; pl.stepT += spd * dt;
        if (pl.stepT > (running ? 1.6 : 1.1)) { pl.stepT = 0; step(); }
      }
      pl.speed += (spd - pl.speed) * Math.min(1, dt * 8);
      const gh = W.heightAt(pl.x, pl.y); pl.h += (gh - pl.h) * Math.min(1, dt * 12);
      // places
      let near = null;
      for (const key in W.D.landmarks) { const L = W.D.landmarks[key], r = (PLACES[key] || { r: 60 }).r; if (Math.hypot(L.at[0] - pl.x, L.at[1] - pl.y) < r) near = key; }
      if (near && near !== S.near) {
        const L = W.D.landmarks[near], first = !save.seen.includes(near);
        place.innerHTML = ''; place.append(el('b', null, L.name), el('small', null, first ? tr('Lugar nuevo', 'New place') : tr('Ya estuviste acá', 'You’ve been here')));
        place.classList.add('on'); S.placeT = 4;
        if (first) { save.seen.push(near); persist(); updateCount(); const p = PLACES[near]; if (p) { radio.innerHTML = ''; radio.append(el('span', 'pv-rtag', '📻 ' + tr('Radio', 'Radio')), el('p', null, tr(p.es, p.en))); radio.classList.add('on'); S.radioT = 14; } }
      }
      S.near = near;
      if (S.placeT > 0 && (S.placeT -= dt) <= 0) place.classList.remove('on');
      if (S.radioT > 0 && (S.radioT -= dt) <= 0) radio.classList.remove('on');
      // the street (or park) you are on
      const q = W.cell(pl.x, pl.y); let nm = '';
      if (q >= 0 && pl.h < -2.5) nm = tr('Cauce del Río Dulce', 'Bed of the Río Dulce');
      else if (q >= 0) { if (W.areaIx[q] !== 65535) nm = W.D.names[W.D.areas[W.areaIx[q]][1]] || ''; if (!nm && W.road[q] > 70 && W.roadIx[q] !== 65535) nm = W.D.names[W.D.roads[W.roadIx[q]][3]] || ''; }
      if (nm && nm !== nearName) { nearName = nm; street.textContent = nm; }
      saveT += dt; if (saveT > 4) { saveT = 0; save.x = Math.round(pl.x); save.y = Math.round(pl.y); persist(); }
      updateChunks(chunksGL.size < 6 ? 4 : 1);
      audioTick();
      render();
      drawCompass();
      if (S.map && Math.floor(S.t * 4) !== Math.floor((S.t - dt) * 4)) drawMap();
    }

    function render() {
      const dpr = Math.min(touch ? 1.5 : 1.75, devicePixelRatio || 1) * scale, w = Math.max(2, Math.round(wrap.clientWidth * dpr)), h = Math.max(2, Math.round(wrap.clientHeight * dpr));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h);
      const asp = w / h, fov = asp < 1 ? 1.2 : 0.98;
      // the camera: behind and above, pulled in if a wall is in the way
      const T = [pl.x, pl.h + 1.55, pl.y], cp = Math.cos(pl.pitch), sp = Math.sin(pl.pitch), fwx = Math.sin(pl.camYaw) * cp, fwy = Math.cos(pl.camYaw) * cp;
      let dist = pl.dist;
      for (let t = 0.6; t < pl.dist; t += 0.35) { const x = T[0] - fwx * t, y = T[2] - fwy * t, hh = T[1] + sp * t; if (hh < 12 && W.isSolid(x, y)) { dist = Math.max(1.5, t - 0.4); break; } }
      const ex = T[0] - fwx * dist, ey = T[2] - fwy * dist, eh = Math.max(W.heightAt(ex, ey) + 0.4, T[1] + sp * dist);
      const eye = [ex, eh, -ey], tgt = [T[0], T[1], -T[2]];
      const V = M4.look(eye, tgt, [0, 1, 0]), Pm = M4.persp(fov, asp, 0.2, 900), VP = M4.mul(Pm, V);
      const st = S.storm;
      const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
      const fogC = mix3([0.86, 0.72, 0.54], [0.62, 0.43, 0.27], st), zenC = mix3([0.5, 0.56, 0.62], [0.58, 0.42, 0.28], st), sunC = mix3([1.05, 0.88, 0.66], [0.75, 0.55, 0.36], st);
      const skyC = mix3([0.45, 0.45, 0.46], [0.5, 0.38, 0.27], st), gndC = mix3([0.32, 0.26, 0.2], [0.36, 0.26, 0.18], st), fogD = 1 / (270 - st * 225);
      gl.clearColor(fogC[0], fogC[1], fogC[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      // sky
      const f3 = [tgt[0] - eye[0], tgt[1] - eye[1], tgt[2] - eye[2]], fl = Math.hypot(...f3); f3.forEach((v, i) => { f3[i] = v / fl; });
      const rt = [-f3[2], 0, f3[0]], rl = Math.hypot(...rt); rt.forEach((v, i) => { rt[i] = v / rl; });
      const upv = [rt[1] * f3[2] - rt[2] * f3[1], rt[2] * f3[0] - rt[0] * f3[2], rt[0] * f3[1] - rt[1] * f3[0]];
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
      gl.useProgram(P.sky.p); const Ls = P.sky.L;
      gl.uniform3fv(Ls.u_fw, f3); gl.uniform3fv(Ls.u_rt, rt); gl.uniform3fv(Ls.u_up, upv); gl.uniform2f(Ls.u_tan, Math.tan(fov / 2) * asp, Math.tan(fov / 2));
      gl.uniform3fv(Ls.u_sunD, SUN); gl.uniform3fv(Ls.u_sunC, sunC); gl.uniform3fv(Ls.u_fogC, fogC); gl.uniform3fv(Ls.u_zenC, zenC); gl.uniform1f(Ls.u_storm, st); gl.uniform1f(Ls.u_time, S.t);
      gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
      const common = L => { gl.uniformMatrix4fv(L.u_vp, false, VP); gl.uniform3fv(L.u_eye, eye); gl.uniform3fv(L.u_sunD, SUN); gl.uniform3fv(L.u_sunC, sunC); gl.uniform3fv(L.u_skyC, skyC); gl.uniform3fv(L.u_gndC, gndC); gl.uniform3fv(L.u_fogC, fogC); gl.uniform1f(L.u_fogD, fogD); gl.uniform1f(L.u_time, S.t); gl.uniform1f(L.u_storm, st); };
      // which chunks: near ones always, the rest only if in front
      const vis = [], fx2 = Math.sin(pl.camYaw), fy2 = Math.cos(pl.camYaw), maxD = 1 / fogD * 1.45 + 120;
      for (const c of chunksGL.values()) { const dx = c.cx - ex, dy = c.cy - ey, d = Math.hypot(dx, dy); if (d > maxD) continue; if (d > 170 && (dx * fx2 + dy * fy2) / d < -0.1) continue; vis.push(c); }
      gl.useProgram(P.ground.p); common(P.ground.L);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, mapTex); gl.uniform1i(P.ground.L.u_map, 0); gl.uniform4f(P.ground.L.u_box, W.X0, W.Y0, W.GW * W.C, W.GH * W.C);
      for (const c of vis) { gl.bindVertexArray(c.g.vao); gl.drawElements(gl.TRIANGLES, c.g.n, gl.UNSIGNED_SHORT, 0); }
      gl.useProgram(P.world.p); const Lw = P.world.L; common(Lw); gl.uniform1f(Lw.u_wind, 0.2 + st);
      gl.uniformMatrix4fv(Lw.u_model, false, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      for (const c of vis) { gl.bindVertexArray(c.w.vao); gl.drawElements(gl.TRIANGLES, c.w.n, gl.UNSIGNED_INT, 0); }
      // the walker
      const sw = Math.sin(pl.walk) * Math.min(1, pl.speed / 3) * 0.7, bob = Math.abs(Math.cos(pl.walk)) * Math.min(1, pl.speed / 3) * 0.05;
      const base = M4.trs(pl.x, pl.h + bob, -pl.y, -pl.yaw, 0);
      const draw = (mesh, mtx) => { gl.uniformMatrix4fv(Lw.u_model, false, mtx); gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_INT, 0); };
      draw(BODY.torso, base);
      draw(BODY.leg, M4.mul(base, M4.trs(0.11, 0.86, 0, 0, sw)));
      draw(BODY.leg, M4.mul(base, M4.trs(-0.11, 0.86, 0, 0, -sw)));
      draw(BODY.arm, M4.mul(base, M4.trs(0.29, 1.42, 0, 0, -sw * 0.8)));
      draw(BODY.arm, M4.mul(base, M4.trs(-0.29, 1.42, 0, 0, sw * 0.8)));
      // dust in the air
      gl.useProgram(P.dust.p); const Ld = P.dust.L, box = 46;
      gl.uniformMatrix4fv(Ld.u_vp, false, VP); gl.uniform3fv(Ld.u_cam, eye);
      const wspd = 2 + st * 14; gl.uniform3f(Ld.u_off, S.t * wspd * 0.9, Math.sin(S.t * 0.3) * 0.5, S.t * wspd * 0.4);
      gl.uniform1f(Ld.u_size, h * (0.012 + st * 0.03)); gl.uniform1f(Ld.u_box, box); gl.uniform3f(Ld.u_col, fogC[0] * 1.05, fogC[1] * 0.98, fogC[2] * 0.9); gl.uniform1f(Ld.u_alpha, 0.18 + st * 0.6);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.bindVertexArray(dustVao); gl.drawArrays(gl.POINTS, 0, NDUST);
      gl.disable(gl.BLEND); gl.depthMask(true); gl.bindVertexArray(null);
    }

    /* ── start ── */
    loadMap().then(D => {
      if (!alive) return;
      W = buildCity(D);
      makeMapTexture(); makeBody(); spawn(); updateCount();
      updateChunks(8);
      loading.remove();
      if (!save.introDone) {
        intro.hidden = false; const go = el('button', 'jg-btn primary', tr('Salir a la calle', 'Step outside'));
        intro.append(el('b', null, 'Polvareda'), el('p', null, INTRO), go);
        go.onclick = () => { intro.hidden = true; save.introDone = true; persist(); audioStart(); };
      }
      if (touch && wrap.requestFullscreen && !/nctouch/.test(location.search)) wrap.requestFullscreen({ navigationUI: 'hide' }).then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* ignore */ } }, () => {});
      last = performance.now(); raf = requestAnimationFrame(frame);
    }).catch(() => { loading.textContent = tr('No se pudo cargar el mapa. Revisá la conexión y probá de nuevo.', 'Could not load the map. Check your connection and try again.'); });

    // test hooks
    if (ctx.test) Object.defineProperties(ctx.test, Object.getOwnPropertyDescriptors({   // (defineProperties: Object.assign would freeze the getters)
      goto(x, y, yaw) { pl.x = x; pl.y = y; pl.h = W.heightAt(x, y); if (yaw !== undefined) pl.camYaw = pl.yaw = yaw; updateChunks(99); },
      to(key, back = 25, yaw) { const L = W.D.landmarks[key].at; const a = yaw === undefined ? pl.camYaw : yaw; let x = L[0] - Math.sin(a) * back, y = L[1] - Math.cos(a) * back; for (let r = 0; r < 80 && W.isSolid(x, y); r++) { x -= Math.sin(a) * 1.5; y -= Math.cos(a) * 1.5; } this.goto(x, y, a); },
      look(pitch, dist) { pl.pitch = pitch; if (dist) pl.dist = dist; },
      storm(v) { S.storm = v; S.stormPhase = v > 0.5 ? 'storm' : 'calm'; S.stormT = 999; },
      get world() { return W && W.stats; }, get W() { return W; }, get tris() { let n = 0; for (const c of chunksGL.values()) n += c.w.n / 3 + c.g.n / 3; return Math.round(n); }, get pl() { return pl; }, get chunks() { return chunksGL.size; }, get seen() { return save.seen.slice(); },
      skipIntro() { intro.hidden = true; save.introDone = true; },
    }));

    return () => {
      alive = false; cancelAnimationFrame(raf); cleanups.forEach(f => f());
      for (const c of chunksGL.values()) { free(c.w); free(c.g); } chunksGL.clear();
      if (A) { try { A.ac.close(); } catch (e) { /* ignore */ } A = null; }
      if (document.fullscreenElement === wrap) document.exitFullscreen().catch(() => {});
      stage.classList.remove('nc-stage');
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    };
  }
})();
