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
  assert.strictEqual(refs.length, 3);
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
  assert.strictEqual(d.text, 'Texto visible normal.\n\n\n y esto se ve & bien');
  assert.ok(d.hidden.vanish > 0 && d.hidden.white > 0 && d.hidden.tiny > 0);
  assert.strictEqual(d.hidden.samples.length, 3);
});

test('selecciona frases de búsqueda repartidas y fuera de la bibliografía', () => {
  const doc = [F.ORIGINAL, F.COPIA, F.PARAFRASIS, F.BIBLIO].join('\n');
  const q = C.selectQueries(doc, 10);
  assert.ok(q.length >= 3);
  const bib = C.findBiblioStart(doc);
  assert.ok(q.every((x) => x.start < bib));
  assert.ok(q.every((x) => x.phrase.split(' ').length === 8));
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
