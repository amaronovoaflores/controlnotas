import { db } from '../db.js';
import { pendientes, notaNecesaria, tablaEscenarios } from '../calc.js';
import { esc, topbar, emptyState } from './componentes.js';

export async function renderSimulador(root, ctx, cursoId) {
  const curso = await db.obtenerCurso(cursoId);
  if (!curso) {
    root.innerHTML = '<p>Curso no encontrado.</p>';
    return;
  }

  root.innerHTML = '';
  root.appendChild(topbar(`Simular: ${curso.nombre}`, `#/curso/${curso.id}`, ctx.navigate));

  const pend = pendientes(curso.evaluaciones);
  if (pend.length === 0) {
    const div = document.createElement('div');
    div.innerHTML = emptyState('🎉', 'Ya tienes todas las notas cargadas en este curso. No queda nada por simular.');
    root.appendChild(div);
    return;
  }

  const state = {
    idPendiente: pend[0].id,
    objetivo: curso.notaAprobacion,
    hipoteticas: Object.fromEntries(pend.map((e) => [e.id, curso.notaAprobacion])),
  };

  const wrap = document.createElement('div');
  root.appendChild(wrap);

  function render() {
    const otrasPendientes = pend.filter((e) => e.id !== state.idPendiente);

    wrap.innerHTML = `
      ${pend.length > 1 ? `
      <div class="section-title" style="margin-top:0">¿Qué evaluación quieres resolver?</div>
      <div class="chip-row" id="chip-pend">
        ${pend.map((e) => `<button class="chip${e.id === state.idPendiente ? ' active' : ''}" data-id="${e.id}">${esc(e.nombre)} (${e.peso}%)</button>`).join('')}
      </div>` : ''}

      <div class="card">
        <div class="field">
          <label for="f-objetivo">Nota que quieres obtener en el curso</label>
          <input id="f-objetivo" type="number" step="0.1" min="0" max="${curso.notaMaxima}" value="${state.objetivo}" />
          <div class="hint-text">La nota mínima para aprobar es ${curso.notaAprobacion}.</div>
        </div>

        ${otrasPendientes.length > 0 ? `
          <div class="section-title" style="margin-top:16px">Supongamos que en las demás pendientes sacas:</div>
          ${otrasPendientes.map((e) => `
            <div class="field">
              <label for="hip-${e.id}">${esc(e.nombre)} (${e.peso}%)</label>
              <input id="hip-${e.id}" type="number" step="0.1" min="0" max="${curso.notaMaxima}" value="${state.hipoteticas[e.id]}" data-id="${e.id}" />
            </div>
          `).join('')}
        ` : ''}
      </div>

      <div id="resultado"></div>

      <div class="section-title">Si sacas distintas notas en "${esc(pend.find((e) => e.id === state.idPendiente)?.nombre || '')}"</div>
      <div class="card">
        <table class="scenario-table" id="tabla-escenarios"></table>
      </div>
    `;

    const chipRow = wrap.querySelector('#chip-pend');
    if (chipRow) {
      chipRow.querySelectorAll('.chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          state.idPendiente = chip.dataset.id;
          render();
        });
      });
    }

    wrap.querySelector('#f-objetivo').addEventListener('input', (e) => {
      state.objetivo = Number(e.target.value) || 0;
      renderResultado();
      renderTabla();
    });

    otrasPendientes.forEach((e) => {
      const input = wrap.querySelector(`#hip-${e.id}`);
      input.addEventListener('input', (ev) => {
        state.hipoteticas[e.id] = Number(ev.target.value) || 0;
        renderResultado();
        renderTabla();
      });
    });

    renderResultado();
    renderTabla();
  }

  function renderResultado() {
    const resultadoEl = wrap.querySelector('#resultado');
    const r = notaNecesaria({
      evaluaciones: curso.evaluaciones,
      objetivo: state.objetivo,
      idPendiente: state.idPendiente,
      hipoteticas: state.hipoteticas,
    });

    let clase = 'ok';
    if (!r.viable) clase = 'danger';
    else if (r.asegurado) clase = 'ok';
    else if (r.valor > curso.notaAprobacion + (curso.notaMaxima - curso.notaAprobacion) * 0.6) clase = 'warn';

    resultadoEl.innerHTML = `
      <div class="result-box ${clase}">
        <div class="numero">${r.valor !== null ? r.valor.toFixed(2) : '—'}</div>
        <div>${esc(r.mensaje)}</div>
      </div>
    `;
  }

  function renderTabla() {
    const evaluacionesConHipoteticas = curso.evaluaciones.map((e) => {
      if (e.id === state.idPendiente) return e;
      if (e.id in state.hipoteticas) return { ...e, nota: state.hipoteticas[e.id] };
      return e;
    });
    const filas = tablaEscenarios(evaluacionesConHipoteticas, state.idPendiente);
    const tabla = wrap.querySelector('#tabla-escenarios');
    tabla.innerHTML = `
      <tr><th>Si sacas</th>${filas.map((f) => `<td>${f.nota}</td>`).join('')}</tr>
      <tr><th>Tu nota sería</th>${filas.map((f) => `<td><strong>${f.resultado !== null ? f.resultado.toFixed(2) : '—'}</strong></td>`).join('')}</tr>
    `;
  }

  render();
}
