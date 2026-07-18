export function esc(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

export function badgeInfo(estado) {
  const map = {
    'aprobado': { texto: 'Aprobado', emoji: '✅' },
    'asegurado': { texto: 'Asegurado', emoji: '🔒' },
    'reprobado': { texto: 'Reprobado', emoji: '❌' },
    'imposible': { texto: 'Ya no alcanza', emoji: '⚠️' },
    'riesgo-alto': { texto: 'En riesgo', emoji: '⚡' },
    'en-curso': { texto: 'En curso', emoji: '📘' },
    'incompleto': { texto: 'Pesos incompletos', emoji: '🧮' },
    'sin-datos': { texto: 'Sin notas', emoji: '✏️' },
  };
  return map[estado] || map['sin-datos'];
}

export function badgeHtml(estado) {
  const info = badgeInfo(estado);
  return `<span class="badge badge-${estado}">${info.emoji} ${info.texto}</span>`;
}

export function progressBar(pesoEvaluado, pesoTotalMeta = 100) {
  const pct = Math.min(100, (pesoEvaluado / pesoTotalMeta) * 100);
  return `
    <div class="progress"><div class="progress-fill" style="width:${pct}%"></div></div>
    <div class="progress-track-label">
      <span>${pesoEvaluado}% evaluado</span>
      <span>${Math.max(0, 100 - pesoEvaluado)}% pendiente</span>
    </div>
  `;
}

export function topbar(titulo, backRoute, navigate) {
  const wrap = document.createElement('div');
  wrap.className = 'topbar';
  wrap.innerHTML = `
    <button class="back-btn" aria-label="Volver">←</button>
    <h1>${esc(titulo)}</h1>
  `;
  wrap.querySelector('.back-btn').addEventListener('click', () => navigate(backRoute));
  return wrap;
}

export function emptyState(emoji, texto) {
  return `<div class="empty-state"><span class="emoji">${emoji}</span>${esc(texto)}</div>`;
}

export const COLORES = ['#6C5CE7', '#00B894', '#0984E3', '#E17055', '#FD79A8', '#E5484D', '#FDCB6E', '#00CEC9'];

/**
 * Hoja deslizable desde abajo con un campo de texto — reemplaza a prompt(),
 * que se ve fuera de lugar en el celular.
 */
export function bottomSheet({ titulo, placeholder = '', valor = '', textoBoton = 'Guardar', onOk }) {
  const overlay = document.createElement('div');
  overlay.className = 'sheet-overlay';
  overlay.innerHTML = `
    <div class="bottom-sheet">
      <div class="sheet-handle"></div>
      <div class="section-title" style="margin:0 0 12px">${esc(titulo)}</div>
      <div class="field">
        <input type="text" class="sheet-input" placeholder="${esc(placeholder)}" value="${esc(valor)}" maxlength="30" />
      </div>
      <button class="btn btn-primary btn-block sheet-ok">${esc(textoBoton)}</button>
      <button class="btn btn-ghost btn-block sheet-cancel" style="margin-top:6px">Cancelar</button>
    </div>
  `;
  document.body.appendChild(overlay);
  const input = overlay.querySelector('.sheet-input');
  const cerrar = () => {
    overlay.classList.add('cerrando');
    setTimeout(() => overlay.remove(), 180);
  };
  const confirmar = () => {
    const v = input.value.trim();
    if (!v) return;
    cerrar();
    onOk(v);
  };
  overlay.querySelector('.sheet-ok').addEventListener('click', confirmar);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') confirmar(); });
  overlay.querySelector('.sheet-cancel').addEventListener('click', cerrar);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) cerrar(); });
  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    input.focus();
    input.select();
  });
}

// Lluvia de confeti breve — se usa al aprobar o asegurar un curso.
export function lanzarConfeti() {
  const cont = document.createElement('div');
  cont.className = 'confeti-cont';
  const colores = ['#6C5CE7', '#00B894', '#FDCB6E', '#FD79A8', '#0984E3', '#E17055'];
  for (let i = 0; i < 45; i++) {
    const p = document.createElement('div');
    p.className = 'confeti';
    p.style.left = Math.random() * 100 + 'vw';
    p.style.background = colores[Math.floor(Math.random() * colores.length)];
    p.style.animationDelay = Math.random() * 0.4 + 's';
    p.style.animationDuration = 1.4 + Math.random() * 1.2 + 's';
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    cont.appendChild(p);
  }
  document.body.appendChild(cont);
  setTimeout(() => cont.remove(), 3200);
}
