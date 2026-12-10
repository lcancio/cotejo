/*
 * Cotejo — motor de verificación de originalidad (sin dependencias).
 * Corre igual en el navegador y en Node (para pruebas).
 *
 * Copyright (C) 2026 Luis Miguel Cancio Cordero.
 * Licencia AGPL-3.0: puedes usarlo, estudiarlo y mejorarlo, pero toda copia o
 * versión modificada (también si se ofrece como servicio web) debe mantener este
 * aviso de autoría y publicar su código con la misma licencia.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Cotejo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '0.2.2';
  const AUTHOR = 'Luis Miguel Cancio Cordero';

  // ---------- Palabras vacías (sin tildes, porque normalizamos) ----------
  const W = {
    es: 'a al algo algunas algunos ante antes asi aun como con contra cual cuales cuando de del desde donde dos e el ella ellas ellos en entre era eran es esa esas ese eso esos esta estan estas este esto estos fue fueron ha han hasta hay la las le les lo los mas me mi mismo misma muy ni no nos o otra otras otro otros para pero por porque puede pueden que quien se sea segun ser si sin sobre son su sus tambien tanto te tiene tienen u un una uno unos unas y ya cada dicho dicha mediante',
    en: 'the of and to in a an is are was were be been being that for it its as with by on not this these those or from at which but have has had they their there one all would will if can when who so no into than also other such may we our us',
    pt: 'a ao aos as com como da das de do dos e ela elas ele eles em entre era essa esse esta este eu foi foram ha isso isto ja lhe mais mas me mesmo muito na nas nao no nos o os ou para pela pelas pelo pelos por qual quando que se sem ser seu sua suas seus so tambem te tem um uma umas uns voce sao estao pode podem sobre ate apos',
    fr: 'a au aux avec ce ces cette dans de des du elle en est et il ils je la le les leur mais me meme ne nous on ou par pas pour qu que qui sa se ses son sont sur un une vous ete etre fait plus comme aussi'
  };
  const STOP = new Set(Object.values(W).join(' ').split(' '));
  const MARK = {
    es: 'el los las del por una con para es y se lo como pero su segun tambien',
    en: 'the of and to is in that for with are was this',
    pt: 'o os do da dos das em um uma nao sao com ao e pelo pela tambem',
    fr: 'le les des du et est une dans pour qui pas sur au aux'
  };
  const MARKS = Object.fromEntries(Object.entries(MARK).map(([k, v]) => [k, new Set(v.split(' '))]));

  // ---------- Limpieza y detección de alteraciones ----------
  const INVISIBLE = /[​-‏⁠-⁤﻿᠎‪-‮⁦-⁩]/g;
  const SOFT_HYPHEN = /­/g;
  const ODD_SPACE = /[ -   　]/g;
  const CONF = {
    'а': 'a', 'в': 'b', 'е': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't', 'у': 'y', 'х': 'x',
    'і': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'ӏ': 'l', 'ԛ': 'q', 'ԝ': 'w',
    'А': 'A', 'В': 'B', 'Е': 'E', 'К': 'K', 'М': 'M', 'Н': 'H', 'О': 'O', 'Р': 'P', 'С': 'C', 'Т': 'T', 'У': 'Y', 'Х': 'X', 'І': 'I', 'Ј': 'J', 'Ѕ': 'S',
    'ο': 'o', 'α': 'a', 'ι': 'i', 'ν': 'v', 'ρ': 'p', 'τ': 't', 'κ': 'k', 'υ': 'u', 'ε': 'e',
    'Α': 'A', 'Β': 'B', 'Ε': 'E', 'Ζ': 'Z', 'Η': 'H', 'Ι': 'I', 'Κ': 'K', 'Μ': 'M', 'Ν': 'N', 'Ο': 'O', 'Ρ': 'P', 'Τ': 'T', 'Υ': 'Y', 'Χ': 'X'
  };
  const LATIN = /[A-Za-zÀ-ɏ]/;
  const FOREIGN = /[Ͱ-ϿЀ-ӿԀ-ԯ]/;

  /** Limpia el texto y cuenta las alteraciones típicas para engañar a los verificadores. */
  function cleanText(raw) {
    raw = String(raw || '');
    const invisible = (raw.match(INVISIBLE) || []).length;
    const softHyphens = (raw.match(SOFT_HYPHEN) || []).length;
    const oddSpaces = (raw.match(ODD_SPACE) || []).length;
    const invisibleInWords = (raw.match(/[\p{L}][​-‍⁠﻿­]+(?=[\p{L}])/gu) || []).length;
    let text = raw.replace(INVISIBLE, '').replace(SOFT_HYPHEN, '').replace(ODD_SPACE, ' ');
    const homoglyphWords = [];
    text = text.replace(/[\p{L}\p{M}]+/gu, (w) => {
      if (LATIN.test(w) && FOREIGN.test(w)) {
        homoglyphWords.push(w);
        return w.replace(/[Ͱ-ԯ]/g, (c) => CONF[c] || c);
      }
      return w;
    });
    return {
      text,
      integrity: { invisible, invisibleInWords, softHyphens, oddSpaces, homoglyphWords: homoglyphWords.length, homoglyphSamples: homoglyphWords.slice(0, 8) }
    };
  }

  // ---------- Tokenización ----------
  function norm(w) {
    return w.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’\-]/g, '');
  }
  function stem(n) {
    if (n.length > 4 && n.endsWith('s')) n = n.slice(0, -1);
    return n.length > 6 ? n.slice(0, 6) : n;
  }
  function tokenize(text) {
    const out = [];
    const re = /[\p{L}\p{N}][\p{L}\p{N}\p{M}'’\-]*/gu;
    let m;
    while ((m = re.exec(text))) {
      const n = norm(m[0]);
      if (!n) continue;
      out.push({ n, s: m.index, e: m.index + m[0].length, w: m[0], stop: STOP.has(n) });
    }
    return out;
  }
  function sentences(text) {
    const out = [];
    const re = /[^.!?…\n]+(?:[.!?…]+["'”»’)\]]*)?/g;
    let m;
    while ((m = re.exec(text))) if (m[0].trim()) out.push({ s: m.index, e: m.index + m[0].length, t: m[0] });
    return out;
  }
  function detectLang(text) {
    const c = { es: 0, en: 0, pt: 0, fr: 0 };
    for (const t of tokenize(String(text).slice(0, 20000))) for (const k in MARKS) if (MARKS[k].has(t.n)) c[k]++;
    return Object.entries(c).sort((a, b) => b[1] - a[1])[0][0];
  }

  // ---------- Citas: textuales, en bloque y referencias en el texto ----------
  const BIBLIO = /^[ \t]*(?:\d+\.?\s*)?(referencias(?: bibliogr[aá]ficas)?|bibliograf[ií]a|references|bibliography|obras citadas|fuentes consultadas|webgraf[ií]a|literatura citada|refer[eê]ncias(?: bibliogr[aá]ficas)?|r[ée]f[ée]rences(?: bibliographiques)?)[ \t]*:?[ \t]*$/gim;
  const CITE = /\([^()]{0,160}?\b(?:1[89]\d{2}|20\d{2}|s\.\s?f\.|n\.\s?d\.)[a-z]?\b[^()]{0,80}\)|\[\d+(?:\s*[,–-]\s*\d+)*\]/i;

  function findBiblioStart(text) {
    let m, last = -1;
    BIBLIO.lastIndex = 0;
    while ((m = BIBLIO.exec(text))) if (m.index > text.length * 0.3) last = m.index;
    return last;
  }
  function exclusionRanges(text, o) {
    const ranges = [];
    let quotes = 0;
    const biblio = o.excludeBiblio ? findBiblioStart(text) : -1;
    if (biblio >= 0) ranges.push([biblio, text.length]);
    if (o.excludeQuotes) {
      const re = /“[^”]{1,1500}”|«[^»]{1,1500}»|„[^“”]{1,1500}[“”]|"[^"\n]{1,1500}"/g;
      let m;
      while ((m = re.exec(text))) { ranges.push([m.index, m.index + m[0].length]); quotes++; }
      for (const r of o.blockQuotes || []) { ranges.push(r); quotes++; }
    }
    return { ranges, biblio, quotes };
  }
  const inRanges = (p, rs) => rs.some(([a, b]) => p >= a && p < b);

  function prepare(text, o) {
    const words = tokenize(text);
    const ex = exclusionRanges(text, o);
    for (const w of words) w.ex = inRanges(w.s, ex.ranges);
    return { words, ex };
  }

  // ---------- Frases de búsqueda (lo único que sale del equipo) ----------
  /** Devuelve todas las oraciones aptas para buscar, con dos ventanas de 7 palabras cada una. */
  function candidates(text, opts) {
    const o = Object.assign({ excludeQuotes: true, excludeBiblio: true, win: 7 }, opts);
    const { ex } = prepare(text, o);
    const out = [];
    for (const s of sentences(text)) {
      if (inRanges(s.s, ex.ranges)) continue;
      // se quitan paréntesis (citas, siglas) para que la frase sea natural
      const clean = s.t.replace(/\([^()]*\)|\[[^\]]*\]/g, (m) => ' '.repeat(m.length));
      const toks = tokenize(clean).filter((t) => !/\d/.test(t.w));
      if (toks.length < 10 || toks.filter((t) => !t.stop).length < 5) continue;
      const score = (i) => { let c = 0; for (let k = i; k < i + o.win; k++) if (!toks[k].stop) c++; return c; };
      let best = 0;
      for (let i = 0; i + o.win <= toks.length; i++) if (score(i) > score(best)) best = i;
      let second = -1;
      for (let i = 0; i + o.win <= toks.length; i++) if (Math.abs(i - best) >= o.win && (second < 0 || score(i) > score(second))) second = i;
      const ph = (i) => (i < 0 ? null : toks.slice(i, i + o.win).map((t) => t.w).join(' '));
      out.push({
        idx: out.length, start: s.s, end: s.e, phrase: ph(best), phrase2: ph(second),
        ps: s.s + toks[best].s, pe: s.s + toks[best + o.win - 1].e,
        keywords: toks.filter((t) => !t.stop && t.n.length > 2).slice(0, 10).map((t) => t.w).join(' ')
      });
    }
    return out;
  }
  /** Elige n candidatas repartidas a lo largo del documento. */
  function spread(list, n) {
    if (list.length <= n) return list.slice();
    const out = [];
    const step = list.length / n;
    for (let i = 0; i < n; i++) out.push(list[Math.floor(i * step)]);
    return out;
  }
  /** Compatibilidad con la v0.1 */
  function selectQueries(text, n, opts) { return spread(candidates(text, opts), n); }

  // ---------- Índice de fuentes ----------
  function contentCount(g) { let c = 0; for (const w of g) if (!w.stop) c++; return c; }
  function indexSource(src, k) {
    const words = tokenize(src.text || '');
    const pos = new Map();
    for (let i = 0; i + k <= words.length; i++) {
      const g = words.slice(i, i + k);
      if (contentCount(g) < 2) continue;
      const key = g.map((w) => w.n).join(' ');
      if (!pos.has(key)) pos.set(key, i);
    }
    const sents = sentences(src.text || '').map((s) => ({ s: s.s, e: s.e, set: new Set(tokenize(s.t).filter((t) => !t.stop).map((t) => stem(t.n))) }));
    return { words, pos, sents };
  }

  // ---------- Análisis principal ----------
  function analyze(text, sources, opts) {
    const o = Object.assign({ k: 5, minRun: 8, excludeQuotes: true, excludeBiblio: true, paraphrase: true, blockQuotes: [] }, opts);
    sources = sources || [];
    const { words, ex } = prepare(text, o);
    const active = words.filter((w) => !w.ex);
    const N = active.length, K = o.k;
    const idx = sources.map((s) => indexSource(s, K));
    const shMap = new Map();
    idx.forEach((si, j) => { for (const h of si.pos.keys()) { const a = shMap.get(h); if (a) a.push(j); else shMap.set(h, [j]); } });

    // 1) coincidencias exactas por n-gramas
    const hits = new Array(N).fill(null), keys = new Array(N);
    const count = new Array(sources.length).fill(0);
    for (let i = 0; i + K <= N; i++) {
      const g = active.slice(i, i + K);
      if (contentCount(g) < 2) continue;
      keys[i] = g.map((w) => w.n).join(' ');
      const a = shMap.get(keys[i]);
      if (a) { hits[i] = a; for (const j of a) count[j]++; }
    }
    const rankPos = [];
    count.map((c, j) => [c, j]).sort((x, y) => y[0] - x[0]).forEach(([, j], r) => { rankPos[j] = r; });
    const owner = new Array(N).fill(-1), kind = new Array(N).fill('');
    for (let i = 0; i < N; i++) {
      if (!hits[i]) continue;
      const best = hits[i].reduce((b, j) => (rankPos[j] < rankPos[b] ? j : b));
      for (let t = i; t < i + K && t < N; t++) if (owner[t] === -1) { owner[t] = best; kind[t] = 'exact'; }
    }
    for (let i = 0; i < N;) {
      if (owner[i] === -1) { i++; continue; }
      let j = i;
      while (j < N && owner[j] !== -1) j++;
      const content = active.slice(i, j).filter((w) => !w.stop);
      const proper = content.filter((w) => /^\p{Lu}/u.test(w.w) || /^[\p{Lu}\d]{2,}$/u.test(w.w)).length;
      // tramos cortos (frases hechas) o formados casi solo por nombres propios (instituciones, lugares)
      if (j - i < o.minRun || (j - i < 20 && content.length && proper / content.length >= 0.6)) for (let t = i; t < j; t++) { owner[t] = -1; kind[t] = ''; }
      i = j;
    }
    // 1b) tramos confirmados en el texto completo de un artículo (sin el texto a mano)
    sources.forEach((s, j) => {
      for (const [a, b] of s.fixed || []) for (let i = 0; i < N; i++) if (active[i].s >= a && active[i].e <= b && owner[i] === -1) { owner[i] = j; kind[i] = 'fulltext'; }
    });

    const srcWords = new Array(sources.length).fill(0);
    let matched = 0;
    const segs = [];
    for (let i = 0; i < N; i++) {
      if (owner[i] === -1) continue;
      matched++; srcWords[owner[i]]++;
      const last = segs[segs.length - 1];
      if (last && last.src === owner[i] && last.kind === kind[i] && last.endIdx === i - 1) { last.end = active[i].e; last.endIdx = i; }
      else segs.push({ start: active[i].s, end: active[i].e, src: owner[i], kind: kind[i], startIdx: i, endIdx: i });
    }
    // ubicar cada tramo en la fuente (para la comparación lado a lado)
    for (const sg of segs) {
      const si = idx[sg.src];
      let p0 = -1, pL = -1;
      for (let i = sg.startIdx; i <= sg.endIdx; i++) {
        if (!keys[i]) continue;
        const p = si.pos.get(keys[i]);
        if (p == null) continue;
        if (p0 < 0) p0 = p;
        pL = p;
      }
      if (p0 >= 0) { sg.srcStart = si.words[p0].s; sg.srcEnd = si.words[Math.min(si.words.length - 1, pL + K - 1)].e; }
    }
    // ¿el tramo tiene cita cerca? (autor-año o numérica)
    const sents = sentences(text);
    const sentAt = (p) => sents.find((s) => p >= s.s && p < s.e) || { s: p, e: p };
    let cited = 0;
    for (const sg of segs) {
      const a = sentAt(sg.start).s, b = Math.min(text.length, Math.max(sentAt(Math.max(sg.start, sg.end - 1)).e, sg.end) + 160);
      sg.cited = CITE.test(text.slice(a, b));
      if (sg.cited) cited += sg.endIdx - sg.startIdx + 1;
    }

    // 2) posible paráfrasis
    const paras = [];
    if (o.paraphrase && sources.length) {
      const inv = new Map();
      idx.forEach((si, j) => si.sents.forEach((st, k2) => {
        for (const x of st.set) { const key = j + ':' + k2; const a = inv.get(x); if (a) a.push(key); else inv.set(x, [key]); }
      }));
      const ownerAt = new Map(active.map((w, i) => [w.s, owner[i]]));
      const exAt = new Set(words.filter((w) => w.ex).map((w) => w.s));
      for (const s of sents) {
        if (inRanges(s.s, ex.ranges)) continue;
        const toks = tokenize(s.t);
        if (!toks.length || toks.filter((t) => exAt.has(s.s + t.s)).length / toks.length > 0.3) continue;
        const A = new Set(toks.filter((t) => !t.stop).map((t) => stem(t.n)));
        if (A.size < 8) continue;
        const already = toks.filter((t) => (ownerAt.get(s.s + t.s) ?? -1) !== -1).length;
        if (already / toks.length > 0.4) continue;
        const tally = new Map();
        for (const x of A) for (const key of inv.get(x) || []) tally.set(key, (tally.get(key) || 0) + 1);
        let best = null;
        for (const [key, c] of tally) {
          const [j, k2] = key.split(':').map(Number);
          const B = idx[j].sents[k2];
          if (B.set.size > A.size * 3) continue;
          const score = c / A.size;
          if (score >= 0.7 && c >= 6 && (!best || score > best.score)) best = { src: j, score, srcStart: B.s, srcEnd: B.e };
        }
        if (best) paras.push({ start: s.s, end: s.e, src: best.src, score: Math.round(best.score * 100), srcStart: best.srcStart, srcEnd: best.srcEnd, cited: CITE.test(s.t) });
      }
    }

    // 3) resultado con fuentes numeradas
    const used = sources.map((s, j) => ({ j, words: srcWords[j], paras: paras.filter((p) => p.src === j).length }))
      .filter((u) => u.words > 0 || u.paras > 0)
      .sort((a, b) => b.words - a.words || b.paras - a.paras);
    const num = new Map(used.map((u, i) => [u.j, i + 1]));
    const pct = (x) => (N ? Math.round((x / N) * 1000) / 10 : 0);
    // mapa por oraciones para el "ADN" del documento
    const map = sents.map((s) => ({ s: s.s, e: s.e, src: 0, kind: inRanges(s.s, ex.ranges) ? 'excluded' : 'original' }));
    const markMap = (a, b, src, k) => {
      let lo = 0, hi = map.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (map[m].e <= a) lo = m + 1; else hi = m; }
      for (let i = lo; i < map.length && map[i].s < b; i++) if (map[i].e > a && map[i].kind !== 'excluded' && (map[i].src === 0 || k !== 'paraphrase')) { map[i].src = src; map[i].kind = k; }
    };
    for (const p of paras) markMap(p.start, p.end, num.get(p.src), 'paraphrase');
    for (const sg of segs) markMap(sg.start, sg.end, num.get(sg.src), sg.cited ? 'cited' : 'uncited');
    return {
      version: VERSION,
      totalWords: N,
      excludedWords: words.length - N,
      matchedWords: matched,
      citedWords: cited,
      uncitedWords: matched - cited,
      similarity: pct(matched),
      uncitedSimilarity: pct(matched - cited),
      paraphraseCount: paras.length,
      exclusions: { quotes: ex.quotes, biblio: ex.biblio >= 0 },
      sources: used.map((u) => Object.assign({ n: num.get(u.j), words: u.words, pct: pct(u.words), paraphrases: u.paras },
        pick(sources[u.j], ['id', 'title', 'url', 'type', 'year', 'meta']))),
      segments: segs.map((s) => ({ start: s.start, end: s.end, src: num.get(s.src), kind: s.kind, cited: s.cited, srcStart: s.srcStart, srcEnd: s.srcEnd })),
      paraphrases: paras.map((p) => ({ start: p.start, end: p.end, src: num.get(p.src), score: p.score, srcStart: p.srcStart, srcEnd: p.srcEnd, cited: p.cited })),
      map
    };
  }
  function pick(o, keys) { const r = {}; for (const k of keys) if (o && o[k] != null) r[k] = o[k]; return r; }

  /** Modo grupo: compara cada trabajo con todos los demás. */
  function compareGroup(docs, opts) {
    const o = Object.assign({ paraphrase: false }, opts);
    return docs.map((d, i) => {
      const others = docs.map((x, j) => ({ id: String(j), title: x.name, text: x.text })).filter((_, j) => j !== i);
      const r = analyze(d.text, others, o);
      return { i, name: d.name, words: r.totalWords, similarity: r.similarity, with: r.sources.map((s) => ({ j: +s.id, pct: s.pct })) };
    });
  }

  // ---------- Referencias bibliográficas ----------
  const DOI_RE = /10\.\d{4,9}\/[^\s"<>]+/i;
  function extractReferences(text) {
    const start = findBiblioStart(text);
    if (start < 0) return [];
    const lines = text.slice(start).split(/\n+/).slice(1).map((l) => l.trim()).filter(Boolean);
    const refs = [];
    const hasYear = /\((?:1[89]|20)\d{2}[a-z]?[^)]*\)|\(s\.\s?f\.\)|\b(?:1[89]|20)\d{2}\b/;
    for (const l of lines) {
      if (/^(anexos?|ap[eé]ndices?|annex|appendix)\b/i.test(l)) break;
      const startsNew = /^[\p{Lu}][\p{L}'’\-]+,\s/u.test(l) || /^[\p{Lu}]{2,}/u.test(l) || /^\[?\d+[\].]\s/.test(l);
      if (refs.length && !startsNew && !hasYear.test(l)) refs[refs.length - 1] += ' ' + l;
      else if (l.length >= 25) refs.push(l);
    }
    return refs.filter((r) => hasYear.test(r) || DOI_RE.test(r)).map((r) => {
      const d = r.match(DOI_RE);
      const t = r.match(/\((?:\d{4}[a-z]?|s\.\s?f\.)[^)]*\)\.?\s*(.+?)(?:[.?!](?:\s|$)|$)/);
      return { raw: r, doi: d ? d[0].replace(/[.,;)\]]+$/, '') : null, title: t ? t[1].trim() : null };
    });
  }
  function titleSim(a, b) {
    const A = new Set(tokenize(a || '').filter((t) => !t.stop).map((t) => stem(t.n)));
    const B = new Set(tokenize(b || '').filter((t) => !t.stop).map((t) => stem(t.n)));
    if (!A.size || !B.size) return 0;
    let c = 0; for (const x of A) if (B.has(x)) c++;
    return (2 * c) / (A.size + B.size);
  }

  // ---------- Cita APA 7 ----------
  const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'van', 'von', 'da', 'das', 'do', 'dos', 'di', 'le', 'du', 'y']);
  function apaName(a) {
    let family, given;
    if (a && typeof a === 'object') { family = a.family || a.name || ''; given = a.given || ''; }
    else {
      const p = String(a || '').trim().split(/\s+/);
      if (String(a).includes(',')) { [family, given] = String(a).split(',').map((x) => x.trim()); }
      else {
        let k = p.length - 1;
        while (k > 1 && PARTICLES.has(p[k - 1].toLowerCase())) k--;
        family = p.slice(k).join(' '); given = p.slice(0, k).join(' ');
      }
    }
    const ini = String(given || '').split(/[\s-]+/).filter(Boolean).map((g) => g[0].toUpperCase() + '.').join(' ');
    return ini ? `${family}, ${ini}` : family;
  }
  /** Devuelve {text, html} con la referencia en formato APA 7. */
  function formatAPA(m, lang) {
    const L = { es: ['s.f.', 'En', 'y'], en: ['n.d.', 'In', '&'], pt: ['s.d.', 'In', '&'], fr: ['s.d.', 'Dans', '&'] }[lang || 'es'] || ['s.f.', 'En', '&'];
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const year = m.year || L[0];
    const link = m.doi ? 'https://doi.org/' + String(m.doi).replace(/^https?:\/\/(dx\.)?doi\.org\//, '') : m.url || '';
    if (m.type === 'wikipedia') {
      const t = `${m.title}. (${year}). ${L[1]} Wikipedia. ${link}`;
      return { text: t, html: `${esc(m.title)}. (${esc(year)}). ${L[1]} <i>Wikipedia</i>. ${esc(link)}` };
    }
    const names = (m.authors || []).map(apaName).filter(Boolean);
    let au = '';
    if (names.length === 1) au = names[0];
    else if (names.length === 2) au = `${names[0]}, & ${names[1]}`;
    else if (names.length > 2 && names.length <= 20) au = names.slice(0, -1).join(', ') + ', & ' + names[names.length - 1];
    else if (names.length > 20) au = names.slice(0, 19).join(', ') + ', . . . ' + names[names.length - 1];
    const title = String(m.title || '').replace(/\.$/, '');
    let src = m.container || '';
    let srcHtml = src ? `<i>${esc(src)}</i>` : '';
    if (src && m.volume) { src += `, ${m.volume}`; srcHtml = `<i>${esc(m.container)}, ${esc(m.volume)}</i>`; }
    if (src && m.issue) { src += `(${m.issue})`; srcHtml += `(${esc(m.issue)})`; }
    if (src && m.pages) { src += `, ${m.pages}`; srcHtml += `, ${esc(m.pages)}`; }
    const head = au ? `${au} (${year}). ${title}.` : `${title}. (${year}).`;
    const headHtml = au ? `${esc(au)} (${esc(year)}). ${esc(title)}.` : `${esc(title)}. (${esc(year)}).`;
    return {
      text: [head, src ? src + '.' : '', link].filter(Boolean).join(' '),
      html: [headHtml, srcHtml ? srcHtml + '.' : '', esc(link)].filter(Boolean).join(' ')
    };
  }

  // ---------- Word (.docx) ----------
  function decodeXml(s) {
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
  }
  const isHiddenProps = (rp) => /<w:vanish\/>|<w:vanish w:val="(?:1|true|on)"\/>/.test(rp) ? 'vanish'
    : /<w:color w:val="(?:FFFFFF|ffffff)"/.test(rp) ? 'white'
      : ((rp.match(/<w:sz w:val="(\d+)"/) || [])[1] || 99) <= 4 ? 'tiny' : '';

  /**
   * Recibe las partes XML de un .docx ({document, styles, footnotes, endnotes}) y devuelve
   * el texto visible, el texto escondido y los rangos de citas en bloque.
   */
  function parseDocx(parts) {
    if (typeof parts === 'string') parts = { document: parts };
    const hidden = { vanish: 0, white: 0, tiny: 0, samples: [] };
    const hiddenStyles = new Map(), quoteStyles = new Set();
    const sre = /<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g;
    let sm;
    while ((sm = sre.exec(parts.styles || ''))) {
      const id = (sm[1].match(/w:styleId="([^"]+)"/) || [])[1];
      if (!id) continue;
      const name = (sm[2].match(/<w:name w:val="([^"]+)"/) || [])[1] || '';
      const h = isHiddenProps((sm[2].match(/<w:rPr>([\s\S]*?)<\/w:rPr>/) || [, ''])[1]);
      if (h) hiddenStyles.set(id, h);
      if (/quote|cita|citação|citation/i.test(id + ' ' + name)) quoteStyles.add(id);
    }
    const boxes = [];
    const strip = (xml) => String(xml || '')
      .replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '')
      .replace(/<w:txbxContent>([\s\S]*?)<\/w:txbxContent>/g, (_, inner) => { boxes.push(inner); return ''; });
    const out = [];
    const blockQuotes = [];
    let len = 0;
    const emit = (line, isQuote) => {
      if (isQuote && tokenize(line).length >= 40) blockQuotes.push([len, len + line.length]);
      out.push(line); len += line.length + 1;
    };
    function paragraphs(xml) {
      const pRe = /<w:p[ >][\s\S]*?<\/w:p>/g;
      let p;
      while ((p = pRe.exec(xml))) {
        const pPr = (p[0].match(/<w:pPr>([\s\S]*?)<\/w:pPr>/) || [, ''])[1];
        const indTag = (pPr.match(/<w:ind\b[^>]*\/?>/) || [''])[0];
        const left = +((indTag.match(/w:(?:left|start)="(\d+)"/) || [])[1] || 0);
        const hanging = +((indTag.match(/w:hanging="(\d+)"/) || [])[1] || 0);
        // sangría francesa (referencias bibliográficas) no es una cita en bloque
        const ind = hanging >= 360 ? 0 : left;
        const pStyle = (pPr.match(/<w:pStyle w:val="([^"]+)"/) || [])[1];
        let line = '';
        const rRe = /<w:r[ >][\s\S]*?<\/w:r>/g;
        let r;
        while ((r = rRe.exec(p[0]))) {
          const rp = (r[0].match(/<w:rPr>([\s\S]*?)<\/w:rPr>/) || [, ''])[1];
          let txt = '';
          r[0].replace(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>|<w:noBreakHyphen\/>/g, (m, t) => {
            txt += t != null ? decodeXml(t) : m.startsWith('<w:tab') ? '\t' : m.startsWith('<w:noBreak') ? '-' : '\n';
            return '';
          });
          if (!txt) continue;
          const rStyle = (rp.match(/<w:rStyle w:val="([^"]+)"/) || [])[1];
          const h = isHiddenProps(rp) || hiddenStyles.get(rStyle) || hiddenStyles.get(pStyle) || '';
          if (h) {
            const n = txt.trim().length;
            hidden[h] += n;
            if (n && hidden.samples.length < 6) hidden.samples.push(txt.trim().slice(0, 120));
            line += ' ';
            continue;
          }
          line += txt;
        }
        emit(line, ind >= 567 || quoteStyles.has(pStyle));
      }
    }
    paragraphs(strip(parts.document));
    let notes = 0;
    for (const part of [parts.footnotes, parts.endnotes]) {
      const nre = /<w:(?:footnote|endnote)\b([^>]*)>([\s\S]*?)<\/w:(?:footnote|endnote)>/g;
      let n;
      while ((n = nre.exec(strip(part)))) {
        if (/w:type="(?:separator|continuationSeparator|continuationNotice)"/.test(n[1])) continue;
        notes++; paragraphs(n[2]);
      }
    }
    const nBoxes = boxes.length;
    for (const b of boxes) paragraphs(b);
    return { text: out.join('\n'), hidden, blockQuotes, parts: { notes, textboxes: nBoxes } };
  }
  const parseDocxXml = (xml) => parseDocx({ document: xml });

  // ---------- OpenAlex: reconstruir resumen ----------
  function abstractFromInverted(inv) {
    if (!inv) return '';
    const arr = [];
    for (const [w, ps] of Object.entries(inv)) for (const p of ps) arr[p] = w;
    return arr.filter(Boolean).join(' ');
  }

  // ---------- Huella SHA-256 ----------
  async function sha256Hex(data) {
    const buf = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    const h = await globalThis.crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  return {
    VERSION, AUTHOR, cleanText, tokenize, sentences, detectLang, candidates, spread, selectQueries, analyze, compareGroup,
    extractReferences, titleSim, formatAPA, parseDocx, parseDocxXml, abstractFromInverted, sha256Hex, findBiblioStart
  };
});
