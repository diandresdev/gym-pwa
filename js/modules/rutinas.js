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
const ROTACION_ACENTOS = ['blue', 'emerald', 'amber', 'violet', 'indigo'];

export function obtenerColorAcentoRutina(nombre, idx = 0) {
  const norm = String(nombre || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

  if (norm.includes('pierna')) return 'emerald';
  if (norm.includes('torso a') || norm === 'torso') return 'indigo';
  if (norm.includes('torso b')) return 'amber';
  if (norm.includes('full')) return 'violet';

  if (typeof idx === 'number' && idx >= 0) {
    return ROTACION_ACENTOS[idx % ROTACION_ACENTOS.length];
  }
  let hash = 0;
  for (let i = 0; i < norm.length; i++) {
    hash = (hash * 31 + norm.charCodeAt(i)) >>> 0;
  }
  return ROTACION_ACENTOS[hash % ROTACION_ACENTOS.length];
}

let rutinasCache = [];
let diaSeleccionado = obtenerDiaHoyISO();
let rutinasHechasSemana = {};
let tieneSesionesHistorial = true;
let ultimasMarcasCache = { targetId: null, mapa: null };
let draftEdicion = null;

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

function claveCacheRutinas(targetId) {
  return `gym_cache_rutinas_${targetId}`;
}

function leerCacheRutinas(targetId) {
  try {
    const raw = localStorage.getItem(claveCacheRutinas(targetId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.rutinas)) return null;
    return {
      rutinas: parsed.rutinas,
      hechasSemana: parsed.hechasSemana && typeof parsed.hechasSemana === 'object' ? parsed.hechasSemana : {},
      tieneSesiones: parsed.tieneSesiones !== undefined ? Boolean(parsed.tieneSesiones) : true
    };
  } catch {
    return null;
  }
}

function guardarCacheRutinas(targetId, rutinas, hechasSemana, tieneSesiones = true) {
  try {
    localStorage.setItem(claveCacheRutinas(targetId), JSON.stringify({
      rutinas: Array.isArray(rutinas) ? rutinas : [],
      hechasSemana: hechasSemana && typeof hechasSemana === 'object' ? hechasSemana : {},
      tieneSesiones: Boolean(tieneSesiones),
      updatedAt: Date.now()
    }));
  } catch (_) {}
}

function claveMetaRutinas(targetId) {
  return `gym_rutinas_meta_${targetId}`;
}

function obtenerMapaMetaRutinas(targetId) {
  try {
    const raw = localStorage.getItem(claveMetaRutinas(targetId));
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function guardarMetaRutina(targetId, rutinaId, meta) {
  const mapa = obtenerMapaMetaRutinas(targetId);
  if (!meta.nombreAlias && !meta.descripcion) {
    delete mapa[String(rutinaId)];
  } else {
    mapa[String(rutinaId)] = meta;
  }
  if (!Object.keys(mapa).length) {
    localStorage.removeItem(claveMetaRutinas(targetId));
  } else {
    localStorage.setItem(claveMetaRutinas(targetId), JSON.stringify(mapa));
  }
}

function obtenerNombreVisibleRutina(r, targetId) {
  const meta = obtenerMapaMetaRutinas(targetId)[String(r.id)];
  return (meta?.nombreAlias || r.nombre || '').trim();
}

function obtenerDescripcionRutina(r, targetId) {
  const meta = obtenerMapaMetaRutinas(targetId)[String(r.id)];
  return (meta?.descripcion || r.descripcion || '').trim();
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

function sincronizarBotonNuevaRutina(soloLectura) {
  const btnToggle = document.getElementById('btn-toggle-nueva-rutina');
  if (btnToggle) {
    btnToggle.classList.toggle('hidden', soloLectura);
  }
}

async function cargarRutinasHechasSemana(targetId, rutinas) {
  rutinasHechasSemana = {};

  try {
    const [resSem, resCsv] = await Promise.allSettled([
      peticionAPI(`progreso.php?usuario_id=${targetId}&accion=historial&rango=semana`),
      peticionAPI(`progreso.php?usuario_id=${targetId}&accion=csv`)
    ]);

    const filasCsv = resCsv.status === 'fulfilled' && Array.isArray(resCsv.value) ? resCsv.value : null;
    if (filasCsv !== null) {
      tieneSesionesHistorial = filasCsv.length > 0;
    }

    const registros = resSem.status === 'fulfilled' && Array.isArray(resSem.value) ? resSem.value : [];
    if (!rutinas.length || !registros.length) return;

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

async function obtenerUltimasMarcasRutinas(targetId) {
  if (ultimasMarcasCache.targetId === targetId && ultimasMarcasCache.mapa) {
    return ultimasMarcasCache.mapa;
  }
  try {
    const filas = await peticionAPI(`progreso.php?accion=csv&usuario_id=${targetId}`);
    const mapa = {};
    (Array.isArray(filas) ? filas : []).forEach(row => {
      const key = String(row.ejercicio || '').trim().toLowerCase();
      if (!key) return;
      const fecha = String(row.fecha || '').slice(0, 10);
      const peso = Number(row.peso) || 0;
      const reps = Number(row.repeticiones) || 0;
      if (!mapa[key] || (fecha === mapa[key].fecha && peso * reps > mapa[key].peso * mapa[key].reps)) {
        mapa[key] = { fecha, peso, reps };
      }
    });
    ultimasMarcasCache = { targetId, mapa };
    return mapa;
  } catch {
    return {};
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

function limpiarContenedorOnboarding(cardDia, btnIniciar) {
  document.getElementById('onboarding-empty-actions')?.remove();
  if (btnIniciar) btnIniciar.classList.remove('hidden');
  if (cardDia) cardDia.classList.remove('is-onboarding');
}

function renderizarGuiaInicioRapido(soloLectura) {
  const wrapId = 'onboarding-quickstart-wrap';
  let wrap = document.getElementById(wrapId);
  const mostrar = !soloLectura && !tieneSesionesHistorial;

  if (!mostrar) {
    wrap?.remove();
    return;
  }

  const host = document.getElementById('tarjeta-inicio-entreno');
  if (!host) return;

  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = wrapId;
    host.appendChild(wrap);
  }

  const paso1Hecho = rutinasCache.length > 0;
  const completados = paso1Hecho ? 1 : 0;

  wrap.innerHTML = `
    <div class="card gt-quickstart-card">
      <div class="gt-quickstart-head">
        <strong>Tu inicio rápido</strong>
        <span class="badge">${completados}/3</span>
      </div>
      <div class="gt-quickstart-steps">
        <div class="gt-quickstart-step${paso1Hecho ? ' is-done' : ''}">
          <span class="gt-quickstart-num">${paso1Hecho ? '✓' : '1'}</span>
          <span>Tener al menos 1 rutina</span>
        </div>
        <div class="gt-quickstart-step">
          <span class="gt-quickstart-num">2</span>
          <span>Completar tu primer entrenamiento</span>
        </div>
        <div class="gt-quickstart-step">
          <span class="gt-quickstart-num">3</span>
          <span>Ver tu progreso en Historial</span>
        </div>
      </div>
    </div>
  `;
}

async function manejarCargaPlantillaBase(btn) {
  if (AppState.esModoLectura()) return;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Cargando plantilla…';
  }
  try {
    const res = await peticionAPI('rutinas.php', 'POST', { accion: 'cargar_plantilla_torso_pierna' });
    mostrarToast(res.mensaje || 'Plantilla Torso/Pierna cargada', 'success');
    await cargarRutinas();
    window.dispatchEvent(new CustomEvent('gym:plantilla-cargada'));
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '⚡ Cargar plantilla Torso/Pierna';
    }
    mostrarToast(err.message || 'No se pudo cargar la plantilla', 'error');
  }
}
function renderizarSemanaFlexible() {
  const targetId = AppState.obtenerTargetId();
  const soloLectura = AppState.esModoLectura();
  const movimientos = obtenerMovimientosSemana(targetId);
  const diaHoy = obtenerDiaHoyISO();

  const etiquetaHoy = document.getElementById('etiqueta-hoy');
  if (etiquetaHoy) {
    const fechaCorta = new Date().toLocaleDateString('es-PE', { day: 'numeric', month: 'short' });
    etiquetaHoy.textContent = `Hoy es ${DIAS_NOMBRES[diaHoy]} • ${fechaCorta}`;
  }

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
  const btnOpciones = document.getElementById('btn-dia-opciones');
  const btnIniciar = document.getElementById('btn-iniciar-entreno');

  if (!rutinasCache.length && !soloLectura) {
    if (cardDia) {
      cardDia.classList.remove('is-done', 'is-rest', 'rutina-accent-indigo', 'rutina-accent-emerald', 'rutina-accent-amber', 'rutina-accent-violet');
      cardDia.classList.add('is-planned', 'rutina-accent-blue', 'is-onboarding');
    }
    if (subEl) {
      subEl.classList.remove('is-done', 'is-rest');
      subEl.textContent = 'Primeros pasos';
    }
    if (tituloEl) tituloEl.textContent = '¡Bienvenido a GymTrack!';
    if (descEl) descEl.textContent = 'Arma tu plan o empieza con una plantilla lista';
    if (btnOpciones) {
      btnOpciones.dataset.rutinaId = '';
      btnOpciones.dataset.accionDia = 'elegir';
      btnOpciones.classList.add('hidden');
    }
    if (btnIniciar) {
      btnIniciar.dataset.diaBase = '';
      btnIniciar.classList.add('hidden');
    }

    if (cardDia) {
      let actionsBox = document.getElementById('onboarding-empty-actions');
      if (!actionsBox) {
        actionsBox = document.createElement('div');
        actionsBox.id = 'onboarding-empty-actions';
        actionsBox.className = 'gt-onboarding-actions';
        actionsBox.innerHTML = `
          <button type="button" class="btn" id="btn-cargar-plantilla-base">⚡ Cargar plantilla Torso/Pierna</button>
          <button type="button" class="btn btn-outline" id="btn-crear-primera-rutina">+ Crear mi primera rutina</button>
        `;
        cardDia.appendChild(actionsBox);
        actionsBox.querySelector('#btn-cargar-plantilla-base')?.addEventListener('click', (e) => {
          manejarCargaPlantillaBase(e.currentTarget);
        });
        actionsBox.querySelector('#btn-crear-primera-rutina')?.addEventListener('click', abrirCrearRutinaSheet);
      }
    }

    renderizarGuiaInicioRapido(soloLectura);
    return;
  }

  limpiarContenedorOnboarding(cardDia, btnIniciar);

  if (rutDia) {
    const hecha = !!rutinasHechasSemana[String(rutDia.id)];
    const fueMovida = Number(rutDia.dia_semana) !== diaSeleccionado;
    const totalEj = (rutDia.ejercicios || []).length;
    const totalSeries = (rutDia.ejercicios || []).reduce((acc, e) => acc + (Number(e.series_objetivo) || 3), 0);
    const nombreVis = obtenerNombreVisibleRutina(rutDia, targetId);
    const enfoque = obtenerDescripcionRutina(rutDia, targetId);

    if (cardDia) {
      cardDia.classList.remove('is-rest', 'rutina-accent-blue', 'rutina-accent-indigo', 'rutina-accent-emerald', 'rutina-accent-amber', 'rutina-accent-violet');
      cardDia.classList.toggle('is-done', hecha);
      cardDia.classList.toggle('is-planned', !hecha);
      cardDia.classList.add(`rutina-accent-${obtenerColorAcentoRutina(nombreVis)}`);
    }
    if (subEl) {
      subEl.classList.remove('is-rest');
      subEl.classList.toggle('is-done', hecha);
      subEl.textContent = `${esHoySel ? 'Hoy te toca' : nombreDia}${hecha ? ' • Completada ✓' : ''}`;
    }
    if (tituloEl) tituloEl.textContent = nombreVis;
    if (descEl) {
      const partes = [];
      if (enfoque) partes.push(enfoque);
      partes.push(`${totalEj} ej.`);
      partes.push(`${totalSeries} series`);
      if (fueMovida) partes.push(`Base: ${DIAS_CORTOS[rutDia.dia_semana]}`);
      descEl.textContent = partes.join(' • ');
    }
    if (btnOpciones) {
      btnOpciones.dataset.rutinaId = String(rutDia.id);
      btnOpciones.dataset.accionDia = 'opciones';
      btnOpciones.classList.remove('hidden');
    }
    if (btnIniciar) {
      btnIniciar.dataset.diaBase = String(rutDia.dia_semana);
      btnIniciar.textContent = soloLectura ? 'Ver Rutina' : '▶ Empezar ahora';
    }
  } else {
    const pendiente = buscarRutinaPendienteAntes(diaSeleccionado, movimientos);

    if (cardDia) {
      cardDia.classList.remove('is-done', 'is-planned', 'rutina-accent-blue', 'rutina-accent-indigo', 'rutina-accent-emerald', 'rutina-accent-amber', 'rutina-accent-violet');
      cardDia.classList.add('is-rest');
    }
    if (subEl) {
      subEl.classList.remove('is-done');
      subEl.classList.add('is-rest');
      subEl.textContent = `${nombreDia}${esHoySel ? ' (Hoy)' : ''}`;
    }
    if (tituloEl) tituloEl.textContent = 'Día de descanso';
    if (descEl) {
      descEl.textContent = rutinasCache.length
        ? '¿Quieres adelantar o recuperar una sesión pendiente?'
        : 'Crea tu primera rutina arriba con "+ Rutina".';
    }
    if (btnOpciones) {
      btnOpciones.dataset.rutinaId = '';
      btnOpciones.dataset.accionDia = 'elegir';
      btnOpciones.classList.toggle('hidden', !rutinasCache.length);
    }

    if (pendiente) {
      const nombrePend = obtenerNombreVisibleRutina(pendiente, targetId);
      if (btnIniciar) {
        btnIniciar.dataset.diaBase = String(pendiente.dia_semana);
        btnIniciar.textContent = soloLectura ? 'Ver Rutina' : `▶ Hacer ${nombrePend}`;
      }
    } else {
      if (btnIniciar) {
        btnIniciar.dataset.diaBase = '';
        btnIniciar.textContent = soloLectura ? 'Ver Rutina' : '+ Crear rutina';
      }
    }
  }

  renderizarGuiaInicioRapido(soloLectura);
}

function renderizarListaRutinas() {
  const targetId = AppState.obtenerTargetId();
  const soloLectura = AppState.esModoLectura();
  const movimientos = obtenerMovimientosSemana(targetId);
  const contenedor = document.getElementById('lista-rutinas');
  if (!contenedor) return;

  if (!rutinasCache.length) {
    const mensajeVacio = soloLectura
      ? 'Este usuario aún no tiene rutinas.'
      : 'Aún no tienes rutinas. Toca "+ Rutina" arriba para crear la primera.';
    contenedor.innerHTML = `
      <div class="card rutinas-estado rutinas-estado-span">
        <p class="muted">${mensajeVacio}</p>
      </div>
    `;
    return;
  }

  const ordenadas = [...rutinasCache].sort((a, b) => {
    const diff = obtenerDiaEfectivo(a, movimientos) - obtenerDiaEfectivo(b, movimientos);
    return diff !== 0 ? diff : Number(a.id) - Number(b.id);
  });

  contenedor.innerHTML = ordenadas.map((r, idx) => {
    const diaEfectivo = obtenerDiaEfectivo(r, movimientos);
    const fueMovida = Number(r.dia_semana) !== diaEfectivo;
    const hecha = !!rutinasHechasSemana[String(r.id)];
    const totalEj = (r.ejercicios || []).length;
    const totalSeries = (r.ejercicios || []).reduce((acc, e) => acc + (Number(e.series_objetivo) || 3), 0);
    const nombreVis = obtenerNombreVisibleRutina(r, targetId);
    const enfoque = obtenerDescripcionRutina(r, targetId);
    const acento = obtenerColorAcentoRutina(nombreVis, idx);
    const subtituloCuerpo = fueMovida
      ? `Movida (base: ${DIAS_CORTOS[r.dia_semana]})`
      : enfoque;

    return `
      <div class="routine-grid-card rutina-accent-${acento}">
        <div class="routine-grid-top">
          <span class="badge routine-day-badge${hecha ? ' badge-success' : ''}">
            ${escaparHTML(DIAS_CORTOS[diaEfectivo])}${hecha ? ' ✓' : ''}
          </span>
          <button type="button" class="routine-dots-btn" data-accion-rutina="opciones" data-rutina-id="${escaparHTML(r.id)}" aria-label="Opciones de ${escaparHTML(nombreVis)}">•••</button>
        </div>

        <button type="button" class="routine-grid-body" data-accion-rutina="preview" data-rutina-id="${escaparHTML(r.id)}">
          <h4 class="routine-grid-title">${escaparHTML(nombreVis)}</h4>
          ${subtituloCuerpo ? `<p class="muted routine-grid-sub">${escaparHTML(subtituloCuerpo)}</p>` : ''}
        </button>

        <div class="routine-grid-footer">
          <span class="muted routine-grid-meta">${totalEj} ej • ${totalSeries}s</span>
          <button type="button" class="routine-play-circle" data-accion-rutina="entrenar" data-dia-base="${escaparHTML(r.dia_semana)}" aria-label="${soloLectura ? 'Ver' : 'Empezar'} ${escaparHTML(nombreVis)}">
            ▶
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function abrirCrearRutinaSheet() {
  if (AppState.esModoLectura()) return;

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Nueva Rutina</h3>
    <form id="sheet-form-crear-rutina" class="gt-sheet-form">
      <div class="gt-field">
        <label class="muted" for="sheet-rut-nombre">Nombre de la rutina</label>
        <input id="sheet-rut-nombre" type="text" required maxlength="60" placeholder="Ej: Torso A / Pierna A" />
      </div>
      <div class="pf-grid-2">
        <div class="gt-field">
          <label class="muted" for="sheet-rut-desc">Enfoque</label>
          <input id="sheet-rut-desc" type="text" maxlength="40" placeholder="Ej: Fuerza" />
        </div>
        <div class="gt-field">
          <label class="muted" for="sheet-rut-dia">Día</label>
          <select id="sheet-rut-dia">
            ${DIAS_ORDEN.map(d => `<option value="${d}"${d === diaSeleccionado ? ' selected' : ''}>${DIAS_NOMBRES[d]}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="gt-sheet-actions">
        <button type="button" class="btn btn-outline" id="sheet-rut-cancel">Cancelar</button>
        <button type="submit" class="btn">Crear y añadir ej.</button>
      </div>
    </form>
  `;

  openSheet(html, (content) => {
    content.querySelector('#sheet-rut-cancel')?.addEventListener('click', closeSheet);
    content.querySelector('#sheet-form-crear-rutina')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nombre = content.querySelector('#sheet-rut-nombre')?.value.trim() || '';
      const descripcion = content.querySelector('#sheet-rut-desc')?.value.trim() || '';
      const dia = Number(content.querySelector('#sheet-rut-dia')?.value || 1);
      if (!nombre) return;

      try {
        const nueva = await peticionAPI('rutinas.php', 'POST', {
          accion: 'crear_rutina',
          nombre,
          dia_semana: dia
        });
        if (nueva?.id && descripcion) {
          guardarMetaRutina(AppState.obtenerTargetId(), nueva.id, { nombreAlias: '', descripcion });
        }
        diaSeleccionado = dia;
        mostrarToast('Rutina creada', 'success');
        await cargarRutinas();
        if (nueva?.id) {
          abrirEditarRutinaSheet(nueva.id);
        } else {
          closeSheet();
        }
      } catch (err) {
        mostrarToast(err.message, 'error');
      }
    });
  });
}

async function abrirPreviewRutinaSheet(rutinaId) {
  const r = rutinasCache.find(x => String(x.id) === String(rutinaId));
  if (!r) return;
  const soloLectura = AppState.esModoLectura();
  const targetId = AppState.obtenerTargetId();
  const diaEfectivo = obtenerDiaEfectivo(r, obtenerMovimientosSemana(targetId));
  const nombreVis = obtenerNombreVisibleRutina(r, targetId);
  const enfoque = obtenerDescripcionRutina(r, targetId);
  const lista = r.ejercicios || [];

  const renderFilas = (marcasMapa = {}) => {
    if (!lista.length) {
      return '<p class="muted" style="text-align: center; padding: 16px 0;">Sin ejercicios en esta rutina.</p>';
    }
    return lista.map((e, idx) => {
      const marca = marcasMapa[String(e.nombre || '').trim().toLowerCase()];
      const grupo = e.grupo_muscular || 'General';
      const subLinea = marca
        ? `${grupo} • Últ: ${marca.peso}×${marca.reps}`
        : grupo;

      return `
        <div class="sheet-rutina-ej-item sheet-rutina-ej-compact">
          <div class="sheet-rutina-ej-left">
            <strong>${idx + 1}. ${escaparHTML(e.nombre)}</strong>
            <span class="muted">${escaparHTML(subLinea)}</span>
          </div>
          <span class="badge sheet-sets-badge">${escaparHTML(e.series_objetivo)}×</span>
        </div>
      `;
    }).join('');
  };

  const marcasInicial = ultimasMarcasCache.targetId === targetId && ultimasMarcasCache.mapa
    ? ultimasMarcasCache.mapa
    : {};

  const html = `
    <div class="sheet-rutina-head">
      <span class="badge">${escaparHTML(DIAS_NOMBRES[diaEfectivo])}</span>
      <h3 id="gt-sheet-title" class="gt-sheet-title" style="margin-top: 8px; margin-bottom: 2px;">${escaparHTML(nombreVis)}</h3>
      ${enfoque ? `<p class="muted">${escaparHTML(enfoque)}</p>` : ''}
    </div>
    <div id="sheet-preview-ej-list" class="sheet-rutina-ej-list">
      ${renderFilas(marcasInicial)}
    </div>
    <button type="button" class="btn" id="sheet-preview-start">
      ${soloLectura ? 'Ver Rutina' : `▶ Empezar ${escaparHTML(nombreVis)}`}
    </button>
  `;

  openSheet(html, (content) => {
    content.querySelector('#sheet-preview-start')?.addEventListener('click', () => {
      closeSheet();
      cargarEntrenoDelDia(Number(r.dia_semana));
    });
  });

  if (ultimasMarcasCache.targetId !== targetId || !ultimasMarcasCache.mapa) {
    const mapa = await obtenerUltimasMarcasRutinas(targetId);
    const cont = document.getElementById('sheet-preview-ej-list');
    if (cont) cont.innerHTML = renderFilas(mapa);
  }
}

function abrirMoverDiaSheet(rutinaId) {
  if (AppState.esModoLectura()) return;
  const r = rutinasCache.find(x => String(x.id) === String(rutinaId));
  if (!r) return;

  const targetId = AppState.obtenerTargetId();
  const nombreVis = obtenerNombreVisibleRutina(r, targetId);
  const diaActual = obtenerDiaEfectivo(r, obtenerMovimientosSemana(targetId));

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Cambiar día de "${escaparHTML(nombreVis)}"</h3>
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

function sincronizarCamposDraft(content) {
  if (!draftEdicion || !content) return;
  const nEl = content.querySelector('#draft-rut-nombre');
  const dEl = content.querySelector('#draft-rut-desc');
  const dayEl = content.querySelector('#draft-rut-day');
  if (nEl) draftEdicion.nombre = nEl.value;
  if (dEl) draftEdicion.descripcion = dEl.value;
  if (dayEl) draftEdicion.dia_semana = Number(dayEl.value) || draftEdicion.dia_semana;
}

function renderizarDraftEditorSheet({ reemplazarActual = false } = {}) {
  if (!draftEdicion) return;
  const catalogo = obtenerEjerciciosCache();

  const listaHtml = draftEdicion.ejercicios.length
    ? draftEdicion.ejercicios.map((item, idx) => `
        <div class="sheet-rutina-ej-item draft-ex-row">
          <div class="sheet-rutina-ej-left">
            <strong>${idx + 1}. ${escaparHTML(item.nombre)}</strong>
            <span class="muted">${escaparHTML(item.grupo_muscular || 'General')}</span>
          </div>
          <div class="draft-ex-controls">
            <button type="button" class="draft-ctrl-btn" data-draft-up="${idx}" ${idx === 0 ? 'disabled' : ''} title="Subir" aria-label="Subir ejercicio">↑</button>
            <button type="button" class="draft-ctrl-btn" data-draft-down="${idx}" ${idx === draftEdicion.ejercicios.length - 1 ? 'disabled' : ''} title="Bajar" aria-label="Bajar ejercicio">↓</button>
            <button type="button" class="draft-ctrl-btn" data-draft-dec="${idx}" title="Menos series" aria-label="Menos series">-</button>
            <span class="draft-sets-val">${item.series_objetivo}×</span>
            <button type="button" class="draft-ctrl-btn" data-draft-inc="${idx}" title="Más series" aria-label="Más series">+</button>
            <button type="button" class="draft-ctrl-btn draft-ctrl-del" data-draft-del="${idx}" title="Quitar" aria-label="Quitar ejercicio">✕</button>
          </div>
        </div>
      `).join('')
    : '<p class="muted" style="text-align: center; padding: 14px 0;">Añade ejercicios abajo para esta rutina.</p>';

  const opcionesEj = catalogo.length
    ? catalogo.map(ej => `<option value="${escaparHTML(ej.id)}">${escaparHTML(ej.nombre)} (${escaparHTML(ej.grupo_muscular)})</option>`).join('')
    : '<option value="">Crea ejercicios primero en Ejercicios</option>';

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Editar Rutina</h3>
    <div class="gt-sheet-form">
      <div class="gt-field">
        <label class="muted" for="draft-rut-nombre">Nombre</label>
        <input id="draft-rut-nombre" type="text" maxlength="60" value="${escaparHTML(draftEdicion.nombre)}" placeholder="Ej. Torso A" />
      </div>

      <div class="pf-grid-2">
        <div class="gt-field">
          <label class="muted" for="draft-rut-desc">Enfoque</label>
          <input id="draft-rut-desc" type="text" maxlength="40" value="${escaparHTML(draftEdicion.descripcion)}" placeholder="Ej. Fuerza" />
        </div>
        <div class="gt-field">
          <label class="muted" for="draft-rut-day">Día</label>
          <select id="draft-rut-day">
            ${DIAS_ORDEN.map(d => `<option value="${d}"${Number(draftEdicion.dia_semana) === d ? ' selected' : ''}>${DIAS_NOMBRES[d]}</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="gt-field">
        <span class="muted gt-field-label">Ejercicios (${draftEdicion.ejercicios.length})</span>
        <div class="sheet-rutina-ej-list draft-ej-scroll">${listaHtml}</div>
      </div>

      <div class="sheet-edit-add-row draft-add-row">
        <select id="draft-ex-picker">${opcionesEj}</select>
        <button type="button" class="btn btn-sm" id="draft-add-ex" ${!catalogo.length ? 'disabled' : ''}>+ Añadir</button>
      </div>

      <div class="draft-footer-actions">
        <button type="button" class="btn btn-danger draft-btn-eliminar" id="draft-eliminar">Eliminar</button>
        <button type="button" class="btn" id="draft-guardar">Guardar Rutina</button>
      </div>
    </div>
  `;

  const mountHandler = (content) => {
    content.querySelectorAll('[data-draft-up]').forEach(btn => {
      btn.addEventListener('click', () => {
        sincronizarCamposDraft(content);
        const i = Number(btn.dataset.draftUp);
        if (i > 0) {
          const tmp = draftEdicion.ejercicios[i - 1];
          draftEdicion.ejercicios[i - 1] = draftEdicion.ejercicios[i];
          draftEdicion.ejercicios[i] = tmp;
          renderizarDraftEditorSheet({ reemplazarActual: true });
        }
      });
    });

    content.querySelectorAll('[data-draft-down]').forEach(btn => {
      btn.addEventListener('click', () => {
        sincronizarCamposDraft(content);
        const i = Number(btn.dataset.draftDown);
        if (i < draftEdicion.ejercicios.length - 1) {
          const tmp = draftEdicion.ejercicios[i + 1];
          draftEdicion.ejercicios[i + 1] = draftEdicion.ejercicios[i];
          draftEdicion.ejercicios[i] = tmp;
          renderizarDraftEditorSheet({ reemplazarActual: true });
        }
      });
    });

    content.querySelectorAll('[data-draft-dec]').forEach(btn => {
      btn.addEventListener('click', () => {
        sincronizarCamposDraft(content);
        const item = draftEdicion.ejercicios[Number(btn.dataset.draftDec)];
        if (item && item.series_objetivo > 1) {
          item.series_objetivo--;
          renderizarDraftEditorSheet({ reemplazarActual: true });
        }
      });
    });

    content.querySelectorAll('[data-draft-inc]').forEach(btn => {
      btn.addEventListener('click', () => {
        sincronizarCamposDraft(content);
        const item = draftEdicion.ejercicios[Number(btn.dataset.draftInc)];
        if (item && item.series_objetivo < 10) {
          item.series_objetivo++;
          renderizarDraftEditorSheet({ reemplazarActual: true });
        }
      });
    });

    content.querySelectorAll('[data-draft-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        sincronizarCamposDraft(content);
        const i = Number(btn.dataset.draftDel);
        draftEdicion.ejercicios.splice(i, 1);
        renderizarDraftEditorSheet({ reemplazarActual: true });
      });
    });

    content.querySelector('#draft-add-ex')?.addEventListener('click', () => {
      sincronizarCamposDraft(content);
      const ejId = content.querySelector('#draft-ex-picker')?.value;
      const ej = catalogo.find(item => String(item.id) === String(ejId));
      if (!ej) return;
      draftEdicion.ejercicios.push({
        asignacion_id: null,
        ejercicio_id: Number(ej.id),
        nombre: ej.nombre,
        grupo_muscular: ej.grupo_muscular || 'General',
        series_objetivo: 3
      });
      renderizarDraftEditorSheet({ reemplazarActual: true });
    });

    content.querySelector('#draft-eliminar')?.addEventListener('click', () => {
      confirmarEliminarRutinaSheet(draftEdicion.id);
    });

    content.querySelector('#draft-guardar')?.addEventListener('click', async () => {
      await guardarDraftRutina(content);
    });
  };

  if (reemplazarActual) {
    const content = document.getElementById('gt-sheet-content');
    if (content) {
      content.innerHTML = html;
      mountHandler(content);
      return;
    }
  }
  openSheet(html, mountHandler);
}

async function guardarDraftRutina(content) {
  if (!draftEdicion) return;
  sincronizarCamposDraft(content);

  const nombre = String(draftEdicion.nombre || '').trim();
  if (!nombre) {
    mostrarToast('Escribe un nombre para la rutina.', 'error');
    return;
  }

  const btnGuardar = content.querySelector('#draft-guardar');
  if (btnGuardar) {
    btnGuardar.disabled = true;
    btnGuardar.textContent = 'Guardando...';
  }

  try {
    const targetId = AppState.obtenerTargetId();
    const originales = draftEdicion.ejerciciosOriginales;
    const actuales = draftEdicion.ejercicios;

    const cambioEjercicios = originales.length !== actuales.length || originales.some((orig, idx) => {
      const act = actuales[idx];
      return !act || Number(orig.ejercicio_id) !== Number(act.ejercicio_id) || Number(orig.series_objetivo) !== Number(act.series_objetivo);
    });

    if (cambioEjercicios) {
      for (const orig of originales) {
        if (orig.asignacion_id) {
          await peticionAPI('rutinas.php', 'POST', {
            accion: 'quitar_ejercicio',
            asignacion_id: orig.asignacion_id
          });
        }
      }
      for (const item of actuales) {
        await peticionAPI('rutinas.php', 'POST', {
          accion: 'asignar_ejercicio',
          rutina_id: draftEdicion.id,
          ejercicio_id: item.ejercicio_id,
          series_objetivo: item.series_objetivo
        });
      }
    }

    const nombreAlias = nombre !== draftEdicion.nombreOriginal ? nombre : '';
    const descripcion = String(draftEdicion.descripcion || '').trim();
    guardarMetaRutina(targetId, draftEdicion.id, { nombreAlias, descripcion });

    moverRutinaADia(draftEdicion.id, draftEdicion.dia_semana, { silencioso: true });

    draftEdicion = null;
    closeSheet();
    mostrarToast(`Rutina "${nombre}" guardada`, 'success');
    await cargarRutinas();
  } catch (err) {
    mostrarToast(err.message, 'error');
    if (btnGuardar) {
      btnGuardar.disabled = false;
      btnGuardar.textContent = 'Guardar Rutina';
    }
  }
}

function abrirEditarRutinaSheet(rutinaId) {
  if (AppState.esModoLectura()) return;
  const r = rutinasCache.find(x => String(x.id) === String(rutinaId));
  if (!r) return;

  const targetId = AppState.obtenerTargetId();
  const diaEfectivo = obtenerDiaEfectivo(r, obtenerMovimientosSemana(targetId));

  draftEdicion = {
    id: r.id,
    nombreOriginal: r.nombre,
    nombre: obtenerNombreVisibleRutina(r, targetId),
    descripcion: obtenerDescripcionRutina(r, targetId),
    dia_semana: diaEfectivo,
    ejerciciosOriginales: (r.ejercicios || []).map(e => ({
      asignacion_id: e.asignacion_id,
      ejercicio_id: Number(e.ejercicio_id),
      series_objetivo: Number(e.series_objetivo) || 3
    })),
    ejercicios: (r.ejercicios || []).map(e => ({
      asignacion_id: e.asignacion_id || null,
      ejercicio_id: Number(e.ejercicio_id),
      nombre: e.nombre,
      grupo_muscular: e.grupo_muscular || 'General',
      series_objetivo: Number(e.series_objetivo) || 3
    }))
  };

  renderizarDraftEditorSheet({ reemplazarActual: false });
}

function confirmarEliminarRutinaSheet(rutinaId) {
  if (AppState.esModoLectura()) return;
  const r = rutinasCache.find(x => String(x.id) === String(rutinaId));
  if (!r) return;

  const targetId = AppState.obtenerTargetId();
  const nombreVis = obtenerNombreVisibleRutina(r, targetId);

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">¿Eliminar "${escaparHTML(nombreVis)}"?</h3>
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
        const movimientos = obtenerMovimientosSemana(targetId);
        if (movimientos[String(r.id)]) {
          delete movimientos[String(r.id)];
          guardarMovimientosSemana(targetId, movimientos);
        }
        guardarMetaRutina(targetId, r.id, { nombreAlias: '', descripcion: '' });
        closeSheet();
        mostrarToast(`Rutina "${nombreVis}" eliminada`, 'info');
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
        const nombreVis = obtenerNombreVisibleRutina(r, targetId);
        return `
          <button type="button" class="modal-rutina-pick" data-sheet-pick-dia="${escaparHTML(r.dia_semana)}">
            <div>
              <strong class="modal-pick-nombre">${escaparHTML(nombreVis)}</strong>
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
  const nombreVis = obtenerNombreVisibleRutina(r, targetId);
  const enfoque = obtenerDescripcionRutina(r, targetId);

  const html = `
    <div class="sheet-rutina-head">
      <span class="badge">${escaparHTML(DIAS_NOMBRES[diaEfectivo])}</span>
      <h3 id="gt-sheet-title" class="gt-sheet-title" style="margin-top: 8px; margin-bottom: 2px;">${escaparHTML(nombreVis)}</h3>
      <p class="muted">${enfoque ? `${escaparHTML(enfoque)} • ` : ''}${(r.ejercicios || []).length} ejercicios</p>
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
          <span><strong>Editar rutina</strong></span>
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

function moverRutinaADia(rutinaId, nuevoDia, { silencioso = false } = {}) {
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
  renderizarSemanaFlexible();
  renderizarListaRutinas();
  if (!silencioso) {
    mostrarToast(`${obtenerNombreVisibleRutina(r, targetId)} movida al ${DIAS_NOMBRES[diaNum]}`, 'success');
  }
}

function restaurarHorarioBase() {
  if (AppState.esModoLectura()) return;
  const targetId = AppState.obtenerTargetId();
  localStorage.removeItem(claveSemanaFlexible(targetId));
  renderizarSemanaFlexible();
  renderizarListaRutinas();
  mostrarToast('Horario base restaurado', 'info');
}

function pintarSkeletonsEntrenar() {
  const tira = document.getElementById('tira-semana');
  if (tira) {
    tira.innerHTML = Array.from({ length: 7 }, () => `
      <div class="gt-skel-day" aria-hidden="true">
        <span class="gt-skel gt-skel-day-lbl"></span>
        <span class="gt-skel gt-skel-ring"></span>
      </div>
    `).join('');
  }

  const cardDia = document.getElementById('dia-seleccionado-detalle');
  const subEl = document.getElementById('dia-seleccionado-sub');
  const tituloEl = document.getElementById('titulo-entreno-hoy');
  const descEl = document.getElementById('subtitulo-entreno-hoy');
  const btnOpciones = document.getElementById('btn-dia-opciones');

  if (cardDia) {
    cardDia.classList.remove('is-done', 'is-planned', 'is-rest', 'rutina-accent-blue', 'rutina-accent-indigo', 'rutina-accent-emerald', 'rutina-accent-amber', 'rutina-accent-violet');
  }
  if (subEl) subEl.innerHTML = '<span class="gt-skel gt-skel-sub"></span>';
  if (tituloEl) tituloEl.innerHTML = '<span class="gt-skel gt-skel-title"></span>';
  if (descEl) descEl.innerHTML = '<span class="gt-skel gt-skel-desc"></span>';
  if (btnOpciones) btnOpciones.classList.add('hidden');

  const contenedor = document.getElementById('lista-rutinas');
  if (contenedor) {
    contenedor.innerHTML = Array.from({ length: 4 }, () => `
      <div class="gt-skel-card" aria-hidden="true">
        <div class="gt-skel-card-top"><span class="gt-skel gt-skel-badge"></span></div>
        <span class="gt-skel gt-skel-title-sm"></span>
        <div class="gt-skel-card-foot">
          <span class="gt-skel gt-skel-meta"></span>
          <span class="gt-skel gt-skel-circle"></span>
        </div>
      </div>
    `).join('');
  }
}

export function hidratarRutinasDesdeCache(targetIdOverride = null) {
  const targetId = targetIdOverride ?? AppState.obtenerTargetId();
  if (!targetId) return false;
  const cache = leerCacheRutinas(targetId);
  sincronizarBotonNuevaRutina(AppState.esModoLectura());

  if (cache) {
    rutinasCache = cache.rutinas;
    rutinasHechasSemana = cache.hechasSemana;
    tieneSesionesHistorial = cache.tieneSesiones;
    renderizarSemanaFlexible();
    renderizarListaRutinas();
    return true;
  }

  document.getElementById('onboarding-quickstart-wrap')?.remove();
  pintarSkeletonsEntrenar();
  return false;
}

export function marcarDiaEntrenadoInstantaneo(rutinaNombre, diaBase = null) {
  const targetId = AppState.obtenerTargetId();
  if (!targetId || !rutinasCache.length) return;

  tieneSesionesHistorial = true;
  const normObjetivo = String(rutinaNombre || '').trim().toLowerCase();
  const encontrada = rutinasCache.find(r => {
    const nVis = obtenerNombreVisibleRutina(r, targetId).toLowerCase();
    const nOrig = String(r.nombre || '').trim().toLowerCase();
    return (normObjetivo && (nVis === normObjetivo || nOrig === normObjetivo))
      || (diaBase !== null && diaBase !== undefined && Number(r.dia_semana) === Number(diaBase));
  });

  if (encontrada) {
    rutinasHechasSemana[String(encontrada.id)] = true;
  }
  guardarCacheRutinas(targetId, rutinasCache, rutinasHechasSemana, tieneSesionesHistorial);
  renderizarSemanaFlexible();
  renderizarListaRutinas();
}

export async function cargarRutinas() {
  const targetId = AppState.obtenerTargetId();
  const soloLectura = AppState.esModoLectura();
  const contenedor = document.getElementById('lista-rutinas');

  const habiaCache = hidratarRutinasDesdeCache(targetId);

  try {
    const rutinas = await peticionAPI(`rutinas.php?usuario_id=${targetId}`);
    rutinasCache = Array.isArray(rutinas) ? rutinas : [];

    sincronizarBotonNuevaRutina(soloLectura);
    await cargarRutinasHechasSemana(targetId, rutinasCache);
    guardarCacheRutinas(targetId, rutinasCache, rutinasHechasSemana, tieneSesionesHistorial);
    renderizarSemanaFlexible();
    renderizarListaRutinas();
  } catch (err) {
    sincronizarBotonNuevaRutina(soloLectura);
    if (habiaCache) return;

    rutinasCache = [];
    rutinasHechasSemana = {};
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

  document.getElementById('btn-dia-opciones')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (btn.dataset.accionDia === 'opciones' && btn.dataset.rutinaId) {
      abrirOpcionesRutinaSheet(btn.dataset.rutinaId);
    } else {
      abrirElegirRutinaSheet();
    }
  });

  document.getElementById('btn-toggle-nueva-rutina')?.addEventListener('click', abrirCrearRutinaSheet);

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

  window.addEventListener('gym:entreno-guardado', (e) => {
    ultimasMarcasCache = { targetId: null, mapa: null };
    if (e?.detail?.rutinaNombre || e?.detail?.diaBase) {
      marcarDiaEntrenadoInstantaneo(e.detail.rutinaNombre, e.detail.diaBase);
    }
    cargarRutinas();
  });

  window.addEventListener('gym:entreno-cancelado', () => {
    renderizarSemanaFlexible();
  });
}
