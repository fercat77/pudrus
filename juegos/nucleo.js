/* DRUS · NÚCLEO — a first-person action game inside a neon structure that is generated anew every run.
   Each level: find and destroy its cores (each one you take down blacks out its room), then reach the exit;
   every level is bigger, with more and stranger enemies. An original game: own WebGL2 renderer (glowing edges,
   dynamic lights, bloom), own level generator, own Web Audio synth. Desktop: mouse + keyboard; phones: touch sticks. */
(function () {
  'use strict';
  const J = window.__juegos || (() => {
    const pad2 = n => String(n).padStart(2, '0');
    let en = false; try { en = (localStorage.getItem('pudrus_lang') || navigator.language || 'es').slice(0, 2) === 'en'; } catch (e) { /* private mode */ }
    return { tr: (a, b) => (en ? b : a), LOCALE: en ? 'en-GB' : 'es-AR', GAMES: [], store: { best: {} }, save() {}, route: null,
      el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; },
      hashStr(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; },
      mulberry(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; },
      dayKey(d = new Date()) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }, mmss: t => `${Math.floor(t / 60)}:${pad2(Math.floor(t % 60))}` };
  })();
  const { tr, el } = J;

  /* ═══════════════ shaders ═══════════════ */
  const LEVEL_VS = `#version 300 es
layout(location=0) in vec3 a_p; layout(location=1) in vec3 a_n; layout(location=2) in vec2 a_uv; layout(location=3) in vec4 a_i;
uniform mat4 u_vp; uniform float u_time, u_warp; out vec3 vP; out vec3 vN; out vec2 vUV; out vec4 vI;
void main() {
  vec3 p = a_p;
  if (u_warp > 0.0) {   // deep levels: the structure breathes (one smooth field, so the faces never come apart)
    p += vec3(sin(a_p.z * 0.55 + u_time * 0.9) + 0.5 * sin(a_p.y * 1.3 + u_time * 1.7),
              0.4 * sin(a_p.x * 0.45 + a_p.z * 0.35 + u_time * 0.7),
              sin(a_p.x * 0.5 - u_time * 1.1) + 0.5 * sin(a_p.y * 1.1 - u_time * 1.3)) * u_warp;
  }
  vP = p; vN = a_n; vUV = a_uv; vI = a_i; gl_Position = u_vp * vec4(p, 1.0);
}`;
  // a_i = face height, kind (0 floor, 1 ceiling, 2 wall, 3 lintel), room (palette index), -
  const LEVEL_FS = `#version 300 es
precision highp float;
in vec3 vP; in vec3 vN; in vec2 vUV; in vec4 vI;
uniform vec3 u_eye; uniform float u_time, u_psy;
uniform vec4 u_lp[16]; uniform vec4 u_lc[16]; uniform int u_nl;
uniform vec4 u_rc[16];
uniform vec4 u_rp[16]; uniform float u_zone;   // each room's patterns: x = floor, y = walls (0 grid, 1 hexagons, 2 diamonds, 3 panels, 4 triangles)
out vec4 o;
const float CS = 2.0;
float line(float x, float w) { float d = abs(fract(x + 0.5) - 0.5); float fw = fwidth(x); return (1.0 - smoothstep(w, w + fw * 1.5, d)) * clamp(1.2 - fw * 3.0, 0.0, 1.0); }
float edge(float d, float w) { float fw = fwidth(d); return (1.0 - smoothstep(w, w + fw * 1.5, d)) * clamp(1.2 - fw * 3.0, 0.0, 1.0); }
float hexL(vec2 p, float w) {   // the edges of a honeycomb (one hexagon per unit)
  const vec2 r = vec2(1.0, 1.7320508); vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h, b = mod(p - h, r) - h, g = dot(a, a) < dot(b, b) ? a : b, q = abs(g);
  return edge(0.5 - max(dot(q, vec2(0.5, 0.8660254)), q.x), w);
}
vec3 hueShift(vec3 c, float h) { const vec3 k = vec3(0.57735); float a = h * 6.2831853, ca = cos(a); return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca); }
// every pattern (and the melting) repeats exactly once per cell and is mirror-symmetric, so it runs on unbroken
// from cell to cell, from one wall to the next and round the corners (p is in cells)
vec2 melt(vec2 p) { return p + u_psy * 0.06 * vec2(sin(p.y * 6.2831853 + u_time * 0.9), sin(p.x * 6.2831853 - u_time * 0.7)); }
vec2 hexq(vec2 p) { return vec2(p.x * 2.0, p.y * 1.7320508); }   // two hexagons across a cell, one row of the lattice down it
float pattern(int k, vec2 p, float w) {
  if (k == 5) { vec2 c = fract(p) - 0.5; return line(length(c) * 6.0 - u_time * 0.4, w * 1.5); }   // ripples
  if (k == 6) { vec2 c = abs(fract(p) - 0.5); return line(length(c) * 8.0 + atan(c.y, c.x) / 1.5707963 * 2.0 - u_time * 0.5, w * 1.6); }   // kaleidoscope swirls
  if (k == 7) return hexL(hexq(p) + 0.3 * vec2(sin(p.y * 6.2831853 + u_time), sin(p.x * 6.2831853 - u_time * 1.2)), w * 1.3);   // melting honeycomb
  if (k == 1) return hexL(hexq(p), w * 1.2);
  if (k == 2) { vec2 d = vec2(p.x + p.y, p.x - p.y) * 2.0; return max(line(d.x, w), line(d.y, w)); }
  if (k == 3) { vec2 f = abs(fract(p) - 0.5); float m = max(f.x, f.y); return max(max(line(p.x, w), line(p.y, w)), edge(abs(m - 0.36), w) * 0.7); }
  if (k == 4) { vec2 q = p * 2.0; return max(line(q.y, w), max(line((q.y - 2.0 * q.x) * 0.5, w), line((q.y + 2.0 * q.x) * 0.5, w))); }
  return max(line(p.x, w), line(p.y, w));
}
void main() {
  int slot = clamp(int(vI.z + 0.5), 0, 15);
  vec4 rc = u_rc[slot];
  int pf = int(u_rp[slot].x + 0.5), pw = int(u_rp[slot].y + 0.5);
  float kind = vI.y, dist = length(vP - u_eye), em = 0.0;
  if (kind < 0.5) {   // the floor: this room's pattern, a faint fine grid, and pulses of light running along the lines
    vec2 g = melt(vP.xz / CS);
    float L = pattern(pf, g, 0.018);
    em += L * (0.35 + 1.4 * pow(0.5 + 0.5 * sin((vP.x + vP.z) * 0.45 - u_time * 2.6), 12.0));
    if (pf == 0) em += max(line(g.x * 4.0, 0.025), line(g.y * 4.0, 0.025)) * 0.05;
  } else if (kind < 1.5) {
    em += pattern(pf, melt(vP.xz / CS), 0.012) * 0.1;
  } else {   // walls: a bright line where they meet the floor, another at the top, and this room's pattern
    float h = vI.x, v = vUV.y, fv = fwidth(v);
    em += (1.0 - smoothstep(0.0, 0.05 + fv * 1.5, v)) * (kind < 2.5 ? 2.2 : 1.2);
    em += (1.0 - smoothstep(0.0, 0.04 + fv * 1.5, h - v)) * 0.9;
    if (pw == 0) { em += line(vUV.x / CS, 0.01) * 0.5; em += line(v, 0.008) * 0.07; }
    else em += pattern(pw, melt(vec2(vUV.x, v) / CS), 0.014) * (0.32 + 0.5 * pow(0.5 + 0.5 * sin(v * 1.2 - u_time * 1.6 + vUV.x * 0.15), 10.0));   // with a slow glow climbing the walls
    if (kind > 3.5) em *= 0.3;   // a fold's far back wall: only a backdrop
  }
  vec3 N = normalize(vN), V = normalize(u_eye - vP), col = vec3(0.012, 0.014, 0.022);
  for (int i = 0; i < 16; i++) {
    if (i >= u_nl) break;
    vec3 L = u_lp[i].xyz - vP; float d2 = dot(L, L), r = u_lp[i].w;
    float att = max(0.0, 1.0 - d2 / (r * r)); att *= att;
    if (att <= 0.0) continue;
    vec3 Ld = L * inversesqrt(d2 + 1e-4);
    float diff = max(dot(N, Ld), 0.0);
    float spec = pow(max(dot(N, normalize(Ld + V)), 0.0), 40.0) * (kind < 0.5 ? 2.2 : 0.35);   // a glossy floor
    col += u_lc[i].rgb * att * (diff * 0.45 + spec);
    em += att * diff * 0.5;
  }
  int zn = int(u_zone + 0.5);   // the zone (every 5 levels): 1 flooded, 2 crystal, 3 the dark
  if (zn == 1 && kind < 0.5) em += 0.35 * pow(0.5 + 0.5 * sin(vP.x * 1.7 + sin(vP.z * 1.3 + u_time * 1.1) * 2.0 + u_time * 1.4), 8.0);   // ripples of light on the water
  if (zn == 2 && kind > 1.5) { vec2 cc = floor(vec2(vUV.x, vUV.y) * 3.0); float hh = fract(sin(dot(cc, vec2(12.9898, 78.233))) * 43758.5453); em += step(0.93, hh) * pow(0.5 + 0.5 * sin(u_time * 3.0 + hh * 40.0), 6.0) * 2.5; }   // glints in the crystal
  if (zn == 3) em *= mix(0.07, 1.0, smoothstep(13.0, 3.0, dist));   // the dark: only what is near you
  vec3 neon = rc.rgb;
  if (u_psy > 0.0) neon = mix(neon, max(hueShift(neon, u_time * 0.07 + (vP.x + vP.z) * 0.03 + vP.y * 0.06), 0.0), u_psy);   // the colours drift into a rainbow
  col += neon * em * rc.a;
  float fog = exp(-dist * 0.04);
  vec3 fogc = vec3(0.006, 0.0, 0.014) + max(hueShift(vec3(0.05, 0.0, 0.08), u_time * 0.05), 0.0) * u_psy;
  if (zn == 1) { fog = exp(-dist * 0.06); fogc = vec3(0.0, 0.03, 0.045); col += vec3(0.0, 0.02, 0.03) * (kind < 0.5 ? 1.0 : 0.3); }
  else if (zn == 2) fogc = vec3(0.03, 0.02, 0.05);
  else if (zn == 3) { fog = exp(-dist * 0.09); fogc = vec3(0.0); }
  o = vec4(col * fog + fogc * (1.0 - fog), 1.0);
}`;
  const ENT_VS = `#version 300 es
layout(location=0) in vec3 a_p; layout(location=1) in vec3 a_n; layout(location=2) in vec4 a_b;
uniform mat4 u_vp, u_m; uniform float u_wob, u_time; out vec3 vP; out vec3 vN; out vec4 vB;
void main() {
  vec3 p = a_p * (1.0 + u_wob * sin(a_p.y * 5.0 + a_p.x * 3.0 + u_time * 6.0));   // deep levels: the shapes melt
  vec4 w = u_m * vec4(p, 1.0); vP = w.xyz; vN = mat3(u_m) * a_n; vB = a_b; gl_Position = u_vp * w;
}`;
  const ENT_FS = `#version 300 es
precision highp float;
in vec3 vP; in vec3 vN; in vec4 vB;
uniform vec3 u_col, u_eye; uniform float u_flash, u_glow, u_fill, u_fog, u_hue;
out vec4 o;
vec3 hueShift(vec3 c, float h) { const vec3 k = vec3(0.57735); float a = h * 6.2831853, ca = cos(a); return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca); }
void main() {
  float e = min(min(vB.x, vB.y), min(vB.z, vB.w)), fw = fwidth(e);
  float wire = 1.0 - smoothstep(0.04, 0.04 + fw * 1.5, e);
  vec3 V = normalize(u_eye - vP);
  float rim = pow(1.0 - abs(dot(normalize(vN), V)), 2.5);
  vec3 base = u_hue != 0.0 ? max(hueShift(u_col, u_hue + dot(vP, vec3(0.08))), 0.0) : u_col;
  vec3 c = base * (wire * 3.2 * u_glow + rim * 1.1 * u_glow + u_fill) + vec3(u_flash * 3.0);
  float fog = u_fog > 0.5 ? exp(-length(u_eye - vP) * 0.035) : 1.0;
  o = vec4(c * fog, 1.0);
}`;
  const PTS_VS = `#version 300 es
layout(location=0) in vec3 a_p; layout(location=1) in float a_s; layout(location=2) in vec4 a_c;
uniform mat4 u_vp; uniform float u_ph; out vec4 vC;
void main() { vec4 c = u_vp * vec4(a_p, 1.0); gl_Position = c; gl_PointSize = clamp(a_s * u_ph / max(c.w, 0.05), 1.0, 96.0); vC = a_c; }`;
  const PTS_FS = `#version 300 es
precision highp float; in vec4 vC; out vec4 o;
void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; o = vec4(vC.rgb * exp(-r * 3.5) * vC.a, 1.0); }`;
  const QUAD_VS = `#version 300 es
out vec2 uv; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const BRIGHT_FS = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D u_img; uniform vec2 u_px; out vec4 o;
void main() {
  vec3 c = (texture(u_img, uv + u_px * vec2(-1.0, -1.0)).rgb + texture(u_img, uv + u_px * vec2(1.0, -1.0)).rgb + texture(u_img, uv + u_px * vec2(-1.0, 1.0)).rgb + texture(u_img, uv + u_px).rgb) * 0.25;
  float m = max(c.r, max(c.g, c.b));
  o = vec4(c * smoothstep(0.35, 1.4, m), 1.0);
}`;
  const BLUR_FS = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D u_img; uniform vec2 u_dir; out vec4 o;
