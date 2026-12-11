import { peticionAPI, obtenerCSVCompartido } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escaparHTML, abrirEnlaceVideo } from '../core/utils.js';
import { cargarRutinas } from './rutinas.js';
import { openSheet, goBackSheet, closeSheet, mostrarToast } from '../main.js';

const PLANTILLA_BASE = {
  ejercicios: [
    { nombre: "Press de Banca", grupo_muscular: "Pecho" },
    { nombre: "Press Inclinado con Mancuernas", grupo_muscular: "Pecho" },
    { nombre: "Jalón al Pecho", grupo_muscular: "Espalda" },
    { nombre: "Remo con Barra", grupo_muscular: "Espalda" },
    { nombre: "Press Militar", grupo_muscular: "Hombro" },
    { nombre: "Elevaciones Laterales", grupo_muscular: "Hombro" },
    { nombre: "Curl de Bíceps con Barra", grupo_muscular: "Brazo" },
    { nombre: "Extensión de Tríceps en Polea", grupo_muscular: "Brazo" },
    { nombre: "Sentadilla Libre", grupo_muscular: "Pierna" },
    { nombre: "Prensa de 45°", grupo_muscular: "Pierna" },
    { nombre: "Hip Thrust", grupo_muscular: "Pierna" },
    { nombre: "Peso Muerto Rumano", grupo_muscular: "Pierna" },
    { nombre: "Curl Femoral", grupo_muscular: "Pierna" }
  ],
  rutinas: [
    {
      dia: 1,
      nombre_rutina: "Torso A",
      ejercicios: [
        { nombre: "Press de Banca", series_objetivo: 3 },
        { nombre: "Jalón al Pecho", series_objetivo: 3 },
        { nombre: "Press Militar", series_objetivo: 3 },
        { nombre: "Elevaciones Laterales", series_objetivo: 3 },
        { nombre: "Curl de Bíceps con Barra", series_objetivo: 3 }
      ]
    },
    {
      dia: 2,
      nombre_rutina: "Pierna A",
      ejercicios: [
        { nombre: "Sentadilla Libre", series_objetivo: 3 },
        { nombre: "Prensa de 45°", series_objetivo: 3 },
        { nombre: "Hip Thrust", series_objetivo: 3 },
        { nombre: "Curl Femoral", series_objetivo: 3 }
      ]
    },
    {
      dia: 4,
      nombre_rutina: "Torso B",
      ejercicios: [
        { nombre: "Press Inclinado con Mancuernas", series_objetivo: 3 },
        { nombre: "Remo con Barra", series_objetivo: 3 },
        { nombre: "Elevaciones Laterales", series_objetivo: 3 },
        { nombre: "Extensión de Tríceps en Polea", series_objetivo: 3 }
      ]
    },
    {
      dia: 5,
      nombre_rutina: "Pierna B",
      ejercicios: [
        { nombre: "Peso Muerto Rumano", series_objetivo: 3 },
        { nombre: "Hip Thrust", series_objetivo: 3 },
        { nombre: "Prensa de 45°", series_objetivo: 3 },
        { nombre: "Curl Femoral", series_objetivo: 3 }
      ]
    }
  ]
};

const COLORES_MUSCULO = {
  pecho: '#2f80ed',
  espalda: '#22c55e',
  pierna: '#8b5cf6',
  hombro: '#f59e0b',
  brazo: '#ec4899'
};

let ejerciciosCache = [];
let ultimasMarcasPorNombre = {};
let filtroTexto = '';
let filtroGrupo = 'Todos';
let vistaAgrupada = true;
let gruposExpandidos = {};
let ultimoTargetEjercicios = null;

export function obtenerEjerciciosCache() {
  return [...ejerciciosCache];
}

