const test = require('node:test');
const assert = require('node:assert');
const C = require('../engine.js');
const F = require('./fixtures.js');

const SOURCES = [
  { id: 'wiki', title: 'Aprendizaje móvil', type: 'Wikipedia', url: 'https://es.wikipedia.org/?curid=1', text: F.FUENTE_WIKI },
  { id: 'art', title: 'Deserción escolar en el Caribe', type: 'Artículo', url: 'https://doi.org/10.1/x', text: F.FUENTE_ARTICULO }
];

test('un texto original da 0 % de similitud', () => {
  const r = C.analyze(F.ORIGINAL, SOURCES);
  assert.strictEqual(r.similarity, 0);
  assert.strictEqual(r.sources.length, 0);
});

test('detecta un párrafo copiado y lo atribuye a la fuente correcta', () => {
  const doc = F.ORIGINAL + '\n' + F.COPIA;
  const r = C.analyze(doc, SOURCES);
  const copyWords = C.tokenize(F.COPIA).length;
  assert.ok(r.matchedWords >= copyWords - 1, 'marcadas ' + r.matchedWords + ' de ' + copyWords);
  assert.ok(r.matchedWords <= copyWords, 'no debe marcar texto original');
  assert.strictEqual(r.sources[0].id, 'wiki');
  const marked = doc.slice(r.segments[0].start, r.segments[0].end);
  assert.match(marked, /conectividad limitada/);
});

test('una frase hecha corta no cuenta como coincidencia', () => {
  const src = [{ id: 'x', title: 'x', text: 'Se puede afirmar que el objetivo fue alcanzado según el informe final del proyecto anterior.' }];
  const r = C.analyze(F.FRASE_COMUN, src);
  assert.strictEqual(r.similarity, 0);
});

test('limpia letras cirílicas y espacios invisibles y aun así detecta la copia', () => {
  const { text, integrity } = C.cleanText(F.COPIA_DISFRAZADA);
  assert.ok(integrity.homoglyphWords >= 4, 'palabras alteradas: ' + integrity.homoglyphWords);
  assert.strictEqual(integrity.invisible, 1);
  assert.strictEqual(integrity.invisibleInWords, 1);
  const r = C.analyze(text, SOURCES);
  assert.ok(r.similarity > 80, 'similitud ' + r.similarity);
});

test('sin limpieza la copia disfrazada se escaparía (justifica el limpiador)', () => {
  const r = C.analyze(F.COPIA_DISFRAZADA, SOURCES);
  assert.ok(r.similarity < 80, 'similitud sin limpiar ' + r.similarity);
});

test('detecta paráfrasis por reordenamiento de ideas', () => {
  const r = C.analyze(F.ORIGINAL + '\n' + F.PARAFRASIS, SOURCES);
  assert.strictEqual(r.paraphraseCount, 1);
  assert.strictEqual(r.sources[0].id, 'wiki');
});

test('las citas entre comillas se excluyen si se pide, y cuentan si no', () => {
  const doc = F.ORIGINAL + '\n' + F.CITA;
  const con = C.analyze(doc, SOURCES, { excludeQuotes: true });
  const sin = C.analyze(doc, SOURCES, { excludeQuotes: false });
  assert.strictEqual(con.similarity, 0);
  assert.ok(sin.similarity > 10);
  assert.strictEqual(con.exclusions.quotes, 1);
});

test('la bibliografía se excluye del cálculo', () => {
  const doc = F.ORIGINAL + '\n' + F.COPIA + '\n' + F.BIBLIO;
  const r = C.analyze(doc, SOURCES);
  assert.ok(r.exclusions.biblio);
  assert.ok(r.excludedWords > 30);
});

test('extrae referencias, DOI y títulos', () => {
  const refs = C.extractReferences(F.ORIGINAL + '\n' + F.COPIA + '\n' + F.COPIA + '\n' + F.BIBLIO);
  assert.strictEqual(refs.length, 5);
  assert.strictEqual(refs[0].doi, '10.1234/rde.2019.0045');
  assert.strictEqual(refs[0].title, 'Aprendizaje móvil en contextos rurales');
  assert.strictEqual(refs[2].doi, '10.1016/j.compedu.2020.103845');
  assert.strictEqual(refs[1].doi, null);
});

