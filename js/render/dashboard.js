import { db } from '../db.js';
import { estadoCurso, ponderadoGeneral, pesoTotal, evaluadas, notaPromedioNecesaria } from '../calc.js';
import { esc, badgeHtml, progressBar, bottomSheet } from './componentes.js';

async function ciclosDelPerfil(perfilId) {
  let ciclos = await db.listarCiclos(perfilId);
  if (ciclos.length === 0) {
    const nuevo = await db.crearCiclo({ perfilId, nombre: 'Ciclo actual' });
    ciclos = [nuevo];
  }
  return ciclos;
}

async function cicloActivoId(perfil, ciclos) {
  const key = `cicloActivo:${perfil.id}`;
  let id = await db.getMeta(key);
  if (!id || !ciclos.some((c) => c.id === id)) {
    id = ciclos[0].id;
    await db.setMeta(key, id);
  }
  return id;
}

export async function renderDashboard(root, ctx) {
  const { perfil } = ctx;
  const ciclos = await ciclosDelPerfil(perfil.id);
  const activoId = await cicloActivoId(perfil, ciclos);
  const todosCursos = await db.listarCursos(perfil.id);
  const cursos = todosCursos.filter((c) => c.cicloId === activoId).sort((a, b) => a.orden - b.orden);

  const ponderado = ponderadoGeneral(cursos);

  const cicloActivoObj = ciclos.find((c) => c.id === activoId);

  root.innerHTML = `
    <div class="header">
      <div>
        <h1>Hola, ${esc(perfil.nombre)} 👋</h1>
      </div>
      <button class="avatar" id="btn-perfil" style="background:${perfil.colorTema}22;color:${perfil.colorTema}">${iniciales(perfil.nombre)}</button>
    </div>

    <div class="ciclo-actual-row">
      <div class="hint-text" style="margin-bottom:2px">Ciclo actual</div>
      <button class="ciclo-nombre-btn" id="btn-editar-ciclo">${esc(cicloActivoObj?.nombre || '')} <span class="edit-icon">✏️</span></button>
    </div>

    ${ciclos.length > 1 ? cicloSelector(ciclos, activoId) : ''}

    <button class="hero-card hero-card-btn" id="btn-ver-ponderado">
      <div class="label">Ponderado general</div>
      <div class="value">${ponderado !== null ? ponderado.toFixed(2) : '—'}</div>
      <div class="hint">${ponderado !== null ? 'Toca para ver el detalle por ciclo →' : 'Agrega notas para ver tu ponderado'}</div>
    </button>

    <div class="section-title" style="margin-top:0">Mis cursos vigentes</div>
    <div id="lista-cursos"></div>
  `;

  root.querySelector('#btn-perfil').addEventListener('click', () => ctx.navigate('#/perfiles'));
  root.querySelector('#btn-ver-ponderado').addEventListener('click', () => ctx.navigate('#/ponderado'));

  root.querySelector('#btn-editar-ciclo').addEventListener('click', () => {
    bottomSheet({
      titulo: '¿Cómo se llama este ciclo?',
      placeholder: 'Ej: 2026-II',
      valor: cicloActivoObj?.nombre || '',
      onOk: async (nombre) => {
        cicloActivoObj.nombre = nombre;
        await db.actualizarCiclo(cicloActivoObj);
        ctx.refresh();
      },
    });
  });

  const selCiclo = root.querySelector('#sel-ciclo');
  if (selCiclo) {
    selCiclo.addEventListener('change', async () => {
      await db.setMeta(`cicloActivo:${perfil.id}`, selCiclo.value);
      ctx.refresh();
    });
  }

  const lista = root.querySelector('#lista-cursos');
  if (cursos.length === 0) {
    const malla = await db.listarMalla(perfil.id);
    const tieneMalla = malla.length > 0;
    lista.innerHTML = `
      <div class="onboarding">
        <button class="onboarding-paso${tieneMalla ? ' hecho' : ''}" data-ir="#/malla">
          <span class="num">${tieneMalla ? '✅' : '1'}</span>
          <span class="texto"><strong>Sube tu malla curricular</strong><br /><span class="hint-text">Con el PDF de tu universidad o pegando el texto</span></span>
        </button>
        <button class="onboarding-paso" data-ir="#/malla">
          <span class="num">2</span>
          <span class="texto"><strong>Marca los cursos que llevas este ciclo</strong><br /><span class="hint-text">Con un checkbox por curso, sin escribir nada</span></span>
        </button>
        <div class="onboarding-paso deshabilitado">
          <span class="num">3</span>
          <span class="texto"><strong>Carga tu primera nota</strong><br /><span class="hint-text">Y te decimos cuánto necesitas para aprobar</span></span>
        </div>
        <button class="btn btn-ghost btn-block" id="btn-manual" style="margin-top:4px">Prefiero crear un curso a mano</button>
      </div>
    `;
    lista.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => ctx.navigate(b.dataset.ir)));
    lista.querySelector('#btn-manual').addEventListener('click', async () => {
      const curso = await db.crearCurso({ perfilId: perfil.id, cicloId: activoId, nombre: 'Nuevo curso' });
      ctx.navigate(`#/curso/${curso.id}`);
    });
  } else {
    lista.innerHTML = cursos.map((c) => cursoCardHtml(c)).join('');
    lista.querySelectorAll('.curso-card').forEach((el) => {
      el.addEventListener('click', () => ctx.navigate(`#/curso/${el.dataset.id}`));
    });
  }

  const fab = document.createElement('button');
  fab.className = 'fab';
  fab.textContent = '+';
  fab.setAttribute('aria-label', 'Nuevo curso');
  fab.addEventListener('click', async () => {
    const curso = await db.crearCurso({ perfilId: perfil.id, cicloId: activoId, nombre: 'Nuevo curso' });
    ctx.navigate(`#/curso/${curso.id}`);
  });
  root.appendChild(fab);
}

