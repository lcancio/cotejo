import json
from docx import Document
from docx.shared import RGBColor, Pt
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph
from reportlab.lib.styles import getSampleStyleSheet
F = json.load(open('fx.json'))
d = Document()
d.add_heading('Uso del teléfono familiar en tareas escolares', 0)
for k in ['ORIGINAL', 'COPIA', 'COPIA_DISFRAZADA', 'PARAFRASIS', 'CITA']:
    for line in F[k].split('\n'):
        d.add_paragraph(line)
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
print('ok')
