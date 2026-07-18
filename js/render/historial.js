import { db } from '../db.js';
import { esc, topbar } from './componentes.js';

export async function renderHistorial(root, ctx) {
  const { perfil } = ctx;

  let filas = [{ id: db.uid(), nombre: '', creditos: 4, nota: '' }];

  root.innerHTML = '';
  root.appendChild(topbar('Cargar ciclo anterior', '#/ponderado', ctx.navigate));

  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div class="card">
      <p class="hint-text" style="margin-top:0">Para cursos que ya terminaste solo hace falta la nota final de cada uno — no necesitas cargar el detalle de evaluaciones. Así tu ponderado general queda completo desde el principio, aunque recién estés empezando a usar la app.</p>
      <div class="field" style="margin-bottom:0">
        <label for="f-nombre-ciclo">Nombre del ciclo</label>
        <input id="f-nombre-ciclo" type="text" placeholder="Ej: 2026-I" maxlength="24" />
      </div>
    </div>

    <div class="section-title" style="margin-top:0">Cursos de ese ciclo</div>
    <div class="card">
      <div class="eval-header historial-row">
        <span>Curso</span><span>Créditos</span><span>Nota final</span><span></span>
      </div>
      <div id="filas-historial"></div>
      <button class="btn btn-secondary btn-block" id="btn-add-fila" style="margin-top:12px">+ Agregar curso</button>
    </div>

    <button class="btn btn-primary btn-block" id="btn-guardar-historial" style="margin-top:8px">Guardar ciclo</button>
  `;
  root.appendChild(wrap);

  function renderFilas() {
    const cont = wrap.querySelector('#filas-historial');
    cont.innerHTML = filas
      .map(
        (f) => `
      <div class="eval-row historial-row" data-id="${f.id}">
        <input type="text" class="nombre-input" value="${esc(f.nombre)}" placeholder="Nombre del curso" />
        <input type="number" class="creditos-input" min="0" max="12" step="1" value="${f.creditos}" />
        <input type="number" class="nota-input" min="0" max="20" step="0.1" value="${f.nota}" placeholder="—" />
        <button class="icon-btn btn-del" aria-label="Eliminar">🗑️</button>
      </div>`
      )
      .join('');

    cont.querySelectorAll('.eval-row').forEach((row) => {
      const id = row.dataset.id;
      const f = filas.find((x) => x.id === id);
      row.querySelector('.nombre-input').addEventListener('input', (e) => {
        f.nombre = e.target.value;
      });
      row.querySelector('.creditos-input').addEventListener('input', (e) => {
        f.creditos = Number(e.target.value) || 0;
      });
      row.querySelector('.nota-input').addEventListener('input', (e) => {
        f.nota = e.target.value;
      });
      row.querySelector('.btn-del').addEventListener('click', () => {
        filas = filas.filter((x) => x.id !== id);
        renderFilas();
      });
    });
  }

  wrap.querySelector('#btn-add-fila').addEventListener('click', () => {
    filas.push({ id: db.uid(), nombre: '', creditos: 4, nota: '' });
    renderFilas();
  });

  wrap.querySelector('#btn-guardar-historial').addEventListener('click', async () => {
    const nombreCiclo = wrap.querySelector('#f-nombre-ciclo').value.trim();
    if (!nombreCiclo) {
      ctx.toast('Ponle un nombre al ciclo (ej: 2026-I)');
      return;
    }
    const cursosValidos = filas.filter((f) => f.nombre.trim() && f.nota !== '');
    if (cursosValidos.length === 0) {
      ctx.toast('Agrega al menos un curso con su nota final');
      return;
    }

    const ciclo = await db.crearCiclo({ perfilId: perfil.id, nombre: nombreCiclo });
    for (const f of cursosValidos) {
      await db.crearCurso({
        perfilId: perfil.id,
        cicloId: ciclo.id,
        nombre: f.nombre.trim(),
        creditos: Number(f.creditos) || 0,
        evaluaciones: [{ id: db.uid(), nombre: 'Nota final', peso: 100, nota: Number(f.nota), tipoNota: 'real' }],
      });
    }
    ctx.toast(`Ciclo "${nombreCiclo}" cargado con ${cursosValidos.length} curso${cursosValidos.length === 1 ? '' : 's'}`);
    ctx.navigate('#/ponderado');
  });

  renderFilas();
}
