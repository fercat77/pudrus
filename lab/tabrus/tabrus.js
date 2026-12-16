/* TABRUS — a personal songbook for tabs and chord sheets.
   The songs come from the pages you are reading (a bookmarklet takes the tab text of the page you have open and
   opens it here), from Android's «Share» (selected text), from .txt files or pasted by hand. Everything stays in this
   browser (localStorage); songs and lists travel to friends as a link (compressed in the URL) or a .txt file.
   Every text that comes from outside is shown through textContent only. */
(() => {
  const C = window.TabChords;
  const $ = s => document.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const LS = 'tabrus_v1';
  const MAX_TEXT = 120000;

  /* ── storage ── */
  let db;
  try { db = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { db = null; }
  if (!db || !Array.isArray(db.songs)) db = { songs: [], lists: [], prefs: {} };
  if (!Array.isArray(db.lists)) db.lists = [];
  db.prefs = Object.assign({ fs: 16, instr: 'guitar', notation: 'as', speed: 30, sort: 'recent' }, db.prefs || {});
  const P = db.prefs;
  function save() {
    try { localStorage.setItem(LS, JSON.stringify(db)); return true; }
    catch (e) { toast('⚠ No hay más lugar en este navegador: hacé una copia de seguridad y borrá canciones que no uses', 7000); return false; }
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const byId = id => db.songs.find(s => s.id === id);
  const listById = id => db.lists.find(l => l.id === id);

  /* ── small helpers ── */
  let toastT = 0;
  function toast(msg, ms) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms || 3200);
  }
  const safeUrl = u => (/^https?:\/\/[^\s]+$/i.test(String(u || '').trim()) ? String(u).trim() : '');
  const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const strip = s => String(s || '').replace(/\s+/g, ' ').trim();
  function sentence(s) {   // «SEGUIR VIVIENDO» → «Seguir viviendo» (only when it was all capitals)
    s = strip(s);
    return s && s === s.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(s) ? s.charAt(0) + s.slice(1).toLowerCase() : s;
  }
  function cleanText(s) {
    s = String(s || '').slice(0, MAX_TEXT).replace(/\r\n?/g, '\n').replace(/ /g, ' ').replace(/[​‎‏﻿]/g, '');
    s = s.split('\n').map(l => {
      if (l.indexOf('\t') >= 0) { let o = ''; for (const ch of l) o += ch === '\t' ? ' '.repeat(8 - (o.length % 8)) : ch; l = o; }
      return l.replace(/\s+$/, '');
    }).join('\n');
    return s.replace(/\n{4,}/g, '\n\n\n').replace(/^\n+|\n+$/g, '');
  }
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const fileName = s => (strip(s).replace(/[\\/:*?"<>|]+/g, '').slice(0, 80) || 'cancion') + '.txt';

  /* ── title and artist out of a page title ── */
  const SITES = /\s*(?:[|@·–—-]|\bon\b)\s*(cifra ?club.*|ultimate[- ]?guitar.*|la ?cuerda.*|acordes ?web.*|tus ?acordes.*|chordify.*|songsterr.*|e-chords.*|cifras\.com.*|musica\.com.*)$/i;
  function guessMeta(d) {
    const site = hostOf(d.u);
    let t = strip(d.t);
    const ug = /^(.*?)\s+(?:chords|tabs?|bass(?: tabs?)?|ukulele(?: chords)?|guitar pro|power tab|drum tab)\s+(?:\(?ver\.? ?\d+\)?\s+)?by\s+(.*?)\s*(?:@|\||$)/i.exec(t);
    if (ug) return { title: sentence(ug[1]), artist: strip(ug[2]), site };
    t = t.replace(SITES, '');
    t = t.replace(/\b(letra y acordes|acordes y letra|acordes|acorde|letras?|chords?|tablaturas?|tabs?|cifras?|para guitarra|guitarra|ukelele|ukulele|bajo|piano|simplificada|ver\.? ?\d+)\b/gi, ' ')
      .replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').replace(/^[\s:,|-]+|[\s:,|-]+$/g, '');
    const parts = t.split(/\s+[-–—|]\s+|\s*:\s+|,\s+|\s+by\s+/i).map(strip).filter(Boolean);
    const h = strip(d.h).replace(SITES, '').replace(/\b(acordes|chords?|tabs?|cifra|letra)\b/gi, ' ').replace(/\s+/g, ' ').replace(/^[\s:,-]+|[\s:,-]+$/g, '');
    let title = h && h.length <= 120 ? h : (parts[0] || '');
    let artist = strip(d.a).slice(0, 120);
    const low = title.toLowerCase();
    if (!artist) artist = parts.find(p => { const q = p.toLowerCase(); return q !== low && low.indexOf(q) < 0 && q.indexOf(low) < 0; }) || '';
    return { title: sentence(title) || 'Sin título', artist: sentence(artist), site };
  }

  /* ── adding songs ── */
  function addSong(o, quiet) {
    const s = {
      id: uid(), title: strip(o.title).slice(0, 160) || 'Sin título', artist: strip(o.artist).slice(0, 160), source: safeUrl(o.source),
      text: cleanText(o.text), t: Math.max(-11, Math.min(11, Math.round(+o.t || 0))), capo: Math.max(0, Math.min(12, Math.round(+o.capo || 0))),
      speed: null, added: Date.now(), opened: Date.now(),
    };
    if (!s.text) return null;
    const same = db.songs.find(x => x.title.toLowerCase() === s.title.toLowerCase() && x.artist.toLowerCase() === s.artist.toLowerCase() && x.text === s.text);
    if (same) return same;
    db.songs.push(s);
    if (!quiet) save();
    return s;
  }

  /* ── the library ── */
  let tab = 'songs';
  function keyLabel(s) { const k = C.keyOf(s.text, s.t); return k ? fmtName(k, s) : ''; }
  function renderLib() {
    $('#nSongs').textContent = db.songs.length; $('#nLists').textContent = db.lists.length;
    $('#libEmpty').hidden = db.songs.length > 0;
    $('#songList').hidden = tab !== 'songs'; $('#sortRow').hidden = tab !== 'songs' || !db.songs.length; $('#listPane').hidden = tab !== 'lists';
    document.querySelectorAll('.tb-tab').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'songs') renderSongs(); else renderLists();
  }
  function songItem(s, extra) {
    const li = el('li'); li.dataset.id = s.id;
    if (cur && cur.id === s.id) li.classList.add('on');
    const tx = el('div', 'tx'); tx.append(el('div', 't', s.title), el('div', 'a', s.artist || hostOf(s.source) || ''));
    li.append(tx);
    const k = keyLabel(s); if (k) li.append(el('span', 'k', k));
    if (extra) li.append(extra);
    return li;
  }
  function renderSongs() {
    const q = strip($('#search').value).toLowerCase();
    const fold = x => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const qf = fold(q);
    let list = db.songs.filter(s => !qf || fold(s.title + ' ' + s.artist + ' ' + s.text).indexOf(qf) >= 0);
    const cmp = { recent: (a, b) => (b.opened || 0) - (a.opened || 0), title: (a, b) => a.title.localeCompare(b.title, 'es'), artist: (a, b) => (a.artist || '~').localeCompare(b.artist || '~', 'es') || a.title.localeCompare(b.title, 'es') }[P.sort] || ((a, b) => 0);
    list = list.slice().sort(cmp);
    const ul = $('#songList'); ul.textContent = '';
    list.forEach(s => { const li = songItem(s); li.addEventListener('click', () => openSong(s.id, null)); ul.append(li); });
    if (q && !list.length) ul.append(el('li', 'tb-dim', 'Nada con «' + q + '».'));
  }
  function renderLists() {
    const ul = $('#listList'); ul.textContent = '';
    if (!db.lists.length) { ul.append(el('li', 'tb-dim', 'Armá listas para un show o un ensayo: abrí una canción y tocá «＋ Lista».')); return; }
    db.lists.forEach(l => {
      const head = el('div', 'tb-listhead');
      head.append(el('b', '', '▤ ' + l.name));
      const mk = (txt, title, fn) => { const b = el('button', 'tb-mini', txt); b.title = title; b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b; };
      head.append(
        mk('▶', 'Abrir la primera canción de la lista', () => { const first = l.ids.find(byId); if (first) openSong(first, l.id); }),
        mk('↗', 'Compartir la lista entera', () => shareMenu(l.ids.map(byId).filter(Boolean), l.name)),
        mk('✎', 'Cambiar el nombre', () => { const n = prompt('Nombre de la lista', l.name); if (n && strip(n)) { l.name = strip(n).slice(0, 60); save(); renderLib(); } }),
        mk('🗑', 'Borrar la lista (las canciones quedan)', () => { if (confirm('¿Borrar la lista «' + l.name + '»? Las canciones quedan en la biblioteca.')) { db.lists = db.lists.filter(x => x !== l); save(); renderLib(); } }));
      ul.append(head);
      l.ids = l.ids.filter(byId);
      l.ids.forEach((id, i) => {
        const s = byId(id);
        const ops = el('span', 'ops');
        const b = (txt, title, fn) => { const x = el('button', '', txt); x.title = title; x.addEventListener('click', e => { e.stopPropagation(); fn(); save(); renderLib(); }); ops.append(x); };
        b('↑', 'Subir', () => { if (i > 0) { l.ids.splice(i, 1); l.ids.splice(i - 1, 0, id); } });
        b('↓', 'Bajar', () => { if (i < l.ids.length - 1) { l.ids.splice(i, 1); l.ids.splice(i + 1, 0, id); } });
        b('×', 'Sacar de la lista', () => { l.ids.splice(i, 1); });
        const li = songItem(s, ops);
        li.querySelector('.t').textContent = (i + 1) + '. ' + s.title;
        li.addEventListener('click', () => openSong(id, l.id));
        ul.append(li);
      });
    });
  }

  /* ── the song ── */
  let cur = null, ctx = null;
  function openSong(id, listId) {
    const s = byId(id); if (!s) return;
    stopScroll();
    cur = s; ctx = listId ? listById(listId) || null : null;
    s.opened = Date.now(); save();
    document.body.classList.add('reading');
    $('#welcome').hidden = true; $('#song').hidden = false;
    renderSong();
    $('#sheetWrap').scrollTop = 0;
    renderLib();
  }
  function closeSong() {
    stopScroll(); exitStage();
    document.body.classList.remove('reading');
  }

  /** How a chord of the text is shown: moved by the key change minus the capo, in the chosen notation. */
  function fmtName(name, s) {
    const n = (s || cur).t - (s || cur).capo;
    let out = C.transpose(name, ((n % 12) + 12) % 12 === 0 ? 0 : n);
    if (P.notation === 'as') return out;
    const p = C.parse(out); if (!p) return out;
    const latin = P.notation === 'lat';
    if (p.latin === latin) return out;
    const minor = /^(m(?!aj)|min|-)/.test(p.suf);
    return C.noteName(p.root, latin, p.flat, minor) + p.suf + (p.bass === null ? '' : '/' + C.noteName(p.bass, latin, p.flat));
  }

  /** A chord line as segments, every chord on its column (longer names eat the spaces after them). */
  function chordSegments(line, fn) {
    const segs = []; let debt = 0;
    (line.match(/\s+|\S+/g) || []).forEach(p => {
      if (/^\s+$/.test(p)) {
        const keep = Math.max(1, p.length - debt);
        debt = Math.max(0, debt - (p.length - 1));
        segs.push({ s: ' '.repeat(keep) });
        return;
      }
      const m = /^([([]*)(.*?)([)\],.]*)$/.exec(p);
      const isC = !!C.parse(m[2]);
      const name = isC ? fn(m[2]) : m[2];
      if (m[1]) segs.push({ s: m[1] });
      segs.push(isC ? { s: name, ch: true } : { s: name });
      if (m[3]) segs.push({ s: m[3] });
      debt += (m[1] + name + m[3]).length - p.length;
      if (debt < 0) { segs.push({ s: ' '.repeat(-debt) }); debt = 0; }
    });
    return segs;
  }

  function renderSong() {
    const s = cur;
    $('#sTitle').textContent = s.title;
    $('#sArtist').textContent = s.artist;
    const src = $('#sSource'), u = safeUrl(s.source);
    if (u) { src.href = u; src.textContent = '↗ ' + hostOf(u); src.hidden = false; } else { src.removeAttribute('href'); src.textContent = ''; src.hidden = true; }
    const key = C.keyOf(s.text, s.t);
    let ki = '';
    if (key) {
      const sounding = P.notation === 'as' ? key : fmtName(key, { t: 0, capo: 0 });
      ki = s.capo ? 'Capo ' + s.capo + ' · suena en ' + sounding : 'Tono: ' + sounding;
    } else if (s.capo) ki = 'Capo ' + s.capo;
    $('#sKey').textContent = ki;
    $('#tVal').textContent = (s.t > 0 ? '+' : '') + s.t;
    $('#cVal').textContent = s.capo;
    $('#instr').value = P.instr; $('#notation').value = P.notation;
    const sp = s.speed || P.speed; $('#speed').value = sp; $('#speedVal').textContent = sp;
    applyFs();
    // context: prev / next inside the list
    const nav = $('#ctxNav');
    if (ctx) {
      const i = ctx.ids.indexOf(s.id);
      nav.hidden = false; $('#ctxPos').textContent = ctx.name + ' · ' + (i + 1) + '/' + ctx.ids.length;
    } else nav.hidden = true;
    renderSheet();
    renderDiagrams();
  }

  function renderSheet() {
    const pre = $('#sheet'); pre.textContent = '';
    const fn = n => fmtName(n);
    C.classify(cur.text).forEach(x => {
      const line = el('span', 'l ' + x.kind);
      if (x.kind === 'chords') {
        chordSegments(x.text, fn).forEach(g => {
          if (g.ch) { const c = el('span', 'ch', g.s); c.dataset.c = g.s; line.append(c); } else line.append(document.createTextNode(g.s));
        });
      } else line.textContent = x.text || ' ';
      pre.append(line);
    });
  }

  function svgShape(sh, n) {
    const G = 13, W = G * (n - 1), H = G * 5, ox = 12, oy = 14;
    let s = '<svg width="' + (W + 26) + '" height="' + (H + 20) + '" viewBox="0 0 ' + (W + 26) + ' ' + (H + 20) + '" aria-hidden="true">';
    for (let i = 0; i < n; i++) s += '<line class="str" x1="' + (ox + i * G) + '" y1="' + oy + '" x2="' + (ox + i * G) + '" y2="' + (oy + H) + '"/>';
    for (let f = 0; f <= 5; f++) s += '<line class="' + (f === 0 && sh.base === 1 ? 'nut' : 'fr') + '" x1="' + ox + '" y1="' + (oy + f * G) + '" x2="' + (ox + W) + '" y2="' + (oy + f * G) + '"/>';
    sh.frets.forEach((f, i) => {
      const x = ox + i * G;
      if (f < 0) s += '<text class="mu" x="' + (x - 3) + '" y="' + (oy - 4) + '">×</text>';
      else if (f === 0) s += '<circle class="op" cx="' + x + '" cy="' + (oy - 6) + '" r="3.2"/>';
      else s += '<circle class="dot" cx="' + x + '" cy="' + (oy + (f - sh.base + 0.5) * G) + '" r="4.6"/>';
    });
    if (sh.base > 1) s += '<text class="bf" x="' + (ox + W + 5) + '" y="' + (oy + G * 0.75) + '">' + sh.base + '</text>';
    return s + '</svg>';
  }
  /** A diagram card for a chord as shown (the shapes are worked out in English names). */
  function diagCard(shown) {
    const b = el('button', 'tb-dg'); b.type = 'button'; b.dataset.c = shown;
    b.append(el('b', '', shown));
    const p = C.parse(shown);
    const en = p ? C.noteName(p.root, false, p.flat) + p.suf + (p.bass === null ? '' : '/' + C.noteName(p.bass, false, p.flat)) : shown;
    const sh = P.instr === 'none' ? null : C.shape(en, P.instr);
    if (sh) { const w = el('span'); w.innerHTML = svgShape(sh, C.INSTR[P.instr].tuning.length); b.append(w.firstChild); }   // numbers only: no outside text in it
    else b.append(el('span', 'no', '—'));
    return b;
  }
  function renderDiagrams() {
    const box = $('#diag'); box.textContent = '';
    if (P.instr === 'none') return;
    const seen = {};
    C.chordsOf(cur.text, 0).forEach(c => { const sh = fmtName(c); if (!seen[sh]) { seen[sh] = true; box.append(diagCard(sh)); } });
  }

  // touching a chord in the text: its diagram pops next to it
  function popChord(name, x, y) {
    const pop = $('#pop'); pop.textContent = ''; pop.append(diagCard(name)); pop.hidden = false;
    const r = pop.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2)) + 'px';
    pop.style.top = (y + 14 + r.height > innerHeight ? y - r.height - 14 : y + 14) + 'px';
    const card = [...$('#diag').children].find(c => c.dataset.c === name);
    if (card) { card.classList.add('flash'); card.scrollIntoView({ block: 'nearest', inline: 'center' }); setTimeout(() => card.classList.remove('flash'), 900); }
  }
  $('#sheet').addEventListener('click', e => {
    const c = e.target.closest('.ch');
    if (c) { e.stopPropagation(); popChord(c.dataset.c, e.clientX, e.clientY); return; }
    if (document.body.classList.contains('stage')) togglePlay();
  });
  document.addEventListener('click', e => { if (!e.target.closest('.tb-pop') && !e.target.closest('.ch')) $('#pop').hidden = true; });
  $('#diag').addEventListener('click', e => { const b = e.target.closest('.tb-dg'); if (b) { const r = b.getBoundingClientRect(); popChord(b.dataset.c, r.left + r.width / 2, r.bottom); e.stopPropagation(); } });

  /* ── tools ── */
  const setT = d => { let t = cur.t + d; if (t > 6) t -= 12; if (t < -5) t += 12; cur.t = t; save(); renderSong(); hud('Tono ' + (cur.t > 0 ? '+' : '') + cur.t); renderLib(); };
  $('#tDown').addEventListener('click', () => setT(-1));
  $('#tUp').addEventListener('click', () => setT(1));
  const setCapo = d => { cur.capo = Math.max(0, Math.min(11, cur.capo + d)); save(); renderSong(); hud('Capo ' + cur.capo); };
  $('#cDown').addEventListener('click', () => setCapo(-1));
  $('#cUp').addEventListener('click', () => setCapo(1));
  // on a phone the size fits the longest line to the screen until you choose one (A− / A+); ↔ goes back to fitting
  const phone = () => matchMedia('(max-width: 820px), (pointer: coarse)').matches;   // phones and tablets: the size fits the screen
  function fitSize(cap) {
    const wrap = $('#sheetWrap'), cs = getComputedStyle(wrap);
    const avail = wrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4;
    const longest = Math.max(20, ...cur.text.split('\n').map(l => l.length));
    return Math.max(9, Math.min(cap || 28, Math.floor(avail / (longest * 0.6))));
  }
  const onStage = () => document.body.classList.contains('stage');
  function effFs() {
    if (onStage()) return typeof P.fsStage === 'number' ? P.fsStage : (cur ? Math.max(16, fitSize(34)) : 24);   // on stage: as big as the longest line allows
    if (phone() && !document.body.classList.contains('stage')) return P.fsPhone === 'auto' || P.fsPhone === undefined ? (cur ? fitSize() : 14) : P.fsPhone;
    return P.fs;
  }
  function applyFs() { document.documentElement.style.setProperty('--fs', effFs() + 'px'); }
  const setFs = v => {
    v = Math.max(9, Math.min(44, Math.round(v)));
    if (onStage()) P.fsStage = v; else if (phone()) P.fsPhone = v; else P.fs = v;
    save(); applyFs(); hud('Letra ' + v);
  };
  window.addEventListener('resize', () => { if (cur) applyFs(); });
  $('#fDown').addEventListener('click', () => setFs(effFs() - 1));
  $('#fUp').addEventListener('click', () => setFs(effFs() + 1));
  $('#fFit').addEventListener('click', () => {
    if (onStage()) { P.fsStage = 'auto'; save(); applyFs(); hud('Letra ajustada'); } else if (phone()) { P.fsPhone = 'auto'; save(); applyFs(); hud('Letra ajustada'); } else setFs(fitSize());
  });
  $('#moreBtn').addEventListener('click', () => document.body.classList.toggle('moretools'));
  $('#instr').addEventListener('change', e => { P.instr = e.target.value; save(); renderDiagrams(); });
  $('#notation').addEventListener('change', e => { P.notation = e.target.value; save(); renderSong(); renderLib(); });

  /* ── automatic scroll ── */
  let playing = false, last = 0, acc = 0, wake = null;
  const pxPerSec = () => (3 + (cur.speed || P.speed) * 0.85) * (effFs() / 16);
  function frame(ts) {
    if (!playing) return;
    const dt = Math.min(0.1, (ts - last) / 1000); last = ts;
    const wrap = $('#sheetWrap');
    acc += pxPerSec() * dt;
    const whole = Math.floor(acc);
    if (whole) { wrap.scrollTop += whole; acc -= whole; }
    if (wrap.scrollTop + wrap.clientHeight >= wrap.scrollHeight - 2) { stopScroll(); hud('Fin'); return; }
    requestAnimationFrame(frame);
  }
  function startScroll() {
    if (!cur || playing) return;
    playing = true; last = performance.now(); acc = 0;
    $('#playBtn').classList.add('on'); $('#playBtn').textContent = '❚❚';
    lockScreen(true);
    requestAnimationFrame(frame);
    hud('▶ ' + (cur.speed || P.speed));
  }
  function stopScroll() {
    if (!playing) return;
    playing = false; $('#playBtn').classList.remove('on'); $('#playBtn').textContent = '▶';
    if (!document.body.classList.contains('stage')) lockScreen(false);
  }
  const togglePlay = () => (playing ? (stopScroll(), hud('❚❚')) : startScroll());
  $('#playBtn').addEventListener('click', togglePlay);
  function setSpeed(v) {
    v = Math.max(1, Math.min(100, Math.round(v)));
    cur.speed = v; P.speed = v; save();
    $('#speed').value = v; $('#speedVal').textContent = v; hud('Velocidad ' + v);
  }
  $('#speed').addEventListener('input', e => setSpeed(+e.target.value));
  // the screen stays on while it scrolls or while on stage
  async function lockScreen(on) {
    try {
      if (on && !wake && navigator.wakeLock) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
      if (!on && wake) { await wake.release(); wake = null; }
    } catch (e) { /* not allowed here: fine */ }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (playing || document.body.classList.contains('stage'))) lockScreen(true); });

  let hudT = 0;
  function hud(msg) {
    const h = $('#hud');
    const where = ctx && cur ? '  ·  ' + (ctx.ids.indexOf(cur.id) + 1) + '/' + ctx.ids.length : '';
    h.textContent = msg + where; h.classList.add('show');
    clearTimeout(hudT); hudT = setTimeout(() => { if (!document.body.classList.contains('stage')) h.classList.remove('show'); }, 1400);
  }

  /* ── stage ── */
  const stageBar = el('div', 'tb-stagebar');
  [['✕', 'Salir del escenario (Esc)', () => exitStage()], ['◀', 'Canción anterior (←)', () => step(-1)], ['▶', 'Canción siguiente (→)', () => step(1)],
    ['−', 'Más lento (↓)', () => setSpeed((cur.speed || P.speed) - 5)], ['⏯', 'Arrancar / parar (Espacio)', () => togglePlay()], ['+', 'Más rápido (↑)', () => setSpeed((cur.speed || P.speed) + 5)],
    ['A−', 'Letra más chica', () => setFs(effFs() - 2)], ['A+', 'Letra más grande', () => setFs(effFs() + 2)]]
    .forEach(([t, title, fn]) => { const b = el('button', 'tb-mini', t); b.title = title; b.addEventListener('click', e => { e.stopPropagation(); fn(); }); stageBar.append(b); });
  $('#song').append(stageBar);
  function enterStage() {
    if (!cur) return;
    document.body.classList.add('stage');
    applyFs();
    try { if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}); } catch (e) { /* ok */ }
    lockScreen(true); hud('Escenario');
  }
  function exitStage() {
    if (!document.body.classList.contains('stage')) return;
    document.body.classList.remove('stage'); $('#hud').classList.remove('show'); applyFs();
    try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (e) { /* ok */ }
    if (!playing) lockScreen(false);
  }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('stage')) exitStage(); });
  $('#stageBtn').addEventListener('click', enterStage);
  function step(d) {
    const ids = ctx ? ctx.ids : null;
    if (!ids || !cur) { hud('Sin lista: armá una con «＋ Lista»'); return; }
    const i = ids.indexOf(cur.id), j = i + d;
    if (j < 0 || j >= ids.length) { hud(d > 0 ? 'Última de la lista' : 'Primera de la lista'); return; }
    const was = document.body.classList.contains('stage');
    openSong(ids[j], ctx.id);
    if (was) document.body.classList.add('stage');
    hud(cur.title);
  }
  $('#prevSong').addEventListener('click', () => step(-1));
  $('#nextSong').addEventListener('click', () => step(1));

  /* ── keys ── */
  document.addEventListener('keydown', e => {
    if (e.target.closest('input, textarea, select') || document.querySelector('.tb-modal:not([hidden])')) {
      if (e.key === 'Escape') closeModals();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!cur || $('#song').hidden) return;
    const wrap = $('#sheetWrap');
    switch (e.key) {
      case ' ': e.preventDefault(); togglePlay(); break;
      case 'ArrowUp': e.preventDefault(); setSpeed((cur.speed || P.speed) + 5); break;
      case 'ArrowDown': e.preventDefault(); setSpeed((cur.speed || P.speed) - 5); break;
      case 'ArrowRight': e.preventDefault(); step(1); break;
      case 'ArrowLeft': e.preventDefault(); step(-1); break;
      case 'PageDown': e.preventDefault(); wrap.scrollBy({ top: wrap.clientHeight * 0.85, behavior: 'smooth' }); break;
      case 'PageUp': e.preventDefault(); wrap.scrollBy({ top: -wrap.clientHeight * 0.85, behavior: 'smooth' }); break;
      case '+': setT(1); break;
      case '-': setT(-1); break;
      case 's': case 'S': document.body.classList.contains('stage') ? exitStage() : enterStage(); break;
      case 'Escape': exitStage(); $('#pop').hidden = true; break;
      default: return;
    }
  });

  /* ── editor ── */
  let editing = null;
  function openEditor(s) {
    editing = s || null;
    $('#edTitle').textContent = s ? 'Editar' : 'Nueva canción';
    $('#edName').value = s ? s.title : ''; $('#edArtist').value = s ? s.artist : '';
    $('#edSource').value = s ? s.source : ''; $('#edText').value = s ? s.text : '';
    $('#edDelete').hidden = !s;
    $('#editor').hidden = false;
    setTimeout(() => (s ? $('#edText') : $('#edName')).focus(), 30);
  }
  $('#newBtn').addEventListener('click', () => openEditor(null));
  $('#welcomeNew').addEventListener('click', () => openEditor(null));
  $('#editBtn').addEventListener('click', () => cur && openEditor(cur));
  $('#edCancel').addEventListener('click', () => { $('#editor').hidden = true; });
  $('#edSave').addEventListener('click', () => {
    const text = cleanText($('#edText').value);
    if (!text) { toast('Pegá el texto de la canción'); return; }
    let title = strip($('#edName').value), artist = strip($('#edArtist').value);
    if (!title) title = strip(text.split('\n').find(l => strip(l) && !C.isChordLine(l)) || '').slice(0, 60) || 'Sin título';
    if (editing) {
      Object.assign(editing, { title: title.slice(0, 160), artist: artist.slice(0, 160), source: safeUrl($('#edSource').value), text });
      save(); $('#editor').hidden = true; renderSong(); renderLib();
    } else {
      const s = addSong({ title, artist, source: $('#edSource').value, text });
      $('#editor').hidden = true; if (s) openSong(s.id, null);
    }
  });
  $('#edDelete').addEventListener('click', () => {
    if (!editing || !confirm('¿Borrar «' + editing.title + '»?')) return;
    const id = editing.id;
    db.songs = db.songs.filter(s => s.id !== id);
    db.lists.forEach(l => { l.ids = l.ids.filter(x => x !== id); });
    save(); $('#editor').hidden = true;
    cur = null; ctx = null; $('#song').hidden = true; $('#welcome').hidden = false; closeSong(); renderLib();
  });

  /* ── menus: add to a list, share ── */
  function menu(title, build) {
    $('#menuTitle').textContent = title;
    const body = $('#menuBody'); body.textContent = '';
    build(body);
    $('#menu').hidden = false;
  }
  function option(parent, label, sub, fn) {
    const b = el('button', 'tb-btn'); b.type = 'button';
    b.append(document.createTextNode(label)); if (sub) b.append(el('small', '', sub));
    b.addEventListener('click', fn); parent.append(b); return b;
  }
  $('#addListBtn').addEventListener('click', () => {
    if (!cur) return;
    menu('Agregar «' + cur.title + '» a…', body => {
      const box = el('div', 'tb-opts'); body.append(box);
      db.lists.forEach(l => option(box, '▤ ' + l.name, l.ids.indexOf(cur.id) >= 0 ? 'ya está en esta lista' : l.ids.length + ' canciones', () => {
        if (l.ids.indexOf(cur.id) < 0) l.ids.push(cur.id);
        ctx = l; save(); closeModals(); renderSong(); renderLib(); toast('En «' + l.name + '»');
      }));
      option(box, '＋ Lista nueva…', 'por ejemplo, el show del sábado', () => {
        const n = prompt('Nombre de la lista', 'Show ' + new Date().toLocaleDateString('es-AR'));
        if (!n || !strip(n)) return;
        const l = { id: uid(), name: strip(n).slice(0, 60), ids: [cur.id] };
        db.lists.push(l); ctx = l; save(); closeModals(); renderSong(); renderLib(); toast('Lista «' + l.name + '» creada');
      });
    });
  });
  $('#newList').addEventListener('click', () => {
    const n = prompt('Nombre de la lista', 'Show ' + new Date().toLocaleDateString('es-AR'));
    if (!n || !strip(n)) return;
    db.lists.push({ id: uid(), name: strip(n).slice(0, 60), ids: [] }); save(); renderLib();
    toast('Ahora abrí canciones y tocá «＋ Lista» para sumarlas');
  });

  // a song or a list → link (the text travels compressed inside the link, nothing is stored anywhere) or .txt
  const b64u = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64u = s => { const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
  async function pack(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    if (window.CompressionStream) {
      const st = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      return 'z' + b64u(new Uint8Array(await new Response(st).arrayBuffer()));
    }
    return 'u' + b64u(bytes);
  }
  async function unpack(s) {
    let bytes = unb64u(s.slice(1));
    if (s[0] === 'z') { const st = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')); bytes = new Uint8Array(await new Response(st).arrayBuffer()); }
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  const slim = s => ({ title: s.title, artist: s.artist, source: s.source, text: s.text, t: s.t, capo: s.capo });
  function toFile(songs, listName) {
    let out = listName ? '# Lista: ' + listName + '\n' : '';
    out += songs.map(s => ['# TABRUS', '# Título: ' + s.title, '# Artista: ' + (s.artist || ''), '# Fuente: ' + (s.source || ''), '# Tono: ' + (s.t || 0), '# Capo: ' + (s.capo || 0), '', s.text].join('\n')).join('\n\n# ---\n');
    return out + '\n';
  }
  function shareMenu(songs, listName) {
    if (!songs.length) { toast('La lista está vacía'); return; }
    const what = listName ? 'la lista «' + listName + '» (' + songs.length + ')' : '«' + songs[0].title + '»';
    const name = listName ? fileName('Lista - ' + listName) : fileName((songs[0].artist ? songs[0].artist + ' - ' : '') + songs[0].title);
    menu('Compartir ' + what, body => {
      const box = el('div', 'tb-opts'); body.append(box);
      option(box, '🔗 Link', 'la canción viaja adentro del link: tu amigo lo abre y le queda en su TABRUS', async () => {
        const url = location.origin + '/lab/tabrus/#s=' + await pack({ v: 1, list: listName || '', songs: songs.map(slim) });
        if (url.length > 60000) toast('El link es muy largo para algunos chats: mejor mandá el archivo', 6000);
        if (navigator.share) { try { await navigator.share({ title: 'TABRUS · ' + (listName || songs[0].title), url }); closeModals(); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
        try { await navigator.clipboard.writeText(url); toast('Link copiado: pegalo en el chat'); } catch (e) { prompt('Copiá el link:', url); }
        closeModals();
      });
      option(box, '📄 Archivo .txt', 'se abre en TABRUS con ⤒ Abrir, o en cualquier editor de texto', async () => {
        const blob = new Blob([toFile(songs, listName)], { type: 'text/plain' });
        const file = new File([blob], name, { type: 'text/plain' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); closeModals(); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
        download(blob, name); closeModals();
      });
      option(box, '📋 Copiar el texto', 'solo la cifra, para pegarla donde quieras', async () => {
        const txt = songs.map(s => s.title + (s.artist ? ' — ' + s.artist : '') + '\n\n' + s.text).join('\n\n\n');
        try { await navigator.clipboard.writeText(txt); toast('Texto copiado'); } catch (e) { toast('No se pudo copiar'); }
        closeModals();
      });
    });
  }
  $('#shareBtn').addEventListener('click', () => cur && shareMenu([cur], ''));

  /* ── coming in: files, shared links, the bookmarklet, Android's Share ── */
  function parseFile(text, fname) {
    text = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    let listName = '';
    const lm = /^# Lista: (.*)\n/.exec(text);
    if (lm) { listName = strip(lm[1]); text = text.slice(lm[0].length); }
    let lists = null;
    const bm = /^# Listas: (.*)\n/m.exec(text);
    if (bm) { try { lists = JSON.parse(bm[1]); } catch (e) { lists = null; } text = text.replace(bm[0], ''); }
    const blocks = text.split(/\n# ---\n/);
    const songs = blocks.map(b => {
      const meta = {}; const lines = b.split('\n'); let i = 0;
      while (i < lines.length && /^# /.test(lines[i])) { const m = /^# ([^:]+):\s?(.*)$/.exec(lines[i]); if (m) meta[m[1].trim().toLowerCase()] = m[2]; i++; }
      const body = lines.slice(i).join('\n');
      if (i === 0) {   // a plain .txt: «Artista - Título.txt» or the first line
        const base = strip(String(fname || '').replace(/\.txt$/i, ''));
        const parts = base.split(/\s+-\s+/);
        return { title: parts.length > 1 ? parts.slice(1).join(' - ') : base, artist: parts.length > 1 ? parts[0] : '', text: body };
      }
      return { title: meta['título'] || meta.titulo || '', artist: meta.artista || '', source: meta.fuente || '', t: meta.tono, capo: meta.capo, text: body };
    }).filter(s => strip(s.text));
    return { songs, listName, lists };
  }
  function importSongs(songs, listName, lists) {
    const added = songs.map(s => addSong(s, true)).filter(Boolean);
    if (listName && added.length) {
      const ids = added.map(s => s.id);
      if (!db.lists.some(l => l.name === listName.slice(0, 60) && l.ids.join() === ids.join())) db.lists.push({ id: uid(), name: listName.slice(0, 60), ids });
    }
    if (Array.isArray(lists)) lists.forEach(l => {
      if (!l || !l.name || !Array.isArray(l.songs)) return;
      const ids = l.songs.map(k => (db.songs.find(s => (s.title + '|' + s.artist).toLowerCase() === String(k).toLowerCase()) || {}).id).filter(Boolean);
      if (ids.length && !db.lists.some(x => x.name === l.name)) db.lists.push({ id: uid(), name: String(l.name).slice(0, 60), ids });
    });
    save(); renderLib();
    return added;
  }
  async function readFiles(files) {
    let all = [];
    for (const f of files) {
      if (f.size > 3e6) { toast('«' + f.name + '» es muy grande'); continue; }
      const r = parseFile(await f.text(), f.name);
      const added = importSongs(r.songs, r.listName, r.lists);
      all = all.concat(added);
    }
    if (all.length) { toast(all.length === 1 ? '«' + all[0].title + '» agregada' : all.length + ' canciones agregadas'); openSong(all[0].id, null); }
    else toast('No encontré canciones en esos archivos');
  }
  $('#openBtn').addEventListener('click', () => $('#fileIn').click());
  $('#fileIn').addEventListener('change', e => { readFiles([...e.target.files]); e.target.value = ''; });
  let dragN = 0;
  document.addEventListener('dragenter', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { dragN++; $('#drop').hidden = false; } });
  document.addEventListener('dragleave', () => { dragN = Math.max(0, dragN - 1); if (!dragN) $('#drop').hidden = true; });
  document.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', e => {
    dragN = 0; $('#drop').hidden = true;
    const files = [...((e.dataTransfer && e.dataTransfer.files) || [])].filter(f => /\.txt$/i.test(f.name) || /^text\//.test(f.type));
    if (files.length) { e.preventDefault(); readFiles(files); }
  });

  async function fromHash() {
    const h = location.hash;
    if (h.startsWith('#import=')) {
      history.replaceState(null, '', location.pathname);
      let d = null;
      try { d = JSON.parse(decodeURIComponent(h.slice(8))); } catch (e) { d = null; }
      if (!d || !d.x) { toast('No llegó ninguna tablatura'); return; }
      const m = guessMeta(d);
      const s = addSong({ title: m.title, artist: m.artist, source: d.u, text: d.x });
      if (!s) { toast('La página no tenía texto para traer'); return; }
      openSong(s.id, null);
      toast('Traída de ' + (m.site || 'la página') + '. Si el título o el artista quedaron mal: ✎', 5000);
      return;
    }
    if (h.startsWith('#s=')) {
      history.replaceState(null, '', location.pathname);
      try {
        const o = await unpack(h.slice(3));
        const added = importSongs((o.songs || []).slice(0, 300), o.list || '', null);
        if (added.length) { openSong(added[0].id, o.list ? (db.lists.find(l => l.name === String(o.list).slice(0, 60) && l.ids[0] === added[0].id) || {}).id : null); toast(added.length === 1 ? 'Te compartieron «' + added[0].title + '»: ya está en tu biblioteca' : 'Te compartieron ' + added.length + ' canciones' + (o.list ? ' (lista «' + o.list + '»)' : ''), 5000); }
      } catch (e) { toast('El link está cortado o dañado: pedí que te lo manden de nuevo (o el archivo)', 6000); }
    }
  }
  async function fromShare() {
    if (!/[?&]shared=1/.test(location.search)) return;
    history.replaceState(null, '', location.pathname);
    let d = null;
    try { const c = await caches.open('pudrus-share'); const r = await c.match('/__shared-text'); if (r) { d = await r.json(); await c.delete('/__shared-text'); } } catch (e) { d = null; }
    if (!d) { toast('No llegó nada compartido'); return; }
    const text = cleanText(d.text || '');
    const onlyLink = !text || (text.split('\n').length < 3 && /^https?:\/\/\S+$/.test(strip(text)));
    if (onlyLink) {
      openEditor(null);
      $('#edSource').value = safeUrl(d.url || strip(text));
      $('#edName').value = strip(d.title || '');
      toast('Llegó solo el link: TABRUS no puede bajar la página. Seleccioná el texto de la tablatura y compartí eso, o pegalo acá.', 8000);
      return;
    }
    if (/^﻿?# (TABRUS|Lista:|Listas:)/.test(d.text || '')) {   // a .txt made by TABRUS (a friend's song or list)
      const r = parseFile(d.text, (d.title || '') + '.txt');
      const added = importSongs(r.songs, r.listName, r.lists);
      if (added.length) { openSong(added[0].id, null); toast(added.length === 1 ? '«' + added[0].title + '» agregada' : added.length + ' canciones agregadas'); }
      return;
    }
    const m = guessMeta({ t: d.title || '', h: '', a: '', u: d.url || '' });
    const s = addSong({ title: d.title ? m.title : '', artist: m.artist, source: d.url, text });
    if (s) { openSong(s.id, null); toast('Agregada. Si el título quedó mal: ✎', 4000); }
  }

  /* ── the bookmarklet: runs on the page you are reading, takes the tab text and opens it here ── */
  function grab(O) {
    var best = '', bs = 0, sel = String(window.getSelection ? window.getSelection() : '');
    function tx(e) { return e.innerText || e.textContent || ''; }
    if (sel.replace(/\s/g, '').length > 40) best = sel;
    else {
      var els = document.querySelectorAll('pre, code, [class*="tab"], [class*="cifra"], [class*="chord"], [class*="letra"], [id*="letra"], [id*="tab"], [class*="song"]');
      for (var i = 0; i < els.length; i++) {
        var e = els[i];
        if (e.closest && e.closest('nav, header, footer, aside, script, style')) continue;
        var t = tx(e), n = t.split('\n').length;
        if (t.length < 60 || t.length > 120000 || n < 4) continue;
        var mono = /mono|courier|consol/i.test(getComputedStyle(e).fontFamily || '');
        var sc = t.length * (e.tagName === 'PRE' ? 2 : mono ? 1.6 : 0.5);
        if (sc > bs) { bs = sc; best = t; }
      }
    }
    if (!best) { alert('TABRUS: no encontré la tablatura en esta página.\nSeleccioná el texto (todo o una parte) y tocá el botón de nuevo.'); return; }
    var h = document.querySelector('h1'), a = document.querySelector('[itemprop="byArtist"], .artist, [class*="artist"] a, [class*="artista"] a, h2 a');
    var d = { t: document.title, h: h ? tx(h).trim().slice(0, 200) : '', a: a ? tx(a).trim().slice(0, 120) : '', u: location.href, x: best.slice(0, 120000) };
    var url = O + '/lab/tabrus/#import=' + encodeURIComponent(JSON.stringify(d));
    var w = window.open(url, '_blank');
    if (!w) location.href = url;
  }
  const bookmarklet = 'javascript:' + encodeURIComponent('(' + grab.toString() + ')(' + JSON.stringify(location.origin) + ');void 0');
  $('#bookmarklet').href = bookmarklet;
  $('#bookmarklet').addEventListener('click', e => { e.preventDefault(); toast('Arrastralo a la barra de marcadores (no hace falta tocarlo acá)'); });
  $('#copyBm').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(bookmarklet); toast('Código copiado: pegalo como dirección de un marcador nuevo'); }
    catch (e) { prompt('Copiá este código:', bookmarklet); }
  });

  /* ── help, backup, theme ── */
  function closeModals() { document.querySelectorAll('.tb-modal').forEach(m => { m.hidden = true; }); }
  document.querySelectorAll('.tb-modal').forEach(m => m.addEventListener('click', e => { if (e.target === m) m.hidden = true; }));
  $('#helpBtn').addEventListener('click', () => { $('#help').hidden = false; });
  $('#emptyHelp').addEventListener('click', () => { $('#help').hidden = false; });
$('#welcomeHelp').addEventListener('click', () => { $('#help').hidden = false; });
  $('#helpClose').addEventListener('click', closeModals);
  $('#menuClose').addEventListener('click', closeModals);
  $('#backupBtn').addEventListener('click', () => {
    if (!db.songs.length) { toast('Todavía no hay canciones'); return; }
    const lists = db.lists.map(l => ({ name: l.name, songs: l.ids.map(byId).filter(Boolean).map(s => s.title + '|' + s.artist) }));
    const txt = '# Listas: ' + JSON.stringify(lists) + '\n' + toFile(db.songs, '');
    download(new Blob([txt], { type: 'text/plain' }), 'TABRUS-biblioteca-' + new Date().toISOString().slice(0, 10) + '.txt');
  });
  const themeLabel = () => { $('#themeBtn').textContent = document.documentElement.getAttribute('data-theme') === 'light' ? '◐ Tema oscuro' : '◐ Tema claro'; };
  $('#themeBtn').addEventListener('click', () => { if (window.pudrusTheme) window.pudrusTheme.toggle(); });
  document.addEventListener('pudrus:theme', themeLabel); themeLabel();

  /* ── library chrome ── */
  document.querySelectorAll('.tb-tab').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; renderLib(); }));
  $('#search').addEventListener('input', () => { tab = 'songs'; renderLib(); });
  $('#sortSel').value = P.sort;
  $('#sortSel').addEventListener('change', e => { P.sort = e.target.value; save(); renderLib(); });
  $('#backBtn').addEventListener('click', closeSong);
  window.addEventListener('storage', e => { if (e.key === LS) location.reload(); });

  renderLib();
  fromHash().then(fromShare);
  window.addEventListener('hashchange', fromHash);
  window.__tabrus = { db, guessMeta, parseFile, pack, unpack, grab, openSong, get cur() { return cur; } };
})();
