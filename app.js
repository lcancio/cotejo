/*
 * Cotejo — interfaz. Todo el análisis ocurre en el navegador.
 * Copyright (C) 2026 Luis Miguel Cancio Cordero.
 * Licencia AGPL-3.0: puedes usarlo, estudiarlo y mejorarlo, pero toda copia o
 * versión modificada (también si se ofrece como servicio web) debe mantener este
 * aviso de autoría y publicar su código con la misma licencia.
 */
{
  const C = window.Cotejo;
  const $ = (id) => document.getElementById(id);
  const pl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LIBS = {
    jszip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
    pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
  };
  const API = {
    openalex: 'https://api.openalex.org/works',
    wiki: (lang) => `https://${lang}.wikipedia.org/w/api.php`,
    crossref: 'https://api.crossref.org/works'
  };
  const DEPTH = { rapido: { q: 10, wiki: 5, refs: 15 }, normal: { q: 25, wiki: 10, refs: 30 }, profundo: { q: 50, wiki: 18, refs: 60 } };
  const HUES = [210, 25, 140, 285, 50, 330, 175, 0, 95, 245];
  const state = { file: null, others: [], bytes: 0, calls: 0 };
  $('ver').textContent = C.VERSION;

  // ---------- Carga diferida de librerías (solo si hacen falta) ----------
  const loaded = {};
  function loadScript(src) {
    return (loaded[src] ||= new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar ' + src));
      document.head.appendChild(s);
    }));
  }

  // ---------- Lectura de archivos ----------
  async function readFile(file) {
    const name = file.name.toLowerCase();
    const buf = await file.arrayBuffer();
    const hash = await C.sha256Hex(buf);
    if (name.endsWith('.txt')) return { text: new TextDecoder().decode(buf), hash, hidden: null, kind: 'Texto' };
    if (name.endsWith('.docx')) {
      await loadScript(LIBS.jszip);
      const zip = await window.JSZip.loadAsync(buf);
      const xml = await zip.file('word/document.xml')?.async('string');
      if (!xml) throw new Error('El archivo Word no tiene contenido legible.');
      const d = C.parseDocxXml(xml);
      return { text: d.text, hash, hidden: d.hidden, kind: 'Word' };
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
        if (p % 10 === 0) log(`Leyendo PDF: página ${p} de ${pdf.numPages}`);
      }
      out = out.replace(/(\p{L})-\n(\p{Ll})/gu, '$1$2'); // une palabras cortadas al final de línea
      return { text: out, hash, hidden: null, kind: 'PDF', pages: pdf.numPages };
    }
    throw new Error('Formato no admitido. Usa .docx, .pdf o .txt');
  }

  // ---------- Red: consultas pequeñas y contadas ----------
  async function getJSON(url) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15000);
    state.calls++;
    try {
      const r = await fetch(url, { signal: ctl.signal });
      const txt = await r.text();
      state.bytes += txt.length;
      $('data').textContent = `Datos usados: ${(state.bytes / 1024).toFixed(0)} KB en ${state.calls} consultas`;
      return r.ok ? JSON.parse(txt) : null;
    } catch { return null; } finally { clearTimeout(t); }
  }
  async function pool(items, n, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
  }

  async function searchOpenAlex(queries, onStep) {
    const found = new Map();
    let ok = 0;
    await pool(queries, 3, async (q) => {
      const u = `${API.openalex}?search=${encodeURIComponent(q.keywords)}&per-page=5&select=id,doi,display_name,publication_year,abstract_inverted_index`;
      const j = await getJSON(u);
      onStep();
      if (!j) return;
      ok++;
      for (const w of j.results || []) {
        if (found.has(w.id)) continue;
        const abs = C.abstractFromInverted(w.abstract_inverted_index);
        if (!abs) continue;
        found.set(w.id, { id: w.id, title: w.display_name, year: w.publication_year, url: w.doi || w.id, type: 'Artículo científico', text: (w.display_name || '') + '. ' + abs });
      }
    });
    return { sources: [...found.values()], ok };
  }

  async function searchWikipedia(queries, lang, cap, onStep) {
    const ids = new Map();
    let ok = 0;
    await pool(queries, 3, async (q) => {
      const u = `${API.wiki(lang)}?action=query&list=search&format=json&origin=*&srlimit=3&srsearch=${encodeURIComponent('"' + q.phrase + '"')}`;
      const j = await getJSON(u);
      onStep();
      if (!j) return;
      ok++;
      for (const h of j.query?.search || []) ids.set(h.pageid, (ids.get(h.pageid) || 0) + 1);
    });
    // si ninguna frase exacta aparece, probar con palabras clave en algunas consultas
    if (!ids.size) {
      await pool(queries.slice(0, 4), 2, async (q) => {
        const j = await getJSON(`${API.wiki(lang)}?action=query&list=search&format=json&origin=*&srlimit=2&srsearch=${encodeURIComponent(q.keywords)}`);
        for (const h of j?.query?.search || []) ids.set(h.pageid, (ids.get(h.pageid) || 0) + 1);
      });
    }
    const top = [...ids.entries()].sort((a, b) => b[1] - a[1]).slice(0, cap).map(([id]) => id);
    const sources = [];
    await pool(top, 3, async (id) => {
      const j = await getJSON(`${API.wiki(lang)}?action=query&prop=extracts&explaintext=1&exsectionformat=plain&format=json&origin=*&pageids=${id}`);
      const pg = j?.query?.pages?.[id];
      if (pg?.extract) sources.push({ id: 'wp' + id, title: pg.title, url: `https://${lang}.wikipedia.org/?curid=${id}`, type: 'Wikipedia', text: pg.extract });
    });
    return { sources, ok };
  }

  async function verifyRefs(refs, onStep) {
    const out = [];
    await pool(refs, 2, async (r, k) => {
      let status = 'nf', found = null;
      if (r.doi) {
        const j = await getJSON(`${API.crossref}/${encodeURIComponent(r.doi)}`);
        if (j?.message) {
          found = j.message;
          const t = (found.title || [])[0] || '';
          status = !r.title || C.titleSim(r.title, t) >= 0.5 ? 'ok' : 'mismatch';
        } else status = 'baddoi';
      }
      if (!found && r.title) {
        const j = await getJSON(`${API.crossref}?rows=1&select=DOI,title,issued&query.bibliographic=${encodeURIComponent(r.raw.slice(0, 300))}`);
        const it = j?.message?.items?.[0];
        if (it && C.titleSim(r.title, (it.title || [])[0]) >= 0.6) { found = it; status = status === 'baddoi' ? 'baddoi' : 'ok'; }
      }
      out[k] = { ...r, status, foundTitle: found ? (found.title || [])[0] : null, foundDoi: found?.DOI || null };
      onStep();
    });
    return out;
  }

  // ---------- Flujo principal ----------
  function log(msg) { $('log').textContent = msg; }
  function setBar(p) { $('bar').style.width = Math.min(100, p) + '%'; }
  const opt = () => ({
    depth: document.querySelector('input[name=depth]:checked').value,
    oa: $('srcOA').checked, wp: $('srcWP').checked, cr: $('srcCR').checked,
    excludeQuotes: $('exQ').checked, excludeBiblio: $('exB').checked, minRun: +$('minRun').value
  });

  async function run() {
    const o = opt();
    const D = DEPTH[o.depth];
    $('go').disabled = true; state.bytes = 0; state.calls = 0; setBar(2);
    try {
      log('Leyendo el documento…');
      let doc;
      if (state.file) doc = { name: state.file.name, size: state.file.size, ...(await readFile(state.file)) };
      else {
        const t = $('paste').value;
        doc = { name: 'Texto pegado', size: t.length, text: t, hash: await C.sha256Hex(t), hidden: null, kind: 'Texto pegado' };
      }
      const cl = C.cleanText(doc.text);
      const text = cl.text;
      if (C.tokenize(text).length < 50) throw new Error(doc.kind === 'PDF' ? 'El PDF casi no tiene texto. Puede ser un PDF escaneado (imagen); esta versión aún no lee imágenes.' : 'El documento es demasiado corto para analizarlo (mínimo 50 palabras).');
      setBar(8);

      const sources = [];
      for (const f of state.others) {
        log('Leyendo ' + f.name + '…');
        try { const d = await readFile(f); sources.push({ id: 'loc:' + f.name, title: f.name, type: 'Trabajo comparado', text: C.cleanText(d.text).text }); } catch (e) { /* se omite */ }
      }

      const lang = C.detectLang(text);
      const queries = C.selectQueries(text, D.q, o);
      const total = (o.oa ? queries.length : 0) + (o.wp ? queries.length : 0) + 1;
      let done = 0;
      const step = () => { done++; setBar(10 + (done / total) * 60); };
      const reach = { oa: null, wp: null };
      if (o.oa) { log(`Buscando en artículos científicos (${queries.length} consultas)…`); const r = await searchOpenAlex(queries, step); sources.push(...r.sources); reach.oa = r.ok; }
      if (o.wp) { log('Buscando en Wikipedia…'); const r = await searchWikipedia(queries, lang, D.wiki, step); sources.push(...r.sources); reach.wp = r.ok; }

      log(`Comparando con ${sources.length} fuentes…`); setBar(72);
      await new Promise((r) => setTimeout(r, 30));
      const rep = C.analyze(text, sources, o);

      let refs = [];
      if (o.cr) {
        const list = C.extractReferences(text).slice(0, D.refs);
        if (list.length) { log(`Verificando ${list.length} referencias…`); let k = 0; refs = await verifyRefs(list, () => setBar(75 + (++k / list.length) * 20)); }
      }
      setBar(98);
      const meta = { date: new Date(), lang, queries: queries.length, sourcesChecked: sources.length, reach, opts: o, bytes: state.bytes, calls: state.calls };
      const fingerprint = await C.sha256Hex(JSON.stringify({ doc: doc.hash, sim: rep.similarity, segs: rep.segments, refs: refs.map((r) => r.status), v: C.VERSION, d: meta.date.toISOString() }));
      render(doc, text, cl.integrity, rep, refs, meta, fingerprint);
      setBar(100); log('Listo. Revisa el informe abajo.');
      $('report').scrollIntoView({ behavior: 'smooth' });
    } catch (e) {
      log('⚠ ' + e.message); setBar(0);
    } finally { $('go').disabled = false; }
  }

  // ---------- Informe ----------
  function level(p) { return p < 10 ? ['ok', 'Baja'] : p < 25 ? ['warn', 'Revisar'] : ['bad', 'Alta']; }
  function highlight(text, rep) {
    const marks = [...rep.segments.map((s) => ({ ...s, k: 'm' })), ...rep.paraphrases.map((s) => ({ ...s, k: 'p' }))].sort((a, b) => a.start - b.start);
    let out = '', pos = 0;
    for (const m of marks) {
      if (m.start < pos) continue;
      out += esc(text.slice(pos, m.start));
      const h = HUES[(m.src - 1) % HUES.length];
      out += `<mark class="${m.k === 'p' ? 'para' : ''}" data-src="${m.src}" style="--h:${h}" title="${m.k === 'p' ? 'Posible paráfrasis de la fuente ' : 'Coincide con la fuente '}${m.src}">${esc(text.slice(m.start, m.end))}<sup>${m.src}</sup></mark>`;
      pos = m.end;
    }
    return out + esc(text.slice(pos));
  }
  function alertsHtml(integ, hidden, refs, meta) {
    const a = [];
    if (integ.homoglyphWords) a.push(['bad', `${pl(integ.homoglyphWords, 'palabra', 'palabras')} con letras de otro alfabeto`, `Letras cirílicas o griegas que imitan letras latinas, un truco común para burlar verificadores. Ejemplos: ${integ.homoglyphSamples.map(esc).join(', ')}. Se corrigieron antes de comparar.`]);
    if (integ.invisibleInWords) a.push(['bad', `${pl(integ.invisibleInWords, 'carácter invisible', 'caracteres invisibles')} dentro de palabras`, 'Caracteres de ancho cero que parten palabras para que no coincidan. Se eliminaron antes de comparar.']);
    else if (integ.invisible > 3) a.push(['warn', `${integ.invisible} caracteres invisibles`, 'Pueden venir de copiar y pegar desde la web. Se eliminaron.']);
    if (integ.oddSpaces > 20) a.push(['warn', `${integ.oddSpaces} espacios no comunes`, 'Espacios de ancho especial que a veces se usan para alterar el texto.']);
    if (hidden && hidden.vanish + hidden.white + hidden.tiny > 0) {
      const parts = [hidden.vanish && `${hidden.vanish} caracteres ocultos`, hidden.white && `${hidden.white} en letra blanca`, hidden.tiny && `${hidden.tiny} en letra diminuta`].filter(Boolean).join(', ');
      a.push(['bad', 'Texto escondido en el Word', `${parts}. No se ve al leer, pero altera los verificadores. Muestras: «${hidden.samples.map(esc).join('» · «')}».`]);
    }
    const fake = refs.filter((r) => r.status === 'baddoi' || r.status === 'mismatch').length;
    if (fake) a.push(['bad', `${pl(fake, 'referencia', 'referencias')} con DOI inexistente o que no corresponde`, 'Revisa la tabla de referencias. Puede ser un error de copia o una cita inventada.']);
    if (meta.reach.oa === 0 || meta.reach.wp === 0) a.push(['warn', 'Sin conexión con algunas fuentes', 'No se pudieron consultar todas las fuentes en línea. El índice puede estar incompleto: repite el análisis con mejor conexión.']);
    if (!a.length) a.push(['ok', 'Sin alteraciones detectadas', 'No se encontraron letras de otros alfabetos, caracteres invisibles ni texto escondido.']);
    return a.map(([k, t, d]) => `<div class="alert ${k}"><b>${t}</b><span class="small">${d}</span></div>`).join('');
  }
  const REF = { ok: ['ok', 'Encontrada'], mismatch: ['bad', 'DOI de otro trabajo'], baddoi: ['bad', 'DOI no existe'], nf: ['warn', 'No encontrada'] };

  function render(doc, text, integ, rep, refs, meta, fp) {
    const [lk, lt] = level(rep.similarity);
    const dateStr = meta.date.toLocaleString('es-DO', { dateStyle: 'long', timeStyle: 'short' });
    const srcList = rep.sources.map((s) => `<li data-src="${s.n}"><span class="n" style="--h:${HUES[(s.n - 1) % HUES.length]}">${s.n}</span>
      <span><b>${esc(s.title || 'Sin título')}</b>${s.year ? ' (' + esc(s.year) + ')' : ''}<br><span class="small mute">${esc(s.type || '')}${s.paraphrases ? ' · ' + s.paraphrases + (s.paraphrases === 1 ? ' posible paráfrasis' : ' posibles paráfrasis') : ''}</span>
      ${s.url ? `<br><a class="small" href="${esc(s.url)}" target="_blank" rel="noopener">Abrir fuente</a>` : ''}</span><span class="p">${s.pct} %</span></li>`).join('');
    const refRows = refs.map((r) => { const [k, t] = REF[r.status]; return `<tr><td>${esc(r.raw)}</td><td><span class="tag ${k}">${t}</span>${r.foundDoi ? `<br><a class="small" href="https://doi.org/${esc(r.foundDoi)}" target="_blank" rel="noopener">${esc(r.foundDoi)}</a>` : ''}</td></tr>`; }).join('');
    $('reportInner').innerHTML = `
      <h2 style="font-size:clamp(28px,4vw,40px)">Informe de originalidad</h2>
      <p class="mute">${esc(doc.name)} · ${dateStr}</p>
      <div class="top">
        <div class="score">
          <div class="small mute">Índice de similitud</div>
          <div class="big">${rep.similarity}<span style="font-size:.45em"> %</span></div>
          <span class="lvl ${lk}">${lt}</span>
          <div class="kv">
            <span>Palabras analizadas</span><b>${rep.totalWords.toLocaleString('es-DO')}</b>
            <span>Palabras coincidentes</span><b>${rep.matchedWords.toLocaleString('es-DO')}</b>
            <span>Posibles paráfrasis</span><b>${rep.paraphraseCount}</b>
            <span>Excluidas (citas, bibliografía)</span><b>${rep.excludedWords.toLocaleString('es-DO')}</b>
            <span>Fuentes revisadas</span><b>${meta.sourcesChecked}</b>
          </div>
        </div>
        <div class="alerts">${alertsHtml(integ, doc.hidden, refs, meta)}</div>
      </div>
      <section class="part"><h3>Fuentes con coincidencias</h3>
        ${rep.sources.length ? `<ul class="srcs" id="srcs">${srcList}</ul>` : '<p class="mute">No se encontraron coincidencias en las fuentes revisadas.</p>'}
      </section>
      <section class="part"><h3>Documento</h3>
        <p class="small mute">Resaltado: texto que coincide. Subrayado punteado: posible paráfrasis. El número indica la fuente.</p>
        <div class="doc" id="docView">${highlight(text, rep)}</div>
      </section>
      ${refs.length ? `<section class="part"><h3>Referencias bibliográficas (${refs.length})</h3>
        <p class="small mute">«No encontrada» no significa inventada: libros, leyes y documentos locales muchas veces no están en Crossref. Revísalas a mano.</p>
        <table class="stack"><thead><tr><th>Referencia</th><th>Resultado</th></tr></thead><tbody>${refRows}</tbody></table></section>` : ''}
      <section class="part cert"><h3>Constancia del análisis</h3>
        <dl>
          <dt>Documento</dt><dd>${esc(doc.name)} (${esc(doc.kind)}${doc.pages ? ', ' + doc.pages + ' páginas' : ''})</dd>
          <dt>Huella del documento (SHA-256)</dt><dd class="mono">${doc.hash}</dd>
          <dt>Fecha</dt><dd>${dateStr}</dd>
          <dt>Resultado</dt><dd>${rep.similarity} % de similitud · ${rep.paraphraseCount} posibles paráfrasis</dd>
          <dt>Configuración</dt><dd>Profundidad ${esc(meta.opts.depth)} · ${meta.queries} consultas · mínimo ${meta.opts.minRun} palabras · citas ${meta.opts.excludeQuotes ? 'excluidas' : 'incluidas'} · bibliografía ${meta.opts.excludeBiblio ? 'excluida' : 'incluida'}</dd>
          <dt>Huella del informe</dt><dd class="mono">${fp}</dd>
          <dt>Herramienta</dt><dd>Cotejo ${C.VERSION}, creada por ${C.AUTHOR} (código abierto)</dd>
        </dl>
        <p class="small mute">La huella del documento permite comprobar que el archivo entregado es el mismo que se analizó: si se cambia una sola letra, la huella cambia. Esta constancia es generada por el propio usuario; para valor oficial debe emitirla la institución.</p>
      </section>
      <div class="actions part"><button id="dl" class="pri">Descargar informe</button><button id="pr">Imprimir o guardar PDF</button><button id="again">Analizar otro documento</button></div>`;
    $('report').style.display = 'block';
    $('srcs')?.addEventListener('click', (e) => {
      const li = e.target.closest('li'); if (!li || e.target.closest('a')) return;
      const m = $('docView').querySelector(`mark[data-src="${li.dataset.src}"]`);
      if (m) m.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    $('dl').onclick = () => download(doc.name);
    $('pr').onclick = () => window.print();
    $('again').onclick = () => { window.scrollTo({ top: 0, behavior: 'smooth' }); };
  }

  function download(name) {
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n');
    const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Informe Cotejo — ${esc(name)}</title><style>${css}#report{display:block}.actions{display:none}</style></head><body><section id="report" class="band">${$('reportInner').innerHTML}</section></body></html>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.download = 'Informe Cotejo - ' + name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} ._-]/gu, '') + '.html';
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- Eventos ----------
  const drop = $('drop');
  const setFile = (f) => { if (!f) return; state.file = f; $('fileName').textContent = '✓ ' + f.name + ' (' + Math.max(1, Math.round(f.size / 1024)) + ' KB)'; refresh(); };
  const refresh = () => { $('go').disabled = !(state.file || $('paste').value.trim().length > 200); };
  drop.addEventListener('click', () => $('file').click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); setFile(e.dataTransfer.files[0]); });
  $('file').addEventListener('change', (e) => setFile(e.target.files[0]));
  $('paste').addEventListener('input', () => { if ($('paste').value.trim()) { state.file = null; $('fileName').textContent = ''; } refresh(); });
  $('others').addEventListener('change', (e) => { state.others = [...e.target.files]; $('othersList').textContent = state.others.map((f) => f.name).join(' · '); });
  $('go').addEventListener('click', run);

  // ---------- App instalable (PWA) ----------
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('install').style.display = 'inline-block'; });
  $('install').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; $('install').style.display = 'none'; });
}
