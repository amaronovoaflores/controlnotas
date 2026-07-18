// Extrae texto de un PDF en el navegador usando pdf.js vendorizado
// (offline, sin depender de ningún servidor). Reconstruye líneas
// agrupando los fragmentos de texto por su posición vertical, ya que
// pdf.js entrega el texto como una lista plana de fragmentos sueltos.

let pdfjsPromise = null;

function cargarPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('./vendor/pdfjs/pdf.min.js').then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
      return mod;
    });
  }
  return pdfjsPromise;
}

export async function extraerTextoPdf(arrayBuffer) {
  const pdfjsLib = await cargarPdfjs();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

  const lineasTotales = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const contenido = await page.getTextContent();

    let lineaActual = [];
    let yActual = null;
    for (const item of contenido.items) {
      if (!('str' in item)) continue;
      const y = Math.round(item.transform[5]);
      if (yActual === null) yActual = y;
      if (Math.abs(y - yActual) > 3) {
        lineasTotales.push(lineaActual.join(' '));
        lineaActual = [];
        yActual = y;
      }
      lineaActual.push(item.str);
    }
    if (lineaActual.length) lineasTotales.push(lineaActual.join(' '));
  }

  const lineas = lineasTotales.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);

  const reconstruido = reconstruirMallaTabular(lineas);
  return reconstruido || lineas.join('\n');
}

// Muchas mallas universitarias (comunes en Perú) vienen en tablas con
// columnas C | CURSO | CÓDIGO | TC | CR | HT | HP | M | REQUISITO. pdf.js
// entrega esas columnas como texto plano sin estructura, así que si
// detectamos ese patrón lo reconstruimos en líneas "Nombre, Créditos"
// agrupadas por "Ciclo N" (mismo formato que espera parseMallaTexto).
// Si el PDF no calza con este patrón, se devuelve null y se usa el
// texto plano tal cual (útil para mallas en formato de lista simple).
const RE_ENCABEZADO_CICLO = /^(?:ciclo|sem(?:estre)?|a[ñn]o)\s*[:\-]?\s*([ivxlcdm\d]+)/i;
const RE_FILA_DATOS = /(?:(\d{9,12})\s+)?([A-Z]{1,3}(?:\/[A-Z]{1,3})?)\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+([A-Z]{1,2})\b/g;

function esFragmentoEncabezadoTabla(linea) {
  const tokensPermitidos = new Set(['c', 'curso', 'código', 'codigo', 'tc', 'cr', 'ht', 'hp', 'm', 'requisito', 'pre']);
  const palabras = linea.toLowerCase().replace(/[°\-]/g, ' ').split(/\s+/).filter(Boolean);
  return palabras.length > 0 && palabras.every((p) => tokensPermitidos.has(p));
}

function esRuidoDocumento(linea) {
  return (
    /^resoluci[oó]n rectoral/i.test(linea) ||
    /^anexo n/i.test(linea) ||
    /^\d+\s+de\s+\d+$/i.test(linea) ||
    /^total\b/i.test(linea) ||
    /^facultad de/i.test(linea) ||
    /^malla curricular/i.test(linea) ||
    esFragmentoEncabezadoTabla(linea)
  );
}

function reconstruirMallaTabular(lineas) {
  const coincidencias = lineas.filter((l) => new RegExp(RE_FILA_DATOS.source).test(l)).length;
  if (coincidencias < 4) return null; // no parece una tabla de este tipo

  // Cortamos antes de resúmenes finales y pools de cursos electivos: no
  // están atados a un ciclo específico y el usuario puede agregarlos a mano.
  const idxCorte = lineas.findIndex((l) => /^TOTAL DE CR[ÉE]DITOS\b/i.test(l) || /^CURSOS ELECTIVOS\b/i.test(l));
  const utiles = (idxCorte >= 0 ? lineas.slice(0, idxCorte) : lineas).filter((l) => !esRuidoDocumento(l));

  const bloques = [];
  let actual = { ciclo: 1, lineas: [] };
  for (const linea of utiles) {
    const mCiclo = linea.match(RE_ENCABEZADO_CICLO);
    if (mCiclo) {
      if (actual.lineas.length) bloques.push(actual);
      actual = { ciclo: Number(mCiclo[1]) || 1, lineas: [] };
      continue;
    }
    actual.lineas.push(linea);
  }
  if (actual.lineas.length) bloques.push(actual);

  const salida = [];
  for (const bloque of bloques) {
    const texto = bloque.lineas.join(' ');
    salida.push(`Ciclo ${bloque.ciclo}`);

    let inicioNombre = 0;
    let match;
    const patron = new RegExp(RE_FILA_DATOS.source, 'g');
    while ((match = patron.exec(texto))) {
      const antes = texto.slice(inicioNombre, match.index).trim();
      const nombre = antes.replace(/^[GE]\s+/, '').trim();
      const creditos = Number(match[3]);
      if (nombre) salida.push(`${nombre}, ${creditos}`);

      let siguienteInicio = patron.lastIndex;
      const resto = texto.slice(siguienteInicio);
      const mSiguienteTipo = resto.match(/\b([GE])\s+[A-ZÁÉÍÓÚÑ]/);
      if (mSiguienteTipo) siguienteInicio += mSiguienteTipo.index;
      inicioNombre = siguienteInicio;
    }
  }

  return salida.join('\n');
}
