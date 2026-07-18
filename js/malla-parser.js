// Convierte texto pegado (ej. copiado de un PDF de malla curricular) en
// una lista de cursos agrupados por ciclo. Tolerante a formatos variados;
// el resultado siempre se muestra en una vista previa editable.

const ROMANOS = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };

function romanoATexto(str) {
  const s = str.toLowerCase();
  if (/^\d+$/.test(s)) return Number(s);
  if (!/^[ivxlcdm]+$/.test(s)) return null;
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const actual = ROMANOS[s[i]];
    const siguiente = ROMANOS[s[i + 1]];
    if (siguiente && actual < siguiente) total -= actual;
    else total += actual;
  }
  return total || null;
}

const RE_ENCABEZADO = /^(?:ciclo|sem(?:estre)?|a[ñn]o)\s*[:\-]?\s*([ivxlcdm\d]+)/i;
const RE_CREDITOS_FINAL = /^(.*?)[\s,;\-–—(]+(\d{1,2})\)?\s*(?:cr[eé]ditos?|cr\.?|creds?\.?)?\s*$/i;

export function parseMallaTexto(texto) {
  const lineas = String(texto)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const resultado = [];
  let cicloActual = 1;

  for (const linea of lineas) {
    const mEncabezado = linea.match(RE_ENCABEZADO);
    if (mEncabezado) {
      const n = romanoATexto(mEncabezado[1]);
      if (n) cicloActual = n;
      continue;
    }

    const mCurso = linea.match(RE_CREDITOS_FINAL);
    let nombre;
    let creditos;
    if (mCurso && mCurso[1].trim().length > 0) {
      nombre = mCurso[1].trim().replace(/[,;\-–—]+$/, '').trim();
      creditos = Number(mCurso[2]);
    } else {
      nombre = linea.replace(/^[-•*]\s*/, '').trim();
      creditos = 3;
    }

    if (nombre) {
      resultado.push({ numeroCiclo: cicloActual, nombre, creditos });
    }
  }

  return resultado;
}