function normalizarTexto(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function obtenerColorMusculo(grupo) {
  const norm = normalizarTexto(grupo);
  for (const key of Object.keys(COLORES_MUSCULO)) {
    if (norm.includes(key)) return COLORES_MUSCULO[key];
  }
  return '#94a3b8';
}

function obtenerGruposDisponibles(ejercicios) {
  const grupos = [];
  ejercicios.forEach(ej => {
    const grupo = ej.grupo_muscular || 'General';
    if (!grupos.includes(grupo)) grupos.push(grupo);
  });
  return ['Todos', ...grupos];
}

function construirMapaUltimasMarcas(filasCsv) {
  const mapa = {};
  (Array.isArray(filasCsv) ? filasCsv : []).forEach(row => {
    const clave = normalizarTexto(row.ejercicio);
    if (!clave) return;
    const fecha = String(row.fecha || '').slice(0, 10);
    const peso = Number(row.peso) || 0;
    const reps = Number(row.repeticiones) || 0;

    if (!mapa[clave]) {
      mapa[clave] = { fecha, peso, reps };
      return;
    }
    // csv viene ordenado por fecha DESC; conservar la fecha más reciente y dentro de ella la mejor marca
    if (fecha === mapa[clave].fecha && peso * reps > mapa[clave].peso * mapa[clave].reps) {
      mapa[clave] = { fecha, peso, reps };
    }
  });
  return mapa;
}

function sincronizarBotonesLectura(soloLectura) {
  document.getElementById('btn-toggle-nuevo-ejercicio')?.classList.toggle('hidden', soloLectura);
  document.getElementById('btn-import-json-ex')?.classList.toggle('hidden', soloLectura);
}

function renderizarFiltrosGrupo() {
  const contenedor = document.getElementById('filtros-grupo-ejercicios');
  if (!contenedor) return;

  if (!ejerciciosCache.length) {
    filtroGrupo = 'Todos';
    contenedor.innerHTML = '';
    contenedor.classList.add('hidden');
    return;
  }

  const grupos = obtenerGruposDisponibles(ejerciciosCache);
  if (!grupos.includes(filtroGrupo)) {
    filtroGrupo = 'Todos';
  }

  contenedor.classList.remove('hidden');
  contenedor.innerHTML = grupos.map(grupo => {
    const activo = filtroGrupo === grupo;
    const conteo = grupo === 'Todos'
      ? ejerciciosCache.length
      : ejerciciosCache.filter(e => (e.grupo_muscular || 'General') === grupo).length;
    return `
      <button type="button" class="muscle-chip${activo ? ' active' : ''}" data-grupo="${escaparHTML(grupo)}" aria-pressed="${activo}">
        ${escaparHTML(grupo)} <span class="muscle-chip-count">(${conteo})</span>
      </button>
    `;
  }).join('');
}

function renderizarTarjetaEjercicio(ej) {
  const grupo = ej.grupo_muscular || 'General';
  const color = obtenerColorMusculo(grupo);
  const marca = ultimasMarcasPorNombre[normalizarTexto(ej.nombre)] || null;

  return `
    <button type="button" class="ej-grid-card" data-ej-card="${escaparHTML(ej.id)}">
      <div class="ej-grid-top">
        <span class="ej-grid-muscle">
          <span class="ej-muscle-dot" style="background-color: ${color};" aria-hidden="true"></span>
          ${escaparHTML(grupo)}
        </span>
        <p class="ej-grid-name">${escaparHTML(ej.nombre)}</p>
      </div>
      ${marca
        ? `<span class="ej-grid-badge has-record">${escaparHTML(marca.peso)} kg × ${escaparHTML(marca.reps)}</span>`
        : `<span class="ej-grid-badge">Sin registro</span>`}
    </button>
  `;
}

function renderizarListaEjercicios() {
  const contenedor = document.getElementById('lista-ejercicios');
  const iconGrouped = document.getElementById('icon-ex-view-grouped');
  const iconGrid = document.getElementById('icon-ex-view-grid');
  const btnClear = document.getElementById('btn-clear-ex-search');

  if (iconGrouped) iconGrouped.classList.toggle('hidden', !vistaAgrupada);
  if (iconGrid) iconGrid.classList.toggle('hidden', vistaAgrupada);
  if (btnClear) btnClear.classList.toggle('hidden', !String(filtroTexto || '').trim());
  if (!contenedor) return;

  const soloLectura = AppState.esModoLectura();

  if (!ejerciciosCache.length) {
    const mensajeVacio = soloLectura
      ? 'Este usuario aún no tiene ejercicios registrados.'
      : 'No hay ejercicios registrados aún. Toca "📂 JSON" arriba para cargar el Pack Base o "+ Nuevo".';
    contenedor.innerHTML = `<div class="card ejercicios-vacio"><p class="muted">${mensajeVacio}</p></div>`;
    return;
  }

  const q = normalizarTexto(filtroTexto);
  const filtrados = ejerciciosCache.filter(ej => {
    const grupo = ej.grupo_muscular || 'General';
    const coincideGrupo = filtroGrupo === 'Todos' || grupo === filtroGrupo;
    const coincideTexto = !q
      || normalizarTexto(ej.nombre).includes(q)
      || normalizarTexto(grupo).includes(q);
    return coincideGrupo && coincideTexto;
  });

  if (!filtrados.length) {
    contenedor.innerHTML = '<div class="card ejercicios-vacio"><p class="muted">No se encontraron ejercicios con ese filtro.</p></div>';
    return;
  }

  if (vistaAgrupada && filtroGrupo === 'Todos' && !q) {
    const grupos = obtenerGruposDisponibles(filtrados).filter(g => g !== 'Todos');
    contenedor.innerHTML = `
      <div class="ej-folders-list">
        ${grupos.map((grupo) => {
          const items = filtrados.filter(e => (e.grupo_muscular || 'General') === grupo);
          const abierto = Boolean(gruposExpandidos[grupo]);
          const color = obtenerColorMusculo(grupo);

          return `
            <div class="ej-folder">
              <button type="button" class="ej-folder-trigger" data-toggle-ej-grupo="${escaparHTML(grupo)}" aria-expanded="${abierto}">
                <span class="ej-folder-left">
                  <span class="ej-muscle-dot ej-muscle-dot-lg" style="background-color: ${color};" aria-hidden="true"></span>
                  <strong>${escaparHTML(grupo)}</strong>
                  <span class="badge">${items.length}</span>
                </span>
                <span class="hist-accordion-arrow${abierto ? ' is-open' : ''}" aria-hidden="true">▾</span>
              </button>
              ${abierto ? `<div class="ej-grid-2 ej-folder-body">${items.map(renderizarTarjetaEjercicio).join('')}</div>` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
    return;
  }

  contenedor.innerHTML = `<div class="ej-grid-2">${filtrados.map(renderizarTarjetaEjercicio).join('')}</div>`;
}

async function abrirDetalleEjercicioSheet(ejId) {
  const ej = ejerciciosCache.find(item => String(item.id) === String(ejId));
  if (!ej) return;
  const soloLectura = AppState.esModoLectura();
  const targetId = AppState.obtenerTargetId();

  const renderSheet = (contenidoHistorial) => {
    const videoUrl = ej.video_url || `https://www.tiktok.com/search?q=${encodeURIComponent(ej.nombre)}`;
    const etiquetaVideo = ej.video_url ? '▶ Ver video guardado' : '▶ Ver videos en TikTok';
    const tieneNota = Boolean(ej.nota_tecnica && String(ej.nota_tecnica).trim());
    openSheet(`
      <div class="ej-detail-head">
        <span class="badge">${escaparHTML(ej.grupo_muscular || 'General')}</span>
        <h3 id="gt-sheet-title" class="gt-sheet-title" style="margin-top: 8px; margin-bottom: 4px;">${escaparHTML(ej.nombre)}</h3>
        ${ej.equipo ? `<p class="muted">${escaparHTML(ej.equipo)}</p>` : ''}
      </div>
      ${(tieneNota || !soloLectura) ? `
        <div class="ej-detail-note-box">
          <div class="ej-detail-note-head">
            <span>📝 Nota técnica</span>
            ${!soloLectura ? `<button type="button" class="ej-detail-note-btn" id="ej-sheet-nota">${tieneNota ? 'Editar' : '+ Añadir'}</button>` : ''}
          </div>
          ${tieneNota
            ? `<p class="ej-detail-note-text">${escaparHTML(ej.nota_tecnica)}</p>`
            : `<p class="muted ej-detail-note-empty">Sin nota técnica guardada todavía.</p>`}
        </div>
      ` : ''}
      <div class="ej-detail-history">${contenidoHistorial}</div>
      <div class="ej-detail-actions">
        <button type="button" class="btn btn-outline" id="ej-sheet-ver-video">${escaparHTML(etiquetaVideo)}</button>
        <button type="button" class="btn" id="ej-sheet-ver-grafica">📈 Ver gráfica de progreso</button>
        ${!soloLectura ? `<button type="button" class="btn btn-outline" id="ej-sheet-editar">✏️ Editar ejercicio y enlace</button>` : ''}
        ${!soloLectura ? `<button type="button" class="btn btn-danger" id="ej-sheet-eliminar">Eliminar ejercicio</button>` : ''}
      </div>
    `, (content) => {
      content.querySelector('#ej-sheet-ver-video')?.addEventListener('click', () => {
        abrirEnlaceVideo(videoUrl);
      });

      content.querySelector('#ej-sheet-nota')?.addEventListener('click', () => {
        abrirSheetNotaEjercicio(ej);
      });

      content.querySelector('#ej-sheet-ver-grafica')?.addEventListener('click', () => {
        const selectGrafico = document.getElementById('filtro-ejercicio-grafico');
        if (selectGrafico) {
          selectGrafico.value = String(ej.id);
          selectGrafico.dispatchEvent(new Event('change'));
        }
        closeSheet();
        document.querySelector('.nav-item[data-sec="historial"]')?.click();
        document.getElementById('subtab-prog-btn')?.click();
      });

      content.querySelector('#ej-sheet-editar')?.addEventListener('click', () => {
        abrirSheetEditarEjercicio(ej);
      });

      content.querySelector('#ej-sheet-eliminar')?.addEventListener('click', () => {
        if (AppState.esModoLectura()) return;
        openSheet(`
          <h3 id="gt-sheet-title" class="gt-sheet-title">¿Eliminar "${escaparHTML(ej.nombre)}"?</h3>
          <p class="muted" style="margin-bottom: 16px;">Se quitará este ejercicio de tu biblioteca y de las rutinas donde esté asignado. Tu historial guardado se conservará.</p>
          <div class="gt-sheet-actions">
            <button type="button" class="btn btn-outline" id="ej-del-cancelar">Cancelar</button>
            <button type="button" class="btn btn-danger" id="ej-del-confirmar">Sí, eliminar</button>
          </div>
        `, (subContent) => {
          subContent.querySelector('#ej-del-cancelar')?.addEventListener('click', goBackSheet);
          subContent.querySelector('#ej-del-confirmar')?.addEventListener('click', async (ev) => {
            const btnDel = ev.currentTarget;
            btnDel.disabled = true;
            btnDel.textContent = 'Eliminando…';
            try {
              await peticionAPI('ejercicios.php', 'POST', { accion: 'eliminar', id: ej.id });
              closeSheet();
              mostrarToast('Ejercicio eliminado', 'info');
              await Promise.allSettled([cargarEjercicios(), cargarRutinas()]);
            } catch (err) {
              btnDel.disabled = false;
              btnDel.textContent = 'Sí, eliminar';
              mostrarToast('No se pudo borrar: ' + err.message, 'error');
            }
          });
        });
      });
    });
  };

  renderSheet('<p class="muted" style="text-align: center; padding: 12px 0;">Cargando marcas recientes...</p>');

  try {
    const puntos = await peticionAPI(`progreso.php?accion=grafico&usuario_id=${targetId}&ejercicio_id=${ej.id}`);
    const lista = Array.isArray(puntos) ? puntos.slice(-4).reverse() : [];
    const html = !lista.length
      ? '<p class="muted ej-detail-empty">Aún no hay sesiones registradas para este ejercicio.</p>'
      : lista.map(p => `
          <div class="ej-detail-row">
            <div>
              <strong>${escaparHTML(p.fecha || p.mes || '')}</strong>
              <p class="muted">${escaparHTML(p.rutina_nombre || 'Entrenamiento')}</p>
            </div>
            <div class="ej-detail-nums">
              <strong class="ej-detail-pr">${escaparHTML(p.peso_maximo)} kg</strong>
              <span class="muted">Vol: ${Math.round(Number(p.volumen) || 0)} kg</span>
            </div>
          </div>
        `).join('');

    const cont = document.querySelector('#gt-sheet-content .ej-detail-history');
    if (cont) cont.innerHTML = html;
  } catch (_) {
    const cont = document.querySelector('#gt-sheet-content .ej-detail-history');
    if (cont) cont.innerHTML = '<p class="muted ej-detail-empty">No se pudieron consultar las marcas previas.</p>';
  }
}

function abrirSheetNotaEjercicio(ej) {
  if (AppState.esModoLectura() || !ej) return;

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Nota técnica</h3>
    <p class="muted" style="margin-bottom: 12px;">${escaparHTML(ej.nombre)}</p>
    <form id="sheet-form-nota-ej" class="gt-sheet-form">
      <div class="gt-field">
        <label class="muted" for="sheet-nota-ej-txt">Indicaciones para próximas sesiones</label>
        <textarea id="sheet-nota-ej-txt" rows="3" maxlength="500" placeholder="Ej: Agarre neutro, bajar en 3s, pausa abajo...">${escaparHTML(ej.nota_tecnica || '')}</textarea>
      </div>
      <div class="gt-sheet-actions">
        <button type="button" class="btn btn-outline" id="sheet-nota-ej-cancel">Cancelar</button>
        <button type="submit" class="btn" id="sheet-nota-ej-save">Guardar nota</button>
      </div>
    </form>
  `;

  openSheet(html, (content) => {
    content.querySelector('#sheet-nota-ej-cancel')?.addEventListener('click', goBackSheet);
    content.querySelector('#sheet-form-nota-ej')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btnSave = content.querySelector('#sheet-nota-ej-save');
      const notaTxt = content.querySelector('#sheet-nota-ej-txt')?.value.trim() || '';
      if (btnSave) {
        btnSave.disabled = true;
        btnSave.textContent = 'Guardando…';
      }

      try {
        const res = await peticionAPI('ejercicios.php', 'POST', {
          accion: 'guardar_nota',
          id: ej.id,
          nota_tecnica: notaTxt
        });
        ej.nota_tecnica = res?.nota_tecnica ?? (notaTxt || null);
        closeSheet();
        mostrarToast(notaTxt ? 'Nota técnica guardada' : 'Nota técnica eliminada', 'success');
        await cargarEjercicios();
        abrirDetalleEjercicioSheet(ej.id);
      } catch (err) {
        if (btnSave) {
          btnSave.disabled = false;
          btnSave.textContent = 'Guardar nota';
        }
        mostrarToast(err.message, 'error');
      }
    });
  });
}

function abrirSheetEditarEjercicio(ej) {
  if (AppState.esModoLectura() || !ej) return;
  const grupos = ['Pecho', 'Espalda', 'Pierna', 'Hombro', 'Brazo', 'General'];
  const grupoActual = ej.grupo_muscular || 'General';
  if (!grupos.includes(grupoActual)) grupos.unshift(grupoActual);

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Editar Ejercicio</h3>
    <form id="sheet-form-editar-ej" class="gt-sheet-form">
      <div class="gt-field">
        <label class="muted" for="sheet-edit-ej-nombre">Nombre del ejercicio</label>
        <input id="sheet-edit-ej-nombre" type="text" required maxlength="80" value="${escaparHTML(ej.nombre || '')}" />
      </div>
      <div class="gt-field">
        <label class="muted" for="sheet-edit-ej-grupo">Grupo muscular</label>
        <select id="sheet-edit-ej-grupo">
          ${grupos.map(g => `<option value="${escaparHTML(g)}"${g === grupoActual ? ' selected' : ''}>${escaparHTML(g === 'Pierna' ? 'Pierna / Glúteo' : g)}</option>`).join('')}
        </select>
      </div>
      <div class="gt-field">
        <label class="muted" for="sheet-edit-ej-video">Enlace de video TikTok / YouTube (opcional)</label>
        <input id="sheet-edit-ej-video" type="url" maxlength="500" value="${escaparHTML(ej.video_url || '')}" placeholder="https://vm.tiktok.com/... (opcional)" />
      </div>
      <div class="gt-field">
        <label class="muted" for="sheet-edit-ej-nota">Nota técnica (opcional)</label>
        <textarea id="sheet-edit-ej-nota" rows="2" maxlength="500" placeholder="Ej: Agarre neutro, escápulas retraídas...">${escaparHTML(ej.nota_tecnica || '')}</textarea>
      </div>
      <div class="gt-sheet-actions">
        <button type="button" class="btn btn-outline" id="sheet-edit-ej-cancel">Cancelar</button>
        <button type="submit" class="btn" id="sheet-edit-ej-save">Guardar cambios</button>
      </div>
    </form>
  `;

  openSheet(html, (content) => {
    content.querySelector('#sheet-edit-ej-cancel')?.addEventListener('click', closeSheet);
    content.querySelector('#sheet-form-editar-ej')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btnSave = content.querySelector('#sheet-edit-ej-save');
      const nombre = content.querySelector('#sheet-edit-ej-nombre')?.value.trim() || '';
      const grupo = content.querySelector('#sheet-edit-ej-grupo')?.value || 'General';
      const videoUrl = content.querySelector('#sheet-edit-ej-video')?.value.trim() || '';
      const notaTecnica = content.querySelector('#sheet-edit-ej-nota')?.value.trim() || '';
      if (!nombre) return;

      if (btnSave) {
        btnSave.disabled = true;
        btnSave.textContent = 'Guardando…';
      }

      try {
        await peticionAPI('ejercicios.php', 'POST', {
          accion: 'editar',
          id: ej.id,
          nombre,
          grupo_muscular: grupo,
          equipo: ej.equipo || 'Peso libre',
          video_url: videoUrl,
          nota_tecnica: notaTecnica
        });
        closeSheet();
        mostrarToast('Ejercicio actualizado', 'success');
        await cargarEjercicios();
        await cargarRutinas();
      } catch (err) {
        if (btnSave) {
          btnSave.disabled = false;
          btnSave.textContent = 'Guardar cambios';
        }
        mostrarToast(err.message, 'error');
      }
    });
  });
}

