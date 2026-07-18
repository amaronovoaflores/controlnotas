import { db } from '../db.js';
import { esc, COLORES, bottomSheet } from './componentes.js';

export async function renderAjustes(root, ctx) {
  const { perfil } = ctx;
  const ciclos = await db.listarCiclos(perfil.id);

  root.innerHTML = `
    <div class="header">
      <div>
        <h1>Ajustes</h1>
        <div class="subtitle">${esc(perfil.nombre)}</div>
      </div>
    </div>

    <div class="section-title" style="margin-top:0">Tu perfil</div>
    <div class="card">
      <div class="field">
        <label for="f-nombre">Nombre</label>
        <input id="f-nombre" type="text" value="${esc(perfil.nombre)}" maxlength="24" />
      </div>
      <div class="field">
        <label>Color</label>
        <div class="swatch-row" id="swatches"></div>
      </div>
      <button class="btn btn-secondary btn-block" id="btn-cambiar-perfil">Cambiar de perfil</button>
    </div>

    <div class="section-title">Ciclos</div>
    <div class="card">
      ${ciclos.map((c) => `<div style="padding:6px 0">${esc(c.nombre)}</div>`).join('') || '<div class="hint-text">Todavía no tienes ciclos.</div>'}
      <button class="btn btn-secondary btn-block" id="btn-nuevo-ciclo" style="margin-top:10px">+ Nuevo ciclo</button>
      <button class="btn btn-secondary btn-block" id="btn-cargar-historial" style="margin-top:10px">📚 Cargar ciclo anterior (con notas finales)</button>
    </div>

    <div class="section-title">Respaldo de tus datos</div>
    <div class="card">
      <p class="hint-text" style="margin-top:0">Como todo se guarda en este dispositivo, te recomendamos exportar un respaldo de vez en cuando por si cambias de celular o borras datos del navegador.</p>
      <button class="btn btn-primary btn-block" id="btn-exportar">⬇️ Exportar respaldo</button>
      <label class="btn btn-secondary btn-block" style="margin-top:10px; display:flex">
        ⬆️ Importar respaldo
        <input type="file" id="input-importar" accept="application/json" hidden />
      </label>
    </div>

    <div class="section-title">Zona de riesgo</div>
    <div class="card">
      <button class="btn btn-danger btn-block" id="btn-eliminar-perfil">Eliminar este perfil y todos sus datos</button>
    </div>
  `;

  const swatchesEl = root.querySelector('#swatches');
  swatchesEl.innerHTML = COLORES.map(
    (c) => `<button type="button" class="swatch${c === perfil.colorTema ? ' selected' : ''}" style="background:${c}" data-color="${c}"></button>`
  ).join('');
  swatchesEl.querySelectorAll('.swatch').forEach((sw) => {
    sw.addEventListener('click', async () => {
      perfil.colorTema = sw.dataset.color;
      swatchesEl.querySelectorAll('.swatch').forEach((s) => s.classList.remove('selected'));
      sw.classList.add('selected');
      await db.actualizarPerfil(perfil);
    });
  });

  root.querySelector('#f-nombre').addEventListener('change', async (e) => {
    perfil.nombre = e.target.value.trim() || perfil.nombre;
    await db.actualizarPerfil(perfil);
    ctx.toast('Nombre actualizado');
  });

  root.querySelector('#btn-cambiar-perfil').addEventListener('click', () => ctx.navigate('#/perfiles'));

  root.querySelector('#btn-cargar-historial').addEventListener('click', () => ctx.navigate('#/historial'));

  root.querySelector('#btn-nuevo-ciclo').addEventListener('click', () => {
    bottomSheet({
      titulo: '¿Cómo se llama el nuevo ciclo?',
      placeholder: 'Ej: 2026-II',
      textoBoton: 'Crear ciclo',
      onOk: async (nombre) => {
        const nuevo = await db.crearCiclo({ perfilId: perfil.id, nombre });
        await db.setMeta(`cicloActivo:${perfil.id}`, nuevo.id);
        ctx.toast('Ciclo creado');
        ctx.navigate('#/dashboard');
      },
    });
  });

  root.querySelector('#btn-exportar').addEventListener('click', async () => {
    const data = await db.exportarTodo();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const fecha = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `controlnotas-respaldo-${fecha}.json`;
    a.click();
    URL.revokeObjectURL(url);
    ctx.toast('Respaldo descargado');
  });

  root.querySelector('#input-importar').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const texto = await file.text();
      const data = JSON.parse(texto);
      await db.importarTodo(data, { reemplazar: false });
      ctx.toast('Respaldo importado');
      ctx.navigate('#/dashboard');
    } catch (err) {
      ctx.toast('No se pudo leer el archivo de respaldo');
    }
    e.target.value = '';
  });

  root.querySelector('#btn-eliminar-perfil').addEventListener('click', async () => {
    if (confirm(`¿Eliminar el perfil "${perfil.nombre}" y todos sus cursos y notas? Esta acción no se puede deshacer.`)) {
      await db.eliminarPerfil(perfil.id);
      await db.setMeta('perfilActivoId', null);
      ctx.toast('Perfil eliminado');
      ctx.navigate('#/perfiles');
    }
  });
}
