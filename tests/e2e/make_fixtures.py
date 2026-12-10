import json
from docx import Document
from docx.shared import RGBColor, Cm
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph
from reportlab.lib.styles import getSampleStyleSheet
F = json.load(open('fx.json'))
d = Document()
d.add_heading('Uso del teléfono familiar en tareas escolares', 0)
for k in ['ORIGINAL', 'COPIA', 'COPIA_DISFRAZADA', 'PARAFRASIS', 'CITA']:
    for line in F[k].split('\n'):
        d.add_paragraph(line)
# copia del texto completo de un artículo (dos oraciones seguidas)
ft = F['TEXTO_COMPLETO'].split('\n')
d.add_paragraph(ft[0]); d.add_paragraph(ft[1])
# copia de una revista abierta, pero citada
d.add_paragraph(F['RESUMEN_DOAJ'].rstrip('.') + ' (Rodríguez, 2014).')
# cita en bloque (sangría, más de 40 palabras): debe excluirse
bq = d.add_paragraph(F['FUENTE_WIKI'].split('\n')[0] + ' ' + F['FUENTE_WIKI'].split('\n')[3])
bq.paragraph_format.left_indent = Cm(1.27)
p = d.add_paragraph('Conclusión visible. ')
r = p.add_run('plagio oculto en blanco para confundir al verificador'); r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
r2 = p.add_run(' texto marcado como oculto'); r2.font.hidden = True
for line in F['BIBLIO'].split('\n'):
    d.add_paragraph(line)
d.save('tesis_prueba.docx')
st = getSampleStyleSheet()
story = [Paragraph(l, st['Normal']) for k in ['ORIGINAL', 'COPIA', 'PARAFRASIS'] for l in F[k].split('\n')]
story.append(Paragraph('Referencias', st['Heading2']))
story += [Paragraph(l, st['Normal']) for l in F['BIBLIO'].split('\n')[1:]]
SimpleDocTemplate('tesis_prueba.pdf', pagesize=letter).build(story)
open('ana.txt', 'w').write(F['ORIGINAL'] + '\n' + F['COPIA'] + '\n' + F['FUENTE_ARTICULO'])
open('beto.txt', 'w').write('Trabajo de Beto sobre otro tema distinto. ' + F['COPIA'] + '\n' + F['FUENTE_ARTICULO'] + ' Fin del trabajo con algunas ideas propias sobre el aula.')
open('carla.txt', 'w').write(F['TEXTO_COMPLETO'] + ' ' + F['RESUMEN_DOAJ'])
print('ok')
