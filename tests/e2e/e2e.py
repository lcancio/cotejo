import json, sys, re
from urllib.parse import urlparse, parse_qs, unquote
from playwright.sync_api import sync_playwright
import os
HERE = os.path.dirname(os.path.abspath(__file__))
os.chdir(HERE)
F = json.load(open('fx.json'))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
NM = next(d for d in [os.path.join(HERE, 'node_modules'), os.path.join(ROOT, 'node_modules')] if os.path.isdir(os.path.join(d, 'jszip')))

def inv(text):
    d = {}
    for i, w in enumerate(text.split()):
        d.setdefault(w, []).append(i)
    return d

calls = {'oa': 0, 'wp': 0, 'cr': 0, 'cdn': 0}
def handler(route):
    u = route.request.url
    if 'cdnjs.cloudflare.com' in u:
        calls['cdn'] += 1
        path = {'jszip.min.js': NM + '/jszip/dist/jszip.min.js', 'pdf.min.js': NM + '/pdfjs-dist/build/pdf.min.js', 'pdf.worker.min.js': NM + '/pdfjs-dist/build/pdf.worker.min.js'}[u.rsplit('/', 1)[1]]
        return route.fulfill(path=path, content_type='application/javascript', headers={'Access-Control-Allow-Origin': '*'})
    H = {'Access-Control-Allow-Origin': '*'}
    if 'api.openalex.org' in u:
        calls['oa'] += 1
        body = {'results': [{'id': 'https://openalex.org/W1', 'doi': 'https://doi.org/10.9/des', 'display_name': 'Deserción escolar en el Caribe', 'publication_year': 2022, 'abstract_inverted_index': inv(F['FUENTE_ARTICULO'])},
                            {'id': 'https://openalex.org/W2', 'doi': None, 'display_name': 'Otro', 'publication_year': 2020, 'abstract_inverted_index': inv('Texto sin relación alguna sobre arrecifes de coral y temperatura del océano en el Pacífico.')}]}
        return route.fulfill(json=body, headers=H)
    if 'wikipedia.org' in u:
        calls['wp'] += 1
        q = parse_qs(urlparse(u).query)
        if q.get('list') == ['search']:
            ph = q['srsearch'][0]
            hit = ph.strip('"').lower() in F['FUENTE_WIKI'].lower() or 'conectividad' in ph
            return route.fulfill(json={'query': {'search': [{'pageid': 77, 'title': 'Aprendizaje móvil'}] if hit else []}}, headers=H)
        return route.fulfill(json={'query': {'pages': {'77': {'pageid': 77, 'title': 'Aprendizaje móvil', 'extract': F['FUENTE_WIKI']}}}}, headers=H)
    if 'api.crossref.org' in u:
        calls['cr'] += 1
        if '/works/10.1016' in unquote(u):
            return route.fulfill(json={'message': {'DOI': '10.1016/j.compedu.2020.103845', 'title': ['Mobile learning in rural schools']}}, headers=H)
        if '/works/10.1234' in unquote(u):
            return route.fulfill(status=404, body='Resource not found.', headers=H)
        if 'query.bibliographic' in u:
            if 'Deserci' in unquote(u):
                return route.fulfill(json={'message': {'items': [{'DOI': '10.5555/des', 'title': ['Deserción escolar en el Caribe: un análisis longitudinal']}]}}, headers=H)
            return route.fulfill(json={'message': {'items': [{'DOI': '10.5555/zzz', 'title': ['Unrelated title about chemistry']}]}}, headers=H)
    return route.abort()

