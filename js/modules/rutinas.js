import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escaparHTML } from '../core/utils.js';
import { cargarEntrenoDelDia } from './entreno.js';
import { obtenerEjerciciosCache } from './ejercicios.js';
import { openSheet, closeSheet, mostrarToast } from '../main.js';

const DIAS_NOMBRES = {
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
  7: 'Domingo'
};

const DIAS_CORTOS = {
  1: 'Lun',
  2: 'Mar',
  3: 'Mié',
  4: 'Jue',
  5: 'Vie',
  6: 'Sáb',
  7: 'Dom'
};

const DIAS_LETRAS = {
  1: 'L',
  2: 'M',
  3: 'X',
  4: 'J',
  5: 'V',
  6: 'S',
  7: 'D'
};

const DIAS_ORDEN = [1, 2, 3, 4, 5, 6, 7];

let rutinasCache = [];
let diaSeleccionado = obtenerDiaHoyISO();
let rutinasHechasSemana = {};
let mostrarFormNuevaRutina = false;

function obtenerDiaHoyISO() {
  const dia = new Date().getDay();
  return dia === 0 ? 7 : dia;
}

function obtenerFechaLima(fecha = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(fecha);
}

function obtenerInicioSemanaLima() {
  const hoyStr = obtenerFechaLima();
  const base = new Date(`${hoyStr}T12:00:00Z`);
  const dia = base.getUTCDay();
  const diaISO = dia === 0 ? 7 : dia;
  base.setUTCDate(base.getUTCDate() - (diaISO - 1));
  return base.toISOString().slice(0, 10);
}

function claveSemanaFlexible(targetId) {
  return `gym_semana_flexible_${targetId}`;
}

