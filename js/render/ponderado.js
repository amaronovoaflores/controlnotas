import { db } from '../db.js';
import { ponderadoGeneral, notaActual } from '../calc.js';
import { esc, emptyState, topbar } from './componentes.js';

export async function renderPonderado(root, ctx) {
  const { perfil } = ctx;
  const cursos = await db.listarCursos(perfil.id);
  const ciclos = await db.listarCiclos(perfil.id);

  const acumulado = ponderadoGeneral(cursos);

  root.innerHTML = '';
  root.appendChild(topbar('Mi ponderado', '#/dashboard', ctx.navigate));

  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div class="hero-card">
      <div class="label">Ponderado acumulado</div>
      <div class="value">${acumulado !== null ? acumulado.toFixed(2) : '—'}</div>
      <div class="hint">Considera todos tus cursos con notas cargadas, en todos tus ciclos. Útil para tu próxima matrícula.</div>
    </div>

    <button class="btn btn-secondary btn-block" id="btn-cargar-historial" style="margin-bottom:18px">📚 Cargar un ciclo que ya cursaste</button>

    <div id="por-ciclo"></div>
  `;
  root.appendChild(wrap);

  wrap.querySelector('#btn-cargar-historial').addEventListener('click', () => ctx.navigate('#/historial'));

  const porCicloEl = wrap.querySelector('#por-ciclo');

  if (ciclos.length === 0) {
    porCicloEl.innerHTML = emptyState('🎯', 'Crea cursos para empezar a calcular tu ponderado.');
    return;
  }

  porCicloEl.innerHTML = ciclos
    .map((ciclo) => {
      const cursosDelCiclo = cursos.filter((c) => c.cicloId === ciclo.id);
      const pondCiclo = ponderadoGeneral(cursosDelCiclo);
      return `
        <div class="section-title">${esc(ciclo.nombre)}</div>
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px">
            <span class="hint-text">Ponderado del ciclo</span>
            <strong style="font-size:20px">${pondCiclo !== null ? pondCiclo.toFixed(2) : '—'}</strong>
          </div>
          ${cursosDelCiclo.length === 0
            ? `<div class="hint-text">Sin cursos todavía.</div>`
            : cursosDelCiclo
                .map((c) => {
                  const nota = notaActual(c.evaluaciones);
                  return `
                <div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px solid var(--border)">
                  <span>${esc(c.nombre)} <span class="hint-text">(${c.creditos} cr.)</span></span>
                  <strong>${nota !== null ? nota.toFixed(2) : '—'}</strong>
                </div>`;
                })
                .join('')}
        </div>
      `;
    })
    .join('');
}
