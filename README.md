# Cotejo

Verificador **abierto y gratuito** de originalidad para tesis, monográficos y artículos académicos.

- **Gratis para siempre:** no usa servicios de pago. Se puede alojar sin costo (GitHub Pages).
- **Privado:** el documento se analiza dentro del navegador. A internet solo salen frases cortas de búsqueda.
- **Ligero:** la página pesa unos 50 KB. Leer un Word descarga además unos 30 KB y un PDF unos 400 KB, solo la primera vez. Un análisis normal debería usar entre 0.5 y 2 MB de datos (estimado; la página muestra el consumo real). El modo «Rápida» está pensado para datos móviles.

## Qué detecta (versión 0.1)

| Revisión | Cómo |
|---|---|
| Copia textual | Comparación por secuencias de 5 palabras (n-gramas) contra las fuentes; ignora tramos menores de 8 palabras seguidas (frases hechas). |
| Posible paráfrasis | Oraciones que reutilizan al menos el 70 % de las palabras clave de una oración de la fuente, aunque cambie el orden. |
| Fuentes en línea | Resúmenes de artículos científicos (OpenAlex) y artículos completos de Wikipedia en el idioma del documento. |
| Trabajos locales | Otras tesis o trabajos que el usuario agregue (comparación entre compañeros o con versiones anteriores). |
| Referencias falsas | Verifica cada referencia en Crossref: DOI inexistente, DOI de otro trabajo o referencia no encontrada. |
| Trucos para burlar verificadores | Letras cirílicas o griegas que imitan letras latinas, caracteres invisibles dentro de palabras, espacios raros, y en Word: texto oculto, en blanco o en letra diminuta. Se corrigen antes de comparar. |
| Constancia | Huella SHA-256 del archivo y del informe, fecha y configuración. Informe descargable e imprimible. |

**Filtros:** excluir citas entre comillas, excluir bibliografía y elegir la coincidencia mínima.

## Qué no detecta todavía

Textos completos de revistas de pago, tesis de repositorios que no están en OpenAlex, páginas web en general, PDF escaneados (imagen) y traducciones de otro idioma. Ver el plan de trabajo.

> El índice de similitud **no es un veredicto de plagio**. Una coincidencia bien citada es legítima. La decisión final es de una persona.

## Cómo usarlo

1. Abrir `index.html` en el navegador (doble clic) o publicar la carpeta en GitHub Pages.
2. Soltar el archivo `.docx`, `.pdf` o `.txt`, o pegar el texto.
3. Elegir profundidad y fuentes. Pulsar **Analizar originalidad**.

## Instalar como app

Publicado en internet (por ejemplo GitHub Pages), Cotejo se instala como aplicación:

- **Android y computadora (Chrome o Edge):** botón «Instalar la app» en la página.
- **iPhone (Safari):** Compartir → «Agregar a pantalla de inicio».

Una vez instalada abre sin internet. Sin conexión revisa alteraciones y compara con trabajos locales; las fuentes en línea requieren conexión.

## Archivos

| Archivo | Función |
|---|---|
| `index.html` | Interfaz (sin fuentes web ni librerías al cargar). |
| `engine.js` | Motor de análisis, sin dependencias. Funciona en navegador y en Node. |
| `app.js` | Lectura de archivos, consultas a las fuentes abiertas e informe. Carga JSZip o PDF.js solo si el archivo lo necesita. |
| `manifest.webmanifest`, `sw.js`, `icons/` | App instalable y funcionamiento sin conexión. |
| `CITATION.cff` | Cómo citar el software (GitHub muestra el botón «Cite this repository»). |
| `tests/engine.test.js` | 17 pruebas unitarias del motor. |
| `tests/e2e/` | 36 comprobaciones de extremo a extremo en navegador (escritorio, móvil, PDF, sin conexión, comparación local, app instalable y autoría). |

## Pruebas

```bash
npm test            # motor (Node 18 o superior)
npm run test:e2e    # navegador (requiere Python, python-docx, reportlab y Playwright)
```

Las pruebas usan documentos con problemas sembrados a propósito: un párrafo copiado, una copia disfrazada con letras cirílicas y un espacio invisible, una paráfrasis, una cita bien hecha, texto en blanco y texto oculto en Word, un DOI inexistente, una frase hecha y un PDF. Las fuentes en línea se simulan para que el resultado sea comprobable.

## Plan de trabajo hacia la versión 1.0

| Fase | Fechas | Entregable | Prueba de salida |
|---|---|---|---|
| 0. Prototipo | 9 dic 2026 | Esta versión 0.1 | 17 pruebas unitarias y 30 de navegador aprobadas |
| 1. Prueba real | 14 dic – 10 ene | Publicación en GitHub Pages; ajuste de umbrales | 20 tesis reales: 10 limpias y 10 con plagio sembrado. Meta: detectar al menos 9 de 10 copias textuales con menos de 5 % de falsas alarmas en las limpias |
| 2. Más fuentes | 11 ene – 7 feb | Textos completos de acceso abierto (CORE, arXiv, Semantic Scholar) y repositorios de tesis dominicanas por OAI-PMH | Las 20 tesis de prueba, ahora con copias sacadas del cuerpo de artículos y de tesis locales |
| 3. Más inteligencia | 8 feb – 7 mar | Paráfrasis por significado con un modelo multilingüe pequeño en el navegador; traducción español-inglés; lectura de PDF escaneados (OCR) | Banco de 50 paráfrasis y 20 traducciones; medir aciertos |
| 4. Constancia oficial y piloto | 8 mar – 4 abr | Servidor gratuito mínimo que firma la constancia, con código QR para verificarla; repositorio institucional opcional | Piloto con un grupo real de estudiantes y docentes; encuesta de facilidad de uso |
| 5. Tiendas de apps | abril 2027 | Cotejo en Google Play (misma app web empaquetada) | Revisión de Google aprobada |

**Versión 1.0 estimada: abril de 2027.**

## Autor

**Luis Miguel Cancio Cordero** (República Dominicana) · [github.com/lcancio](https://github.com/lcancio)

## Cómo citar

> Cancio Cordero, L. M. (2026). *Cotejo: verificador abierto de originalidad académica* (Versión 0.1.0) [Software]. https://github.com/lcancio/cotejo

## Licencia

GNU AGPL-3.0. Cualquiera puede usar, estudiar y mejorar Cotejo gratis. Toda copia o versión modificada, incluso si se ofrece como servicio en internet, debe conservar el aviso de autoría y publicar su código con la misma licencia. Ver `LICENSE`.
