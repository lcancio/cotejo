import json, re, os, unicodedata, subprocess, time, urllib.request
from urllib.parse import urlparse, parse_qs, unquote
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
NM = next(d for d in [os.path.join(HERE, 'node_modules'), os.path.join(ROOT, 'node_modules')] if os.path.isdir(os.path.join(d, 'jszip')))
F = json.load(open('fx.json'))

def norm(s):
    s = unicodedata.normalize('NFKD', s.lower())
    s = ''.join(c for c in s if not unicodedata.combining(c))
    return ' '.join(re.findall(r"[\w'’-]+", s))
def inv(text):
    d = {}
    for i, w in enumerate(text.split()): d.setdefault(w, []).append(i)
    return d
def phrases(q): return re.findall(r'"([^"]+)"', q)
def any_in(q, text): t = norm(text); return any(norm(p) in t for p in phrases(q))

W1 = {'id': 'https://openalex.org/W1', 'doi': 'https://doi.org/10.9/des', 'display_name': 'Deserción escolar en el Caribe', 'publication_year': 2022,
      'abstract_inverted_index': inv(F['FUENTE_ARTICULO']), 'authorships': [{'author': {'display_name': 'Ana María Pérez'}}],
      'primary_location': {'source': {'display_name': 'Revista Caribeña de Educación'}}, 'biblio': {'volume': '4', 'issue': '2', 'first_page': '10', 'last_page': '25'}}
W3 = {'id': 'https://openalex.org/W3', 'doi': 'https://doi.org/10.9/eval', 'display_name': 'Evaluación formativa en escuelas públicas', 'publication_year': 2021,
      'abstract_inverted_index': inv('Estudio sobre prácticas de evaluación en el aula.'), 'authorships': [{'author': {'display_name': 'Carlos Gómez'}}],
      'primary_location': {'source': {'display_name': 'Educación y Sociedad'}}, 'biblio': {}}