test('similitud de títulos tolera mayúsculas y tildes', () => {
  assert.ok(C.titleSim('Aprendizaje móvil en contextos rurales', 'APRENDIZAJE MOVIL EN CONTEXTOS RURALES') > 0.95);
  assert.ok(C.titleSim('Aprendizaje móvil en contextos rurales', 'Climate change and coral reefs') < 0.2);
});

test('Word: separa el texto oculto, blanco y diminuto', () => {
  const xml = '<w:document><w:body>' +
    '<w:p><w:r><w:t>Texto visible normal.</w:t></w:r></w:p>' +
    '<w:p><w:r><w:rPr><w:vanish/></w:rPr><w:t>oculto con formato</w:t></w:r></w:p>' +
    '<w:p><w:r><w:rPr><w:color w:val="FFFFFF"/></w:rPr><w:t>palabras en blanco</w:t></w:r></w:p>' +
    '<w:p><w:r><w:rPr><w:sz w:val="2"/></w:rPr><w:t>letra diminuta</w:t></w:r><w:r><w:t xml:space="preserve"> y esto se ve &amp; bien</w:t></w:r></w:p>' +
    '</w:body></w:document>';
  const d = C.parseDocxXml(xml);
  assert.strictEqual(d.text, 'Texto visible normal.\n \n \n  y esto se ve & bien');
  assert.ok(d.hidden.vanish > 0 && d.hidden.white > 0 && d.hidden.tiny > 0);
  assert.strictEqual(d.hidden.samples.length, 3);
});

test('selecciona frases de búsqueda repartidas y fuera de la bibliografía', () => {
  const doc = [F.ORIGINAL, F.COPIA, F.PARAFRASIS, F.BIBLIO].join('\n');
  const q = C.selectQueries(doc, 10);
  assert.ok(q.length >= 3);
  const bib = C.findBiblioStart(doc);
  assert.ok(q.every((x) => x.start < bib));
  assert.ok(q.every((x) => x.phrase.split(' ').length === 7));
});

test('detecta idioma', () => {
  assert.strictEqual(C.detectLang(F.FUENTE_WIKI), 'es');
  assert.strictEqual(C.detectLang('The results of the study show that the students were able to learn with their phones.'), 'en');
});

test('resumen de OpenAlex desde índice invertido', () => {
  assert.strictEqual(C.abstractFromInverted({ hola: [0], mundo: [1, 3], feliz: [2] }), 'hola mundo feliz mundo');
});