function cicloSelector(ciclos, activoId) {
  return `
    <div class="field" style="margin-bottom:16px">
      <select id="sel-ciclo">
        ${ciclos.map((c) => `<option value="${c.id}" ${c.id === activoId ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}
      </select>
    </div>
  `;
}

function fraseNecesitas(curso, estado) {
  if (estado === 'asegurado') return '🔒 Ya la tienes asegurada, ¡relájate!';
  if (estado === 'imposible') return '💔 Este ya no alcanza, enfócate en los demás';
  if (estado === 'aprobado') return '🎉 ¡Aprobado!';
  if (estado === 'reprobado') return null;
  const r = notaPromedioNecesaria(curso);
  if (!r || evaluadas(curso.evaluaciones).length === 0) return null;
  if (r.valor <= 0) return '🔒 Ya la tienes asegurada, ¡relájate!';
  const donde = r.unicaPendiente ? `en ${r.unicaPendiente}` : 'de promedio en lo que falta';
  const emoji = r.valor > 16 ? '🔥' : '🎯';
  return `${emoji} Necesitas ${r.valor.toFixed(1)} ${donde} para aprobar`;
}

function cursoCardHtml(curso) {
  const { estado, nota } = estadoCurso(curso);
  const evals = evaluadas(curso.evaluaciones);
  const peso = pesoTotal(evals);
  const frase = fraseNecesitas(curso, estado);
  return `
    <button class="curso-card" data-id="${curso.id}" style="border-left-color:${curso.color}">
      <div class="curso-card-top">
        <div>
          <h3>${esc(curso.nombre)}</h3>
          <div class="creditos">${curso.creditos} créditos · aprueba con ${curso.notaAprobacion}</div>
        </div>
        <div style="text-align:right">
          <div class="nota" style="color:${nota !== null ? curso.color : 'var(--text-soft)'}">${nota !== null ? nota.toFixed(2) : '—'}</div>
          ${badgeHtml(estado)}
        </div>
      </div>
      ${frase ? `<div class="frase-necesitas">${frase}</div>` : ''}
      ${progressBar(peso)}
    </button>
  `;
}

function iniciales(nombre) {
  return nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('');
}
