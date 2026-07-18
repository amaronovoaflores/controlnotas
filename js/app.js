import { db } from './db.js';
import { renderPerfiles } from './render/perfil.js';
import { renderDashboard } from './render/dashboard.js';
import { renderCurso } from './render/curso.js';
import { renderSimulador } from './render/simulador.js';
import { renderPonderado } from './render/ponderado.js';
import { renderMalla } from './render/malla.js';
import { renderHistorial } from './render/historial.js';
import { renderAjustes } from './render/ajustes.js';

const appEl = document.getElementById('app');
const tabbarEl = document.getElementById('tabbar');
const toastEl = document.getElementById('toast');

export function toast(msg, ms = 2200) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (toastEl.hidden = true), ms);
}

export function navigate(route) {
  window.location.hash = route;
}

function parseHash() {
  const hash = window.location.hash.replace(/^#\//, '');
  const [path, ...rest] = hash.split('/');
  return { path: path || 'perfiles', params: rest };
}

async function getPerfilActivo() {
  const id = await db.getMeta('perfilActivoId');
  if (!id) return null;
  const perfiles = await db.listarPerfiles();
  return perfiles.find((p) => p.id === id) || null;
}

export async function setPerfilActivo(id) {
  await db.setMeta('perfilActivoId', id);
}

const ctx = {
  navigate,
  toast,
  refresh: () => router(),
};

async function router() {
  const { path, params } = parseHash();
  const perfil = await getPerfilActivo();

  const rutasSinPerfil = ['perfiles'];
  if (!perfil && !rutasSinPerfil.includes(path)) {
    navigate('#/perfiles');
    return;
  }

  tabbarEl.hidden = !perfil || path === 'perfiles';
  updateActiveTab(path);

  const localCtx = { ...ctx, perfil };

  switch (path) {
    case 'perfiles':
      await renderPerfiles(appEl, localCtx);
      break;
    case 'dashboard':
      await renderDashboard(appEl, localCtx);
      break;
    case 'curso':
      await renderCurso(appEl, localCtx, params[0]);
      break;
    case 'simulador':
      await renderSimulador(appEl, localCtx, params[0]);
      break;
    case 'ponderado':
      await renderPonderado(appEl, localCtx);
      break;
    case 'malla':
      await renderMalla(appEl, localCtx);
      break;
    case 'historial':
      await renderHistorial(appEl, localCtx);
      break;
    case 'ajustes':
      await renderAjustes(appEl, localCtx);
      break;
    default:
      navigate('#/dashboard');
  }
}

function updateActiveTab(path) {
  const tabPath = ['curso', 'simulador', 'ponderado', 'historial'].includes(path) ? 'dashboard' : path;
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === `#/${tabPath}`);
  });
}

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => navigate(btn.dataset.route));
});

window.addEventListener('hashchange', router);
window.addEventListener('DOMContentLoaded', () => {
  if (!window.location.hash) window.location.hash = '#/perfiles';
  router();
});

if ('storage' in navigator && 'persist' in navigator.storage) {
  navigator.storage.persist().catch(() => {});
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