fails = []
def check(name, cond):
    print(('PASS ' if cond else 'FAIL ') + name)
    if not cond: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch()
    for vw, tag in [((1280, 900), 'desk'), ((390, 844), 'movil')]:
        pg = b.new_page(viewport={'width': vw[0], 'height': vw[1]})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith('file:') else handler(r))
        pg.goto('file://' + ROOT + '/index.html')
        pg.screenshot(path=f'shot_inicio_{tag}.png')
        pg.set_input_files('#file', 'tesis_prueba.docx')
        pg.click('#go')
        pg.wait_for_selector('#report .big', timeout=30000)
        txt = pg.inner_text('#report')
        sim = float(re.search(r'([\d.]+)\s*%', pg.inner_text('#report .big')).group(1))
        check(f'[{tag}] índice entre 30 y 80 % (obtenido {sim})', 30 <= sim <= 80)
        check(f'[{tag}] fuente Wikipedia listada', 'Aprendizaje móvil' in txt)
        check(f'[{tag}] alerta letras de otro alfabeto', 'otro alfabeto' in txt)
        check(f'[{tag}] alerta caracteres invisibles', bool(re.search(r'invisibles? dentro de palabras', txt)))
        check(f'[{tag}] alerta texto escondido en Word', 'Texto escondido en el Word' in txt and 'letra blanca' in txt)
        check(f'[{tag}] DOI inexistente detectado', 'DOI no existe' in txt)
        check(f'[{tag}] referencia real encontrada', 'Encontrada' in txt)
        check(f'[{tag}] paráfrasis detectada (solo la real)', pg.locator('mark.para').count() == 1)
        check(f'[{tag}] texto en blanco no entra al análisis', 'plagio oculto en blanco' not in pg.inner_text('#docView'))
        check(f'[{tag}] constancia con huella SHA-256', len(re.findall(r'\b[0-9a-f]{64}\b', txt)) == 2)
        check(f'[{tag}] autoría en la constancia', 'creada por Luis Miguel Cancio Cordero' in txt)
        check(f'[{tag}] sin errores de JavaScript {errs}', not errs)
        sw = pg.evaluate('document.documentElement.scrollWidth')
        check(f'[{tag}] sin desborde horizontal ({sw}px)', sw <= vw[0])
        pg.screenshot(path=f'shot_informe_{tag}.png', full_page=True)
        with pg.expect_download() as dl:
            pg.click('#dl')
        d = dl.value; d.save_as(f'informe_{tag}.html')
        check(f'[{tag}] descarga del informe', 'Informe de originalidad' in open(f'informe_{tag}.html', encoding='utf-8').read())
        pg.close()

    # PDF + modo rápido
    pg = b.new_page(viewport={'width': 1280, 'height': 900})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith('file:') else handler(r))
    pg.goto('file://' + ROOT + '/index.html')
    pg.check('input[value=rapido]')
    pg.set_input_files('#file', 'tesis_prueba.pdf')
    pg.click('#go')
    pg.wait_for_selector('#report .big', timeout=30000)
    sim = float(re.search(r'([\d.]+)', pg.inner_text('#report .big')).group(1))
    check(f'[pdf] lee PDF y detecta la copia (índice {sim})', sim > 15)
    check(f'[pdf] sin errores JS {errs}', not errs)
    pg.close()

    # Sin internet: debe avisar y no romperse
    pg = b.new_page()
    pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith('file:') else (handler(r) if 'cdnjs' in r.request.url else r.abort()))
    pg.goto('file://' + ROOT + '/index.html')
    pg.set_input_files('#file', 'tesis_prueba.docx')
    pg.click('#go')
    pg.wait_for_selector('#report .big', timeout=30000)
    check('[offline] avisa que faltan fuentes', 'Sin conexión con algunas fuentes' in pg.inner_text('#report'))
    pg.close()

    # Comparación con otro trabajo local, sin fuentes en línea
    pg = b.new_page()
    pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith('file:') else handler(r))
    pg.goto('file://' + ROOT + '/index.html')
    open('companero.txt', 'w').write(F['ORIGINAL'])
    for s in ['#srcOA', '#srcWP', '#srcCR']: pg.uncheck(s)
    pg.click('summary:has-text("Comparar con otros trabajos")')
    pg.set_input_files('#others', 'companero.txt')
    pg.set_input_files('#file', 'tesis_prueba.docx')
    pg.click('#go')
    pg.wait_for_selector('#report .big', timeout=30000)
    check('[local] detecta copia de trabajo de compañero', 'companero.txt' in pg.inner_text('#report'))
    pg.close()
    # App instalable: service worker, manifiesto y carga sin conexión
    import subprocess, time, urllib.request
    srv = subprocess.Popen(['python3', '-m', 'http.server', '8765', '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    try:
        ctx = b.new_context()
        pg = ctx.new_page()
        pg.goto('http://127.0.0.1:8765/index.html')
        pg.wait_for_function('navigator.serviceWorker && navigator.serviceWorker.controller !== null || (async()=>{await navigator.serviceWorker.ready; return true})()', timeout=10000)
        pg.evaluate('navigator.serviceWorker.ready')
        man = json.loads(urllib.request.urlopen('http://127.0.0.1:8765/manifest.webmanifest').read())
        check('[app] manifiesto válido con íconos 192 y 512', {'192x192', '512x512'} <= {i['sizes'] for i in man['icons']} and man['display'] == 'standalone')
        check('[app] service worker activo', pg.evaluate('navigator.serviceWorker.ready.then(r => !!r.active)'))
        pg.reload(); time.sleep(0.5)
        ctx.set_offline(True)
        pg.reload()
        check('[app] abre sin conexión', 'Cotejo' in pg.inner_text('header'))
        check('[app] muestra autoría', 'Luis Miguel Cancio Cordero' in pg.inner_text('footer'))
        ctx.close()
    finally:
        srv.terminate()
    b.close()
print('calls', calls)
print('RESULT', 'ALL PASS' if not fails else f'{len(fails)} FAIL')
