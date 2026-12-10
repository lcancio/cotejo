/*
 * Cotejo — interfaz. Todo el análisis ocurre en el navegador.
 * Copyright (C) 2026 Luis Miguel Cancio Cordero.
 * Licencia AGPL-3.0: puedes usarlo, estudiarlo y mejorarlo, pero toda copia o
 * versión modificada (también si se ofrece como servicio web) debe mantener este
 * aviso de autoría y publicar su código con la misma licencia.
 */
{
  const C = window.Cotejo, I = window.COTEJO_I18N;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LANGS = ['es', 'en', 'pt'];
  const LIBS = {
    jszip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
    pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
  };
  const API = {
    oa: 'https://api.openalex.org/works',
    doaj: 'https://doaj.org/api/search/articles/',
    wiki: (l) => `https://${l}.wikipedia.org/w/api.php`,
    cr: 'https://api.crossref.org/works',
    dc: 'https://api.datacite.org/dois'
  };
  // frases a buscar, tope de consultas a OpenAlex, páginas de Wikipedia, referencias
  const DEPTH = { rapido: { phr: 24, oaMax: 14, wiki: 5, refs: 20 }, normal: { phr: 64, oaMax: 40, wiki: 10, refs: 60 }, profundo: { phr: 160, oaMax: 100, wiki: 18, refs: 120 } };
  const HUES = [8, 222, 38, 262, 160, 330, 195, 90, 290, 120];
  const hue = (n) => HUES[(n - 1) % HUES.length];
  const S = { file: null, others: [], bytes: 0, calls: 0, oaLeft: null, oaBlocked: false, failed: 0, last: null, excluded: new Set(), phase: '' };

  // ---------- Almacenamiento local e idioma ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('cotejo.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('cotejo.' + k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } }
  };
  let lang = store.get('lang', (navigator.language || 'es').slice(0, 2));
  if (!LANGS.includes(lang)) lang = 'es';
  const li = () => LANGS.indexOf(lang);
  function t(k, ...a) { const v = I[k]; let s = v ? v[li()] ?? v[0] : k; a.forEach((x, i) => { s = s.split('{' + i + '}').join(x); }); return s; }
  function applyI18n() {
    document.documentElement.lang = lang;
    $('lang').value = lang;
    document.querySelectorAll('[data-i]').forEach((el) => { if (el.hasAttribute('data-html')) el.innerHTML = t(el.dataset.i); else el.textContent = t(el.dataset.i); });
    document.querySelectorAll('[data-ph]').forEach((el) => { el.placeholder = t(el.dataset.ph); });
    const f = I.feats.map((x) => x[li()]);
    const icons = [
      '<path d="M3 6h8M3 10h8M3 14h5M13 6h8M13 10h8M13 14h5" stroke="#1f2bd9" stroke-width="2" stroke-linecap="round"/>',
      '<path d="M4 12l5 5L20 6" stroke="#19b98a" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
      '<circle cx="10" cy="10" r="6" stroke="#1f2bd9" stroke-width="2" fill="none"/><path d="M15 15l5 5" stroke="#1f2bd9" stroke-width="2.4" stroke-linecap="round"/>',
      '<path d="M6 3h9l4 4v14H6z" stroke="#ff5d47" stroke-width="2" fill="none"/><path d="M9 13l6 6M15 13l-6 6" stroke="#ff5d47" stroke-width="2"/>',
      '<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" stroke="#8b7bff" stroke-width="2" fill="none"/>',
      '<circle cx="8" cy="8" r="3" stroke="#f2b233" stroke-width="2" fill="none"/><circle cx="16" cy="8" r="3" stroke="#f2b233" stroke-width="2" fill="none"/><path d="M3 20c1-4 9-4 10 0M11 20c1-4 9-4 10 0" stroke="#f2b233" stroke-width="2" fill="none"/>'
    ];
    $('featGrid').innerHTML = icons.map((ic, i) => `<div class="it"><span class="ic"><svg viewBox="0 0 24 24" fill="none">${ic}</svg></span><div><b>${esc(f[i * 2])}</b><p>${esc(f[i * 2 + 1])}</p></div></div>`).join('');
    renderHistory();
    if (S.last && !$('report').classList.contains('hidden')) render();
  }

  // ---------- Ajustes guardados ----------
  const prefs = store.get('prefs', {});
  if (prefs.depth) { const r = document.querySelector(`input[name=depth][value=${prefs.depth}]`); if (r) r.checked = true; }
  for (const id of ['srcOA', 'srcWP', 'srcDJ', 'srcCR', 'exQ', 'exB']) if (prefs[id] != null) $(id).checked = prefs[id];
  if (prefs.minRun) $('minRun').value = prefs.minRun;
  $('oaKey').value = store.get('oaKey', '');
  function savePrefs() {
    const p = { depth: document.querySelector('input[name=depth]:checked').value, minRun: $('minRun').value };
    for (const id of ['srcOA', 'srcWP', 'srcDJ', 'srcCR', 'exQ', 'exB']) p[id] = $(id).checked;
    store.set('prefs', p); store.set('oaKey', $('oaKey').value.trim());
  }
  document.querySelectorAll('#v-home-setup input,#v-home-setup select').forEach((el) => el.addEventListener('change', savePrefs));

  // ---------- Librerías bajo demanda ----------
  const loaded = {};
  const loadScript = (src) => (loaded[src] ||= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar ' + src)); document.head.appendChild(s);
  }));

  // ---------- Lectura de archivos ----------
  async function readFile(file) {
    const name = file.name.toLowerCase();
    const buf = await file.arrayBuffer();
    const hash = await C.sha256Hex(buf);
    const base = { name: file.name, size: file.size, hash };
    if (name.endsWith('.txt') || name.endsWith('.md')) return { ...base, kind: 'Texto', text: new TextDecoder().decode(buf) };
    if (name.endsWith('.docx')) {
      await loadScript(LIBS.jszip);
      const zip = await window.JSZip.loadAsync(buf);
      const part = async (p) => (zip.file(p) ? zip.file(p).async('string') : '');
      const document = await part('word/document.xml');
      if (!document) throw new Error(t('errDocx'));
      const d = C.parseDocx({ document, styles: await part('word/styles.xml'), footnotes: await part('word/footnotes.xml'), endnotes: await part('word/endnotes.xml') });
      const images = Object.keys(zip.files).filter((f) => /^word\/media\//.test(f)).length;
      return { ...base, kind: 'Word', text: d.text, hidden: d.hidden, blockRaw: d.blockQuotes.map(([a, b]) => d.text.slice(a, b)), parts: d.parts, images };
    }
    if (name.endsWith('.pdf')) {
      await loadScript(LIBS.pdf);
      const lib = window.pdfjsLib;
      lib.GlobalWorkerOptions.workerSrc = LIBS.pdfWorker;
      const pdf = await lib.getDocument({ data: new Uint8Array(buf) }).promise;
      let out = '';
      for (let p = 1; p <= pdf.numPages; p++) {
        const tc = await (await pdf.getPage(p)).getTextContent();
        for (const it of tc.items) out += it.str + (it.hasEOL ? '\n' : '');
        out += '\n';
      }
      out = out.replace(/(\p{L})-\n(\p{Ll})/gu, '$1$2');
      return { ...base, kind: 'PDF', text: out, pages: pdf.numPages };
    }
    throw new Error(t('errFormat'));
  }
  /** Limpia el texto y vuelve a ubicar las citas en bloque dentro del texto limpio. */
  function prepareDoc(d) {
    const cl = C.cleanText(d.text);
    const blocks = [];
    let from = 0;
    for (const raw of d.blockRaw || []) {
      const b = C.cleanText(raw).text;
      const at = cl.text.indexOf(b, from);
      if (at >= 0) { blocks.push([at, at + b.length]); from = at + b.length; }
    }
    return { text: cl.text, integrity: cl.integrity, blocks };
  }

  // ---------- Red ----------
  async function getJSON(url, kind) {
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 20000);
    S.calls++;
    try {
      const r = await fetch(url, { signal: ctl.signal });
      const txt = await r.text();
      S.bytes += txt.length;
      $('data').textContent = t('dataUsed', Math.round(S.bytes / 1024));
      if (kind === 'oa') {
        const left = r.headers.get('x-ratelimit-remaining-usd'), cost = r.headers.get('x-ratelimit-cost-usd');
        if (left != null && cost) S.oaLeft = Math.floor(+left / Math.max(+cost, 0.0001));
        if (r.status === 429 || r.status === 402) S.oaBlocked = true;
      }
      if (!r.ok) { if (r.status === 404) return { __404: true }; S.failed++; return null; }
      return JSON.parse(txt);
    } catch { S.failed++; return null; } finally { clearTimeout(tm); }
  }
  async function pool(items, n, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const chunk = (arr, n) => { const o = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; };
  const orPhrases = (items) => items.map((c) => `"${c.phrase}"`).join(' OR ');

  // ---------- OpenAlex ----------
  const OA_SELECT = 'id,doi,display_name,publication_year,abstract_inverted_index,authorships,primary_location,biblio';
  let oaBudget = 0;
  async function oaQuery(filter, per) {
    if (S.oaBlocked || oaBudget <= 0) return null;
    oaBudget--;
    const key = $('oaKey').value.trim();
    const u = `${API.oa}?filter=${encodeURIComponent(filter)}&per-page=${per || 10}&select=${OA_SELECT}${key ? '&api_key=' + encodeURIComponent(key) : ''}`;
    const j = await getJSON(u, 'oa');
    stepCount('oa');
    return j;
  }
  function oaSource(w) {
    const abs = C.abstractFromInverted(w.abstract_inverted_index);
    const b = w.biblio || {};
    return {
      id: 'oa:' + w.id, title: w.display_name, year: w.publication_year, url: w.doi || w.id, type: 'article',
      text: abs ? (w.display_name || '') + '. ' + abs : '',
      meta: {
        authors: (w.authorships || []).map((a) => a.author?.display_name).filter(Boolean), year: w.publication_year, title: w.display_name,
        container: w.primary_location?.source?.display_name, volume: b.volume, issue: b.issue,
        pages: b.first_page ? b.first_page + (b.last_page && b.last_page !== b.first_page ? '-' + b.last_page : '') : null, doi: w.doi
      },
      fixed: []
    };
  }
  /** Busca qué frases aparecen en textos completos: una consulta con OR y divisiones sucesivas solo donde hay resultados. */
  async function findPhrases(items, extra, onHit) {
    if (!items.length) return;
    const j = await oaQuery('fulltext.search:' + orPhrases(items) + (extra || ''), 5);
    if (!j || !j.meta || !j.meta.count) return;
    if (items.length === 1) { await onHit(items[0], j.results || []); return; }
    const h = Math.ceil(items.length / 2);
    await findPhrases(items.slice(0, h), extra, onHit);
    await findPhrases(items.slice(h), extra, onHit);
  }

  // ---------- Progreso ----------
  const STEPS = ['stRead', 'stOA', 'stDJ', 'stWP', 'stFT', 'stCmp', 'stRef'];
  const stepState = {};
  function stepsInit(active) { for (const k of STEPS) stepState[k] = { on: active[k] !== false, n: 0, found: 0, st: '' }; drawSteps(); }
  function step(k, st) { if (stepState[k]) { stepState[k].st = st; drawSteps(); } }
  function stepCount(k, found) {
    const m = { oa: S.phase === 'ft' ? 'stFT' : 'stOA', dj: 'stDJ', wp: 'stWP', cr: 'stRef' }[k] || k;
    if (!stepState[m]) return;
    stepState[m].n++; if (found) stepState[m].found += found; drawSteps();
  }
  function drawSteps() {
    $('steps').innerHTML = STEPS.filter((k) => stepState[k]?.on).map((k) => {
      const s = stepState[k];
      return `<li class="${s.st}"><b>${t(k)}</b><span>${s.n ? t('nQueries', s.n) : ''}${s.found ? ' · ' + t('nFound', s.found) : ''}</span></li>`;
    }).join('');
  }
  function foundChip(title) {
    const f = $('found');
    if (f.children.length > 14 || !title) return;
    const s = document.createElement('span'); s.textContent = title; f.appendChild(s);
  }
  let picked = [];
  function dnaInit(n) { $('progDna').innerHTML = '<i></i>'.repeat(Math.max(1, Math.min(n, 220))); }
  function dnaMark(group, cls) {
    const bars = $('progDna').children;
    for (const c of group) {
      const k = Math.min(bars.length - 1, Math.floor((picked.indexOf(c) / Math.max(1, picked.length)) * bars.length));
      if (bars[k] && !(cls === 'q' && bars[k].className === 'ok')) bars[k].className = cls;
    }
  }

  // ---------- Flujo principal ----------
  const opt = () => ({
    depth: document.querySelector('input[name=depth]:checked').value,
    oa: $('srcOA').checked, wp: $('srcWP').checked, dj: $('srcDJ').checked, cr: $('srcCR').checked,
    excludeQuotes: $('exQ').checked, excludeBiblio: $('exB').checked, minRun: +$('minRun').value
  });

  async function run() {
    const o = opt();
    const D = DEPTH[o.depth];
    Object.assign(S, { bytes: 0, calls: 0, failed: 0, oaBlocked: false, phase: '', excluded: new Set() });
    oaBudget = D.oaMax;
    $('go').disabled = true;
    $('report').classList.add('hidden');
    $('progress').classList.remove('hidden');
    $('found').innerHTML = ''; $('log').textContent = ''; $('data').textContent = '';
    stepsInit({ stOA: o.oa, stDJ: o.dj, stWP: o.wp, stFT: o.oa, stRef: o.cr });
    $('progress').scrollIntoView({ behavior: 'smooth', block: 'start' });
    try {
      step('stRead', 'run');
      let doc;
      if (S.file) doc = await readFile(S.file);
      else { const tx = $('paste').value; doc = { name: t('pasted'), size: tx.length, kind: t('pasted'), text: tx, hash: await C.sha256Hex(tx) }; }
      const P = prepareDoc(doc);
      if (C.tokenize(P.text).length < 50) throw new Error(doc.kind === 'PDF' ? t('errScanned') : t('errShort'));
      const aopts = { ...o, blockQuotes: P.blocks };
      const sources = [];
      for (const f of S.others) {
        try { const d = await readFile(f); sources.push({ id: 'loc:' + f.name, title: f.name, type: 'local', text: C.cleanText(d.text).text }); } catch { /* se omite */ }
      }
      step('stRead', 'done');
      const lang2 = C.detectLang(P.text);
      const cands = C.candidates(P.text, aopts);
      picked = C.spread(cands, D.phr);
      dnaInit(picked.length);
      const byId = new Map();
      const addSrc = (s) => { if (!byId.has(s.id)) { byId.set(s.id, s); sources.push(s); foundChip(s.title); } return byId.get(s.id); };

      // 1) artículos: título y resumen (frases exactas en lotes de 8)
      if (o.oa) {
        step('stOA', 'run');
        await pool(chunk(picked, 8), 2, async (g) => {
          dnaMark(g, 'q');
          const j = await oaQuery('title_and_abstract.search:' + orPhrases(g), 25);
          for (const w of j?.results || []) { const s = oaSource(w); if (s.text && !byId.has(s.id)) { addSrc(s); stepState.stOA.found++; } }
          dnaMark(g, 'ok');
        });
        step('stOA', 'done');
      }
      // 2) revistas de acceso abierto (DOAJ): lotes de 5, sin pasar de 2 consultas por segundo
      if (o.dj) {
        step('stDJ', 'run');
        for (const g of chunk(picked, 5)) {
          dnaMark(g, 'q');
          const j = await getJSON(API.doaj + encodeURIComponent(orPhrases(g)) + '?pageSize=10', 'dj');
          stepCount('dj');
          for (const r of j?.results || []) {
            const b = r.bibjson || {};
            if (!b.abstract || byId.has('dj:' + r.id)) continue;
            const doi = (b.identifier || []).find((x) => x.type === 'doi')?.id;
            addSrc({
              id: 'dj:' + r.id, title: b.title, year: b.year, type: 'journal', url: doi ? 'https://doi.org/' + doi : (b.link || [])[0]?.url,
              text: (b.title || '') + '. ' + b.abstract,
              meta: { authors: (b.author || []).map((a) => a.name), year: b.year, title: b.title, container: b.journal?.title, volume: b.journal?.volume, issue: b.journal?.number, pages: b.start_page ? b.start_page + (b.end_page ? '-' + b.end_page : '') : null, doi }
            });
            stepState.stDJ.found++;
          }
          dnaMark(g, 'ok');
          await sleep(550);
        }
        step('stDJ', 'done');
      }
      // 3) Wikipedia: lotes de frases exactas (máximo 300 caracteres por búsqueda)
      if (o.wp) {
        step('stWP', 'run');
        const W = API.wiki(lang2);
        const batches = [];
        let cur = [];
        for (const c of picked) {
          if (orPhrases([...cur, c]).length > 290 && cur.length) { batches.push(cur); cur = [c]; } else cur.push(c);
        }
        if (cur.length) batches.push(cur);
        const ids = new Map();
        await pool(batches, 3, async (b) => {
          dnaMark(b, 'q');
          const j = await getJSON(`${W}?action=query&list=search&format=json&origin=*&srlimit=5&srsearch=${encodeURIComponent(orPhrases(b))}`, 'wp');
          stepCount('wp');
          for (const h of j?.query?.search || []) ids.set(h.pageid, (ids.get(h.pageid) || 0) + 1);
          dnaMark(b, 'ok');
        });
        const top = [...ids.entries()].sort((a, b) => b[1] - a[1]).slice(0, D.wiki).map(([id]) => id);
        await pool(top, 3, async (id) => {
          const j = await getJSON(`${W}?action=query&prop=extracts&explaintext=1&exsectionformat=plain&format=json&origin=*&pageids=${id}`, 'wp');
          const pg = j?.query?.pages?.[id];
          if (pg?.extract) {
            const url = `https://${lang2}.wikipedia.org/?curid=${id}`;
            addSrc({ id: 'wp:' + lang2 + id, title: pg.title, type: 'wikipedia', url, text: pg.extract, meta: { type: 'wikipedia', title: pg.title, url } });
            stepState.stWP.found++;
          }
        });
        step('stWP', 'done');
      }
      // 4) texto completo de artículos: solo frases aún no explicadas; se confirma con otra frase y se revisan las oraciones vecinas
      if (o.oa && !S.oaBlocked && oaBudget > 0) {
        S.phase = 'ft'; step('stFT', 'run');
        const pre = C.analyze(P.text, sources, aopts);
        const covered = (c) => pre.segments.some((sg) => sg.start < c.pe && sg.end > c.ps) || pre.paraphrases.some((p) => p.start <= c.start && p.end >= c.end);
        const pending = picked.filter((c) => !covered(c));
        const tested = new Set();
        const hitSentence = async (c, works, sameWork) => {
          const w = works[0];
          if (!w) return;
          const src = addSrc(oaSource(w));
          const wid = (w.id || '').split('/').pop();
          let range = [c.ps, c.pe];
          if (sameWork) range = [c.start, c.end];
          else if (c.phrase2) {
            const j = await oaQuery(`fulltext.search:"${c.phrase2}",ids.openalex:${wid}`, 1);
            if (j?.meta?.count) range = [c.start, c.end];
          }
          src.fixed.push(range);
          stepState.stFT.found++; drawSteps();
          const nb = cands.filter((x) => Math.abs(x.idx - c.idx) <= 3 && x.idx !== c.idx && !tested.has(wid + ':' + x.idx));
          nb.forEach((x) => tested.add(wid + ':' + x.idx));
          if (nb.length) await findPhrases(nb, ',ids.openalex:' + wid, (x) => hitSentence(x, [w], true));
        };
        for (const g of chunk(pending, 8)) {
          if (S.oaBlocked || oaBudget <= 0) break;
          dnaMark(g, 'q');
          await findPhrases(g, '', (c, works) => hitSentence(c, works, false));
          dnaMark(g, 'ok');
        }
        step('stFT', 'done');
      }
      S.phase = '';
      // 5) referencias
      let refs = [];
      if (o.cr) {
        step('stRef', 'run');
        refs = await verifyRefs(C.extractReferences(P.text).slice(0, D.refs));
        step('stRef', 'done');
      }
      // 6) comparar
      step('stCmp', 'run');
      await sleep(20);
      S.last = { doc, P, sources, aopts, refs, meta: { date: new Date(), lang: lang2, queries: S.calls, phrases: picked.length, sourcesChecked: sources.length, opts: o, bytes: S.bytes, failed: S.failed, oaBlocked: S.oaBlocked } };
      await recompute();
      step('stCmp', 'done');
      addHistory();
      $('progress').classList.add('hidden');
      render();
      $('report').scrollIntoView({ behavior: 'smooth' });
    } catch (e) {
      $('log').textContent = '⚠ ' + e.message;
    } finally { $('go').disabled = false; }
  }

  async function recompute() {
    const L = S.last;
    L.rep = C.analyze(L.P.text, L.sources.filter((s) => !S.excluded.has(s.id)), L.aopts);
    L.byId = new Map(L.sources.map((s) => [s.id, s]));
    L.fingerprint = await C.sha256Hex(JSON.stringify({ doc: L.doc.hash, sim: L.rep.similarity, unc: L.rep.uncitedSimilarity, segs: L.rep.segments.map((s) => [s.start, s.end, s.src]), refs: L.refs.map((r) => r.status), v: C.VERSION, d: L.meta.date.toISOString() }));
  }

  // Crossref limita las consultas rápidas y las corta sin aviso: una a la vez, con pausa y reintentos.
  const CR_MAIL = 'mailto=cotejo-app@users.noreply.github.com';
  async function crGet(url) {
    for (let a = 0; a < 3; a++) {
      const j = await getJSON(url + (url.includes('?') ? '&' : '?') + CR_MAIL, 'cr');
      if (j) return j;
      await sleep(1200 * (a + 1));
    }
    return null;
  }
  async function verifyRefs(refs) {
    const out = [];
    let silent = 0;
    for (const r of refs) {
      if (silent >= 3) { out.push({ ...r, status: 'noresp', foundDoi: null }); continue; }
      let status = 'nf', found = null, answered = false;
      if (r.doi) {
        const j = await crGet(`${API.cr}/${encodeURIComponent(r.doi)}`);
        if (j) answered = true;
        if (j?.message) {
          found = j.message;
          const titles = [...(found.title || []), ...(found['original-title'] || []), ...(found['short-title'] || []), ...(found.subtitle || [])];
          const sameTitle = !r.title || titles.some((x) => C.titleSim(r.title, x) >= 0.5);
          const fam = (found.author || [])[0]?.family || '';
          const yr = ((found.issued || found.published || {})['date-parts'] || [[]])[0][0];
          const sameAuthor = fam && C.titleSim(r.raw.split(',')[0], fam) >= 0.99;
          const sameYear = yr && new RegExp('\\b(' + (yr - 1) + '|' + yr + '|' + (yr + 1) + ')\\b').test(r.raw);
          status = sameTitle ? 'ok' : sameAuthor && sameYear ? 'titlediff' : 'mismatch';
        } else if (j?.__404) {
          // DOI de DataCite (Zenodo, repositorios, datos): no están en Crossref
          const d = await getJSON(`${API.dc}/${encodeURIComponent(r.doi)}`, 'cr');
          const titles = (d?.data?.attributes?.titles || []).map((x) => x.title);
          if (titles.length) { found = { DOI: r.doi }; status = !r.title || titles.some((x) => C.titleSim(r.title, x) >= 0.5) ? 'ok' : 'titlediff'; }
          else status = d?.__404 ? 'baddoi' : 'noresp';
        }
        await sleep(250);
      }
      if (!found && r.title && status !== 'noresp' && (answered || !r.doi)) {
        const j = await crGet(`${API.cr}?rows=1&select=DOI,title&query.bibliographic=${encodeURIComponent(r.raw.slice(0, 300))}`);
        if (j) answered = true;
        const it = j?.message?.items?.[0];
        if (it && C.titleSim(r.title, (it.title || [])[0]) >= 0.6) { found = it; if (status !== 'baddoi') status = 'ok'; }
        await sleep(250);
      }
      if (!answered && status === 'nf') status = 'noresp';
      silent = answered ? 0 : silent + 1;
      stepCount('cr', status === 'ok' ? 1 : 0);
      out.push({ ...r, status, foundDoi: found?.DOI || null });
    }
    return out;
  }

  // ---------- Informe ----------
  const KIND_COLOR = { uncited: (n) => `hsl(${hue(n)} 85% 62%)`, cited: () => '#f2b233', paraphrase: () => '#8b7bff' };
  const typeName = (s) => ({ article: t('tArticle'), journal: t('tJournal'), wikipedia: t('tWiki'), local: t('tLocal') }[s.type] || '');

  function dial(rep) {
    const unc = rep.uncitedSimilarity, cit = Math.max(0, rep.similarity - unc);
    const paraW = rep.paraphrases.reduce((a, p) => a + C.tokenize(S.last.P.text.slice(p.start, p.end)).length, 0);
    const par = rep.totalWords ? Math.min(100 - rep.similarity, (paraW / rep.totalWords) * 100) : 0;
    const R = 44, Lc = 2 * Math.PI * R;
    let off = 0;
    const arc = (pct, col) => { if (pct <= 0) return ''; const len = (pct / 100) * Lc; const s = `<circle cx="50" cy="50" r="${R}" fill="none" stroke="${col}" stroke-width="10" stroke-dasharray="${len} ${Lc}" stroke-dashoffset="${-off}"/>`; off += len; return s; };
    return `<div class="dial"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="${R}" fill="none" stroke="color-mix(in srgb,var(--mint) 35%,var(--card))" stroke-width="10"/>${arc(unc, '#ff5d47')}${arc(cit, '#f2b233')}${arc(par, '#8b7bff')}</svg>
      <div class="ctr"><div class="big">${rep.similarity}<small> %</small></div><div class="cap">${t('similarity')}</div></div></div>`;
  }
  function verdict(rep) {
    const u = rep.uncitedSimilarity;
    if (rep.similarity < 3 && !rep.paraphraseCount) return t('vClean');
    if (u < 1) return t('vCited');
    if (u < 10) return t('vLow', u);
    return t('vHigh', u);
  }
  function stripHtml(rep) {
    const m = rep.map;
    const n = Math.min(m.length, 400);
    const label = { uncited: 'lgUnc', cited: 'lgCit', paraphrase: 'lgPara', original: 'lgOrig', excluded: 'lgEx' };
    const bars = [];
    for (let b = 0; b < n; b++) {
      const a = Math.floor((b * m.length) / n), z = Math.max(a + 1, Math.floor(((b + 1) * m.length) / n));
      let pick = m[a];
      for (let i = a; i < z; i++) { const k = m[i].kind; if (k === 'uncited') { pick = m[i]; break; } if (KIND_COLOR[k] && !KIND_COLOR[pick.kind]) pick = m[i]; }
      const col = KIND_COLOR[pick.kind] ? KIND_COLOR[pick.kind](pick.src) : '';
      const grow = Math.max(1, m[z - 1].e - m[a].s);
      bars.push(`<i data-s="${a}" class="${pick.kind === 'excluded' ? 'ex' : ''}" style="flex-grow:${grow};${col ? 'background:' + col : ''}" title="${esc(t(label[pick.kind]))}${pick.src ? ' · ' + pick.src : ''}"></i>`);
    }
    return bars.join('');
  }
  function highlight(text, rep) {
    const anchors = rep.map.map((s, i) => ({ at: s.s, html: `<a id="s${i}"></a>` }));
    const marks = [...rep.segments.map((s, i) => ({ ...s, k: 'seg', i })), ...rep.paraphrases.map((s, i) => ({ ...s, k: 'par', i }))].sort((a, b) => a.start - b.start);
    let out = '', pos = 0, ai = 0;
    const flush = (upto) => { while (ai < anchors.length && anchors[ai].at <= upto) { if (anchors[ai].at >= pos) { out += esc(text.slice(pos, anchors[ai].at)) + anchors[ai].html; pos = anchors[ai].at; } ai++; } };
    for (const m of marks) {
      if (m.start < pos) continue;
      flush(m.start);
      out += esc(text.slice(pos, m.start));
      const cls = m.k === 'par' ? 'para' : m.cited ? 'cited' : '';
      out += `<mark class="${cls}" data-k="${m.k}" data-i="${m.i}" data-src="${m.src}" style="--h:${hue(m.src)}" tabindex="0">${esc(text.slice(m.start, m.end))}<sup>${m.src}</sup></mark>`;
      pos = m.end;
    }
    flush(text.length);
    return out + esc(text.slice(pos));
  }
  function alertsHtml() {
    const L = S.last, integ = L.P.integrity, h = L.doc.hidden, a = [];
    if (integ.homoglyphWords) a.push(['bad', t('aHomo', integ.homoglyphWords), t('aHomoD', integ.homoglyphSamples.map(esc).join(', '))]);
    if (integ.invisibleInWords) a.push(['bad', t('aInv', integ.invisibleInWords), t('aInvD')]);
    else if (integ.invisible > 3) a.push(['warn', t('aInvW', integ.invisible), t('aInvWD')]);
    if (integ.oddSpaces > 20) a.push(['warn', t('aSpace', integ.oddSpaces), t('aSpaceD')]);
    if (h && h.vanish + h.white + h.tiny > 0) {
      const parts = [h.vanish && t('hVanish', h.vanish), h.white && t('hWhite', h.white), h.tiny && t('hTiny', h.tiny)].filter(Boolean).join(', ');
      a.push(['bad', t('aHidden'), t('aHiddenD', parts, h.samples.map(esc).join('» · «'))]);
    }
    if (L.doc.images >= 3) a.push(['warn', t('aImg', L.doc.images), t('aImgD')]);
    const fake = L.refs.filter((r) => r.status === 'baddoi' || r.status === 'mismatch').length;
    if (fake) a.push(['bad', t('aRef', fake), t('aRefD')]);
    const noresp = L.refs.filter((r) => r.status === 'noresp').length;
    if (noresp) a.push(['warn', t('aCr', noresp), t('aCrD')]);
    if (L.meta.oaBlocked) a.push(['warn', t('aOA'), t('aOAD')]);
    else if (L.meta.failed > 2) a.push(['warn', t('aNet'), t('aNetD')]);
    if (!a.length) a.push(['ok', t('aOk'), t('aOkD')]);
    return a.map(([k, ti, d]) => `<div class="alert ${k}"><span class="dot">${k === 'ok' ? '✓' : '!'}</span><div><b>${ti}</b><span>${d}</span></div></div>`).join('');
  }
  function sourcesHtml() {
    const L = S.last, rep = L.rep;
    const rows = rep.sources.map((s) => `<li data-src="${s.n}" style="--h:${hue(s.n)}"><span class="n">${s.n}</span>
      <div><div class="t">${esc(s.title || '—')}</div><div class="m">${esc(typeName(s))}${s.year ? ' · ' + esc(s.year) : ''}${s.paraphrases ? ' · ' + t('nPara', s.paraphrases) : ''}</div>
      <div class="meter"><i style="width:${Math.min(100, s.pct * 2)}%"></i></div></div>
      <div><div class="p">${s.pct}%</div><div style="text-align:right;margin-top:6px"><input type="checkbox" checked data-ex="${esc(s.id)}" aria-label="${esc(t('exclude'))}" style="width:20px;height:20px;accent-color:var(--blue)"></div></div></li>`);
    const off = L.sources.filter((s) => S.excluded.has(s.id)).map((s) => `<li class="off"><span class="n" style="--h:0">–</span><div><div class="t">${esc(s.title)}</div><div class="m">${esc(t('lgEx'))}</div></div><div style="text-align:right"><input type="checkbox" data-ex="${esc(s.id)}" style="width:20px;height:20px"></div></li>`);
    return rows.length || off.length ? `<p class="small mute" style="margin:0 0 10px">${t('srcHint')}</p><ul class="srcs" id="srcList">${rows.join('')}${off.join('')}</ul>` : `<p class="mute">${t('srcNone')}</p>`;
  }
  /** Correcciones ordenadas: primero lo que no tiene cita, luego paráfrasis, luego lo citado. */
  function fixItems() {
    const rep = S.last.rep;
    const order = { uncited: 0, paraphrase: 1, cited: 2 };
    return [...rep.segments.map((s, i) => ({ ...s, k: 'seg', i, type: s.cited ? 'cited' : 'uncited' })), ...rep.paraphrases.map((s, i) => ({ ...s, k: 'par', i, type: 'paraphrase' }))]
      .sort((a, b) => order[a.type] - order[b.type] || a.start - b.start);
  }
  const TYPE = () => ({ uncited: [t('lgUnc'), '#ff5d47', t('doUnc')], cited: [t('lgCit'), '#f2b233', t('doCit')], paraphrase: [t('lgPara'), '#8b7bff', t('doPara')] });
  const cut = (s, n) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s);
  function fixListHtml() {
    const items = fixItems(), L = S.last, TY = TYPE();
    if (!items.length) return `<div class="alert ok"><span class="dot">✓</span><div><b>${t('fixNone')}</b></div></div>`;
    const row = (it, n) => {
      const info = L.rep.sources[it.src - 1] || {};
      return `<li class="fx${n >= 8 ? ' more hidden' : ''}"><span class="ty" style="background:${TY[it.type][1]}">${esc(TY[it.type][0])}</span>
        <div><q>${esc(cut(L.P.text.slice(it.start, it.end).trim(), 190))}</q><div class="small mute">${t('colSrc')} ${it.src}: ${esc(cut(info.title || '', 90))} · ${esc(TY[it.type][2])}</div></div>
        <button class="btn sm" data-k="${it.k}" data-i="${it.i}">${t('see')}</button></li>`;
    };
    return `<ol class="fixes" id="fixList">${items.map(row).join('')}</ol>${items.length > 8 ? `<button class="btn sm" id="fixMore">${t('seeAll', items.length)}</button>` : ''}`;
  }
  function evidenceHtml(dateStr) {
    const L = S.last, rep = L.rep, doc = L.doc, TY = TYPE(), items = fixItems();
    const cit = Math.round((rep.similarity - rep.uncitedSimilarity) * 10) / 10;
    const attn = L.refs.filter((r) => r.status !== 'ok' && r.status !== 'nf');
    const MAX = 40;
    return `<section id="evidence">
      <header class="ev-h"><b>Cotejo</b><span>${t('evT')}</span></header>
      <table class="ev-k"><tr><td><span>${t('cDoc')}</span><b>${esc(doc.name)}</b></td><td><span>${t('cDate')}</span><b>${esc(dateStr)}</b></td></tr></table>
      <div class="ev-n">
        <div><b>${rep.similarity}%</b><span>${t('similarity')}</span></div>
        <div><b style="color:#d43c27">${rep.uncitedSimilarity}%</b><span>${t('pUncited')}</span></div>
        <div><b>${cit}%</b><span>${t('pCited')}</span></div>
        <div><b>${rep.paraphraseCount}</b><span>${t('pPara')}</span></div>
        <div><b>${rep.sources.length}</b><span>${t('pSources')}</span></div>
        <div><b>${rep.totalWords.toLocaleString(lang)}</b><span>${t('pWords')}</span></div>
      </div>
      <p class="ev-v">${verdict(rep)}</p>
      ${rep.sources.length ? `<h4>${t('srcT')}</h4><table class="ev-t"><thead><tr><th>#</th><th>${t('colSrc')}</th><th>%</th></tr></thead><tbody>${rep.sources.map((s) => { const m = L.byId.get(s.id)?.meta; return `<tr><td>${s.n}</td><td>${m ? C.formatAPA(m, lang).html : esc(s.title || '')}</td><td>${s.pct}</td></tr>`; }).join('')}</tbody></table>` : ''}
      <h4>${t('fixT')} (${items.length})</h4>
      ${items.length ? `<table class="ev-t"><thead><tr><th>#</th><th>${t('colFrag')}</th><th>${t('colType')}</th><th>${t('colDo')}</th></tr></thead><tbody>${items.slice(0, MAX).map((it, n) => `<tr><td>${n + 1}</td><td>“${esc(cut(L.P.text.slice(it.start, it.end).trim(), 260))}” <small>(${t('colSrc')} ${it.src})</small></td><td style="white-space:nowrap"><i class="sw" style="background:${TY[it.type][1]}"></i>${esc(TY[it.type][0])}</td><td>${esc(TY[it.type][2])}</td></tr>`).join('')}</tbody></table>${items.length > MAX ? `<p class="small">${t('moreFix', items.length - MAX)}</p>` : ''}` : `<p>${t('fixNone')}</p>`}
      ${attn.length ? `<h4>${t('refsAttn')} (${attn.length})</h4><table class="ev-t"><tbody>${attn.map((r) => `<tr><td>${esc(r.raw)}</td><td style="white-space:nowrap">${esc({ mismatch: t('rMis'), baddoi: t('rBad'), noresp: t('rNo'), titlediff: t('rTitle') }[r.status])}</td></tr>`).join('')}</tbody></table>` : ''}
      <h4>${t('certT')}</h4>
      <table class="ev-t ev-c"><tbody>
        <tr><td>${t('cHash')}</td><td class="mono">${doc.hash}</td></tr>
        <tr><td>${t('cRep')}</td><td class="mono">${L.fingerprint}</td></tr>
        <tr><td>${t('cVerify')}</td><td class="mono">${esc(location.origin + location.pathname)}?h=${doc.hash}#verificar</td></tr>
        <tr><td>${t('cTool')}</td><td>${t('cToolV', C.VERSION, C.AUTHOR)}</td></tr>
      </tbody></table>
      <p class="small">${t('cNote')} ${t('disclaimer')}</p>
    </section>`;
  }
  function render() {
    const L = S.last, rep = L.rep, doc = L.doc;
    const dateStr = L.meta.date.toLocaleString(lang === 'en' ? 'en-US' : lang === 'pt' ? 'pt-BR' : 'es-DO', { dateStyle: 'long', timeStyle: 'short' });
    const verifyUrl = location.origin + location.pathname + '?h=' + doc.hash + '#verificar';
    const refRows = L.refs.map((r) => {
      const [k, ti] = { ok: ['ok', t('rOk')], mismatch: ['bad', t('rMis')], baddoi: ['bad', t('rBad')], nf: ['warn', t('rNf')], noresp: ['warn', t('rNo')], titlediff: ['warn', t('rTitle')] }[r.status];
      return `<tr><td>${esc(r.raw)}</td><td><span class="tag ${k}">${ti}</span>${r.foundDoi ? `<br><a class="small" href="https://doi.org/${esc(r.foundDoi)}" target="_blank" rel="noopener">${esc(r.foundDoi)}</a>` : ''}</td></tr>`;
    }).join('');
    const cit = Math.round((rep.similarity - rep.uncitedSimilarity) * 10) / 10;
    $('reportInner').innerHTML = `
      <div class="sum">${dial(rep)}
        <div>
          <p class="small mute" style="margin:0 0 6px">${t('repTitle')} · ${esc(doc.name)} · ${esc(dateStr)}</p>
          <p class="verdict">${verdict(rep)}</p>
          <ul class="pills">
            <li><b>${rep.uncitedSimilarity}%</b><span><i style="background:#ff5d47"></i>${t('pUncited')}</span></li>
            <li><b>${cit}%</b><span><i style="background:#f2b233"></i>${t('pCited')}</span></li>
            <li><b>${rep.paraphraseCount}</b><span><i style="background:#8b7bff"></i>${t('pPara')}</span></li>
            <li><b>${rep.sources.length}</b><span>${t('pSources')}</span></li>
            <li><b>${rep.totalWords.toLocaleString(lang)}</b><span>${t('pWords')}</span></li>
          </ul>
          <div class="acts"><button class="btn pri" id="pr0">${t('printEv')}</button><button class="btn" id="dl">${t('download')}</button><button class="btn" id="again">${t('newA')}</button></div>
        </div>
      </div>
      <div class="strip"><div class="row" style="justify-content:space-between;align-items:baseline"><h3 style="margin:0">${t('stripT')}</h3><span class="small mute">${t('stripD')}</span></div>
        <div class="bar" id="strip" style="margin-top:10px">${stripHtml(rep)}</div>
        <div class="legend"><span><i style="background:color-mix(in srgb,var(--mint) 55%,var(--card))"></i>${t('lgOrig')}</span><span><i style="background:#ff5d47"></i>${t('lgUnc')}</span><span><i style="background:#f2b233"></i>${t('lgCit')}</span><span><i style="background:#8b7bff"></i>${t('lgPara')}</span><span><i style="background:var(--line)"></i>${t('lgEx')}</span></div>
      </div>
      <div class="alerts">${alertsHtml()}</div>
      <section class="sec"><h3>${t('fixT')}</h3><p class="small mute" style="margin-top:-4px">${t('fixD')}</p>${fixListHtml()}</section>
      <div class="two">
        <div><h3>${t('docT')}</h3><p class="small mute" style="margin-top:-4px">${t('docD')}</p><div class="doc" id="docView">${highlight(L.P.text, rep)}</div></div>
        <aside class="side"><div class="card hidden" id="cmpCard"></div><div class="card" id="srcCard"><h3>${t('srcT')}</h3>${sourcesHtml()}</div></aside>
      </div>
      ${L.refs.length ? `<section class="sec"><h3>${t('refT')} (${L.refs.length})</h3><p class="small mute">${t('refD')}</p>
        <table class="stack"><thead><tr><th>${t('refRef')}</th><th>${t('refRes')}</th></tr></thead><tbody>${refRows}</tbody></table></section>` : ''}
      <section class="sec cert"><svg class="seal" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="50" cy="50" r="36" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M33 52l11 11 24-26" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/></svg>
        <h3>${t('certT')}</h3>
        <dl>
          <dt>${t('cDoc')}</dt><dd>${esc(doc.name)} (${esc(doc.kind)}${doc.pages ? ', ' + doc.pages + ' pp.' : ''})</dd>
          <dt>${t('cHash')}</dt><dd class="mono">${doc.hash}</dd>
          <dt>${t('cDate')}</dt><dd>${esc(dateStr)}</dd>
          <dt>${t('cRes')}</dt><dd>${t('cResV', rep.similarity, rep.uncitedSimilarity, rep.paraphraseCount)}</dd>
          <dt>${t('cConf')}</dt><dd>${esc(L.meta.opts.depth)} · ${t('phrases', L.meta.phrases)} · ${t('nQueries', L.meta.queries)} · min. ${L.meta.opts.minRun}</dd>
          <dt>${t('cRep')}</dt><dd class="mono">${L.fingerprint}</dd>
          <dt>${t('cTool')}</dt><dd>${t('cToolV', C.VERSION, C.AUTHOR)}</dd>
        </dl>
        <p class="small"><a href="${esc(verifyUrl)}">${t('cVerify')}</a></p>
        <p class="small mute" style="margin:0">${t('cNote')}</p>
      </section>${evidenceHtml(dateStr)}`;
    $('report').classList.remove('hidden');
    bindReport();
  }
  function bindReport() {
    $('dl').onclick = download;
    $('pr0').onclick = () => { document.body.classList.add('pev'); window.print(); };
    const fl = $('fixList');
    if (fl) fl.onclick = (e) => {
      const b = e.target.closest('button[data-k]'); if (!b) return;
      const m = $('docView').querySelector(`mark[data-k="${b.dataset.k}"][data-i="${b.dataset.i}"]`);
      if (m) m.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showCompare(b.dataset.k, +b.dataset.i, m);
    };
    if ($('fixMore')) $('fixMore').onclick = (e) => { document.querySelectorAll('#fixList .more').forEach((x) => x.classList.remove('hidden')); e.target.remove(); };
    $('again').onclick = () => { $('report').classList.add('hidden'); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    $('strip').onclick = (e) => {
      const b = e.target.closest('i'); if (!b) return;
      const a = document.getElementById('s' + b.dataset.s), v = $('docView');
      if (a) { v.scrollTop = a.offsetTop - v.offsetTop - 40; v.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    };
    const open = (m) => { if (m) showCompare(m.dataset.k, +m.dataset.i, m); };
    $('docView').onclick = (e) => open(e.target.closest('mark'));
    $('docView').onkeydown = (e) => { if (e.key === 'Enter') open(e.target.closest('mark')); };
    const list = $('srcList');
    if (list) {
      list.onchange = async (e) => {
        const id = e.target.dataset.ex; if (!id) return;
        if (e.target.checked) S.excluded.delete(id); else S.excluded.add(id);
        await recompute(); render();
      };
      list.onclick = (e) => {
        if (e.target.closest('input,a')) return;
        const li2 = e.target.closest('li[data-src]'); if (!li2) return;
        const m = $('docView').querySelector(`mark[data-src="${li2.dataset.src}"]`);
        if (m) { m.scrollIntoView({ behavior: 'smooth', block: 'center' }); open(m); }
      };
    }
  }
  function showCompare(k, i, markEl) {
    const L = S.last, rep = L.rep;
    const m = k === 'par' ? rep.paraphrases[i] : rep.segments[i];
    if (!m) return;
    const info = rep.sources[m.src - 1];
    const src = L.byId.get(info.id) || {};
    document.querySelectorAll('#docView mark.sel').forEach((x) => x.classList.remove('sel'));
    markEl?.classList.add('sel');
    let theirs;
    if (m.srcStart != null && src.text) {
      const a = Math.max(0, m.srcStart - 180), b = Math.min(src.text.length, m.srcEnd + 180);
      theirs = (a ? '… ' : '') + esc(src.text.slice(a, m.srcStart)) + '<mark>' + esc(src.text.slice(m.srcStart, m.srcEnd)) + '</mark>' + esc(src.text.slice(m.srcEnd, b)) + (b < src.text.length ? ' …' : '');
    } else theirs = `<span class="mute">${t('cmpFull')}</span>`;
    const tip = k === 'par' ? t('fixParaD') : m.cited ? t('fixCitD') : t('fixUncD');
    const apa = src.meta ? C.formatAPA(src.meta, lang) : null;
    const card = $('cmpCard');
    card.style.setProperty('--h', hue(m.src));
    card.innerHTML = `<div class="row" style="justify-content:space-between"><h3 style="margin:0">${t('cmpT')}</h3><button class="btn sm" id="cmpClose">${t('close')}</button></div>
      <div class="cmp" style="margin-top:12px">
        <div class="lbl2">${t('cmpMine')}</div><div class="q mine">${esc(L.P.text.slice(m.start, m.end))}</div>
        <div class="lbl2">${t('cmpTheirs', m.src)} · ${esc(info.title || '')}</div><div class="q theirs">${theirs}</div>
        ${info.url ? `<a href="${esc(info.url)}" target="_blank" rel="noopener" class="small">${t('open')} ↗</a>` : ''}
        <div class="fix"><b>${k === 'par' ? t('lgPara') : m.cited ? t('lgCit') : t('fixUnc')}</b>${tip}</div>
        ${apa ? `<div class="lbl2">${t('apaT')}</div><div class="apa" id="apaTxt">${apa.html}</div>` : ''}
        <div class="acts">${apa ? `<button class="btn sm" id="apaCopy">${t('copy')}</button>` : ''}<button class="btn sm" id="cmpEx">${t('exclude')}</button></div>
      </div>`;
    card.classList.remove('hidden');
    if (window.innerWidth > 960) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    $('cmpClose').onclick = () => { card.classList.add('hidden'); markEl?.classList.remove('sel'); };
    if (apa) $('apaCopy').onclick = async (e) => { try { await navigator.clipboard.writeText(apa.text); e.target.textContent = t('copied'); } catch { /* sin portapapeles */ } };
    $('cmpEx').onclick = async () => { S.excluded.add(info.id); await recompute(); render(); };
  }
  function download() {
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n');
    const name = S.last.doc.name;
    const html = `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t('repTitle'))} — ${esc(name)}</title><style>${css}#report{display:block}.acts,#cmpCard{display:none!important}.side{position:static}</style></head><body><section id="report"><div class="wrap">${$('reportInner').innerHTML}</div></section><p class="wrap small mute">Cotejo ${C.VERSION} · ${esc(C.AUTHOR)}</p></body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.download = 'Cotejo - ' + name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} ._-]/gu, '') + '.html';
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- Historial local ----------
  function addHistory() {
    const L = S.last;
    const h = store.get('history', []);
    h.unshift({ name: L.doc.name, date: L.meta.date.toISOString(), sim: L.rep.similarity, unc: L.rep.uncitedSimilarity, hash: L.doc.hash });
    store.set('history', h.slice(0, 20));
    renderHistory();
  }
  function renderHistory() {
    const h = store.get('history', []);
    $('hist').classList.toggle('hidden', !h.length);
    $('histList').innerHTML = h.map((x) => `<li><div><b>${esc(x.name)}</b><div class="small mute">${esc(new Date(x.date).toLocaleDateString(lang))} · ${t('histOpen')} <span class="mono">${esc(String(x.hash).slice(0, 12))}…</span></div></div><span class="small" style="color:#ff5d47">${t('pUncited')} ${esc(x.unc)}%</span><span class="pc">${esc(x.sim)}%</span></li>`).join('');
  }

  // ---------- Modo docente ----------
  async function runGroup(files) {
    const out = $('gOut'), log = $('gLog');
    out.innerHTML = '';
    if (files.length < 2) { log.textContent = t('gNeed2'); return; }
    const docs = [];
    for (let i = 0; i < files.length; i++) {
      log.textContent = t('gReading', i + 1, files.length, files[i].name);
      try { const d = await readFile(files[i]); docs.push({ name: d.name, text: C.cleanText(d.text).text, raw: d }); } catch { /* se omite */ }
      await sleep(0);
    }
    log.textContent = '…';
    await sleep(20);
    const g = C.compareGroup(docs, { excludeQuotes: true, excludeBiblio: true });
    log.textContent = '';
    const pairs = [];
    g.forEach((r) => r.with.forEach((w) => pairs.push({ a: r.i, b: w.j, pct: w.pct })));
    pairs.sort((x, y) => y.pct - x.pct);
    const top = pairs.filter((p) => p.pct >= 5).slice(0, 15);
    const M = docs.map(() => docs.map(() => 0));
    pairs.forEach((p) => { M[p.a][p.b] = p.pct; });
    const cell = (v) => `hsl(${Math.max(0, 150 - v * 3)} 80% ${Math.max(62, 92 - v)}%)`;
    out.innerHTML = `<h3 class="sec">${t('gRank')}</h3>${top.length ? `<ul class="srcs" id="gPairs">${top.map((p) => `<li style="--h:${hue(1)}"><span class="n">${Math.round(p.pct)}</span><div><div class="t">${esc(t('gPair', docs[p.a].name, p.pct, docs[p.b].name))}</div></div><button class="btn sm" data-a="${p.a}" data-b="${p.b}">${t('gOpen')}</button></li>`).join('')}</ul>` : `<p class="mute">${t('gNone')}</p>`}
      ${docs.length <= 25 ? `<h3 class="sec">${t('gMatrix')}</h3><div class="matrix"><table><thead><tr><th></th>${docs.map((d) => `<th title="${esc(d.name)}">${esc(d.name)}</th>`).join('')}</tr></thead><tbody>${docs.map((d, a) => `<tr><th title="${esc(d.name)}">${esc(d.name)}</th>${docs.map((_, b) => (a === b ? '<td><button disabled style="background:var(--line)"></button></td>' : `<td><button data-a="${a}" data-b="${b}" style="background:${cell(M[a][b])}" title="${esc(t('gPair', docs[a].name, M[a][b], docs[b].name))}">${M[a][b] ? Math.round(M[a][b]) : ''}</button></td>`)).join('')}</tr>`).join('')}</tbody></table></div>` : ''}`;
    out.onclick = async (e) => {
      const btn = e.target.closest('button[data-a]'); if (!btn) return;
      const A = docs[+btn.dataset.a], B = docs[+btn.dataset.b];
      const P = prepareDoc(A.raw);
      S.excluded = new Set();
      S.last = { doc: A.raw, P, sources: [{ id: 'loc:' + B.name, title: B.name, type: 'local', text: B.text }], aopts: { excludeQuotes: true, excludeBiblio: true, minRun: 8, blockQuotes: P.blocks }, refs: [], meta: { date: new Date(), lang: C.detectLang(P.text), queries: 0, phrases: 0, sourcesChecked: 1, opts: { depth: '—', minRun: 8 }, failed: 0 } };
      await recompute();
      location.hash = '';
      route();
      render();
      $('report').scrollIntoView({ behavior: 'smooth' });
    };
  }

  // ---------- Verificar constancia ----------
  async function runVerify(file) {
    const want = $('vHash').value.trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(want)) { $('vOut').innerHTML = `<div class="verify-out bad">${t('vNeed')}</div>`; return; }
    const got = await C.sha256Hex(await file.arrayBuffer());
    $('vOut').innerHTML = `<div class="verify-out ${got === want ? 'ok' : 'bad'}"><b>${got === want ? '✓ ' + t('vOk') : '✗ ' + t('vBad')}</b><div class="mono small" style="margin-top:8px">${esc(file.name)}: ${got}</div></div>`;
  }

  // ---------- Navegación ----------
  function route() {
    const v = (location.hash || '#').slice(1);
    const view = ['grupo', 'verificar'].includes(v) ? v : 'home';
    for (const id of ['v-home-hero', 'v-home-setup', 'v-home-feat']) $(id).classList.toggle('hidden', view !== 'home');
    if (view !== 'home') { $('report').classList.add('hidden'); $('progress').classList.add('hidden'); }
    $('v-grupo').classList.toggle('hidden', view !== 'grupo');
    $('v-verificar').classList.toggle('hidden', view !== 'verificar');
    document.querySelectorAll('[data-nav]').forEach((a) => { if (a.dataset.nav === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (view === 'verificar') { const h = new URLSearchParams(location.search).get('h'); if (h && !$('vHash').value) $('vHash').value = h; }
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('afterprint', () => document.body.classList.remove('pev'));

  // ---------- Eventos ----------
  const refresh = () => { $('go').disabled = !(S.file || $('paste').value.trim().length > 200); };
  const setFile = (f) => { if (!f) return; S.file = f; $('fileName').textContent = '✓ ' + f.name + ' (' + Math.max(1, Math.round(f.size / 1024)) + ' KB)'; refresh(); };
  const dropify = (el, input, onFiles) => {
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('over'); onFiles([...e.dataTransfer.files]); });
    input.addEventListener('change', (e) => onFiles([...e.target.files]));
  };
  const drop = $('drop');
  drop.addEventListener('click', (e) => { if (e.target !== $('file')) $('file').click(); });
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } });
  dropify(drop, $('file'), (fs) => setFile(fs[0]));
  dropify($('gDrop'), $('gFiles'), runGroup);
  dropify($('vDrop'), $('vFile'), (fs) => fs[0] && runVerify(fs[0]));
  $('paste').addEventListener('input', () => { if ($('paste').value.trim()) { S.file = null; $('fileName').textContent = ''; } refresh(); });
  $('others').addEventListener('change', (e) => { S.others = [...e.target.files]; $('othersList').textContent = S.others.map((f) => f.name).join(' · '); });
  $('go').addEventListener('click', run);
  $('lang').addEventListener('change', (e) => { lang = e.target.value; store.set('lang', lang); applyI18n(); });
  $('ver').textContent = C.VERSION;

  // ---------- App instalable ----------
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('installBtn').classList.remove('hidden'); });
  $('installBtn').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; $('installBtn').classList.add('hidden'); });

  applyI18n();
  route();
  refresh();
}