calls = {'oa_tabs': 0, 'oa_full': 0, 'doaj': 0, 'wp': 0, 'cr': 0}
H = {'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'x-ratelimit-remaining-usd, x-ratelimit-cost-usd'}
def handler(route):
    u = route.request.url
    if 'cdnjs.cloudflare.com' in u:
        path = {'jszip.min.js': NM + '/jszip/dist/jszip.min.js', 'pdf.min.js': NM + '/pdfjs-dist/build/pdf.min.js', 'pdf.worker.min.js': NM + '/pdfjs-dist/build/pdf.worker.min.js'}[u.rsplit('/', 1)[1]]
        return route.fulfill(path=path, content_type='application/javascript', headers={'Access-Control-Allow-Origin': '*'})
    if 'fonts.googleapis.com' in u or 'fonts.gstatic.com' in u:
        return route.fulfill(body='', content_type='text/css')
    if 'api.openalex.org' in u:
        q = parse_qs(urlparse(u).query); flt = q.get('filter', [''])[0]
        hdr = dict(H, **{'x-ratelimit-remaining-usd': '0.05', 'x-ratelimit-cost-usd': '0.001'})
        if flt.startswith('title_and_abstract.search:'):
            calls['oa_tabs'] += 1
            res = [W1] if any_in(flt, F['FUENTE_ARTICULO']) else []
        elif flt.startswith('fulltext.search:'):
            calls['oa_full'] += 1
            m = re.search(r',ids\.openalex:(\w+)$', flt)
            res = [W3] if any_in(flt, F['TEXTO_COMPLETO']) and (not m or m.group(1) == 'W3') else []
        else: res = []
        return route.fulfill(json={'meta': {'count': len(res)}, 'results': res}, headers=hdr)
    if 'doaj.org' in u:
        calls['doaj'] += 1
        q = unquote(urlparse(u).path.split('/articles/', 1)[1])
        res = [{'id': 'dj1', 'bibjson': {'title': 'Bibliotecas comunitarias', 'year': '2014', 'abstract': F['RESUMEN_DOAJ'], 'author': [{'name': 'José Rodríguez'}], 'journal': {'title': 'Revista Bioagro', 'volume': '2'}, 'identifier': [{'type': 'doi', 'id': '10.4780/x'}]}}] if any_in(q, F['RESUMEN_DOAJ']) else []
        return route.fulfill(json={'total': len(res), 'results': res}, headers=H)
    if 'wikipedia.org' in u:
        calls['wp'] += 1
        q = parse_qs(urlparse(u).query)
        if q.get('list') == ['search']:
            assert len(q['srsearch'][0]) <= 300, 'consulta de Wikipedia demasiado larga'
            return route.fulfill(json={'query': {'search': [{'pageid': 77, 'title': 'Aprendizaje móvil'}] if any_in(q['srsearch'][0], F['FUENTE_WIKI']) else []}}, headers=H)
        return route.fulfill(json={'query': {'pages': {'77': {'pageid': 77, 'title': 'Aprendizaje móvil', 'extract': F['FUENTE_WIKI']}}}}, headers=H)
    if 'api.datacite.org' in u:
        if 'zenodo.555' in unquote(u): return route.fulfill(json={'data': {'attributes': {'titles': [{'title': 'Percepción docente sobre IA'}]}}}, headers=H)
        return route.fulfill(status=404, json={'errors': [{'status': '404'}]}, headers=H)
    if 'api.crossref.org' in u:
        if '/works/10.5281' in unquote(u): return route.fulfill(status=404, body='Resource not found.', headers=H)
        if '/works/10.6018' in unquote(u): return route.fulfill(json={'message': {'DOI': '10.6018/a.1', 'title': ['Validation of the Spanish version of the Technostress Scale'], 'author': [{'family': 'Salazar-Concha'}], 'issued': {'date-parts': [[2022]]}}}, headers=H)
        calls['cr'] += 1
        if '/works/10.1016' in unquote(u): return route.fulfill(json={'message': {'DOI': '10.1016/j.compedu.2020.103845', 'title': ['Mobile learning in rural schools']}}, headers=H)
        if '/works/10.1234' in unquote(u): return route.fulfill(status=404, body='Resource not found.', headers=H)
        if 'query.bibliographic' in u:
            if 'Deserci' in unquote(u): return route.fulfill(json={'message': {'items': [{'DOI': '10.5555/des', 'title': ['Deserción escolar en el Caribe: un análisis longitudinal']}]}}, headers=H)
            return route.fulfill(json={'message': {'items': [{'DOI': '10.5555/zzz', 'title': ['Unrelated title about chemistry']}]}}, headers=H)
    return route.abort()

fails = []
def check(name, cond):
    print(('PASS ' if cond else 'FAIL ') + name)
    if not cond: fails.append(name)
def page(b, vw=(1280, 900), offline=False):
    pg = b.new_page(viewport={'width': vw[0], 'height': vw[1]}, locale='es-DO')
    pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    def rt(r):
        u = r.request.url
        if u.startswith('file:') or u.startswith('http://127.0.0.1'): return r.continue_()
        if offline and 'cdnjs' not in u: return r.abort()
        return handler(r)
    pg.route('**/*', rt)
    pg.goto('file://' + ROOT + '/index.html')
    pg.evaluate('localStorage.clear()')
    return pg
def analyze(pg, f):
    pg.set_input_files('#file', f)
    pg.click('#go')
    pg.wait_for_selector('#report:not(.hidden) .dial', timeout=60000)
    return float(re.search(r'([\d.]+)', pg.inner_text('#report .dial .big')).group(1))

with sync_playwright() as p:
    b = p.chromium.launch()
    for vw, tag in [((1280, 900), 'desk'), ((390, 844), 'movil')]:
        pg = page(b, vw)
        pg.screenshot(path=f'shot_inicio_{tag}.png')
        sim = analyze(pg, 'tesis_prueba.docx')
        txt = pg.inner_text('#report')
        srcs = pg.inner_text('#srcCard')
        check(f'[{tag}] índice razonable ({sim} %)', 25 <= sim <= 75)
        check(f'[{tag}] fuente Wikipedia', 'Aprendizaje móvil' in srcs)
        check(f'[{tag}] fuente texto completo (W3)', 'Evaluación formativa en escuelas públicas' in srcs)
        check(f'[{tag}] fuente revista abierta DOAJ', 'Bibliotecas comunitarias' in srcs)
        unc = float(re.search(r'([\d.]+)%', pg.inner_text('#report .pills li:first-child')).group(1))
        check(f'[{tag}] separa citado de sin citar ({unc} < {sim})', unc < sim)
        check(f'[{tag}] cita en bloque excluida', not pg.evaluate("""[...document.querySelectorAll('#docView mark')].some(m => m.textContent.includes('formación docente continua aparece'))"""))
        check(f'[{tag}] alertas de alteraciones', 'otro alfabeto' in txt and 'Texto escondido' in txt and 'DOI' in txt)
        check(f'[{tag}] paráfrasis marcada', pg.locator('#docView mark.para').count() >= 1)
        check(f'[{tag}] ADN del documento', pg.locator('#strip i').count() > 10)
        refs = pg.inner_text('#report table')
        check(f'[{tag}] DOI de DataCite (Zenodo) aceptado', 'Taveras' in refs and refs.count('DOI no existe') == 1)
        check(f'[{tag}] título traducido no se acusa', 'título distinto' in refs and 'DOI de otro trabajo' not in refs)
        check(f'[{tag}] constancia con autoría', 'Luis Miguel Cancio Cordero' in txt and len(re.findall(r'\b[0-9a-f]{64}\b', txt)) == 2)
        # lista de correcciones y constancia imprimible
        check(f'[{tag}] lista de correcciones', pg.locator('#fixList li').count() >= 3 and 'Coincide sin cita' in pg.inner_text('#fixList li:first-child'))
        pg.locator('#fixList button[data-k]').first.click(); pg.wait_for_selector('#cmpCard:not(.hidden)'); pg.click('#cmpClose')
        pg.evaluate("document.body.classList.add('pev')"); pg.emulate_media(media='print')
        ev = pg.inner_text('#evidence')
        check(f'[{tag}] constancia imprimible', pg.locator('#evidence').is_visible() and not pg.locator('#docView').is_visible() and 'Qué corregir' in ev and 'Luis Miguel Cancio Cordero' in ev and 'Gómez, C. (2021)' in ev)
        if tag == 'desk': pg.pdf(path='constancia.pdf', format='Letter', print_background=True)
        pg.emulate_media(media='screen'); pg.evaluate("document.body.classList.remove('pev')")
        # comparación lado a lado
        pg.locator('#docView mark:not(.para)').first.click()
        pg.wait_for_selector('#cmpCard:not(.hidden)')
        cmp = pg.inner_text('#cmpCard')
        check(f'[{tag}] panel de comparación', 'TU TEXTO' in cmp and pg.locator('#cmpCard .q.theirs mark').count() + ('texto completo' in cmp) >= 1)
        pg.screenshot(path=f'shot_cmp_{tag}.png')
        pg.click('#cmpClose')
        # cita APA en un artículo de OpenAlex
        m = pg.locator('#docView mark[data-src]').filter(has_text='evaluación formativa').first
        if m.count():
            m.click(); pg.wait_for_selector('#cmpCard:not(.hidden)')
            check(f'[{tag}] cita APA sugerida', 'Gómez, C. (2021). Evaluación formativa en escuelas públicas.' in pg.inner_text('#cmpCard'))
            pg.click('#cmpClose')
        else: check(f'[{tag}] cita APA sugerida (tramo de texto completo marcado)', False)
        # excluir una fuente baja el índice
        pg.locator('#srcList input[type=checkbox]').first.click()
        pg.wait_for_timeout(300)
        sim2 = float(re.search(r'([\d.]+)', pg.inner_text('#report .dial .big')).group(1))
        check(f'[{tag}] excluir una fuente recalcula ({sim} → {sim2})', 0 < sim2 < sim and pg.locator('#srcList li.off').count() == 1)
        check(f'[{tag}] sin errores JS {pg.errs}', not pg.errs)
        sw = pg.evaluate('document.documentElement.scrollWidth')
        check(f'[{tag}] sin desborde horizontal ({sw}px)', sw <= vw[0])
        pg.screenshot(path=f'shot_informe_{tag}.png', full_page=True)
        with pg.expect_download() as dl: pg.click('#dl')
        dl.value.save_as(f'informe_{tag}.html')
        check(f'[{tag}] descarga del informe', 'Luis Miguel Cancio Cordero' in open(f'informe_{tag}.html', encoding='utf-8').read())
        pg.close()

    # idioma inglés
    pg = page(b)
    pg.select_option('#lang', 'en')
    check('[en] interfaz en inglés', 'Check originality' in pg.inner_text('#go') and pg.evaluate('document.documentElement.lang') == 'en')
    sim = analyze(pg, 'tesis_prueba.docx')
    check('[en] informe en inglés', 'Originality report' in pg.inner_text('#report') and 'Uncited' in pg.inner_text('#report'))
    pg.select_option('#lang', 'pt')
    check('[pt] cambio a portugués con informe abierto', 'Relatório de originalidade' in pg.inner_text('#report'))
    pg.close()

    # PDF + rápida
    pg = page(b)
    pg.check('input[value=rapido]', force=True)
    sim = analyze(pg, 'tesis_prueba.pdf')
    check(f'[pdf] lee PDF y detecta copia ({sim} %)', sim > 15)
    check(f'[pdf] sin errores JS {pg.errs}', not pg.errs)
    pg.close()

    # sin internet
    pg = page(b, offline=True)
    analyze(pg, 'tesis_prueba.docx')
    check('[offline] avisa de fuentes sin respuesta', 'no respondieron' in pg.inner_text('#report'))
    pg.close()

    # modo docente
    pg = page(b)
    pg.click('a[data-nav=grupo]')
    pg.set_input_files('#gFiles', ['ana.txt', 'beto.txt', 'carla.txt'])
    pg.wait_for_selector('#gPairs li', timeout=20000)
    out = pg.inner_text('#gOut')
    check('[grupo] detecta par ana-beto', 'ana.txt' in out.split('\n')[1] + out and 'beto.txt' in out)
    check('[grupo] matriz', pg.locator('.matrix td button:not([disabled])').count() == 6)
    pg.screenshot(path='shot_grupo.png', full_page=True)
    pg.locator('#gPairs button').first.click()
    pg.wait_for_selector('#report:not(.hidden) .dial')
    check('[grupo] abre comparación del par', float(re.search(r'([\d.]+)', pg.inner_text('#report .dial .big')).group(1)) > 20)
    check(f'[grupo] sin errores JS {pg.errs}', not pg.errs)
    pg.close()

    # verificar constancia
    import hashlib
    hsh = hashlib.sha256(open('tesis_prueba.docx', 'rb').read()).hexdigest()
    pg = page(b)
    pg.click('a[data-nav=verificar]')
    pg.fill('#vHash', hsh)
    pg.set_input_files('#vFile', 'tesis_prueba.docx')
    pg.wait_for_selector('.verify-out')
    check('[verificar] mismo archivo coincide', 'Coincide' in pg.inner_text('#vOut'))
    pg.set_input_files('#vFile', 'tesis_prueba.pdf')
    pg.wait_for_timeout(300)
    check('[verificar] otro archivo no coincide', 'No coincide' in pg.inner_text('#vOut'))
    pg.close()

    # app instalable
    srv = subprocess.Popen(['python3', '-m', 'http.server', '8765', '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    try:
        ctx = b.new_context()
        pg = ctx.new_page()
        pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://127.0.0.1') else handler(r))
        pg.goto('http://127.0.0.1:8765/index.html')
        pg.evaluate('navigator.serviceWorker.ready')
        man = json.loads(urllib.request.urlopen('http://127.0.0.1:8765/manifest.webmanifest').read())
        check('[app] manifiesto válido', {'192x192', '512x512'} <= {i['sizes'] for i in man['icons']})
        check('[app] service worker activo', pg.evaluate('navigator.serviceWorker.ready.then(r => !!r.active)'))
        pg.reload(); time.sleep(0.5)
        ctx.set_offline(True); pg.reload()
        check('[app] abre sin conexión', 'Cotejo' in pg.inner_text('nav'))
        ctx.close()
    finally: srv.terminate()
    b.close()
print('calls', calls)
print('RESULT', 'ALL PASS' if not fails else f'{len(fails)} FAIL')