void main() {
  vec3 c = texture(u_img, uv).rgb * 0.2270;
  c += (texture(u_img, uv + u_dir * 1.3846).rgb + texture(u_img, uv - u_dir * 1.3846).rgb) * 0.3162;
  c += (texture(u_img, uv + u_dir * 3.2308).rgb + texture(u_img, uv - u_dir * 3.2308).rgb) * 0.0703;
  o = vec4(c, 1.0);
}`;
  const ECHO_FS = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D u_img, u_prev; uniform float u_k, u_rot, u_zoom, u_hue; out vec4 o;
vec3 hueShift(vec3 c, float h) { const vec3 k = vec3(0.57735); float a = h * 6.2831853, ca = cos(a); return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca); }
void main() {
  vec2 c = uv - 0.5; float s = sin(u_rot), co = cos(u_rot);
  vec2 q = vec2(co * c.x - s * c.y, s * c.x + co * c.y) * u_zoom + 0.5;
  vec3 prev = max(hueShift(texture(u_prev, q).rgb, u_hue), 0.0) * u_k;
  o = vec4(max(texture(u_img, uv).rgb, prev), 1.0);
}`;
  const COMP_FS = `#version 300 es
precision highp float; in vec2 uv;
uniform sampler2D u_img, u_bloom; uniform float u_hurt, u_time, u_ab, u_bk, u_fade; uniform vec2 u_res;
out vec4 o;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 c = uv - 0.5; float r2 = dot(c, c), ab = u_ab * r2;
  vec3 col = vec3(texture(u_img, uv + c * ab).r, texture(u_img, uv).g, texture(u_img, uv - c * ab).b);
  col += texture(u_bloom, uv).rgb * u_bk;
  col *= 1.0 - 0.5 * smoothstep(0.08, 0.5, r2);
  col += vec3(0.9, 0.0, 0.12) * u_hurt * smoothstep(0.03, 0.45, r2) * 1.2;
  col = aces(col * 1.15);
  col += (fract(sin(dot(uv * u_res + u_time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.022;
  col *= 0.975 + 0.025 * sin(uv.y * u_res.y * 3.14159);
  o = vec4(col * u_fade, 1.0);
}`;

  /* ═══════════════ the strange ones: rare beings who talk (in riddles) ═══════════════ */
  const NAMES = [['La que cuenta pasillos', 'She who counts corridors'], ['El testigo del apagón', 'The witness of the blackout'], ['Eco sin origen', 'Echo with no source'],
    ['El jardinero de hexágonos', 'The hexagon gardener'], ['La voz entre dos píxeles', 'The voice between two pixels'], ['El que llegó mañana', 'The one who arrived tomorrow'],
    ['Guardiana del color perdido', 'Keeper of the lost colour'], ['El cartógrafo ciego', 'The blind cartographer'], ['Rumor de neón', 'Neon rumour'], ['La sombra que brilla', 'The shadow that glows']];
  const OPEN = [['¿Vos también escuchás el zumbido de las paredes? Están soñando que son paredes.', 'Do you hear the walls humming too? They are dreaming they are walls.'],
    ['Llegaste tarde, o yo llegué temprano. Acá adentro es lo mismo.', 'You are late, or I am early. In here it is the same thing.'],
    ['No dispares. Soy solo una idea que alguien dejó encendida.', 'Don’t shoot. I am just an idea someone left switched on.'],
    ['Te estaba esperando desde antes de que existiera este nivel.', 'I have been waiting for you since before this level existed.'],
    ['Shh. Si hablás muy fuerte, la grilla se acuerda de vos.', 'Shh. If you speak too loud, the grid remembers you.'],
    ['Hola, viajero de los ángulos rectos.', 'Hello, traveller of right angles.'],
    ['Cada vez que apagás un núcleo, alguien en otro nivel se despierta.', 'Every time you shut down a core, someone on another level wakes up.']];
  const MID = [['Los hexágonos son cuadrados que aprendieron a respirar.', 'Hexagons are squares that learned to breathe.'],
    ['El color que buscás está escondido detrás del último color que viste.', 'The colour you are looking for hides behind the last colour you saw.'],
    ['Esta estructura no se construyó: se recordó.', 'This structure was not built: it was remembered.'],
    ['Los rojos no te odian. Solo tienen demasiado apuro por volverse luz.', 'The red ones don’t hate you. They are just in too much of a hurry to become light.'],
    ['Contá tus pasos hasta la salida. Después contalos al revés. No da lo mismo.', 'Count your steps to the exit. Then count them backwards. It doesn’t add up.'],
    ['La salida es una puerta que se cansó de ser pared.', 'The exit is a door that got tired of being a wall.'],
    ['Si mirás el piso mucho tiempo, el piso empieza a mirarte con tus mismos ojos.', 'Stare at the floor long enough and it starts staring back with your eyes.'],
    ['Abajo de cada nivel hay otro nivel, y abajo de ese, una canción.', 'Under every level there is another level, and under that one, a song.'],
    ['El tiempo acá se mide en parpadeos de neón. Vos ya llevás tres mil.', 'Time here is measured in neon blinks. You are already at three thousand.'],
    ['Yo antes era un enemigo. Un día me olvidé de qué.', 'I used to be an enemy. One day I forgot of what.'],
    ['Las paredes se mueven solo cuando no las mirás. Por eso tiemblan cuando las mirás.', 'Walls only move when you are not looking. That is why they shiver when you are.'],
    ['Hay un núcleo que late adentro tuyo. No lo apagues todavía.', 'There is a core beating inside you. Don’t shut it down yet.'],
    ['Lo que llamás arriba es un abajo que se dio vuelta para verte.', 'What you call up is a down that turned around to see you.'],
    ['Los violetas atraviesan las paredes porque nadie les dijo que eran paredes.', 'The violet ones go through walls because nobody told them they were walls.']];
  // what they say: ONE phrase (any of these), then the gift's line; a shuffled bag kept in this browser so they don't repeat until all were said
  const SAYS = [...OPEN, ...MID,
    ['Sumergite en un desastre digital.', 'Dive into a digital disaster.'],
    ['Todo se disputa tu atención.', 'Everything is fighting for your attention.'],
    ['¿Ya te encontraste al búho pixelado?', 'Have you met the pixelated owl yet?'],
    ['Este juego es más real que el teatro en el que vivís.', 'This game is more real than the theatre you live in.']];
  // the pixelated owl: now and then it perches in a secret room and stares at you (B body, E eye, K beak and feet, W chest; dots = nothing)
  const OWL = ['B.....B', 'BBBBBBB', 'BEEBEEB', 'BE.BE.B', 'BBBKBBB', 'BWWWWWB', 'BWBWBWB', '.BBBBB.', '..K.K..'];
  const OWL_COL = { B: [0.32, 0.08, 0.78], E: [1, 0.85, 0.1], K: [1, 0.42, 0.05], W: [0.62, 0.48, 0.92] };
  function nextSay() {
    let bag = [];
    try { bag = JSON.parse(localStorage.getItem('nucleo_npc_bag') || '[]').filter(i => Number.isInteger(i) && i >= 0 && i < SAYS.length); } catch (e) { /* private mode */ }
    if (!bag.length) { bag = SAYS.map((x, i) => i); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } }
    const i = bag.pop();
    try { localStorage.setItem('nucleo_npc_bag', JSON.stringify(bag)); } catch (e) { /* private mode */ }
    return SAYS[i];
  }
  const GIFTS = [['heal', 'Tomá un poco de luz. No me la devuelvas: ya no sé dónde guardarla.', 'Take some light. Don’t give it back: I no longer know where to keep it.', '+30 de energía', '+30 energy'],
    ['map', 'Te dibujo los núcleos en la memoria. Cuando parpadees, van a estar ahí.', 'I’ll draw the cores into your memory. When you blink, they will be there.', 'Los núcleos aparecen en tu mapa', 'The cores show up on your map'],
    ['calm', 'Voy a cantarles a los de afuera para que se olviden de vos un rato.', 'I’ll sing to the ones outside so they forget you for a while.', 'Los enemigos se duermen un rato', 'The enemies fall asleep for a while'],
    ['score', 'Esto es el recuerdo de alguien que ganó. Usalo como quieras.', 'This is the memory of someone who won. Use it however you like.', '+750 puntos', '+750 points']];
  function hsv(h, s, v) { const f = n => { const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5), f(3), f(1)]; }

  /* ═══════════════ small math ═══════════════ */
  function persp(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; }
  function mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; }
  function basis(yaw, pitch, roll) {
    const cp = Math.cos(pitch), f = [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
    let r = [Math.cos(yaw), 0, Math.sin(yaw)];
    let u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    if (roll) { const c = Math.cos(roll), s = Math.sin(roll), r2 = r.map((x, i) => x * c + u[i] * s); u = u.map((x, i) => x * c - r[i] * s); r = r2; }
    return { f, r, u };
  }
  function viewM(e, B) {
    const { f, r, u } = B, o = new Float32Array(16), d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    o[0] = r[0]; o[4] = r[1]; o[8] = r[2]; o[12] = -d(r, e);
    o[1] = u[0]; o[5] = u[1]; o[9] = u[2]; o[13] = -d(u, e);
    o[2] = -f[0]; o[6] = -f[1]; o[10] = -f[2]; o[14] = d(f, e); o[15] = 1;
    return o;
  }
  function modelM(x, y, z, s, a, b) {   // translate · rotate Y (a) · rotate X (b) · uniform scale
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), o = new Float32Array(16);
    o[0] = ca * s; o[2] = -sa * s; o[4] = sa * sb * s; o[5] = cb * s; o[6] = ca * sb * s; o[8] = sa * cb * s; o[9] = -sb * s; o[10] = ca * cb * s;
    o[12] = x; o[13] = y; o[14] = z; o[15] = 1; return o;
  }

  // small matrices for things with joints (an arm, a leg): translate, rotate, scale, chained left to right
  const I4 = () => { const o = new Float32Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; };
  const T4 = (x, y, z) => { const o = I4(); o[12] = x; o[13] = y; o[14] = z; return o; };
  const RZ = a => { const o = I4(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; };
  const RY = a => { const o = I4(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; };
  const RX = a => { const o = I4(), c = Math.cos(a), s = Math.sin(a); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; };
  const SC = (x, y, z) => { const o = I4(); o[0] = x; o[5] = y; o[10] = z; return o; };
  const chain = (...ms) => ms.reduce((a, b) => mul(a, b));

  /* ═══════════════ shapes (flat faces; a_b tells how far from a face's edge, for the glowing edges) ═══════════════ */
  function shape() { const v = []; return {
    v, tri(a, b, c) { const n = norm(cross(sub(b, a), sub(c, a))); [[a, [1, 0, 0, 1]], [b, [0, 1, 0, 1]], [c, [0, 0, 1, 1]]].forEach(([p, w]) => v.push(...p, ...n, ...w)); },
    quad(a, b, c, d) {   // a b c d around the face
      const n = norm(cross(sub(b, a), sub(d, a)));
      const P = [[a, 0, 0], [b, 1, 0], [c, 1, 1], [a, 0, 0], [c, 1, 1], [d, 0, 1]];
      P.forEach(([p, u, w]) => v.push(...p, ...n, u, 1 - u, w, 1 - w));
    } }; }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  function octa() { const s = shape(), P = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]].forEach(([a, b, c]) => s.tri(P[a], P[b], P[c])); return s.v; }
  function box(sx, sy, sz, ox = 0, oy = 0, oz = 0, s = shape()) {
    const p = (x, y, z) => [ox + x * sx, oy + y * sy, oz + z * sz];
    s.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)); s.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1));
    s.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1)); s.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1));
    s.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)); s.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1));
    return s;
  }
  function icosa() {
    const t = (1 + Math.sqrt(5)) / 2, s = shape();
    const P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
    [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]].forEach(([a, b, c]) => s.tri(P[a], P[b], P[c]));
    return s.v;
  }
  function ring(R, w, n) {   // a flat band standing up (the exit), facing ±z
    const s = shape();
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, c0 = [Math.cos(a0), Math.sin(a0)], c1 = [Math.cos(a1), Math.sin(a1)];
      const o0 = [c0[0] * R, c0[1] * R, 0], o1 = [c1[0] * R, c1[1] * R, 0], i0 = [c0[0] * (R - w), c0[1] * (R - w), 0], i1 = [c1[0] * (R - w), c1[1] * (R - w), 0];
      s.quad(i0, o0, o1, i1); s.quad(o0, i0, i1, o1);
    }
    return s.v;
  }
  const plus = () => box(0.12, 0.42, 0.12, 0, 0, 0, box(0.42, 0.12, 0.12)).v;
  const limb = (w, l, d) => box(w, l / 2, d, 0, -l / 2, 0).v;   // hangs from its joint (the origin), length l
  const fan = () => { const s = box(0.06, 0.05, 0.2, 0, 0, -0.04); box(0.02, 0.02, 0.13, -0.028, 0.03, -0.33, s); box(0.02, 0.02, 0.13, 0.028, 0.03, -0.33, s); box(0.035, 0.07, 0.04, 0, -0.09, 0.1, s); box(0.05, 0.03, 0.07, 0, -0.045, -0.14, s); return s.v; };
  const beamgun = () => { const s = box(0.04, 0.045, 0.24, 0, 0, -0.06); box(0.016, 0.016, 0.16, 0, 0, -0.38, s); [-0.24, -0.32, -0.4].forEach(z => box(0.034, 0.034, 0.012, 0, 0, z, s)); box(0.035, 0.07, 0.04, 0, -0.09, 0.1, s); box(0.02, 0.04, 0.08, 0, 0.065, -0.02, s); return s.v; };
  const bouncer = () => { const s = box(0.05, 0.05, 0.18, 0, 0, -0.04); box(0.03, 0.03, 0.08, 0, 0, -0.27, s); box(0.06, 0.06, 0.06, 0, 0.08, -0.06, s); box(0.035, 0.07, 0.04, 0, -0.09, 0.1, s); return s.v; };
  const avatar = () => { const s = box(0.2, 0.32, 0.14, 0, 0.95, 0); box(0.15, 0.15, 0.15, 0, 1.5, 0, s); box(0.07, 0.3, 0.08, -0.1, 0.32, 0, s); box(0.07, 0.3, 0.08, 0.1, 0.32, 0, s); box(0.24, 0.05, 0.05, 0.28, 1.08, 0, s); return s.v; };
  const gun = () => { const s = box(0.045, 0.05, 0.26, 0, 0, -0.06); box(0.03, 0.03, 0.1, 0, 0.065, -0.2, s); box(0.035, 0.07, 0.04, 0, -0.08, 0.1, s); box(0.05, 0.012, 0.18, 0, 0.0, -0.06, s); return s.v; };

  /* ═══════════════ levels ═══════════════ */
  const CS = 2;   // a cell, in world units
  const PAL = [[0, 0.85, 1], [0.25, 0.45, 1], [0.66, 0.32, 1], [0.1, 1, 0.65], [1, 0.32, 0.85]];   // cyan, blue, violet, mint, pink
  const CORR = 15;   // the corridors' palette slot
  // every 5 levels (after each boss) the structure changes: its colours, its light, its music
  const ZONES = [['Neón', 'Neon'], ['Zona inundada', 'Flooded zone'], ['Zona de cristal', 'Crystal zone'], ['Zona oscura', 'Dark zone']];
  const ZPAL = [PAL,
    [[0, 0.75, 0.85], [0.1, 0.55, 1], [0.2, 0.9, 0.75], [0.35, 1, 0.9], [0.05, 0.4, 0.8]],   // flooded: teal and sea blue
    [[1, 0.6, 0.95], [0.75, 0.7, 1], [0.95, 0.95, 1], [0.6, 0.9, 1], [1, 0.45, 0.7]],   // crystal: pale pinks, lilac, white
    [[1, 0.35, 0.1], [0.9, 0.12, 0.15], [1, 0.6, 0.15], [0.7, 0.2, 0.5], [1, 0.25, 0.3]]];   // the dark: embers
  const ZCORR = [[0, 0.62, 0.95], [0, 0.7, 0.75], [0.85, 0.75, 1], [0.8, 0.25, 0.1]];
  // the workshop: shards earned at the end of every run buy upgrades that stay (only in «Run»: the shared seeds stay fair)
  const META = [
    { id: 'vida', ic: '✚', n: ['Blindaje', 'Plating'], d: ['+10 de energía máxima desde el principio', '+10 max energy from the start'], cost: [12, 25, 45] },
    { id: 'dmg', ic: '✦', n: ['Núcleo templado', 'Tempered core'], d: ['Tus disparos pegan un 8 % más', 'Your shots deal 8% more'], cost: [15, 30, 55] },
    { id: 'pick', ic: '❖', n: ['Cuarta opción', 'Fourth choice'], d: ['Al elegir mejora ves 4 en vez de 3', 'You see 4 upgrades to choose from instead of 3'], cost: [60] },
    { id: 'rayo', ic: '⌇', n: ['Empezar con el Rayo', 'Start with the Beam'], d: ['El Rayo desde el nivel 1', 'The Beam from level 1'], cost: [70] },
    { id: 'rebote', ic: '⤳', n: ['Empezar con el Rebote', 'Start with the Bounce'], d: ['El Rebote desde el nivel 1', 'The Bounce from level 1'], cost: [100] },
  ];
  const metaStore = () => { const N = J.store.nucleo = J.store.nucleo && Array.isArray(J.store.nucleo.runs) ? J.store.nucleo : { runs: [] }; N.meta = N.meta || {}; N.frag = N.frag || 0; return N; };
  // the weekly challenge: one seed from Monday to Sunday, a ranking among friends that travels in links
  const weekKey = (d = new Date()) => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y = t.getUTCFullYear(); return y + '-' + Math.ceil(((t - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7); };
  const weekStore = () => { const N = metaStore(), k = weekKey(); if (!N.week || N.week.k !== k) N.week = { k, best: 0, lv: 0, tries: 0, rivals: [] }; return N.week; };
  const cleanName = t => String(t || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 14);
  // the patterns appear level by level: grid → panels → hexagons → diamonds → triangles → ripples → spirals → melting honeycomb
  const UNLOCK = [0, 3, 1, 2, 4, 5, 6, 7];
  const pickOf = (pool, rnd) => pool[Math.floor(rnd() * pool.length)];
  let FP = [0], WP = [0];
  const BOSSES = ['core', 'hive', 'eye', 'fold'];   // every 5 levels, in turn: the Great Core, the Hive, the Eye, the Greater Fold
  function generate(level, rnd) {
    const open = UNLOCK.slice(0, Math.min(UNLOCK.length, level)), newest = open[open.length - 1];
    FP = [...open, newest, newest];   // the newest one, more often (so you notice it arrived)
    WP = [...open, newest, newest, ...(level >= 3 ? [1] : [])];   // and hexagons, a favourite on walls
    const W = Math.min(60, 26 + level * 5), H = W;
    const grid = new Uint8Array(W * H).fill(1), ceil = new Float32Array(W * H), rid = new Int16Array(W * H).fill(-1), corr = new Uint8Array(W * H);
    const rooms = [], want = Math.min(14, 5 + Math.floor(level * 1.5)), boss = level % 5 === 0, bk = boss ? BOSSES[(level / 5 - 1) % BOSSES.length] : null;
    for (let t = 0; t < 800 && rooms.length < want; t++) {
      const arena = boss && rooms.length === 1 && t < 500;   // every 5 levels: a big arena for the Great Core (the room after the start)
      const w = arena ? 13 : 4 + Math.floor(rnd() * 6), h = arena ? 13 : 4 + Math.floor(rnd() * 6);
      const x = 1 + Math.floor(rnd() * (W - w - 2)), y = 1 + Math.floor(rnd() * (H - h - 2));
      if (rooms.some(r => x < r.x + r.w + 2 && x + w + 2 > r.x && y < r.y + r.h + 2 && y + h + 2 > r.y)) continue;
      const big = w * h >= 42;
      rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1), hgt: arena ? 8 : [4, 4, 6, 8][Math.floor(rnd() * (big ? 4 : 3))], hue: Math.floor(rnd() * PAL.length),
        pf: pickOf(FP, rnd), pw: pickOf(WP, rnd), arena });
    }
    rooms.forEach((r, k) => { for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { const i = y * W + x; grid[i] = 0; ceil[i] = r.hgt; rid[i] = k; } });
    // corridors: a spanning tree (every room reachable) plus a few loops (so it isn't a maze of dead ends)
    const n = rooms.length, inT = new Array(n).fill(false), edges = [], d2 = (a, b) => (a.cx - b.cx) ** 2 + (a.cy - b.cy) ** 2;
    inT[0] = true;
    for (let k = 1; k < n; k++) {
      let best = null;
      for (let a = 0; a < n; a++) if (inT[a]) for (let b = 0; b < n; b++) if (!inT[b]) { const d = d2(rooms[a], rooms[b]); if (!best || d < best[2]) best = [a, b, d]; }
      inT[best[1]] = true; edges.push([best[0], best[1]]);
    }
    for (let a = 0; a < n; a++) if (rnd() < 0.35) {
      let best = -1, bd = Infinity;
      for (let b = 0; b < n; b++) if (b !== a && !edges.some(e => (e[0] === a && e[1] === b) || (e[0] === b && e[1] === a))) { const d = d2(rooms[a], rooms[b]); if (d < bd) { bd = d; best = b; } }
      if (best >= 0 && bd < (W * 0.45) ** 2) edges.push([a, best]);
    }
    const carve = (x, y) => { if (x < 1 || y < 1 || x > W - 2 || y > H - 2) return; const i = y * W + x; corr[i] = 1; if (grid[i] === 1) { grid[i] = 0; ceil[i] = 4; rid[i] = -1; } };
    const hline = (x0, x1, y) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1) + 1; x++) { carve(x, y); carve(x, y + 1); } };
    const vline = (y0, y1, x) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1) + 1; y++) { carve(x, y); carve(x + 1, y); } };
    edges.forEach(([a, b]) => { const A = rooms[a], B = rooms[b]; if (rnd() < 0.5) { hline(A.cx, B.cx, A.cy); vline(A.cy, B.cy, B.cx); } else { vline(A.cy, B.cy, A.cx); hline(A.cx, B.cx, B.cy); } });
    // pillars in the big rooms (never next to a corridor, so nothing gets blocked)
    const nearCorr = (x, y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (corr[(y + j) * W + x + i]) return true; return false; };
    rooms.forEach(r => {
      if (r.w < 7 || r.h < 7) return;
      [[r.x + 2, r.y + 2], [r.x + r.w - 3, r.y + 2], [r.x + 2, r.y + r.h - 3], [r.x + r.w - 3, r.y + r.h - 3]].forEach(([x, y]) => { if (!nearCorr(x, y)) grid[y * W + x] = 1; });
    });
    // how far each room is from the first one (walking): the cores and the exit go to the far ones
    const dist = bfs(grid, W, H, rooms[0].cx, rooms[0].cy);
    const order = rooms.map((r, k) => k).slice(1).sort((a, b) => dist[rooms[b].cy * W + rooms[b].cx] - dist[rooms[a].cy * W + rooms[a].cx]);
    const arena = rooms.findIndex(r => r.arena);
    const exitRoom = arena > 0 ? arena : order[0];   // a boss level: the exit appears where the Great Core was
    const rest = order.filter(k => k !== exitRoom);
    const nCores = arena > 0 ? 1 : Math.max(1, Math.min(order.length - 1, 2 + Math.floor((level - 1) / 2), 5));
    const coreRooms = rest.slice(0, nCores);
    if (!coreRooms.length) coreRooms.push(exitRoom);
    const free = r => { const c = []; for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (!grid[y * W + x] && (Math.abs(x - r.cx) > 1 || Math.abs(y - r.cy) > 1)) c.push([x, y]); return c; };
    const enemies = [], cap = 8 + level * 6;
    rooms.forEach((r, k) => {
      if (k === 0 || k === arena) return;
      const cells = free(r); let m = Math.round((r.w * r.h / 24) * (0.55 + level * 0.25) * (0.7 + rnd() * 0.6));
      while (m-- > 0 && cells.length && enemies.length < cap) {
        const [x, y] = cells.splice(Math.floor(rnd() * cells.length), 1)[0];
        const wts = [['drone', 1], ['shoot', level >= 2 ? 0.7 : 0.35], ['split', level >= 3 ? 0.45 : 0], ['phase', level >= 4 ? Math.min(0.8, 0.18 * (level - 3)) : 0]];
        let s = wts.reduce((a, b) => a + b[1], 0) * rnd(), type = 'drone';
        for (const [k, v] of wts) { if ((s -= v) <= 0) { type = k; break; } }
        enemies.push({ type, x: (x + 0.5) * CS, z: (y + 0.5) * CS });
      }
    });
    const pickups = [];
    for (let k = 0; k < 2 + Math.floor(level / 2); k++) { const r = rooms[1 + Math.floor(rnd() * (n - 1))]; const c = free(r); if (c.length) { const [x, y] = c[Math.floor(rnd() * c.length)]; pickups.push({ x: (x + 0.5) * CS, z: (y + 0.5) * CS }); } }
    // a «fold» (level 3 on): one core sits in a side-scrolling zone, reached through a portal on a wall of its room
    let portal = null;
    const pk = bk === 'fold' ? arena : level >= 3 && rnd() < 0.8 ? coreRooms[Math.floor(rnd() * coreRooms.length)] : -1;   // (the Greater Fold: a big portal in its arena)
    if (pk >= 0) {
      const k = pk, r = rooms[k], cand = [];
      const side = (x, y, ox, oy, nx, nz) => { if (!grid[y * W + x] && grid[oy * W + ox] === 1 && !corr[oy * W + ox]) cand.push({ x, y, nx, nz }); };
      for (let x = r.x; x < r.x + r.w; x++) { side(x, r.y, x, r.y - 1, 0, 1); side(x, r.y + r.h - 1, x, r.y + r.h, 0, -1); }
      for (let y = r.y; y < r.y + r.h; y++) { side(r.x, y, r.x - 1, y, 1, 0); side(r.x + r.w - 1, y, r.x + r.w, y, -1, 0); }
      if (cand.length) {
        const c = cand[Math.floor(rnd() * cand.length)], fx = (c.x + 0.5) * CS, fz = (c.y + 0.5) * CS;
        portal = { room: k, fx, fz, x: fx - c.nx * (CS / 2 - 0.03), z: fz - c.nz * (CS / 2 - 0.03), nx: c.nx, nz: c.nz, pat: r.pw };
      }
    }
    // now and then (never on level 1) a strange one waits in a quiet room
    let npc = null;
    const quiet = rooms.map((r, k) => k).filter(k => k > 0 && k !== arena && !coreRooms.includes(k));
    // a weapon may be waiting somewhere (the game decides which, if any)
    let wspot = null; { const ks = rooms.map((r, k) => k).filter(k => k > 0 && k !== arena); const r = rooms[ks[Math.floor(rnd() * ks.length)]]; const c = r ? free(r) : []; if (c.length) { const [x, y] = c[Math.floor(rnd() * c.length)]; wspot = { x: (x + 0.5) * CS, z: (y + 0.5) * CS }; } }
    if (level >= 2 && quiet.length && rnd() < 0.45) {
      const r = rooms[quiet[Math.floor(rnd() * quiet.length)]], c = free(r);
      if (c.length) {
        const [x, y] = c[Math.floor(rnd() * c.length)], pick = a => a[Math.floor(rnd() * a.length)];
        const mids = [pick(MID)]; if (rnd() < 0.6) { let m2 = pick(MID); if (m2 !== mids[0]) mids.push(m2); }
        npc = { x: (x + 0.5) * CS, z: (y + 0.5) * CS, name: pick(NAMES), lines: [pick(OPEN), ...mids], gift: pick(GIFTS), hue: rnd() };   // (the lines are picked only to keep the map's random sequence: what they say comes from nextSay())
      }
    }
    // a secret room (level 2 on, often): a small pocket behind one cell of a room's wall; three shots on that wall open it
    let secret = null;
    if (level >= 2 && rnd() < 0.6) for (let t = 0; t < 60 && !secret; t++) {
      const k = 1 + Math.floor(rnd() * (n - 1)), r = rooms[k]; if (!r || k === arena) continue;
      const side = Math.floor(rnd() * 4), along = (a, l) => a + 1 + Math.floor(rnd() * Math.max(1, l - 2));
      let dx, dy, x0, y0, nx = 0, nz = 0;
      if (side === 0) { dy = along(r.y, r.h); dx = r.x + r.w; x0 = dx + 1; y0 = dy - 1; nx = -1; }
      else if (side === 1) { dy = along(r.y, r.h); dx = r.x - 1; x0 = dx - 3; y0 = dy - 1; nx = 1; }
      else if (side === 2) { dx = along(r.x, r.w); dy = r.y + r.h; x0 = dx - 1; y0 = dy + 1; nz = -1; }
      else { dx = along(r.x, r.w); dy = r.y - 1; x0 = dx - 1; y0 = dy - 3; nz = 1; }
      if (x0 < 2 || y0 < 2 || x0 + 4 > W - 2 || y0 + 4 > H - 2 || rid[(dy + nz) * W + dx + nx] !== k) continue;
      let ok = true;
      for (let y = y0 - 1; y <= y0 + 3 && ok; y++) for (let x = x0 - 1; x <= x0 + 3; x++) { const i = y * W + x; if (grid[i] !== 1 || corr[i]) { ok = false; break; } }
      if (!ok) continue;
      const idx = rooms.length;
      rooms.push({ x: x0, y: y0, w: 3, h: 3, cx: x0 + 1, cy: y0 + 1, hgt: 4, hue: 4, pf: newest, pw: newest, secret: true });
      for (let y = y0; y < y0 + 3; y++) for (let x = x0; x < x0 + 3; x++) { const i = y * W + x; grid[i] = 0; ceil[i] = 4; rid[i] = idx; }
      secret = { door: dy * W + dx, x: dx, y: dy, nx, nz, room: idx };
    }
    return { W, H, grid, ceil, rid, rooms, exitRoom, coreRooms, enemies, pickups, npc, portal, wspot, arena, secret, bossKind: bk, start: rooms[0], corrPat: [pickOf(FP, rnd), pickOf(WP, rnd)] };
  }
  // the fold's course: platforms laid out in the style of its room's pattern (hexagons: staggered; triangles: stairs; spirals: a tower…)
  function genFold(level, rnd, pat) {
    const style = ['flat', 'flat', 'diag', 'hex', 'steps', 'float', 'tower', 'hex'][pat] || 'flat';
    const P = [], en = [];
    const slab = (x0, x1, top, pillar) => P.push({ x0, x1, y0: pillar ? top - 16 : top - 0.9, y1: top });
    slab(-12, 6, 0, true);
    let x = 6, y = 0;
    const n = 7 + Math.min(9, level);
    for (let i = 0; i < n; i++) {
      let gap = 1.4 + rnd() * Math.min(3.2, 1.4 + level * 0.25), w = 2.5 + rnd() * 3.5, dy = (rnd() - 0.5) * 2;
      if (style === 'hex') { dy = i % 2 ? 1.4 : -1.2; w = 2.4; gap = 1.4 + rnd() * 1.6; }
      else if (style === 'diag') dy = i % 4 === 3 ? -2.6 : 1.3;
      else if (style === 'steps') { dy = rnd() < 0.7 ? 1.2 : -2; gap = 1 + rnd() * 1.5; w = 2 + rnd() * 1.5; }
      else if (style === 'float') { w = 1.6 + rnd() * 1.2; dy = (rnd() - 0.5) * 3.4; }
      else if (style === 'tower') { gap = 0.8 + rnd() * 0.8; w = 2; dy = 1.7 * (Math.floor(i / 4) % 2 ? -1 : 1); }
      dy = Math.max(-3, Math.min(1.8, dy)); if (dy > 0.8) gap = Math.min(gap, 3);   // always reachable (a jump, at most with the dash)
      y = Math.max(-2, Math.min(10, y + dy));
      x += gap; slab(x, x + w, y, style === 'flat' || style === 'steps' ? rnd() < 0.6 : rnd() < 0.2);
      if (i > 0 && rnd() < 0.35 + level * 0.03) {
        const type = rnd() < 0.4 ? 'shoot' : level >= 4 && rnd() < 0.35 ? 'phase' : 'drone';
        en.push({ type, x: x + w / 2, y: y + (type === 'shoot' ? 1.3 : 2.6) });
      }
      x += w;
    }
    x += 2; slab(x, x + 15, y, true);
    const core = { x: x + 10.5, y: y + 2.6 };
    en.push({ type: 'drone', x: x + 6, y: y + 3 }, { type: level >= 5 ? 'phase' : 'drone', x: x + 9, y: y + 4.5 });
    const ys = P.map(p => p.y1);
    return { P, en, core, end: x + 15, style, minY: Math.min(...ys), maxY: Math.max(...ys) };
  }
  function genBossFold() {
    const P = [], slab = (x0, x1, top, pillar) => P.push({ x0, x1, y0: pillar ? top - 16 : top - 0.9, y1: top });
    slab(-12, 44, 0, true);
    [[5, 9, 3.2], [15, 19, 3.2], [25, 29, 3.2], [35, 39, 3.2], [10, 14, 6.2], [20, 24, 6.2], [30, 34, 6.2]].forEach(([a, b, y]) => slab(a, b, y, false));
    return { P, en: [], core: { x: 0, y: -99 }, end: 44, style: 'boss', minY: 0, maxY: 6.2, bx: 17, by: 8.4, bw: 14 };
  }
  function foldMesh(Fd, slot) {
    const v = [], push = (p, n, uv, inf) => v.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], inf[0], inf[1], inf[2], 0);
    const quad = (a, b, c, d, n, ua, ub, uc, ud, inf) => { push(a, n, ua, inf); push(b, n, ub, inf); push(c, n, uc, inf); push(a, n, ua, inf); push(c, n, uc, inf); push(d, n, ud, inf); };
    const Z0 = -1.4, Z1 = 1.4;
    for (const q of Fd.P) {
      const { x0, x1, y0, y1 } = q, h = y1 - y0;
      quad([x0, y1, Z0], [x0, y1, Z1], [x1, y1, Z1], [x1, y1, Z0], [0, 1, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0, slot]);   // the top (the room's floor pattern)
      quad([x0, y0, Z1], [x1, y0, Z1], [x1, y1, Z1], [x0, y1, Z1], [0, 0, 1], [x0, 0], [x1, 0], [x1, h], [x0, h], [h, 2, slot]);   // the front (its wall pattern)
      quad([x0, y0, Z0], [x0, y0, Z1], [x0, y1, Z1], [x0, y1, Z0], [-1, 0, 0], [Z0, 0], [Z1, 0], [Z1, h], [Z0, h], [h, 2, slot]);
      quad([x1, y0, Z1], [x1, y0, Z0], [x1, y1, Z0], [x1, y1, Z1], [1, 0, 0], [Z1, 0], [Z0, 0], [Z0, h], [Z1, h], [h, 2, slot]);
      quad([x0, y0, Z0], [x1, y0, Z0], [x1, y0, Z1], [x0, y0, Z1], [0, -1, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 1, slot]);
    }
    const X0 = -18, X1 = Fd.end + 14, Y0 = Fd.minY - 18, Y1 = Fd.maxY + 16, BZ = -6;   // far behind: one huge wall with the pattern
    quad([X0, Y0, BZ], [X1, Y0, BZ], [X1, Y1, BZ], [X0, Y1, BZ], [0, 0, 1], [X0, 0], [X1, 0], [X1, Y1 - Y0], [X0, Y1 - Y0], [Y1 - Y0, 4, slot]);
    return new Float32Array(v);
  }
  function bfs(grid, W, H, sx, sy) {
    const d = new Int32Array(W * H).fill(1e9), q = new Int32Array(W * H); let h = 0, t = 0;
    const s = sy * W + sx; if (grid[s]) return d;
    d[s] = 0; q[t++] = s;
    while (h < t) { const c = q[h++], x = c % W, y = (c / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const i = ny * W + nx; if (grid[i] || d[i] <= d[c] + 1) continue; d[i] = d[c] + 1; q[t++] = i; } }
    return d;
  }
  // the level → one mesh: floors, ceilings, walls up to each cell's ceiling, and «lintels» where a ceiling steps down
  function levelMesh(M) {
    const { W, H, grid, ceil, rid } = M, v = [];
    const slot = i => (rid[i] < 0 ? CORR : Math.min(14, rid[i]));
    const push = (p, n, uv, inf) => v.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], inf[0], inf[1], inf[2], 0);
    const quad = (a, b, c, d, n, ua, ub, uc, ud, inf) => { push(a, n, ua, inf); push(b, n, ub, inf); push(c, n, uc, inf); push(a, n, ua, inf); push(c, n, uc, inf); push(d, n, ud, inf); };
    const solidAt = (x, y) => x < 0 || y < 0 || x >= W || y >= H || grid[y * W + x] === 1;
    // a wall from y = lo up to hi, cut in bands 2 high (the heights are all even): every vertical edge then has its vertices at the
    // same heights as the faces beside it, so when the deep levels warp the structure no T-junction opens a crack
    const wall = (A, B, n, along, lo, hi, inf) => { for (let y0 = lo; y0 < hi - 0.01; y0 = Math.min(hi, Math.floor(y0 / 2 + 1e-6) * 2 + 2)) { const y1 = Math.min(hi, Math.floor(y0 / 2 + 1e-6) * 2 + 2); quad([A[0], y0, A[1]], [A[0], y1, A[1]], [B[0], y1, B[1]], [B[0], y0, B[1]], n, [along[0], y0 - lo], [along[0], y1 - lo], [along[1], y1 - lo], [along[1], y0 - lo], inf); } };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (grid[i]) continue;
      const x0 = x * CS, x1 = x0 + CS, z0 = y * CS, z1 = z0 + CS, h = ceil[i], s = slot(i);
      quad([x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [0, 1, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0, s]);
      quad([x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1], [0, -1, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 1, s]);
      // the four sides: [neighbour dx, dy, face corners from → to (looking from this cell), normal]
      const sides = [[0, -1, [x1, z0], [x0, z0], [0, 0, 1]], [0, 1, [x0, z1], [x1, z1], [0, 0, -1]], [-1, 0, [x0, z0], [x0, z1], [1, 0, 0]], [1, 0, [x1, z1], [x1, z0], [-1, 0, 0]]];
      for (const [dx, dy, A, B, n] of sides) {
        const along = dx === 0 ? [A[0], B[0]] : [A[1], B[1]];
        // counter-clockwise seen from inside this cell (the back faces are culled)
        if (solidAt(x + dx, y + dy)) {
          wall(A, B, n, along, 0, h, [h, 2, s]);
        } else {
          const hn = ceil[(y + dy) * W + x + dx];
          if (hn < h - 0.01) wall(A, B, n, along, hn, h, [h - hn, 3, s]);
        }
      }
    }
    return new Float32Array(v);
  }

  /* ═══════════════ the game ═══════════════ */
  const GAME = {
    id: 'nucleo', solo: true, title: tr('Núcleo', 'Core'), tag: tr('Acción', 'Action'),
    desc: tr('Apagá los núcleos de una estructura de neón y escapá.', 'Shut down the cores of a neon structure and get out.'),
    how: tr('Destruí todos los núcleos del nivel y llegá a la salida.\n• Compu: W A S D moverte · mouse mirar · clic disparar · Shift impulso · Q armas · Esc pausa · M sonido.\n• Celular: palanca para moverte · arrastrá a la derecha para mirar · botones para disparar, impulso y ⇄ arma.\n• Joystick: palancas para moverte y mirar · RT disparar · LT o B impulso · A saltar y hablar · LB/RB armas.\n• Armas: Pulso (rápido) y Abanico (fuerte de cerca). En los niveles aparecen el Rayo y el Rebote.\n• Enemigos: rojos te persiguen, naranjas disparan, amarillos se parten, violetas atraviesan paredes. Cada 5 niveles, un jefe.\n• Al pasar de nivel elegís una mejora. Salas secretas: dispará donde brilla un dibujo tenue.\n• Desde el nivel 3, los portales magenta llevan a un mundo de costado: A D moverte, W o Espacio saltar, S agacharte.\n• Si alguien no ataca, acercate y apretá E para hablar.\n• En red (2 a 4): Cooperativo, juntos contra la estructura · Versus, todos contra todos hasta 10 bajas.', 'Destroy every core in the level and reach the exit.\n• Computer: W A S D move · mouse look · click shoot · Shift dash · Q weapons · Esc pause · M sound.\n• Phone: stick to move · drag on the right to look · buttons to shoot, dash and ⇄ weapon.\n• Gamepad: sticks to move and look · RT shoot · LT or B dash · A jump and talk · LB/RB weapons.\n• Weapons: Pulse (fast) and Fan (strong up close). The Beam and the Bounce turn up in the levels.\n• Enemies: red ones chase you, orange ones shoot, yellow ones split, purple ones go through walls. Every 5 levels, a boss.\n• After each level you pick an upgrade. Secret rooms: shoot where a faint drawing glows.\n• From level 3, magenta portals lead to a sideways world: A D move, W or Space jump, S crouch.\n• If someone doesn’t attack, get close and press E to talk.\n• Online (2 to 4): Co-op, together against the structure · Versus, free-for-all to 10 kills.'),
    get brief() {   // the start screen: just enough to begin, for the device in hand; the rest is behind «?»
      const t = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
      return tr('Destruí los núcleos y llegá a la salida. ' + (t ? 'Palanca para moverte, arrastrá para mirar, botones para disparar.' : 'W A S D y mouse; clic para disparar.'),
        'Destroy the cores and reach the exit. ' + (t ? 'Stick to move, drag to look, buttons to shoot.' : 'W A S D and mouse; click to shoot.'));
    },
    better: 'high', fmt: n => Number(n).toLocaleString(J.LOCALE),
    options: [['libre', tr('Partida', 'Run')], ['hoy', tr('Semilla del día', 'Daily seed')], ['semana', tr('Desafío semanal', 'Weekly challenge')], ['multi', tr('En red', 'Online')], ['visual', tr('Modo visual', 'Visual mode')]], dayOption: 'hoy',
    startNote(flag) {   // #nucleo/s<code>: a friend's seed · #nucleo/dia: today's seed
      const m = flag !== 'semana' && /^s([0-9a-z]{1,8})$/i.exec(flag || ''), p = el('p', 'jg-note'), mm = /^m([a-z]{4})$/i.exec(flag || '');
      if (mm) { p.textContent = tr(`Te invitaron a la sala ${mm[1].toUpperCase()}: Núcleo en red`, `You were invited to room ${mm[1].toUpperCase()}: Core online`); return { option: 'multi', el: p }; }
      if (m) { p.textContent = tr(`Semilla compartida ${m[1].toUpperCase()}: el mismo mapa que jugó quien te pasó el link`, `Shared seed ${m[1].toUpperCase()}: the same map whoever sent you the link played`); return { option: 's' + m[1].toLowerCase(), el: p }; }
      const wm = /^w(\d{4}-\d{1,2})\.([0-9a-z]{1,8})\.(\d{1,3})\.(.{1,40})$/i.exec(flag || '');
      if (wm) {   // a friend's weekly result: beat it
        const nm = cleanName(decodeURIComponent(wm[4]).replace(/_/g, ' ')) || '?', sc = parseInt(wm[2], 36) || 0, lv = +wm[3];
        if (wm[1] === weekKey()) {
          const Wk = weekStore(), r = Wk.rivals.find(x => x.n === nm); if (r) { if (sc > r.s) { r.s = sc; r.l = lv; } } else Wk.rivals.push({ n: nm, s: sc, l: lv }); J.save();
          p.textContent = tr(`${nm} hizo ${sc.toLocaleString(J.LOCALE)} puntos (nivel ${lv}) en el desafío de esta semana: superalo`, `${nm} scored ${sc.toLocaleString(J.LOCALE)} points (level ${lv}) in this week’s challenge: beat it`);
        } else p.textContent = tr('Ese desafío semanal ya terminó: este es el de esta semana', 'That weekly challenge is over: this is this week’s');
        return { option: 'semana', el: p };
      }
      if (flag === 'semana') { p.textContent = tr('Desafío semanal: el mismo mapa para todos hasta el domingo', 'Weekly challenge: the same map for everyone until Sunday'); return { option: 'semana', el: p }; }
      if (flag === 'dia') { p.textContent = tr('Semilla del día: hoy todos juegan el mismo mapa', 'Daily seed: today everyone plays the same map'); return { option: 'hoy', el: p }; }
      p.textContent = tr('Partida: mapa nuevo · Semilla del día: el mismo para todos · En red: de 2 a 4 · Modo visual: juega solo, para mirar · Semanal: el mismo mapa toda la semana, con ranking entre amigos', 'Run: a new map · Daily seed: the same for everyone · Online: 2 to 4 · Visual mode: it plays itself, to watch · Weekly: the same map all week, with a ranking among friends');
      const N = metaStore(); if (N.frag || Object.keys(N.meta).length) p.append(el('span', 'nc-mnote', tr(` ◆ ${N.frag} fragmentos para el taller (se ve al terminar una partida)`, ` ◆ ${N.frag} shards for the workshop (shown when a run ends)`)));
      return { el: p };
    },
    start: ctx => run(ctx),
  };
  J.GAMES.push(GAME);
  try { if (J.store.best.nucleo !== undefined && J.store.best['nucleo:libre'] === undefined) { J.store.best['nucleo:libre'] = J.store.best.nucleo; J.save(); } } catch (e) { /* an old record */ }
  if (J.route && /^#nucleo/.test(location.hash)) J.route();   // the page was opened at #nucleo before this file loaded

  const hostOwners = new WeakMap(), liveHosts = new Set();
  let hostSweep = 0;
  function makeHost(seedStr) {
    const ctx = { host: { w: 640, h: 360 }, option: 'visual', rnd: J.mulberry(J.hashStr('nucleo:' + seedStr)), test: {}, stage: document.createElement('div'), hud() {}, done() {} };
    let cleanup = null;
    try { cleanup = run(ctx); } catch (e) { return null; }
    if (!ctx.tick) { try { cleanup && cleanup(); } catch (e) { /* gone */ } return null; }   // (no WebGL 2)
    const H = { ctx, seedStr, lastT: null, n: 0, used: 0, err: null, free() { try { cleanup(); } catch (e) { /* gone */ } liveHosts.delete(H); if (H.owned) H.owned.delete(H.key); } };
    liveHosts.add(H); return H;
  }
  function hostSource(owner, key, time, w, h, mods = {}) {
    let m = hostOwners.get(owner); if (!m) hostOwners.set(owner, (m = new Map()));
    const seedStr = String(mods.seed || '1');
    let H = m.get(key);
    if (H && (H.seedStr !== seedStr || H.err)) { H.free(); H = null; }
    if (!H) { H = makeHost(seedStr); if (!H) return null; H.owned = m; H.key = key; m.set(key, H); }
    const now = performance.now(); H.used = now;
    if (now - hostSweep > 2000) { hostSweep = now; liveHosts.forEach(x => { if (now - x.used > 4000) x.free(); }); }
    const q = Math.max(0.25, Math.min(1, +mods.q || 0.75));
    H.ctx.host.w = Math.max(64, Math.round(w * q)); H.ctx.host.h = Math.max(64, Math.round(h * q));
    if (time !== H.lastT) {
      const dt = H.lastT === null ? 1 / 60 : Math.max(0, Math.min(0.05, time - H.lastT)) * (mods.speed === undefined ? 1 : Math.max(0, mods.speed));
      H.lastT = time;
      try { H.ctx.tick(dt, mods); } catch (e) { H.err = e; return null; }
      H.n++;
    }
    const c = H.ctx.canvas; return c.width ? { canvas: c, aspect: c.width / c.height, n: H.n } : null;
  }
  window.PudrusNucleo = { source: hostSource, run };

  function run(ctx) {
    if (ctx.option === 'multi' && !ctx.net && !ctx.host) {   // online: the room first (nucleo-net.js), then this same game with the room's seed
      if (!window.NucleoNet) { ctx.stage.append(el('p', 'jg-dwait', tr('No se pudo cargar el modo en red.', 'Could not load the online mode.'))); return () => {}; }
      return window.NucleoNet.lobby(ctx, net => run({ ...ctx, net }));
    }
    const stage = ctx.stage, HOST = ctx.host || null, DEMO = !!HOST || ctx.option === 'visual';   // HOST: drawn into NODRUS, frame by frame; DEMO: it plays itself
    stage.classList.add('nc-stage');
    const wrap = el('div', 'nc-wrap'), cv = el('canvas', 'nc-cv');
    wrap.append(cv); stage.append(wrap);
    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) { wrap.append(el('p', 'nc-msg', tr('Este navegador no tiene WebGL 2: Núcleo no puede correr acá.', 'This browser has no WebGL 2: Core can’t run here.'))); return () => stage.classList.remove('nc-stage'); }
    const hdr = !!gl.getExtension('EXT_color_buffer_float');
    const touch = !HOST && /[?&]nctouch=1/.test(location.search) || !HOST && (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches);   // a laptop with a touch screen still has its mouse

    /* ── GL resources ── */
    function prog(vs, fs) {
      const p = gl.createProgram();
      [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, src]) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('Núcleo shader:', gl.getShaderInfoLog(s)); gl.attachShader(p, s); });
      gl.linkProgram(p);
      const L = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i), name = u.name.replace(/\[0\]$/, ''); L[name] = gl.getUniformLocation(p, u.name); }
      return { p, L };
    }
    const P = { level: prog(LEVEL_VS, LEVEL_FS), ent: prog(ENT_VS, ENT_FS), pts: prog(PTS_VS, PTS_FS), bright: prog(QUAD_VS, BRIGHT_FS), blur: prog(QUAD_VS, BLUR_FS), comp: prog(QUAD_VS, COMP_FS), echo: prog(QUAD_VS, ECHO_FS) };
    const emptyVao = gl.createVertexArray();
    function meshVao(data, layout) {   // layout: [[loc, size], …] (floats, interleaved)
      const vao = gl.createVertexArray(), buf = gl.createBuffer(), stride = layout.reduce((s, l) => s + l[1], 0) * 4;
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      let off = 0; layout.forEach(([loc, sz]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, sz, gl.FLOAT, false, stride, off); off += sz * 4; });
      gl.bindVertexArray(null);
      return { vao, buf, n: data.length / (stride / 4) };
    }
    const ENTL = [[0, 3], [1, 3], [2, 4]];
    const MESH = { octa: meshVao(new Float32Array(octa()), ENTL), cube: meshVao(new Float32Array(box(1, 1, 1).v), ENTL), ico: meshVao(new Float32Array(icosa()), ENTL),
      ring: meshVao(new Float32Array(ring(1, 0.12, 40)), ENTL), plus: meshVao(new Float32Array(plus()), ENTL), gun: meshVao(new Float32Array(gun()), ENTL),
      avatar: meshVao(new Float32Array(avatar()), ENTL), fan: meshVao(new Float32Array(fan()), ENTL), beamgun: meshVao(new Float32Array(beamgun()), ENTL), bouncer: meshVao(new Float32Array(bouncer()), ENTL),
      thigh: meshVao(new Float32Array(limb(0.075, 0.42, 0.075)), ENTL), shin: meshVao(new Float32Array(limb(0.065, 0.42, 0.065)), ENTL),
      uarm: meshVao(new Float32Array(limb(0.06, 0.3, 0.06)), ENTL), farm: meshVao(new Float32Array(limb(0.052, 0.28, 0.052)), ENTL),
      torso: meshVao(new Float32Array(box(0.19, 0.3, 0.12, 0, 0.3, 0).v), ENTL), head: meshVao(new Float32Array(box(0.14, 0.15, 0.14, 0, 0.17, 0).v), ENTL),
      hand: meshVao(new Float32Array(box(0.045, 0.05, 0.055).v), ENTL) };
    let levelGL = null;
    // the particles (sparks, shots, orbs): one dynamic buffer
    const PMAX = 6000, pData = new Float32Array(PMAX * 8), pVao = gl.createVertexArray(), pBuf = gl.createBuffer();
    gl.bindVertexArray(pVao); gl.bindBuffer(gl.ARRAY_BUFFER, pBuf); gl.bufferData(gl.ARRAY_BUFFER, pData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.bindVertexArray(null);
    // render targets: the picture in HDR, and two small ones for the bloom
    const RT = { w: 0, h: 0 };
    function tex(w, h) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    function fbo(t, depth) {
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      return f;
    }
    function ensureRT(w, h) {
      if (RT.w === w && RT.h === h) return;
      if (RT.main) { [RT.main, RT.a, RT.b, ...RT.e].forEach(t => gl.deleteTexture(t)); [RT.fMain, RT.fa, RT.fb, ...RT.fe].forEach(f => gl.deleteFramebuffer(f)); gl.deleteRenderbuffer(RT.depth); }
      RT.w = w; RT.h = h; RT.qw = Math.max(2, w >> 2); RT.qh = Math.max(2, h >> 2);
      RT.depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, RT.depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      RT.main = tex(w, h); RT.fMain = fbo(RT.main, RT.depth);
      RT.a = tex(RT.qw, RT.qh); RT.fa = fbo(RT.a); RT.b = tex(RT.qw, RT.qh); RT.fb = fbo(RT.b);
      RT.e = [tex(w, h), tex(w, h)]; RT.fe = RT.e.map(t => fbo(t)); RT.ec = 0;   // the echo (deep levels): two pictures that take turns
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    /* ── sound: a tiny synth (effects) and a generated soundtrack that rises with the fight ── */
    const MUTE_KEY = 'pudrus_nucleo_mute';
    let muted = false; try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { /* private mode */ }
    const OPT_KEY = 'pudrus_nucleo_opts', OPT0 = { sensT: 1, sensM: 1, sensP: 1, invY: false, aimT: 1, autoFire: false, fov: 76, vol: 1, mus: 1, sfx: 1, shake: 1, psyFx: 1, quality: 'auto', btn: 1 };
    const O = { ...OPT0 }; try { Object.assign(O, JSON.parse(localStorage.getItem(OPT_KEY) || '{}')); } catch (e) { /* private mode */ }
    const saveOpts = () => { try { localStorage.setItem(OPT_KEY, JSON.stringify(O)); } catch (e) { /* private mode */ } };
    const lookSens = () => (touch ? 0.0042 * O.sensT : 0.0022 * O.sensM), FOV = () => O.fov * Math.PI / 180;
    let A = null, master = null, sfx = null, mus = null, noiseBuf = null, echo = null, echoFb = null, echoWet = null;
    function audio() {
      if (A) return A;
      try {
        A = new (window.AudioContext || window.webkitAudioContext)();
        const comp = A.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.connect(A.destination);
        master = A.createGain(); master.gain.value = muted ? 0 : 0.7 * O.vol; master.connect(comp);
        sfx = A.createGain(); sfx.gain.value = 0.9 * O.sfx; sfx.connect(master);
        mus = A.createGain(); mus.gain.value = 0.32 * O.mus; mus.connect(master);
        // an echo on the music: it grows with the psychedelia (and in the folds)
        echo = A.createDelay(1.5); echo.delayTime.value = 60 / 124 * 0.75; echoFb = A.createGain(); echoFb.gain.value = 0.15; echoWet = A.createGain(); echoWet.gain.value = 0.05;
        mus.connect(echo); echo.connect(echoFb).connect(echo); echo.connect(echoWet).connect(master);
        noiseBuf = A.createBuffer(1, A.sampleRate, A.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { A = null; }
      return A;
    }
    function osc(type, f0, f1, dur, vol, out = sfx, t = A.currentTime) {
      const o = A.createOscillator(), g = A.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
    }
    function noise(dur, vol, type, f0, f1, out = sfx, t = A.currentTime, q = 0.8) {
      const s = A.createBufferSource(), f = A.createBiquadFilter(), g = A.createGain();
      s.buffer = noiseBuf; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
    }
    const SND = {
      shot() { osc('square', 1400, 260, 0.08, 0.07); noise(0.05, 0.12, 'highpass', 3000, 3000); },
      hit() { osc('triangle', 520, 180, 0.07, 0.12); },
      boom(big) { noise(big ? 1.1 : 0.45, big ? 0.7 : 0.4, 'lowpass', big ? 1800 : 2400, 60); osc('sine', big ? 110 : 150, 30, big ? 0.9 : 0.35, big ? 0.6 : 0.35); },
      hurt() { osc('sawtooth', 220, 70, 0.25, 0.18); noise(0.15, 0.2, 'bandpass', 900, 300); },
      pickup() { osc('sine', 660, 660, 0.09, 0.15); setTimeout(() => A && osc('sine', 990, 990, 0.14, 0.15), 70); },
      dash() { noise(0.22, 0.25, 'bandpass', 400, 2400, sfx, A.currentTime, 2); },
      orb() { osc('sine', 300, 600, 0.18, 0.08); },
      fold() { osc('sine', 1400, 90, 0.7, 0.18); osc('triangle', 90, 900, 0.7, 0.1); noise(0.6, 0.18, 'bandpass', 300, 3000, sfx, A.currentTime, 2); },
      jump() { osc('square', 260, 520, 0.09, 0.05); },
      zap() { osc('sawtooth', 900 + Math.random() * 300, 500, 0.06, 0.03); },
      ping() { osc('triangle', 1500 + Math.random() * 400, 900, 0.07, 0.05); },
      clang() { osc('square', 300, 280, 0.09, 0.05); noise(0.06, 0.08, 'bandpass', 2400, 2400, sfx, A.currentTime, 4); },
      boss() { osc('sawtooth', 55, 55, 2.2, 0.25); osc('sawtooth', 55 * 1.5, 55 * 1.49, 2.2, 0.15); noise(1.8, 0.2, 'lowpass', 200, 1600); },
      beam() { osc('sawtooth', 70, 140, 0.6, 0.16); noise(0.6, 0.15, 'bandpass', 600, 2400, sfx, A.currentTime, 3); },
      burn() { noise(0.12, 0.12, 'bandpass', 1800, 900, sfx, A.currentTime, 2); osc('square', 120 + Math.random() * 40, 90, 0.1, 0.05); },
      warn() { osc('square', 880, 880, 0.08, 0.06); setTimeout(() => A && osc('square', 880, 880, 0.08, 0.06), 140); },
      fan() { noise(0.22, 0.32, 'lowpass', 4000, 300); osc('sawtooth', 220, 55, 0.2, 0.16); },
      swap() { osc('triangle', 700, 1100, 0.06, 0.06); setTimeout(() => A && osc('triangle', 1100, 1300, 0.05, 0.05), 60); },
      blink() { osc('sine', 1600, 180, 0.14, 0.09); noise(0.1, 0.08, 'bandpass', 2500, 600, sfx, A.currentTime, 3); },
      talk() { osc('triangle', 520 + Math.random() * 200, 520 + Math.random() * 200, 0.03, 0.025); },
      npc() { [0, 3, 7, 10, 14].forEach((s, i) => setTimeout(() => A && osc('sine', 330 * 2 ** (s / 12), 330 * 2 ** (s / 12), 0.5, 0.07), i * 120)); },
      core() { SND.boom(true); osc('sawtooth', 440, 40, 1.4, 0.2); },
      open() { [0, 4, 7, 12].forEach((s, i) => setTimeout(() => A && osc('triangle', 440 * 2 ** (s / 12), 440 * 2 ** (s / 12), 0.25, 0.14), i * 110)); },
      level() { [0, 7, 12, 19].forEach((s, i) => setTimeout(() => A && osc('square', 220 * 2 ** (s / 12), 220 * 2 ** (s / 12), 0.2, 0.08), i * 90)); },
    };
    const play = (k, ...a) => { if (A && !muted && A.state === 'running') try { SND[k](...a); } catch (e) { /* ignore */ } };
    // the soundtrack: 124 bpm; kick and bass always, hats and an arpeggio as the fight heats up
    const MU = { next: 0, step: 0, int: 0, roots: [0, -2, 3, -5] };
    const SCALES = { pent: [0, 3, 5, 7, 10], phryg: [0, 1, 4, 5, 7, 8, 10], whole: [0, 2, 4, 6, 8, 10] };
    function musicTick() {
      if (!A || A.state !== 'running' || muted) return;
      const style = S.boss && S.boss.alive && S.boss.awake ? 'boss' : S.mode === 'fold' ? 'fold' : 'level', psy = S.psy || 0;
      const bpm = style === 'fold' ? 138 : style === 'boss' ? 142 : 124 + psy * 8 + [0, -12, 6, -6][zoneOf(S.level)], t0 = A.currentTime, sp = 60 / bpm / 4;
      if (echo) {
        echo.delayTime.setTargetAtTime(60 / bpm * (style === 'fold' ? 0.5 : 0.75), t0, 0.3);
        echoFb.gain.setTargetAtTime(Math.min(0.62, 0.12 + psy * 0.42 + (style === 'fold' ? 0.12 : 0)), t0, 0.5);
        echoWet.gain.setTargetAtTime(0.04 + psy * 0.42 + (style === 'fold' ? 0.18 : 0) + [0, 0.18, 0.06, 0.22][zoneOf(S.level)], t0, 0.5);
      }
      // deeper = stranger scales: pentatonic → phrygian → whole tone
      const sc = psy <= 0.8 && zoneOf(S.level) === 3 ? SCALES.phryg : psy > 0.8 ? SCALES.whole : psy > 0.45 ? SCALES.phryg : SCALES.pent;
      const note = deg => { const n = sc.length, d = ((deg % n) + n) % n; return 2 ** ((sc[d] + 12 * Math.floor(deg / n)) / 12); };
      if (MU.next < t0) MU.next = t0 + 0.05;
      while (MU.next < t0 + 0.12) {
        const s = MU.step, st = s & 15, bar = s >> 4, t = MU.next, root = 55 * 2 ** (MU.roots[(bar >> 1) & 3] / 12), I = MU.int;
        if (style === 'fold') {   // in a fold: quicker, square-wave arpeggios, like an old console
          if (st % 4 === 0) osc('sine', 160, 45, 0.2, 0.5, mus, t);
          if (st % 4 === 2) noise(0.04, 0.06, 'highpass', 8000, 8000, mus, t);
          const ar = note([0, 2, 4, 7, 4, 2, 5, 3][st & 7] + ((bar & 2) ? 2 : 0)); osc('square', root * 4 * ar, root * 4 * ar, 0.07, 0.035, mus, t);
          if (st % 2 === 0) { const b = root * (st % 8 === 0 ? 1 : 2); osc('square', b, b, 0.1, 0.07, mus, t); }
        } else if (style === 'boss') {   // the Great Core: drums, a driving bass, sawtooth arpeggios
          if (st % 4 === 0) osc('sine', 150, 40, 0.3, 0.62, mus, t);
          if (st === 4 || st === 12) noise(0.14, 0.2, 'bandpass', 1800, 900, mus, t, 1.2);
          noise(0.03, st % 2 ? 0.03 : 0.05, 'highpass', 7500, 7500, mus, t);
          if (st % 2 === 0) { const b = root * (st % 4 === 0 ? 1 : 2); osc('sawtooth', b, b, 0.12, 0.13, mus, t); }
          const ar = note([0, 3, 1, 4, 2, 5, 3, 6][st & 7]); osc('sawtooth', root * 4 * ar, root * 4 * ar, 0.07, 0.03, mus, t);
        } else {
          if (st % 4 === 0) { osc('sine', 140, 42, 0.28, 0.55, mus, t); }
          if (st % 4 === 2) { const b = root * (st === 14 ? 2 : 1); osc('sawtooth', b, b, 0.16, 0.16, mus, t); }
          if (st % 2 === 1 && I > 0.15) osc('sawtooth', root * 2, root * 2, 0.09, 0.05 + 0.08 * I, mus, t);
          if (I > 0.3 && st % 2 === 0) noise(0.04, 0.05 * I, 'highpass', 7000, 7000, mus, t);
          if (I > 0.3 && st % 4 === 2) noise(0.14, 0.05 * I, 'highpass', 6000, 6000, mus, t);
          if (I > 0.6) { const ar = note([0, 2, 4, 6, 7, 4, 2, 6][st & 7]); osc('square', root * 4 * ar, root * 4 * ar, 0.08, 0.035 * I, mus, t); }
          if (st === 0 && bar % 4 === 0) osc('triangle', root * 4, root * 4, 3.5, 0.03, mus, t);
          // deep levels: stray bells, slightly out of tune
          if (psy > 0.25 && st % 3 === 0 && Math.random() < psy * 0.45) { const f = root * 8 * note(Math.floor(Math.random() * 9)) * (1 + (Math.random() - 0.5) * 0.03 * psy); osc('sine', f, f * (1 + (Math.random() - 0.5) * 0.04 * psy), 0.35, 0.025 + 0.02 * psy, mus, t); }
        }
        MU.next += sp; MU.step++;
      }
    }
    function setMute(m) { muted = m; try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch (e) { /* private mode */ } if (master) master.gain.value = m ? 0 : 0.7 * O.vol; muteBtn.textContent = m ? '🔇' : '🔊'; }

    /* ── HUD (DOM over the picture) ── */
    const hudEl = el('div', 'nc-hud');
    const cross = el('div', 'nc-cross'), hpBox = el('div', 'nc-hp'), hpFill = el('i'), hpNum = el('b'), dashBar = el('div', 'nc-dash'), dashFill = el('i');
    hpBox.append(el('span', null, tr('Energía', 'Energy')), el('div', 'bar'), hpNum); hpBox.querySelector('.bar').append(hpFill); dashBar.append(dashFill);
    const coresEl = el('div', 'nc-cores'), toastEl = el('div', 'nc-toast'), mapCv = el('canvas', 'nc-map'), bigEl = el('div', 'nc-big');
    const tools = el('div', 'nc-tools'), muteBtn = el('button', 'nc-tool', muted ? '🔇' : '🔊'), fsBtn = el('button', 'nc-tool', '⛶'), pauseBtn = el('button', 'nc-tool', 'Ⅱ'), optBtn = el('button', 'nc-tool', '⚙');
    muteBtn.title = tr('Sonido (M)', 'Sound (M)'); fsBtn.title = tr('Pantalla completa', 'Full screen'); pauseBtn.title = tr('Pausa', 'Pause'); optBtn.title = tr('Opciones', 'Options');
    tools.append(pauseBtn, muteBtn, fsBtn, optBtn);
    mapCv.width = 150; mapCv.height = 150;
    const pauseEl = el('div', 'nc-pause'); pauseEl.hidden = true;
    const promptEl = el('button', 'nc-prompt'), talkEl = el('div', 'nc-talk'), talkName = el('b'), talkText = el('p'), talkHint = el('small');
    talkEl.append(talkName, talkText, talkHint); talkEl.hidden = true; promptEl.hidden = true;
    hudEl.append(cross, hpBox, dashBar, coresEl, toastEl, mapCv, bigEl, promptEl, talkEl);
    const optsEl = el('div', 'nc-opts'); optsEl.hidden = true;
    wrap.append(hudEl, pauseEl, tools, optsEl);
    let toastT = 0;
    function toast(msg, s = 2.2) { toastEl.textContent = msg; toastEl.classList.add('on'); toastT = s; }
    function big(msg, sub) { bigEl.innerHTML = ''; bigEl.append(el('b', null, msg)); if (sub) bigEl.append(el('small', null, sub)); bigEl.classList.add('on'); }
    // touch controls
    const tc = touch && !DEMO ? el('div', 'nc-touch') : null;
    let stick = null, look = null; const fireBtn = el('button', 'nc-fire', '◉'), dashBtn = el('button', 'nc-dashbtn', '»'), jumpBtn = el('button', 'nc-jumpbtn', '▲'), swapBtn = el('button', 'nc-swapbtn', '⇄'), stickEl = el('div', 'nc-stick'), knob = el('i');
    if (tc) { stickEl.append(knob); tc.append(stickEl, fireBtn, dashBtn, jumpBtn, swapBtn); wrap.append(tc); }
    const weaponEl = el('div', 'nc-weapon'); hudEl.append(weaponEl);
    const bossEl = el('div', 'nc-boss'), bossFill = el('i'); bossEl.append(el('span', null, tr('Gran Núcleo', 'Great Core')), el('div', 'bar')); bossEl.querySelector('.bar').append(bossFill); bossEl.hidden = true; hudEl.append(bossEl);
    jumpBtn.hidden = true;
    if (DEMO) hudEl.classList.add('demo');   // the visual mode: only the picture (and the pause / sound / full screen buttons)

    /* ── state ── */
    // online (ctx.net, from nucleo-net.js): the host keeps the world; a guest shows it and moves its own body
    const NET = ctx.net || null, VS = !!NET && NET.mode === 'vs', NHOST = !!NET && NET.role === 'host', GUEST = !!NET && NET.role === 'guest', VS_GOAL = 10;
    const shared = ctx.flag !== 'semana' && /^s([0-9a-z]{1,8})$/i.exec(ctx.flag || ''), mode = NET ? NET.mode : shared ? 'seed' : ctx.option === 'hoy' ? 'hoy' : ctx.option === 'semana' ? 'semana' : 'libre';
    const seed = NET ? NET.seed >>> 0 : shared ? parseInt(shared[1], 36) >>> 0 : HOST ? Math.floor(ctx.rnd() * 4294967296) : mode === 'hoy' ? J.hashStr(J.dayKey() + ':nucleo') : mode === 'semana' ? J.hashStr(weekKey() + ':nucleo-semana') : Math.floor(ctx.rnd() * 4294967296);
    const seedCode = seed.toString(36).toUpperCase();
    const S = { level: 1, score: 0, kills: 0, hp: 100, t: 0, time: 0, demo: DEMO, levelT: 0, noGun: false, state: 'play', M: null, psy: 0, errat: 0, npc: null, canTalk: false, talk: null, mode: '3d', portal: null, fold: null, fx: 0, enemies: [], bolts: [], orbs: [], parts: [], flashes: [], pickups: [], cores: [], exit: null, seen: null, roomGlow: [], flow: null, flowCell: -1, endT: 0, eid: 0, oid: 0, pid: 0, lastBy: '' };
    const pl = { x: 0, z: 0, vx: 0, vz: 0, yaw: 0, pitch: 0, dashT: 0, dashCd: 0, hurtT: 0, shake: 0, fireCd: 0, recoil: 0, bob: 0, roll: 0, fov: 1.32, weapon: 0, swap: 0, owned: [true, true, false, false], beamT: 0, up: {}, lastHurt: -9, dashMax: 0.9, dashId: 0 };
    const MP = mode === 'libre' && !NET && !DEMO ? metaStore().meta : {}, mN = id => MP[id] || 0;   // the workshop's upgrades
    if (mN('rayo')) pl.owned[2] = true; if (mN('rebote')) pl.owned[3] = true;
    const zoneOf = l => (VS ? 0 : Math.floor((l - 1) / 5) % 4);
    const K = {}; let firing = false, mx = 0, my = 0;
    const EYE = 1.6;
    function isSolid(i, j) { const M = S.M; return i < 0 || j < 0 || i >= M.W || j >= M.H || M.grid[j * M.W + i] === 1; }
    const solidAt = (x, z) => isSolid(Math.floor(x / CS), Math.floor(z / CS));
    const ceilAt = (x, z) => { const M = S.M, i = Math.floor(x / CS), j = Math.floor(z / CS); return isSolid(i, j) ? 0 : M.ceil[j * M.W + i]; };
    function collide(o, r) {
      for (let it = 0; it < 2; it++) {
        const ci = Math.floor(o.x / CS), cj = Math.floor(o.z / CS);
        for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
          if (!isSolid(i, j)) continue;
          const x0 = i * CS, z0 = j * CS, nx = Math.max(x0, Math.min(o.x, x0 + CS)), nz = Math.max(z0, Math.min(o.z, z0 + CS));
          const dx = o.x - nx, dz = o.z - nz, d2 = dx * dx + dz * dz;
          if (d2 < r * r) {
            if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (r - d) / d; o.x += dx * k; o.z += dz * k; }
            else {   // the centre is inside the cell: out by the nearest side that leads to an open cell
              const opts = [[o.x - x0, -1, 0, i - 1, j], [x0 + CS - o.x, 1, 0, i + 1, j], [o.z - z0, 0, -1, i, j - 1], [z0 + CS - o.z, 0, 1, i, j + 1]].filter(q => !isSolid(q[3], q[4])).sort((a, b) => a[0] - b[0]);
              const q = opts[0] || [o.x - x0, -1, 0]; o.x += q[1] * (q[0] + r); o.z += q[2] * (q[0] + r);
            }
          }
        }
      }
    }
    function los(ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, n = Math.ceil(Math.hypot(dx, dz) / (CS * 0.25)); for (let i = 1; i < n; i++) { const t = i / n; if (solidAt(ax + dx * t, az + dz * t)) return false; } return true; }

    // the weapons: «Pulso» (fast, precise) and «Abanico» (a fan of 8, slow, devastating up close, pushes back)
    const WEAPONS = [
      { name: tr('Pulso', 'Pulse'), rate: 0.125, pellets: 1, spread: 0.012, speed: 48, life: 1.2, col: [0.3, 0.85, 1], hot: [0.7, 2.2, 3.4], shake: 0.06, recoil: 1, push: 0, mesh: 'gun', pvp: 9 },
      { name: tr('Abanico', 'Fan'), rate: 0.55, pellets: 8, spread: 0.14, speed: 44, life: 0.42, dmg: 1.7, coreDmg: 1.15, col: [1, 0.42, 0.85], hot: [3.2, 1.0, 2.6], shake: 0.28, recoil: 2.2, push: 4.5, mesh: 'fan', pvp: 7 },
      { name: tr('Rayo', 'Beam'), beam: true, rate: 0.1, range: 22, col: [0.35, 1, 0.55], hot: [1.0, 3.2, 1.6], shake: 0.012, recoil: 0.25, push: 0, mesh: 'beamgun', pvp: 4, find: tr('un rayo continuo: mantené apretado', 'a continuous beam: hold to fire') },
      { name: tr('Rebote', 'Bounce'), rate: 0.22, pellets: 1, spread: 0.01, speed: 28, life: 2.4, bounce: 4, col: [1, 0.85, 0.25], hot: [3.2, 2.6, 0.8], shake: 0.1, recoil: 1.3, push: 1.2, mesh: 'bouncer', pvp: 15, find: tr('rebota en paredes, piso y techo', 'it bounces off walls, floor and ceiling') },
    ];
    const BOSS_LIGHT = { core: [[1.6, 1.2, 0.6], [1.8, 0.8, 0.4], [2, 0.4, 0.5]], hive: [[1.6, 1.4, 0.3], [1.8, 1.1, 0.2], [2, 0.7, 0.2]], eye: [[1.4, 0.5, 0.9], [1.7, 0.35, 0.7], [2, 0.2, 0.5]], fold: [[1.4, 0.4, 1.6], [1.6, 0.3, 1.3], [2, 0.3, 0.8]] };
    const HP = { drone: 2, shoot: 4, split: 5, mini: 1, phase: 3 }, PTS = { drone: 100, shoot: 150, split: 200, mini: 50, phase: 180 };
    const COL = { drone: [1, 0.16, 0.24], shoot: [1, 0.55, 0.08], split: [1, 0.92, 0.2], mini: [1, 0.3, 0.3], phase: [0.8, 0.35, 1] };
    function spawnEnemy(type, x, z, awake) {
      const e = { type, x, z, y: type === 'shoot' ? 2.1 : 1.3, hp: HP[type] + Math.floor((S.level - 1) * (type === 'mini' ? 0 : 0.4)) + (zoneOf(S.level) === 2 && type !== 'mini' ? 1 : 0), r: type === 'mini' ? 0.3 : type === 'split' ? 0.55 : 0.45, awake: !!awake, cd: 1 + Math.random(), flash: 0, t: Math.random() * 10, vx: 0, vz: 0, seed: Math.random() * 100, calmT: 0, id: ++S.eid };
      S.enemies.push(e); return e;
    }
    function loadLevel() {
      const rnd = J.mulberry((seed + S.level * 7919) >>> 0), M = S.M = generate(VS ? 4 : S.level, rnd);   // (versus: one arena, the size of level 4)
      if (levelGL) { gl.deleteBuffer(levelGL.buf); gl.deleteVertexArray(levelGL.vao); }
      levelGL = meshVao(levelMesh(M), [[0, 3], [1, 3], [2, 2], [3, 4]]);
      S.enemies = []; S.bolts = []; S.orbs = []; S.parts = []; S.flashes = [];
      if (!GUEST && !VS) M.enemies.forEach(e => spawnEnemy(e.type, e.x, e.z, false));   // (a guest gets them from the host)
      S.pickups = GUEST ? [] : M.pickups.map(p => ({ ...p, t: Math.random() * 6, id: ++S.pid }));
      // a weapon you don't have yet (the Beam from level 2, the Bounce from level 3); missed, it comes back next level
      const nextW = pl.owned.indexOf(false);
      if (M.wspot && nextW >= 0 && S.level >= nextW) S.pickups.push({ ...M.wspot, t: 0, kind: 'weapon', w: nextW });
      // the Great Core
      S.boss = null; bossEl.hidden = true;
      if (S.demo) pl.owned = pl.owned.map(() => true);
      if (S.demo || NET) { if (M.bossKind === 'fold') { M.bossKind = 'hive'; M.portal = null; } if (M.portal) M.portal = null; }   // (no folds: the visual mode, and online)
      S.levelT = 0; AI.pfCell = -1; AI.stuckT = 0;
      if (M.arena > 0) S.boss = makeBoss(M);
      S.cores = M.coreRooms.map(k => { const r = M.rooms[k]; return { x: (r.cx + 0.5) * CS, z: (r.cy + 0.5) * CS, y: Math.min(2.2, r.hgt - 1.3), room: k, hp: 22 + S.level * 6, max: 22 + S.level * 6, alive: true, flash: 0, t: 0, calls: 0 }; });
      const er = M.rooms[M.exitRoom]; S.exit = { x: (er.cx + 0.5) * CS, z: (er.cy + 0.5) * CS, open: false, t: 0, room: M.exitRoom };
      S.roomGlow = M.rooms.map(() => 1); S.roomTarget = M.rooms.map(() => 1);
      S.seen = new Uint8Array(M.W * M.H); S.flowCell = -1;
      // deeper = stranger: the psychedelia (level 4 → 10) and how erratic the enemies get (level 3 → 9)
      S.psy = Math.max(0, Math.min(1, (S.level - 3) / 7)); S.errat = Math.max(0, Math.min(1, (S.level - 2) / 7));
      S.npc = M.npc && !NET ? { ...M.npc, t: 0, gone: false, fade: 1 } : null; S.canTalk = false; S.talk = null;
      S.secret = M.secret ? { ...M.secret, hits: 0, open: false, flash: 0 } : null; S.owl = null;
      // the fold: its course is laid out now (its core is one of this level's cores), its mesh when you go in
      S.mode = '3d'; S.fold = null; S.portal = null;
      if (M.portal && M.bossKind === 'fold' && S.boss) {   // the Greater Fold waits inside, through the arena's portal
        const Fd = genBossFold(); S.portal = { ...M.portal, F: Fd, done: false, t: 0, boss: true };
        Object.assign(S.boss, { x: Fd.bx, y: Fd.by, z: 0 });
      } else if (M.portal) {
        const Fd = genFold(S.level, J.mulberry((seed + S.level * 131) >>> 0), M.portal.pat);
        const c = S.cores.find(c => c.room === M.portal.room);
        if (c) { Object.assign(c, { fold: true, x: Fd.core.x, y: Fd.core.y, z: 0, hp: 12 + S.level * 3, max: 12 + S.level * 3 });   // a shorter fight: getting there is the challenge
         S.portal = { ...M.portal, F: Fd, done: false, t: 0 }; }
      }
      // a boss level goes in order: sometimes the boss first and then the cores show up, sometimes the cores first and then the boss
      // appears; the exit, always at the very end (the same order for everyone in a room: it comes from the seed)
      S.later = null;
      if (S.boss && S.cores.length && !VS) {
        const P = S.portal;
        if (J.mulberry((seed + S.level * 577) >>> 0)() < 0.5) { S.later = { cores: S.cores, portal: P && !P.boss ? P : null }; S.cores = []; }
        else { S.later = { boss: S.boss, portal: P && P.boss ? P : null }; S.boss = null; }
        if (S.later.portal) S.portal = null;
      }
      pl.x = (M.start.cx + 0.5) * CS; pl.z = (M.start.cy + 0.5) * CS; pl.vx = pl.vz = 0; pl.pitch = 0;
      // look along the first corridor out of the start room
      let best = 0, bl = -1; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, dx = Math.sin(a), dz = -Math.cos(a); let l = 0; while (l < 30 && !solidAt(pl.x + dx * l, pl.z + dz * l)) l += 0.5; if (l > bl) { bl = l; best = a; } } pl.yaw = best;
      if (NET) netLevel(M);
      revealRoom(0);
      if (!VS && S.level > 1 && (S.level - 1) % 5 === 0) setTimeout(() => toast(tr('Entrás en: ', 'Entering: ') + tr(...ZONES[zoneOf(S.level)]), 4), 1800);
      paintCores(); paintHud();
    }
    function revealRoom(k) { const M = S.M, r = M.rooms[k]; for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) if (x >= 0 && y >= 0 && x < M.W && y < M.H) S.seen[y * M.W + x] = 1; }
    const coresLeft = () => S.cores.filter(c => c.alive).length;
    const allDown = () => !coresLeft() && !(S.boss && S.boss.alive);   // the exit opens when the cores (and the Great Core) are down
    function paintCores() { const n = S.cores.length, left = coresLeft(); coresEl.innerHTML = ''; coresEl.append(el('span', null, allDown() ? tr('Salida abierta', 'Exit open') : left || !S.boss ? tr('Núcleos', 'Cores') : tr('Queda ', 'Left: ') + bossName(S.boss))); S.cores.forEach(c => coresEl.append(el('i', (c.alive ? 'on' : '') + (c.fold ? ' fold' : '')))); coresEl.classList.toggle('open', allDown()); coresEl.title = `${n - left}/${n}`; }
    function paintHud() {
      if (VS) { ctx.hud(`${tr('Versus', 'Versus')} ${tr('Bajas', 'Takedowns')}<b>${NT.kills[NET.me] || 0}</b>`); return; }
      ctx.hud(`${tr('Nivel', 'Level')}<b>${S.level}</b> ${tr('Puntos', 'Points')}<b>${S.score.toLocaleString(J.LOCALE)}</b>`);
    }

    /* ── effects ── */
    function burst(x, y, z, col, n, sp, life = 0.7, size = 0.12) {
      for (let i = 0; i < n && S.parts.length < PMAX - 200; i++) {
        const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1), s = sp * (0.3 + Math.random() * 0.7);
        S.parts.push({ x, y, z, vx: Math.sin(b) * Math.cos(a) * s, vy: Math.cos(b) * s, vz: Math.sin(b) * Math.sin(a) * s, life, max: life, size: size * (0.5 + Math.random()), col, g: 4 });
      }
    }
    const flash = (x, y, z, col, r, life) => S.flashes.push({ x, y, z, col, r, life, max: life });

    /* ── input ── */
    const locked = () => document.pointerLockElement === cv;
    function lock() { if (DEMO) return; if (!touch && cv.requestPointerLock && !locked()) { try { const p = cv.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => { try { cv.requestPointerLock(); } catch (e) { /* ignore */ } }); } catch (e) { /* ignore */ } } }
    const onKey = e => {
      if (HOST) return;
      const down = e.type === 'keydown', k = e.code;
      if (!optsEl.hidden) { if (down && (k === 'Escape' || k === 'KeyO')) closeOpts(); if (k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); } return; }
      if (S.state === 'pick') {
        if (down) { if (/^Digit[1-3]$/.test(k)) choose(+k.slice(5) - 1); else if (k === 'ArrowLeft' || k === 'KeyA') movePick(-1); else if (k === 'ArrowRight' || k === 'KeyD') movePick(1); else if (k === 'Enter' || k === 'Space') choose(pickSel); }
        if (k !== 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); } return;
      }
      if (k === 'Escape' && down && S.state === 'play') { pause(true); e.stopImmediatePropagation(); e.preventDefault(); return; }
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Space'].includes(k)) { K[k] = down; e.preventDefault(); }
      if (S.mode === 'fold') {   // in a fold: W / ↑ / Space jump, Shift dashes
        if (k === 'Space' || k === 'KeyW' || k === 'ArrowUp') { if (down && !e.repeat) f2.buf = 0.13; f2.held = down; }
        if (down && (k === 'ShiftLeft' || k === 'ShiftRight')) dash2();
      } else if (down && (k === 'ShiftLeft' || k === 'ShiftRight' || k === 'Space')) dash();
      if (down && k === 'Escape' && S.state === 'talk') { endTalk(); e.stopImmediatePropagation(); e.preventDefault(); return; }
      if (down && (k === 'KeyE' || k === 'KeyF' || (k === 'Space' && S.state === 'talk') || (k === 'Enter' && S.state === 'talk'))) { if (S.state === 'talk') advance(); else if (S.state === 'play' && S.canTalk) talk(); }
      if (down && k === 'KeyM') setMute(!muted);
      if (down && (k === 'KeyQ')) setWeapon(pl.weapon + 1);
      if (down && /^Digit[1-4]$/.test(k) && pl.owned[+k.slice(5) - 1]) setWeapon(+k.slice(5) - 1);
      if (down && k === 'KeyP') pause(S.state === 'play');
    };
    addEventListener('keydown', onKey, true); addEventListener('keyup', onKey, true);
    const onMove = e => { if (HOST || !locked() || S.state !== 'play') return; mx += e.movementX; my += e.movementY; };
    document.addEventListener('mousemove', onMove);
    cv.addEventListener('mousedown', e => { if (touch) return; if (S.state === 'talk') { advance(); return; } if (S.state === 'pause') { pause(false); return; } if (!locked()) { lock(); return; } if (e.button === 0) firing = true; if (e.button === 2) { if (S.mode === 'fold') dash2(); else dash(); } });
    const onUp = e => { if (e.button === 0) firing = false; };
    cv.addEventListener('wheel', e => { e.preventDefault(); if (Math.abs(e.deltaY) > 4) setWeapon(pl.weapon + (e.deltaY > 0 ? 1 : -1), e.deltaY > 0 ? 1 : -1); }, { passive: false });
    document.addEventListener('mouseup', onUp);
    cv.addEventListener('contextmenu', e => e.preventDefault());
    const onLock = () => { if (HOST) return; if (!locked() && S.state === 'play' && !touch && !PAD.on) pause(true); };
    document.addEventListener('pointerlockchange', onLock);
    const onVis = () => { if (HOST) return; if (document.hidden && S.state === 'play') pause(true); };
    document.addEventListener('visibilitychange', onVis);
    pauseEl.addEventListener('click', () => { pause(false); });
    promptEl.addEventListener('click', e => { e.stopPropagation(); if (S.state === 'play' && S.canTalk) talk(); });
    promptEl.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.pointerType !== 'mouse') { e.preventDefault(); if (S.state === 'play' && S.canTalk) talk(); } });   // a phone: right away (it sits over the touch layer)
    talkEl.addEventListener('click', e => { e.stopPropagation(); advance(); });
    pauseBtn.addEventListener('click', e => { e.stopPropagation(); pause(S.state === 'play'); });
    muteBtn.addEventListener('click', e => { e.stopPropagation(); setMute(!muted); });
    optBtn.addEventListener('click', e => { e.stopPropagation(); if (optsEl.hidden) openOpts(); else closeOpts(); });
    [tools, optsEl].forEach(x => ['pointerdown', 'mousedown', 'click'].forEach(t => x.addEventListener(t, e => e.stopPropagation())));
    fsBtn.addEventListener('click', e => { e.stopPropagation(); if (document.fullscreenElement) document.exitFullscreen(); else if (wrap.requestFullscreen) wrap.requestFullscreen().then(() => lock(), () => {}); });
    if (tc) {
      const pts = new Map();
      const rect = () => wrap.getBoundingClientRect();
      tc.addEventListener('pointerdown', e => {
        if (e.target === fireBtn || e.target === dashBtn || e.target === jumpBtn || e.target === swapBtn) return;
        const R = rect(), x = e.clientX - R.left, y = e.clientY - R.top;
        if (S.state === 'pause') { pause(false); return; }
        if (S.state === 'talk') { advance(); return; }
        if (x < R.width * 0.42 && !stick) { stick = { id: e.pointerId, x0: x, y0: y, dx: 0, dy: 0 }; stickEl.style.left = x + 'px'; stickEl.style.top = y + 'px'; stickEl.classList.add('on'); }
        else if (!look) look = { id: e.pointerId, x, y };
        pts.set(e.pointerId, true); try { tc.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      });
      tc.addEventListener('pointermove', e => {
        const R = rect(), x = e.clientX - R.left, y = e.clientY - R.top;
        if (stick && e.pointerId === stick.id) { let dx = x - stick.x0, dy = y - stick.y0; const l = Math.hypot(dx, dy), m = 56; if (l > m) { dx *= m / l; dy *= m / l; } stick.dx = dx / m; stick.dy = dy / m; knob.style.transform = `translate(${dx}px, ${dy}px)`; }
        if (look && e.pointerId === look.id) { mx += (x - look.x) * 2.2; my += (y - look.y) * 2.2; look.x = x; look.y = y; }
      });
      const end = e => { if (stick && e.pointerId === stick.id) { stick = null; stickEl.classList.remove('on'); knob.style.transform = ''; } if (look && e.pointerId === look.id) look = null; pts.delete(e.pointerId); };
      tc.addEventListener('pointerup', end); tc.addEventListener('pointercancel', end);
      fireBtn.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); firing = true; try { fireBtn.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } });
      ['pointerup', 'pointercancel'].forEach(t => fireBtn.addEventListener(t, () => { firing = false; }));
      // while the fire button is held, dragging it also aims
      let fl = null;
      fireBtn.addEventListener('pointermove', e => { if (!firing) { fl = null; return; } if (fl) { mx += (e.clientX - fl[0]) * 1.6; my += (e.clientY - fl[1]) * 1.6; } fl = [e.clientX, e.clientY]; });
      fireBtn.addEventListener('pointerup', () => { fl = null; });
      dashBtn.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); if (S.mode === 'fold') dash2(); else dash(); });
      swapBtn.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); setWeapon(pl.weapon + 1); });
      jumpBtn.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); f2.buf = 0.13; f2.held = true; try { jumpBtn.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } });
      ['pointerup', 'pointercancel'].forEach(t => jumpBtn.addEventListener(t, () => { f2.held = false; }));
    }
    /* ── a gamepad (standard mapping): sticks, triggers, A B X Y, LB RB, Start / Back, the d-pad; it rumbles ── */
    const PAD = { on: false, gp: null, prev: [], lx: 0, ly: 0, nav: 0 };
    function rumble(strong, weak, ms) { const v = PAD.on && PAD.gp && PAD.gp.vibrationActuator; if (v && v.playEffect) v.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {}); }
    function padPoll(dt) {
      let gp = null; const all = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const g of all) if (g && g.connected && (!gp || g.mapping === 'standard')) gp = g;
      if (DEMO) return;
      if (!gp) { if (PAD.on) { PAD.on = false; PAD.lx = PAD.ly = 0; paintWeapon(); } return; }
      PAD.gp = gp;
      const B = i => { const x = gp.buttons[i]; return !!x && (x.pressed || x.value > 0.5); }, hit = i => B(i) && !PAD.prev[i];
      const dz = v => (Math.abs(v) < 0.2 ? 0 : (v - Math.sign(v) * 0.2) / 0.8), ax = i => dz(gp.axes[i] || 0);
      let lx = ax(0) + (B(15) ? 1 : 0) - (B(14) ? 1 : 0), ly = ax(1) + (B(13) ? 1 : 0) - (B(12) ? 1 : 0); const rx = ax(2), ry = ax(3);
      lx = Math.max(-1, Math.min(1, lx)); ly = Math.max(-1, Math.min(1, ly));
      if (!PAD.on) { if (lx || ly || rx || ry || gp.buttons.some(x => x.pressed)) { PAD.on = true; paintWeapon(); toast(tr('Joystick conectado', 'Gamepad connected'), 2); } else { PAD.prev = gp.buttons.map(x => x.pressed || x.value > 0.5); return; } }
      const st = S.state;
      if (st === 'pick') {
        const nx = Math.abs(lx) > 0.6 ? Math.sign(lx) : 0; if (nx && nx !== PAD.nav) movePick(nx); PAD.nav = nx;
        if (hit(0)) choose(pickSel);
      } else if (st === 'pause' && !optsEl.hidden) { if (hit(1) || hit(9)) closeOpts(); }
      else if (st === 'pause') { if (hit(9) || hit(0)) pause(false); else if (hit(8)) location.hash = ''; }
      else if (st === 'talk') { if (hit(0) || hit(2)) advance(); else if (hit(1)) endTalk(); }
      else if (st === 'play') {
        PAD.lx = lx; PAD.ly = ly;
        if (S.mode === 'fold') {
          if (Math.hypot(rx, ry) > 0.35) { f2.ax = rx * 4.5; f2.ay = -ry * 4.5; }
          else if (Math.abs(lx) > 0.3 && Math.sign(f2.ax || 1) !== Math.sign(lx)) { f2.ax = Math.sign(lx) * 4; f2.ay = 0.4; }
          if (hit(0)) f2.buf = 0.13; if (B(0) !== !!PAD.prev[0]) f2.held = B(0);
        } else {
          const k = lookSens() / O.sensP;
          mx += rx * Math.abs(rx) * 2.8 * dt / k; my += ry * Math.abs(ry) * 1.9 * dt / k;
          if (B(7)) assist(dt);
        }
        if (B(7) !== !!PAD.prev[7]) firing = B(7);
        if (hit(6) || hit(1)) { if (S.mode === 'fold') dash2(); else dash(); }
        if (hit(0) && S.mode !== 'fold') { if (S.canTalk) talk(); else dash(); }
        if (hit(2) && S.canTalk) talk();
        if (hit(5) || hit(3)) setWeapon(pl.weapon + 1); if (hit(4)) setWeapon(pl.weapon - 1, -1);
        if (hit(9)) pause(true);
      }
      PAD.prev = gp.buttons.map(x => x.pressed || x.value > 0.5);
    }
    // with a gamepad the sight leans a little towards what is right next to it
    function assist(dt, s = 1) {   // s: 1 soft, 2 strong (touch); returns how far off the nearest target is (radians)
      const B = basis(pl.yaw, pl.pitch, 0); let best = null, ba = s === 2 ? 0.26 : touch ? 0.15 : 0.09;
      const consider = (x, y, z) => { const dx = x - pl.x, dy = y - EYE, dz = z - pl.z, d = Math.hypot(dx, dy, dz); if (d > 26 || d < 0.5) return; const c = (dx * B.f[0] + dy * B.f[1] + dz * B.f[2]) / d, a = Math.acos(Math.min(1, c)); if (a < ba && los(pl.x, pl.z, x, z)) { ba = a; best = [dx, dy, dz]; } };
      S.enemies.forEach(e => { if (!e.dead && e.awake) consider(e.x, e.y, e.z); });
      S.cores.forEach(c => { if (c.alive && !c.fold) consider(c.x, c.y, c.z); });
      if (S.boss && S.boss.alive && !S.boss.fold) (S.boss.bodies || [S.boss]).forEach(b => { if (b.alive !== false) consider(b.x, b.y, b.z); });
      if (!best) return 9;
      let dyaw = Math.atan2(best[0], -best[2]) - pl.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
      const dp = Math.atan2(best[1], Math.hypot(best[0], best[2])) - pl.pitch, k = Math.min(1, dt * (s === 2 ? 8 : 5));
      pl.yaw += dyaw * k; pl.pitch += dp * k;
      return ba;
    }
    function pause(on) {
      if (S.state === 'dead' || S.state === 'over') return;
      if (on && S.state === 'play') {
        S.state = 'pause'; firing = false; Object.keys(K).forEach(k => { K[k] = false; });
        pauseEl.innerHTML = ''; pauseEl.append(el('b', null, NET ? tr('Menú', 'Menu') : tr('Pausa', 'Paused')), el('small', null, touch ? tr('Tocá para seguir', 'Tap to go on') : tr('Clic para seguir · Esc otra vez para salir', 'Click to go on · Esc again to leave')));
        pauseEl.append(el('small', 'nc-seedline', NET ? tr(`En red la partida sigue mientras mirás el menú · sala ${NET.code}`, `Online the game goes on while you look at the menu · room ${NET.code}`) : (mode === 'hoy' ? tr('Semilla del día ', 'Daily seed ') : tr('Semilla ', 'Seed ')) + seedCode));
        if (PAD.on) pauseEl.querySelector('small').textContent = tr('Start para seguir · Back para salir', 'Start to go on · Back to leave');
        const pb = el('div', 'nc-pbtns'), ob = el('button', 'nc-pbtn', '⚙ ' + tr('Opciones', 'Options')), xb = el('button', 'nc-pbtn', '✕ ' + tr('Salir', 'Leave'));
        ob.addEventListener('click', e => { e.stopPropagation(); openOpts(); }); xb.addEventListener('click', e => { e.stopPropagation(); location.hash = ''; });
        pb.append(ob, xb); pauseEl.append(pb);
        const have = UPS.filter(u => upN(u.id)); if (have.length) { const hv = el('div', 'nc-have'); have.forEach(u => hv.append(el('span', null, `${u.ic} ${L2(u.n)}${upN(u.id) > 1 ? ' ×' + upN(u.id) : ''}`))); pauseEl.append(hv); }
        pauseEl.hidden = false; if (A && !NET) A.suspend();
        if (locked()) document.exitPointerLock();
      } else if (!on && S.state === 'pause') {
        S.state = 'play'; pauseEl.hidden = true; optsEl.hidden = true; if (A) A.resume(); lock(); last = performance.now();
      }
    }

    /* ── the options panel: opening it pauses; it saves as you change things ── */
    function openOpts() {
      if (S.state === 'play') pause(true);
      if (S.state !== 'pause') return;
      optsEl.innerHTML = '';
      const head = el('div', 'head'); head.append(el('b', null, tr('Opciones', 'Options')));
      const body = el('div', 'body');
      const sect = t => body.append(el('h4', null, t));
      const range = (k, label, min, max, step, fmt, after) => {
        const row = el('label', 'row'), inp = el('input'), val = el('span', 'val');
        inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = O[k];
        const paint = () => { val.textContent = fmt(O[k]); };
        inp.addEventListener('input', () => { O[k] = +inp.value; paint(); saveOpts(); if (after) after(); });
        row.append(el('span', 'lbl', label), inp, val); paint(); body.append(row); return inp;
      };
      const pct = v => Math.round(v * 100) + ' %', xv = v => '×' + v.toFixed(2).replace('.', J.LOCALE.startsWith('es') ? ',' : '.');
      const check = (k, label) => { const row = el('label', 'row chk'), inp = el('input'); inp.type = 'checkbox'; inp.checked = !!O[k]; inp.addEventListener('change', () => { O[k] = inp.checked; saveOpts(); }); row.append(el('span', 'lbl', label), inp); body.append(row); };
      const choice = (k, label, opts, after) => { const row = el('div', 'row'), g = el('div', 'seg'); opts.forEach(([v, l]) => { const b = el('button', O[k] === v ? 'on' : '', l); b.addEventListener('click', () => { O[k] = v; saveOpts(); g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); if (after) after(); }); g.append(b); }); row.append(el('span', 'lbl', label), g); body.append(row); };
      sect(tr('Controles', 'Controls'));
      if (touch) range('sensT', tr('Sensibilidad al mirar (pantalla)', 'Look sensitivity (screen)'), 0.3, 3, 0.05, xv);
      else range('sensM', tr('Sensibilidad del mouse', 'Mouse sensitivity'), 0.3, 3, 0.05, xv);
      if (PAD.on || !touch) range('sensP', tr('Sensibilidad del joystick', 'Gamepad sensitivity'), 0.3, 3, 0.05, xv);
      check('invY', tr('Invertir el eje vertical', 'Invert vertical look'));
      if (touch) range('btn', tr('Tamaño de los botones', 'Button size'), 0.7, 1.5, 0.05, pct, paintBtnSize);
      if (touch) choice('aimT', tr('Apuntado asistido', 'Aim assist'), [[0, tr('no', 'off')], [1, tr('suave', 'soft')], [2, tr('fuerte', 'strong')]]);
      if (touch) check('autoFire', tr('Disparo automático (cuando la mira pasa por un enemigo)', 'Auto fire (when the sight is on an enemy)'));
      sect(tr('Sonido', 'Sound'));
      const gains = () => { if (master) { master.gain.value = muted ? 0 : 0.7 * O.vol; sfx.gain.value = 0.9 * O.sfx; mus.gain.value = 0.32 * O.mus; } };
      range('vol', tr('Volumen general', 'Master volume'), 0, 1, 0.05, pct, gains);
      range('mus', tr('Música', 'Music'), 0, 1, 0.05, pct, gains);
      range('sfx', tr('Efectos', 'Effects'), 0, 1, 0.05, pct, gains);
      sect(tr('Imagen', 'Picture'));
      range('fov', tr('Campo de visión', 'Field of view'), 60, 100, 1, v => v + '°', () => { pl.fov = FOV(); });
      range('shake', tr('Sacudón de cámara', 'Camera shake'), 0, 1, 0.05, pct);
      range('psyFx', tr('Efectos psicodélicos', 'Psychedelic effects'), 0, 1, 0.05, pct);
      choice('quality', tr('Calidad', 'Quality'), [['auto', tr('auto', 'auto')], ['alta', tr('alta', 'high')], ['media', tr('media', 'medium')], ['baja', tr('baja', 'low')]], () => { scale = 1; });
      const foot = el('div', 'foot'), rs = el('button', 'nc-pbtn', tr('Restablecer', 'Reset')), ok = el('button', 'nc-pbtn primary', tr('Listo', 'Done'));
      rs.addEventListener('click', () => { Object.assign(O, OPT0); saveOpts(); gains(); paintBtnSize(); pl.fov = FOV(); openOpts(); });
      ok.addEventListener('click', closeOpts);
      foot.append(rs, ok);
      optsEl.append(head, body, foot); optsEl.hidden = false;
    }
    function closeOpts() { optsEl.hidden = true; }
    function paintBtnSize() { wrap.style.setProperty('--nc-btn', O.btn); }
    paintBtnSize();

    /* ── actions ── */
    function setWeapon(i, dir = 1) {
      const n = WEAPONS.length; i = ((i % n) + n) % n;
      let g = 0; while (!pl.owned[i] && g++ < n) i = (((i + dir) % n) + n) % n;   // only the ones you have
      if (i === pl.weapon || S.state !== 'play' || !pl.owned[i]) return;
      pl.weapon = i; pl.swap = 1; pl.fireCd = Math.max(pl.fireCd, 0.22); play('swap'); paintWeapon();
    }
    function paintWeapon() { weaponEl.innerHTML = ''; WEAPONS.forEach((w, i) => { if (!pl.owned[i]) return; const b = el('span', i === pl.weapon ? 'on' : '', w.name); weaponEl.append(b); }); if (PAD.on) weaponEl.append(el('small', null, 'LB RB')); else if (!touch) weaponEl.append(el('small', null, 'Q')); }
    function dash() {
      if (S.state !== 'play' || pl.dashCd > 0) return;
      let ix = 0, iz = 0; const f = [Math.sin(pl.yaw), -Math.cos(pl.yaw)], r = [Math.cos(pl.yaw), Math.sin(pl.yaw)];
      const fw = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0) - (stick ? stick.dy : 0) - (PAD.on ? PAD.ly : 0) + (S.demo ? AI.fw : 0), st = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0) + (stick ? stick.dx : 0) + (PAD.on ? PAD.lx : 0) + (S.demo ? AI.st : 0);
      ix = f[0] * fw + r[0] * st; iz = f[1] * fw + r[1] * st;
      if (Math.hypot(ix, iz) < 0.2) { ix = f[0]; iz = f[1]; }
      const l = Math.hypot(ix, iz); pl.vx = ix / l * 22; pl.vz = iz / l * 22;
      pl.dashT = 0.16; pl.dashMax = pl.dashCd = 0.9 * 0.75 ** upN('dash'); pl.dashId++; play('dash');
      burst(pl.x, 0.3, pl.z, [0.3, 0.8, 1.6], 14, 2.5, 0.4, 0.08);
    }
    function fire() {
      const B = basis(pl.yaw, pl.pitch, 0), e = [pl.x, EYE, pl.z];
      const start = [e[0] + B.f[0] * 0.55 + B.r[0] * 0.16 - B.u[0] * 0.12, e[1] + B.f[1] * 0.55 + B.r[1] * 0.16 - B.u[1] * 0.12, e[2] + B.f[2] * 0.55 + B.r[2] * 0.16 - B.u[2] * 0.12];
      // aim where the crosshair points (the first wall along the view), so the shots converge on it
      let d = 0.5; while (d < 40) { const x = e[0] + B.f[0] * d, y = e[1] + B.f[1] * d, z = e[2] + B.f[2] * d; if (solidAt(x, z) || y < 0 || y > ceilAt(x, z)) break; d += 0.25; }
      const Wp = WEAPONS[pl.weapon], tgt = [e[0] + B.f[0] * d, e[1] + B.f[1] * d, e[2] + B.f[2] * d], d0 = norm(sub(tgt, start));
      const np = Wp.pellets + (pl.weapon === 1 ? 4 * upN('abanico') : 0);
      for (let k = 0; k < np; k++) {
        const dir = d0.slice(), spr = Wp.spread;
        if (np > 1) { const a = (k / (np - 1) - 0.5) * 2 * spr + (Math.random() - 0.5) * spr * 0.3, b = (Math.random() - 0.5) * spr * 0.6; for (let q = 0; q < 3; q++) dir[q] += B.r[q] * a + B.u[q] * b; }
        else for (let q = 0; q < 3; q++) dir[q] += (Math.random() - 0.5) * spr;
        const n2 = norm(dir); S.bolts.push({ x: start[0], y: start[1], z: start[2], vx: n2[0] * Wp.speed, vy: n2[1] * Wp.speed, vz: n2[2] * Wp.speed, life: Wp.life, w: pl.weapon, bounce: Wp.bounce || 0, pierce: upN('perf') });
      }
      pl.fireCd = Wp.rate * rateK(); pl.recoil = Wp.recoil; pl.shake = Math.min(1, pl.shake + Wp.shake); pl.pitch += 0.004 * Wp.recoil;
      flash(start[0], start[1], start[2], Wp.hot.map(v => v * 0.6), 6 + Wp.pellets * 0.5, 0.07);
      play(pl.weapon ? 'fan' : 'shot'); if (pl.weapon === 1) rumble(0.5, 0.2, 90);
      if (NET) NET.send({ t: 'shot', i: NET.me, w: pl.weapon, b: S.bolts.slice(-np).map(b => [r2(b.x), r2(b.y), r2(b.z), r2(b.vx), r2(b.vy), r2(b.vz)]) }, true);
    }
    function hurt(d, fx, fz) {
      if (S.state !== 'play' && !(NET && S.state === 'pause')) return;   // (online the menu doesn't stop the world)
      if (S.demo) { pl.hurtT = 0.25; pl.shake = Math.min(1, pl.shake + 0.2); return; }
      S.hp = Math.max(0, S.hp - d); pl.hurtT = 0.5; pl.lastHurt = S.t; rumble(0.7, 0.4, 160); pl.shake = Math.min(1, pl.shake + 0.45); play('hurt');
      if (S.mode === 'fold') { if (fx !== undefined) { f2.vx += Math.sign(f2.x - fx || 1) * 7; f2.vy = Math.max(f2.vy, 5); } }
      else if (fx !== undefined) { const dx = pl.x - fx, dz = pl.z - fz, l = Math.hypot(dx, dz) || 1; pl.vx += dx / l * 6; pl.vz += dz / l * 6; }
      if (S.hp <= 0) die();
    }
    function die() {
      if (NET) { down(); return; }
      S.state = 'dead'; S.endT = 1.6; firing = false; big(tr('Sin energía', 'Out of energy'), tr(`Nivel ${S.level} · ${S.score.toLocaleString(J.LOCALE)} puntos`, `Level ${S.level} · ${S.score.toLocaleString(J.LOCALE)} points`));
      play('boom', true); burst(pl.x, 1.2, pl.z, [0.4, 1.2, 2], 60, 6, 1.2);
      if (locked()) document.exitPointerLock();
    }
    function killEnemy(e, by) {
      e.dead = true; S.kills++; S.score += PTS[e.type]; paintHud();
      const mine = !by || by === (NET && NET.me);
      if (upN('vamp') && mine) S.hp = Math.min(maxHp(), S.hp + 3 * upN('vamp'));
      if (NET) { const who = by || NET.me; NT.kills[who] = (NT.kills[who] || 0) + 1; ev({ t: 'kill', id: e.id, x: r2(e.x), y: r2(e.y), z: r2(e.z), ty: e.type, by: who }); }
      killFx({ x: e.x, y: e.y, z: e.z, ty: e.type }, mine);
      if (e.type === 'split') for (let k = 0; k < 2; k++) { const m = spawnEnemy('mini', e.x + (k ? 0.5 : -0.5), e.z, true); m.vx = (k ? 1 : -1) * 5; m.y = e.y; m.vy = 0; }
      if (S.mode === '3d' && Math.random() < 0.12) S.pickups.push({ x: e.x, z: e.z, t: 0, id: ++S.pid });
    }
    function killFx(m, mine) {   // (also on a guest's screen, when the host says an enemy fell)
      const c = COL[m.ty] || COL.drone; burst(m.x, m.y, m.z, [c[0] * 2.5, c[1] * 2.5, c[2] * 2.5], m.ty === 'mini' ? 18 : 36, 6, 0.8); flash(m.x, m.y, m.z, [c[0] * 4, c[1] * 4, c[2] * 4], 9, 0.35);
      play('boom', false); const dd = Math.hypot(m.x - pl.x, m.z - pl.z); if (mine || dd < 10) { pl.shake = Math.min(1, pl.shake + 0.12); rumble(0.15, 0.3, 70); }
    }
    function hitCore(c, k = 1, abs) {
      if (GUEST) { c.flash = 1; play('hit'); NET.send({ t: 'hit', c: S.cores.indexOf(c), d: r2(DMG() * k) }); return; }
      c.hp -= abs !== undefined ? abs : DMG() * k; c.flash = 1; play('hit');
      const frac = c.hp / c.max;
      if (c.hp > 0 && frac < 0.75 - c.calls * 0.25) {   // it calls defenders as it weakens
        c.calls++; for (let k = 0; k < 1 + Math.min(2, Math.floor(S.level / 2)); k++) {
          const a = Math.random() * Math.PI * 2;
          if (c.fold) { const e = spawnEnemy('drone', c.x - 2 - k * 1.5, 0, true); e.y = c.y + 1 + k; e.z = 0; e.vy = 0; continue; }
          const e = spawnEnemy(S.level >= 3 && k === 0 ? 'split' : 'drone', c.x + Math.cos(a) * 1.6, c.z + Math.sin(a) * 1.6, true); collide(e, e.r);
        }
        toast(tr('El núcleo llama defensores', 'The core calls defenders'), 1.6);
      }
      if (c.hp <= 0) { S.score += 500; paintHud(); ev({ t: 'core', i: S.cores.indexOf(c), l: S.level }); coreFall(c); }
    }
    function coreFall(c) {   // a core goes out (here, or on the host's screen)
      c.alive = false; play('core'); pl.shake = 1; rumble(1, 1, 420);
      burst(c.x, c.y, c.z, [2.6, 2.4, 1.6], 160, 10, 1.6, 0.16); flash(c.x, c.y, c.z, [8, 7, 5], 22, 1.2);
      S.roomTarget[c.room] = 0.1;   // «apagón»: its room goes dark
      if (c.fold && S.fold) { S.fold.outT = 1.8; }   // and the fold comes undone
      if (!coresLeft() && S.later) { release(S.cores.length === 1 ? tr('Núcleo apagado. ', 'Core down. ') : tr('Núcleos apagados. ', 'Cores down. ')); return; }
      const left = coresLeft(); paintCores();
      if (allDown()) openExit();
      else if (!left) toast(tr('Queda ', 'Left: ') + bossName(S.boss), 3);
      else toast(tr(`Núcleo apagado · quedan ${left}`, `Core down · ${left} left`));
    }
    function release(pre) {   // what was waiting shows up: the cores after the boss, or the boss after the cores
      const L = S.later; if (!L) return; S.later = null; pre = pre || '';
      if (L.portal) S.portal = L.portal;
      if (L.cores) {
        S.cores = L.cores; play('open'); pl.shake = Math.max(pl.shake, 0.5);
        S.cores.forEach(c => { S.roomTarget[c.room] = 1; if (!c.fold) { flash(c.x, c.y, c.z, [3, 6, 8], 18, 1.4); burst(c.x, c.y, c.z, [1.2, 2.2, 2.6], 60, 6, 1.2, 0.12); } });
        const n = S.cores.length;
        toast(pre + (n === 1 ? tr('Apareció un núcleo: apagalo', 'A core appeared: shut it down') : tr(`Aparecieron ${n} núcleos: apagalos`, `${n} cores appeared: shut them down`)), 4);
      }
      if (L.boss) {
        const Bo = S.boss = L.boss; play('warn'); pl.shake = Math.max(pl.shake, 0.8); rumble(0.6, 0.8, 400);
        S.roomTarget[Bo.room] = 1; if (!Bo.fold) flash(Bo.x, Bo.y, Bo.z, [8, 3, 2], 28, 1.8);
        toast(pre + tr(`¡Apareció ${bossName(Bo)}${Bo.fold ? ': su pliegue se abrió en la arena' : ' en su arena'}!`, `${cap(bossName(Bo))} appeared${Bo.fold ? ': its fold opened in the arena' : ' in its arena'}!`), 4);
      }
      paintCores();
    }
    function levelMsg(you) {   // the first words of a level
      const L = S.later, lv = tr(`Nivel ${S.level}: `, `Level ${S.level}: `);
      if (L && L.boss) { const n = S.cores.length; return lv + tr(`${n === 1 ? 'apagá el núcleo' : `apagá los ${n} núcleos`} y aparecerá ${bossName(L.boss)}`, `shut down ${n === 1 ? 'the core' : `the ${n} cores`} and ${bossName(L.boss)} will appear`); }
      if (L && L.cores) return lv + tr(`primero, ${bossName(S.boss)}; después aparecen los núcleos`, `first ${bossName(S.boss)}, then the cores appear`);
      return S.boss ? lv + tr(`${bossName(S.boss)} ${you ? 'te' : 'los'} espera`, `${bossName(S.boss)} awaits`) : lv + tr(`${S.cores.length} núcleos`, `${S.cores.length} cores`);
    }
    function openExit(msg) { if (!S.exit || S.exit.open) return; S.exit.open = true; play('open'); toast(msg || tr('Todos los núcleos apagados: ¡la salida se abrió!', 'All cores down: the exit is open!'), 3.5); }
    function nextLevel() {
      if (NET) { if (S.state === 'trans' || S.state === 'end' || S.state === 'over') return; ev({ t: 'next', l: S.level + 1 }); pickEl.hidden = true; pickOpts = null; pauseEl.hidden = true; optsEl.hidden = true; }
      S.state = 'trans'; S.endT = 1.6; S.score += 1000 * S.level; paintHud(); play('level');
      big(tr(`Nivel ${S.level + 1}`, `Level ${S.level + 1}`), tr('La estructura se rearma…', 'The structure rebuilds itself…'));
    }

    /* ── hitting things (shared by bolts and the beam) ── */
    function hitEnemy(e) { dmgEnemy(e, DMG()); }
    function dmgEnemy(e, d, px = 0, pz = 0, by) {   // a guest asks the host (who has the real enemy); the host and a lone player hit it
      if (GUEST) { e.flash = 1; NET.send({ t: 'hit', e: e.id, d: r2(d), px: r2(px), pz: r2(pz) }); return; }
      e.awake = true; e.flash = 1; e.hp -= d; e.vx += px; e.vz += pz;
      if (e.hp <= 0 && !e.dead) killEnemy(e, by);
    }
    function hitTarget(h, p, k = 1) {
      if (h.e) { hitEnemy(h.e); burst(p[0], p[1], p[2], [2, 2, 2], 4, 3, 0.2, 0.05); }
      else if (h.c) { hitCore(h.c); burst(p[0], p[1], p[2], [2.4, 2.2, 1.4], 5, 3, 0.25, 0.06); }
      else if (h.boss) hitBoss(p, h.body, k);
      else if (h.shield) { play('clang'); burst(p[0], p[1], p[2], [1.2, 2, 2.6], 6, 3, 0.25, 0.06); return; }
      else if (h.peer) { hitPeer(h.peer, WEAPONS[2].pvp); burst(p[0], p[1], p[2], h.peer.col.map(v => v * 2.4), 5, 3, 0.25, 0.06); }
      hitMark();
    }
    // the beam: from the barrel to the first thing along the line of aim (a wall, a platform, an enemy, a core, the boss)
    function beamTick(dt) {
      const Wp = WEAPONS[pl.weapon];
      let a, dir, hit = null, d = 0.3, end; S.beamWall = null;
      if (S.mode === 'fold') {
        let dx = f2.ax, dy = f2.ay;
        const l = Math.hypot(dx, dy) || 1; dir = [dx / l, dy / l, 0]; const sh = shoulder2(); a = [sh[0] + dir[0] * 0.9, sh[1] + dir[1] * 0.9, 0];
        for (; d < Wp.range * beamK(); d += 0.15) {
          const x = a[0] + dir[0] * d, y = a[1] + dir[1] * d;
          if (inPlat(x, y)) break;
          for (const e of S.enemies) if (!e.dead && !(e.type === 'phase' && Math.abs(e.z) > 0.8) && (x - e.x) ** 2 + (y - e.y) ** 2 < (e.r + 0.1) ** 2) { hit = { e }; break; }
          if (!hit) for (const c of S.cores) if (c.fold && c.alive && (x - c.x) ** 2 + (y - c.y) ** 2 < 1.15 ** 2) { hit = { c }; break; }
          if (!hit && S.boss && S.boss.alive) hit = bossHit(x, y, 0);
          if (hit) break;
        }
        end = [a[0] + dir[0] * d, a[1] + dir[1] * d, 0];
      } else {
        const B = basis(pl.yaw, pl.pitch, 0), e = [pl.x, EYE, pl.z];
        a = [e[0] + B.f[0] * 0.75 + B.r[0] * 0.16 - B.u[0] * 0.12, e[1] + B.f[1] * 0.75 + B.r[1] * 0.16 - B.u[1] * 0.12, e[2] + B.f[2] * 0.75 + B.r[2] * 0.16 - B.u[2] * 0.12];
        for (; d < Wp.range * beamK(); d += 0.2) {
          const x = e[0] + B.f[0] * d, y = e[1] + B.f[1] * d, z = e[2] + B.f[2] * d;
          if (solidAt(x, z) || y < 0 || y > ceilAt(x, z)) break;
          for (const en of S.enemies) if (!en.dead && (x - en.x) ** 2 + (y - en.y) ** 2 + (z - en.z) ** 2 < (en.r + 0.12) ** 2) { hit = { e: en }; break; }
          if (!hit) for (const c of S.cores) if (c.alive && !c.fold && (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2 < 1.05 ** 2) { hit = { c }; break; }
          if (!hit && S.boss && S.boss.alive) hit = bossHit(x, y, z);
          if (!hit && VS) for (const P of peersOn()) if (Math.hypot(x - P.x, z - P.z) < 0.4 && y > 0.1 && y < 1.85) { hit = { peer: P }; break; }
          if (!hit && solidAt(x + B.f[0] * 0.2, z + B.f[2] * 0.2)) S.beamWall = [x + B.f[0] * 0.2, z + B.f[2] * 0.2];
          if (hit) break;
        }
        end = [e[0] + B.f[0] * d, e[1] + B.f[1] * d, e[2] + B.f[2] * d];
      }
      S.beam = { a, b: end, t: S.t };
      pl.beamT -= dt;
      if (pl.beamT <= 0) {
        pl.beamT = Wp.rate * rateK() * 0.8 ** upN('rayo'); pl.recoil = Math.max(pl.recoil, Wp.recoil); pl.shake = Math.min(1, pl.shake + Wp.shake);
        if (!hit && S.beamWall && S.mode !== 'fold') wallHit(S.beamWall[0], S.beamWall[1]);
        if (hit) hitTarget(hit, end); else burst(end[0], end[1], end[2], Wp.hot.map(v => v * 0.6), 3, 2, 0.2, 0.05);
        play('zap');
      }
    }

    /* ── the bosses (every 5 levels, in turn): the Great Core, the Hive, the Eye, the Greater Fold ── */
    const BOSS_NAME = { core: ['el Gran Núcleo', 'the Great Core'], hive: ['la Colmena', 'the Hive'], eye: ['el Ojo', 'the Eye'], fold: ['el Pliegue Mayor', 'the Greater Fold'] };
    const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
    const bossName = Bo => tr(...BOSS_NAME[Bo.kind]);
    const HIVE_SHARE = [0.3, 0.2, 0.075], HIVE_DESC = [0.7, 0.15, 0];   // each body's share of the life, and what its offspring will still have
    function makeBoss(M) {
      const kind = M.bossKind || 'core', r = M.rooms[M.arena], cx = (r.x + r.w / 2) * CS, cz = (r.y + r.h / 2) * CS;
      const hp = { core: 140, hive: 170, eye: 150, fold: 110 }[kind] + S.level * (kind === 'fold' ? 12 : 16);
      const Bo = { kind, fold: kind === 'fold', room: M.arena, x: cx, z: cz, y: kind === 'eye' ? 4.4 : 3.4, hp, max: hp, alive: true, awake: false, t: 0, phase: 1, cd: 2, flash: 0, warn: 0, stream: 0, sT: 0, spin: 0, charge: 0, chargeT: 4, cTo: [0, 0] };
      if (kind === 'hive') Bo.bodies = [{ x: cx, z: cz, y: 3.4, r: 2.0, gen: 0, hp: hp * HIVE_SHARE[0], alive: true, t: 0, cd: 1.5, flash: 0, vx: 0, vz: 0, seed: 0, warn: 0, ch: 0 }];
      if (kind === 'eye') Object.assign(Bo, { look: 0, bs: 'idle', bT: 2.2, a: 0, dir: 1, beams: [], burnT: 0 });
      bossEl.firstChild.textContent = cap(bossName(Bo));
      return Bo;
    }
    function bossShields(Bo) {
      if (Bo.kind !== 'core' || Bo.phase < 2) return [];
      const n = Bo.phase === 2 ? 3 : 5, sp = Bo.phase === 2 ? 1.1 : 1.9, o = [];
      for (let k = 0; k < n; k++) { const a = Bo.t * sp + k * Math.PI * 2 / n; o.push([Bo.x + Math.cos(a) * 3.3, Bo.y + Math.sin(a * 2) * 0.7, Bo.z + Math.sin(a) * 3.3]); }
      return o;
    }
    function bossHit(x, y, z) {
      const Bo = S.boss;
      if (Bo.fold !== (S.mode === 'fold')) return null;   // (it lives in the other world)
      if (Bo.kind === 'hive') { for (const b of Bo.bodies) if (b.alive && (x - b.x) ** 2 + (y - b.y) ** 2 + (z - b.z) ** 2 < b.r ** 2) return { boss: true, body: b }; return null; }
      for (const s of bossShields(Bo)) if ((x - s[0]) ** 2 + (y - s[1]) ** 2 + (z - s[2]) ** 2 < 0.8 ** 2) return { shield: true };
      const R = Bo.kind === 'core' ? 2.1 : Bo.kind === 'eye' ? 1.9 : 1.8;
      if ((x - Bo.x) ** 2 + (y - Bo.y) ** 2 + (z - Bo.z) ** 2 < R * R) return { boss: true };
      return null;
    }
    function hitBoss(p, body, k = 1, abs) {
      const Bo = S.boss; if (!Bo.alive) return;
      if (GUEST) { Bo.flash = 1; if (body) body.flash = 1; if (Math.random() < 0.5) play('hit'); burst(p[0], p[1], p[2], [2.6, 2, 1.2], 5, 3, 0.3, 0.07); NET.send({ t: 'hit', b: body && Bo.bodies ? Bo.bodies.indexOf(body) : -1, d: r2(DMG() * k), x: r2(p[0]), y: r2(p[1]), z: r2(p[2]) }); return; }
      const d = abs !== undefined ? abs : DMG() * k; Bo.flash = 1; Bo.awake = true;
      if (body) {
        if (!body.alive) return;
        body.hp -= d; body.flash = 1;
        if (body.hp <= 0) splitBody(Bo, body);
        Bo.hp = Bo.bodies.reduce((a, b) => a + (b.alive ? Math.max(0, b.hp) + HIVE_DESC[b.gen] * Bo.max : 0), 0);
      } else Bo.hp -= d;
      if (Math.random() < 0.5) play('hit');
      burst(p[0], p[1], p[2], [2.6, 2, 1.2], 5, 3, 0.3, 0.07);
      if (Bo.hp <= 0.001 || (body && !Bo.bodies.length)) bossDown(body || Bo);
    }
    function splitBody(Bo, b) {   // a body of the Hive falls: two smaller, quicker ones come out (twice)
      b.alive = false; play('boom', false); pl.shake = Math.min(1, pl.shake + 0.4);
      burst(b.x, b.y, b.z, [2.6, 2.2, 0.6], 70, 7, 1, 0.14); flash(b.x, b.y, b.z, [6, 5, 1], 14, 0.6);
      if (b.gen < 2) {
        for (let k = 0; k < 2; k++) { const a = Math.random() * 6.283; Bo.bodies.push({ x: b.x + Math.cos(a) * 1.2, z: b.z + Math.sin(a) * 1.2, y: b.y, r: b.r * 0.62, gen: b.gen + 1, hp: Bo.max * HIVE_SHARE[b.gen + 1], alive: true, t: 0, cd: 1 + k * 0.7, flash: 1, vx: Math.cos(a) * 7, vz: Math.sin(a) * 7, seed: Math.random() * 10, warn: 0, ch: 0 }); }
        toast(tr('La Colmena se divide', 'The Hive splits'), 1.8);
      }
      Bo.bodies = Bo.bodies.filter(q => q.alive);
    }
    function bossDown(at) {
      S.score += 3000 + 500 * S.level; paintHud();
      S.enemies.forEach(e => { if (e.boss && !e.dead) { e.hp = 0; killEnemy(e); } });
      S.orbs.forEach(o => { o.life = Math.min(o.life, 0.05); });
      ev({ t: 'bdown', l: S.level, x: r2(at.x), y: r2(at.y), z: r2(at.z) });
      bossFall(at);
    }
    function bossFall(at) {   // (also on a guest's screen)
      const Bo = S.boss; if (!Bo || !Bo.alive) return;
      Bo.alive = false; bossEl.hidden = true; play('core'); pl.shake = 1; rumble(1, 1, 900);
      for (let k = 0; k < 4; k++) burst(at.x + (Math.random() - 0.5) * 2, at.y + (Math.random() - 0.5) * 2, at.z + (Bo.fold ? 0 : (Math.random() - 0.5) * 2), [3, 2.4, 1.4], 120, 12, 2, 0.2);
      flash(at.x, at.y, at.z, [12, 9, 6], 30, 1.8);
      S.roomTarget[Bo.room] = 0.1;
      if (Bo.fold && S.fold) S.fold.outT = 2.4;   // and its fold comes undone
      const nm = cap(bossName(Bo));
      if (S.later) { release(tr(`¡${nm} cayó! `, `${nm} fell! `)); return; }
      paintCores();
      if (allDown()) openExit(tr(`¡${nm} cayó! La salida se abrió`, `${nm} fell! The exit is open`));
      else toast(tr(`¡${nm} cayó! Quedan ${coresLeft()} núcleos`, `${nm} fell! ${coresLeft()} cores left`), 4);
    }
    function wakeBoss(Bo) { Bo.awake = true; bossEl.hidden = false; play('boss'); pl.shake = 0.7; toast(cap(bossName(Bo)) + tr(' despertó', ' woke up'), 3); }
    const PHASE_TOAST = { core: [tr('Se rodea de escudos', 'It surrounds itself with shields'), tr('Está furioso', 'It is furious')], hive: [tr('La Colmena zumba más fuerte', 'The Hive hums louder'), tr('La Colmena enloquece', 'The Hive goes mad')],
      eye: [tr('El Ojo abre un segundo rayo', 'The Eye opens a second beam'), tr('El Ojo ya no deja de mirar', 'The Eye never stops looking now')], fold: [tr('Llueve luz', 'It rains light'), tr('Está furioso', 'It is furious')] };
    function bossPhase(Bo) {
      const ph = Bo.hp / Bo.max > 0.66 ? 1 : Bo.hp / Bo.max > 0.33 ? 2 : 3;
      if (ph !== Bo.phase) { Bo.phase = ph; play('warn'); flash(Bo.x, Bo.y, Bo.z, [6, 3, 2], 20, 0.8); toast(PHASE_TOAST[Bo.kind][ph - 2], 2.5); }
      bossFill.style.width = Math.max(0, Bo.hp / Bo.max * 100) + '%'; bossEl.className = 'nc-boss p' + ph;
      return ph;
    }
    let BT = pl;   // whom the boss goes after
    function updateBoss(dt) {
      const Bo = S.boss; if (!Bo || !Bo.alive || Bo.fold) return;
      const M = S.M, r = M.rooms[Bo.room];
      Bo.t += dt; Bo.flash = Math.max(0, Bo.flash - dt * 5); Bo.warn = Math.max(0, Bo.warn - dt);
      const inRoom = P => M.rid[Math.floor(P.z / CS) * M.W + Math.floor(P.x / CS)] === Bo.room;
      if (!Bo.awake) {
        if (!((!NET || meUp()) && inRoom(pl)) && !(NET && peersOn().some(inRoom))) return;
        wakeBoss(Bo);
      }
      BT = NET ? nearestP(Bo.x, Bo.z) || pl : pl;
      const ph = bossPhase(Bo);
      if (Bo.kind === 'hive') hiveTick(Bo, r, dt, ph);
      else if (Bo.kind === 'eye') eyeTick(Bo, r, dt, ph);
      else coreTick(Bo, r, dt, ph);
      MU.int = 1;
    }
    const defender = (x, z) => { const e = spawnEnemy('drone', x, z, true); e.boss = true; collide(e, e.r); return e; };
    function coreTick(Bo, r, dt, ph) {
      // it floats around its arena (faster each phase); in the last one it charges at you, warning first
      const cx = (r.x + r.w / 2) * CS, cz = (r.y + r.h / 2) * CS, ax = (r.w / 2 - 3) * CS, az = (r.h / 2 - 3) * CS, k = 0.6 + ph * 0.35;
      let tx = cx + ax * Math.sin(Bo.t * 0.23 * k), tz = cz + az * Math.sin(Bo.t * 0.31 * k + 1), ty = 3.4 + Math.sin(Bo.t * 0.8) * 0.5;
      if (ph === 3) {
        Bo.chargeT -= dt;
        if (Bo.chargeT <= 0 && !Bo.charge) { Bo.warn = 0.7; Bo.chargeT = 5.5; Bo.charge = 0.0001; Bo.cTo = [BT.x, BT.z]; play('warn'); }
        if (Bo.charge && Bo.warn <= 0) { Bo.charge += dt; tx = Bo.cTo[0]; tz = Bo.cTo[1]; ty = 2.4; if (Bo.charge > 1.1) Bo.charge = 0; }
      }
      const fol = Bo.charge && Bo.warn <= 0 ? 3.2 : 0.9;
      Bo.x += (tx - Bo.x) * Math.min(1, dt * fol); Bo.z += (tz - Bo.z) * Math.min(1, dt * fol); Bo.y += (ty - Bo.y) * Math.min(1, dt * 2);
      Bo.x = Math.max((r.x + 2) * CS, Math.min((r.x + r.w - 2) * CS, Bo.x)); Bo.z = Math.max((r.y + 2) * CS, Math.min((r.y + r.h - 2) * CS, Bo.z));
      // attacks
      const dx = BT.x - Bo.x, dz = BT.z - Bo.z, d = Math.hypot(dx, dz) || 1, toY = (EYE - 0.3 - Bo.y);
      const orb = (a, v, wob) => S.orbs.push({ x: Bo.x + Math.cos(a) * 2, y: Bo.y, z: Bo.z + Math.sin(a) * 2, vx: Math.cos(a) * v, vy: toY * v / Math.max(4, d), vz: Math.sin(a) * v, life: 5, wob: wob || 0, ph: Math.random() * 6 });
      Bo.cd -= dt;
      if (Bo.stream > 0) { Bo.stream -= dt; Bo.sT -= dt; if (Bo.sT <= 0) { Bo.sT = 0.11; Bo.spin += 0.45; orb(Bo.spin, 7); orb(Bo.spin + Math.PI, 7); } }
      if (Bo.cd <= 0) {
        if (ph === 1) { for (let q = 0; q < 14; q++) orb(q / 14 * Math.PI * 2 + Bo.t, 6.5); Bo.cd = 2.6; }
        else if (ph === 2) { Bo.stream = 1.6; Bo.sT = 0; Bo.cd = 3.4; if ((Bo.n2 = (Bo.n2 || 0) + 1) % 2 === 0) for (let q = 0; q < 2 + Math.floor(S.level / 5); q++) { const a = Math.random() * 6.28; defender(Bo.x + Math.cos(a) * 3, Bo.z + Math.sin(a) * 3); } }
        else { const a0 = Math.atan2(dz, dx); for (let q = -2; q <= 2; q++) orb(a0 + q * 0.16, 9, 0.5); if (Math.random() < 0.5) for (let q = 0; q < 10; q++) orb(q / 10 * Math.PI * 2, 6); Bo.cd = 1.4; }
        play('orb');
      }
      // touching it hurts; it is solid
      const hd = Math.hypot(pl.x - Bo.x, pl.z - Bo.z);
      if (hd < 2.3 && Math.abs(Bo.y - EYE) < 2.4) { if (hd > 0) { pl.x = Bo.x + (pl.x - Bo.x) / hd * 2.3; pl.z = Bo.z + (pl.z - Bo.z) / hd * 2.3; } if (!Bo.touchCd || S.t > Bo.touchCd) { Bo.touchCd = S.t + 1; hurt(18, Bo.x, Bo.z); } }
    }
    // the Hive: one big body that splits in two, and again; the small ones charge at you (they flash red first)
    function hiveTick(Bo, r, dt, ph) {
      const x0 = (r.x + 2) * CS, x1 = (r.x + r.w - 2) * CS, z0 = (r.y + 2) * CS, z1 = (r.y + r.h - 2) * CS, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      let sx = 0, sz = 0, n = 0;
      for (const b of Bo.bodies) {
        if (!b.alive) continue;
        b.t += dt; b.cd -= dt; b.flash = Math.max(0, b.flash - dt * 5); b.warn = Math.max(0, b.warn - dt);
        const dx = BT.x - b.x, dz = BT.z - b.z, d = Math.hypot(dx, dz) || 1, fast = 1 + (ph - 1) * 0.25;
        let tx, tz, ty, k;
        if (b.gen === 0) { tx = cx + (x1 - cx) * 0.6 * Math.sin(b.t * 0.3 * fast); tz = cz + (z1 - cz) * 0.6 * Math.sin(b.t * 0.37 * fast + 1); ty = 3.4 + Math.sin(b.t) * 0.4; k = 0.8; }
        else if (b.gen === 1) { const a = Math.atan2(-dz, -dx) + Math.sin(b.t * 0.7 + b.seed) * 1.1; tx = BT.x + Math.cos(a) * 6.5; tz = BT.z + Math.sin(a) * 6.5; ty = 2.6 + Math.sin(b.t * 1.3 + b.seed) * 0.6; k = 1.3 * fast; }
        else {
          if (!b.ch && b.cd <= 0) { b.warn = 0.55; b.ch = 0.0001; b.cTo = [BT.x, BT.z]; play('warn'); }
          if (b.ch && b.warn <= 0) { tx = b.cTo[0]; tz = b.cTo[1]; k = 4.5; b.ch += dt; if (b.ch > 1) { b.ch = 0; b.cd = 1.4 + Math.random(); } }
          else { const a = b.t * 0.9 * fast + b.seed; tx = BT.x + Math.cos(a) * 5; tz = BT.z + Math.sin(a) * 5; k = 1.6; }
          ty = 1.5;
        }
        b.x += (tx - b.x) * Math.min(1, dt * k) + b.vx * dt; b.z += (tz - b.z) * Math.min(1, dt * k) + b.vz * dt; b.y += (ty - b.y) * Math.min(1, dt * 2);
        b.vx *= Math.exp(-dt * 3); b.vz *= Math.exp(-dt * 3);
        for (const o of Bo.bodies) if (o !== b && o.alive) { const ox = b.x - o.x, oz = b.z - o.z, od = Math.hypot(ox, oz), m = b.r + o.r; if (od < m && od > 1e-3) { b.x += ox / od * (m - od) * 0.5; b.z += oz / od * (m - od) * 0.5; } }
        b.x = Math.max(x0, Math.min(x1, b.x)); b.z = Math.max(z0, Math.min(z1, b.z));
        if (b.gen < 2 && b.cd <= 0) {
          const orb = (a, v, wob) => S.orbs.push({ x: b.x + Math.cos(a) * b.r, y: b.y, z: b.z + Math.sin(a) * b.r, vx: Math.cos(a) * v, vy: (EYE - 0.3 - b.y) * v / Math.max(4, d), vz: Math.sin(a) * v, life: 5, wob: wob || 0, ph: Math.random() * 6 });
          if (b.gen === 0) { for (let q = 0; q < 12; q++) orb(q / 12 * 6.283 + b.t, 6); b.cd = 2.6 - ph * 0.2; if (ph >= 2 && Math.random() < 0.5) defender(b.x + 3, b.z); }
          else { const a0 = Math.atan2(dz, dx); for (let q = -1; q <= 1; q++) orb(a0 + q * 0.2, 8.5, 0.3); b.cd = 1.7 + Math.random() * 0.6; }
          play('orb');
        }
        const hd = Math.hypot(pl.x - b.x, pl.z - b.z), rr = b.r + 0.4;
        if (hd < rr && Math.abs(b.y - EYE) < b.r + 1.4) { if (hd > 0) { pl.x = b.x + (pl.x - b.x) / hd * rr; pl.z = b.z + (pl.z - b.z) / hd * rr; } if (!b.touchCd || S.t > b.touchCd) { b.touchCd = S.t + 0.8; hurt(b.gen === 2 ? 10 : 16, b.x, b.z); } }
        sx += b.x; sz += b.z; n++;
      }
      if (n) { Bo.x = sx / n; Bo.z = sz / n; Bo.y = 3; }
    }
    // the Eye: it hangs over its arena and sweeps it with beams (a thin red line warns first); the pillars cast shadows, the dash goes through
    function eyeTick(Bo, r, dt, ph) {
      const cx = (r.x + r.w / 2) * CS, cz = (r.y + r.h / 2) * CS;
      let tx = cx, tz = cz;
      if (ph === 3) { tx += Math.sin(Bo.t * 0.35) * (r.w / 2 - 4) * CS * 0.6; tz += Math.sin(Bo.t * 0.47 + 1) * (r.h / 2 - 4) * CS * 0.6; }
      Bo.x += (tx - Bo.x) * Math.min(1, dt * 0.6); Bo.z += (tz - Bo.z) * Math.min(1, dt * 0.6); Bo.y = 4.4 + Math.sin(Bo.t * 0.9) * 0.25;
      const want = Math.atan2(BT.z - Bo.z, BT.x - Bo.x); let dl = want - Bo.look; dl = Math.atan2(Math.sin(dl), Math.cos(dl)); Bo.look += dl * Math.min(1, dt * 2.5);
      Bo.bT -= dt;
      if (Bo.bs === 'idle' && Bo.bT <= 0) { Bo.bs = 'aim'; Bo.bT = 0.9; Bo.dir = Math.random() < 0.5 ? 1 : -1; Bo.a = want - Bo.dir * (ph === 3 ? 0.35 : 1.0); play('warn'); }
      else if (Bo.bs === 'aim' && Bo.bT <= 0) { Bo.bs = 'fire'; Bo.bT = ph === 1 ? 2.3 : ph === 2 ? 2.8 : 3.6; play('beam'); }
      else if (Bo.bs === 'fire') { Bo.a += Bo.dir * dt * (ph === 1 ? 0.9 : ph === 2 ? 1.1 : 1.5); if (Bo.bT <= 0) { Bo.bs = 'idle'; Bo.bT = ph === 1 ? 2.2 : ph === 2 ? 1.8 : 1.2; } }
      Bo.beams = [];
      if (Bo.bs !== 'idle') for (let k = 0; k < (ph === 1 ? 1 : 2); k++) {
        const a = Bo.a + k * Math.PI, dx = Math.cos(a), dz = Math.sin(a);
        let L = 1; while (L < 40 && !solidAt(Bo.x + dx * L, Bo.z + dz * L)) L += 0.15;
        const bm = { a: [Bo.x + dx * 1.2, Bo.y - 0.5, Bo.z + dz * 1.2], b: [Bo.x + dx * L, 0.3, Bo.z + dz * L], on: Bo.bs === 'fire' };
        Bo.beams.push(bm);
        if (bm.on && S.state === 'play' && pl.dashT <= 0 && !S.demo) {   // you, against the line (from above), and how high the beam is where you are
          const px = pl.x - Bo.x, pz = pl.z - Bo.z, along = px * dx + pz * dz, side = Math.abs(-px * dz + pz * dx);
          if (along > 0 && along < L && side < 0.6 && bm.a[1] + (bm.b[1] - bm.a[1]) * along / L < 2.6) {
            S.hp = Math.max(0, S.hp - (32 + S.level) * dt); pl.hurtT = Math.max(pl.hurtT, 0.3); pl.lastHurt = S.t; pl.shake = Math.min(1, pl.shake + dt * 2);
            if ((Bo.burnT -= dt) <= 0) { Bo.burnT = 0.16; play('burn'); rumble(0.4, 0.6, 150); }
            if (S.hp <= 0) die();
          }
        }
      }
      Bo.cd -= dt;
      if (Bo.cd <= 0 && Bo.bs === 'idle') {
        const d = Math.hypot(BT.x - Bo.x, BT.z - Bo.z) || 1;
        for (let q = 0; q < 10; q++) { const a = q / 10 * 6.283 + Bo.t; S.orbs.push({ x: Bo.x + Math.cos(a) * 1.8, y: Bo.y - 0.5, z: Bo.z + Math.sin(a) * 1.8, vx: Math.cos(a) * 6, vy: (EYE - 0.3 - Bo.y) * 6 / Math.max(4, d), vz: Math.sin(a) * 6, life: 5, wob: ph === 3 ? 0.4 : 0, ph: Math.random() * 6 }); }
        if (ph >= 2) for (let q = 0; q < 2; q++) { const a = Math.random() * 6.283; defender(Bo.x + Math.cos(a) * 3, Bo.z + Math.sin(a) * 3); }
        Bo.cd = ph === 1 ? 1.6 : 1.3; play('orb');
      }
      const hd = Math.hypot(pl.x - Bo.x, pl.z - Bo.z);
      if (hd < 2.2 && Math.abs(Bo.y - EYE) < 3.2) { if (hd > 0) { pl.x = Bo.x + (pl.x - Bo.x) / hd * 2.2; pl.z = Bo.z + (pl.z - Bo.z) / hd * 2.2; } if (!Bo.touchCd || S.t > Bo.touchCd) { Bo.touchCd = S.t + 1; hurt(14, Bo.x, Bo.z); } }
    }
    // the Greater Fold: a boss on the side (inside its fold); rings of orbs, rain of light, and charges across the screen
    function updateFoldBoss(dt) {
      const Bo = S.boss; if (!Bo || !Bo.alive || !Bo.fold || !S.fold) return;
      const Fd = S.fold.F;
      Bo.t += dt; Bo.flash = Math.max(0, Bo.flash - dt * 5); Bo.warn = Math.max(0, Bo.warn - dt);
      if (!Bo.awake) { if (S.fold.tr < 1) return; wakeBoss(Bo); }
      const ph = bossPhase(Bo), k = 0.7 + ph * 0.3;
      let tx = Fd.bx + Fd.bw * Math.sin(Bo.t * 0.22 * k), ty = Fd.by + 1.8 * Math.sin(Bo.t * 0.7 * k);
      if (ph === 3) {
        Bo.chargeT -= dt;
        if (Bo.chargeT <= 0 && !Bo.charge) { Bo.warn = 0.75; Bo.chargeT = 5; Bo.charge = 0.0001; Bo.cTo = [f2.x, f2.y + 1.2]; play('warn'); }
        if (Bo.charge && Bo.warn <= 0) { Bo.charge += dt; tx = Bo.cTo[0]; ty = Bo.cTo[1]; if (Bo.charge > 1.1) Bo.charge = 0; }
      }
      const fol = Bo.charge && Bo.warn <= 0 ? 3.4 : 0.9;
      Bo.x += (tx - Bo.x) * Math.min(1, dt * fol); Bo.y += (ty - Bo.y) * Math.min(1, dt * (fol + 0.6));
      const dx = f2.x - Bo.x, dy = f2.y + 1 - Bo.y;
      const orb = (a, v, x, y) => S.orbs.push({ x: x === undefined ? Bo.x + Math.cos(a) * 1.7 : x, y: y === undefined ? Bo.y + Math.sin(a) * 1.7 : y, z: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 0, life: 5, wob: 0 });
      Bo.cd -= dt;
      if (Bo.stream > 0) { Bo.stream -= dt; Bo.sT -= dt; if (Bo.sT <= 0) { Bo.sT = 0.12; Bo.spin += 0.5; orb(Bo.spin, 6.5); orb(Bo.spin + Math.PI, 6.5); } }
      if (Bo.cd <= 0) {
        if (ph === 1) { for (let q = 0; q < 12; q++) orb(q / 12 * 6.283 + Bo.t, 5.5); Bo.cd = 2.4; }
        else if (ph === 2) { for (let q = 0; q < 7; q++) orb(-Math.PI / 2, 6 + Math.random() * 2, f2.x + (q - 3) * 2.4 + Math.random(), Fd.maxY + 9 + Math.random() * 2); if ((Bo.n2 = (Bo.n2 || 0) + 1) % 2 === 0) { const e = spawnEnemy('drone', Bo.x, 0, true); e.y = Bo.y; e.z = 0; e.vy = 0; e.boss = true; } Bo.cd = 2.2; }
        else { const a0 = Math.atan2(dy, dx); for (let q = -2; q <= 2; q++) orb(a0 + q * 0.17, 8); if (Math.random() < 0.5) { Bo.stream = 1.2; Bo.sT = 0; } Bo.cd = 1.5; }
        play('orb');
      }
      if (Math.hypot(dx, dy) < 2 && (!Bo.touchCd || S.t > Bo.touchCd)) { Bo.touchCd = S.t + 1; hurt(16, Bo.x); }
      MU.int = 1;
    }

    /* ── upgrades: between levels (and from the relics of the secret rooms) you choose one of three ── */
    const UPS = [
      { id: 'vida', ic: '✚', n: ['Corazón de neón', 'Neon heart'], d: ['+25 de energía máxima (y te cura)', '+25 max energy (and heals you)'], max: 4 },
      { id: 'cad', ic: '⟫', n: ['Gatillo nervioso', 'Twitchy trigger'], d: ['Disparás un 18 % más rápido', 'You shoot 18% faster'], max: 4 },
      { id: 'dmg', ic: '✦', n: ['Carga densa', 'Dense charge'], d: ['Cada impacto pega un 35 % más', 'Every hit deals 35% more'], max: 4 },
      { id: 'perf', ic: '➶', n: ['Perforante', 'Piercing'], d: ['Los disparos atraviesan un enemigo más', 'Shots go through one more enemy'], max: 3 },
      { id: 'dash', ic: '»', n: ['Impulso eléctrico', 'Electric dash'], d: ['El impulso recarga antes y daña lo que atravesás', 'The dash recharges sooner and hurts what you go through'], max: 3 },
      { id: 'vamp', ic: '♥', n: ['Absorción', 'Absorption'], d: ['Cada enemigo que cae te da 3 de energía', 'Every enemy that falls gives you 3 energy'], max: 3 },
      { id: 'regen', ic: '∞', n: ['Regeneración', 'Regeneration'], d: ['Si no te pegan por 4 s, recuperás energía', 'Unhurt for 4 s, you regain energy'], max: 3 },
      { id: 'vel', ic: '➤', n: ['Piernas largas', 'Long legs'], d: ['Te movés un 12 % más rápido', 'You move 12% faster'], max: 3 },
      { id: 'iman', ic: '◎', n: ['Imán', 'Magnet'], d: ['La energía del piso viene hacia vos y cura más', 'Energy on the floor comes to you and heals more'], max: 2 },
      { id: 'abanico', ic: '⋔', n: ['Abanico ancho', 'Wide fan'], d: ['El Abanico tira 4 disparos más', 'The Fan fires 4 more shots'], max: 2 },
      { id: 'rayo', ic: '⌇', n: ['Rayo largo', 'Long beam'], d: ['El Rayo llega un 50 % más lejos y pega más seguido', 'The Beam reaches 50% further and hits more often'], max: 2, need: () => pl.owned[2] },
      { id: 'split', ic: '⁂', n: ['Rebote que se divide', 'Splitting bounce'], d: ['Al rebotar por primera vez, el Rebote se parte en dos', 'On its first bounce, the Bounce splits in two'], max: 1, need: () => pl.owned[3] },
    ];
    const upN = id => pl.up[id] || 0;
    const DMG = () => (1 + 0.35 * upN('dmg')) * (1 + 0.08 * mN('dmg')) * (S.demo ? 2.5 : 1), rateK = () => 0.82 ** upN('cad'), beamK = () => 1 + 0.5 * upN('rayo'), maxHp = () => 100 + 25 * upN('vida') + 10 * mN('vida'), velK = () => 1 + 0.12 * upN('vel');
    S.hp = maxHp();
    const pickEl = el('div', 'nc-pick'); pickEl.hidden = true; wrap.append(pickEl);
    let pickOpts = null, pickThen = null, pickSel = 1;
    function offerUps(then, title) {
      const rnd = J.mulberry((seed + S.level * 977 + (S.picks || 0) * 131) >>> 0);   // the same offers for the same seed (the daily one is fair)
      const pool = UPS.filter(u => upN(u.id) < u.max && (!u.need || u.need())), opts = [];
      while (opts.length < 3 + mN('pick') && pool.length) opts.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
      if (!opts.length) { then(); return; }
      S.state = 'pick'; firing = false; Object.keys(K).forEach(k => { K[k] = false; });
      pickOpts = opts; pickThen = then; pickSel = Math.min(1, opts.length - 1);
      if (S.demo) { setTimeout(() => choose(Math.floor(Math.random() * opts.length)), 600); }
      if (locked()) document.exitPointerLock();
      pickEl.innerHTML = '';
      pickEl.append(el('b', null, title), el('small', null, PAD.on ? tr('Elegí una mejora · ◀ ▶ y A', 'Choose an upgrade · ◀ ▶ and A') : tr('Elegí una mejora', 'Choose an upgrade')));
      const row = el('div', 'row');
      opts.forEach((u, i) => {
        const c = el('button', 'card' + (i === pickSel ? ' on' : ''));
        c.append(el('i', null, u.ic), el('strong', null, L2(u.n)), el('span', null, L2(u.d)), el('em', null, '●'.repeat(upN(u.id) + 1) + '○'.repeat(u.max - upN(u.id) - 1)));
        if (!touch && !PAD.on) c.append(el('kbd', null, String(i + 1)));
        c.addEventListener('click', e => { e.stopPropagation(); choose(i); });
        row.append(c);
      });
      pickEl.append(row);
      const have = UPS.filter(u => upN(u.id));
      if (have.length) pickEl.append(el('div', 'have', have.map(u => u.ic + (upN(u.id) > 1 ? '×' + upN(u.id) : '')).join('  ')));
      pickEl.hidden = false; play('npc');
    }
    function movePick(d) { if (!pickOpts) return; pickSel = (pickSel + d + pickOpts.length) % pickOpts.length; pickEl.querySelectorAll('.card').forEach((c, i) => c.classList.toggle('on', i === pickSel)); play('swap'); }
    function choose(i) {
      if (S.state !== 'pick' || !pickOpts || !pickOpts[i]) return;
      const u = pickOpts[i], then = pickThen; pl.up[u.id] = upN(u.id) + 1; S.picks = (S.picks || 0) + 1;
      if (u.id === 'vida') S.hp = Math.min(maxHp(), S.hp + 25);
      pickEl.hidden = true; pickOpts = pickThen = null; S.state = 'play'; last = performance.now(); play('pickup');
      toast(`${u.ic} ${L2(u.n)}`, 2.2);
      then(); if (!DEMO) lock();
    }

    /* ── the secret rooms: a wall that answers to shots ── */
    function wallHit(x, z) {
      const Sc = S.secret; if (!Sc || Sc.open) return;
      if (Math.floor(z / CS) * S.M.W + Math.floor(x / CS) !== Sc.door) return;
      if (GUEST) { Sc.flash = 1; play('clang'); NET.send({ t: 'wall', x: r2(x), z: r2(z) }); return; }
      Sc.hits++; Sc.flash = 1; play('clang'); pl.shake = Math.min(1, pl.shake + 0.1);
      if (Sc.hits >= 3) openSecret();
    }
    function openSecret() {
      const Sc = S.secret, M = S.M; if (!Sc || Sc.open) return; Sc.open = true;
      M.grid[Sc.door] = 0; M.ceil[Sc.door] = 4; M.rid[Sc.door] = Sc.room;
      if (levelGL) { gl.deleteBuffer(levelGL.buf); gl.deleteVertexArray(levelGL.vao); }
      levelGL = meshVao(levelMesh(M), [[0, 3], [1, 3], [2, 2], [3, 4]]);
      S.flowCell = -1;
      const r = M.rooms[Sc.room], X = (r.cx + 0.5) * CS, Z = (r.cy + 0.5) * CS;
      if (!GUEST) S.pickups.push({ x: X, z: Z, t: 0, kind: 'relic', id: ++S.pid }, { x: (r.x + 0.5) * CS, z: (r.y + 0.5) * CS, t: 0, id: ++S.pid }, { x: (r.x + 2.5) * CS, z: (r.y + 2.5) * CS, t: 0, id: ++S.pid });
      ev({ t: 'secret', l: S.level });
      const fx = (Sc.x + 0.5) * CS, fz = (Sc.y + 0.5) * CS;
      burst(fx, 1.6, fz, [2.6, 0.8, 2.4], 90, 6, 1, 0.12); flash(fx, 1.6, fz, [6, 2, 6], 14, 0.8);
      if (!GUEST) { S.score += 1500; paintHud(); } play('open'); toast(tr('¡Una sala secreta!', 'A secret room!'), 3);
      if (!NET && !S.demo && Math.random() < 0.4) S.owl = { x: (r.x + 2.5) * CS - 0.6, z: (r.y + 0.5) * CS + 0.6, t: 0, blink: 3, gone: false, fade: 1 };   // in a corner, high up
    }
    function owlFound() {
      const o = S.owl; if (!o || o.gone) return;
      o.gone = true; let n = 1;
      try { n = (+localStorage.getItem('nucleo_owls') || 0) + 1; localStorage.setItem('nucleo_owls', String(n)); } catch (e) { /* private mode */ }
      S.score += 2000; S.hp = maxHp(); paintHud(); play('npc');
      burst(o.x, 2.4, o.z, [2.2, 1.6, 2.6], 120, 5, 1.6, 0.12); flash(o.x, 2.4, o.z, [5, 4, 6], 14, 1);
      toast(tr(`¡Encontraste al búho pixelado! +2000 y energía llena · búhos: ${n}`, `You found the pixelated owl! +2000 and full energy · owls: ${n}`), 4.5);
    }

    /* ── folds: a side-scrolling zone (same world, one dimension less) ── */
    const f2 = { x: 0, y: 0, vx: 0, vy: 0, ground: false, coyote: 0, buf: 0, held: false, face: 1, ax: 4, ay: 0.5, aimA: 0.12, dashT: 0, airDash: true, sx: 0, sy: 0, run: 0, cr: 0, crouch: false, handT: -9, target: null };
    let foldGL = null;
    function enterFold() {
      const Pt = S.portal; if (!Pt || Pt.done) return;
      const slot = Math.min(14, Pt.room);
      if (foldGL) { gl.deleteBuffer(foldGL.buf); gl.deleteVertexArray(foldGL.vao); }
      foldGL = meshVao(foldMesh(Pt.F, slot), [[0, 3], [1, 3], [2, 2], [3, 4]]);
      S.fold = { F: Pt.F, saved: { enemies: S.enemies, bolts: S.bolts, orbs: S.orbs, parts: S.parts, flashes: S.flashes }, tr: 0, outT: 0, cam: [0, 1.5] };
      S.enemies = []; S.bolts = []; S.orbs = []; S.parts = []; S.flashes = [];
      Pt.F.en.forEach(q => { const e = spawnEnemy(q.type, q.x, 0, false); e.y = e.hy = q.y; e.hx = q.x; e.z = 0; e.vy = 0; });
      Object.assign(f2, { x: 0, y: 0, vx: 0, vy: 0, ground: true, coyote: 0, buf: 0, held: false, face: 1, ax: 4, ay: 0.5, dashT: 0, airDash: true, sx: 0, sy: 0, cr: 0, crouch: false, handT: -9, target: null });
      S.fold.cam = [f2.x + 2, f2.y + 1.5];
      S.mode = 'fold'; firing = false; S.fx = 1; play('fold');
      S.canTalk = false; promptEl.hidden = true; jumpBtn.hidden = !touch; mapCv.style.visibility = 'hidden';
      toast(touch ? tr('Un pliegue · arrastrá a la derecha para apuntar (si no, apunta solo) · palanca abajo para agacharte', 'A fold · drag on the right to aim (otherwise it aims by itself) · stick down to crouch')
        : tr('Un pliegue · A D moverse · W o Espacio saltar · S agacharse · Shift impulso · mouse apuntar', 'A fold · A D move · W or Space jump · S crouch · Shift dash · mouse aims'), 4.5);
    }
    function exitFold() {
      const Pt = S.portal, Fo = S.fold; if (!Fo) return;
      S.enemies = Fo.saved.enemies; S.bolts = Fo.saved.bolts; S.orbs = Fo.saved.orbs; S.parts = Fo.saved.parts; S.flashes = Fo.saved.flashes;
      S.mode = '3d'; S.fold = null; Pt.done = true; S.fx = 1; play('fold');
      pl.x = Pt.fx + Pt.nx * 0.6; pl.z = Pt.fz + Pt.nz * 0.6; pl.vx = pl.vz = 0; pl.yaw = Math.atan2(Pt.nx, -Pt.nz); pl.pitch = 0;
      jumpBtn.hidden = true; mapCv.style.visibility = ''; cross.style.left = cross.style.top = '';
      toast(coresLeft() ? tr('El pliegue se deshizo', 'The fold came undone') : tr('Todos los núcleos apagados: ¡la salida se abrió!', 'All cores down: the exit is open!'), 2.5);
    }
    function dash2() {
      if (S.state !== 'play' || S.mode !== 'fold' || pl.dashCd > 0 || (!f2.ground && !f2.airDash)) return;
      if (!f2.ground) f2.airDash = false;
      f2.dashT = 0.16; f2.vx = f2.face * 17; f2.vy = 0; pl.dashMax = pl.dashCd = 0.7 * 0.75 ** upN('dash'); pl.dashId++; play('dash');
      burst(f2.x, f2.y + 0.8, 0, [0.3, 0.8, 1.6], 14, 2.5, 0.4, 0.08);
    }
    const inPlat = (x, y) => { const P = S.fold.F.P; for (let i = 0; i < P.length; i++) { const q = P[i]; if (x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1) return true; } return false; };
    // on a phone, when you haven't moved the sight lately: the nearest thing you can hit, in front (or close behind)
    function autoTarget2() {
      const sh = shoulder2(); let best = null, bd = 16;
      for (const e of S.enemies) {
        if (e.dead || !e.awake || (e.type === 'phase' && Math.abs(e.z) > 0.8)) continue;   // a violet one out of the plane can't be hit
        const ex = e.x - sh[0], ey = e.y - sh[1], d = Math.hypot(ex, ey) - (ex * f2.face > 0 ? 2 : 0);   // what's in front counts as a little nearer
        if (d < bd && ex * f2.face > -4) { bd = d; best = [ex + (e.vx || 0) * 0.12, ey + (e.vy || 0) * 0.12]; }   // a little ahead of where it's going
      }
      S.cores.forEach(c => { if (c.fold && c.alive) { const ex = c.x - sh[0], ey = c.y - sh[1], d = Math.hypot(ex, ey); if (d < bd && ex * f2.face > 0) { bd = d; best = [ex, ey]; } } });
      if (S.boss && S.boss.alive && S.boss.fold) { const ex = S.boss.x - sh[0], ey = S.boss.y - sh[1], d = Math.hypot(ex, ey); if (d < 20 && (!best || d < bd + 4)) best = [ex, ey]; }
      return best;
    }
    function fire2() {
      let dx = f2.ax, dy = f2.ay;
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const Wp = WEAPONS[pl.weapon], sh = shoulder2(), ox = sh[0] + dx * 0.9, oy = sh[1] + dy * 0.9, a0 = Math.atan2(dy, dx);   // out of the barrel
      const np = Wp.pellets + (pl.weapon === 1 ? 4 * upN('abanico') : 0);
      for (let k = 0; k < np; k++) {
        const a = a0 + (np > 1 ? (k / (np - 1) - 0.5) * 2 * Wp.spread : 0) + (Math.random() - 0.5) * (np > 1 ? 0.05 : 0.02);
        S.bolts.push({ x: ox, y: oy, z: 0, vx: Math.cos(a) * Wp.speed * 0.85, vy: Math.sin(a) * Wp.speed * 0.85, vz: 0, life: Wp.life * 0.85, w: pl.weapon, bounce: Wp.bounce || 0, pierce: upN('perf') });
      }
      pl.fireCd = Wp.rate * rateK(); pl.recoil = Wp.recoil; pl.shake = Math.min(1, pl.shake + Wp.shake * 0.8);
      if (Wp.push) f2.vx -= dx * 2.5;   // the fan kicks you back a little
      flash(ox, oy, 0.6, Wp.hot.map(v => v * 0.6), 5, 0.07); play(pl.weapon ? 'fan' : 'shot');
    }
    // where the shoulder is (the arms and the shots start there), and the run cycle
    function shoulder2() { return [f2.x - f2.face * 0.02, f2.y + 0.84 + bob2() + 0.56 - 0.38 * f2.cr]; }
    const bodyH2 = () => 1.7 - 0.62 * f2.cr;   // crouching: a smaller target
    function bob2() { return f2.ground && Math.abs(f2.vx) > 0.5 ? Math.abs(Math.sin(f2.run * 2.4)) * 0.05 : 0; }
    function updateFold(dt) {
      const Fo = S.fold, Fd = Fo.F;
      Fo.tr = Math.min(1, Fo.tr + dt / 1.0);
      if (Fo.outT > 0) { Fo.outT -= dt; if (Fo.outT <= 0) { exitFold(); return; } }
      // aim: the mouse (or a drag on the right of a phone screen, or the gamepad) moves a sight around you
      const k = touch && !PAD.on ? 0.012 * O.sensT : 0.012;
      if (mx || my) { f2.ax += mx * k; f2.ay -= my * k; f2.handT = S.t; const l = Math.hypot(f2.ax, f2.ay); if (l > 5) { f2.ax *= 5 / l; f2.ay *= 5 / l; } if (l < 1.2) { const s = 1.2 / (l || 1); f2.ax *= s; f2.ay *= s; } }
      if (touch && !PAD.on && S.t - f2.handT > 2.5) {
        // a phone, and the sight hasn't been moved for a while: it aims by itself (or rests ahead)
        const tg = f2.target = autoTarget2();
        const want = tg ? Math.atan2(tg[1], tg[0]) : (f2.face > 0 ? 0 : Math.PI);
        let d = want - f2.aimA; d = Math.atan2(Math.sin(d), Math.cos(d)); f2.aimA += d * Math.min(1, dt * (tg ? 14 : 8));
        f2.ax = Math.cos(f2.aimA) * 3; f2.ay = Math.sin(f2.aimA) * 3;
      } else { f2.target = null; f2.aimA = Math.atan2(f2.ay, f2.ax); }
      mx = my = 0;
      const ready = Fo.tr >= 1;
      let mv = ready ? (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0) + (stick ? stick.dx : 0) + (PAD.on ? PAD.lx : 0) : 0;
      mv = Math.max(-1, Math.min(1, mv));
      if (Math.abs(mv) > 0.2) f2.face = Math.sign(mv); else if (Math.abs(f2.ax) > 0.3) f2.face = Math.sign(f2.ax);
      // crouch: S / ↓, the stick pushed down, the gamepad's stick down. Only on the ground; you stay down while something is over your head
      const wantDown = ready && f2.ground && (K.KeyS || K.ArrowDown || (stick && stick.dy > 0.55 && Math.abs(stick.dx) < 0.8) || (PAD.on && PAD.ly > 0.55));
      if (wantDown) f2.crouch = true;
      else if (f2.crouch) { let room = true; for (const q of Fd.P) if (f2.x + 0.3 > q.x0 && f2.x - 0.3 < q.x1 && f2.y + 1.7 > q.y0 && f2.y + 0.2 < q.y1) { room = false; break; } if (room) f2.crouch = false; }
      f2.cr += ((f2.crouch ? 1 : 0) - f2.cr) * Math.min(1, dt * 14);
      if (f2.crouch) mv *= 0.4;
      pl.dashCd = Math.max(0, pl.dashCd - dt);
      if (f2.dashT > 0) { f2.dashT -= dt; }
      else {
        const acc = f2.ground ? 70 : 38; f2.vx += (mv * 8 * velK() - f2.vx) * Math.min(1, acc * dt / 8);
        f2.vy -= 30 * dt; if (!f2.held && f2.vy > 3) f2.vy -= 45 * dt;   // let go early: a shorter jump
        f2.vy = Math.max(f2.vy, -24);
      }
      f2.coyote = f2.ground ? 0.1 : Math.max(0, f2.coyote - dt); f2.buf = Math.max(0, f2.buf - dt);
      if (ready && f2.buf > 0 && (f2.ground || f2.coyote > 0) && !(f2.crouch && wantDown)) { f2.crouch = false; f2.vy = 11.5; f2.buf = 0; f2.coyote = 0; f2.ground = false; play('jump'); burst(f2.x, f2.y + 0.05, 0, [0.4, 1.2, 2], 8, 2, 0.3, 0.06); }
      // move and collide (the body: 0.6 wide, 1.7 tall), one axis at a time
      const P = Fd.P, hw = 0.3, hh = bodyH2();
      const nx = Math.max(1, Math.ceil(Math.abs(f2.vx * dt) / 0.2));   // in short steps: a dash can't skip a thin wall
      for (let k = 0; k < nx && f2.vx; k++) {
        f2.x += f2.vx * dt / nx;
        for (const q of P) if (f2.x + hw > q.x0 && f2.x - hw < q.x1 && f2.y + hh > q.y0 && f2.y < q.y1) { if (f2.vx > 0) f2.x = q.x0 - hw; else if (f2.vx < 0) f2.x = q.x1 + hw; f2.vx = 0; }
      }
      f2.y += f2.vy * dt; f2.ground = false;
      for (const q of P) if (f2.x + hw > q.x0 && f2.x - hw < q.x1 && f2.y + hh > q.y0 && f2.y < q.y1) {
        if (f2.vy <= 0 && f2.y - f2.vy * dt >= q.y1 - 0.05) { f2.y = q.y1; f2.ground = true; f2.airDash = true; f2.sx = Math.max(q.x0 + 0.6, Math.min(q.x1 - 0.6, f2.x)); f2.sy = q.y1; }
        else if (f2.vy > 0) f2.y = q.y0 - hh;
        f2.vy = 0;
      }
      f2.x = Math.max(-11, Math.min(Fd.end - 0.5, f2.x));
      if (f2.y < Fd.minY - 10) {   // into the void: it hurts, and you are back on the last platform
        hurt(12); f2.x = f2.sx; f2.y = f2.sy + 0.2; f2.vx = f2.vy = 0; S.fx = 0.6;
      }
      f2.run += Math.abs(f2.vx) * dt;
      if (f2.dashT > 0 && upN('dash')) for (const e of S.enemies) if (!e.dead && e.dashId !== pl.dashId && Math.hypot(e.x - f2.x, e.y - f2.y - 0.9) < e.r + 0.9) { e.dashId = pl.dashId; e.hp -= 2 * upN('dash') * DMG(); e.flash = 1; e.awake = true; burst(e.x, e.y, 0, [1.2, 2.4, 3], 16, 4, 0.4, 0.08); play('zap'); if (e.hp <= 0) killEnemy(e); }
      updateFoldBoss(dt);
      pl.fireCd -= dt;
      if (firing && ready && WEAPONS[pl.weapon].beam) beamTick(dt); else { S.beam = null; if (firing && ready && pl.fireCd <= 0) fire2(); }
      pl.hurtT = Math.max(0, pl.hurtT - dt); pl.recoil = Math.max(0, pl.recoil - dt * 8); pl.swap = Math.max(0, pl.swap - dt * 4);
      // the camera follows, a little ahead
      Fo.cam[0] += (f2.x + f2.face * 2.2 - Fo.cam[0]) * Math.min(1, dt * 4); Fo.cam[1] += (f2.y + 1.6 - Fo.cam[1]) * Math.min(1, dt * 3);
      // enemies, in the plane
      const er = S.errat; let near = 0;
      for (const e of S.enemies) {
        if (e.dead) continue;
        e.t += dt; e.flash = Math.max(0, e.flash - dt * 6); e.cd -= dt;
        const tx = f2.x, ty = f2.y + 1 - 0.4 * f2.cr, dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy), ph = e.type === 'phase';
        if (!e.awake) { if (Math.abs(dx) < 15 && Math.abs(dy) < 10) e.awake = true; else continue; }
        near++;
        if (ph) e.z = 2.4 * Math.max(0, Math.sin(e.t * 1.3 + e.seed)) ** 2;   // in and out of the plane: out in short dives, hittable ~70% of the time
        const inPlane = !ph || Math.abs(e.z) < 0.8;
        if (e.type === 'shoot') {
          e.x = e.hx + Math.sin(e.t * 0.8 + e.seed) * 1.2 * (0.4 + er); e.y = e.hy + Math.sin(e.t * 2.1) * 0.3;
          if (e.cd <= 0 && d < 15) {
            e.cd = Math.max(0.9, 1.8 - S.level * 0.08);
            const a0 = Math.atan2(dy, dx); (er > 0.35 ? [-0.25, 0, 0.25] : [0]).forEach(a => S.orbs.push({ x: e.x, y: e.y, z: 0, vx: Math.cos(a0 + a) * 8, vy: Math.sin(a0 + a) * 8, vz: 0, life: 4, wob: 0 }));
            play('orb');
          }
        } else {
          let ang = Math.atan2(dy, dx);
          if (er > 0 || ph) ang += Math.max(er, ph ? 0.6 : 0) * (Math.sin(e.t * 1.7 + e.seed) * 0.9 + Math.sin(e.t * 4.3 + e.seed * 2) * 0.45);
          const sp = (e.type === 'mini' ? 6 : e.type === 'drone' ? 3.8 + S.level * 0.15 : 3.1) * (1 + er * 0.8 * Math.max(0, Math.sin(e.t * 2.1 + e.seed)));
          e.vx += (Math.cos(ang) * sp - e.vx) * Math.min(1, dt * 4); e.vy = (e.vy || 0) + (Math.sin(ang) * sp - (e.vy || 0)) * Math.min(1, dt * 4);
          for (const o of S.enemies) { if (o === e || o.dead) continue; const ox = e.x - o.x, oy = e.y - o.y, od = Math.hypot(ox, oy), m = e.r + o.r + 0.2; if (od < m && od > 1e-3) { e.vx += ox / od * (m - od) * 60 * dt; e.vy += oy / od * (m - od) * 60 * dt; } }
          e.x += e.vx * dt; e.y += e.vy * dt;
          if (er > 0.15 && Math.random() < dt * 0.3 * er) { const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 2; const c = COL[e.type]; burst(e.x, e.y, e.z, [c[0] * 2, c[1] * 2, c[2] * 2], 12, 3, 0.4, 0.08); e.x += Math.cos(a) * r; e.y += Math.sin(a) * r; play('blink'); }
          if (inPlane && d < e.r + 0.75 && e.cd <= 0) { e.cd = 0.75; hurt(e.type === 'mini' ? 6 : 11, e.x); }
        }
      }
      S.enemies = S.enemies.filter(e => !e.dead);
      MU.int += (Math.min(1, near / 3) - MU.int) * Math.min(1, dt * 0.8);
      // shots and orbs in the plane
      for (const b of S.bolts) {
        for (let s = 0; s < 3 && b.life > 0; s++) {
          const px = b.x, py = b.y;
          b.x += b.vx * dt / 3; b.y += b.vy * dt / 3;
          if (inPlat(b.x, b.y) && b.bounce > 0) {
            b.bounce--; let f = false;
            if (inPlat(px, b.y)) { b.vy = -b.vy; f = true; } if (inPlat(b.x, py)) { b.vx = -b.vx; f = true; } if (!f) { b.vx = -b.vx; b.vy = -b.vy; }
            if (upN('split') && !b.child) { b.child = true; const c = Math.cos(0.45), sn = Math.sin(0.45); S.bolts.push({ ...b, x: px, y: py, vx: b.vx * c - b.vy * sn, vy: b.vx * sn + b.vy * c, child: true }); }
            b.x = px; b.y = py; burst(b.x, b.y, 0, WEAPONS[b.w].hot.map(v => v * 0.7), 6, 2.5, 0.25, 0.06); play('ping'); continue;
          }
          if (inPlat(b.x, b.y)) { b.life = 0; burst(b.x - b.vx * 0.004, b.y - b.vy * 0.004, 0, [0.5, 1.6, 2.6], 8, 3, 0.35, 0.07); flash(b.x, b.y, 0.5, [0.4, 1.2, 2], 4, 0.12); break; }
          for (const e of S.enemies) { if (e.dead || e === b.last || (e.type === 'phase' && Math.abs(e.z) > 0.8)) continue; if ((b.x - e.x) ** 2 + (b.y - e.y) ** 2 < (e.r + 0.2) ** 2) { b.last = e; if (b.pierce > 0) b.pierce--; else b.life = 0; e.awake = true; e.flash = 1; e.hp -= DMG() * (WEAPONS[b.w].dmg || 1); if (b.w) { const l = Math.hypot(b.vx, b.vy) || 1; e.vx += b.vx / l * WEAPONS[b.w].push; e.vy = (e.vy || 0) + b.vy / l * WEAPONS[b.w].push; } play('hit'); burst(b.x, b.y, 0, [2, 2, 2], 6, 3, 0.25, 0.06); if (e.hp <= 0) killEnemy(e); hitMark(); break; } }
          if (b.life <= 0) break;
          for (const c of S.cores) { if (!c.fold || !c.alive) continue; if ((b.x - c.x) ** 2 + (b.y - c.y) ** 2 < 1.15 ** 2) { b.life = 0; hitCore(c, WEAPONS[b.w].coreDmg || 1); burst(b.x, b.y, 0, [2.4, 2.2, 1.4], 8, 3, 0.3, 0.07); hitMark(); break; } }
          if (b.life > 0 && S.boss && S.boss.alive) { const h = bossHit(b.x, b.y, 0); if (h) { b.life = 0; hitTarget(h, [b.x, b.y, 0], WEAPONS[b.w].coreDmg || 1); } }
        }
        b.life -= dt;
      }
      S.bolts = S.bolts.filter(b => b.life > 0);
      for (const o of S.orbs) {
        o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt;
        if (inPlat(o.x, o.y)) { o.life = 0; burst(o.x, o.y, 0, [2.4, 0.9, 0.2], 10, 2.5, 0.4, 0.08); continue; }
        if (o.x > f2.x - 0.4 && o.x < f2.x + 0.4 && o.y > f2.y && o.y < f2.y + bodyH2()) { o.life = 0; hurt(9 + S.level, o.x); burst(o.x, o.y, 0, [2.4, 0.9, 0.2], 14, 3, 0.4, 0.08); }
      }
      S.orbs = S.orbs.filter(o => o.life > 0);
    }

    /* ── the end: this run among your best ones, the seed and a link to it ── */
    function finishRun() {
      const time = Math.round(S.time), N = J.store.nucleo = J.store.nucleo && Array.isArray(J.store.nucleo.runs) ? J.store.nucleo : { runs: [] };
      const me = { score: S.score, level: S.level, time, kills: S.kills, date: Date.now(), seed: seedCode, mode };
      N.runs.push(me); N.runs.sort((a, b) => b.score - a.score || a.time - b.time); const rank = N.runs.indexOf(me); N.runs = N.runs.slice(0, 8);
      if (mode === 'hoy') { const k = J.dayKey(); if (!N.day || N.day.k !== k) N.day = { k, best: 0, tries: 0 }; N.day.tries++; N.day.best = Math.max(N.day.best, S.score); }
      const N2 = metaStore(), earned = Math.max(1, Math.floor(S.score / 900) + (S.level - 1) * 2); N2.frag += earned;
      if (mode === 'semana') { const Wk = weekStore(); Wk.tries++; if (S.score > Wk.best) { Wk.best = S.score; Wk.lv = S.level; } }
      J.save();
      const box = el('div', 'nc-runs'), tb = el('table'), row = (cells, cls) => { const r = el('tr', cls || ''); cells.forEach(c => r.append(el('td', null, String(c)))); return r; };
      box.append(el('b', null, tr('Tus mejores partidas', 'Your best runs')));
      const fmtD = d => new Date(d).toLocaleDateString(J.LOCALE, { day: 'numeric', month: 'short' });
      const line = (r, i) => row([i + 1, r.score.toLocaleString(J.LOCALE), tr('nivel ', 'level ') + r.level, J.mmss(r.time || 0), r.mode === 'hoy' ? tr('del día', 'daily') : fmtD(r.date)], r === me ? 'me' : '');
      N.runs.forEach((r, i) => tb.append(line(r, i)));
      if (rank >= N.runs.length) tb.append(line(me, rank));
      box.append(tb);
      const link = `https://pudrus.xyz/juegos/#nucleo/${mode === 'hoy' ? 'dia' : mode === 'semana' ? 'semana' : 's' + seedCode.toLowerCase()}`;
      const sd = el('p', 'nc-seed'); sd.append(el('span', null, (mode === 'hoy' ? tr('Semilla del día ', 'Daily seed ') : tr('Semilla ', 'Seed ')) + seedCode + (mode === 'hoy' && N.day ? tr(` · hoy: ${N.day.tries} intento${N.day.tries > 1 ? 's' : ''}, mejor ${N.day.best.toLocaleString(J.LOCALE)}`, ` · today: ${N.day.tries} tr${N.day.tries > 1 ? 'ies' : 'y'}, best ${N.day.best.toLocaleString(J.LOCALE)}`) : '')));
      const cp = el('button', 'jg-btn', tr('Copiar link de esta semilla', 'Copy this seed’s link'));
      cp.addEventListener('click', () => { if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => { cp.textContent = tr('Link copiado ✓', 'Link copied ✓'); }, () => {}); });
      sd.append(cp); box.append(sd);
      const pts = S.score.toLocaleString(J.LOCALE);
      const share = mode === 'hoy' ? tr(`PUDRUS · Núcleo · semilla del día ${new Date().toLocaleDateString(J.LOCALE)}: nivel ${S.level} · ${pts} puntos ◆`, `PUDRUS · Core · daily seed ${new Date().toLocaleDateString(J.LOCALE)}: level ${S.level} · ${pts} points ◆`)
        : tr(`PUDRUS · Núcleo: nivel ${S.level} · ${pts} puntos · semilla ${seedCode} ◆`, `PUDRUS · Core: level ${S.level} · ${pts} points · seed ${seedCode} ◆`);
      ctx.done({ score: S.score, text: tr(`Llegaste al nivel ${S.level}`, `You reached level ${S.level}`), detail: tr(`${S.kills} enemigos · ${S.level - 1} niveles completos · ${J.mmss(time)}`, `${S.kills} enemies · ${S.level - 1} levels cleared · ${J.mmss(time)}`), better: 'high', share: share + '\n' + link, extra: mode === 'semana' ? [weekBox(), metaShop(earned), box] : [metaShop(earned), box] });
    }

    function metaShop(earned) {   // the workshop, under the result
      const N = metaStore(), box = el('div', 'nc-runs nc-meta');
      const paint = () => {
        box.innerHTML = '';
        box.append(el('b', null, tr(`◆ Taller · +${earned} fragmentos · tenés ${N.frag}`, `◆ Workshop · +${earned} shards · you have ${N.frag}`)));
        box.append(el('p', 'nc-seed', tr('Mejoras que quedan para tus próximas partidas en «Partida» (la semilla del día y el desafío semanal son iguales para todos).', 'Upgrades that stay for your next runs in «Run» (the daily seed and the weekly challenge are the same for everyone).')));
        META.forEach(m => {
          const lv = N.meta[m.id] || 0, max = m.cost.length, row = el('div', 'nc-mrow');
          row.append(el('i', null, m.ic), el('span', null, L2(m.n) + ' ' + '●'.repeat(lv) + '○'.repeat(max - lv)), el('small', null, L2(m.d)));
          if (lv < max) { const c = m.cost[lv], b = el('button', 'jg-btn', '◆ ' + c); b.disabled = N.frag < c; b.addEventListener('click', () => { if (N.frag < c) return; N.frag -= c; N.meta[m.id] = lv + 1; J.save(); paint(); }); row.append(b); }
          else row.append(el('em', null, tr('completo', 'maxed')));
          box.append(row);
        });
      };
      paint(); return box;
    }
    function weekBox() {   // this week's ranking: you and the friends whose links you opened
      const N = metaStore(), Wk = weekStore(), box = el('div', 'nc-runs nc-week');
      box.append(el('b', null, tr(`Desafío semanal · semana ${Wk.k.split('-')[1]}`, `Weekly challenge · week ${Wk.k.split('-')[1]}`)));
      const name = el('input'); name.maxLength = 14; name.placeholder = tr('Tu nombre', 'Your name'); name.value = N.name || '';
      name.addEventListener('input', () => { N.name = cleanName(name.value); J.save(); paintT(); });
      const tb = el('table'), paintT = () => {
        tb.innerHTML = '';
        const rows = [{ n: N.name || tr('Vos', 'You'), s: Wk.best, l: Wk.lv, me: true }, ...Wk.rivals].sort((a, b) => b.s - a.s);
        rows.forEach((r, i) => { const t = el('tr', r.me ? 'me' : ''); [i + 1, r.n, r.s.toLocaleString(J.LOCALE), tr('nivel ', 'level ') + r.l].forEach(c => t.append(el('td', null, String(c)))); tb.append(t); });
      };
      paintT();
      const cp = el('button', 'jg-btn', tr('Copiar link para desafiar a tus amigos', 'Copy a link to challenge your friends'));
      cp.addEventListener('click', () => {
        const nm = encodeURIComponent((N.name || tr('Anónimo', 'Anonymous')).replace(/ /g, '_'));
        const url = `https://pudrus.xyz/juegos/#nucleo/w${Wk.k}.${Wk.best.toString(36)}.${Wk.lv}.${nm}`;
        const txt = tr(`Núcleo · desafío semanal: hice ${Wk.best.toLocaleString(J.LOCALE)} puntos (nivel ${Wk.lv}). ¿Me superás? ◆`, `Core · weekly challenge: I scored ${Wk.best.toLocaleString(J.LOCALE)} points (level ${Wk.lv}). Can you beat me? ◆`) + '\n' + url;
        if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => { cp.textContent = tr('Link copiado ✓', 'Link copied ✓'); }, () => {});
      });
      const lab = el('label', 'nc-wname'); lab.append(el('span', null, tr('Nombre en el ranking: ', 'Name in the ranking: ')), name);
      box.append(lab, tb, el('p', 'nc-seed', tr(`Tu mejor de la semana · ${Wk.tries} intento${Wk.tries > 1 ? 's' : ''}. Los amigos que abran tu link aparecen acá cuando vos abras el de ellos.`, `Your best this week · ${Wk.tries} tr${Wk.tries > 1 ? 'ies' : 'y'}. Friends who open your link show up here when you open theirs.`)), cp);
      return box;
    }

    /* ── the strange ones: talk, the words come letter by letter, a gift at the end, and they dissolve ── */
    const L2 = x => tr(x[0], x[1]);
    function talk() {
      const n = S.npc; if (!n || n.gone) return;
      S.state = 'talk'; firing = false; Object.keys(K).forEach(k => { K[k] = false; });
      if (!n.say) n.say = nextSay();
      S.talk = { i: 0, shown: 0, t0: performance.now(), lines: [L2(n.say), L2([n.gift[1], n.gift[2]])] };
      talkName.textContent = L2(n.name); talkHint.textContent = PAD.on ? tr('A para seguir', 'A to go on') : touch ? tr('Tocá para seguir', 'Tap to go on') : tr('E o clic para seguir', 'E or click to go on');
      talkEl.hidden = false; promptEl.hidden = true; play('npc');
    }
    function advance() {
      const T = S.talk; if (!T) return;
      if (performance.now() - T.t0 < 300) return;   // the tap that opened the talk doesn't skip its first line
      const line = T.lines[T.i];
      if (T.shown < line.length) { T.shown = line.length; return; }
      T.i++; T.shown = 0;
      if (T.i >= T.lines.length) endTalk();
    }
    function endTalk() {
      const n = S.npc; if (!S.talk || !n) return;
      S.talk = null; talkEl.hidden = true; S.state = 'play'; last = performance.now();
      if (!n.gone) {
        n.gone = true; const g = n.gift[0];
        if (g === 'heal') S.hp = Math.min(maxHp(), S.hp + 30);
        else if (g === 'map') S.cores.forEach(c => { if (c.alive) revealRoom(c.room); });   // (a core in a fold: its portal's room)
        else if (g === 'calm') S.enemies.forEach(e => { e.awake = false; e.calmT = 9; });
        else if (g === 'score') { S.score += 750; paintHud(); }
        toast(L2([n.gift[3], n.gift[4]]), 3); play('pickup');
        const c = hsv(n.hue, 0.6, 1); burst(n.x, 1.7, n.z, [c[0] * 2.5, c[1] * 2.5, c[2] * 2.5], 90, 4, 1.4, 0.1); flash(n.x, 1.7, n.z, [c[0] * 4, c[1] * 4, c[2] * 4], 12, 1);
      }
    }
    function blink(e) {   // a jump to a few steps away (the violet ones may land inside a wall: they don't care)
      for (let k = 0; k < 6; k++) {
        const a = Math.random() * Math.PI * 2, d = 2 + Math.random() * 3.5, nx = e.x + Math.cos(a) * d, nz = e.z + Math.sin(a) * d;
        if (e.type !== 'phase' && solidAt(nx, nz)) continue;
        const c = COL[e.type]; burst(e.x, e.y, e.z, [c[0] * 2, c[1] * 2, c[2] * 2], 14, 3, 0.4, 0.08);
        e.x = nx; e.z = nz; burst(e.x, e.y, e.z, [c[0] * 2, c[1] * 2, c[2] * 2], 14, 3, 0.4, 0.08); play('blink');
        return;
      }
    }

    /* ── the flow field: every floor cell knows its walking distance to you (the enemies follow it) ── */
    function updateFlow() {
      const M = S.M, c = Math.floor(pl.z / CS) * M.W + Math.floor(pl.x / CS);
      if (c === S.flowCell) return;
      S.flowCell = c; S.flow = bfs(M.grid, M.W, M.H, c % M.W, (c / M.W) | 0);
    }
    function steer(e, F = S.flow) {   // towards the neighbouring cell closest to you (or, with F, to somewhere else)
      const M = S.M, i = Math.floor(e.x / CS), j = Math.floor(e.z / CS); let best = F[j * M.W + i], bx = 0, bz = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const ni = i + di, nj = j + dj;
        if (isSolid(ni, nj) || (di && dj && (isSolid(i + di, j) || isSolid(i, j + dj)))) continue;
        const v = F[nj * M.W + ni] + (di && dj ? 0.4 : 0); if (v < best) { best = v; bx = (ni + 0.5) * CS - e.x; bz = (nj + 0.5) * CS - e.z; }
      }
      const l = Math.hypot(bx, bz); return l > 1e-4 ? [bx / l, bz / l] : [0, 0];
    }

    /* ── the pilot (the visual mode): it walks to the nearest core, then the boss, then the exit;
       it shoots whatever is near and in sight, changes weapons, dashes now and then, and never dies ── */
    const AI = { fw: 0, st: 0, pf: null, pfCell: -1, stuckT: 0, lx: 0, lz: 0, dashT: 2.5, side: 1, sideT: 2, wT: 0, aimed: null };
    function pilot(dt) {
      const M = S.M; S.levelT += dt;
      if (S.levelT > 150 && S.state === 'play') { nextLevel(); return; }   // a level that takes too long: on to the next (the picture should keep changing)
      const F0 = S.flow, here = c => F0 ? F0[Math.floor(c.z / CS) * M.W + Math.floor(c.x / CS)] : 0;
      let goal = null, keep = 0;
      const cores = S.cores.filter(c => c.alive && !c.fold);
      const Bo = S.boss && S.boss.alive && !S.boss.fold ? S.boss : null;
      if (cores.length) { goal = cores.reduce((a, b) => (here(b) < here(a) ? b : a)); keep = 6; }
      else if (Bo) { const r = M.rooms[Bo.room]; goal = { x: (r.x + r.w / 2) * CS, z: (r.y + r.h / 2) * CS }; keep = 0; }
      else if (S.exit.open) goal = S.exit;
      // what to shoot: an awake enemy in sight (the nearest), else the boss, else the core you are going to
      let tgt = null, td = 1e9;
      for (const e of S.enemies) if (!e.dead && e.awake) { const d = Math.hypot(e.x - pl.x, e.z - pl.z); if (d < 17 && d < td && los(pl.x, pl.z, e.x, e.z)) { td = d; tgt = e; } }
      if (Bo && Bo.awake && (!tgt || td > 6)) { const b = Bo.bodies ? Bo.bodies.filter(q => q.alive).sort((a, c) => Math.hypot(a.x - pl.x, a.z - pl.z) - Math.hypot(c.x - pl.x, c.z - pl.z))[0] : Bo; if (b && los(pl.x, pl.z, b.x, b.z)) { tgt = b; td = Math.hypot(b.x - pl.x, b.z - pl.z); } }
      if (goal && goal.alive && goal.hp !== undefined && (!tgt || td > 3)) { const d = Math.hypot(goal.x - pl.x, goal.z - pl.z); if (d < 12 && los(pl.x, pl.z, goal.x, goal.z)) { tgt = goal; td = d; } }   // the core first, unless something is on top of it
      // the way: the walking field towards the goal; near what it shoots (a core, the boss) it circles
      let dx = 0, dz = 0;
      if (goal) {
        const c = Math.floor(goal.z / CS) * M.W + Math.floor(goal.x / CS);
        if (c !== AI.pfCell) { AI.pfCell = c; AI.pf = bfs(M.grid, M.W, M.H, c % M.W, (c / M.W) | 0); }
        [dx, dz] = steer(pl, AI.pf);
        const gd = Math.hypot(goal.x - pl.x, goal.z - pl.z);
        if ((goal.hp !== undefined && gd < keep + 2) || (Bo && tgt && tgt !== goal && Bo.awake && gd < 9)) { const ox = -(goal.z - pl.z) / (gd || 1), oz = (goal.x - pl.x) / (gd || 1); dx = ox * AI.side + (gd < keep ? -(goal.x - pl.x) / gd : 0) * 0.7; dz = oz * AI.side + (gd < keep ? -(goal.z - pl.z) / gd : 0) * 0.7; }
      }
      if ((AI.sideT -= dt) <= 0) { AI.side = -AI.side; AI.sideT = 1.5 + Math.random() * 2.5; }
      const f = [Math.sin(pl.yaw), -Math.cos(pl.yaw)], r = [Math.cos(pl.yaw), Math.sin(pl.yaw)];
      AI.fw = dx * f[0] + dz * f[1]; AI.st = dx * r[0] + dz * r[1];
      // looking: at the target, else a little ahead along the way (slow, like a camera)
      let ax, ay, az;
      if (tgt) { ax = tgt.x; ay = tgt.y; az = tgt.z; } else { ax = pl.x + (dx || f[0]) * 6; ay = EYE + Math.sin(S.t * 0.37) * 0.5; az = pl.z + (dz || f[1]) * 6; }
      let dy = Math.atan2(ax - pl.x, -(az - pl.z)) - pl.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const dp = Math.atan2(ay - EYE, Math.hypot(ax - pl.x, az - pl.z)) - pl.pitch, k = Math.min(1, dt * (tgt ? 7 : 1.8));
      pl.yaw += dy * k; pl.pitch += dp * k;
      firing = !!tgt && Math.abs(dy) < (td < 4 ? 0.4 : 0.14);
      // the weapon: the Fan up close, the Beam at a boss, otherwise the Pulse or the Bounce
      AI.wT -= dt;
      const want = tgt && td < 5.5 && !(tgt.bodies || tgt === Bo) ? 1 : tgt && (tgt === Bo || (Bo && Bo.bodies && Bo.bodies.includes(tgt))) ? 2 : AI.wT < 0 ? 0 : 3;
      if (AI.wT < -9) AI.wT = 9;
      if (want !== pl.weapon && pl.fireCd <= 0.05) setWeapon(want);
      // a dash now and then; unstuck if it stopped
      const moved = Math.hypot(pl.x - AI.lx, pl.z - AI.lz); AI.lx = pl.x; AI.lz = pl.z;
      if (moved < dt * 0.6 && Math.hypot(dx, dz) > 0.5) AI.stuckT += dt; else AI.stuckT = Math.max(0, AI.stuckT - dt);
      if ((AI.dashT -= dt) <= 0 || AI.stuckT > 1.2) { if (AI.stuckT > 1.2) { AI.fw = Math.random() - 0.5; AI.st = Math.random() - 0.5; pl.x = (Math.floor(pl.x / CS) + 0.5) * CS * 0.5 + pl.x * 0.5; pl.z = (Math.floor(pl.z / CS) + 0.5) * CS * 0.5 + pl.z * 0.5; } dash(); AI.dashT = 2.5 + Math.random() * 4; AI.stuckT = 0; }
    }
    // the host's knobs (NODRUS): psychedelia, the level (when the knob moves), a punch (an audio hit), the weapon shown
    let knobL = null;
    function applyMods(m) {
      if (m.level !== undefined) { const L = Math.max(1, Math.min(40, Math.round(m.level))); if (L !== knobL) { knobL = L; if (L !== S.level) { S.level = L; loadLevel(); S.state = 'play'; pickEl.hidden = true; pickOpts = null; bigEl.classList.remove('on'); } } }
      if (m.psy !== undefined) S.psy = Math.max(0, Math.min(1, m.psy));
      if (m.punch) { S.fx = Math.max(S.fx, Math.min(1, m.punch)); pl.shake = Math.min(1, Math.max(pl.shake, m.punch * 0.5)); }
      S.noGun = m.gun === false;
    }

    /* ── online: the others (their bodies, their shots), the world the host sends, the events ── */
    const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, fin = v => typeof v === 'number' && Number.isFinite(v);
    const ETYPES = ['drone', 'shoot', 'split', 'mini', 'phase'], ERAD = { drone: 0.45, shoot: 0.45, split: 0.55, mini: 0.3, phase: 0.45 };
    const NT = { st: 0, sn: 0, sc: 0, exitT: 0, allDownT: 0, btouch: 0, kills: {}, deaths: {}, orbGone: new Set(), pads: [], vsT: 300, why: '' };
    const PEERS = new Map();   // the others: id → where they are, how they look
    const rgb = c => `rgb(${c.map(v => Math.round(Math.min(1, v) * 255)).join(',')})`;
    let myIdx = 0, myColor = [0.35, 0.9, 1];
    if (NET) {
      myIdx = Math.max(0, NET.players.findIndex(q => q.id === NET.me));
      myColor = NET.COLS[(NET.players[myIdx] || { col: 0 }).col] || myColor;
      NET.players.forEach(q => {
        NT.kills[q.id] = 0; NT.deaths[q.id] = 0;
        if (q.id === NET.me) return;
        const P = { id: q.id, name: q.name, col: NET.COLS[q.col] || [1, 1, 1], x: 0, z: 0, tx: 0, tz: 0, vx: 0, vz: 0, yaw: 0, pitch: 0, hp: 100, mh: 100, w: 0, alive: true, lv: 0, seen: false, rt: 0, run: 0, spd: 0, beam: null, flow: null, flowCell: -1 };
        P.tag = el('div', 'nc-tag'); const nm = el('b', null, q.name); nm.style.color = rgb(P.col); const bar = el('i'); P.bar = el('u'); P.bar.style.background = rgb(P.col); bar.append(P.bar); P.tag.append(nm, bar); P.tag.hidden = true; hudEl.append(P.tag);
        PEERS.set(q.id, P);
      });
      NET.onmsg = (from, m) => { try { onNet(from, m); } catch (e) { /* a bad message: ignored */ } };
      NET.onleave = id => { leftP(id); ev({ t: 'left', i: id }); if (VS && !PEERS.size) endVs(); };
      NET.onclose = () => endNet('lost');
    }
    const scoreEl = el('div', 'nc-score'); scoreEl.hidden = !VS; hudEl.append(scoreEl);
    if (VS) coresEl.hidden = true;
    const meUp = () => S.state === 'play' || S.state === 'pause' || S.state === 'pick' || S.state === 'talk';   // on your feet (down, between levels or at the end you are nobody's target)
    const worldOn = () => S.state === 'pause' || S.state === 'pick' || S.state === 'down' || S.state === 'talk';   // online the world goes on in these too
    const peersOn = () => { const a = []; PEERS.forEach(P => { if (P.alive && P.seen && P.lv === S.level) a.push(P); }); return a; };
    function ev(m) { if (NHOST) NET.send(m); }   // the host tells everyone something that happened
    // the nearest player on their feet: whom an enemy (or a boss) goes after
    function nearestP(x, z) {
      let best = !NET || meUp() ? pl : null, bd = best ? (pl.x - x) ** 2 + (pl.z - z) ** 2 : 1e18;
      if (NET) for (const P of peersOn()) { const d = (P.x - x) ** 2 + (P.z - z) ** 2; if (d < bd) { bd = d; best = P; } }
      return best;
    }
    function flowOf(T) {   // a walking field towards each player (made when someone is chasing them)
      if (T === pl) { updateFlow(); return S.flow; }
      const M = S.M, c = Math.floor(T.z / CS) * M.W + Math.floor(T.x / CS);
      if (c !== T.flowCell || !T.flow) { T.flowCell = c; T.flow = bfs(M.grid, M.W, M.H, Math.max(0, c % M.W), Math.max(0, (c / M.W) | 0)); }
      return T.flow;
    }
    // a new level (or the arena): online there are no folds, no strange ones; versus has no enemies, cores or exit, and weapons lie around
    function netLevel(M) {
      NT.orbGone = new Set();
      PEERS.forEach(P => { P.flow = null; P.flowCell = -1; });
      if (VS) {
        S.cores = []; S.boss = null; bossEl.hidden = true; S.secret = null; S.portal = null; S.exit.open = false;
        S.pickups = GUEST ? [] : S.pickups.filter(q => q.kind !== 'weapon');
        const rr = J.mulberry((seed ^ 0x2f6b) >>> 0), rooms = M.rooms.filter(q => !q.secret);
        [2, 2, 3, 3].forEach(w => { const q = rooms[1 + Math.floor(rr() * (rooms.length - 1))]; S.pickups.push({ x: (q.x + 1.5) * CS, z: (q.cy + 0.5) * CS, t: 0, kind: 'weapon', w }); });
        NT.pads = []; NT.vsT = 300;
        const sp = vsSpawn(true); pl.x = sp.x; pl.z = sp.z; collide(pl, 0.38);
      } else { pl.x += ((myIdx % 2) - 0.5) * 1.4; pl.z += myIdx > 1 ? 0.7 : -0.7; collide(pl, 0.38); }
    }
    // where to (re)appear in the arena: at first each one in a different room; later, the room furthest from the others
    function vsSpawn(first) {
      const rooms = S.M.rooms.filter(q => !q.secret), at = q => ({ x: (q.cx + 0.5) * CS, z: (q.cy + 0.5) * CS });
      if (first) return at(rooms[(myIdx * Math.max(1, Math.floor(rooms.length / Math.max(1, NET.players.length)))) % rooms.length]);
      const others = peersOn(); let best = rooms[0], bd = -1;
      rooms.forEach(q => { const c = at(q), d = others.length ? Math.min(...others.map(P => Math.hypot(P.x - c.x, P.z - c.z))) : Math.random(); if (d > bd) { bd = d; best = q; } });
      return at(best);
    }
    // what I tell the others 20 times a second: where I am, where I look, my energy, my weapon, my beam
    const myState = () => ({ t: 'st', i: NET.me, l: S.level, x: r2(pl.x), z: r2(pl.z), y: r3(pl.yaw), p: r3(pl.pitch), h: Math.ceil(S.hp), mh: maxHp(), w: pl.weapon,
      a: S.state === 'down' || S.state === 'end' || S.state === 'over' ? 0 : 1, b: S.beam && S.t - S.beam.t < 0.08 ? [...S.beam.a, ...S.beam.b].map(r2) : 0 });
    // what the host tells the others 15 times a second: the enemies, the orbs, the cores, the boss, what lies on the floor
    function snapshot() {
      const m = { t: 'sn', l: S.level, s: S.score, k: S.kills, x: S.exit && S.exit.open ? 1 : 0,
        e: S.enemies.filter(e => !e.dead).map(e => [e.id, ETYPES.indexOf(e.type), r2(e.x), r2(e.y), r2(e.z), (e.awake ? 1 : 0) | (e.calmT > 0 ? 2 : 0), r2(e.vx), r2(e.vz)]),
        o: S.orbs.map(o => { if (!o.id) o.id = ++S.oid; return [o.id, r2(o.x), r2(o.y), r2(o.z), r2(o.vx), r2(o.vy), r2(o.vz), r2(o.wob || 0), r2(o.ph || 0)]; }),
        c: S.cores.map(c => (c.alive ? r2(Math.max(0.01, c.hp)) : 0)),
        p: S.pickups.filter(q => q.kind !== 'weapon').map(q => [q.id, r2(q.x), r2(q.z), q.kind === 'relic' ? 1 : 0]) };
      if (S.boss) {
        const Bo = S.boss, o = m.b = { k: Bo.kind, x: r2(Bo.x), y: r2(Bo.y), z: r2(Bo.z), hp: r2(Bo.hp), mx: Bo.max, al: Bo.alive ? 1 : 0, aw: Bo.awake ? 1 : 0, t: r2(Bo.t), fl: r2(Bo.flash), wn: r2(Bo.warn), ch: Bo.charge ? 1 : 0 };
        if (Bo.bodies) o.bd = Bo.bodies.map(b => [r2(b.x), r2(b.y), r2(b.z), r2(b.r), b.gen, b.alive ? 1 : 0, r2(b.t), r2(b.flash), r2(b.warn)]);
        if (Bo.kind === 'eye') { o.bs = Bo.bs; o.a = r3(Bo.a); o.lk = r3(Bo.look); o.bm = (Bo.beams || []).map(q => [...q.a, ...q.b].map(r2).concat(q.on ? 1 : 0)); }
      }
      if (VS) m.vt = Math.round(NT.vsT);
      return m;
    }
    function applySnap(m) {   // a guest: the world as the host has it
      if (m.l !== S.level || !S.M || S.state === 'trans' || S.state === 'end' || S.state === 'over') return;
      if (fin(m.s) && m.s !== S.score) { S.score = m.s; paintHud(); }
      if (fin(m.k)) S.kills = m.k;
      if (VS && fin(m.vt)) NT.vsT = m.vt;
      if (Array.isArray(m.e)) {
        const old = new Map(S.enemies.map(e => [e.id, e])), next = [];
        for (const a of m.e) {
          if (!Array.isArray(a) || !fin(a[2]) || !fin(a[3]) || !fin(a[4])) continue;
          const type = ETYPES[a[1]] || 'drone'; let e = old.get(a[0]);
          if (!e) e = { id: a[0], type, x: a[2], y: a[3], z: a[4], r: ERAD[type], hp: 1, flash: 0, t: Math.random() * 10, seed: Math.random() * 100, cd: 0, vx: 0, vz: 0, calmT: 0, hcd: 0 };
          e.tx = a[2]; e.ty = a[3]; e.tz = a[4]; e.awake = !!(a[5] & 1); e.calmT = a[5] & 2 ? 1 : 0; e.vx = fin(a[6]) ? a[6] : 0; e.vz = fin(a[7]) ? a[7] : 0; e.sT = 0;
          next.push(e);
        }
        S.enemies = next;
      }
      if (Array.isArray(m.o)) {
        const old = new Map(S.orbs.map(o => [o.id, o])), next = [];
        for (const a of m.o) { if (!Array.isArray(a) || NT.orbGone.has(a[0]) || !a.slice(1, 7).every(fin)) continue; const o = old.get(a[0]) || { id: a[0], life: 2 }; Object.assign(o, { x: a[1], y: a[2], z: a[3], vx: a[4], vy: a[5], vz: a[6], wob: fin(a[7]) ? a[7] : 0, ph: fin(a[8]) ? a[8] : 0, life: Math.max(o.life, 1.5) }); next.push(o); }
        S.orbs = next;
      }
      if (Array.isArray(m.c)) m.c.forEach((hp, i) => { const c = S.cores[i]; if (!c || !fin(hp)) return; if (hp <= 0 && c.alive) coreFall(c); else if (hp > 0) c.hp = hp; });
      if (Array.isArray(m.p)) {
        const old = new Map(S.pickups.filter(q => q.id).map(q => [q.id, q]));
        S.pickups = S.pickups.filter(q => q.kind === 'weapon').concat(m.p.filter(a => Array.isArray(a) && fin(a[1]) && fin(a[2])).map(a => old.get(a[0]) || { id: a[0], x: a[1], z: a[2], t: Math.random() * 6, kind: a[3] ? 'relic' : undefined }));
      }
      const o = m.b, Bo = S.boss;
      if (o && Bo && o.k === Bo.kind && [o.x, o.y, o.z, o.hp, o.mx].every(fin)) {
        Bo.x = o.x; Bo.y = o.y; Bo.z = o.z; Bo.hp = o.hp; Bo.max = o.mx; if (fin(o.t)) Bo.t = o.t; Bo.flash = Math.max(Bo.flash, o.fl || 0); Bo.warn = o.wn || 0; Bo.charge = o.ch ? 1 : 0;
        if (Array.isArray(o.bd)) Bo.bodies = o.bd.filter(a => Array.isArray(a) && a.slice(0, 4).every(fin) && a[5]).map(a => ({ x: a[0], y: a[1], z: a[2], r: a[3], gen: a[4] | 0, alive: true, t: a[6] || 0, flash: a[7] || 0, warn: a[8] || 0, vx: 0, vz: 0 }));
        if (Array.isArray(o.bm)) { Bo.bs = ['idle', 'aim', 'fire'].includes(o.bs) ? o.bs : 'idle'; Bo.a = fin(o.a) ? o.a : 0; Bo.look = fin(o.lk) ? o.lk : 0; Bo.beams = o.bm.filter(a => Array.isArray(a) && a.length === 7 && a.every(fin)).map(a => ({ a: a.slice(0, 3), b: a.slice(3, 6), on: !!a[6] })); }
        if (o.aw && !Bo.awake && Bo.alive) wakeBoss(Bo);
        if (Bo.alive && Bo.awake) bossPhase(Bo);
        if (!o.al && Bo.alive) bossFall(Bo);
      }
      if (m.x && S.exit && !S.exit.open) openExit();
    }
    // a guest: the enemies glide to where the host has them; touching one still hurts you (your body is yours)
    function guestEnemies(dt) {
      let near = 0;
      for (const e of S.enemies) {
        e.t += dt; e.flash = Math.max(0, e.flash - dt * 6); e.sT = (e.sT || 0) + dt; e.hcd = (e.hcd || 0) - dt;
        const ah = Math.min(0.15, e.sT), k = Math.min(1, dt * 12);
        e.x += (e.tx + e.vx * ah - e.x) * k; e.z += (e.tz + e.vz * ah - e.z) * k; e.y += (e.ty - e.y) * k;
        const d = Math.hypot(pl.x - e.x, pl.z - e.z); if (e.awake && d < 18) near++;
        if (e.awake && !(e.calmT > 0) && e.type !== 'shoot' && d < e.r + 0.55 && e.hcd <= 0 && S.state === 'play') { e.hcd = 0.75; hurt(e.type === 'mini' ? 6 : e.type === 'split' ? 15 : 11, e.x, e.z); }
      }
      MU.int += (Math.min(1, near / 4) - MU.int) * Math.min(1, dt * 0.8);
    }
    // a guest: the boss moves on the host, but its body, its beams and its touch hurt you here
    function guestBoss(dt) {
      const Bo = S.boss; if (!Bo || !Bo.alive || !Bo.awake) return;
      Bo.t += dt; Bo.flash = Math.max(0, Bo.flash - dt * 5); Bo.warn = Math.max(0, Bo.warn - dt);
      if (Bo.bodies) Bo.bodies.forEach(b => { b.t += dt; b.flash = Math.max(0, b.flash - dt * 5); });
      MU.int = 1;
      if (S.state !== 'play') return;
      const touchB = (x, y, z, rr, hy, dmg) => { const hd = Math.hypot(pl.x - x, pl.z - z); if (hd < rr && Math.abs(y - EYE) < hy) { if (hd > 0) { pl.x = x + (pl.x - x) / hd * rr; pl.z = z + (pl.z - z) / hd * rr; } if (S.t > NT.btouch) { NT.btouch = S.t + 1; hurt(dmg, x, z); } } };
      if (Bo.kind === 'hive') (Bo.bodies || []).forEach(b => touchB(b.x, b.y, b.z, b.r + 0.4, b.r + 1.4, b.gen === 2 ? 10 : 16));
      else touchB(Bo.x, Bo.y, Bo.z, Bo.kind === 'eye' ? 2.2 : 2.3, Bo.kind === 'eye' ? 3.2 : 2.4, Bo.kind === 'eye' ? 14 : 18);
      if (Bo.beams && pl.dashT <= 0) for (const q of Bo.beams) {
        if (!q.on) continue;
        const bx = q.b[0] - Bo.x, bz = q.b[2] - Bo.z, L = Math.hypot(bx, bz) || 1, dx = bx / L, dz = bz / L, px = pl.x - Bo.x, pz = pl.z - Bo.z, along = px * dx + pz * dz, side = Math.abs(-px * dz + pz * dx);
        if (along > 0 && along < L && side < 0.6 && q.a[1] + (q.b[1] - q.a[1]) * along / L < 2.6) {
          S.hp = Math.max(0, S.hp - (32 + S.level) * dt); pl.hurtT = Math.max(pl.hurtT, 0.3); pl.lastHurt = S.t; pl.shake = Math.min(1, pl.shake + dt * 2);
          if ((NT.burnT = (NT.burnT || 0) - dt) <= 0) { NT.burnT = 0.16; play('burn'); rumble(0.4, 0.6, 150); }
          if (S.hp <= 0) die();
        }
      }
    }
    // the others: they glide to where they said they were (a little ahead, with their speed)
    function peersTick(dt) {
      PEERS.forEach(P => {
        if (!P.seen) return;
        const ah = Math.min(0.12, S.t - P.rt), k = Math.min(1, dt * 14), ox = P.x, oz = P.z;
        P.x += (P.tx + P.vx * ah - P.x) * k; P.z += (P.tz + P.vz * ah - P.z) * k;
        const mv = Math.hypot(P.x - ox, P.z - oz); P.run += mv * 1.3; P.spd += (mv / Math.max(dt, 1e-3) - P.spd) * Math.min(1, dt * 10);
      });
    }
    function onState(id, m) {
      const P = PEERS.get(id); if (!P || !fin(m.x) || !fin(m.z)) return;
      const now = S.t;
      if (!P.seen || Math.hypot(m.x - P.tx, m.z - P.tz) > 6) { P.x = m.x; P.z = m.z; P.vx = P.vz = 0; }   // the first time, or a jump (a new level, coming back)
      else { const dtr = Math.max(0.03, now - P.rt); P.vx = Math.max(-25, Math.min(25, (m.x - P.tx) / dtr)); P.vz = Math.max(-25, Math.min(25, (m.z - P.tz) / dtr)); }
      P.tx = m.x; P.tz = m.z; P.rt = now; P.seen = true;
      if (fin(m.y)) P.yaw = m.y; if (fin(m.p)) P.pitch = Math.max(-1.5, Math.min(1.5, m.p)); if (fin(m.h)) P.hp = m.h; if (fin(m.mh) && m.mh > 0) P.mh = m.mh;
      P.w = Math.max(0, Math.min(3, m.w | 0)); P.lv = m.l | 0;
      const was = P.alive; P.alive = !!m.a;
      if (was && !P.alive && !VS && P.lv === S.level) toast(tr(`${P.name} cayó`, `${P.name} is down`), 2);
      P.beam = Array.isArray(m.b) && m.b.length === 6 && m.b.every(fin) ? { a: m.b.slice(0, 3), b: m.b.slice(3), t: now } : null;
    }
    // someone else's shots: light that flies and bounces, but only theirs can hurt (they say what they hit)
    function ghostShot(id, m) {
      const P = PEERS.get(id), Wp = WEAPONS[m.w | 0]; if (!P || !Wp || Wp.beam || !Array.isArray(m.b) || P.lv !== S.level) return;
      m.b.slice(0, 16).forEach(a => { if (Array.isArray(a) && a.length === 6 && a.every(fin)) S.bolts.push({ x: a[0], y: a[1], z: a[2], vx: a[3], vy: a[4], vz: a[5], life: Wp.life, w: m.w | 0, bounce: Wp.bounce || 0, pierce: 0, g: true }); });
      if (Math.hypot(P.x - pl.x, P.z - pl.z) < 16) play(m.w ? 'fan' : 'shot');
    }
    // versus: my shot hit someone (they lose the energy on their screen)
    function hitPeer(P, d) {
      play('hit');
      if (NHOST) NET.to(P.id, { t: 'hurt', d, fx: r2(pl.x), fz: r2(pl.z), by: 'h' });
      else NET.send({ t: 'hit', p: P.id, d, fx: r2(pl.x), fz: r2(pl.z) });
    }
    function hurtBy(m) { if (!fin(m.d)) return; S.lastBy = String(m.by || ''); hurt(Math.max(0, Math.min(60, m.d)), fin(m.fx) ? m.fx : undefined, fin(m.fz) ? m.fz : undefined); }
    function netHit(from, m) {   // the host: what a guest's shot hit
      const d = fin(m.d) ? Math.max(0, Math.min(80, m.d)) : 0; if (!d) return;
      if (m.e !== undefined) { const e = S.enemies.find(x => x.id === m.e && !x.dead); if (e) dmgEnemy(e, d, fin(m.px) ? m.px : 0, fin(m.pz) ? m.pz : 0, from); }
      else if (m.c !== undefined) { const c = S.cores[m.c]; if (c && c.alive && !c.fold) hitCore(c, 1, d); }
      else if (m.b !== undefined && S.boss && S.boss.alive) { const Bo = S.boss, body = m.b >= 0 && Bo.bodies ? Bo.bodies[m.b] : null; if (Bo.kind === 'hive' && !body) return; hitBoss([fin(m.x) ? m.x : Bo.x, fin(m.y) ? m.y : Bo.y, fin(m.z) ? m.z : Bo.z], body, 1, d); }
      else if (VS && typeof m.p === 'string') { if (m.p === 'h') hurtBy({ d, fx: m.fx, fz: m.fz, by: from }); else if (PEERS.has(m.p)) NET.to(m.p, { t: 'hurt', d, fx: m.fx, fz: m.fz, by: from }); }
    }
    function take(from, id) {   // the host: a guest picked something up from the floor
      const i = S.pickups.findIndex(q => q.id === id && q.kind !== 'weapon'); if (i < 0) return;
      const q = S.pickups.splice(i, 1)[0]; NET.to(from, { t: 'got', k: q.kind === 'relic' ? 'relic' : 'e' });
      if (VS) NT.pads.push({ x: q.x, z: q.z, back: 20 });
    }
    function got(k) {   // a guest: it was yours
      if (k === 'relic') { offerUps(() => {}, tr('Una reliquia', 'A relic')); return; }
      const hv = 25 + 10 * upN('iman'); S.hp = Math.min(maxHp(), S.hp + hv); play('pickup'); toast(tr(`+${hv} de energía`, `+${hv} energy`), 1.2); burst(pl.x, 1, pl.z, [0.6, 2.4, 0.5], 24, 3, 0.6);
    }
    function leftP(id) { const P = PEERS.get(id); if (!P) return; toast(tr(`${P.name} salió de la partida`, `${P.name} left the game`), 3); P.tag.remove(); PEERS.delete(id); }
    // versus: someone went down; the host counts and says it
    function onDied(who, by) {
      if (!VS || NT.ended) return;
      NT.deaths[who] = (NT.deaths[who] || 0) + 1;
      if (by && by !== who && NT.kills[by] !== undefined) NT.kills[by]++;
      const m = { t: 'kf', who, by, k: NT.kills, dd: NT.deaths }; NET.send(m); killFeed(m);
      if (Object.values(NT.kills).some(k => k >= VS_GOAL)) endVs();
    }
    function endVs() { if (!NHOST || NT.ended) return; NT.ended = true; NET.send({ t: 'end', k: NT.kills, dd: NT.deaths }); endNet('vs'); }
    const nameOf = id => (id === NET.me ? tr('vos', 'you') : (PEERS.get(id) || {}).name || (NET.players.find(q => q.id === id) || {}).name || '?');
    function killFeed(m) {
      if (m.k && typeof m.k === 'object') Object.keys(NT.kills).forEach(id => { if (fin(m.k[id])) NT.kills[id] = m.k[id]; });
      if (m.dd && typeof m.dd === 'object') Object.keys(NT.deaths).forEach(id => { if (fin(m.dd[id])) NT.deaths[id] = m.dd[id]; });
      toast(m.by && m.by !== m.who ? `${nameOf(m.by)} ⟶ ${nameOf(m.who)}` : `${nameOf(m.who)} ✕`, 2.4); paintScore(); paintHud();
    }
    function paintScore() {
      if (!VS) return;
      scoreEl.textContent = '';
      scoreEl.append(el('small', null, J.mmss(Math.max(0, Math.ceil(NT.vsT))) + ' · ' + tr(`gana quien llegue a ${VS_GOAL}`, `first to ${VS_GOAL}`)));
      NET.players.filter(q => q.id === NET.me || PEERS.has(q.id)).sort((a, b) => (NT.kills[b.id] || 0) - (NT.kills[a.id] || 0)).forEach(q => {
        const row = el('span', q.id === NET.me ? 'me' : ''), dot = el('i'); dot.style.background = rgb(NET.COLS[q.col] || [1, 1, 1]);
        row.append(dot, el('b', null, q.name), el('em', null, String(NT.kills[q.id] || 0))); scoreEl.append(row);
      });
    }
    // down: versus, back in 3 s somewhere else; co-op, back in 12 s next to a teammate (if anyone is standing)
    function down() {
      S.state = 'down'; S.downT = VS ? 3 : 12; firing = false; S.beam = null; pickEl.hidden = true; pickOpts = null;
      play('boom', true); burst(pl.x, 1.2, pl.z, myColor.map(v => v * 2), 60, 6, 1.2);
      big(VS ? tr('Te bajaron', 'You’re down') : tr('Caíste', 'You’re down'), VS ? tr('Volvés en 3 s', 'Back in 3 s') : tr('Volvés en 12 s junto a tu equipo, si alguien sigue en pie', 'Back in 12 s next to your team, if anyone is still standing'));
      if (VS) { if (NHOST) onDied('h', S.lastBy); else NET.send({ t: 'died', by: S.lastBy || '' }); }
    }
    function respawn() {
      bigEl.classList.remove('on'); S.state = 'play'; pl.vx = pl.vz = 0; pl.hurtT = 0; S.lastBy = ''; last = performance.now();
      if (VS) { S.hp = 100; pl.owned = [true, true, false, false]; if (pl.weapon > 1) pl.weapon = 0; paintWeapon(); const sp = vsSpawn(false); pl.x = sp.x; pl.z = sp.z; }
      else {
        S.hp = Math.max(S.hp, maxHp() * 0.5);
        const mates = peersOn(), P = mates[Math.floor(Math.random() * mates.length)];
        if (P) { pl.x = P.x; pl.z = P.z; } else { const st = S.M.start; pl.x = (st.cx + 0.5) * CS; pl.z = (st.cy + 0.5) * CS; }
      }
      collide(pl, 0.38); S.fx = 1; play('fold'); burst(pl.x, 1.2, pl.z, myColor.map(v => v * 2.2), 40, 4, 0.8);
    }
    // the end of an online game: a few seconds to see it, then the result
    function endNet(why) {
      if (!NET || S.state === 'end' || S.state === 'over') return;
      NT.why = why; S.state = 'end'; S.endT = 2.6; firing = false; S.beam = null; pickEl.hidden = true; pickOpts = null; pauseEl.hidden = true; optsEl.hidden = true;
      if (why === 'vs') { const w = vsRank()[0]; big(w && w.id === NET.me ? tr('¡Ganaste!', 'You won!') : tr(`Ganó ${w ? w.name : '?'}`, `${w ? w.name : '?'} won`), tr(`${NT.kills[NET.me] || 0} bajas`, `${NT.kills[NET.me] || 0} takedowns`)); }
      else if (why === 'lost') big(tr('Se cortó la conexión', 'The connection dropped'), tr('Quien creó la sala salió o se quedó sin internet', 'Whoever created the room left or lost the connection'));
      else big(tr('Cayeron todos', 'Everyone is down'), tr(`Nivel ${S.level} · ${S.score.toLocaleString(J.LOCALE)} puntos`, `Level ${S.level} · ${S.score.toLocaleString(J.LOCALE)} points`));
      play(why === 'vs' ? 'open' : 'boom', true);
      if (locked()) document.exitPointerLock();
    }
    const vsRank = () => NET.players.map(q => ({ id: q.id, name: q.name, col: q.col, k: NT.kills[q.id] || 0, d: NT.deaths[q.id] || 0 })).sort((a, b) => b.k - a.k || a.d - b.d);
    function finishNet() {
      const box = el('div', 'nc-runs'), tb = el('table'), rows = vsRank(), me = NET.me;
      box.append(el('b', null, VS ? tr('Bajas', 'Takedowns') : tr('El equipo · enemigos de cada uno', 'The team · enemies each')));
      rows.forEach((q, i) => {
        const tr_ = el('tr', q.id === me ? 'me' : ''), nm = el('td', null, q.name + (q.id === me ? tr(' (vos)', ' (you)') : '')); nm.style.color = rgb(NET.COLS[q.col] || [1, 1, 1]);
        tr_.append(el('td', null, String(i + 1)), nm, el('td', null, String(q.k)), el('td', null, VS ? tr(`${q.d} caídas`, `${q.d} downs`) : ''));
        tb.append(tr_);
      });
      box.append(tb);
      const lost = NT.why === 'lost', myK = NT.kills[me] || 0;
      if (VS) { const w = rows[0]; ctx.done({ score: myK, text: lost ? tr('Se cortó la conexión', 'The connection dropped') : w && w.id === me ? tr('¡Ganaste el versus!', 'You won the versus!') : tr(`Ganó ${w ? w.name : '?'}`, `${w ? w.name : '?'} won`), detail: tr(`${myK} bajas · ${NT.deaths[me] || 0} caídas · sala ${NET.code}`, `${myK} takedowns · ${NT.deaths[me] || 0} downs · room ${NET.code}`), better: 'high', extra: [box] }); }
      else ctx.done({ score: S.score, text: lost ? tr('Se cortó la conexión con quien creó la sala', 'The connection to the room’s creator dropped') : tr(`Llegaron al nivel ${S.level}`, `You reached level ${S.level}`), detail: tr(`${S.kills} enemigos entre todos · ${J.mmss(Math.round(S.time))} · sala ${NET.code}`, `${S.kills} enemies together · ${J.mmss(Math.round(S.time))} · room ${NET.code}`), better: 'high', extra: [box] });
    }
    // the messages
    function onNet(from, m) {
      if (!m || typeof m.t !== 'string') return;
      const t = m.t;
      if (t === 'st' || t === 'shot') {
        const id = NHOST ? from : String(m.i || '');
        if (t === 'st') onState(id, m); else ghostShot(id, m);
        if (NHOST) NET.send({ ...m, i: from }, true, from);   // and the host passes it on to the others
        return;
      }
      if (NHOST) {
        if (t === 'hit') netHit(from, m);
        else if (t === 'wall' && fin(m.x) && fin(m.z)) wallHit(m.x, m.z);
        else if (t === 'orb') S.orbs.forEach(o => { if (o.id === m.id) o.life = 0; });
        else if (t === 'take') take(from, m.id);
        else if (t === 'exit') { if (!VS && S.exit && S.exit.open) nextLevel(); }
        else if (t === 'died') onDied(from, String(m.by || ''));
        return;
      }
      if (t === 'sn') applySnap(m);
      else if (t === 'kill') { S.enemies = S.enemies.filter(e => e.id !== m.id); if ([m.x, m.y, m.z].every(fin)) killFx(m, m.by === NET.me); if (typeof m.by === 'string' && NT.kills[m.by] !== undefined) NT.kills[m.by]++; if (m.by === NET.me && upN('vamp')) S.hp = Math.min(maxHp(), S.hp + 3 * upN('vamp')); }
      else if (t === 'core') { const c = S.cores[m.i]; if (c && c.alive && m.l === S.level) coreFall(c); }
      else if (t === 'bdown') { if (S.boss && m.l === S.level && [m.x, m.y, m.z].every(fin)) bossFall({ x: m.x, y: m.y, z: m.z }); }
      else if (t === 'secret') { if (m.l === S.level) openSecret(); }
      else if (t === 'next') { if (m.l === S.level + 1) nextLevel(); }
      else if (t === 'got') got(m.k);
      else if (t === 'hurt') hurtBy(m);
      else if (t === 'kf') killFeed(m);
      else if (t === 'left') leftP(String(m.i || ''));
      else if (t === 'over') endNet('all');
      else if (t === 'end') { killFeed({ k: m.k, dd: m.dd }); endNet('vs'); }
    }
    // every frame: tell, and (the host) send the world, take the others to the next level, end the game
    function netTick(dt) {
      if (S.state === 'over' || S.state === 'end') return;
      if ((NT.st -= dt) <= 0) { NT.st = 0.05; NET.send(myState(), true); }
      if (VS) { NT.vsT -= dt; if ((NT.sc -= dt) <= 0) { NT.sc = 0.5; paintScore(); } }
      if (!NHOST) return;
      if ((NT.sn -= dt) <= 0) { NT.sn = 1 / 15; NET.send(snapshot(), true); }
      if (VS) {
        NT.pads = NT.pads.filter(q => { q.back -= dt; if (q.back > 0) return true; S.pickups.push({ id: ++S.pid, x: q.x, z: q.z, t: 0 }); return false; });
        if (NT.vsT <= 0) endVs();
        return;
      }
      if (S.state === 'trans') return;
      if (S.exit && S.exit.open) for (const P of peersOn()) if (Math.hypot(S.exit.x - P.x, S.exit.z - P.z) < 1.4) { nextLevel(); return; }
      const anyone = S.state !== 'down' || [...PEERS.values()].some(P => P.alive);
      NT.allDownT = anyone ? 0 : NT.allDownT + dt;
      if (NT.allDownT > 1) { NET.send({ t: 'over' }); endNet('all'); }
    }

    /* ── one step of the world ── */
    function update(dt) {
      S.t += dt; if (S.state === 'play') S.time += dt;
      const M = S.M;
      if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on'); }
      for (let k = 0; k < S.roomGlow.length; k++) S.roomGlow[k] += (S.roomTarget[k] - S.roomGlow[k]) * Math.min(1, dt * 1.5);
      if (S.state === 'talk' && S.talk) {
        const T = S.talk, line = T.lines[T.i] || '', before = Math.floor(T.shown);
        T.shown = Math.min(line.length, T.shown + dt * 38);
        if (Math.floor(T.shown) > before && Math.floor(T.shown) % 3 === 0) play('talk');
        talkText.textContent = line.slice(0, Math.floor(T.shown));
      }
      if (S.npc && !S.npc.gone) S.npc.t += dt; else if (S.npc) S.npc.fade = Math.max(0, S.npc.fade - dt * 1.5);
      if (S.state === 'dead' || S.state === 'trans') {
        S.endT -= dt;
        if (S.state === 'trans' && S.endT <= 0 && NET) {   // online: everyone is in the next level at once; the upgrade is chosen while the world goes on
          bigEl.classList.remove('on'); S.level++; S.hp = Math.min(maxHp(), Math.max(S.hp, maxHp() * 0.5) + 30); S.state = 'play'; loadLevel(); S.fx = 1; last = performance.now();
          toast(levelMsg(false), 3.5);
          offerUps(() => {}, tr(`Nivel ${S.level - 1} superado`, `Level ${S.level - 1} cleared`));
        } else if (S.state === 'trans' && S.endT <= 0) { bigEl.classList.remove('on'); offerUps(() => { S.level++; S.hp = Math.min(maxHp(), S.hp + 30); loadLevel(); S.fx = 1; toast(levelMsg(true), 3.5); }, tr(`Nivel ${S.level} superado`, `Level ${S.level} cleared`)); }
        if (S.state === 'dead' && S.endT <= 0) { S.state = 'over'; finishRun(); }
      }
      if (S.state === 'down') { S.downT -= dt; if (S.downT <= 0 && (VS || peersOn().length)) respawn(); }
      if (S.state === 'end') { S.endT -= dt; if (S.endT <= 0) { S.state = 'over'; finishNet(); return; } }
      S.fx = Math.max(0, S.fx - dt * 2.2);
      if (S.portal) S.portal.t += dt;
      if (S.state === 'play' && S.mode === 'fold') updateFold(dt);
      if (S.state === 'play' && S.mode === '3d') {
        if (S.demo) pilot(dt);
        // looking
        const sens = lookSens();
        pl.yaw += mx * sens; pl.pitch = Math.max(-1.45, Math.min(1.45, pl.pitch - my * sens * (O.invY ? -1 : 1))); mx = my = 0;
        // moving: acceleration, friction, the dash
        const f = [Math.sin(pl.yaw), -Math.cos(pl.yaw)], r = [Math.cos(pl.yaw), Math.sin(pl.yaw)];
        let fw = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0), st = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0);
        if (stick) { fw -= stick.dy; st += stick.dx; }
        if (PAD.on) { fw -= PAD.ly; st += PAD.lx; }
        if (S.demo) { fw = AI.fw; st = AI.st; }
        let ix = f[0] * fw + r[0] * st, iz = f[1] * fw + r[1] * st; const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
        pl.dashT = Math.max(0, pl.dashT - dt); pl.dashCd = Math.max(0, pl.dashCd - dt);
        if (pl.dashT <= 0) {
          const MAXV = 7.5 * velK(), acc = 70 * velK();
          pl.vx += ix * acc * dt; pl.vz += iz * acc * dt;
          const fr = Math.exp(-dt * (il > 0.05 ? 7 : 12)); pl.vx *= fr; pl.vz *= fr;
          const sp = Math.hypot(pl.vx, pl.vz); if (sp > MAXV && sp > 0) { const k = Math.max(MAXV / sp, Math.exp(-dt * 8)); pl.vx *= k; pl.vz *= k; }
        }
        {   // in steps of at most 0.2: a fast dash on a slow phone went far enough into a wall in one frame to come out the other side
          const n = Math.max(1, Math.ceil(Math.hypot(pl.vx, pl.vz) * dt / 0.2));
          for (let k = 0; k < n; k++) { pl.x += pl.vx * dt / n; pl.z += pl.vz * dt / n; collide(pl, 0.38); }
        }
        if (pl.dashT > 0 && upN('dash')) for (const e of S.enemies) if (!e.dead && e.dashId !== pl.dashId && Math.hypot(e.x - pl.x, e.z - pl.z) < e.r + 0.8) { e.dashId = pl.dashId; burst(e.x, e.y, e.z, [1.2, 2.4, 3], 16, 4, 0.4, 0.08); play('zap'); dmgEnemy(e, 2 * upN('dash') * DMG()); }
        S.cores.forEach(c => { if (!c.alive || c.fold) return; const dx = pl.x - c.x, dz = pl.z - c.z, d = Math.hypot(dx, dz); if (d < 1.3 && d > 0) { pl.x = c.x + dx / d * 1.3; pl.z = c.z + dz / d * 1.3; } });
        const sp = Math.hypot(pl.vx, pl.vz);
        pl.bob += dt * sp * 1.6;
        pl.roll += ((-st * 0.035) - pl.roll) * Math.min(1, dt * 8);
        pl.fov += ((pl.dashT > 0 ? FOV() + 0.18 : FOV()) - pl.fov) * Math.min(1, dt * 10);
        // shooting
        pl.fireCd -= dt;
        let autoF = false;   // on a phone: the sight is pulled towards what you shoot at, and it can shoot by itself
        if (touch && !DEMO && S.state === 'play' && (O.aimT || O.autoFire)) { const off = assist(O.aimT && (firing || O.autoFire) ? dt : 0, O.aimT || 1); autoF = O.autoFire && off < 0.07; }
        const shoot = firing || autoF;
        if (shoot && WEAPONS[pl.weapon].beam) beamTick(dt); else { S.beam = null; if (shoot && pl.fireCd <= 0) fire(); }
        pl.recoil = Math.max(0, pl.recoil - dt * 8); pl.hurtT = Math.max(0, pl.hurtT - dt); pl.swap = Math.max(0, pl.swap - dt * 4);
        // what you have seen (for the map): the rooms you walk into, and a few cells around you
        const ci = Math.floor(pl.x / CS), cj = Math.floor(pl.z / CS), here = M.rid[cj * M.W + ci];
        if (here >= 0) revealRoom(here);
        for (let j = cj - 2; j <= cj + 2; j++) for (let i = ci - 2; i <= ci + 2; i++) if (i >= 0 && j >= 0 && i < M.W && j < M.H) S.seen[j * M.W + i] = 1;
        updateFlow();
        // pickups and the exit
        S.pickups = S.pickups.filter(p => { p.t += dt;
          if (p.kind === 'weapon') { if (Math.hypot(p.x - pl.x, p.z - pl.z) > 1.3 || pl.owned[p.w]) return true; const Wp = WEAPONS[p.w]; pl.owned[p.w] = true; setWeapon(p.w); paintWeapon(); play('open'); toast(`${tr('Encontraste', 'You found')}: ${Wp.name} — ${Wp.find}`, 4); burst(p.x, 1.1, p.z, Wp.hot, 50, 4, 0.9); return VS; }
          if (GUEST) { if (Math.hypot(p.x - pl.x, p.z - pl.z) < 1.1 && (p.kind === 'relic' || S.hp < maxHp()) && (!p.asked || S.t - p.asked > 1)) { p.asked = S.t; NET.send({ t: 'take', id: p.id }); } return true; }
          if (p.kind === 'relic') { if (Math.hypot(p.x - pl.x, p.z - pl.z) > 1.3) return true; burst(p.x, 1.2, p.z, [2.6, 0.9, 2.4], 60, 4, 1); offerUps(() => {}, tr('Una reliquia', 'A relic')); return false; }
          const mg = upN('iman'), dm = Math.hypot(p.x - pl.x, p.z - pl.z);
          if (mg && dm < 4 + 3 * mg && dm > 0.3 && S.hp < maxHp()) { p.x += (pl.x - p.x) / dm * 9 * dt; p.z += (pl.z - p.z) / dm * 9 * dt; }
          if (dm < 1.1 && S.hp < maxHp()) { const hv = 25 + 10 * mg; S.hp = Math.min(maxHp(), S.hp + hv); play('pickup'); toast(tr(`+${hv} de energía`, `+${hv} energy`), 1.2); burst(p.x, 1, p.z, [0.6, 2.4, 0.5], 24, 3, 0.6); if (VS) NT.pads.push({ x: p.x, z: p.z, back: 20 }); return false; } return true; });
        if (S.exit.open && Math.hypot(S.exit.x - pl.x, S.exit.z - pl.z) < 1.4) { if (GUEST) { if (S.t > NT.exitT) { NT.exitT = S.t + 0.5; NET.send({ t: 'exit' }); } } else nextLevel(); }
        if (S.portal && !S.portal.done && Math.hypot(S.portal.fx - pl.x, S.portal.fz - pl.z) < 1.0) { enterFold(); return; }
        if (S.owl && !S.owl.gone && Math.hypot(S.owl.x - pl.x, S.owl.z - pl.z) < 1.7) owlFound();
        // a strange one near you, in front of you: you can talk
        const n = S.npc; let can = false;
        if (n && !n.gone) { const dx = n.x - pl.x, dz = n.z - pl.z, d = Math.hypot(dx, dz); can = d < 2.9 && (dx * Math.sin(pl.yaw) - dz * Math.cos(pl.yaw)) / (d || 1) > 0.5; }
        if (can !== S.canTalk) { S.canTalk = can; promptEl.hidden = !can; if (can) promptEl.textContent = (PAD.on ? 'A · ' : touch ? '💬 ' : 'E · ') + tr('Hablar con ', 'Talk to ') + L2(n.name).toLowerCase(); }
      }
      pl.shake = Math.max(0, pl.shake - dt * 1.8);
      if (S.state === 'play' && upN('regen') && S.t - pl.lastHurt > 4 && S.hp < maxHp()) S.hp = Math.min(maxHp(), S.hp + 2.5 * upN('regen') * dt);
      if (S.secret) S.secret.flash = Math.max(0, S.secret.flash - dt * 3);
      if (S.owl) { const o = S.owl; o.t += dt; o.blink -= dt; if (o.blink < -0.14) o.blink = 2.5 + Math.random() * 3; if (o.gone) o.fade = Math.max(0, o.fade - dt * 1.2); }
      // enemies
      let near = 0;
      if (GUEST) { if (S.mode === '3d' && S.state !== 'trans' && S.state !== 'end') { guestEnemies(dt); guestBoss(dt); } }
      else if ((S.state === 'play' || (NET && worldOn())) && S.mode === '3d') for (const e of S.enemies) {
        if (e.dead) continue;
        e.t += dt; e.flash = Math.max(0, e.flash - dt * 6); e.cd -= dt;
        const T = NET ? nearestP(e.x, e.z) : pl; if (!T) continue;   // (online: the nearest one on their feet)
        const dx = T.x - e.x, dz = T.z - e.z, d = Math.hypot(dx, dz), ph = e.type === 'phase';
        if (e.calmT > 0) { e.calmT -= dt; continue; }   // asleep (a strange one sang to it)
        if (!e.awake) { if (d < (ph ? 12 : 15) && (ph || los(e.x, e.z, T.x, T.z))) e.awake = true; else continue; }
        if (d < 18) near++;
        const see = d < 22 && los(e.x, e.z, T.x, T.z), er = S.errat;
        let dir;
        if (ph || (see && d < 30)) dir = [dx / (d || 1), dz / (d || 1)]; else dir = steer(e, NET ? flowOf(T) : S.flow);   // the violet ones go straight at you, walls or not
        let speed = e.type === 'mini' ? 6.2 : e.type === 'drone' ? 4.4 + S.level * 0.15 : e.type === 'split' ? 3.4 : ph ? 3.2 : 3.6;
        // deeper = more erratic: they swerve, surge and jump around
        if (er > 0 || ph) {
            const k = Math.max(er, ph ? 0.6 : 0), ang = k * (Math.sin(e.t * 1.7 + e.seed) * 0.9 + Math.sin(e.t * 4.3 + e.seed * 2) * 0.45), c = Math.cos(ang), s = Math.sin(ang);
            dir = [dir[0] * c - dir[1] * s, dir[0] * s + dir[1] * c];
            speed *= 1 + k * 0.9 * Math.max(0, Math.sin(e.t * 2.1 + e.seed));
            if (er > 0.15 && e.type !== 'shoot' && Math.random() < dt * 0.3 * er) blink(e);
        }
        if (e.type === 'shoot' && see) {   // keeps its distance and strafes
          if (d < 7) dir = [-dir[0], -dir[1]]; else if (d < 11) dir = [-dir[1] * Math.sin(e.t * 0.7), dir[0] * Math.sin(e.t * 0.7)];
          if (e.cd <= 0) {
            e.cd = Math.max(0.8, 1.7 - S.level * 0.08);
            const ty = EYE - 0.2, lead = d / 10, tx = T.x + T.vx * lead * 0.5, tz = T.z + T.vz * lead * 0.5, v = norm([tx - e.x, ty - e.y, tz - e.z]);
            const fan = S.errat > 0.35 ? [-0.28, 0, 0.28] : [0];   // deep levels: a fan of orbs that weave
            fan.forEach(a => { const c = Math.cos(a), s = Math.sin(a); S.orbs.push({ x: e.x, y: e.y, z: e.z, vx: (v[0] * c - v[2] * s) * 10, vy: v[1] * 10, vz: (v[0] * s + v[2] * c) * 10, life: 4, wob: S.errat, ph: Math.random() * 6 }); });
            play('orb');
          }
        }
        const tv = [dir[0] * speed, dir[1] * speed];
        e.vx += (tv[0] - e.vx) * Math.min(1, dt * 5); e.vz += (tv[1] - e.vz) * Math.min(1, dt * 5);
        // keep apart from each other
        for (const o of S.enemies) { if (o === e || o.dead) continue; const ox = e.x - o.x, oz = e.z - o.z, od = Math.hypot(ox, oz), m = e.r + o.r + 0.2; if (od < m && od > 1e-3) { e.vx += ox / od * (m - od) * 12 * dt * 10; e.vz += oz / od * (m - od) * 12 * dt * 10; } }
        e.x += e.vx * dt; e.z += e.vz * dt;
        if (ph) { const M2 = S.M; e.x = Math.max(CS, Math.min((M2.W - 1) * CS, e.x)); e.z = Math.max(CS, Math.min((M2.H - 1) * CS, e.z)); } else collide(e, e.r);
        const top = ph ? Math.max(3, ceilAt(e.x, e.z) || 3.2) : ceilAt(e.x, e.z);
        // and they leave the floor: up and down through the whole room
        const swoop = S.errat * Math.sin(e.t * 1.1 + e.seed) * Math.max(0, top - 2.2) * 0.45;
        e.y = Math.max(0.6, Math.min(top - 0.6, (e.type === 'shoot' ? 2.2 : e.type === 'mini' ? 1.1 : 1.35) + Math.sin(e.t * 2.3) * 0.22 + swoop));
        if (e.type !== 'shoot' && d < e.r + 0.55 && e.cd <= 0) { e.cd = 0.75; if (T === pl) hurt(e.type === 'mini' ? 6 : e.type === 'split' ? 15 : 11, e.x, e.z); }   // (another player gets hurt on their own screen)
      }
      if (S.mode === '3d' && !GUEST) { S.enemies = S.enemies.filter(e => !e.dead); MU.int += (Math.min(1, near / 4) - MU.int) * Math.min(1, dt * 0.8); if (S.state === 'play' || (NET && worldOn())) updateBoss(dt); }
      // the shots
      if (S.state !== 'pause' || NET) {
        if (S.mode === '3d') {
        for (const b of S.bolts) {
          const n = 3;
          for (let s = 0; s < n && b.life > 0; s++) {
            const px = b.x, py = b.y, pz = b.z;
            b.x += b.vx * dt / n; b.y += b.vy * dt / n; b.z += b.vz * dt / n;
            if ((solidAt(b.x, b.z) || b.y < 0.02 || b.y > ceilAt(b.x, b.z)) && b.bounce > 0) {   // «Rebote»: it bounces
              b.bounce--; if (solidAt(b.x, b.z) && !b.g) wallHit(b.x, b.z);
              if (upN('split') && !b.child && !b.g) { b.child = true; const c = Math.cos(0.45), sn = Math.sin(0.45); S.bolts.push({ ...b, vx: b.vx * c - b.vz * sn, vz: b.vx * sn + b.vz * c, child: true }); }
              if (solidAt(b.x, b.z)) { let f = false; if (solidAt(b.x, pz)) { b.vx = -b.vx; f = true; } if (solidAt(px, b.z)) { b.vz = -b.vz; f = true; } if (!f) { b.vx = -b.vx; b.vz = -b.vz; } }
              else b.vy = -b.vy;
              b.x = px; b.y = py; b.z = pz; burst(b.x, b.y, b.z, WEAPONS[b.w].hot.map(v => v * 0.7), 6, 2.5, 0.25, 0.06); play('ping');
              continue;
            }
            if (solidAt(b.x, b.z) || b.y < 0.02 || b.y > ceilAt(b.x, b.z)) { b.life = 0; if (solidAt(b.x, b.z) && !b.g) wallHit(b.x, b.z); burst(b.x - b.vx * 0.004, b.y - b.vy * 0.004, b.z - b.vz * 0.004, [0.5, 1.6, 2.6], 8, 3, 0.35, 0.07); flash(b.x, b.y, b.z, [0.4, 1.2, 2], 4, 0.12); break; }
            if (b.g) continue;   // someone else's shot: they say what it hit
            for (const e of S.enemies) { if (e.dead || e === b.last) continue; const dx = b.x - e.x, dy = b.y - e.y, dz = b.z - e.z; if (dx * dx + dy * dy + dz * dz < (e.r + 0.18) ** 2) { b.last = e; if (b.pierce > 0) b.pierce--; else b.life = 0; const Wb = WEAPONS[b.w], l = Math.hypot(b.vx, b.vz) || 1, pk = b.w ? Wb.push : 0; play('hit'); burst(b.x, b.y, b.z, [2, 2, 2], 6, 3, 0.25, 0.06); dmgEnemy(e, DMG() * (Wb.dmg || 1), b.vx / l * pk, b.vz / l * pk); hitMark(); break; } }
            if (b.life <= 0) break;
            if (VS) for (const P of peersOn()) { if (Math.hypot(b.x - P.x, b.z - P.z) < 0.45 && b.y > 0.1 && b.y < 1.85) { b.life = 0; hitPeer(P, WEAPONS[b.w].pvp); burst(b.x, b.y, b.z, P.col.map(v => v * 2.4), 8, 3, 0.3, 0.07); hitMark(); break; } }
            if (b.life <= 0) break;
            for (const c of S.cores) { if (!c.alive || c.fold) continue; const dx = b.x - c.x, dy = b.y - c.y, dz = b.z - c.z; if (dx * dx + dy * dy + dz * dz < 1.05 ** 2) { b.life = 0; hitCore(c, WEAPONS[b.w].coreDmg || 1); burst(b.x, b.y, b.z, [2.4, 2.2, 1.4], 8, 3, 0.3, 0.07); hitMark(); break; } }
            if (b.life > 0 && S.boss && S.boss.alive) { const h = bossHit(b.x, b.y, b.z); if (h) { b.life = 0; hitTarget(h, [b.x, b.y, b.z], WEAPONS[b.w].coreDmg || 1); } }
          }
          b.life -= dt;
        }
        S.bolts = S.bolts.filter(b => b.life > 0);
        for (const o of S.orbs) {
          o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.life -= dt;
          if (o.wob) { const l = Math.hypot(o.vx, o.vz) || 1, w = Math.sin(o.life * 7 + o.ph) * o.wob * 5 * dt; o.x += -o.vz / l * w; o.z += o.vx / l * w; o.y += Math.cos(o.life * 5 + o.ph) * o.wob * 1.5 * dt; }
          if (solidAt(o.x, o.z) || o.y < 0 || o.y > ceilAt(o.x, o.z)) { o.life = 0; burst(o.x, o.y, o.z, [2.4, 0.9, 0.2], 10, 2.5, 0.4, 0.08); continue; }
          const dx = o.x - pl.x, dy = o.y - (EYE - 0.3), dz = o.z - pl.z;
          if ((S.state === 'play' || (NET && S.state === 'pause')) && dx * dx + dy * dy + dz * dz < 0.55 ** 2) { o.life = 0; hurt(9 + S.level, o.x, o.z); burst(o.x, o.y, o.z, [2.4, 0.9, 0.2], 14, 3, 0.4, 0.08); if (GUEST && o.id) { NT.orbGone.add(o.id); NET.send({ t: 'orb', id: o.id }); } }
        }
        S.orbs = S.orbs.filter(o => o.life > 0);
        }
        const floor = S.mode === '3d';
        for (const p of S.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= p.g * dt; const k = Math.exp(-dt * 2.5); p.vx *= k; p.vz *= k; if (floor && p.y < 0.02) { p.y = 0.02; p.vy = Math.abs(p.vy) * 0.4; } p.life -= dt; }
        S.parts = S.parts.filter(p => p.life > 0);
        S.flashes.forEach(f => { f.life -= dt; }); S.flashes = S.flashes.filter(f => f.life > 0);
        S.cores.forEach(c => { c.t += dt; c.flash = Math.max(0, c.flash - dt * 6); });
        S.exit.t += dt;
      }
    }
    let hitT = 0; function hitMark() { hitT = 0.12; cross.classList.add('hit'); }

    /* ── drawing ── */
    // another player: the jointed figure of the folds, in the world, turned to where they look; the arms follow the aim
    function drawPeer(P, draw) {
      const col = P.col, mv = P.spd > 0.8, ph = P.run * 2.4, hot = col.map(v => Math.min(1, v + 0.3));
      const root = chain(T4(P.x, 0, P.z), RY(Math.PI / 2 - P.yaw)), hip = chain(root, T4(0, 0.84 + (mv ? Math.abs(Math.sin(ph)) * 0.05 : 0), 0));
      let legs;
      if (mv) { const sn = Math.sin(ph); legs = [[0.65 * sn, Math.max(0, Math.cos(ph)) * 1.1 + 0.08], [-0.65 * sn, Math.max(0, -Math.cos(ph)) * 1.1 + 0.08]]; } else legs = [[0.12, 0.12], [-0.08, 0.06]];
      legs.forEach(([th, kn], i) => { const thigh = chain(hip, T4(0, 0, i ? -0.09 : 0.09), RZ(th)); draw(MESH.thigh, thigh, col, 1.0, 0.12, 0); draw(MESH.shin, chain(thigh, T4(0, -0.42, 0), RZ(-kn)), col, 1.0, 0.12, 0); });
      draw(MESH.torso, hip, col, 1.1, 0.12, 0);
      draw(MESH.head, chain(hip, T4(0, 0.62, 0)), col, 1.2, 0.15, 0);
      const Wp = WEAPONS[P.w] || WEAPONS[0];
      [[0.13, 0.25], [-0.13, 0.5]].forEach(([z, bend], i) => {
        const ua = chain(hip, T4(0, 0.56, z), RZ(P.pitch + Math.PI / 2 - bend)); draw(MESH.uarm, ua, col, 1.0, 0.12, 0);
        const fa = chain(ua, T4(0, -0.3, 0), RZ(bend)); draw(MESH.farm, fa, col, 1.0, 0.12, 0);
        if (!i) { const hand = chain(fa, T4(0, -0.28, 0)); draw(MESH.hand, hand, hot, 1.1, 0.2, 0); draw(MESH[Wp.mesh], chain(hand, RZ(-Math.PI / 2), RY(-Math.PI / 2), T4(0, 0.12, -0.15), SC(1.5, 1.5, 1.5)), Wp.col, 1.0, 0.08, 0); }
      });
    }
    let scale = 1, slowT = 0, fastT = 0, lastLayout = '';
    function frame(dt) {
      const cw = HOST ? HOST.w : wrap.clientWidth, ch = HOST ? HOST.h : wrap.clientHeight; if (!cw || !ch) return;
      const dpr = (HOST ? 1 : O.quality === 'alta' ? Math.min(window.devicePixelRatio || 1, 2) : O.quality === 'media' ? 1 : O.quality === 'baja' ? 0.65 : Math.min(window.devicePixelRatio || 1, touch ? 1.25 : 1.5)) * scale;
      const W = Math.max(64, Math.round(cw * dpr)), H = Math.max(64, Math.round(ch * dpr));
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      ensureRT(W, H);
      const M = S.M;
      // the camera (with bob, recoil, shake and the tilt while strafing)
      const sh = pl.shake * pl.shake * O.shake, sp = Math.hypot(pl.vx, pl.vz);
      const yaw = pl.yaw + (Math.random() - 0.5) * sh * 0.05, pitch = pl.pitch + (Math.random() - 0.5) * sh * 0.05 + pl.recoil * 0.012 * O.shake;
      let B = basis(yaw, pitch, pl.roll), eye = [pl.x, EYE + Math.sin(pl.bob * 2) * 0.05 * Math.min(1, sp / 7), pl.z], fov = pl.fov;
      const FO = S.mode === 'fold' ? S.fold : null;
      if (FO) {   // a fold: seen from the side (going in, the camera turns from your eyes to there)
        const k = FO.tr * FO.tr * (3 - 2 * FO.tr), cx = FO.cam[0], cy = FO.cam[1], D = window.__ncD || (touch ? 10 : 13);
        const ey = [cx * k + (f2.x - 0.4) * (1 - k), (cy + 1.4) * k + (f2.y + 1.6) * (1 - k), D * k];
        const jit = (Math.random() - 0.5) * sh * 0.04;
        B = basis(Math.PI / 2 * (1 - k) + jit, Math.atan2(-1.4, D) * k + jit, (1 - k) * 0.5 * Math.sin(k * Math.PI));
        eye = ey; fov = FOV() * (1 - k) + 0.95 * k;
      }
      const SP = !FO && NET && !VS && S.state === 'down' ? peersOn()[0] : null;   // down in co-op: through a teammate's eyes
      if (SP) { B = basis(SP.yaw, SP.pitch, 0); eye = [SP.x, EYE, SP.z]; }
      const proj = persp(fov, W / H, 0.05, 160), vp = mul(proj, viewM(eye, B));
      // the lights: the 16 nearest of everything that glows
      const lights = [];
      S.flashes.forEach(f => lights.push([f.x, f.y, f.z, f.r * (0.5 + 0.5 * f.life / f.max), f.col[0] * f.life / f.max, f.col[1] * f.life / f.max, f.col[2] * f.life / f.max]));
      S.bolts.forEach(b => { const c = WEAPONS[b.w || 0].col; lights.push([b.x, b.y, b.z, 3.5, c[0] * 1.1, c[1] * 1.1, c[2] * 1.1]); });
      S.orbs.forEach(o => lights.push([o.x, o.y, o.z, 4, 1.6, 0.5, 0.1]));
      const here = c => c.alive && !!c.fold === !!FO;   // the cores of the world you are in
      S.cores.forEach(c => { if (here(c)) { const p = 1 + 0.35 * Math.sin(c.t * 3); lights.push([c.x, c.y, c.z, 9, 1.0 * p, 0.85 * p, 0.5 * p]); } });
      if (!FO && S.portal && !S.portal.done) { const q = S.portal, p = 1 + 0.3 * Math.sin(q.t * 3); lights.push([q.x + q.nx * 0.6, 1.7, q.z + q.nz * 0.6, 6, 1.4 * p, 0.4 * p, 1.6 * p]); }
      if (FO) lights.push([f2.x, f2.y + 1.2, 1.2, 4, 0.25, 0.6, 0.9]);
      if (S.beam && S.t - S.beam.t < 0.06) { const c = WEAPONS[2].col, q = S.beam; lights.push([q.b[0], q.b[1], q.b[2], 5, c[0] * 2, c[1] * 2, c[2] * 2], [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2, (q.a[2] + q.b[2]) / 2, 6, c[0], c[1], c[2]]); }
      const Bo = S.boss && S.boss.alive && S.boss.fold === !!FO ? S.boss : null;
      if (Bo) {
        const p = 1 + 0.3 * Math.sin(Bo.t * 3), c = Bo.warn > 0 ? [3, 0.3, 0.3] : BOSS_LIGHT[Bo.kind][Bo.phase - 1];
        if (Bo.bodies) Bo.bodies.forEach(b => { if (b.alive) lights.push([b.x, b.y, b.z, 5 + b.r * 4, c[0] * p, c[1] * p, c[2] * p]); });
        else lights.push([Bo.x, Bo.y, Bo.z, 16, c[0] * p, c[1] * p, c[2] * p]);
        if (Bo.beams) Bo.beams.forEach(q => { if (q.on) lights.push([q.b[0], q.b[1] + 0.5, q.b[2], 5, 1.5, 0.2, 0.4], [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2, (q.a[2] + q.b[2]) / 2, 6, 0.9, 0.1, 0.25]); });
      }
      if (!FO) S.pickups.forEach(q => { if (q.kind === 'weapon') { const c = WEAPONS[q.w].col; lights.push([q.x, 1.2, q.z, 5, c[0] * 1.4, c[1] * 1.4, c[2] * 1.4]); } else if (q.kind === 'relic') lights.push([q.x, 1.3, q.z, 5, 1.6, 0.5, 1.5]); });
      if (!FO && S.exit.open && !VS) { const p = 1 + 0.4 * Math.sin(S.exit.t * 4); lights.push([S.exit.x, 1.6, S.exit.z, 12, 0.6 * p, 2.4 * p, 2.6 * p]); }
      S.enemies.forEach(e => { if (e.awake) { const c = COL[e.type]; lights.push([e.x, e.y, e.z, 3.5, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8]); } });
      if (NET && !FO) peersOn().forEach(P => { lights.push([P.x, 1.5, P.z, 3, P.col[0] * 0.5, P.col[1] * 0.5, P.col[2] * 0.5]); if (P.beam && S.t - P.beam.t < 0.15) { const c = WEAPONS[2].col; lights.push([P.beam.b[0], P.beam.b[1], P.beam.b[2], 5, c[0] * 2, c[1] * 2, c[2] * 2]); } });
      if (!FO && S.npc && !S.npc.gone) { const c = hsv((S.npc.hue + S.npc.t * 0.08) % 1, 0.5, 1); lights.push([S.npc.x, 1.7, S.npc.z, 5, c[0] * 0.55, c[1] * 0.55, c[2] * 0.55]); }
      lights.forEach(l => { l.d = (l[0] - eye[0]) ** 2 + (l[2] - eye[2]) ** 2; });
      lights.sort((a, b) => a.d - b.d);
      const LP = new Float32Array(64), LC = new Float32Array(64), NL = Math.min(16, lights.length);
      for (let i = 0; i < NL; i++) { const l = lights[i]; LP.set([l[0], l[1], l[2], l[3]], i * 4); LC.set([l[4], l[5], l[6], 0], i * 4); }
      const RC = new Float32Array(64);
      for (let k = 0; k < 15; k++) { const r = M.rooms[k]; if (!r) break; const c = ZPAL[zoneOf(S.level)][r.hue]; RC.set([c[0], c[1], c[2], S.roomGlow[k]], k * 4); }
      RC.set([...ZCORR[zoneOf(S.level)], 0.85], CORR * 4);
      const RP = new Float32Array(64);
      for (let k = 0; k < 15; k++) { const r = M.rooms[k]; if (!r) break; RP.set([r.pf, r.pw, 0, 0], k * 4); }
      RP.set([M.corrPat[0], M.corrPat[1], 0, 0], CORR * 4);
      // the scene, in HDR
      gl.bindFramebuffer(gl.FRAMEBUFFER, RT.fMain); gl.viewport(0, 0, W, H);
      gl.clearColor(0.004, 0, 0.01, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      let p = P.level; gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.L.u_vp, false, vp); gl.uniform3fv(p.L.u_eye, eye); gl.uniform1f(p.L.u_time, S.t);
      gl.uniform4fv(p.L.u_lp, LP); gl.uniform4fv(p.L.u_lc, LC); gl.uniform1i(p.L.u_nl, NL); gl.uniform4fv(p.L.u_rc, RC); gl.uniform4fv(p.L.u_rp, RP);
      gl.uniform1f(p.L.u_zone, FO ? 0 : zoneOf(S.level)); gl.uniform1f(p.L.u_psy, S.psy * O.psyFx); gl.uniform1f(p.L.u_warp, Math.max(0, (S.level - 4) / 6) * 0.26 * Math.min(1, S.psy * 2) * O.psyFx);
      const geo = FO ? foldGL : levelGL;
      gl.bindVertexArray(geo.vao); gl.drawArrays(gl.TRIANGLES, 0, geo.n);
      // things
      gl.disable(gl.CULL_FACE);
      p = P.ent; gl.useProgram(p.p); gl.uniformMatrix4fv(p.L.u_vp, false, vp); gl.uniform3fv(p.L.u_eye, eye); gl.uniform1f(p.L.u_fog, 1); gl.uniform1f(p.L.u_time, S.t);
      const wob = (w, h) => { gl.uniform1f(p.L.u_wob, w); gl.uniform1f(p.L.u_hue, h); };
      wob(0, 0);
      const draw = (mesh, m, col, glow, fill, fl) => { gl.uniformMatrix4fv(p.L.u_m, false, m); gl.uniform3fv(p.L.u_col, col); gl.uniform1f(p.L.u_glow, glow); gl.uniform1f(p.L.u_fill, fill); gl.uniform1f(p.L.u_flash, fl); gl.bindVertexArray(mesh.vao); gl.drawArrays(gl.TRIANGLES, 0, mesh.n); };
      const ER = S.errat, PS = S.psy;
      for (const e of S.enemies) {
        const c = COL[e.type], ph = e.type === 'phase';
        let k = e.awake && !(e.calmT > 0) ? 1 : 0.55;
        if (ph) k *= 0.55 + 0.45 * Math.abs(Math.sin(e.t * 9 + e.seed));   // the violet ones flicker
        wob(PS * 0.28 + (ph ? 0.18 : 0), PS > 0 ? (S.t * 0.25 + e.seed) * PS : 0);
        const sc = 1 + ER * 0.22 * Math.sin(e.t * 7 + e.seed), spin = 1 + ER * 1.5 * Math.sin(e.t * 0.9 + e.seed);
        // deep levels (and the violet ones): the shape keeps changing
        const mesh = (ph || PS > 0.55) && Math.floor(e.t * 0.8 + e.seed) % 3 !== 0 ? [MESH.octa, MESH.ico, MESH.cube][Math.floor(e.t * 0.8 + e.seed) % 3]
          : e.type === 'drone' || e.type === 'mini' ? MESH.octa : e.type === 'shoot' ? MESH.cube : MESH.ico;
        const sz = e.type === 'shoot' ? e.r * 0.85 : e.type === 'drone' || e.type === 'mini' ? e.r * 1.1 : e.r;
        draw(mesh, modelM(e.x, e.y, e.z, sz * sc, e.t * 2.0 * spin, e.t * 0.6 * spin + 0.3), c, k, 0.05, e.flash);
      }
      if (NET && !FO) { wob(0, 0); for (const P of peersOn()) if (P !== SP) drawPeer(P, draw); }
      wob(PS * 0.12, PS > 0 ? S.t * 0.1 * PS : 0);
      for (const c of S.cores) {
        if (!here(c)) continue;
        const pu = 1 + 0.06 * Math.sin(c.t * 3);
        draw(MESH.octa, modelM(c.x, c.y, c.z, 0.85 * pu, c.t * 0.8, 0), [1, 0.86, 0.45], 1.2, 0.15, c.flash);
        draw(MESH.octa, modelM(c.x, c.y, c.z, 0.45, -c.t * 2.2, c.t), [1, 1, 1], 1.6, 0.6, c.flash);
        draw(MESH.ring, modelM(c.x, c.y, c.z, 1.25, c.t * 1.4, Math.PI / 2 + 0.3 * Math.sin(c.t)), [1, 0.86, 0.45], 0.8, 0.05, 0);
      }
      // you, in a fold
      if (FO) {   // you, from the side: a jointed figure (legs that run, knees tucked in the air, both arms aiming the weapon)
        const fc = f2.face, col = [0.35, 0.9, 1], fl = pl.hurtT > 0 ? pl.hurtT : 0, ph = f2.run * 2.4, moving = f2.ground && Math.abs(f2.vx) > 0.5;
        const root = chain(T4(f2.x, f2.y, 0), SC(fc, 1, 1)), lean = -0.18 * Math.max(-1, Math.min(1, f2.vx * fc / 8));
        const hip = chain(root, T4(0, 0.84 + bob2() - 0.38 * f2.cr, 0));
        let legs;
        if (!f2.ground) legs = [[0.75, 1.3], [-0.35, 0.45]];   // in the air: one knee up, the other trailing
        else if (moving) { const s = Math.sin(ph); legs = [[0.65 * s, Math.max(0, Math.cos(ph)) * 1.1 + 0.08], [-0.65 * s, Math.max(0, -Math.cos(ph)) * 1.1 + 0.08]]; }
        else legs = [[0.12, 0.12], [-0.08, 0.06]];
        if (f2.cr > 0.01 && f2.ground) { const c = f2.cr, D = [[1.0, 2.0], [0.92, 1.86]]; legs = legs.map((l, i) => [l[0] + (D[i][0] - l[0]) * c, l[1] + (D[i][1] - l[1]) * c]); }   // crouching
        legs.forEach(([th, kn], i) => {
          const thigh = chain(hip, T4(0, 0, i ? -0.09 : 0.09), RZ(th));
          draw(MESH.thigh, thigh, col, 1.0, 0.12, fl);
          draw(MESH.shin, chain(thigh, T4(0, -0.42, 0), RZ(-kn)), col, 1.0, 0.12, fl);
        });
        const torso = chain(hip, RZ(lean));
        draw(MESH.torso, torso, col, 1.1, 0.12, fl);
        draw(MESH.head, chain(torso, T4(0, 0.62, 0)), col, 1.2, 0.15, fl);
        // both arms point at the sight (the angle is mirrored when you face left)
        const aL = Math.atan2(Math.sin(f2.aimA), Math.cos(f2.aimA) * fc) - lean, Wp = WEAPONS[pl.weapon], kick = pl.recoil * 0.05;
        [[0.13, 0.25], [-0.13, 0.5]].forEach(([z, bend], i) => {
          const ua = chain(torso, T4(0, 0.56, z), RZ(aL + Math.PI / 2 - bend - pl.swap * 1.2));
          draw(MESH.uarm, ua, col, 1.0, 0.12, fl);
          const fa = chain(ua, T4(0, -0.3, 0), RZ(bend));   // the elbow bends down, the forearm comes back on the line of aim
          draw(MESH.farm, fa, col, 1.0, 0.12, fl);
          if (!i) {
            const hand = chain(fa, T4(0, -0.28 + kick, 0));
            draw(MESH.hand, hand, [0.6, 0.95, 1], 1.1, 0.2, fl);
            draw(MESH[Wp.mesh], chain(hand, RZ(-Math.PI / 2), RY(-Math.PI / 2), T4(0, 0.12, -0.15), SC(1.5, 1.5, 1.5)), Wp.col, 1.0 + pl.recoil * 0.4, 0.08, 0);
          }
        });
      }
      // a portal into a fold: two rings on the wall, magenta
      if (!FO && S.portal && !S.portal.done) {
        const q = S.portal, a = Math.atan2(q.nx, q.nz), pu = 1 + 0.05 * Math.sin(q.t * 4), bs = q.boss ? 1.5 : 1, py = q.boss ? 2.3 : 1.8;
        draw(MESH.ring, modelM(q.x, py, q.z, 1.2 * pu * bs, a, 0), q.boss ? [1, 0.25, 0.5] : [1, 0.35, 0.95], 1.5, 0.05, 0);
        draw(MESH.ring, modelM(q.x + q.nx * 0.05, py, q.z + q.nz * 0.05, 0.85 * bs, a, q.t * 1.5), [0.6, 0.9, 1], 1.1, 0.05, 0);
        if (q.boss) draw(MESH.ring, modelM(q.x + q.nx * 0.08, py, q.z + q.nz * 0.08, 0.55 * bs, a, -q.t * 2.2), [1, 0.4, 0.9], 1.2, 0.05, 0);
      }
      // a strange one: rings turning around a small light, iridescent
      if (!FO && S.owl && S.owl.fade > 0.01) {   // the owl: little cubes, always turned to you; it blinks, and flies up when found
        const o = S.owl, dx = pl.x - o.x, dz = pl.z - o.z, d = Math.hypot(dx, dz) || 1, rx = -dz / d, rz = dx / d, px = 0.12, a = Math.atan2(rx, rz);
        const y0 = 3.05 + Math.sin(o.t * 1.6) * 0.05 + (o.gone ? (1 - o.fade) * 2.5 : 0), shut = o.blink < 0, sz = px * 0.96 * (o.gone ? o.fade : 1);
        OWL.forEach((row, j) => { for (let i = 0; i < row.length; i++) { let ch = row[i]; if (ch === '.') continue; if (shut && ch === 'E') ch = 'B';
          const u = (i - 3) * px; draw(MESH.cube, modelM(o.x + rx * u, y0 - j * px, o.z + rz * u, sz, a, 0), OWL_COL[ch], 0.12, ch === 'E' ? 1.9 : 1.05, 0); } });   // flat colour, barely any edge: it reads as pixels
      }
      if (!FO && S.npc && S.npc.fade > 0.01) {
        const n = S.npc, f = n.fade, c1 = hsv((n.hue + n.t * 0.08) % 1, 0.55, 1), c2 = hsv((n.hue + 0.33 + n.t * 0.08) % 1, 0.55, 1), y = 1.7 + Math.sin(n.t * 1.3) * 0.15;
        wob(0.06, 0);
        draw(MESH.ring, modelM(n.x, y, n.z, 0.95 * f, n.t * 0.7, 0.4), c1, 1.1 * f, 0.05, 0);
        draw(MESH.ring, modelM(n.x, y, n.z, 0.75 * f, -n.t * 1.1, 1.3), c2, 1.1 * f, 0.05, 0);
        draw(MESH.ring, modelM(n.x, y, n.z, 0.55 * f, n.t * 1.7, -0.7), c1, 1.1 * f, 0.05, 0);
        draw(MESH.ico, modelM(n.x, y, n.z, 0.22 * f, n.t * 2, n.t), [1, 1, 1], 1.4 * f, 0.6, 0);
        wob(PS * 0.12, PS > 0 ? S.t * 0.1 * PS : 0);
      }
      if (!FO) for (const q of S.pickups) {
        if (q.kind === 'weapon') { const Wq = WEAPONS[q.w]; draw(MESH[Wq.mesh], modelM(q.x, 1.15 + Math.sin(q.t * 2.5) * 0.15, q.z, 2.6, q.t * 1.3, 0.25), Wq.col, 1.6, 0.12, 0); draw(MESH.ring, modelM(q.x, 0.15, q.z, 0.9, q.t, Math.PI / 2), Wq.col, 1.2, 0.05, 0); }
        else if (q.kind === 'relic') { const y = 1.3 + Math.sin(q.t * 2) * 0.15; draw(MESH.ico, modelM(q.x, y, q.z, 0.4, q.t * 1.5, q.t), [1, 0.5, 1], 1.8, 0.4, 0); draw(MESH.ring, modelM(q.x, y, q.z, 0.75, q.t * 2, 0.6), [1, 0.4, 0.9], 1.3, 0.05, 0); draw(MESH.ring, modelM(q.x, y, q.z, 0.6, -q.t * 1.4, 1.9), [0.6, 0.9, 1], 1.2, 0.05, 0); }
        else draw(MESH.plus, modelM(q.x, 0.9 + Math.sin(q.t * 3) * 0.12, q.z, 0.9, q.t * 1.6, 0), [0.35, 1, 0.3], 1.2, 0.1, 0);
      }
      // the bosses
      if (Bo) {
        const warnC = [1, 0.15, 0.2], blinkOn = Bo.warn > 0 && Math.floor(Bo.t * 12) % 2;
        wob(PS * 0.2 + (Bo.phase === 3 ? 0.08 : 0), PS > 0 ? S.t * 0.15 * PS : 0);
        if (Bo.kind === 'hive') {   // honey-coloured bodies wrapped in small cells that circle them
          for (const b of Bo.bodies) {
            if (!b.alive) continue;
            const pc = b.warn > 0 && Math.floor(b.t * 14) % 2 ? warnC : [1, 0.85 - b.gen * 0.15, 0.25], sr = b.r;
            draw(MESH.ico, modelM(b.x, b.y, b.z, sr * 0.78, b.t * 0.6, b.t * 0.4), pc, 1.3, 0.2, b.flash * 0.7);
            for (let q = 0; q < 6; q++) { const a = b.t * (1.2 + b.gen * 0.5) + q * 1.047, e2 = Math.sin(b.t * 2 + q) * 0.4; draw(MESH.octa, modelM(b.x + Math.cos(a) * sr * 0.95, b.y + e2 * sr * 0.5, b.z + Math.sin(a) * sr * 0.95, sr * 0.2, -b.t * 2, q), [1, 0.95, 0.5], 1.5, 0.3, b.flash); }
            draw(MESH.ring, modelM(b.x, b.y, b.z, sr * 1.25, b.t * 0.9, Math.PI / 2 + 0.3 * Math.sin(b.t)), pc, 0.9, 0.05, 0);
          }
        } else if (Bo.kind === 'eye') {   // a ring that looks at you (or along its beam), the iris, a white-hot pupil, rings around
          const firing = Bo.bs !== 'idle', L = firing ? Bo.a : Bo.look, hd = Math.hypot(pl.x - Bo.x, pl.z - Bo.z);
          const base = chain(T4(Bo.x, Bo.y, Bo.z), RY(Math.PI / 2 - L), RX(Math.atan2(Bo.y - (firing ? 0.6 : EYE), Math.max(2, firing ? 9 : hd))));
          const pc = (Bo.bs === 'aim' && Math.floor(Bo.t * 14) % 2) ? warnC : Bo.phase === 1 ? [1, 0.35, 0.7] : Bo.phase === 2 ? [1, 0.25, 0.5] : [1, 0.15, 0.3];
          draw(MESH.ring, chain(base, SC(2.5, 2.5, 2.5)), [0.85, 0.92, 1], 1.2, 0.06, Bo.flash * 0.5);
          draw(MESH.ring, chain(base, RZ(Bo.t * 0.8), SC(2.05, 1.25, 2)), [0.7, 0.85, 1], 0.9, 0.05, 0);
          draw(MESH.ico, chain(base, T4(0, 0, 0.3), SC(1.05, 1.05, 0.5)), pc, 1.5, 0.3, Bo.flash);
          draw(MESH.octa, chain(base, T4(0, 0, 0.8), RZ(Bo.t * 3), SC(0.42, 0.42, 0.2)), [1, 1, 1], firing ? 2.6 : 2, 0.7, 0);
          for (let q = 0; q < 3; q++) draw(MESH.ring, chain(T4(Bo.x, Bo.y, Bo.z), RY(Bo.t * (0.5 + q * 0.3) + q * 2), RX(0.6 + q * 0.7), SC(3 + q * 0.4, 3 + q * 0.4, 3)), pc, 0.6, 0.04, 0);
        } else {   // the Great Core (and the Greater Fold, in magenta): a huge crystal, rings, the shields
          const pal = Bo.kind === 'fold' ? [[1, 0.45, 1], [0.85, 0.35, 1], [1, 0.3, 0.6]] : [[1, 0.82, 0.45], [1, 0.55, 0.3], [1, 0.25, 0.35]];
          const pu = 1 + 0.05 * Math.sin(Bo.t * 3), pc = blinkOn ? warnC : pal[Bo.phase - 1];
          draw(MESH.octa, modelM(Bo.x, Bo.y, Bo.z, (Bo.fold ? 1.8 : 2.1) * pu, Bo.t * 0.5, 0), pc, 1.4, 0.22, Bo.flash * 0.7);
          draw(MESH.ico, modelM(Bo.x, Bo.y, Bo.z, Bo.fold ? 0.95 : 1.15, -Bo.t * 1.3, Bo.t * 0.7), [1, 1, 1], 1.8, 0.5, Bo.flash);
          draw(MESH.ring, modelM(Bo.x, Bo.y, Bo.z, Bo.fold ? 2.6 : 3.0, Bo.t * 0.8, Math.PI / 2 + 0.4 * Math.sin(Bo.t * 0.6)), pc, 1.1, 0.05, 0);
          draw(MESH.ring, modelM(Bo.x, Bo.y, Bo.z, Bo.fold ? 2.2 : 2.6, -Bo.t * 1.1, Math.PI / 2 - 0.7), pc, 0.9, 0.05, 0);
          if (Bo.fold) draw(MESH.ring, modelM(Bo.x, Bo.y, Bo.z, 3.1, Bo.t * 0.4, 0), [0.6, 0.9, 1], 0.8, 0.04, 0);
          for (const sh of bossShields(Bo)) draw(MESH.cube, modelM(sh[0], sh[1], sh[2], 0.55, Bo.t * 3, Bo.t * 2), [0.6, 0.9, 1], 1.5, 0.18, 0);
        }
        wob(PS * 0.12, PS > 0 ? S.t * 0.1 * PS : 0);
      }
      if (!FO && !Bo && !VS) { const X = S.exit, op = X.open, pu = op ? 1 + 0.05 * Math.sin(X.t * 4) : 1;
        draw(MESH.ring, modelM(X.x, 1.6, X.z, 1.35 * pu, X.t * (op ? 0.8 : 0.15), 0), op ? [0.4, 1, 1] : [0.25, 0.3, 0.4], op ? 1.6 : 0.35, 0.05, 0);
        draw(MESH.ring, modelM(X.x, 1.6, X.z, 1.0 * pu, -X.t * (op ? 1.3 : 0.2), 0), op ? [0.4, 1, 1] : [0.25, 0.3, 0.4], op ? 1.2 : 0.25, 0.05, 0); }
      // light: shots, orbs, sparks, the exit's glow
      let n = 0;
      const pt = (x, y, z, s, r, g, b, a) => { if (n >= PMAX) return; pData.set([x, y, z, s, r, g, b, a], n * 8); n++; };
      S.bolts.forEach(b => { const c = WEAPONS[b.w || 0].hot; for (let k = 0; k < 5; k++) pt(b.x - b.vx * 0.005 * k, b.y - b.vy * 0.005 * k, b.z - b.vz * 0.005 * k, 0.13 - k * 0.018, c[0], c[1], c[2], 1 - k * 0.17); });
      S.orbs.forEach(o => { pt(o.x, o.y, o.z, 0.7, 3, 1.1, 0.25, 1); pt(o.x, o.y, o.z, 0.3, 3, 2.5, 2, 1); });
      S.parts.forEach(q => { const a = q.life / q.max; pt(q.x, q.y, q.z, q.size, q.col[0], q.col[1], q.col[2], a); });
      S.cores.forEach(c => { if (here(c)) pt(c.x, c.y, c.z, 1.7, 1.2, 1, 0.6, 0.28 + 0.1 * Math.sin(c.t * 3)); });
      if (!FO && S.portal && !S.portal.done) { const q = S.portal; for (let k = 0; k < 14; k++) { const a = q.t * 1.2 + k * 0.449, r = 0.3 + 0.8 * ((k * 0.37 + q.t * 0.25) % 1), px = Math.cos(a) * r, py = Math.sin(a) * r; pt(q.x + q.nx * 0.15 - q.nz * px, 1.8 + py, q.z + q.nz * 0.15 + q.nx * px, 0.1, 2.6, 0.7, 2.6, 0.9); } }
      if (NET && !FO) for (const P of peersOn()) if (P.beam && S.t - P.beam.t < 0.15) {   // the others' beams
        const q = P.beam, c = WEAPONS[2].hot, L = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]), nseg = Math.min(160, Math.ceil(L / 0.18));
        for (let k = 0; k <= nseg; k++) { const f = k / nseg; pt(q.a[0] + (q.b[0] - q.a[0]) * f, q.a[1] + (q.b[1] - q.a[1]) * f, q.a[2] + (q.b[2] - q.a[2]) * f, 0.07, c[0], c[1], c[2], 0.85); }
      }
      if (S.beam && S.t - S.beam.t < 0.06) {   // the beam: a line of light, thicker where it hits
        const q = S.beam, c = WEAPONS[2].hot, L = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]), nseg = Math.min(160, Math.ceil(L / 0.18));
        for (let k = 0; k <= nseg; k++) { const f = k / nseg, w = 0.07 + 0.03 * Math.sin(S.t * 60 + k); pt(q.a[0] + (q.b[0] - q.a[0]) * f, q.a[1] + (q.b[1] - q.a[1]) * f, q.a[2] + (q.b[2] - q.a[2]) * f, w, c[0], c[1], c[2], 0.9); }
        pt(q.b[0], q.b[1], q.b[2], 0.5, c[0], c[1], c[2], 0.8);
      }
      if (Bo) {
        if (Bo.bodies) Bo.bodies.forEach(b => { if (b.alive) pt(b.x, b.y, b.z, b.r * 2.1, 1.4, 1.1, 0.3, 0.3); });
        else { const g = BOSS_LIGHT[Bo.kind][Bo.phase - 1]; pt(Bo.x, Bo.y, Bo.z, 4.5, g[0] * 0.8, g[1] * 0.8, g[2] * 0.8, 0.35 + 0.1 * Math.sin(Bo.t * 3)); }
        if (Bo.beams) for (const q of Bo.beams) {   // the Eye: a thin dotted line while it aims, a thick one when it fires
          const Lb = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]), ns = Math.min(260, Math.ceil(Lb / (q.on ? 0.14 : 0.45)));
          for (let k = 0; k <= ns; k++) { const f = k / ns, w = q.on ? 0.17 + 0.05 * Math.sin(S.t * 50 + k) : 0.05; pt(q.a[0] + (q.b[0] - q.a[0]) * f, q.a[1] + (q.b[1] - q.a[1]) * f, q.a[2] + (q.b[2] - q.a[2]) * f, w, q.on ? 2.4 : 1.8, q.on ? 0.35 : 0.15, q.on ? 0.9 : 0.3, q.on ? 0.85 : 0.6); }
          if (q.on) { pt(q.b[0], q.b[1], q.b[2], 0.9, 3, 0.6, 1.2, 0.9); if (Math.random() < 0.4) burst(q.b[0], q.b[1] + 0.2, q.b[2], [3, 0.6, 1.2], 2, 3, 0.35, 0.06); }
        }
      }
      if (!FO && S.secret && !S.secret.open) {   // the secret wall: a faint glyph that breathes (brighter with each shot)
        const Sc = S.secret, fx = (Sc.x + 0.5) * CS + Sc.nx * (CS / 2 + 0.03), fz = (Sc.y + 0.5) * CS + Sc.nz * (CS / 2 + 0.03), tx = -Sc.nz, tz = Sc.nx;
        const k0 = 0.32 + 0.18 * Math.sin(S.t * 2.3) + Sc.flash * 1.5 + Sc.hits * 0.3;
        for (let q = 0; q < 14; q++) { const a = q / 14 * 6.283 + S.t * 0.4, r = 0.5 + 0.1 * Math.sin(S.t * 3 + q * 2) - (q % 2) * 0.22; pt(fx + tx * Math.cos(a) * r, 1.6 + Math.sin(a) * r, fz + tz * Math.cos(a) * r, 0.05, 2.4 * k0, 0.7 * k0, 2.2 * k0, 0.8); }
      }
      if (!FO) S.pickups.forEach(q => { if (q.kind === 'weapon') { const c = WEAPONS[q.w].hot; for (let k = 0; k < 6; k++) { const a = q.t * 2 + k * 1.047; pt(q.x + Math.cos(a) * 0.9, 0.4 + ((q.t * 0.6 + k * 0.17) % 1) * 1.6, q.z + Math.sin(a) * 0.9, 0.07, c[0], c[1], c[2], 0.9); } } });
      if (!FO && S.exit.open && !VS) pt(S.exit.x, 1.6, S.exit.z, 3.2, 0.3, 1.4, 1.6, 0.8 + 0.3 * Math.sin(S.exit.t * 4));
      if (!FO && S.npc && S.npc.fade > 0.01) { const n = S.npc; for (let k = 0; k < 10; k++) { const a = n.t * 0.9 + k * 0.628, c = hsv((n.hue + k * 0.1 + n.t * 0.1) % 1, 0.6, 1); pt(n.x + Math.cos(a) * 1.3, 1.7 + Math.sin(a * 2.3) * 0.6, n.z + Math.sin(a) * 1.3, 0.09, c[0] * 2.5, c[1] * 2.5, c[2] * 2.5, n.fade); } }
      if (n) {
        p = P.pts; gl.useProgram(p.p); gl.uniformMatrix4fv(p.L.u_vp, false, vp); gl.uniform1f(p.L.u_ph, H / (2 * Math.tan(fov / 2)));
        gl.bindBuffer(gl.ARRAY_BUFFER, pBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pData, 0, n * 8);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
        gl.bindVertexArray(pVao); gl.drawArrays(gl.POINTS, 0, n);
        gl.depthMask(true); gl.disable(gl.BLEND);
      }
      // the weapon, in front of the camera
      if (!FO && !S.noGun && !SP && (S.state === 'play' || S.state === 'pause' || S.state === 'talk' || (NET && S.state === 'pick'))) {
        gl.clear(gl.DEPTH_BUFFER_BIT);
        p = P.ent; gl.useProgram(p.p);
        gl.uniformMatrix4fv(p.L.u_vp, false, persp(1.1, W / H, 0.01, 10)); gl.uniform3fv(p.L.u_eye, [0, 0, 0]); gl.uniform1f(p.L.u_fog, 0);
        const bx = Math.cos(pl.bob) * 0.012 * Math.min(1, sp / 7), by = Math.abs(Math.sin(pl.bob)) * 0.012 * Math.min(1, sp / 7);
        const gx = 0.22 * Math.min(1, W / H / 1.4);   // closer to the middle on a tall (portrait) screen
        const Wp = WEAPONS[pl.weapon], rc = Math.min(1.6, pl.recoil);
        const gm = modelM(gx + bx, -0.2 - by - rc * 0.012 - pl.swap * 0.3, -0.62 + rc * 0.05, 0.62, -0.08, rc * 0.08 - pl.swap * 0.6);
        draw(MESH[Wp.mesh], gm, Wp.col, 0.9 + rc * 0.6, 0.07, 0);
        const hand = chain(gm, T4(0, -0.085, 0.1));   // a hand on the grip, the forearm going back down out of view
        draw(MESH.hand, chain(hand, SC(1.15, 1.25, 1.2)), [0.75, 0.6, 1], 0.75, 0.1, 0);
        draw(MESH.farm, chain(hand, T4(0.01, -0.02, 0.03), RX(-1.05), RZ(-0.15), SC(1.5, 1.6, 1.5)), [0.75, 0.6, 1], 0.7, 0.1, 0);
      }
      gl.disable(gl.DEPTH_TEST);
      // bloom: bright parts at a quarter size, blurred twice
      gl.bindVertexArray(emptyVao);
      const pass = (prg, fb, w, h, srcs, set) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.useProgram(prg.p); srcs.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); set(prg.L); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      let scene = RT.main;
      if (S.psy * O.psyFx > 0.02) {   // deep levels: what glows leaves trails that turn and change colour
        const src = RT.e[RT.ec], dst = 1 - RT.ec, ps = S.psy * O.psyFx;
        pass(P.echo, RT.fe[dst], W, H, [RT.main, src], L => { gl.uniform1i(L.u_img, 0); gl.uniform1i(L.u_prev, 1); gl.uniform1f(L.u_k, 0.3 + 0.38 * ps); gl.uniform1f(L.u_rot, 0.006 * ps * Math.sin(S.t * 0.3)); gl.uniform1f(L.u_zoom, 1 - 0.012 * ps); gl.uniform1f(L.u_hue, 0.015 * ps); });
        RT.ec = dst; scene = RT.e[dst];
      }
      pass(P.bright, RT.fa, RT.qw, RT.qh, [scene], L => { gl.uniform1i(L.u_img, 0); gl.uniform2f(L.u_px, 1 / W, 1 / H); });
      for (let k = 0; k < 2; k++) {
        pass(P.blur, RT.fb, RT.qw, RT.qh, [RT.a], L => { gl.uniform1i(L.u_img, 0); gl.uniform2f(L.u_dir, (1 + k) / RT.qw, 0); });
        pass(P.blur, RT.fa, RT.qw, RT.qh, [RT.b], L => { gl.uniform1i(L.u_img, 0); gl.uniform2f(L.u_dir, 0, (1 + k) / RT.qh); });
      }
      const fade = S.state === 'trans' ? Math.max(0, Math.min(1, Math.abs(S.endT - 0.8) / 0.8)) : S.state === 'dead' || S.state === 'over' ? Math.max(0.25, S.endT / 1.6) : S.state === 'end' ? Math.max(0.3, S.endT / 2.6) : 1;
      pass(P.comp, null, W, H, [scene, RT.a], L => {
        gl.uniform1i(L.u_img, 0); gl.uniform1i(L.u_bloom, 1); gl.uniform1f(L.u_hurt, Math.min(1, pl.hurtT * 2) + (S.state === 'dead' || (S.state === 'down' && !SP) ? 0.6 : 0) + (S.hp < 30 && S.state === 'play' ? 0.18 + 0.12 * Math.sin(S.t * 6) : 0));
        gl.uniform1f(L.u_time, S.t % 100); gl.uniform1f(L.u_ab, S.fx * 0.12 + 0.012 + S.psy * O.psyFx * 0.03 * (1 + Math.sin(S.t * 0.7)) + pl.hurtT * 0.05 + (pl.dashT > 0 ? 0.04 : 0)); gl.uniform1f(L.u_bk, 1.1); gl.uniform1f(L.u_fade, fade * (1 + S.fx * 1.4)); gl.uniform2f(L.u_res, W, H);
      });
      gl.activeTexture(gl.TEXTURE0);
      // the HUD
      hpFill.style.width = S.hp / maxHp() * 100 + '%'; hpNum.textContent = Math.ceil(S.hp); hpBox.classList.toggle('low', S.hp < 30);
      dashFill.style.width = (100 - pl.dashCd / pl.dashMax * 100) + '%';
      if (hitT > 0) { hitT -= dt; if (hitT <= 0) cross.classList.remove('hit'); }
      if (FO) {   // the sight: where the shots go
        const ax = f2.ax, ay = f2.ay, sh2 = shoulder2(), wx = sh2[0] + ax, wy = sh2[1] + ay;
        cross.classList.toggle('auto', !!f2.target);   // a phone aiming by itself: the sight says so
        const c4 = [vp[0] * wx + vp[4] * wy + vp[12], vp[1] * wx + vp[5] * wy + vp[13], vp[3] * wx + vp[7] * wy + vp[15]];
        if (c4[2] > 0) { cross.style.left = ((c4[0] / c4[2]) * 0.5 + 0.5) * 100 + '%'; cross.style.top = (0.5 - (c4[1] / c4[2]) * 0.5) * 100 + '%'; }
      }
      if (NET) PEERS.forEach(P => {
        let show = false;
        if (!FO && P !== SP && P.seen && P.alive && P.lv === S.level && (!VS || los(eye[0], eye[2], P.x, P.z))) {
          const wx = P.x, wy = 2.2, wz = P.z, cx = vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12], cy = vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13], cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
          if (cw > 0.1 && Math.abs(cx / cw) < 1.05 && Math.abs(cy / cw) < 1.05) { show = true; P.tag.style.left = ((cx / cw) * 0.5 + 0.5) * 100 + '%'; P.tag.style.top = (0.5 - (cy / cw) * 0.5) * 100 + '%'; P.tag.style.opacity = String(Math.max(0.45, Math.min(1, 1.4 - cw / 40))); P.bar.style.width = Math.max(0, Math.min(100, P.hp / P.mh * 100)) + '%'; }
        }
        if (P.tag.hidden === show) P.tag.hidden = !show;
      });
      const layout = touch ? 't' : 'd'; if (layout !== lastLayout) { wrap.classList.toggle('touch', touch); lastLayout = layout; }
      if (!FO && !DEMO && (S.mapT = (S.mapT || 0) - dt) <= 0) { S.mapT = 0.12; drawMap(); }
      // a heavier picture than the device can carry: draw it smaller (and back up when there is room)
      if (dt > 1 / 40) { slowT += dt; fastT = 0; if (slowT > 1.5 && scale > 0.5) { scale = Math.max(0.5, scale * 0.85); slowT = 0; } }
      else if (dt < 1 / 70) { fastT += dt; slowT = 0; if (fastT > 4 && scale < 1) { scale = Math.min(1, scale * 1.1); fastT = 0; } }
    }
    function drawMap() {
      const M = S.M, g = mapCv.getContext('2d'), Wm = mapCv.width, s = 4, cx = pl.x / CS, cz = pl.z / CS;
      g.clearRect(0, 0, Wm, Wm);
      g.save(); g.beginPath(); g.arc(Wm / 2, Wm / 2, Wm / 2 - 2, 0, Math.PI * 2); g.clip();
      g.fillStyle = 'rgba(4,6,14,0.72)'; g.fillRect(0, 0, Wm, Wm);
      const R = Math.ceil(Wm / 2 / s) + 1;
      for (let j = Math.floor(cz) - R; j <= cz + R; j++) for (let i = Math.floor(cx) - R; i <= cx + R; i++) {
        if (i < 0 || j < 0 || i >= M.W || j >= M.H) continue; const k = j * M.W + i;
        if (!S.seen[k] || M.grid[k]) continue;
        const r = M.rid[k], glow = r >= 0 ? S.roomGlow[r] : 1;
        g.fillStyle = r >= 0 ? `rgba(${ZPAL[zoneOf(S.level)][M.rooms[r].hue].map(v => Math.round(v * 255)).join(',')},${0.12 + 0.3 * glow})` : 'rgba(0,160,240,0.28)';
        g.fillRect(Wm / 2 + (i - cx) * s, Wm / 2 + (j - cz) * s, s, s);
      }
      const dot = (x, z, col, r) => { const px = Wm / 2 + (x / CS - cx) * s, pz = Wm / 2 + (z / CS - cz) * s; g.fillStyle = col; g.beginPath(); g.arc(px, pz, r, 0, Math.PI * 2); g.fill(); return [px, pz]; };
      S.cores.forEach(c => { if (c.alive && !c.fold && S.seen[Math.floor(c.z / CS) * M.W + Math.floor(c.x / CS)]) dot(c.x, c.z, '#ffd23f', 3.5); });
      if (S.portal && !S.portal.done && S.seen[Math.floor(S.portal.fz / CS) * M.W + Math.floor(S.portal.fx / CS)]) dot(S.portal.x, S.portal.z, '#ff5af0', 4);
      if (S.boss && S.boss.alive && !S.boss.fold) (S.boss.bodies ? S.boss.bodies.filter(b => b.alive) : [S.boss]).forEach(b => { if (S.seen[Math.floor(b.z / CS) * M.W + Math.floor(b.x / CS)]) dot(b.x, b.z, '#ff4a4a', S.boss.bodies ? 2 + b.r * 1.5 : 6); });
      S.pickups.forEach(q => { if (q.kind === 'relic') dot(q.x, q.z, '#ff7af0', 3.5); if (q.kind === 'weapon' && S.seen[Math.floor(q.z / CS) * M.W + Math.floor(q.x / CS)]) dot(q.x, q.z, '#9dffb0', 3.5); });
      if (S.npc && !S.npc.gone && S.seen[Math.floor(S.npc.z / CS) * M.W + Math.floor(S.npc.x / CS)]) dot(S.npc.x, S.npc.z, '#e9b8ff', 3);
      if (NET && !VS) PEERS.forEach(P => { if (P.seen && P.lv === S.level) dot(P.x, P.z, P.alive ? rgb(P.col) : '#666', 3.5); });
      if (S.exit.open && !VS) {   // the exit always shows (on the rim when it is far)
        let ex = (S.exit.x / CS - cx) * s, ez = (S.exit.z / CS - cz) * s; const l = Math.hypot(ex, ez), m = Wm / 2 - 8; if (l > m) { ex *= m / l; ez *= m / l; }
        g.fillStyle = '#6ff'; g.beginPath(); g.arc(Wm / 2 + ex, Wm / 2 + ez, 4.5, 0, Math.PI * 2); g.fill();
      }
      g.translate(Wm / 2, Wm / 2); g.rotate(pl.yaw); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2); g.lineTo(-5, 5); g.closePath(); g.fill();
      g.restore();
      g.strokeStyle = 'rgba(0,212,255,0.5)'; g.lineWidth = 1.5; g.beginPath(); g.arc(Wm / 2, Wm / 2, Wm / 2 - 2, 0, Math.PI * 2); g.stroke();
    }

    /* ── the loop ── */
    let raf = 0, last = performance.now(), musT = 0;
    function loop(now) {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
      padPoll(dt);
      if (S.state !== 'pause' || NET) update(dt);
      if (NET && S.state !== 'over') { peersTick(dt); netTick(dt); }
      if (S.state === 'over') return;   // the result screen is up (and this game already cleaned up)
      frame(dt);
      if ((musT -= dt) <= 0) { musT = 0.025; musicTick(); }
    }
    if (!HOST) { audio(); if (A && A.state === 'suspended') A.resume(); }
    loadLevel(); paintWeapon();
    if (DEMO) { pl.owned = pl.owned.map(() => true); paintWeapon(); }
    if (VS) { toast(tr(`Versus: gana quien llegue a ${VS_GOAL} bajas · las armas están tiradas por ahí`, `Versus: first to ${VS_GOAL} takedowns wins · the weapons lie around`), 4); paintScore(); }
    else toast(NET ? tr(`Nivel 1, en equipo: encuentren y destruyan ${S.cores.length} núcleos`, `Level 1, as a team: find and destroy ${S.cores.length} cores`) : tr(`Nivel 1: encontrá y destruí ${S.cores.length} núcleos`, `Level 1: find and destroy ${S.cores.length} cores`), 3.5);
    lock();
    // on a phone: the whole screen, sideways (the Start tap allows it)
    if (touch && !DEMO && wrap.requestFullscreen && !/nctouch/.test(location.search)) wrap.requestFullscreen({ navigationUI: 'hide' }).then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* ignore */ } }, () => {});
    if (HOST) {   // NODRUS asks for a picture each frame: a step of the world, then the drawing
      ctx.canvas = cv;
      ctx.tick = (dt, m) => { if (m) applyMods(m); if (S.state !== 'pause') update(dt); frame(dt); };
    } else raf = requestAnimationFrame(loop);

    // test hooks (headless runs)
    Object.assign(ctx.test, {
      get S() { return S; }, get pl() { return pl; }, fire: on => { firing = !!on; }, keys: K, look: (dx, dy) => { mx += dx; my += dy; },
      killAll() { S.enemies.forEach(e => { if (!e.dead) killEnemy(e); }); S.enemies = S.enemies.filter(e => !e.dead); },
      coresDown() { S.cores.forEach(c => { while (c.alive) hitCore(c); }); },
      goto(x, z, yaw) { pl.x = x; pl.z = z; if (yaw !== undefined) pl.yaw = yaw; },
      aimAt(x, y, z) { const dx = x - pl.x, dy = y - EYE, dz = z - pl.z; pl.yaw = Math.atan2(dx, -dz); pl.pitch = Math.atan2(dy, Math.hypot(dx, dz)); },
      hurt, nextLevel, talk, advance, endTalk,
      setLevel(n) { S.level = n; loadLevel(); },
      get f2() { return f2; }, setWeapon, giveAll() { pl.owned = pl.owned.map(() => true); paintWeapon(); }, enterFold, exitFold, jump() { f2.buf = 0.13; f2.held = true; },
      offerUps, choose, wallHit, openSecret, owlFound, up: pl.up, seedCode, mode, PAD, AI, NET, NT, PEERS, snapshot,
      setPat(f, w) { S.M.rooms.forEach(r => { r.pf = f; r.pw = w; }); S.M.corrPat = [f, w]; },
    });
    Object.defineProperty(ctx.test, 'boss', { get: () => S.boss, configurable: true });
    Object.defineProperty(ctx.test, 'pickOpts', { get: () => pickOpts, configurable: true });   // (Object.assign would freeze a getter's value)

    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKey, true);
      document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp);
      document.removeEventListener('pointerlockchange', onLock); document.removeEventListener('visibilitychange', onVis);
      if (locked()) document.exitPointerLock();
      if (document.fullscreenElement === wrap) document.exitFullscreen().catch(() => {});
      if (A) { try { A.close().catch(() => {}); } catch (e) { /* ignore */ } A = null; }
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      stage.classList.remove('nc-stage');
    };
  }
})();