function obtenerMovimientosSemana(targetId) {
  try {
    const raw = localStorage.getItem(claveSemanaFlexible(targetId));
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function guardarMovimientosSemana(targetId, movimientos) {
  const clave = claveSemanaFlexible(targetId);
  if (!movimientos || !Object.keys(movimientos).length) {
    localStorage.removeItem(clave);
    return;
  }
  localStorage.setItem(clave, JSON.stringify(movimientos));
}

function obtenerDiaEfectivo(rutina, movimientos) {
  const mov = movimientos[String(rutina.id)];
  const dia = Number(mov || rutina.dia_semana);
  return dia >= 1 && dia <= 7 ? dia : Number(rutina.dia_semana);
}

function estaHorarioModificado(rutinas, movimientos) {
  return rutinas.some(r => {
    const mov = movimientos[String(r.id)];
    return mov && Number(mov) !== Number(r.dia_semana);
  });
}

function sincronizarFormulariosRutinas(soloLectura) {
  if (soloLectura) mostrarFormNuevaRutina = false;

  const cardCrear = document.getElementById('card-crear-rutina');
  const cardAsignar = document.getElementById('card-asignar-ejercicio');
  const btnToggle = document.getElementById('btn-toggle-nueva-rutina');
  const abrirPorDefecto = !soloLectura && !rutinasCache.length;

  if (cardCrear) {
    cardCrear.classList.toggle('hidden', soloLectura || (!mostrarFormNuevaRutina && !abrirPorDefecto));
  }
  if (cardAsignar) {
    cardAsignar.classList.toggle('hidden', soloLectura);
  }
  if (btnToggle) {
    btnToggle.classList.toggle('hidden', soloLectura);
    btnToggle.setAttribute('aria-expanded', String(!soloLectura && (mostrarFormNuevaRutina || abrirPorDefecto)));
  }
}

async function cargarRutinasHechasSemana(targetId, rutinas) {
  rutinasHechasSemana = {};
  if (!rutinas.length) return;

  try {
    const registros = await peticionAPI(`progreso.php?usuario_id=${targetId}&accion=historial&rango=semana`);
    if (!Array.isArray(registros) || !registros.length) return;

    const inicioSemana = obtenerInicioSemanaLima();
    const hoyLima = obtenerFechaLima();
    const ejerciciosSemana = new Set();

    registros.forEach(item => {
      if (item.fecha_dia && item.fecha_dia >= inicioSemana && item.fecha_dia <= hoyLima && item.ejercicio) {
        ejerciciosSemana.add(String(item.ejercicio).trim().toLowerCase());
      }
    });

    if (!ejerciciosSemana.size) return;

    rutinas.forEach(r => {
      const tieneHecho = (r.ejercicios || []).some(e =>
        ejerciciosSemana.has(String(e.nombre || '').trim().toLowerCase())
      );
      if (tieneHecho) {
        rutinasHechasSemana[String(r.id)] = true;
      }
    });
  } catch {
    rutinasHechasSemana = {};
  }
}

function buscarRutinaPendienteAntes(diaObjetivo, movimientos) {
  for (let d = diaObjetivo - 1; d >= 1; d--) {
    const encontrada = rutinasCache.find(r =>
      obtenerDiaEfectivo(r, movimientos) === d && !rutinasHechasSemana[String(r.id)]
    );
    if (encontrada) return encontrada;
  }
  return rutinasCache.find(r => !rutinasHechasSemana[String(r.id)]) || rutinasCache[0] || null;
}

function renderizarSemanaFlexible() {
  const targetId = AppState.obtenerTargetId();
  const soloLectura = AppState.esModoLectura();
  const movimientos = obtenerMovimientosSemana(targetId);
  const diaHoy = obtenerDiaHoyISO();

  const etiquetaHoy = document.getElementById('etiqueta-hoy');
  if (etiquetaHoy) etiquetaHoy.textContent = `Hoy: ${DIAS_NOMBRES[diaHoy]}`;

  const btnRestaurar = document.getElementById('btn-restaurar-horario');
  if (btnRestaurar) {
    btnRestaurar.classList.toggle('hidden', soloLectura || !estaHorarioModificado(rutinasCache, movimientos));
  }

  const tira = document.getElementById('tira-semana');
  if (tira) {
    tira.innerHTML = DIAS_ORDEN.map(dia => {
      const rut = rutinasCache.find(r => obtenerDiaEfectivo(r, movimientos) === dia);
      const seleccionado = diaSeleccionado === dia;
      const esHoy = dia === diaHoy;
      const hecha = rut && !!rutinasHechasSemana[String(rut.id)];
      const claseEstado = hecha ? 'done' : (rut ? 'planned' : 'rest');

      return `
        <button type="button" class="week-day-btn week-ring-btn${seleccionado ? ' active' : ''}" data-dia-semana="${dia}" role="tab" aria-selected="${seleccionado}">
          <span class="week-day-short${esHoy ? ' is-today' : ''}">${DIAS_CORTOS[dia]}</span>
          <span class="week-ring ${claseEstado}${seleccionado ? ' is-selected' : ''}" aria-hidden="true">
            ${hecha ? '✓' : DIAS_LETRAS[dia]}
          </span>
        </button>
      `;
    }).join('');
  }

  const rutDia = rutinasCache.find(r => obtenerDiaEfectivo(r, movimientos) === diaSeleccionado);
  const nombreDia = DIAS_NOMBRES[diaSeleccionado];
  const esHoySel = diaSeleccionado === diaHoy;

  const cardDia = document.getElementById('dia-seleccionado-detalle');
  const subEl = document.getElementById('dia-seleccionado-sub');
  const tituloEl = document.getElementById('titulo-entreno-hoy');
  const descEl = document.getElementById('subtitulo-entreno-hoy');
  const estadoEl = document.getElementById('estado-rutina-dia');
  const btnIniciar = document.getElementById('btn-iniciar-entreno');
  const accionesExtra = document.getElementById('acciones-dia-extra');

  if (subEl) subEl.textContent = `${nombreDia}${esHoySel ? ' • Hoy te toca' : ''}`;

  if (rutDia) {
    const hecha = !!rutinasHechasSemana[String(rutDia.id)];
    const fueMovida = Number(rutDia.dia_semana) !== diaSeleccionado;
    const totalEj = (rutDia.ejercicios || []).length;
    const totalSeries = (rutDia.ejercicios || []).reduce((acc, e) => acc + (Number(e.series_objetivo) || 3), 0);

    if (cardDia) {
      cardDia.classList.remove('is-rest');
      cardDia.classList.toggle('is-done', hecha);
      cardDia.classList.toggle('is-planned', !hecha);
    }
    if (estadoEl) {
      estadoEl.classList.remove('hidden', 'badge-muted', 'badge-success', 'badge-planned');
      estadoEl.classList.add(hecha ? 'badge-success' : 'badge-planned');
      estadoEl.textContent = hecha ? '✓ Hecha' : 'Planificada';
    }
    if (tituloEl) tituloEl.textContent = rutDia.nombre;
    if (descEl) {
      const detalleEj = `${totalEj} ${totalEj === 1 ? 'ej.' : 'ej.'} • ${totalSeries} series`;
      descEl.textContent = fueMovida
        ? `${detalleEj} • Base: ${DIAS_NOMBRES[rutDia.dia_semana]}`
        : `${detalleEj} • Toca empezar para registrar tus series`;
    }
    if (btnIniciar) {
      btnIniciar.dataset.diaBase = String(rutDia.dia_semana);
      btnIniciar.textContent = soloLectura ? 'Ver Rutina del Día' : `▶ Iniciar ${rutDia.nombre}`;
    }
    if (accionesExtra) {
      accionesExtra.classList.remove('hidden');
      accionesExtra.innerHTML = `
        <button type="button" class="btn-dia-link" data-accion-semana="elegir-rutina">Otra rutina</button>
        <button type="button" class="btn-dia-link" data-accion-semana="opciones-rutina" data-rutina-id="${escaparHTML(rutDia.id)}">Opciones •••</button>
      `;
    }
  } else {
    const pendiente = buscarRutinaPendienteAntes(diaSeleccionado, movimientos);

    if (cardDia) {
      cardDia.classList.remove('is-done', 'is-planned');
      cardDia.classList.add('is-rest');
    }
    if (estadoEl) {
      estadoEl.classList.remove('hidden', 'badge-success', 'badge-planned');
      estadoEl.classList.add('badge-muted');
      estadoEl.textContent = 'Descanso';
    }
    if (tituloEl) tituloEl.textContent = `${nombreDia} — Día libre`;
    if (descEl) {
      descEl.textContent = rutinasCache.length
        ? '¿Quieres adelantar o recuperar una sesión pendiente?'
        : 'Crea tu primera rutina abajo o carga el Pack Base en Ejercicios.';
    }

    if (pendiente) {
      const diaActualPendiente = DIAS_NOMBRES[obtenerDiaEfectivo(pendiente, movimientos)];
      if (btnIniciar) {
        btnIniciar.dataset.diaBase = String(pendiente.dia_semana);
        btnIniciar.textContent = soloLectura
          ? 'Ver Rutina del Día'
          : `▶ Hacer ${pendiente.nombre} (${diaActualPendiente})`;
      }
      if (accionesExtra) {
        accionesExtra.classList.remove('hidden');
        accionesExtra.innerHTML = `
          ${!soloLectura ? `<button type="button" class="btn-dia-link" data-accion-semana="mover-aqui" data-rutina-id="${escaparHTML(pendiente.id)}" data-dia="${diaSeleccionado}">Mover al ${escaparHTML(nombreDia)}</button>` : ''}
          <button type="button" class="btn-dia-link" data-accion-semana="elegir-rutina">Elegir otra rutina</button>
        `;
      }
    } else {
      if (btnIniciar) {
        btnIniciar.dataset.diaBase = '';
        btnIniciar.textContent = soloLectura ? 'Ver Rutina del Día' : '⚡ Empezar Entrenamiento';
      }
      if (accionesExtra) {
        accionesExtra.classList.add('hidden');
        accionesExtra.innerHTML = '';
      }
    }
  }
}

function renderizarListaRutinas() {
  const targetId = AppState.obtenerTargetId();
  const soloLectura = AppState.esModoLectura();
  const movimientos = obtenerMovimientosSemana(targetId);
  const selectRutina = document.getElementById('asig-rutina');
  const contenedor = document.getElementById('lista-rutinas');

  if (!rutinasCache.length) {
    const mensajeVacio = soloLectura
      ? 'Este usuario aún no tiene rutinas.'
      : 'Aún no tienes rutinas';
    if (selectRutina) selectRutina.innerHTML = `<option value="">Crea un día de rutina primero</option>`;
    if (contenedor) {
      contenedor.innerHTML = `
        <div class="card rutinas-estado rutinas-estado-span">
          <p class="muted">${mensajeVacio}</p>
        </div>
      `;
    }
    return;
  }

  const ordenadas = [...rutinasCache].sort((a, b) => {
    const diff = obtenerDiaEfectivo(a, movimientos) - obtenerDiaEfectivo(b, movimientos);
    return diff !== 0 ? diff : Number(a.id) - Number(b.id);
  });

  if (selectRutina) {
    selectRutina.innerHTML = ordenadas.map(r => {
      const diaEfectivo = obtenerDiaEfectivo(r, movimientos);
      return `<option value="${escaparHTML(r.id)}">${escaparHTML(DIAS_NOMBRES[diaEfectivo])} • ${escaparHTML(r.nombre)}</option>`;
    }).join('');
  }

  if (!contenedor) return;

  contenedor.innerHTML = ordenadas.map(r => {
    const diaEfectivo = obtenerDiaEfectivo(r, movimientos);
    const fueMovida = Number(r.dia_semana) !== diaEfectivo;
    const hecha = !!rutinasHechasSemana[String(r.id)];
    const totalEj = (r.ejercicios || []).length;
    const totalSeries = (r.ejercicios || []).reduce((acc, e) => acc + (Number(e.series_objetivo) || 3), 0);

    return `
      <div class="routine-grid-card">
        <div class="routine-grid-top">
          <span class="badge ${hecha ? 'badge-success' : ''}">
            ${escaparHTML(DIAS_CORTOS[diaEfectivo])}${hecha ? ' ✓' : ''}
          </span>
          <button type="button" class="routine-dots-btn" data-accion-rutina="opciones" data-rutina-id="${escaparHTML(r.id)}" aria-label="Opciones de ${escaparHTML(r.nombre)}">•••</button>
        </div>

        <button type="button" class="routine-grid-body" data-accion-rutina="preview" data-rutina-id="${escaparHTML(r.id)}">
          <h4 class="routine-grid-title">${escaparHTML(r.nombre)}</h4>
          <p class="muted routine-grid-sub">${fueMovida ? `Base: ${escaparHTML(DIAS_CORTOS[r.dia_semana])}` : escapaResumen(totalEj, totalSeries)}</p>
        </button>

        <div class="routine-grid-footer">
          <span class="muted routine-grid-meta">${totalEj} ej • ${totalSeries}s</span>
          <button type="button" class="routine-play-circle" data-accion-rutina="entrenar" data-dia-base="${escaparHTML(r.dia_semana)}" aria-label="${soloLectura ? 'Ver' : 'Empezar'} ${escaparHTML(r.nombre)}">
            ▶
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function escapaResumen(totalEj, totalSeries) {
  return totalEj ? `${totalEj} ${totalEj === 1 ? 'ejercicio' : 'ejercicios'} • ${totalSeries}s` : 'Sin ejercicios';
}

function cerrarModalRutina() {
  document.getElementById('modal-rutina-accion')?.classList.add('hidden');
}

function abrirPreviewRutinaSheet(rutinaId) {
  const r = rutinasCache.find(x => String(x.id) === String(rutinaId));
  if (!r) return;
  const soloLectura = AppState.esModoLectura();
  const targetId = AppState.obtenerTargetId();
  const diaEfectivo = obtenerDiaEfectivo(r, obtenerMovimientosSemana(targetId));
  const lista = r.ejercicios || [];

  const html = `
    <div class="sheet-rutina-head">
      <span class="badge">${escaparHTML(DIAS_NOMBRES[diaEfectivo])}</span>
      <h3 id="gt-sheet-title" class="gt-sheet-title" style="margin-top: 8px; margin-bottom: 4px;">${escaparHTML(r.nombre)}</h3>
      <p class="muted">${lista.length} ${lista.length === 1 ? 'ejercicio' : 'ejercicios'}</p>
    </div>
    <div class="sheet-rutina-ej-list">
      ${lista.length
        ? lista.map((e, idx) => `
          <div class="sheet-rutina-ej-item">
            <div>
              <strong>${idx + 1}. ${escaparHTML(e.nombre)}</strong>
              <span class="muted">${escaparHTML(e.grupo_muscular || 'General')}</span>
            </div>
            <span class="badge">${escaparHTML(e.series_objetivo)}×</span>
          </div>
        `).join('')
        : '<p class="muted" style="text-align: center; padding: 16px 0;">Esta rutina aún no tiene ejercicios asignados.</p>'}
    </div>
    <button type="button" class="btn" id="sheet-preview-start">
      ${soloLectura ? 'Ver Rutina' : `▶ Empezar ${escaparHTML(r.nombre)}`}
    </button>
  `;

  openSheet(html, (content) => {
    content.querySelector('#sheet-preview-start')?.addEventListener('click', () => {
      closeSheet();
      cargarEntrenoDelDia(Number(r.dia_semana));
    });
  });
}

function abrirMoverDiaSheet(rutinaId) {
  if (AppState.esModoLectura()) return;
  const r = rutinasCache.find(x => String(x.id) === String(rutinaId));
  if (!r) return;

  const targetId = AppState.obtenerTargetId();
  const diaActual = obtenerDiaEfectivo(r, obtenerMovimientosSemana(targetId));

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Cambiar día de "${escaparHTML(r.nombre)}"</h3>
    <p class="muted modal-rutina-desc">Elige el día al que quieres mover esta rutina esta semana:</p>
    <div class="modal-dias-grid">
      ${DIAS_ORDEN.map(d => {
        const esActual = d === diaActual;
        return `
          <button type="button" class="modal-dia-btn${esActual ? ' active' : ''}" data-sheet-mover="${d}">
            ${escaparHTML(DIAS_NOMBRES[d])}${esActual ? ' (Actual)' : ''}
          </button>
        `;
      }).join('')}
    </div>
  `;

  openSheet(html, (content) => {
    content.querySelectorAll('[data-sheet-mover]').forEach(btn => {
      btn.addEventListener('click', () => {
        moverRutinaADia(r.id, Number(btn.dataset.sheetMover));
        closeSheet();
      });
    });
  });
}

function abrirEditarRutinaSheet(rutinaId) {
  if (AppState.esModoLectura()) return;
  const r = rutinasCache.find(x => String(x.id) === String(rutinaId));
  if (!r) return;

  const catalogo = obtenerEjerciciosCache();
  const lista = r.ejercicios || [];

  const opcionesEj = catalogo.length
    ? catalogo.map(ej => `<option value="${escaparHTML(ej.id)}">${escaparHTML(ej.nombre)} (${escaparHTML(ej.grupo_muscular)})</option>`).join('')
    : '<option value="">Crea ejercicios primero en Ejercicios</option>';

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Editar "${escaparHTML(r.nombre)}"</h3>
    <p class="muted" style="margin-bottom: 12px;">Añade o quita ejercicios de esta rutina:</p>

    <div class="sheet-rutina-ej-list">
      ${lista.length
        ? lista.map((e, idx) => `
          <div class="sheet-rutina-ej-item">
            <div>
              <strong>${idx + 1}. ${escaparHTML(e.nombre)}</strong>
              <span class="muted">${escaparHTML(e.series_objetivo)} series</span>
            </div>
            <button type="button" class="btn-icon-remove" data-sheet-quitar="${escaparHTML(e.asignacion_id)}" aria-label="Quitar ${escaparHTML(e.nombre)}">✕</button>
          </div>
        `).join('')
        : '<p class="muted" style="text-align: center; padding: 14px 0;">Sin ejercicios asignados todavía.</p>'}
    </div>

    <div class="sheet-edit-add-row">
      <select id="sheet-edit-ej">${opcionesEj}</select>
      <input type="number" id="sheet-edit-series" value="3" min="1" max="10" aria-label="Series objetivo" />
      <button type="button" class="btn btn-sm" id="sheet-edit-agregar" ${!catalogo.length ? 'disabled' : ''}>+ Añadir</button>
    </div>

    <button type="button" class="btn btn-outline" id="sheet-edit-listo">Listo</button>
  `;

  openSheet(html, (content) => {
    content.querySelector('#sheet-edit-listo')?.addEventListener('click', closeSheet);

    content.querySelectorAll('[data-sheet-quitar]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await peticionAPI('rutinas.php', 'POST', {
            accion: 'quitar_ejercicio',
            asignacion_id: btn.dataset.sheetQuitar
          });
          await cargarRutinas();
          abrirEditarRutinaSheet(r.id);
        } catch (err) {
          mostrarToast(err.message, 'error');
        }
      });
    });

    content.querySelector('#sheet-edit-agregar')?.addEventListener('click', async () => {
      const ejId = content.querySelector('#sheet-edit-ej')?.value;
      const series = content.querySelector('#sheet-edit-series')?.value || 3;
      if (!ejId) return;

      try {
        await peticionAPI('rutinas.php', 'POST', {
          accion: 'asignar_ejercicio',
          rutina_id: r.id,
          ejercicio_id: ejId,
          series_objetivo: series
        });
        mostrarToast('Ejercicio agregado a la rutina', 'success');
        await cargarRutinas();
        abrirEditarRutinaSheet(r.id);
      } catch (err) {
        mostrarToast(err.message, 'error');
      }
    });
  });
}

function confirmarEliminarRutinaSheet(rutinaId) {
  if (AppState.esModoLectura()) return;
  const r = rutinasCache.find(x => String(x.id) === String(rutinaId));
  if (!r) return;

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">¿Eliminar "${escaparHTML(r.nombre)}"?</h3>
    <p class="muted" style="margin-bottom: 16px;">Se eliminará esta rutina (${(r.ejercicios || []).length} ejercicios). Tu historial de entrenamientos se conservará intacto.</p>
    <div class="gt-sheet-actions">
      <button type="button" class="btn btn-outline" id="sheet-del-cancel">Cancelar</button>
      <button type="button" class="btn btn-danger" id="sheet-del-confirm">Sí, eliminar</button>
    </div>
  `;

  openSheet(html, (content) => {
    content.querySelector('#sheet-del-cancel')?.addEventListener('click', closeSheet);
    content.querySelector('#sheet-del-confirm')?.addEventListener('click', async () => {
      try {
        await peticionAPI('rutinas.php', 'POST', {
          accion: 'eliminar_rutina',
          rutina_id: r.id
        });
        const targetId = AppState.obtenerTargetId();
        const movimientos = obtenerMovimientosSemana(targetId);
        if (movimientos[String(r.id)]) {
          delete movimientos[String(r.id)];
          guardarMovimientosSemana(targetId, movimientos);
        }
        closeSheet();
        mostrarToast(`Rutina "${r.nombre}" eliminada`, 'info');
        await cargarRutinas();
      } catch (err) {
        mostrarToast(err.message, 'error');
      }
    });
  });
}

function abrirElegirRutinaSheet() {
  if (!rutinasCache.length) {
    openSheet(`
      <h3 id="gt-sheet-title" class="gt-sheet-title">Elegir rutina para hoy</h3>
      <p class="muted" style="margin-bottom: 16px;">Aún no tienes rutinas creadas.</p>
      <button type="button" class="btn btn-outline" id="sheet-empty-close">Cerrar</button>
    `, (content) => {
      content.querySelector('#sheet-empty-close')?.addEventListener('click', closeSheet);
    });
    return;
  }

  const targetId = AppState.obtenerTargetId();
  const movimientos = obtenerMovimientosSemana(targetId);

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Elegir rutina para hoy</h3>
    <p class="muted modal-rutina-desc">Entrena cualquiera de tus rutinas sin importar el día:</p>
    <div class="modal-rutinas-lista">
      ${rutinasCache.map(r => {
        const diaEfectivo = obtenerDiaEfectivo(r, movimientos);
        const totalEj = (r.ejercicios || []).length;
        return `
          <button type="button" class="modal-rutina-pick" data-sheet-pick-dia="${escaparHTML(r.dia_semana)}">
            <div>
              <strong class="modal-pick-nombre">${escaparHTML(r.nombre)}</strong>
              <span class="muted modal-pick-meta">${totalEj} ${totalEj === 1 ? 'ejercicio' : 'ejercicios'} • ${escaparHTML(DIAS_NOMBRES[diaEfectivo])}</span>
            </div>
            <span class="modal-pick-play">▶</span>
          </button>
        `;
      }).join('')}
    </div>
  `;

  openSheet(html, (content) => {
    content.querySelectorAll('[data-sheet-pick-dia]').forEach(btn => {
      btn.addEventListener('click', () => {
        const diaBase = Number(btn.dataset.sheetPickDia);
        closeSheet();
        cargarEntrenoDelDia(diaBase);
      });
    });
  });
}

function abrirOpcionesRutinaSheet(rutinaId) {
  const r = rutinasCache.find(x => String(x.id) === String(rutinaId));
  if (!r) return;
  const soloLectura = AppState.esModoLectura();
  const targetId = AppState.obtenerTargetId();
  const diaEfectivo = obtenerDiaEfectivo(r, obtenerMovimientosSemana(targetId));

  const html = `
    <div class="sheet-rutina-head">
      <span class="badge">${escaparHTML(DIAS_NOMBRES[diaEfectivo])}</span>
      <h3 id="gt-sheet-title" class="gt-sheet-title" style="margin-top: 8px; margin-bottom: 2px;">${escaparHTML(r.nombre)}</h3>
      <p class="muted">${(r.ejercicios || []).length} ejercicios configurados</p>
    </div>
    <div class="sheet-options-stack">
      <button type="button" class="btn" id="opt-rut-empezar">${soloLectura ? 'Ver rutina' : '▶ Empezar ahora'}</button>
      <button type="button" class="perfil-list-row sheet-opt-row" id="opt-rut-ver">
        <span><strong>Ver ejercicios</strong></span>
        <span class="perfil-row-chevron" aria-hidden="true">›</span>
      </button>
      ${!soloLectura ? `
        <button type="button" class="perfil-list-row sheet-opt-row" id="opt-rut-mover">
          <span><strong>Cambiar de día</strong></span>
          <span class="perfil-row-chevron" aria-hidden="true">›</span>
        </button>
        <button type="button" class="perfil-list-row sheet-opt-row" id="opt-rut-editar">
          <span><strong>Editar ejercicios</strong></span>
          <span class="perfil-row-chevron" aria-hidden="true">›</span>
        </button>
      ` : ''}
      <button type="button" class="perfil-list-row sheet-opt-row" id="opt-rut-otra">
        <span><strong>Entrenar otra rutina hoy</strong></span>
        <span class="perfil-row-chevron" aria-hidden="true">›</span>
      </button>
      ${!soloLectura ? `
        <button type="button" class="perfil-list-row perfil-list-row-danger sheet-opt-row" id="opt-rut-eliminar">
          <span><strong>Eliminar rutina</strong></span>
          <span class="perfil-row-chevron" aria-hidden="true">✕</span>
        </button>
      ` : ''}
    </div>
  `;

  openSheet(html, (content) => {
    content.querySelector('#opt-rut-empezar')?.addEventListener('click', () => {
      closeSheet();
      cargarEntrenoDelDia(Number(r.dia_semana));
    });
    content.querySelector('#opt-rut-ver')?.addEventListener('click', () => abrirPreviewRutinaSheet(r.id));
    content.querySelector('#opt-rut-mover')?.addEventListener('click', () => abrirMoverDiaSheet(r.id));
    content.querySelector('#opt-rut-editar')?.addEventListener('click', () => abrirEditarRutinaSheet(r.id));
    content.querySelector('#opt-rut-otra')?.addEventListener('click', () => abrirElegirRutinaSheet());
    content.querySelector('#opt-rut-eliminar')?.addEventListener('click', () => confirmarEliminarRutinaSheet(r.id));
  });
}

function moverRutinaADia(rutinaId, nuevoDia) {
  if (AppState.esModoLectura()) return;
  const r = rutinasCache.find(x => String(x.id) === String(rutinaId));
  if (!r) return;

  const targetId = AppState.obtenerTargetId();
  const movimientos = obtenerMovimientosSemana(targetId);
  const diaNum = Number(nuevoDia);

  if (diaNum === Number(r.dia_semana)) {
    delete movimientos[String(r.id)];
  } else {
    movimientos[String(r.id)] = diaNum;
  }

  guardarMovimientosSemana(targetId, movimientos);
  diaSeleccionado = diaNum;
  cerrarModalRutina();
  renderizarSemanaFlexible();
  renderizarListaRutinas();
  mostrarToast(`${r.nombre} movida al ${DIAS_NOMBRES[diaNum]}`, 'success');
}

function restaurarHorarioBase() {
  if (AppState.esModoLectura()) return;
  const targetId = AppState.obtenerTargetId();
  localStorage.removeItem(claveSemanaFlexible(targetId));
  renderizarSemanaFlexible();
  renderizarListaRutinas();
  mostrarToast('Horario base restaurado', 'info');
}

export async function cargarRutinas() {
  const targetId = AppState.obtenerTargetId();
  const soloLectura = AppState.esModoLectura();
  const contenedor = document.getElementById('lista-rutinas');

  if (contenedor) {
    contenedor.innerHTML = `
      <div class="card rutinas-estado rutinas-estado-span">
        <p class="muted">Cargando rutinas…</p>
      </div>
    `;
  }

  try {
    const rutinas = await peticionAPI(`rutinas.php?usuario_id=${targetId}`);
    rutinasCache = Array.isArray(rutinas) ? rutinas : [];

    sincronizarFormulariosRutinas(soloLectura);
    await cargarRutinasHechasSemana(targetId, rutinasCache);
    renderizarSemanaFlexible();
    renderizarListaRutinas();
  } catch (err) {
    rutinasCache = [];
    sincronizarFormulariosRutinas(soloLectura);
    renderizarSemanaFlexible();
    if (contenedor) {
      contenedor.innerHTML = `
        <div class="card rutinas-estado rutinas-estado-span">
          <p class="muted rutinas-error">No se pudieron cargar las rutinas.</p>
        </div>
      `;
    }
  }
}

export function initRutinas() {
  document.getElementById('tira-semana')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-dia-semana]');
    if (!btn) return;
    diaSeleccionado = Number(btn.dataset.diaSemana) || obtenerDiaHoyISO();
    renderizarSemanaFlexible();
  });

  document.getElementById('btn-restaurar-horario')?.addEventListener('click', restaurarHorarioBase);

  document.getElementById('acciones-dia-extra')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-accion-semana]');
    if (!btn) return;
    const accion = btn.dataset.accionSemana;

    if (accion === 'elegir-rutina') {
      abrirElegirRutinaSheet();
    } else if (accion === 'opciones-rutina') {
      abrirOpcionesRutinaSheet(btn.dataset.rutinaId);
    } else if (accion === 'mover-rutina') {
      abrirMoverDiaSheet(btn.dataset.rutinaId);
    } else if (accion === 'mover-aqui') {
      moverRutinaADia(btn.dataset.rutinaId, Number(btn.dataset.dia));
    }
  });

  document.getElementById('btn-toggle-nueva-rutina')?.addEventListener('click', () => {
    if (AppState.esModoLectura()) return;
    mostrarFormNuevaRutina = !mostrarFormNuevaRutina;
    sincronizarFormulariosRutinas(false);
    if (mostrarFormNuevaRutina) {
      document.getElementById('rutina-nombre')?.focus();
    }
  });

  document.getElementById('btn-cerrar-nueva-rutina')?.addEventListener('click', () => {
    mostrarFormNuevaRutina = false;
    sincronizarFormulariosRutinas(AppState.esModoLectura());
  });

  document.getElementById('btn-cerrar-modal-rutina')?.addEventListener('click', cerrarModalRutina);
  document.getElementById('modal-rutina-accion')?.addEventListener('click', (e) => {
    if (e.target.id === 'modal-rutina-accion') cerrarModalRutina();
  });

  document.getElementById('lista-rutinas')?.addEventListener('click', async (e) => {
    const btnAccion = e.target.closest('[data-accion-rutina]');
    if (!btnAccion) return;

    const accion = btnAccion.dataset.accionRutina;
    if (accion === 'opciones') {
      abrirOpcionesRutinaSheet(btnAccion.dataset.rutinaId);
    } else if (accion === 'preview') {
      abrirPreviewRutinaSheet(btnAccion.dataset.rutinaId);
    } else if (accion === 'mover') {
      abrirMoverDiaSheet(btnAccion.dataset.rutinaId);
    } else if (accion === 'entrenar') {
      await cargarEntrenoDelDia(Number(btnAccion.dataset.diaBase));
    }
  });

  document.getElementById('btn-crear-rutina').addEventListener('click', async () => {
    const inputNombre = document.getElementById('rutina-nombre');
    const selectDia = document.getElementById('rutina-dia');
    const nombre = inputNombre.value.trim();

    if (!nombre) return;

    try {
      await peticionAPI('rutinas.php', 'POST', {
        accion: 'crear_rutina',
        nombre,
        dia_semana: selectDia.value
      });
      inputNombre.value = '';
      mostrarFormNuevaRutina = false;
      diaSeleccionado = Number(selectDia.value) || diaSeleccionado;
      mostrarToast('Rutina creada', 'success');
      await cargarRutinas();
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById('btn-asignar-ejercicio').addEventListener('click', async () => {
    const rutinaId = document.getElementById('asig-rutina').value;
    const ejercicioId = document.getElementById('asig-ejercicio').value;
    const series = document.getElementById('asig-series').value || 3;

    if (!rutinaId || !ejercicioId) return;

    try {
      await peticionAPI('rutinas.php', 'POST', {
        accion: 'asignar_ejercicio',
        rutina_id: rutinaId,
        ejercicio_id: ejercicioId,
        series_objetivo: series
      });
      mostrarToast('Ejercicio asignado', 'success');
      await cargarRutinas();
    } catch (err) {
      alert(err.message);
    }
  });

  window.addEventListener('gym:entreno-guardado', () => {
    cargarRutinas();
  });

  window.addEventListener('gym:entreno-cancelado', () => {
    renderizarSemanaFlexible();
  });
}
