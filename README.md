# Cotejo

Verificador **abierto y gratuito** de originalidad para tesis, monográficos y artículos académicos.

- **Gratis para siempre:** no usa servicios de pago. Se puede alojar sin costo (GitHub Pages).
- **Privado:** el documento se analiza dentro del navegador. A internet solo salen frases cortas de búsqueda.
- **Ligero:** la página pesa unos 50 KB. Leer un Word descarga además unos 30 KB y un PDF unos 400 KB, solo la primera vez. Un análisis normal debería usar entre 0.5 y 2 MB de datos (estimado; la página muestra el consumo real). El modo «Rápida» está pensado para datos móviles.

## Qué detecta (versión 0.2)

| Revisión | Cómo |
|---|---|
| Copia textual | Secuencias de 5 palabras (n-gramas) contra cada fuente; ignora tramos menores de 8 palabras seguidas (frases hechas). |
| Copia del cuerpo de artículos | Búsqueda de frases exactas en el **texto completo** de artículos de OpenAlex. Cada hallazgo se confirma con una segunda frase de la misma oración y se revisan las oraciones vecinas contra el mismo artículo. |
| Fuentes en línea | OpenAlex (títulos, resúmenes y texto completo), DOAJ (revistas de acceso abierto, muchas latinoamericanas) y Wikipedia en el idioma del documento (es, en, pt, fr). |
| Citado o sin citar | Cada coincidencia se clasifica según tenga cita cerca (autor-año o numérica). El informe separa «sin citar» de «citado». |
| Citas textuales | Se excluyen las citas entre comillas y las **citas en bloque** (párrafos con sangría o estilo «Cita» en Word). |
| Posible paráfrasis | Oraciones que reutilizan al menos el 70 % de las palabras clave de una oración de la fuente. |
| Comparación lado a lado | Al tocar un fragmento se ve el pasaje exacto de la fuente, cómo corregirlo y la **cita APA 7** lista para copiar. |
| Trabajos locales y modo docente | Compara con los trabajos que agregues, o un grupo completo entre sí (mapa de calor por pares). |
| Referencias falsas | Verifica cada referencia en Crossref: DOI inexistente, DOI de otro trabajo o referencia no encontrada. |
| Trucos para burlar verificadores | Letras de otro alfabeto, caracteres invisibles, espacios raros; en Word: texto oculto, en blanco, diminuto o con estilos ocultos, notas al pie y cuadros de texto. |
| Qué corregir | Lista de fragmentos ordenada por prioridad (sin cita, paráfrasis, citado), cada uno con su fuente y qué hacer. |
| Constancia imprimible | Un botón imprime o guarda en PDF una constancia de 1 a 2 páginas: resultado, fuentes en APA 7, correcciones, referencias a revisar, huellas SHA-256 y enlace para **verificar** que el archivo entregado es el analizado. |

**Idiomas de la interfaz:** español, inglés y portugués.

**Límite de OpenAlex:** sin clave, todas las personas de una misma red comparten unas 100 búsquedas al día. Cada usuario puede pegar su clave gratuita en «Más ajustes» (unas 1000 al día). Cotejo agrupa hasta 8 frases por consulta para gastar poco.

## Qué no detecta todavía

Revistas de pago, páginas web en general, PDF escaneados (imagen), traducciones de otro idioma y textos escritos por IA. No se incluye un detector de IA porque ninguno es hoy lo bastante confiable para acusar a un estudiante.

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
| `app.js` | Lectura de archivos, consultas a las fuentes abiertas, informe, modo docente y verificación. Carga JSZip o PDF.js solo si el archivo lo necesita. |
| `i18n.js` | Textos de la interfaz en español, inglés y portugués. |
| `manifest.webmanifest`, `sw.js`, `icons/` | App instalable y funcionamiento sin conexión. |
| `CITATION.cff` | Cómo citar el software (GitHub muestra el botón «Cite this repository»). |
| `tests/engine.test.js` | 31 pruebas unitarias del motor. |
| `tests/e2e/` | 55 comprobaciones en navegador: escritorio y móvil, comparación lado a lado, cita APA, exclusión de fuentes, idiomas, PDF, sin conexión, modo docente, verificación de constancia y app instalable. |

## Pruebas

```bash
npm test            # motor (Node 18 o superior)
npm run test:e2e    # navegador (requiere Python, python-docx, reportlab y Playwright)
```

Las pruebas usan documentos con problemas sembrados a propósito: un párrafo copiado, una copia disfrazada con letras cirílicas y un espacio invisible, una paráfrasis, una cita bien hecha, texto en blanco y texto oculto en Word, un DOI inexistente, una frase hecha y un PDF. Las fuentes en línea se simulan para que el resultado sea comprobable.

## Plan de trabajo hacia la versión 1.0

| Fase | Fechas | Entregable | Prueba de salida |
|---|---|---|---|
| 0. Prototipo | 9 dic 2026 | Versión 0.1 | 17 pruebas unitarias y 30 de navegador |
| 0b. Revisión a fondo | 10 dic 2026 | Versión 0.2: texto completo, DOAJ, citado/sin citar, lado a lado, APA, modo docente, verificación, 3 idiomas | 29 pruebas unitarias y 47 de navegador |
| 1. Prueba real | 14 dic – 10 ene | Publicación en GitHub Pages; ajuste de umbrales | 20 tesis reales: 10 limpias y 10 con plagio sembrado. Meta: detectar al menos 9 de 10 copias textuales con menos de 5 % de falsas alarmas en las limpias |
| 2. Más fuentes | 11 ene – 7 feb | Europe PMC (salud), repositorios de tesis latinoamericanas por OAI-PMH y un pequeño servicio gratuito para fuentes que no permiten consultas desde el navegador | Las 20 tesis de prueba, ahora con copias sacadas del cuerpo de artículos y de tesis locales |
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
