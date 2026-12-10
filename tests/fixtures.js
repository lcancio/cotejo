// Textos de prueba escritos para estas pruebas (no copiados de ninguna fuente real).
const FUENTE_WIKI = `El aprendizaje móvil es una modalidad educativa que utiliza teléfonos inteligentes y tabletas para facilitar el acceso a contenidos en cualquier lugar y momento.
Diversos estudios señalan que la conectividad limitada en zonas rurales reduce de forma considerable las oportunidades de los estudiantes para participar en cursos en línea sincrónicos.
Por esta razón, muchas instituciones han optado por diseñar materiales que funcionan sin conexión permanente y que se sincronizan cuando el dispositivo encuentra una red disponible.
La formación docente continua aparece como un factor determinante para que la tecnología se integre de manera pedagógica y no solo instrumental en el aula.`;

const FUENTE_ARTICULO = `Este estudio analiza la deserción escolar en la educación secundaria de la región del Caribe durante la última década.
Los resultados muestran que el apoyo familiar, la distancia al centro educativo y la repitencia temprana explican la mayor parte de la variación observada en las tasas de abandono.
Se recomienda fortalecer los programas de tutoría y los sistemas de alerta temprana basados en datos administrativos.`;

const ORIGINAL = `Introducción
Esta investigación nace de la experiencia del autor como coordinador de un liceo en San Juan de la Maguana, donde los jóvenes comparten un solo teléfono por familia.
Nos interesa entender cómo las familias organizan el uso del único dispositivo y qué tareas escolares quedan fuera por esa limitación cotidiana.
Para ello se entrevistó a veinticuatro madres y padres de tercero de secundaria durante el mes de marzo.`;

// Párrafo copiado tal cual de la fuente
const COPIA = `Diversos estudios señalan que la conectividad limitada en zonas rurales reduce de forma considerable las oportunidades de los estudiantes para participar en cursos en línea sincrónicos.`;

// Copia disfrazada con letras cirílicas (а, е, о) y espacios de ancho cero
const COPIA_DISFRAZADA = 'Por еstа rаzón, muchаs instituciones hаn optado por dis​eñar materiales que funcionan sin conеxión permanente y que se sincronizan cuando el dispositivo encuentra una red disponible.';

// Paráfrasis: mismas ideas, otro orden
const PARAFRASIS = `En el aula, la integración pedagógica y no meramente instrumental de la tecnología depende de un factor determinante: la formación continua del docente.`;

const CITA = `Como afirma la literatura, “los resultados muestran que el apoyo familiar, la distancia al centro educativo y la repitencia temprana explican la mayor parte de la variación observada”.`;

const FRASE_COMUN = `De acuerdo con los resultados obtenidos en el presente estudio se puede afirmar que el objetivo fue alcanzado.`;

const BIBLIO = `Referencias
García, M. (2019). Aprendizaje móvil en contextos rurales. Revista Dominicana de Educación, 12(2), 45-60. https://doi.org/10.1234/rde.2019.0045
Pérez, L., & Santos, J. (2021). Deserción escolar en el Caribe: Un análisis longitudinal. Editorial Universitaria.
Smith, J. (2020). Mobile learning in rural schools. Computers & Education, 150, 103-120. doi:10.1016/j.compedu.2020.103845.
Salazar-Concha, C., y Peñarroja, V. (2022). Validación de la versión en español de la escala de tecnoestrés. Anales de Psicología, 38(3), 518–529. https://doi.org/10.6018/a.1
Taveras-Sánchez, B. (2025). Percepción docente sobre IA. Comunicar, 33(83), 115–127. https://doi.org/10.5281/zenodo.555`;

// Párrafo que solo existe en el "texto completo" simulado de un artículo (no en su resumen)
const TEXTO_COMPLETO = `La evaluación formativa se distingue de la sumativa porque ofrece retroalimentación oportuna durante el proceso de aprendizaje y no solo al final del curso.
Los docentes que registran evidencias semanales logran ajustar sus estrategias con mayor rapidez que quienes dependen exclusivamente de los exámenes trimestrales.
Este hallazgo coincide con estudios previos realizados en escuelas públicas de varios países latinoamericanos durante la última década.`;

// Resumen de una revista de acceso abierto (DOAJ)
const RESUMEN_DOAJ = `Las bibliotecas escolares comunitarias funcionan como espacios de encuentro donde las familias acceden a libros, talleres de lectura y conexión gratuita a internet en barrios con pocos recursos.`;

module.exports = { TEXTO_COMPLETO, RESUMEN_DOAJ, FUENTE_WIKI, FUENTE_ARTICULO, ORIGINAL, COPIA, COPIA_DISFRAZADA, PARAFRASIS, CITA, FRASE_COMUN, BIBLIO };
