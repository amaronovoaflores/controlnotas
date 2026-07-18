import { db } from '../db.js';
import { setPerfilActivo } from '../app.js';
import { esc, COLORES } from './componentes.js';

export async function renderPerfiles(root, ctx) {
  const perfiles = await db.listarPerfiles();

  root.innerHTML = `
    <div class="centered-screen">
      <div class="brand-title">
        <div class="logo">📚</div>
        <h1>Controlnotas</h1>
        <p>Sabe si vas a aprobar, antes del examen.</p>
      </div>

      ${perfiles.length
        ? `<div class="section-title">¿Quién eres?</div>
           <div class="profile-grid" id="grid-perfiles"></div>`
        : ''}

      <div class="card" id="card-nuevo">
        <div class="section-title" style="margin-top:0">Crear perfil nuevo</div>
        <div class="field">
          <label for="input-nombre">Nombre</label>
          <input id="input-nombre" type="text" placeholder="Ej: Camila" maxlength="24" />
        </div>
        <div class="field">
          <label>Color</label>
          <div class="swatch-row" id="swatches"></div>
        </div>
        <button class="btn btn-primary btn-block" id="btn-crear">Empezar</button>
      </div>
    </div>
  `;

  const grid = root.querySelector('#grid-perfiles');
  if (grid) {
    grid.innerHTML = perfiles
      .map(
        (p) => `
        <button class="profile-item" data-id="${p.id}">
          <span class="emoji" style="background:${p.colorTema}">${esc(iniciales(p.nombre))}</span>
          <span>${esc(p.nombre)}</span>
        </button>`
      )
      .join('');
    grid.querySelectorAll('.profile-item').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await setPerfilActivo(btn.dataset.id);
        ctx.navigate('#/dashboard');
      });
    });
  }

  const swatchesEl = root.querySelector('#swatches');
  let colorElegido = COLORES[Math.floor(Math.random() * COLORES.length)];
  swatchesEl.innerHTML = COLORES.map(
    (c) => `<button type="button" class="swatch${c === colorElegido ? ' selected' : ''}" style="background:${c}" data-color="${c}"></button>`
  ).join('');
  swatchesEl.querySelectorAll('.swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      colorElegido = sw.dataset.color;
      swatchesEl.querySelectorAll('.swatch').forEach((s) => s.classList.remove('selected'));
      sw.classList.add('selected');
    });
  });

  root.querySelector('#btn-crear').addEventListener('click', async () => {
    const nombre = root.querySelector('#input-nombre').value.trim();
    if (!nombre) {
      ctx.toast('Escribe un nombre para continuar');
      return;
    }
    const perfil = await db.crearPerfil({ nombre, colorTema: colorElegido });
    await setPerfilActivo(perfil.id);
    ctx.toast(`¡Bienvenida, ${nombre}!`);
    ctx.navigate('#/dashboard');
  });
}

function iniciales(nombre) {
  return nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('');
}
