// Wrapper simple sobre IndexedDB para Controlnotas.
const DB_NAME = 'controlnotas';
const DB_VERSION = 2;

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('perfiles')) {
        db.createObjectStore('perfiles', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('ciclos')) {
        const store = db.createObjectStore('ciclos', { keyPath: 'id' });
        store.createIndex('perfilId', 'perfilId');
      }
      if (!db.objectStoreNames.contains('cursos')) {
        const store = db.createObjectStore('cursos', { keyPath: 'id' });
        store.createIndex('perfilId', 'perfilId');
        store.createIndex('cicloId', 'cicloId');
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('mallaCursos')) {
        const store = db.createObjectStore('mallaCursos', { keyPath: 'id' });
        store.createIndex('perfilId', 'perfilId');
      }
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = (e) => reject(e.target.error);
  });
  return dbPromise;
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

async function tx(storeName, mode) {
  const db = await openDb();
  return db.transaction(storeName, mode).objectStore(storeName);
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllByIndex(storeName, indexName, value) {
  const store = await tx(storeName, 'readonly');
  const index = store.index(indexName);
  return reqToPromise(index.getAll(value));
}

export const db = {
  uid,

  // Perfiles
  async listarPerfiles() {
    const store = await tx('perfiles', 'readonly');
    return reqToPromise(store.getAll());
  },
  async crearPerfil(perfil) {
    const registro = { id: uid(), creadoEn: Date.now(), colorTema: '#6C5CE7', ...perfil };
    const store = await tx('perfiles', 'readwrite');
    await reqToPromise(store.add(registro));
    return registro;
  },
  async actualizarPerfil(perfil) {
    const store = await tx('perfiles', 'readwrite');
    await reqToPromise(store.put(perfil));
    return perfil;
  },
  async eliminarPerfil(perfilId) {
    const cursos = await getAllByIndex('cursos', 'perfilId', perfilId);
    const cursoStore = await tx('cursos', 'readwrite');
    for (const c of cursos) await reqToPromise(cursoStore.delete(c.id));
    const ciclos = await getAllByIndex('ciclos', 'perfilId', perfilId);
    const cicloStore = await tx('ciclos', 'readwrite');
    for (const c of ciclos) await reqToPromise(cicloStore.delete(c.id));
    const malla = await getAllByIndex('mallaCursos', 'perfilId', perfilId);
    const mallaStore = await tx('mallaCursos', 'readwrite');
    for (const m of malla) await reqToPromise(mallaStore.delete(m.id));
    const perfilStore = await tx('perfiles', 'readwrite');
    await reqToPromise(perfilStore.delete(perfilId));
  },

  // Ciclos
  async listarCiclos(perfilId) {
    return getAllByIndex('ciclos', 'perfilId', perfilId);
  },
  async crearCiclo(ciclo) {
    const registro = { id: uid(), activo: true, ...ciclo };
    const store = await tx('ciclos', 'readwrite');
    await reqToPromise(store.add(registro));
    return registro;
  },
  async actualizarCiclo(ciclo) {
    const store = await tx('ciclos', 'readwrite');
    await reqToPromise(store.put(ciclo));
    return ciclo;
  },

  // Cursos
  async listarCursos(perfilId) {
    return getAllByIndex('cursos', 'perfilId', perfilId);
  },
  async obtenerCurso(id) {
    const store = await tx('cursos', 'readonly');
    return reqToPromise(store.get(id));
  },
  async crearCurso(curso) {
    const registro = {
      id: uid(),
      creditos: 4,
      notaAprobacion: 10.5,
      notaMaxima: 20,
      color: '#6C5CE7',
      // La mayoría de universidades fijan Parcial 30% + Final 30%; el 40%
      // restante queda a criterio del profesor y se completa desde el curso.
      evaluaciones: [
        { id: uid(), nombre: 'Parcial', peso: 30, nota: null, tipoNota: 'real' },
        { id: uid(), nombre: 'Final', peso: 30, nota: null, tipoNota: 'real' },
      ],
      orden: Date.now(),
      ...curso,
    };
    const store = await tx('cursos', 'readwrite');
    await reqToPromise(store.add(registro));
    return registro;
  },
  async actualizarCurso(curso) {
    const store = await tx('cursos', 'readwrite');
    await reqToPromise(store.put(curso));
    return curso;
  },
  async eliminarCurso(id) {
    const store = await tx('cursos', 'readwrite');
    await reqToPromise(store.delete(id));
  },

  // Malla curricular (plan de estudios completo)
  async listarMalla(perfilId) {
    const items = await getAllByIndex('mallaCursos', 'perfilId', perfilId);
    return items.sort((a, b) => a.numeroCiclo - b.numeroCiclo || a.orden - b.orden);
  },
  async crearCursoMalla(item) {
    const registro = { id: uid(), creditos: 3, orden: Date.now(), ...item };
    const store = await tx('mallaCursos', 'readwrite');
    await reqToPromise(store.add(registro));
    return registro;
  },
  async actualizarCursoMalla(item) {
    const store = await tx('mallaCursos', 'readwrite');
    await reqToPromise(store.put(item));
    return item;
  },
  async eliminarCursoMalla(id) {
    const store = await tx('mallaCursos', 'readwrite');
    await reqToPromise(store.delete(id));
  },
  async reemplazarMalla(perfilId, items) {
    const existentes = await getAllByIndex('mallaCursos', 'perfilId', perfilId);
    const store = await tx('mallaCursos', 'readwrite');
    for (const e of existentes) await reqToPromise(store.delete(e.id));
    const nuevos = [];
    for (const [i, item] of items.entries()) {
      const registro = { id: uid(), perfilId, orden: i, creditos: 3, ...item };
      await reqToPromise(store.add(registro));
      nuevos.push(registro);
    }
    return nuevos;
  },
  async exportarMalla(perfilId) {
    const items = await this.listarMalla(perfilId);
    return {
      version: 1,
      exportadoEn: new Date().toISOString(),
      cursos: items.map(({ numeroCiclo, nombre, creditos, orden }) => ({ numeroCiclo, nombre, creditos, orden })),
    };
  },
  async importarMalla(perfilId, data, { reemplazar = true } = {}) {
    if (!data || !Array.isArray(data.cursos)) throw new Error('Archivo de malla inválido');
    if (reemplazar) {
      return this.reemplazarMalla(perfilId, data.cursos);
    }
    const store = await tx('mallaCursos', 'readwrite');
    const nuevos = [];
    for (const item of data.cursos) {
      const registro = { id: uid(), perfilId, creditos: 3, orden: Date.now(), ...item };
      await reqToPromise(store.add(registro));
      nuevos.push(registro);
    }
    return nuevos;
  },

  // Meta (perfil activo, etc.)
  async getMeta(key) {
    const store = await tx('meta', 'readonly');
    const r = await reqToPromise(store.get(key));
    return r ? r.value : undefined;
  },
  async setMeta(key, value) {
    const store = await tx('meta', 'readwrite');
    await reqToPromise(store.put({ key, value }));
  },

  // Backup completo
  async exportarTodo() {
    const [perfiles, ciclosStore, cursosStore, mallaStore] = await Promise.all([
      this.listarPerfiles(),
      tx('ciclos', 'readonly').then((s) => reqToPromise(s.getAll())),
      tx('cursos', 'readonly').then((s) => reqToPromise(s.getAll())),
      tx('mallaCursos', 'readonly').then((s) => reqToPromise(s.getAll())),
    ]);
    return {
      version: 1,
      exportadoEn: new Date().toISOString(),
      perfiles,
      ciclos: ciclosStore,
      cursos: cursosStore,
      mallaCursos: mallaStore,
    };
  },
  async importarTodo(data, { reemplazar = false } = {}) {
    if (!data || !Array.isArray(data.perfiles)) throw new Error('Archivo de respaldo inválido');
    const db_ = await openDb();
    const txAll = db_.transaction(['perfiles', 'ciclos', 'cursos', 'mallaCursos'], 'readwrite');
    if (reemplazar) {
      await reqToPromise(txAll.objectStore('perfiles').clear());
      await reqToPromise(txAll.objectStore('ciclos').clear());
      await reqToPromise(txAll.objectStore('cursos').clear());
      await reqToPromise(txAll.objectStore('mallaCursos').clear());
    }
    for (const p of data.perfiles) await reqToPromise(txAll.objectStore('perfiles').put(p));
    for (const c of data.ciclos || []) await reqToPromise(txAll.objectStore('ciclos').put(c));
    for (const c of data.cursos || []) await reqToPromise(txAll.objectStore('cursos').put(c));
    for (const m of data.mallaCursos || []) await reqToPromise(txAll.objectStore('mallaCursos').put(m));
    return new Promise((resolve, reject) => {
      txAll.oncomplete = () => resolve();
      txAll.onerror = () => reject(txAll.error);
    });
  },
};