function abrirSheetNuevoEjercicio() {
  if (AppState.esModoLectura()) return;

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Nuevo Ejercicio</h3>
    <form id="sheet-form-nuevo-ej" class="gt-sheet-form">
      <div class="gt-field">
        <label class="muted" for="sheet-ej-nombre">Nombre del ejercicio</label>
        <input id="sheet-ej-nombre" type="text" required maxlength="80" placeholder="Ej: Press de Banca" />
      </div>
      <div class="gt-field">
        <label class="muted" for="sheet-ej-grupo">Grupo muscular</label>
        <select id="sheet-ej-grupo">
          <option value="Pecho">Pecho</option>
          <option value="Espalda">Espalda</option>
          <option value="Pierna">Pierna / Glúteo</option>
          <option value="Hombro">Hombro</option>
          <option value="Brazo">Brazo</option>
        </select>
      </div>
      <div class="gt-field">
        <label class="muted" for="sheet-ej-video">Enlace de video TikTok / YouTube (opcional)</label>
        <input id="sheet-ej-video" type="url" maxlength="500" placeholder="https://vm.tiktok.com/... (opcional)" />
      </div>
      <div class="gt-field">
        <label class="muted" for="sheet-ej-nota">Nota técnica (opcional)</label>
        <textarea id="sheet-ej-nota" rows="2" maxlength="500" placeholder="Ej: Bajar controlado en 3s..."></textarea>
      </div>
      <div class="gt-sheet-actions">
        <button type="button" class="btn btn-outline" id="sheet-ej-cancel">Cancelar</button>
        <button type="submit" class="btn" id="sheet-ej-save">Guardar</button>
      </div>
    </form>
  `;

  openSheet(html, (content) => {
    content.querySelector('#sheet-ej-cancel')?.addEventListener('click', closeSheet);
    content.querySelector('#sheet-form-nuevo-ej')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btnSave = content.querySelector('#sheet-ej-save');
      const nombre = content.querySelector('#sheet-ej-nombre')?.value.trim() || '';
      const grupo = content.querySelector('#sheet-ej-grupo')?.value || 'General';
      const videoUrl = content.querySelector('#sheet-ej-video')?.value.trim() || '';
      const notaTecnica = content.querySelector('#sheet-ej-nota')?.value.trim() || '';
      if (!nombre) return;

      if (btnSave) {
        btnSave.disabled = true;
        btnSave.textContent = 'Guardando…';
      }

      try {
        await peticionAPI('ejercicios.php', 'POST', {
          accion: 'crear',
          nombre,
          grupo_muscular: grupo,
          video_url: videoUrl,
          nota_tecnica: notaTecnica
        });
        closeSheet();
        mostrarToast(`"${nombre}" añadido`, 'success');
        await cargarEjercicios();
      } catch (err) {
        if (btnSave) {
          btnSave.disabled = false;
          btnSave.textContent = 'Guardar';
        }
        mostrarToast(err.message, 'error');
      }
    });
  });
}

function abrirSheetGestionJSON() {
  if (AppState.esModoLectura()) return;

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Gestión de Datos (JSON)</h3>
    <p class="muted" style="margin-bottom: 14px;">Importa ejercicios y rutinas desde un archivo .JSON o carga el Pack Base inicial.</p>
    <div class="ej-detail-actions">
      <button type="button" class="btn btn-outline" id="sheet-json-subir">📂 Subir archivo .JSON</button>
      <button type="button" class="btn" id="sheet-json-pack">⚡ Cargar Pack Base</button>
      <button type="button" class="btn btn-danger" id="sheet-json-limpiar">🗑️ Eliminar todos los ejercicios y rutinas</button>
    </div>
  `;

  openSheet(html, (content) => {
    content.querySelector('#sheet-json-subir')?.addEventListener('click', () => {
      closeSheet();
      document.getElementById('jsonFileInput')?.click();
    });

    content.querySelector('#sheet-json-pack')?.addEventListener('click', () => {
      openSheet(`
        <h3 id="gt-sheet-title" class="gt-sheet-title">¿Cargar Pack Base?</h3>
        <p class="muted" style="margin-bottom: 16px;">Se añadirán los ejercicios y rutinas Torso/Pierna (3 series por ejercicio) sin duplicar los existentes.</p>
        <div class="gt-sheet-actions">
          <button type="button" class="btn btn-outline" id="pack-cancelar">Cancelar</button>
          <button type="button" class="btn" id="pack-confirmar">Cargar Pack</button>
        </div>
      `, (subContent) => {
        subContent.querySelector('#pack-cancelar')?.addEventListener('click', closeSheet);
        subContent.querySelector('#pack-confirmar')?.addEventListener('click', async () => {
          try {
            await enviarJSONImportacion(PLANTILLA_BASE);
            closeSheet();
          } catch (err) {
            mostrarToast('Error al cargar plantilla: ' + err.message, 'error');
          }
        });
      });
    });

    content.querySelector('#sheet-json-limpiar')?.addEventListener('click', () => {
      openSheet(`
        <h3 id="gt-sheet-title" class="gt-sheet-title">¿Eliminar todo?</h3>
        <p class="muted" style="margin-bottom: 16px;">Se eliminarán TODOS tus ejercicios y rutinas. Esta acción no se puede deshacer.</p>
        <div class="gt-sheet-actions">
          <button type="button" class="btn btn-outline" id="limpiar-cancelar">Cancelar</button>
          <button type="button" class="btn btn-danger" id="limpiar-confirmar">Sí, eliminar</button>
        </div>
      `, (subContent) => {
        subContent.querySelector('#limpiar-cancelar')?.addEventListener('click', closeSheet);
        subContent.querySelector('#limpiar-confirmar')?.addEventListener('click', async () => {
          try {
            const data = await peticionAPI('importar.php', 'POST', { accion: 'limpiar_todo' });
            closeSheet();
            mostrarToast(data.mensaje || 'Datos eliminados correctamente.', 'info');
            await cargarEjercicios();
            await cargarRutinas();
          } catch (err) {
            mostrarToast('Error al limpiar: ' + err.message, 'error');
          }
        });
      });
    });
  });
}

