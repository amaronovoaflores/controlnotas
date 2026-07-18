import { db } from '../db.js';
import { estadoCurso, pesoTotal, pendientes } from '../calc.js';
import { esc, badgeHtml, topbar, COLORES, lanzarConfeti } from './componentes.js';

let guardarTimeout = null;
function guardarDebounced(curso) {
  clearTimeout(guardarTimeout);
  guardarTimeout = setTimeout(() => db.actualizarCurso(curso), 250);
}

// Reparte `total` en `n` partes enteras que suman exactamente `total`
// (el resto se acumula en las primeras partes en vez de perderse).
function repartirPeso(total, n) {
  const base = Math.floor(total / n);
  const resto = Math.round(total) - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < resto ? 1 : 0));
}

const PLANTILLAS_40 = {
  practicas: ['Práctica 1', 'Práctica 2', 'Práctica 3', 'Oral'],
  examenes: ['Examen 1', 'Examen 2', 'Examen 3'],
  unica: ['Evaluación del profesor'],
};

export async function renderCurso(root, ctx, cursoId) {
  const curso = await db.obtenerCurso(cursoId);
  if (!curso) {
    root.innerHTML = '<p>Curso no encontrado.</p>';
    return;
  }

  root.innerHTML = '';
  root.appendChild(topbar(curso.nombre || 'Curso', '#/dashboard', ctx.navigate));

  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div id="resumen"></div>

    <div class="section-title" style="margin-top:0">Evaluaciones</div>
    <div class="card">
      <div class="eval-header">
        <span>Nombre</span><span>Peso %</span><span>Nota</span><span></span><span></span>
      </div>
      <div id="eval-list"></div>
      <div id="peso-hint" class="hint-text"></div>
      <button class="btn btn-secondary btn-block" id="btn-add-eval" style="margin-top:12px">+ Agregar evaluación</button>

      <div class="section-title" style="font-size:13px; margin:18px 0 8px">¿Cómo reparte tu profesor el resto?</div>
      <div class="chip-row" id="chips-plantilla" style="margin-bottom:0">
        <button type="button" class="chip" data-modo="practicas">3 prácticas + 1 oral</button>
        <button type="button" class="chip" data-modo="examenes">3 exámenes</button>
        <button type="button" class="chip" data-modo="unica">Nota única</button>
      </div>
    </div>

    <div style="display:flex; gap:10px; margin-top:8px">
      <button class="btn btn-primary btn-block" id="btn-simular">🎯 Simular escenarios</button>
    </div>

    <details class="config-plegada">
      <summary>⚙️ Configuración del curso</summary>
      <div class="card" style="margin-top:10px">
        <div class="field">
          <label for="f-nombre">Nombre del curso</label>
          <input id="f-nombre" type="text" value="${esc(curso.nombre)}" maxlength="40" />
        </div>
        <div class="field-row">
          <div class="field">
            <label for="f-creditos">Créditos</label>
            <input id="f-creditos" type="number" min="0" step="1" value="${curso.creditos}" />
          </div>
          <div class="field">
            <label for="f-aprobacion">Nota mínima</label>
            <input id="f-aprobacion" type="number" min="0" max="20" step="0.1" value="${curso.notaAprobacion}" />
          </div>
        </div>
        <div class="field">
          <label>Color</label>
          <div class="swatch-row" id="swatches-curso"></div>
        </div>
        <button class="btn btn-danger btn-block" id="btn-eliminar">Eliminar curso</button>
      </div>
    </details>
  `;
  root.appendChild(wrap);

  // Swatches
  const swatchesEl = root.querySelector('#swatches-curso');
  swatchesEl.innerHTML = COLORES.map(
    (c) => `<button type="button" class="swatch${c === curso.color ? ' selected' : ''}" style="background:${c}" data-color="${c}"></button>`
  ).join('');
  swatchesEl.querySelectorAll('.swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      curso.color = sw.dataset.color;
      swatchesEl.querySelectorAll('.swatch').forEach((s) => s.classList.remove('selected'));
      sw.classList.add('selected');
      guardarDebounced(curso);
    });
  });

  root.querySelector('#f-nombre').addEventListener('change', (e) => {
    curso.nombre = e.target.value.trim() || 'Curso sin nombre';
    guardarDebounced(curso);
    root.querySelector('.topbar h1').textContent = curso.nombre;
  });
  root.querySelector('#f-creditos').addEventListener('input', (e) => {
    curso.creditos = Number(e.target.value) || 0;
    guardarDebounced(curso);
  });
  root.querySelector('#f-aprobacion').addEventListener('input', (e) => {
    curso.notaAprobacion = Number(e.target.value) || 0;
    guardarDebounced(curso);
    renderResumenYPeso();
  });

  function renderEvalList() {
    const listEl = root.querySelector('#eval-list');
    listEl.innerHTML = curso.evaluaciones
      .map(
        (ev) => `
      <div class="eval-row" data-id="${ev.id}">
        <input type="text" class="nombre-input" value="${esc(ev.nombre)}" placeholder="Ej: Parcial 1" />
        <input type="number" class="peso-input" min="0" max="100" step="1" value="${ev.peso}" />
        <input type="number" class="nota-input${ev.tipoNota === 'estimado' ? ' estimado' : ''}" min="0" max="${curso.notaMaxima}" step="0.1" value="${ev.nota ?? ''}" placeholder="—" />
        <button type="button" class="tipo-toggle${ev.tipoNota === 'estimado' ? ' activo' : ''}" aria-label="Marcar como nota estimada" title="Nota estimada (no confirmada por el profesor)">~</button>
        <button class="icon-btn btn-del" aria-label="Eliminar">🗑️</button>
      </div>`
      )
      .join('');

    listEl.querySelectorAll('.eval-row').forEach((row) => {
      const id = row.dataset.id;
      const ev = curso.evaluaciones.find((e) => e.id === id);

      row.querySelector('.nombre-input').addEventListener('change', (e) => {
        ev.nombre = e.target.value.trim() || 'Evaluación';
        guardarDebounced(curso);
      });
      row.querySelector('.peso-input').addEventListener('input', (e) => {
        ev.peso = Number(e.target.value) || 0;
        guardarDebounced(curso);
        renderResumenYPeso();
      });
      const notaInput = row.querySelector('.nota-input');
      notaInput.addEventListener('input', (e) => {
        const v = e.target.value;
        ev.nota = v === '' ? null : Number(v);
        notaInput.classList.toggle('nota-baja', ev.nota !== null && ev.nota < curso.notaAprobacion);
        notaInput.classList.toggle('nota-ok', ev.nota !== null && ev.nota >= curso.notaAprobacion);
        guardarDebounced(curso);
        renderResumenYPeso();
      });
      notaInput.dispatchEvent(new Event('input'));

      row.querySelector('.tipo-toggle').addEventListener('click', () => {
        ev.tipoNota = ev.tipoNota === 'estimado' ? 'real' : 'estimado';
        guardarDebounced(curso);
        renderEvalList();
      });

      row.querySelector('.btn-del').addEventListener('click', () => {
        curso.evaluaciones = curso.evaluaciones.filter((e2) => e2.id !== id);
        guardarDebounced(curso);
        renderEvalList();
        renderResumenYPeso();
      });
    });
  }

  let estadoAnterior = null;

  function renderResumenYPeso() {
    const peso = pesoTotal(curso.evaluaciones);
    const hint = root.querySelector('#peso-hint');
    if (curso.evaluaciones.length === 0) {
      hint.textContent = '';
    } else if (peso === 100) {
      hint.textContent = `✓ Los pesos suman 100%`;
      hint.className = 'hint-text ok';
    } else {
      hint.textContent = `Los pesos suman ${peso}%, deberían sumar 100%`;
      hint.className = 'hint-text error';
    }

    const info = estadoCurso(curso);
    const celebrar = ['aprobado', 'asegurado'].includes(info.estado) && estadoAnterior !== null && !['aprobado', 'asegurado'].includes(estadoAnterior);
    if (celebrar) lanzarConfeti();
    estadoAnterior = info.estado;
    const resumenEl = root.querySelector('#resumen');
    resumenEl.innerHTML = `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center">
          <div>
            <div class="hint-text">Nota actual</div>
            <div style="font-size:28px; font-weight:800">${info.nota !== null ? info.nota.toFixed(2) : '—'}</div>
          </div>
          ${badgeHtml(info.estado)}
        </div>
        <p style="color:var(--text-soft); font-size:14px; margin-bottom:0">${esc(info.mensaje)}</p>
      </div>
    `;

    const btnSimular = root.querySelector('#btn-simular');
    const hayPendientes = pendientes(curso.evaluaciones).length > 0 && peso === 100;
    btnSimular.disabled = !hayPendientes;
    btnSimular.title = hayPendientes ? '' : 'Agrega evaluaciones pendientes (con pesos sumando 100%) para simular';
  }

  root.querySelector('#btn-add-eval').addEventListener('click', () => {
    curso.evaluaciones.push({ id: db.uid(), nombre: `Evaluación ${curso.evaluaciones.length + 1}`, peso: 0, nota: null, tipoNota: 'real' });
    guardarDebounced(curso);
    renderEvalList();
    renderResumenYPeso();
  });

  root.querySelectorAll('#chips-plantilla .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const restante = Math.max(0, 100 - pesoTotal(curso.evaluaciones));
      if (restante <= 0) {
        ctx.toast('Ya no queda % disponible, ajusta los pesos primero');
        return;
      }
      const nombres = PLANTILLAS_40[chip.dataset.modo];
      const pesos = repartirPeso(restante, nombres.length);
      const nuevos = nombres.map((nombre, i) => ({ id: db.uid(), nombre, peso: pesos[i], nota: null, tipoNota: 'real' }));
      curso.evaluaciones.push(...nuevos);
      guardarDebounced(curso);
      renderEvalList();
      renderResumenYPeso();
    });
  });

  root.querySelector('#btn-simular').addEventListener('click', () => {
    ctx.navigate(`#/simulador/${curso.id}`);
  });

  root.querySelector('#btn-eliminar').addEventListener('click', async () => {
    if (confirm(`¿Eliminar "${curso.nombre}"? Esta acción no se puede deshacer.`)) {
      await db.eliminarCurso(curso.id);
      ctx.toast('Curso eliminado');
      ctx.navigate('#/dashboard');
    }
  });

  renderEvalList();
  renderResumenYPeso();
}
