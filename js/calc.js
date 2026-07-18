// Toda la matemática de notas vive aquí, separada de la UI.

export function pesoTotal(evaluaciones) {
  return round2(evaluaciones.reduce((s, e) => s + (Number(e.peso) || 0), 0));
}

export function evaluadas(evaluaciones) {
  return evaluaciones.filter((e) => e.nota !== null && e.nota !== undefined && e.nota !== '');
}

export function pendientes(evaluaciones) {
  return evaluaciones.filter((e) => e.nota === null || e.nota === undefined || e.nota === '');
}

// Nota actual = promedio ponderado sobre el peso YA evaluado (no sobre 100),
// para reflejar "cómo vas hasta ahora" independiente de lo que falte.
export function notaActual(evaluaciones) {
  const evals = evaluadas(evaluaciones);
  const peso = pesoTotal(evals);
  if (peso === 0) return null;
  const suma = evals.reduce((s, e) => s + Number(e.nota) * Number(e.peso), 0);
  return round2(suma / peso);
}

// Nota proyectada final si todo lo pendiente sale con nota `x`.
function notaSi(evaluaciones, x) {
  const suma = evaluaciones.reduce((s, e) => {
    const nota = e.nota === null || e.nota === undefined || e.nota === '' ? x : Number(e.nota);
    return s + nota * Number(e.peso);
  }, 0);
  const peso = pesoTotal(evaluaciones);
  return peso === 0 ? null : round2(suma / peso);
}

/**
 * Determina el estado del curso comparando el mejor y peor escenario posible
 * dado lo que falta por evaluar.
 */
export function estadoCurso(curso) {
  const { evaluaciones, notaAprobacion = 10.5, notaMaxima = 20 } = curso;
  const peso = pesoTotal(evaluaciones);
  const pend = pendientes(evaluaciones);

  if (peso === 0) return { estado: 'sin-datos', mensaje: 'Agrega evaluaciones para empezar a ver tu avance.' };

  if (pend.length === 0) {
    const nota = notaActual(evaluaciones);
    if (peso < 100) {
      return { estado: 'incompleto', nota, mensaje: `Los pesos suman ${peso}%, deberían sumar 100%.` };
    }
    return nota >= notaAprobacion
      ? { estado: 'aprobado', nota, mensaje: `¡Aprobaste con ${nota}!` }
      : { estado: 'reprobado', nota, mensaje: `Cerraste con ${nota}, no alcanzó el mínimo (${notaAprobacion}).` };
  }

  const mejorCaso = notaSi(evaluaciones, notaMaxima);
  const peorCaso = notaSi(evaluaciones, 0);
  const actual = notaActual(evaluaciones);

  if (peorCaso >= notaAprobacion) {
    return { estado: 'asegurado', nota: actual, mensaje: `¡Ya aseguraste el curso! Aunque saques 0 en lo que falta, apruebas.` };
  }
  if (mejorCaso < notaAprobacion) {
    return { estado: 'imposible', nota: actual, mensaje: `Con lo que falta ya no alcanza para aprobar, aunque saques ${notaMaxima}.` };
  }
  const margen = mejorCaso - notaAprobacion;
  const enRiesgo = margen < (notaMaxima - notaAprobacion) * 0.25;
  return {
    estado: enRiesgo ? 'riesgo-alto' : 'en-curso',
    nota: actual,
    mensaje: enRiesgo
      ? 'Vas justo, necesitas buenas notas en lo que falta.'
      : 'Vas bien, todavía puedes definir tu resultado.',
  };
}

/**
 * Despeja qué nota se necesita en una evaluación pendiente específica
 * para alcanzar una nota objetivo final, asumiendo valores hipotéticos
 * (o el mínimo de aprobación por defecto) en las demás pendientes.
 */
export function notaNecesaria({ evaluaciones, objetivo, idPendiente, hipoteticas = {} }) {
  const objetivoEval = evaluaciones.find((e) => e.id === idPendiente);
  if (!objetivoEval) throw new Error('Evaluación no encontrada');
  const peso = pesoTotal(evaluaciones);

  let sumaConocida = 0;
  for (const e of evaluaciones) {
    if (e.id === idPendiente) continue;
    const tieneNota = e.nota !== null && e.nota !== undefined && e.nota !== '';
    const valor = tieneNota ? Number(e.nota) : Number(hipoteticas[e.id] ?? 0);
    sumaConocida += valor * Number(e.peso);
  }

  const pesoObjetivo = Number(objetivoEval.peso);
  if (pesoObjetivo === 0) return { valor: null, viable: false, mensaje: 'Esta evaluación tiene 0% de peso.' };

  const necesaria = (objetivo * peso - sumaConocida) / pesoObjetivo;
  const redondeada = round2(necesaria);

  if (redondeada > 20) {
    return { valor: redondeada, viable: false, mensaje: `Necesitarías ${redondeada}, no es posible (máximo 20).` };
  }
  if (redondeada <= 0) {
    return { valor: 0, viable: true, asegurado: true, mensaje: 'Ya lo tienes asegurado, ¡incluso con un 0!' };
  }
  return { valor: redondeada, viable: true, mensaje: `Necesitas sacar ${redondeada} en esta evaluación.` };
}