export async function cargarEjercicios() {
  const targetId = AppState.obtenerTargetId();
  if (ultimoTargetEjercicios !== targetId) {
    gruposExpandidos = {};
    ultimoTargetEjercicios = targetId;
  }
  const [resEj, resCsv] = await Promise.allSettled([
    peticionAPI(`ejercicios.php?usuario_id=${targetId}`),
    obtenerCSVCompartido(targetId)
  ]);

  ejerciciosCache = resEj.status === 'fulfilled' && Array.isArray(resEj.value) ? resEj.value : [];
  const filasCsv = resCsv.status === 'fulfilled' && Array.isArray(resCsv.value) ? resCsv.value : [];
  ultimasMarcasPorNombre = construirMapaUltimasMarcas(filasCsv);

  const soloLectura = AppState.esModoLectura();
  sincronizarBotonesLectura(soloLectura);

  const selectGrafico = document.getElementById('filtro-ejercicio-grafico');
  if (selectGrafico) {
    if (!ejerciciosCache.length) {
      selectGrafico.innerHTML = `<option value="">Sin ejercicios</option>`;
    } else {
      const prevVal = selectGrafico.value;
      selectGrafico.innerHTML = ejerciciosCache
        .map(ej => `<option value="${escaparHTML(ej.id)}">${escaparHTML(ej.nombre)} (${escaparHTML(ej.grupo_muscular)})</option>`)
        .join('');
      if (prevVal && ejerciciosCache.some(e => String(e.id) === String(prevVal))) {
        selectGrafico.value = prevVal;
      }
    }
  }

  renderizarFiltrosGrupo();
  renderizarListaEjercicios();
}