test('huella SHA-256 conocida', async () => {
  assert.strictEqual(await C.sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('rendimiento: tesis de ~40 000 palabras contra 20 fuentes en menos de 3 s', () => {
  const big = Array.from({ length: 1200 }, (_, i) => F.ORIGINAL.replace('veinticuatro', 'n' + i)).join('\n') + '\n' + F.COPIA;
  const srcs = Array.from({ length: 20 }, (_, i) => ({ id: 's' + i, title: 't', text: F.FUENTE_WIKI.repeat(40) + ' variante ' + i }));
  const t0 = Date.now();
  const r = C.analyze(big, srcs);
  const ms = Date.now() - t0;
  assert.ok(r.totalWords > 35000, 'palabras ' + r.totalWords);
  assert.ok(ms < 3000, 'tardó ' + ms + ' ms');
  assert.ok(r.matchedWords >= 20);
});

test('una cita entre comillas excluida no se marca como paráfrasis', () => {
  const r = C.analyze(F.ORIGINAL + '\n' + F.CITA, SOURCES, { excludeQuotes: true });
  assert.strictEqual(r.paraphraseCount, 0);
});

// ---------- v0.2 ----------
test('ubica el tramo copiado dentro de la fuente (comparación lado a lado)', () => {
  const doc = F.ORIGINAL + '\n' + F.COPIA;
  const r = C.analyze(doc, SOURCES);
  const sg = r.segments[0];
  const srcTxt = F.FUENTE_WIKI.slice(sg.srcStart, sg.srcEnd);
  assert.match(srcTxt, /^Diversos estudios/);
  assert.match(srcTxt, /sincrónicos$/);
});

test('distingue coincidencias citadas de las que no tienen cita', () => {
  const citada = F.COPIA.replace(/\.$/, ' (Gómez, 2021).');
  const r1 = C.analyze(F.ORIGINAL + '\n' + citada, SOURCES);
  const r2 = C.analyze(F.ORIGINAL + '\n' + F.COPIA, SOURCES);
  assert.ok(r1.segments[0].cited && r1.uncitedWords === 0, 'debe contar como citada');
  assert.ok(!r2.segments[0].cited && r2.uncitedSimilarity === r2.similarity);
});

test('cita numérica estilo IEEE también cuenta como citada', () => {
  const r = C.analyze(F.ORIGINAL + '\n' + F.COPIA.replace(/\.$/, ' [3].'), SOURCES);
  assert.ok(r.segments[0].cited);
});

test('tramos confirmados en texto completo cuentan aunque la fuente no traiga texto', () => {
  const doc = F.ORIGINAL + '\n' + F.COPIA;
  const a = doc.indexOf('Diversos'), b = a + F.COPIA.length;
  const r = C.analyze(doc, [{ id: 'W9', title: 'Artículo', fixed: [[a, b]] }]);
  assert.ok(r.matchedWords >= 25);
  assert.strictEqual(r.segments[0].kind, 'fulltext');
});

test('mapa por oraciones marca original, copiado y paráfrasis', () => {
  const r = C.analyze([F.ORIGINAL, F.COPIA, F.PARAFRASIS].join('\n'), SOURCES);
  const kinds = new Set(r.map.map((m) => m.kind));
  assert.ok(kinds.has('original') && kinds.has('uncited') && kinds.has('paraphrase'), [...kinds].join(','));
});

test('excluye citas en bloque (rango indicado desde Word)', () => {
  const doc = F.ORIGINAL + '\n' + F.COPIA;
  const a = doc.indexOf('Diversos');
  const r = C.analyze(doc, SOURCES, { blockQuotes: [[a, doc.length]] });
  assert.strictEqual(r.similarity, 0);
});

test('Word: notas al pie, cuadros de texto, estilos ocultos y citas en bloque', () => {
  const long = Array.from({ length: 45 }, (_, i) => 'palabra' + i).join(' ');
  const doc = '<w:body>' +
    '<w:p><w:r><w:t>Cuerpo principal.</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:ind w:left="720"/></w:pPr><w:r><w:t>' + long + '</w:t></w:r></w:p>' +
    '<w:p><w:r><w:rPr><w:rStyle w:val="Oculto"/></w:rPr><w:t>secreto</w:t></w:r></w:p>' +
    '<w:p><w:r><mc:AlternateContent><mc:Choice><w:drawing><w:txbxContent><w:p><w:r><w:t>Texto en cuadro</w:t></w:r></w:p></w:txbxContent></w:drawing></mc:Choice><mc:Fallback><w:pict><w:txbxContent><w:p><w:r><w:t>Texto en cuadro</w:t></w:r></w:p></w:txbxContent></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>' +
    '</w:body>';
  const styles = '<w:styles><w:style w:type="character" w:styleId="Oculto"><w:name w:val="Oculto"/><w:rPr><w:vanish/></w:rPr></w:style></w:styles>';
  const foot = '<w:footnotes><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:t>---</w:t></w:r></w:p></w:footnote><w:footnote w:id="1"><w:p><w:r><w:t>Nota al pie copiada.</w:t></w:r></w:p></w:footnote></w:footnotes>';
  const d = C.parseDocx({ document: doc, styles, footnotes: foot });
  assert.match(d.text, /Nota al pie copiada/);
  assert.doesNotMatch(d.text, /---/);
  assert.strictEqual((d.text.match(/Texto en cuadro/g) || []).length, 1, 'cuadro de texto una sola vez');
  assert.doesNotMatch(d.text, /secreto/);
  assert.ok(d.hidden.vanish > 0);
  assert.strictEqual(d.blockQuotes.length, 1);
  assert.strictEqual(d.text.slice(d.blockQuotes[0][0], d.blockQuotes[0][1]), long);
  assert.strictEqual(d.parts.notes, 1);
  assert.strictEqual(d.parts.textboxes, 1);
});

test('los nombres de instituciones no cuentan como copia', () => {
  const src = [{ id: 'x', title: 'x', text: 'Docentes del Instituto Superior de Formación Docente Salomé Ureña participaron en el estudio nacional.' }];
  const r = C.analyze('El cuestionario se aplicó a estudiantes del Instituto Superior de Formación Docente Salomé Ureña en 2026 para medir actitudes.', src);
  assert.strictEqual(r.similarity, 0);
  const r2 = C.analyze(F.ORIGINAL + '\n' + F.COPIA, SOURCES);
  assert.ok(r2.matchedWords >= 25, 'una copia normal sigue contando');
});

test('la sangría francesa de las referencias no se toma como cita en bloque', () => {
  const long = Array.from({ length: 45 }, (_, i) => 'ref' + i).join(' ');
  const d = C.parseDocx('<w:p><w:pPr><w:ind w:left="720" w:hanging="720"/></w:pPr><w:r><w:t>' + long + '</w:t></w:r></w:p>');
  assert.strictEqual(d.blockQuotes.length, 0);
});

test('el texto en blanco entre palabras deja un espacio (no pega palabras)', () => {
  const xml = '<w:p><w:r><w:t>uno</w:t></w:r><w:r><w:rPr><w:color w:val="FFFFFF"/></w:rPr><w:t>x</w:t></w:r><w:r><w:t>dos</w:t></w:r></w:p>';
  assert.strictEqual(C.parseDocx(xml).text, 'uno dos');
});

test('detecta español, inglés, portugués y francés', () => {
  assert.strictEqual(C.detectLang('A fotossíntese é o processo pelo qual as plantas não usam o solo para obter os nutrientes da luz.'), 'pt');
  assert.strictEqual(C.detectLang('La photosynthèse est le processus par lequel les plantes utilisent la lumière pour produire du sucre dans les feuilles.'), 'fr');
  assert.strictEqual(C.detectLang(F.FUENTE_WIKI), 'es');
});

test('cita APA 7: artículo con DOI y Wikipedia', () => {
  const a = C.formatAPA({ authors: ['Yann LeCun', 'Yoshua Bengio', 'Geoffrey Hinton'], year: 2015, title: 'Deep learning', container: 'Nature', volume: 521, issue: 7553, pages: '436-444', doi: 'https://doi.org/10.1038/nature14539' }, 'en');
  assert.strictEqual(a.text, 'LeCun, Y., Bengio, Y., & Hinton, G. (2015). Deep learning. Nature, 521(7553), 436-444. https://doi.org/10.1038/nature14539');
  assert.match(a.html, /<i>Nature, 521<\/i>\(7553\)/);
  const w = C.formatAPA({ type: 'wikipedia', title: 'Fotosíntesis', url: 'https://es.wikipedia.org/?curid=1' }, 'es');
  assert.strictEqual(w.text, 'Fotosíntesis. (s.f.). En Wikipedia. https://es.wikipedia.org/?curid=1');
  assert.strictEqual(C.formatAPA({ authors: [{ given: 'María José', family: 'de la Cruz' }], year: 2020, title: 'T' }).text, 'de la Cruz, M. J. (2020). T.');
});

test('candidatas: frases de 7 palabras sin números ni paréntesis', () => {
  const c = C.candidates('Según el informe (MINERD, 2020) los estudiantes de zonas rurales tienen menos acceso a internet que los de zonas urbanas del país. ' + F.FUENTE_WIKI);
  assert.ok(c.length >= 4);
  assert.ok(c.every((x) => !/[()\d]/.test(x.phrase)));
  assert.ok(c.every((x) => x.phrase2 === null || x.phrase2 !== x.phrase));
});

test('modo grupo: detecta el par de trabajos copiados', () => {
  const g = C.compareGroup([
    { name: 'ana.docx', text: F.ORIGINAL + '\n' + F.COPIA },
    { name: 'beto.docx', text: 'Trabajo distinto. ' + F.COPIA + ' Y algo más de texto propio sobre otra cosa.' },
    { name: 'carla.docx', text: F.FUENTE_ARTICULO }
  ]);
  assert.ok(g[0].with.find((w) => w.j === 1).pct > 20);
  assert.strictEqual(g[2].similarity, 0);
});
