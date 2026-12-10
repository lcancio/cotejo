/*
 * Cotejo — motor de verificación de originalidad (sin dependencias).
 * Corre igual en el navegador y en Node (para pruebas).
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
  const VERSION = '0.1.0';
  const AUTHOR = 'Luis Miguel Cancio Cordero';

  // ---------- Palabras vacías (sin tildes, porque normalizamos) ----------
  const ES = 'a al algo algunas algunos ante antes asi aun como con contra cual cuales cuando de del desde donde dos e el ella ellas ellos en entre era eran es esa esas ese eso esos esta estan estas este esto estos fue fueron ha han hasta hay la las le les lo los mas me mi mismo misma muy ni no nos o otra otras otro otros para pero por porque puede pueden que quien se sea segun ser si sin sobre son su sus tambien tanto te tiene tienen u un una uno unos unas y ya cada asi dicho dicha este mediante';
  const EN = 'the of and to in a an is are was were be been being that for it its as with by on not this these those or from at which but have has had they their there one all would will if can when who so no into than also other such may we our us';
  const STOP_ES = new Set(ES.split(' '));
  const STOP_EN = new Set(EN.split(' '));
  const STOP = new Set([...STOP_ES, ...STOP_EN]);

  // ---------- Limpieza y detección de alteraciones ----------
  const INVISIBLE = /[​-‏⁠-⁤﻿᠎‪-‮⁦-⁩]/g;
  const SOFT_HYPHEN = /­/g;
  const ODD_SPACE = /[ -   　]/g;
  // Letras cirílicas y griegas que se confunden con letras latinas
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
    // caracteres invisibles metidos dentro de palabras (letra + invisible + letra)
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
      integrity: {
        invisible, invisibleInWords, softHyphens, oddSpaces,
        homoglyphWords: homoglyphWords.length,
        homoglyphSamples: homoglyphWords.slice(0, 8)
      }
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
    let es = 0, en = 0;
    for (const t of tokenize(text.slice(0, 20000))) {
      if (STOP_ES.has(t.n) && !STOP_EN.has(t.n)) es++;
      else if (STOP_EN.has(t.n) && !STOP_ES.has(t.n)) en++;
    }
    return en > es ? 'en' : 'es';
  }

  // ---------- Exclusiones (citas textuales y bibliografía) ----------
  const BIBLIO = /^[ \t]*(?:\d+\.?\s*)?(referencias(?: bibliogr[aá]ficas)?|bibliograf[ií]a|references|bibliography|obras citadas|fuentes consultadas|webgraf[ií]a|literatura citada)[ \t]*:?[ \t]*$/gim;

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
      const re = /“[^”]{1,1200}”|«[^»]{1,1200}»|"[^"\n]{1,1200}"/g;
      let m;
      while ((m = re.exec(text))) { ranges.push([m.index, m.index + m[0].length]); quotes++; }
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

  // ---------- Selección de frases de búsqueda (lo único que sale del equipo) ----------
  function selectQueries(text, n, opts) {
    const o = Object.assign({ excludeQuotes: true, excludeBiblio: true }, opts);
    const { ex } = prepare(text, o);
    const cands = sentences(text)
      .filter((s) => !inRanges(s.s, ex.ranges))
      .map((s) => ({ s, toks: tokenize(s.t) }))
      .filter((c) => c.toks.length >= 10 && c.toks.filter((t) => !t.stop).length >= 6);
    if (!cands.length) return [];
    const picked = [];
    const step = Math.max(1, cands.length / n);
    for (let i = 0; i < cands.length && picked.length < n; i += step) picked.push(cands[Math.floor(i)]);
    return picked.map(({ s, toks }) => {
      const mid = Math.max(0, Math.floor(toks.length / 2) - 4);
      return {
        start: s.s,
        phrase: toks.slice(mid, mid + 8).map((t) => t.w).join(' '),
        keywords: toks.filter((t) => !t.stop && t.n.length > 2).slice(0, 12).map((t) => t.w).join(' ')
      };
    });
  }

  // ---------- Índice de fuentes ----------
  function contentCount(g) { let c = 0; for (const w of g) if (!w.stop) c++; return c; }

  function indexSource(src, k) {
    const words = tokenize(src.text || '');
    const shingles = new Set();
    for (let i = 0; i + k <= words.length; i++) {
      const g = words.slice(i, i + k);
      if (contentCount(g) >= 2) shingles.add(g.map((w) => w.n).join(' '));
    }
    const sents = sentences(src.text || '').map((s) => new Set(tokenize(s.t).filter((t) => !t.stop).map((t) => stem(t.n))));
    return { shingles, sents };
  }

  // ---------- Análisis principal ----------
  function analyze(text, sources, opts) {
    const o = Object.assign({ k: 5, minRun: 8, excludeQuotes: true, excludeBiblio: true, paraphrase: true }, opts);
    sources = sources || [];
    const { words, ex } = prepare(text, o);
    const active = words.filter((w) => !w.ex);
    const N = active.length, K = o.k;
    const idx = sources.map((s) => indexSource(s, K));
    const shMap = new Map();
    idx.forEach((si, j) => { for (const h of si.shingles) { const a = shMap.get(h); if (a) a.push(j); else shMap.set(h, [j]); } });

    // 1) coincidencias exactas por n-gramas
    const hits = new Array(N).fill(null);
    const count = new Array(sources.length).fill(0);
    for (let i = 0; i + K <= N; i++) {
      const g = active.slice(i, i + K);
      if (contentCount(g) < 2) continue;
      const a = shMap.get(g.map((w) => w.n).join(' '));
      if (a) { hits[i] = a; for (const j of a) count[j]++; }
    }
    const rankPos = [];
    count.map((c, j) => [c, j]).sort((x, y) => y[0] - x[0]).forEach(([, j], r) => { rankPos[j] = r; });
    const owner = new Array(N).fill(-1);
    for (let i = 0; i < N; i++) {
      if (!hits[i]) continue;
      const best = hits[i].reduce((b, j) => (rankPos[j] < rankPos[b] ? j : b));
      for (let t = i; t < i + K && t < N; t++) if (owner[t] === -1) owner[t] = best;
    }
    // descartar tramos cortos (frases hechas)
    for (let i = 0; i < N;) {
      if (owner[i] === -1) { i++; continue; }
      let j = i;
      while (j < N && owner[j] !== -1) j++;
      if (j - i < o.minRun) for (let t = i; t < j; t++) owner[t] = -1;
      i = j;
    }
    const srcWords = new Array(sources.length).fill(0);
    let matched = 0;
    const segs = [];
    for (let i = 0; i < N; i++) {
      if (owner[i] === -1) continue;
      matched++; srcWords[owner[i]]++;
      const last = segs[segs.length - 1];
      if (last && last.src === owner[i] && last.endIdx === i - 1) { last.end = active[i].e; last.endIdx = i; }
      else segs.push({ start: active[i].s, end: active[i].e, src: owner[i], endIdx: i });
    }

    // 2) posible paráfrasis (mismas ideas con palabras reordenadas o cambiadas)
    const paras = [];
    if (o.paraphrase && sources.length) {
      const inv = new Map();
      idx.forEach((si, j) => si.sents.forEach((set, k2) => {
        for (const st of set) { const key = j + ':' + k2; const a = inv.get(st); if (a) a.push(key); else inv.set(st, [key]); }
      }));
      const ownerAt = new Map(active.map((w, i) => [w.s, owner[i]]));
      const exAt = new Set(words.filter((w) => w.ex).map((w) => w.s));
      for (const s of sentences(text)) {
        if (inRanges(s.s, ex.ranges)) continue;
        const toks = tokenize(s.t);
        if (toks.filter((t) => exAt.has(s.s + t.s)).length / toks.length > 0.3) continue; // cita textual excluida
        const A = new Set(toks.filter((t) => !t.stop).map((t) => stem(t.n)));
        if (A.size < 8) continue;
        const already = toks.filter((t) => (ownerAt.get(s.s + t.s) ?? -1) !== -1).length;
        if (already / toks.length > 0.4) continue;
        const tally = new Map();
        for (const st of A) for (const key of inv.get(st) || []) tally.set(key, (tally.get(key) || 0) + 1);
        let best = null;
        for (const [key, c] of tally) {
          const [j, k2] = key.split(':').map(Number);
          const B = idx[j].sents[k2];
          if (B.size > A.size * 3) continue;
          const score = c / A.size;
          if (score >= 0.7 && c >= 6 && (!best || score > best.score)) best = { src: j, score };
        }
        if (best) paras.push({ start: s.s, end: s.e, src: best.src, score: Math.round(best.score * 100) });
      }
    }

    // 3) armar resultado con fuentes numeradas
    const used = sources.map((s, j) => ({ j, words: srcWords[j], paras: paras.filter((p) => p.src === j).length }))
      .filter((u) => u.words > 0 || u.paras > 0)
      .sort((a, b) => b.words - a.words || b.paras - a.paras);
    const num = new Map(used.map((u, i) => [u.j, i + 1]));
    const pct = (x) => (N ? Math.round((x / N) * 1000) / 10 : 0);
    return {
      version: VERSION,
      totalWords: N,
      excludedWords: words.length - N,
      matchedWords: matched,
      similarity: pct(matched),
      paraphraseCount: paras.length,
      exclusions: { quotes: ex.quotes, biblio: ex.biblio >= 0 },
      sources: used.map((u) => Object.assign({ n: num.get(u.j), words: u.words, pct: pct(u.words), paraphrases: u.paras },
        pick(sources[u.j], ['id', 'title', 'url', 'type', 'year']))),
      segments: segs.map((s) => ({ start: s.start, end: s.end, src: num.get(s.src) })),
      paraphrases: paras.map((p) => ({ start: p.start, end: p.end, src: num.get(p.src), score: p.score }))
    };
  }
  function pick(o, keys) { const r = {}; for (const k of keys) if (o && o[k] != null) r[k] = o[k]; return r; }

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

  // ---------- Word (.docx): texto y texto oculto ----------
  function decodeXml(s) {
    return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
  }
  /** Recibe word/document.xml y devuelve el texto visible y el texto oculto (oculto, blanco o diminuto). */
  function parseDocxXml(xml) {
    const paras = [];
    const hidden = { vanish: 0, white: 0, tiny: 0, samples: [] };
    const pRe = /<w:p[ >][\s\S]*?<\/w:p>/g;
    let p;
    while ((p = pRe.exec(xml))) {
      let line = '';
      const rRe = /<w:r[ >][\s\S]*?<\/w:r>/g;
      let r;
      while ((r = rRe.exec(p[0]))) {
        const rp = (r[0].match(/<w:rPr>([\s\S]*?)<\/w:rPr>/) || [, ''])[1];
        let txt = '';
        r[0].replace(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>|<w:cr\/>/g, (m, t) => {
          txt += t != null ? decodeXml(t) : m.startsWith('<w:tab') ? '\t' : '\n';
          return '';
        });
        if (!txt) continue;
        const vanish = /<w:vanish\/>|<w:vanish w:val="(?:1|true|on)"\/>/.test(rp);
        const white = /<w:color w:val="(?:FFFFFF|ffffff)"/.test(rp);
        const sz = rp.match(/<w:sz w:val="(\d+)"/);
        const tiny = sz && +sz[1] <= 4; // 2 pt o menos
        if (vanish || white || tiny) {
          const len = txt.trim().length;
          if (vanish) hidden.vanish += len; else if (white) hidden.white += len; else hidden.tiny += len;
          if (len && hidden.samples.length < 6) hidden.samples.push(txt.trim().slice(0, 120));
          continue;
        }
        line += txt;
      }
      paras.push(line);
    }
    return { text: paras.join('\n'), hidden };
  }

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
    VERSION, AUTHOR, cleanText, tokenize, sentences, detectLang, selectQueries, analyze,
    extractReferences, titleSim, parseDocxXml, abstractFromInverted, sha256Hex, findBiblioStart
  };
});