export function tablaEscenarios(evaluaciones, idPendiente, valores = [0, 10, 12, 14, 16, 18, 20]) {
  return valores.map((v) => {
    const simuladas = evaluaciones.map((e) => (e.id === idPendiente ? { ...e, nota: v } : e));
    return { nota: v, resultado: notaActual(simuladas) };
  });
}

export function ponderadoGeneral(cursos) {
  const conPeso = cursos.filter((c) => notaActual(c.evaluaciones) !== null && Number(c.creditos) > 0);
  const creditosTotales = conPeso.reduce((s, c) => s + Number(c.creditos), 0);
  if (creditosTotales === 0) return null;
  const suma = conPeso.reduce((s, c) => s + notaActual(c.evaluaciones) * Number(c.creditos), 0);
  return round2(suma / creditosTotales);
}

export function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * "¿Cuánto necesito?" instantáneo para tarjetas: la nota uniforme que habría
 * que sacar en TODO lo pendiente para llegar justo a la nota de aprobación.
 * Si queda una sola evaluación pendiente, incluye su nombre para el mensaje.
 */
export function notaPromedioNecesaria(curso) {
  const { evaluaciones, notaAprobacion = 10.5 } = curso;
  const pend = pendientes(evaluaciones);
  const peso = pesoTotal(evaluaciones);
  if (pend.length === 0 || peso === 0) return null;
  const sumaConocida = evaluadas(evaluaciones).reduce((s, e) => s + Number(e.nota) * Number(e.peso), 0);
  const pesoPend = pesoTotal(pend);
  if (pesoPend === 0) return null;
  const valor = round2((notaAprobacion * peso - sumaConocida) / pesoPend);
  return {
    valor,
    unicaPendiente: pend.length === 1 ? pend[0].nombre : null,
  };
}

/**
 * Estado de un curso de la malla curricular, derivado de los cursos reales
 * (de cualquier ciclo cursado) vinculados a él vía mallaCursoId.
 */
export function estadoMallaCurso(cursosVinculados, cicloActivoId) {
  if (cursosVinculados.length === 0) return 'pendiente';
  if (cursosVinculados.some((c) => estadoCurso(c).estado === 'aprobado')) return 'aprobado';
  const enActivo = cursosVinculados.find((c) => c.cicloId === cicloActivoId);
  if (enActivo) return estadoCurso(enActivo).estado === 'reprobado' ? 'reprobado' : 'cursando';
  const masReciente = cursosVinculados.slice().sort((a, b) => b.orden - a.orden)[0];
  if (masReciente && estadoCurso(masReciente).estado === 'reprobado') return 'reprobado';
  return 'cursando';
}

// Cuál de los cursos reales vinculados mostrar/abrir al tocar un ítem de la malla.
export function cursoRelevanteMalla(cursosVinculados, cicloActivoId) {
  if (cursosVinculados.length === 0) return null;
  const aprobado = cursosVinculados.find((c) => estadoCurso(c).estado === 'aprobado');
  if (aprobado) return aprobado;
  const enActivo = cursosVinculados.find((c) => c.cicloId === cicloActivoId);
  if (enActivo) return enActivo;
  return cursosVinculados.slice().sort((a, b) => b.orden - a.orden)[0];
}

export function avanceMalla(mallaCursos, cursosPorMallaId, cicloActivoId) {
  let aprobados = 0;
  let creditosTotales = 0;
  let creditosAprobados = 0;
  for (const mc of mallaCursos) {
    creditosTotales += Number(mc.creditos) || 0;
    const vinculados = cursosPorMallaId[mc.id] || [];
    if (estadoMallaCurso(vinculados, cicloActivoId) === 'aprobado') {
      aprobados += 1;
      creditosAprobados += Number(mc.creditos) || 0;
    }
  }
  return { totalCursos: mallaCursos.length, aprobados, creditosTotales, creditosAprobados };
}
