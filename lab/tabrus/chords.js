/* TABRUS · chord theory: recognise chord names (C#m7, Sol7, Bb/D…), transpose them, tell chord lines from lyrics and
   tablature, and find a playable shape on a fretted instrument (guitar, ukulele) for the diagrams. No DOM here. */
(() => {
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const NICE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];   // how guitarists usually write them
  const NICE_MIN = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];   // minors: G#m is more usual than Abm
  const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const LAT = ['Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'Sib', 'Si'];
  const LAT_FLAT = ['Do', 'Reb', 'Re', 'Mib', 'Mi', 'Fa', 'Solb', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
  const BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, Do: 0, Re: 2, Mi: 4, Fa: 5, Sol: 7, La: 9, Si: 11 };

  // root, accidental, the rest (quality and extensions), optional bass after «/»
  const SUF = '((?:maj|min|dim|aug|sus|add|m|M|º|°|ø|Δ|\\+|-|[0-9]|#|b|\\(|\\))*)';
  const RE_EN = new RegExp('^([A-G])([#b♯♭]?)' + SUF + '(?:/([A-G])([#b♯♭]?))?$');
  const RE_LAT = new RegExp('^(Do|Re|Mi|Fa|Sol|La|Si)([#b♯♭]?)' + SUF + '(?:/(Do|Re|Mi|Fa|Sol|La|Si)([#b♯♭]?))?$');
  const acc = a => (a === '#' || a === '♯' ? 1 : a === 'b' || a === '♭' ? -1 : 0);

  /** A chord name → { root 0–11, suf, bass 0–11 | null, latin, flat } or null. */
  function parse(name) {
    const s = String(name).trim();
    let m = RE_EN.exec(s), latin = false;
    if (!m) { m = RE_LAT.exec(s); latin = !!m; }
    if (!m) return null;
    const suf = m[3] || '';
    if (/\d{3}|[()][^()]*[()][^()]*[()]/.test(suf)) return null;   // «A123», a pile of brackets: not a chord
    if (/^[)]/.test(suf) || /[(]$/.test(suf)) return null;
    const root = (BASE[m[1]] + acc(m[2]) + 12) % 12;
    const bass = m[4] ? (BASE[m[4]] + acc(m[5]) + 12) % 12 : null;
    return { root, suf, bass, latin, flat: m[2] === 'b' || m[2] === '♭' || m[5] === 'b' };
  }

  function noteName(pc, latin, flat, minor) {
    return (latin ? (flat ? LAT_FLAT : LAT) : (flat ? FLAT : minor ? NICE_MIN : NICE))[((pc % 12) + 12) % 12];
  }

  /** The chord name moved by n semitones, in the same notation (latin / english) it was written in. */
  function transpose(name, n) {
    const c = parse(name);
    if (!c || !n) return name;
    const flat = c.flat && n % 12 !== 0 ? c.flat : false;
    return noteName(c.root + n, c.latin, flat, /^(m(?!aj)|min|-)/.test(c.suf)) + c.suf + (c.bass === null ? '' : '/' + noteName(c.bass + n, c.latin, flat));
  }

  /** The intervals (semitones above the root) a chord suffix asks for. */
  function intervals(suf) {
    const s = suf.replace(/[()]/g, '');
    let third = 4, fifth = 7;
    const ext = [];
    if (/^(m(?!aj)|min|-)/.test(s)) third = 3;
    if (/dim|º|°/.test(s)) { third = 3; fifth = 6; if (/7/.test(s)) ext.push(9); }
    if (/ø|m7b5/.test(s)) { third = 3; fifth = 6; ext.push(10); }
    if (/aug|\+|#5/.test(s)) fifth = 8;
    if (/b5/.test(s) && !/m7b5/.test(s)) fifth = 6;
    if (/sus2/.test(s)) third = 2; else if (/sus/.test(s)) third = 5;
    if (/^5$/.test(s)) third = null;
    const dimLike = /dim|º|°|ø|m7b5/.test(s);
    if (!dimLike) {
      if (/(maj|M|Δ|7M)/.test(s.replace(/^m(?!aj)/, ''))) ext.push(11);
      else if (/7|9|11|13/.test(s) && !/add/.test(s)) ext.push(10);
      if (/6/.test(s) && !/b6/.test(s)) ext.push(9);
      if (/9|add9|add2/.test(s)) ext.push(/b9/.test(s) ? 1 : /#9/.test(s) ? 3 : 2);
      if (/11/.test(s) && third !== 5) ext.push(5);
      if (/13/.test(s)) ext.push(9);
    }
    const out = [0];
    if (third !== null) out.push(third);
    out.push(fifth);
    ext.forEach(e => { if (out.indexOf(e) < 0) out.push(e); });
    return out;
  }

  /* ── telling the lines apart ── */
  const isTabLine = l => /^\s*[A-Ga-g]?[#b]?\s*[|:]?[-0-9hpbrsx/\\~()|*.^v\s]{6,}\|?\s*$/.test(l) && (l.match(/-/g) || []).length >= 6;
  const EXTRA = /^(\|+|:?\|\|?:?|x\d+|\(x\d+\)|%|\/|-+|\.\.\.?|N\.?C\.?|\*)$/i;   // bars, repeats, «x2»

  /** True when a line holds only chords (and bar marks), so it gets transposed and its chords linked. */
  function isChordLine(l) {
    const toks = l.trim().split(/\s+/).filter(Boolean);
    if (!toks.length) return false;
    let chords = 0;
    // «Intro: Am F C G», «Riff: …»: a label before the chords is fine
    if (toks.length > 1 && /^[A-Za-zÁÉÍÓÚáéíóúñÑ.-]{2,}\d?:$/.test(toks[0]) && !parse(toks[0].slice(0, -1))) toks.shift();
    for (const t of toks) {
      const c = t.replace(/^[([]+|[)\],.]+$/g, '');
      if (parse(c)) chords++;
      else if (!EXTRA.test(t)) return false;
    }
    if (!chords) return false;
    // a lone «A», «E», «La», «Si» or «Mi» with no other chord could be a word: only if the line is indented
    if (chords === 1 && toks.length === 1 && /^(A|E|La|Si|Mi|Re|Sol)$/.test(toks[0]) && !/^\s{2,}/.test(l)) return false;
    return true;
  }

  /** A chord line moved by n semitones keeping every chord on its column (longer names eat the spaces after them). */
  function transposeLine(l, n) {
    if (!n) return l;
    let out = '', debt = 0;
    const parts = l.match(/\s+|\S+/g) || [];
    parts.forEach(p => {
      if (/^\s+$/.test(p)) {
        const keep = Math.max(1, p.length - debt);
        debt = Math.max(0, debt - (p.length - 1));
        out += ' '.repeat(keep);
        return;
      }
      const m = /^([([]*)(.*?)([)\],.]*)$/.exec(p);
      const t = parse(m[2]) ? transpose(m[2], n) : m[2];
      const w = m[1] + t + m[3];
      debt += w.length - p.length;
      if (debt < 0) { out += w + ' '.repeat(-debt); debt = 0; } else out += w;
    });
    return out;
  }

  /** Every line with its kind: 'chords' | 'tab' | 'text' | 'blank' | 'section' («[Estribillo]», «Intro:»). */
  function classify(text) {
    return String(text).replace(/\r\n?/g, '\n').split('\n').map(l => {
      const t = l.trim();
      if (!t) return { kind: 'blank', text: l };
      if (isTabLine(l)) return { kind: 'tab', text: l };
      if (isChordLine(l)) return { kind: 'chords', text: l };
      if (/^\[[^\]]{1,30}\]$/.test(t) || /^(intro|estrofa|verso|estribillo|coro|puente|solo|final|outro|pre-?coro|interludio|riff|chorus|verse|bridge|instrumental)\b.{0,20}:?$/i.test(t)) return { kind: 'section', text: l };
      return { kind: 'text', text: l };
    });
  }

  /** The chords of a text in order of appearance, without repeats (already moved by n). */
  function chordsOf(text, n) {
    const seen = {}, out = [];
    classify(text).forEach(x => {
      if (x.kind !== 'chords') return;
      x.text.trim().split(/\s+/).forEach(t => {
        const c = t.replace(/^[([]+|[)\],.]+$/g, '');
        if (!parse(c)) return;
        const name = transpose(c, n);
        if (!seen[name]) { seen[name] = true; out.push(name); }
      });
    });
    return out;
  }

  /** The most likely key: the first chord of the song (good enough for «Tono: …»). */
  function keyOf(text, n) {
    const cs = chordsOf(text, n);
    return cs.length ? cs[0].replace(/\/.*$/, '') : '';
  }

  /* ── shapes ── */
  const INSTR = {
    guitar: { name: 'Guitarra', tuning: [40, 45, 50, 55, 59, 64], bassRoot: true },
    ukulele: { name: 'Ukelele', tuning: [67, 60, 64, 69], bassRoot: false },
  };
  // well-known open guitar shapes (low E → high E; -1 = muted): the search finds good ones, these are the classics
  const OPEN = {
    'C': [-1, 3, 2, 0, 1, 0], 'D': [-1, -1, 0, 2, 3, 2], 'E': [0, 2, 2, 1, 0, 0], 'G': [3, 2, 0, 0, 0, 3], 'A': [-1, 0, 2, 2, 2, 0],
    'Am': [-1, 0, 2, 2, 1, 0], 'Em': [0, 2, 2, 0, 0, 0], 'Dm': [-1, -1, 0, 2, 3, 1], 'F': [1, 3, 3, 2, 1, 1], 'Fm': [1, 3, 3, 1, 1, 1],
    'E7': [0, 2, 0, 1, 0, 0], 'A7': [-1, 0, 2, 0, 2, 0], 'D7': [-1, -1, 0, 2, 1, 2], 'G7': [3, 2, 0, 0, 0, 1], 'C7': [-1, 3, 2, 3, 1, 0],
    'B7': [-1, 2, 1, 2, 0, 2], 'Am7': [-1, 0, 2, 0, 1, 0], 'Em7': [0, 2, 0, 0, 0, 0], 'Dm7': [-1, -1, 0, 2, 1, 1],
    'Cmaj7': [-1, 3, 2, 0, 0, 0], 'Fmaj7': [-1, -1, 3, 2, 1, 0], 'Dsus4': [-1, -1, 0, 2, 3, 3], 'Asus4': [-1, 0, 2, 2, 3, 0],
    'Dsus2': [-1, -1, 0, 2, 3, 0], 'Cadd9': [-1, 3, 2, 0, 3, 0], 'G6': [3, 2, 0, 0, 0, 0], 'Asus2': [-1, 0, 2, 2, 0, 0], 'Bm': [-1, 2, 4, 4, 3, 2], 'F#m': [2, 4, 4, 2, 2, 2],
  };
  const cache = {};

  /** A playable shape: { frets: [...], base } (frets absolute, -1 muted) or null. */
  function shape(name, instr) {
    const I = INSTR[instr];
    const c = parse(name);
    if (!I || !c) return null;
    const key = instr + '|' + c.root + '|' + c.suf + '|' + c.bass;
    if (key in cache) return cache[key];
    if (instr === 'guitar' && c.bass === null) {
      const en = NICE[c.root] + c.suf, alt = SHARP[c.root] + c.suf;
      const o = OPEN[en] || OPEN[alt] || OPEN[NICE[c.root] + c.suf.replace(/^min/, 'm')];
      if (o) return (cache[key] = { frets: o.slice(), base: baseOf(o) });
    }
    const pcs = intervals(c.suf).map(i => (c.root + i) % 12);
    const need = pcs.slice(0, Math.min(pcs.length, 4));
    const bassPc = c.bass === null ? c.root : c.bass;
    if (c.bass !== null && pcs.indexOf(c.bass) < 0) pcs.push(c.bass);
    const n = I.tuning.length;
    let best = null, bestScore = -1e9;
    for (let start = 0; start <= 9; start++) {
      const opts = I.tuning.map(open => {
        const o = [-1];
        for (let f = start === 0 ? 0 : start; f <= start + 3; f++) if (pcs.indexOf((open + f) % 12) >= 0) o.push(f);
        if (start > 0 && pcs.indexOf(open % 12) >= 0) o.push(0);
        return o;
      });
      const cur = new Array(n);
      const walk = i => {
        if (i === n) {
          const s = score(cur, I, pcs, need, bassPc, start);
          if (s > bestScore) { bestScore = s; best = cur.slice(); }
          return;
        }
        for (const f of opts[i]) { cur[i] = f; walk(i + 1); }
      };
      walk(0);
    }
    return (cache[key] = best ? { frets: best, base: baseOf(best) } : null);
  }

  function baseOf(fr) {
    const pos = fr.filter(f => f > 0);
    const mx = Math.max(0, ...pos), mn = pos.length ? Math.min(...pos) : 1;
    return mx <= 4 ? 1 : mn;
  }

  function score(fr, I, pcs, need, bassPc, start) {
    const played = [];
    fr.forEach((f, i) => { if (f >= 0) played.push({ i, f, pc: (I.tuning[i] + f) % 12, midi: I.tuning[i] + f }); });
    if (played.length < Math.min(3, I.tuning.length)) return -1e9;
    // muted strings only on the bass side (a muted string in the middle can't be strummed)
    const first = fr.findIndex(f => f >= 0);
    if (!I.bassRoot && first > 0) return -1e9;   // ukulele: every string rings
    for (let i = first; i < fr.length; i++) if (fr[i] < 0) return -1e9;
    const have = {}; played.forEach(p => { have[p.pc] = true; });
    if (need.some(pc => !have[pc])) return -1e9;
    const fretted = played.filter(p => p.f > 0), frets = fretted.map(p => p.f);
    const lo = frets.length ? Math.min(...frets) : 0, hi = frets.length ? Math.max(...frets) : 0;
    if (hi - lo > 3) return -1e9;
    // an open string inside a barre (two or more strings at the lowest fret, from 3 up) sits under the finger: it can't ring
    let inside = 0;
    if (lo >= 1) {
      const a = fr.indexOf(lo), b = fr.lastIndexOf(lo);
      if (b > a) for (let i = a + 1; i < b; i++) if (fr[i] === 0) { if (lo >= 3) return -1e9; inside++; }   // low down it can be fingered note by note: just less likely
    }
    // fingers: the lowest fret can be a barre; everything else one finger each
    const atLo = fretted.filter(p => p.f === lo).length;
    const fingers = fretted.length - (atLo > 1 ? atLo - 1 : 0);
    if (fingers > 4) return -1e9;
    let s = 0;
    s += pcs.filter(pc => have[pc]).length * 4 - inside * 4;
    s += played.length * 2.5;
    const low = played.reduce((a, b) => (b.midi < a.midi ? b : a));
    if (I.bassRoot) s += low.pc === bassPc ? 6 : -8;
    s -= lo * (I.bassRoot ? 0.9 : 1.6) + (hi - lo) * 1.5 + fingers * 0.7;
    const lowest = fr.findIndex(f => f >= 0);
    if (I.bassRoot && lo > 0 && fr[lowest] === lo && fr[fr.length - 1] === lo && atLo >= 2) s += 2;   // a full barre: the classic movable shapes
    if (lo >= 5 && played.some(p => p.f === 0)) s -= (lo - 4) * 1.5;   // open strings with a hand far up the neck: awkward
    s += played.filter(p => p.f === 0).length * (start === 0 ? 0.8 : 0.2);
    return s;
  }

  window.TabChords = { parse, transpose, intervals, isChordLine, isTabLine, transposeLine, classify, chordsOf, keyOf, shape, noteName, INSTR };
})();
