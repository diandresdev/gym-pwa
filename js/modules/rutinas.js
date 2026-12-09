import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escaparHTML } from '../core/utils.js';
import { cargarEntrenoDelDia } from './entreno.js';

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

      return `
        <button type="button" class="week-day-btn${seleccionado ? ' active' : ''}" data-dia-semana="${dia}" role="tab" aria-selected="${seleccionado}">
          <span class="week-day-short${esHoy ? ' is-today' : ''}">${DIAS_CORTOS[dia]}</span>
          ${rut
            ? `<span class="week-day-name">${escaparHTML(rut.nombre.replace(/\s+/g, ''))}</span>
               <span class="week-day-dot${hecha ? ' done' : ' planned'}">${hecha ? '✓' : '•'}</span>`
            : `<span class="week-day-free">Libre</span>
               <span class="week-day-dot"></span>`
          }
        </button>
      `;
    }).join('');
  }

  const rutDia = rutinasCache.find(r => obtenerDiaEfectivo(r, movimientos) === diaSeleccionado);
  const nombreDia = DIAS_NOMBRES[diaSeleccionado];
  const esHoySel = diaSeleccionado === diaHoy;

  const subEl = document.getElementById('dia-seleccionado-sub');
  const tituloEl = document.getElementById('titulo-entreno-hoy');
  const descEl = document.getElementById('subtitulo-entreno-hoy');
  const estadoEl = document.getElementById('estado-rutina-dia');
  const btnIniciar = document.getElementById('btn-iniciar-entreno');
  const accionesExtra = document.getElementById('acciones-dia-extra');

  if (subEl) subEl.textContent = `${nombreDia}${esHoySel ? ' (Hoy)' : ''}`;

  if (rutDia) {
    const hecha = !!rutinasHechasSemana[String(rutDia.id)];
    const fueMovida = Number(rutDia.dia_semana) !== diaSeleccionado;
    const totalEj = (rutDia.ejercicios || []).length;

    if (estadoEl) {
      estadoEl.classList.remove('hidden', 'badge-muted', 'badge-success');
      estadoEl.classList.add(hecha ? 'badge-success' : 'badge-planned');
      estadoEl.textContent = hecha ? '✓ Hecha' : 'Planificada';
    }
    if (tituloEl) tituloEl.textContent = rutDia.nombre;
    if (descEl) {
      const detalleEj = `${totalEj} ${totalEj === 1 ? 'ejercicio' : 'ejercicios'}`;
      descEl.textContent = fueMovida
        ? `${detalleEj} • Horario base: ${DIAS_NOMBRES[rutDia.dia_semana]}`
        : `${detalleEj} • Marca cada serie con (✓) al entrenar`;
    }
    if (btnIniciar) {
      btnIniciar.dataset.diaBase = String(rutDia.dia_semana);
      btnIniciar.textContent = soloLectura ? 'Ver Rutina del Día' : `▶ Iniciar ${rutDia.nombre}`;
    }
    if (accionesExtra) {
      accionesExtra.classList.remove('hidden');
      accionesExtra.innerHTML = `
        <button type="button" class="btn-dia-link" data-accion-semana="elegir-rutina">Elegir otra rutina para hoy</button>
        ${!soloLectura ? `<button type="button" class="btn-dia-link muted" data-accion-semana="mover-rutina" data-rutina-id="${escaparHTML(rutDia.id)}">Mover a otro día</button>` : ''}
      `;
    }
  } else {
    const pendiente = buscarRutinaPendienteAntes(diaSeleccionado, movimientos);

    if (estadoEl) {
      estadoEl.classList.remove('hidden', 'badge-success', 'badge-planned');
      estadoEl.classList.add('badge-muted');
      estadoEl.textContent = 'Descanso';
    }
    if (tituloEl) tituloEl.textContent = `${nombreDia} — Día libre planificado`;
    if (descEl) {
      descEl.textContent = rutinasCache.length
        ? '¿No pudiste entrenar antes o quieres adelantar? Puedes hacer cualquier rutina hoy.'
        : 'Crea tu primera rutina abajo o carga el Pack Base en Ejercicios.';
    }

    if (pendiente) {
      const diaActualPendiente = DIAS_NOMBRES[obtenerDiaEfectivo(pendiente, movimientos)];
      if (btnIniciar) {
        btnIniciar.dataset.diaBase = String(pendiente.dia_semana);
        btnIniciar.textContent = soloLectura
          ? 'Ver Rutina del Día'
          : `▶ Entrenar ${pendiente.nombre} (del ${diaActualPendiente}) hoy`;
      }
      if (accionesExtra) {
        accionesExtra.classList.remove('hidden');
        accionesExtra.innerHTML = `
          ${!soloLectura ? `<button type="button" class="btn-dia-link" data-accion-semana="mover-aqui" data-rutina-id="${escaparHTML(pendiente.id)}" data-dia="${diaSeleccionado}">Mover ${escaparHTML(pendiente.nombre)} al ${escaparHTML(nombreDia)}</button>` : ''}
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
        <div class="card rutinas-estado">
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

    const listaEj = r.ejercicios.length
      ? r.ejercicios.map(e => `
          <div class="list-item">
            <div style="padding-right: 10px;">
              <strong style="color: var(--text); font-weight: 500; font-size: 0.95rem;">${escaparHTML(e.nombre)}</strong>
              <span class="muted" style="margin-left: 6px; font-size: 0.82rem;">${escaparHTML(e.series_objetivo)} series</span>
            </div>
            ${!soloLectura ? `
              <button type="button" class="btn-icon-remove" data-quitar-asig="${escaparHTML(e.asignacion_id)}" title="Quitar ejercicio" aria-label="Quitar ejercicio">
                ✕
              </button>
            ` : ''}
          </div>
        `).join('')
      : `
        <div class="list-item" style="justify-content: center; padding: 18px 20px;">
          <span class="muted" style="font-size: 0.88rem;">Sin ejercicios asignados</span>
        </div>
      `;

    return `
      <div class="list-group routine-card">
        <div class="list-header routine-card-header">
          <div>
            <div class="routine-badges">
              <span class="badge">${escaparHTML(DIAS_NOMBRES[diaEfectivo])}</span>
              ${fueMovida ? `<span class="badge badge-amber">Base: ${escaparHTML(DIAS_CORTOS[r.dia_semana])}</span>` : ''}
              ${hecha ? `<span class="badge badge-success">✓ Hecha</span>` : ''}
            </div>
            <h3 class="routine-card-title">${escaparHTML(r.nombre)}</h3>
          </div>
          ${!soloLectura ? `
            <div class="routine-header-actions">
              <button type="button" class="btn-rutina-mini" data-accion-rutina="mover" data-rutina-id="${escaparHTML(r.id)}">
                Mover día
              </button>
              <button type="button" class="btn-borrar-text" data-del-rutina="${escaparHTML(r.id)}">
                Eliminar
              </button>
            </div>
          ` : ''}
        </div>
        ${listaEj}
        <div class="routine-card-footer">
          <button type="button" class="btn btn-outline routine-start-btn" data-accion-rutina="entrenar" data-dia-base="${escaparHTML(r.dia_semana)}">
            ${soloLectura ? 'Ver rutina' : '▶ Entrenar hoy'}
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function cerrarModalRutina() {
  document.getElementById('modal-rutina-accion')?.classList.add('hidden');
}

function abrirModalMoverDia(rutinaId) {
  if (AppState.esModoLectura()) return;
  const r = rutinasCache.find(x => String(x.id) === String(rutinaId));
  if (!r) return;

  const targetId = AppState.obtenerTargetId();
  const movimientos = obtenerMovimientosSemana(targetId);
  const diaActual = obtenerDiaEfectivo(r, movimientos);

  const modal = document.getElementById('modal-rutina-accion');
  const titulo = document.getElementById('modal-rutina-titulo');
  const contenido = document.getElementById('modal-rutina-contenido');
  if (!modal || !titulo || !contenido) return;

  titulo.textContent = `Mover "${r.nombre}"`;
  contenido.innerHTML = `
    <p class="muted modal-rutina-desc">Elige el día al que quieres pasar esta rutina esta semana:</p>
    <div class="modal-dias-grid">
      ${DIAS_ORDEN.map(d => {
        const esActual = d === diaActual;
        return `
          <button type="button" class="modal-dia-btn${esActual ? ' active' : ''}" data-confirmar-mover="${escaparHTML(r.id)}" data-dia="${d}">
            ${escaparHTML(DIAS_NOMBRES[d])}${esActual ? ' (Actual)' : ''}
          </button>
        `;
      }).join('')}
    </div>
  `;

  modal.classList.remove('hidden');
}

function abrirModalElegirRutina() {
  const modal = document.getElementById('modal-rutina-accion');
  const titulo = document.getElementById('modal-rutina-titulo');
  const contenido = document.getElementById('modal-rutina-contenido');
  if (!modal || !titulo || !contenido) return;

  titulo.textContent = 'Elegir rutina para hoy';

  if (!rutinasCache.length) {
    contenido.innerHTML = '<p class="muted modal-rutina-desc">Aún no tienes rutinas creadas.</p>';
    modal.classList.remove('hidden');
    return;
  }

  const targetId = AppState.obtenerTargetId();
  const movimientos = obtenerMovimientosSemana(targetId);

  contenido.innerHTML = `
    <p class="muted modal-rutina-desc">Entrena cualquiera de tus rutinas sin importar el día:</p>
    <div class="modal-rutinas-lista">
      ${rutinasCache.map(r => {
        const diaEfectivo = obtenerDiaEfectivo(r, movimientos);
        const totalEj = (r.ejercicios || []).length;
        return `
          <button type="button" class="modal-rutina-pick" data-elegir-entrenar="${escaparHTML(r.dia_semana)}">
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

  modal.classList.remove('hidden');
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
}

function restaurarHorarioBase() {
  if (AppState.esModoLectura()) return;
  const targetId = AppState.obtenerTargetId();
  localStorage.removeItem(claveSemanaFlexible(targetId));
  renderizarSemanaFlexible();
  renderizarListaRutinas();
}

export async function cargarRutinas() {
  const targetId = AppState.obtenerTargetId();
  const soloLectura = AppState.esModoLectura();
  const contenedor = document.getElementById('lista-rutinas');

  if (contenedor) {
    contenedor.innerHTML = `
      <div class="card rutinas-estado">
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
        <div class="card rutinas-estado">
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
      abrirModalElegirRutina();
    } else if (accion === 'mover-rutina') {
      abrirModalMoverDia(btn.dataset.rutinaId);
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
    if (e.target.id === 'modal-rutina-accion') {
      cerrarModalRutina();
      return;
    }

    const btnMover = e.target.closest('button[data-confirmar-mover]');
    if (btnMover) {
      moverRutinaADia(btnMover.dataset.confirmarMover, Number(btnMover.dataset.dia));
      return;
    }

    const btnPick = e.target.closest('button[data-elegir-entrenar]');
    if (btnPick) {
      const diaBase = Number(btnPick.dataset.elegirEntrenar);
      cerrarModalRutina();
      cargarEntrenoDelDia(diaBase);
    }
  });

  document.getElementById('lista-rutinas')?.addEventListener('click', async (e) => {
    const btnAccion = e.target.closest('[data-accion-rutina]');
    if (btnAccion) {
      const accion = btnAccion.dataset.accionRutina;
      if (accion === 'mover') {
        abrirModalMoverDia(btnAccion.dataset.rutinaId);
      } else if (accion === 'entrenar') {
        await cargarEntrenoDelDia(Number(btnAccion.dataset.diaBase));
      }
      return;
    }

    const btnDel = e.target.closest('[data-del-rutina]');
    if (btnDel && !AppState.esModoLectura()) {
      if (!confirm('¿Seguro que deseas eliminar esta rutina? Se perderán las asignaciones de ejercicios.')) return;
      const rutinaId = btnDel.dataset.delRutina;
      try {
        await peticionAPI('rutinas.php', 'POST', {
          accion: 'eliminar_rutina',
          rutina_id: rutinaId
        });
        const targetId = AppState.obtenerTargetId();
        const movimientos = obtenerMovimientosSemana(targetId);
        if (movimientos[String(rutinaId)]) {
          delete movimientos[String(rutinaId)];
          guardarMovimientosSemana(targetId, movimientos);
        }
        await cargarRutinas();
      } catch (err) {
        alert(err.message);
      }
      return;
    }

    const btnQuitar = e.target.closest('[data-quitar-asig]');
    if (btnQuitar && !AppState.esModoLectura()) {
      try {
        await peticionAPI('rutinas.php', 'POST', {
          accion: 'quitar_ejercicio',
          asignacion_id: btnQuitar.dataset.quitarAsig
        });
        await cargarRutinas();
      } catch (err) {
        alert(err.message);
      }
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