async function enviarJSONImportacion(contenidoJSON) {
  const data = await peticionAPI('importar.php', 'POST', contenidoJSON);
  mostrarToast(data.mensaje || '¡Ejercicios y rutinas importados con éxito!', 'success');
  await cargarEjercicios();
  await cargarRutinas();
}

export function initEjercicios() {
  const inputBuscar = document.getElementById('buscar-ejercicio');

  inputBuscar?.addEventListener('input', (e) => {
    filtroTexto = e.target.value;
    renderizarListaEjercicios();
  });

  document.getElementById('btn-clear-ex-search')?.addEventListener('click', () => {
    if (inputBuscar) inputBuscar.value = '';
    filtroTexto = '';
    renderizarListaEjercicios();
    inputBuscar?.focus();
  });

  document.getElementById('filtros-grupo-ejercicios')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-grupo]');
    if (!btn) return;
    filtroGrupo = btn.dataset.grupo || 'Todos';
    renderizarFiltrosGrupo();
    renderizarListaEjercicios();
  });

  document.getElementById('btn-toggle-ex-view')?.addEventListener('click', () => {
    vistaAgrupada = !vistaAgrupada;
    renderizarListaEjercicios();
  });

  document.getElementById('btn-toggle-nuevo-ejercicio')?.addEventListener('click', abrirSheetNuevoEjercicio);
  document.getElementById('btn-import-json-ex')?.addEventListener('click', abrirSheetGestionJSON);

  document.getElementById('lista-ejercicios')?.addEventListener('click', (e) => {
    const folderBtn = e.target.closest('[data-toggle-ej-grupo]');
    if (folderBtn) {
      const grupo = folderBtn.dataset.toggleEjGrupo;
      const abierto = folderBtn.getAttribute('aria-expanded') === 'true';
      gruposExpandidos[grupo] = !abierto;
      renderizarListaEjercicios();
      return;
    }

    const card = e.target.closest('[data-ej-card]');
    if (card) {
      abrirDetalleEjercicioSheet(card.dataset.ejCard);
    }
  });

  document.getElementById('jsonFileInput')?.addEventListener('change', (e) => {
    const input = e.target;
    const file = input.files[0];
    if (!file) return;

    const reader = new FileReader();

    reader.onload = async function (event) {
      let contenidoJSON;
      try {
        contenidoJSON = JSON.parse(event.target.result);
      } catch (err) {
        mostrarToast('El archivo no es un JSON válido: ' + err.message, 'error');
        input.value = '';
        return;
      }

      try {
        await enviarJSONImportacion(contenidoJSON);
      } catch (err) {
        mostrarToast('Error al importar JSON: ' + err.message, 'error');
      } finally {
        input.value = '';
      }
    };

    reader.onerror = function () {
      mostrarToast('No se pudo leer el archivo.', 'error');
      input.value = '';
    };

    reader.readAsText(file);
  });

  window.addEventListener('gym:entreno-guardado', () => {
    cargarEjercicios();
  });
}
