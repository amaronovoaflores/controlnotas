import { db } from '../db.js';
import { parseMallaTexto } from '../malla-parser.js';
import { estadoMallaCurso, cursoRelevanteMalla, avanceMalla, estadoCurso } from '../calc.js';
import { esc, topbar } from './componentes.js';
import { extraerTextoPdf } from '../pdf-extractor.js';

const ESTADO_INFO = {
  pendiente: { texto: 'Pendiente' },
  cursando: { texto: 'Cursando' },
  aprobado: { texto: 'Aprobado' },
  reprobado: { texto: 'Reprobado' },
};

async function obtenerCicloActivo(perfilId) {
  const ciclos = await db.listarCiclos(perfilId);
  if (ciclos.length === 0) return null;
  const id = await db.getMeta(`cicloActivo:${perfilId}`);
  return id && ciclos.some((c) => c.id === id) ? id : ciclos[0].id;
}

function agruparPorCiclo(malla) {
  const map = new Map();
  for (const mc of malla) {
    if (!map.has(mc.numeroCiclo)) map.set(mc.numeroCiclo, []);
    map.get(mc.numeroCiclo).push(mc);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]);
}

export async function renderMalla(root, ctx) {
  const { perfil } = ctx;
  const activoId = await obtenerCicloActivo(perfil.id);
  let malla = await db.listarMalla(perfil.id);

  // Autoguardado de cambios sin confirmar: si el usuario sale de la pantalla
  // de edición sin tocar "Guardar currícula" (o ni siquiera se da cuenta de
  // que existe ese botón), no queremos que pierda lo que ya subió/pegó.
  const claveBorrador = `mallaBorrador:${perfil.id}`;
  const borradorGuardado = await db.getMeta(claveBorrador);
  const hayBorrador = Array.isArray(borradorGuardado) && borradorGuardado.length > 0;

  let vista = malla.length === 0 || hayBorrador ? 'editar' : 'progreso';
  let draft = hayBorrador ? borradorGuardado : malla.map((m) => ({ ...m }));
  let cicloSeleccion = null;

  root.innerHTML = '';
  const wrap = document.createElement('div');
  root.appendChild(wrap);

  function guardarBorrador() {
    db.setMeta(claveBorrador, draft);
  }

  function limpiarBorrador() {
    db.setMeta(claveBorrador, null);
  }

  async function recargar() {
    malla = await db.listarMalla(perfil.id);
  }

  function irAEditar() {
    draft = malla.map((m) => ({ ...m }));
    vista = 'editar';
    render();
  }

  async function obtenerVinculos() {
    const todosCursos = await db.listarCursos(perfil.id);
    const cursosPorMallaId = {};
    for (const c of todosCursos) {
      if (!c.mallaCursoId) continue;
      (cursosPorMallaId[c.mallaCursoId] ||= []).push(c);
    }
    return cursosPorMallaId;
  }

  // Un curso de la malla es "accionable" (se puede marcar para agregar) si no
  // tiene ya un curso real en el ciclo activo ni fue aprobado en uno anterior.
  function esAccionable(vinculados) {
    if (vinculados.some((c) => c.cicloId === activoId)) return false;
    const relevante = cursoRelevanteMalla(vinculados, activoId);
    if (relevante && estadoCurso(relevante).estado === 'aprobado') return false;
    return true;
  }

  async function irASeleccionar() {
    const cursosPorMallaId = await obtenerVinculos();
    const porCiclo = agruparPorCiclo(malla);
    let elegido = porCiclo[0]?.[0] ?? 1;
    for (const [numero, cursos] of porCiclo) {
      if (cursos.some((mc) => esAccionable(cursosPorMallaId[mc.id] || []))) {
        elegido = numero;
        break;
      }
    }
    cicloSeleccion = elegido;
    vista = 'seleccionar';
    render();
  }

  async function render() {
    if (vista === 'progreso') await renderProgreso();
    else if (vista === 'seleccionar') await renderSeleccionar();
    else renderEditar();
  }

  async function renderProgreso() {
    const cursosPorMallaId = await obtenerVinculos();
    const avance = avanceMalla(malla, cursosPorMallaId, activoId);
    const pct = avance.creditosTotales ? Math.round((avance.creditosAprobados / avance.creditosTotales) * 100) : 0;
    const porCiclo = agruparPorCiclo(malla);

    wrap.innerHTML = `
      <div class="header">
        <div>
          <h1>Mi malla</h1>
          <div class="subtitle">${avance.aprobados}/${avance.totalCursos} cursos aprobados</div>
        </div>
        <button class="btn btn-ghost" id="btn-editar">✏️ Editar</button>
      </div>

      <div class="card">
        <div class="progress"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="hint-text" style="margin-top:8px">${avance.creditosAprobados} de ${avance.creditosTotales} créditos aprobados</div>
      </div>

      <button class="btn btn-primary btn-block" id="btn-marcar-ciclo" style="margin-bottom:18px">✅ Marcar cursos de este ciclo</button>

      <div id="ciclos-malla"></div>
    `;

    wrap.querySelector('#btn-editar').addEventListener('click', irAEditar);
    wrap.querySelector('#btn-marcar-ciclo').addEventListener('click', irASeleccionar);

    const cont = wrap.querySelector('#ciclos-malla');
    cont.innerHTML = porCiclo
      .map(([numero, cursos]) => {
        const aprobadosCiclo = cursos.filter(
          (mc) => estadoMallaCurso(cursosPorMallaId[mc.id] || [], activoId) === 'aprobado'
        ).length;
        return `
          <div class="malla-ciclo-header">
            <span>Ciclo ${numero}</span>
            <span class="avance">${aprobadosCiclo}/${cursos.length}</span>
          </div>
          <div class="card">
            ${cursos.map((mc) => itemHtml(mc, cursosPorMallaId[mc.id] || [])).join('')}
          </div>
        `;
      })
      .join('');

    cont.querySelectorAll('.malla-item').forEach((el) => {
      el.addEventListener('click', async () => {
        const mc = malla.find((m) => m.id === el.dataset.id);
        const vinculados = cursosPorMallaId[mc.id] || [];

        // Si ya existe un curso de este ítem en el ciclo activo (cursando o reprobado
        // este mismo término), siempre vamos ahí en vez de crear uno nuevo.
        const enActivo = vinculados.find((c) => c.cicloId === activoId);
        if (enActivo) {
          ctx.navigate(`#/curso/${enActivo.id}`);
          return;
        }

        // Si ya lo aprobó en un ciclo anterior, mostramos ese registro.
        const relevante = cursoRelevanteMalla(vinculados, activoId);
        if (relevante && estadoCurso(relevante).estado === 'aprobado') {
          ctx.navigate(`#/curso/${relevante.id}`);
          return;
        }

        // Pendiente, o reprobado en un ciclo pasado sin retomar aún: crear uno nuevo.
        if (!activoId) {
          ctx.toast('Primero crea un ciclo desde Inicio para poder cargar notas');
          return;
        }
        const nuevo = await db.crearCurso({
          perfilId: perfil.id,
          cicloId: activoId,
          mallaCursoId: mc.id,
          nombre: mc.nombre,
          creditos: mc.creditos,
        });
        ctx.navigate(`#/curso/${nuevo.id}`);
      });
    });
  }

  function itemHtml(mc, vinculados) {
    const estado = estadoMallaCurso(vinculados, activoId);
    return `
      <div class="malla-item" data-id="${mc.id}">
        <span class="malla-dot ${estado}"></span>
        <span class="nombre">${esc(mc.nombre)}</span>
        <span class="creditos">${mc.creditos} cr.</span>
        <span class="hint-text">${ESTADO_INFO[estado].texto}</span>
      </div>
    `;
  }

  async function renderSeleccionar() {
    const cursosPorMallaId = await obtenerVinculos();
    const porCiclo = agruparPorCiclo(malla);
    const numerosCiclo = porCiclo.map(([n]) => n);
    if (!numerosCiclo.includes(cicloSeleccion)) cicloSeleccion = numerosCiclo[0] ?? 1;
    const cursosDelCiclo = (porCiclo.find(([n]) => n === cicloSeleccion) || [null, []])[1];

    const seleccionados = new Set(
      cursosDelCiclo.filter((mc) => esAccionable(cursosPorMallaId[mc.id] || [])).map((mc) => mc.id)
    );

    wrap.innerHTML = '';
    wrap.appendChild(topbar('Marcar cursos', '#/malla', () => { vista = 'progreso'; render(); }));

    const cuerpo = document.createElement('div');
    cuerpo.innerHTML = `
      <div class="card">
        <p class="hint-text" style="margin-top:0">Elige el ciclo que estás cursando ahora y marca los cursos que llevas. Se agregan directo desde tu malla, sin escribir nada.</p>
        <div class="field" style="margin-bottom:0">
          <label for="sel-ciclo-marcar">Ciclo</label>
          <select id="sel-ciclo-marcar">
            ${numerosCiclo.map((n) => `<option value="${n}" ${n === cicloSeleccion ? 'selected' : ''}>Ciclo ${n}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="card" id="lista-seleccion"></div>
      <button class="btn btn-primary btn-block" id="btn-agregar-seleccionados"></button>
    `;
    wrap.appendChild(cuerpo);

    function actualizarBoton() {
      const btn = wrap.querySelector('#btn-agregar-seleccionados');
      const n = seleccionados.size;
      btn.textContent = n ? `Agregar ${n} curso${n === 1 ? '' : 's'} seleccionado${n === 1 ? '' : 's'}` : 'Selecciona al menos un curso';
      btn.disabled = n === 0;
    }

    function renderLista() {
      const cont = wrap.querySelector('#lista-seleccion');
      if (cursosDelCiclo.length === 0) {
        cont.innerHTML = `<div class="hint-text">Este ciclo no tiene cursos en tu malla.</div>`;
        return;
      }
      cont.innerHTML = cursosDelCiclo
        .map((mc) => {
          const vinculados = cursosPorMallaId[mc.id] || [];
          const accionable = esAccionable(vinculados);
          const estado = estadoMallaCurso(vinculados, activoId);
          const marcado = seleccionados.has(mc.id);
          return `
            <label class="malla-check-row${accionable ? '' : ' deshabilitado'}">
              <input type="checkbox" data-id="${mc.id}" ${marcado || !accionable ? 'checked' : ''} ${accionable ? '' : 'disabled'} />
              <span class="nombre">${esc(mc.nombre)}</span>
              <span class="creditos">${mc.creditos} cr.</span>
              ${accionable ? '' : `<span class="hint-text">${ESTADO_INFO[estado].texto}</span>`}
            </label>
          `;
        })
        .join('');

      cont.querySelectorAll('input[type="checkbox"]:not(:disabled)').forEach((chk) => {
        chk.addEventListener('change', () => {
          if (chk.checked) seleccionados.add(chk.dataset.id);
          else seleccionados.delete(chk.dataset.id);
          actualizarBoton();
        });
      });
    }

    wrap.querySelector('#sel-ciclo-marcar').addEventListener('change', (e) => {
      cicloSeleccion = Number(e.target.value);
      renderSeleccionar();
    });

    wrap.querySelector('#btn-agregar-seleccionados').addEventListener('click', async () => {
      if (!activoId) {
        ctx.toast('Primero crea un ciclo desde Inicio para poder cargar notas');
        return;
      }
      const items = cursosDelCiclo.filter((mc) => seleccionados.has(mc.id));
      for (const mc of items) {
        await db.crearCurso({
          perfilId: perfil.id,
          cicloId: activoId,
          mallaCursoId: mc.id,
          nombre: mc.nombre,
          creditos: mc.creditos,
        });
      }
      await recargar();
      vista = 'progreso';
      await render();
      ctx.toast(`${items.length} curso${items.length === 1 ? '' : 's'} agregado${items.length === 1 ? '' : 's'} a tu ciclo actual`);
    });

    renderLista();
    actualizarBoton();
  }

  function renderEditar() {
    wrap.innerHTML = '';
    wrap.appendChild(
      topbar('Mi currícula', '#/malla', malla.length > 0 ? () => { vista = 'progreso'; render(); } : ctx.navigate)
    );

    const cuerpo = document.createElement('div');
    cuerpo.innerHTML = `
      ${hayBorrador ? `<div class="card" style="background:var(--warn-bg)"><p class="hint-text" style="margin:0; color:var(--warn)">Recuperamos cursos que habías cargado pero no habías guardado. Revísalos y toca "Guardar currícula" para que no se pierdan.</p></div>` : ''}
      <div class="card">
        <p class="hint-text" style="margin-top:0">Sube el PDF de tu malla y la app lo lee sola, o pega el texto a mano. Agrupa por "Ciclo 1", "Ciclo 2"... con un curso por línea; si pones los créditos al final, los detecta solo.</p>
        <label class="btn btn-secondary btn-block" style="display:flex">
          📄 Subir PDF de mi malla
          <input type="file" id="input-pdf" accept="application/pdf" hidden />
        </label>
        <div id="pdf-estado" class="hint-text" style="min-height:16px"></div>
        <div class="field">
          <textarea id="txt-pegar" placeholder="Ciclo 1
Cálculo I - 4
Física I - 4
Introducción a la Programación, 3

Ciclo 2
Cálculo II - 4
..."></textarea>
        </div>
        <button class="btn btn-secondary btn-block" id="btn-analizar">Analizar texto</button>
      </div>

      <div class="section-title" style="margin-top:0" id="contador-malla">Cursos de tu malla (${draft.length})</div>
      <div class="card">
        <div class="eval-header malla-row">
          <span>Nombre</span><span>Ciclo</span><span>Créditos</span><span></span>
        </div>
        <div id="filas-malla"></div>
        <button class="btn btn-secondary btn-block" id="btn-add-fila" style="margin-top:12px">+ Agregar curso</button>
      </div>

      <div style="height:64px"></div>

      <div class="section-title">Compartir con amigos de tu carrera</div>
      <div class="card">
        <p class="hint-text" style="margin-top:0">¿Alguien más ya armó esta malla? Que te la exporte y la importas aquí, sin tipear nada.</p>
        <button class="btn btn-secondary btn-block" id="btn-exportar-malla">⬇️ Exportar malla</button>
        <label class="btn btn-secondary btn-block" style="margin-top:10px; display:flex">
          ⬆️ Importar malla
          <input type="file" id="input-importar-malla" accept="application/json" hidden />
        </label>
      </div>
    `;
    wrap.appendChild(cuerpo);

    const barraGuardar = document.createElement('div');
    barraGuardar.className = 'sticky-bar';
    barraGuardar.innerHTML = `<button class="btn btn-primary btn-block" id="btn-guardar">Guardar currícula</button>`;
    wrap.appendChild(barraGuardar);

    function actualizarContador() {
      wrap.querySelector('#contador-malla').textContent = `Cursos de tu malla (${draft.length})`;
      const btnGuardar = wrap.querySelector('#btn-guardar');
      btnGuardar.textContent = draft.length ? `Guardar currícula (${draft.length} cursos)` : 'Guardar currícula';
    }

    function renderFilas() {
      const cont = wrap.querySelector('#filas-malla');
      cont.innerHTML = draft
        .map(
          (item) => `
        <div class="eval-row malla-row" data-id="${item.id}">
          <input type="text" class="nombre-input" value="${esc(item.nombre)}" placeholder="Nombre del curso" />
          <input type="number" class="ciclo-input" min="1" max="30" step="1" value="${item.numeroCiclo}" />
          <input type="number" class="creditos-input" min="0" max="12" step="1" value="${item.creditos}" />
          <button class="icon-btn btn-del" aria-label="Eliminar">🗑️</button>
        </div>`
        )
        .join('');

      cont.querySelectorAll('.eval-row').forEach((row) => {
        const id = row.dataset.id;
        const item = draft.find((d) => d.id === id);
        row.querySelector('.nombre-input').addEventListener('input', (e) => {
          item.nombre = e.target.value;
          guardarBorrador();
        });
        row.querySelector('.ciclo-input').addEventListener('input', (e) => {
          item.numeroCiclo = Number(e.target.value) || 1;
          guardarBorrador();
        });
        row.querySelector('.creditos-input').addEventListener('input', (e) => {
          item.creditos = Number(e.target.value) || 0;
          guardarBorrador();
        });
        row.querySelector('.btn-del').addEventListener('click', () => {
          draft = draft.filter((d) => d.id !== id);
          renderFilas();
          actualizarContador();
          guardarBorrador();
        });
      });
    }

    function agregarTextoAMalla(texto) {
      const parsed = parseMallaTexto(texto);
      if (parsed.length === 0) return 0;
      for (const p of parsed) draft.push({ id: db.uid(), ...p });
      renderFilas();
      actualizarContador();
      guardarBorrador();
      return parsed.length;
    }

    wrap.querySelector('#input-pdf').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const estadoEl = wrap.querySelector('#pdf-estado');
      const textarea = wrap.querySelector('#txt-pegar');
      estadoEl.textContent = 'Leyendo tu PDF…';
      estadoEl.classList.remove('error');
      try {
        const buffer = await file.arrayBuffer();
        const texto = await extraerTextoPdf(buffer);
        if (!texto || texto.trim().length < 10) {
          estadoEl.textContent = 'No se pudo leer texto de este PDF (puede ser una imagen escaneada). Copia y pega el texto a mano.';
          estadoEl.classList.add('error');
        } else {
          textarea.value = texto;
          const n = agregarTextoAMalla(texto);
          if (n > 0) {
            textarea.value = '';
            estadoEl.textContent = `${n} cursos detectados y agregados abajo. Revísalos y toca "Guardar currícula".`;
          } else {
            estadoEl.textContent = 'Se leyó el PDF pero no reconocimos cursos automáticamente. Revisa el texto de abajo y toca "Analizar texto".';
            estadoEl.classList.add('error');
          }
        }
      } catch (err) {
        estadoEl.textContent = 'No se pudo leer este PDF. Prueba copiando y pegando el texto a mano.';
        estadoEl.classList.add('error');
      }
      e.target.value = '';
    });

    wrap.querySelector('#btn-analizar').addEventListener('click', () => {
      const textarea = wrap.querySelector('#txt-pegar');
      const n = agregarTextoAMalla(textarea.value);
      if (n === 0) {
        ctx.toast('No se detectaron cursos en el texto pegado');
        return;
      }
      textarea.value = '';
      ctx.toast(`${n} cursos agregados, revísalos antes de guardar`);
    });

    wrap.querySelector('#btn-add-fila').addEventListener('click', () => {
      const maxCiclo = draft.reduce((m, d) => Math.max(m, d.numeroCiclo || 1), 1);
      draft.push({ id: db.uid(), numeroCiclo: maxCiclo, nombre: '', creditos: 3 });
      renderFilas();
      actualizarContador();
      guardarBorrador();
    });

    wrap.querySelector('#btn-guardar').addEventListener('click', async () => {
      const limpio = draft
        .filter((d) => d.nombre && d.nombre.trim())
        .map((d) => ({ numeroCiclo: Number(d.numeroCiclo) || 1, nombre: d.nombre.trim(), creditos: Number(d.creditos) || 0 }));
      if (limpio.length === 0) {
        ctx.toast('Agrega al menos un curso antes de guardar');
        return;
      }
      await db.reemplazarMalla(perfil.id, limpio);
      limpiarBorrador();
      await recargar();
      vista = 'progreso';
      await render();
      ctx.toast('Currícula guardada');
    });

    wrap.querySelector('#btn-exportar-malla').addEventListener('click', async () => {
      const data = await db.exportarMalla(perfil.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `malla-${perfil.nombre.toLowerCase().replace(/\s+/g, '-')}.json`;
      a.click();
      URL.revokeObjectURL(url);
      ctx.toast('Malla exportada');
    });

    wrap.querySelector('#input-importar-malla').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const texto = await file.text();
        const data = JSON.parse(texto);
        const nuevos = await db.importarMalla(perfil.id, data, { reemplazar: false });
        await recargar();
        draft = malla.map((m) => ({ ...m }));
        limpiarBorrador();
        renderFilas();
        actualizarContador();
        ctx.toast(`${nuevos.length} cursos importados`);
      } catch (err) {
        ctx.toast('No se pudo leer el archivo de malla');
      }
      e.target.value = '';
    });

    renderFilas();
  }

  await render();
}
