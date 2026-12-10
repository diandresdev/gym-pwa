import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { Storage } from '../core/storage.js';
import { escaparHTML } from '../core/utils.js';
import {
  iniciarCronometro,
  detenerCronometro,
  estaCronometroActivo,
  expandirCronometro,
  activarPantallaEncendida,
  liberarPantallaEncendida,
  obtenerPreferenciasTimer
} from './timer.js';
import { obtenerEjerciciosCache } from './ejercicios.js';
import {
  renderizarEntrenoUI,
  actualizarMetricasEntrenoUI,
  abrirSheetAnadirEjercicio
} from './entreno-ui.js';
import { mostrarToast } from '../main.js';

const LIMITE_90_MIN_MS = 90 * 60 * 1000;
let estadoEntrenoVivo = null;
let intervaloTranscurrido = null;
let sesionMinimizada = false;

export function hayEntrenoActivo() {
  return Boolean(estadoEntrenoVivo && !AppState.esModoLectura());
}

function esNumeroNoNegativo(valor) {
  const txt = String(valor ?? '').trim();
  return txt !== '' && !Number.isNaN(Number(txt)) && Number(txt) >= 0;
}

function esRepeticionValida(valor) {
  const txt = String(valor ?? '').trim();
  return txt !== '' && !Number.isNaN(Number(txt)) && Number(txt) > 0;
}

function esSerieValida(serie) {
  return esNumeroNoNegativo(serie.peso) && esRepeticionValida(serie.repeticiones);
}

function formatearDuracion(ms) {
  const totalSeg = Math.max(0, Math.floor(ms / 1000));
  const horas = Math.floor(totalSeg / 3600);
  const mins = Math.floor((totalSeg % 3600) / 60);
  const segs = totalSeg % 60;
  if (horas > 0) {
    return `${horas}:${String(mins).padStart(2, '0')}:${String(segs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(segs).padStart(2, '0')}`;
}

function actualizarTiempoTranscurrido() {
  if (!estadoEntrenoVivo?.inicioMs) return;
  const transcurridoMs = Date.now() - estadoEntrenoVivo.inicioMs;
  const texto = formatearDuracion(transcurridoMs);

  const el = document.getElementById('tiempo-transcurrido');
  const minEl = document.getElementById('min-entreno-tiempo');
  const aviso90 = document.getElementById('aviso-90min');

  if (el) el.textContent = texto;
  if (minEl) minEl.textContent = texto;
  if (aviso90) aviso90.classList.toggle('hidden', transcurridoMs < LIMITE_90_MIN_MS);
}

function iniciarRelojEntreno() {
  detenerRelojEntreno();
  actualizarTiempoTranscurrido();
  intervaloTranscurrido = setInterval(actualizarTiempoTranscurrido, 1000);
}

function detenerRelojEntreno() {
  if (intervaloTranscurrido) {
    clearInterval(intervaloTranscurrido);
    intervaloTranscurrido = null;
  }
  const el = document.getElementById('tiempo-transcurrido');
  const minEl = document.getElementById('min-entreno-tiempo');
  const aviso90 = document.getElementById('aviso-90min');

  if (el) el.textContent = '00:00';
  if (minEl) minEl.textContent = '00:00';
  if (aviso90) aviso90.classList.add('hidden');
}

function obtenerDiaSemanaISO(diaBaseOverride = null) {
  if ((typeof diaBaseOverride === 'number' || typeof diaBaseOverride === 'string') && /^[1-7]$/.test(String(diaBaseOverride))) {
    return Number(diaBaseOverride);
  }
  const btnIniciar = document.getElementById('btn-iniciar-entreno');
  const diaBoton = btnIniciar?.dataset?.diaBase;
  if (diaBoton && /^[1-7]$/.test(diaBoton)) {
    return Number(diaBoton);
  }
  const selectDia = document.getElementById('select-dia-entreno');
  if (selectDia && selectDia.value !== 'auto') {
    return Number(selectDia.value);
  }
  const dia = new Date().getDay();
  return dia === 0 ? 7 : dia;
}

function guardarRespaldoLocal() {
  if (!AppState.esModoLectura() && estadoEntrenoVivo) {
    Storage.guardarEntrenoTemporal(AppState.usuario.id, estadoEntrenoVivo);
  }
}

function asegurarCamposEstadoUI(estado) {
  if (!estado) return;
  if (estado.viewMode !== 'focus' && estado.viewMode !== 'list') {
    estado.viewMode = 'focus';
  }
  if (typeof estado.currentExIdx !== 'number') estado.currentExIdx = 0;
  if (!estado.activeSet || typeof estado.activeSet !== 'object') {
    estado.activeSet = { exIdx: estado.currentExIdx, setIdx: 0 };
  }
  if (!estado.collapsedCompleted || typeof estado.collapsedCompleted !== 'object') {
    estado.collapsedCompleted = {};
  }
  if (estado.openRirPicker === undefined) {
    estado.openRirPicker = null;
  }
}

function actualizarInterfazEstado(enCurso) {
  const tarjetaInicio = document.getElementById('tarjeta-inicio-entreno');
  const cabeceraFija = document.getElementById('cabecera-entreno-fija');
  const barraMinimizada = document.getElementById('barra-entreno-minimizada');
  const contenedorSeries = document.getElementById('contenedor-series-vivo');
  const awBottomBar = document.getElementById('aw-bottom-bar');
  const secRutinas = document.getElementById('sec-rutinas');
  const btnAbrirDescanso = document.getElementById('btn-abrir-descanso');
  const btnFinalizarCabecera = document.getElementById('btn-finalizar-cabecera');
  const btnCancelar = document.getElementById('btn-cancelar-entreno');
  const btnGuardar = document.getElementById('btn-guardar-sesion');
  const btnCancelarAbajo = document.getElementById('btn-cancelar-entreno-abajo');
  const badgeEstado = document.getElementById('badge-estado-entreno');
  const soloLectura = AppState.esModoLectura();

  const expandido = enCurso && !sesionMinimizada;
  const minimizado = enCurso && sesionMinimizada;

  if (tarjetaInicio) tarjetaInicio.classList.toggle('hidden', enCurso);
  if (cabeceraFija) cabeceraFija.classList.toggle('hidden', !expandido);
  if (barraMinimizada) barraMinimizada.classList.toggle('hidden', !minimizado);
  if (contenedorSeries) contenedorSeries.classList.toggle('hidden', minimizado);
  if (awBottomBar) awBottomBar.classList.toggle('hidden', !expandido || soloLectura);
  if (secRutinas) secRutinas.classList.toggle('hidden', expandido);

  if (btnAbrirDescanso) btnAbrirDescanso.classList.toggle('hidden', !expandido || soloLectura);
  if (btnFinalizarCabecera) btnFinalizarCabecera.classList.toggle('hidden', !expandido || soloLectura);
  if (btnCancelar) btnCancelar.classList.toggle('hidden', !expandido || soloLectura);
  if (btnGuardar) btnGuardar.classList.toggle('hidden', !expandido || soloLectura);
  if (btnCancelarAbajo) btnCancelarAbajo.classList.toggle('hidden', !expandido || soloLectura);

  if (badgeEstado) {
    badgeEstado.textContent = enCurso ? '🔥 Entrenamiento en curso' : 'Tu Semana (Flexible)';
  }
}

function minimizarEntreno() {
  if (!estadoEntrenoVivo) return;
  sesionMinimizada = true;
  actualizarInterfazEstado(true);
}

function expandirEntreno() {
  if (!estadoEntrenoVivo) return;
  sesionMinimizada = false;
  document.querySelector('.nav-item[data-sec="entrenar"]')?.click();
  actualizarInterfazEstado(true);
}

function renderizarSeriesEnVivo() {
  renderizarEntrenoUI(estadoEntrenoVivo, AppState.esModoLectura(), sesionMinimizada);
}

function enfocarSiguienteSeriePendiente(ejIdx, desdeSetIdx) {
  const ej = estadoEntrenoVivo?.ejercicios?.[ejIdx];
  if (!ej) return;
  const siguiente = ej.series.findIndex((s, i) => i > desdeSetIdx && !s.completada);
  if (siguiente >= 0) {
    estadoEntrenoVivo.activeSet = { exIdx: ejIdx, setIdx: siguiente };
    return;
  }
  const primeroPend = ej.series.findIndex(s => !s.completada);
  if (primeroPend >= 0) {
    estadoEntrenoVivo.activeSet = { exIdx: ejIdx, setIdx: primeroPend };
  }
}

export async function verificarEntrenoPendiente() {
  const contenedor = document.getElementById('contenedor-series-vivo');
  const btnGuardar = document.getElementById('btn-guardar-sesion');
  const btnIniciar = document.getElementById('btn-iniciar-entreno');

  if (AppState.esModoLectura()) {
    sesionMinimizada = false;
    detenerRelojEntreno();
    if (btnIniciar) btnIniciar.textContent = 'Ver Rutina del Día';
    if (btnGuardar) btnGuardar.classList.add('hidden');
    actualizarInterfazEstado(false);
    if (contenedor) contenedor.innerHTML = '';
    return;
  }

  if (btnIniciar) btnIniciar.textContent = '⚡ Empezar Entrenamiento';
  const respaldo = Storage.obtenerEntrenoTemporal(AppState.usuario.id);

  if (respaldo && respaldo.ejercicios && respaldo.ejercicios.length) {
    if (!respaldo.inicioMs) respaldo.inicioMs = Date.now();
    if (!respaldo.sesionId) {
      respaldo.sesionId = `ses_${respaldo.inicioMs}_${Math.random().toString(36).slice(2, 8)}`;
    }
    asegurarCamposEstadoUI(respaldo);
    estadoEntrenoVivo = respaldo;
    sesionMinimizada = false;
    const tituloFijo = document.getElementById('titulo-rutina-activa');
    const tituloMin = document.getElementById('min-entreno-nombre');
    if (tituloFijo) tituloFijo.textContent = respaldo.rutinaNombre;
    if (tituloMin) tituloMin.textContent = respaldo.rutinaNombre;
    document.getElementById('titulo-entreno-hoy').textContent = respaldo.rutinaNombre;
    document.getElementById('subtitulo-entreno-hoy').textContent = 'Sesión restaurada desde memoria local';
    actualizarInterfazEstado(true);
    iniciarRelojEntreno();
    renderizarSeriesEnVivo();
  } else {
    sesionMinimizada = false;
    detenerRelojEntreno();
    actualizarInterfazEstado(false);
  }
}

export async function cancelarEntrenoActivo() {
  if (!confirm('¿Salir del entrenamiento actual? Se descartarán las series no guardadas.')) return;

  Storage.limpiarEntrenoTemporal(AppState.usuario.id);
  estadoEntrenoVivo = null;
  sesionMinimizada = false;
  detenerRelojEntreno();
  detenerCronometro();
  await liberarPantallaEncendida();

  document.getElementById('titulo-entreno-hoy').textContent = 'Entrenamiento de Hoy';
  document.getElementById('subtitulo-entreno-hoy').textContent = 'Selecciona el día o inicia tu rutina programada';
  document.getElementById('contenedor-series-vivo').innerHTML = '';
  document.getElementById('btn-guardar-sesion').classList.add('hidden');
  actualizarInterfazEstado(false);
  window.dispatchEvent(new CustomEvent('gym:entreno-cancelado'));
}

export async function cargarEntrenoDelDia(diaBaseOverride = null) {
  const targetId = AppState.obtenerTargetId();
  const diaElegido = obtenerDiaSemanaISO(diaBaseOverride);

  try {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }

    const datos = await peticionAPI(`entreno.php?usuario_id=${targetId}&dia_semana=${diaElegido}`);

    if (!datos.rutina || !datos.ejercicios.length) {
      document.getElementById('titulo-entreno-hoy').textContent = 'Día sin ejercicios';
      document.getElementById('subtitulo-entreno-hoy').textContent = 'No hay ejercicios asignados a este día. Elige otro día arriba o asígnalos en Rutinas.';
      document.getElementById('contenedor-series-vivo').innerHTML = '';
      document.getElementById('btn-guardar-sesion').classList.add('hidden');
      actualizarInterfazEstado(false);
      return;
    }

    const tituloFijo = document.getElementById('titulo-rutina-activa');
    const tituloMin = document.getElementById('min-entreno-nombre');
    if (tituloFijo) tituloFijo.textContent = datos.rutina.nombre;
    if (tituloMin) tituloMin.textContent = datos.rutina.nombre;
    document.getElementById('titulo-entreno-hoy').textContent = datos.rutina.nombre;
    document.getElementById('subtitulo-entreno-hoy').textContent = 'Marca cada serie con (✓) para activar el descanso';

    const ahoraMs = Date.now();
    estadoEntrenoVivo = {
      sesionId: `ses_${ahoraMs}_${Math.random().toString(36).slice(2, 8)}`,
      rutinaNombre: datos.rutina.nombre,
      inicioMs: ahoraMs,
      viewMode: 'focus',
      currentExIdx: 0,
      activeSet: { exIdx: 0, setIdx: 0 },
      openRirPicker: null,
      collapsedCompleted: {},
      ejercicios: datos.ejercicios.map(ej => {
        const totalSeries = Number(ej.series_objetivo) || 3;
        const seriesArr = [];

        for (let i = 1; i <= totalSeries; i++) {
          const ant = (ej.marca_anterior || []).find(m => Number(m.numero_serie) === i) || null;
          seriesArr.push({
            numero_serie: i,
            peso: '',
            repeticiones: '',
            rir: '',
            rir_anterior: ant ? String(ant.rir) : '1',
            peso_anterior: ant ? String(ant.peso) : '',
            reps_anterior: ant ? String(ant.repeticiones) : '',
            completada: false,
            texto_anterior: ant ? `${ant.peso}kg × ${ant.repeticiones} (RIR ${ant.rir})` : 'Sin marca previa'
          });
        }

        return {
          ejercicio_id: ej.ejercicio_id,
          nombre: ej.nombre,
          grupo_muscular: ej.grupo_muscular,
          descanso_segundos: Number(ej.descanso_segundos) || 90,
          series: seriesArr
        };
      })
    };

    sesionMinimizada = false;
    await activarPantallaEncendida();
    guardarRespaldoLocal();
    actualizarInterfazEstado(true);
    iniciarRelojEntreno();
    renderizarSeriesEnVivo();
  } catch (err) {
    alert(err.message);
  }
}

function agregarEjercicioEnSesion(ej) {
  if (!estadoEntrenoVivo || AppState.esModoLectura()) return;

  const seriesArr = [1, 2, 3].map(i => ({
    numero_serie: i,
    peso: '',
    repeticiones: '',
    rir: '',
    rir_anterior: '1',
    peso_anterior: '',
    reps_anterior: '',
    completada: false,
    texto_anterior: 'Sin marca previa'
  }));

  estadoEntrenoVivo.ejercicios.push({
    ejercicio_id: ej.id,
    nombre: ej.nombre,
    grupo_muscular: ej.grupo_muscular || 'General',
    descanso_segundos: obtenerPreferenciasTimer().descansoDefaultSec,
    series: seriesArr
  });

  const nuevoIdx = estadoEntrenoVivo.ejercicios.length - 1;
  estadoEntrenoVivo.currentExIdx = nuevoIdx;
  estadoEntrenoVivo.activeSet = { exIdx: nuevoIdx, setIdx: 0 };
  estadoEntrenoVivo.openRirPicker = null;
  guardarRespaldoLocal();
  renderizarSeriesEnVivo();
  mostrarToast(`+ ${ej.nombre}`, 'success');
}

async function finalizarYGuardarEntreno() {
  if (!estadoEntrenoVivo) return;

  const seriesParaEnviar = [];
  estadoEntrenoVivo.ejercicios.forEach(ej => {
    ej.series.forEach(s => {
      if (s.completada && esSerieValida(s)) {
        const rirFinal = s.rir !== '' && s.rir !== undefined && s.rir !== null
          ? Number(s.rir)
          : (Number(s.rir_anterior) || 0);
        seriesParaEnviar.push({
          ejercicio_id: ej.ejercicio_id,
          numero_serie: s.numero_serie,
          peso: Number(s.peso),
          repeticiones: Number(s.repeticiones),
          rir: Math.max(0, Math.min(10, rirFinal))
        });
      }
    });
  });

  if (!seriesParaEnviar.length) {
    alert('Completa el peso, las repeticiones y marca al menos una serie con (✓) antes de guardar.');
    return;
  }

  try {
    const duracionSec = estadoEntrenoVivo.inicioMs
      ? Math.max(0, Math.round((Date.now() - estadoEntrenoVivo.inicioMs) / 1000))
      : null;
    const sesionId = estadoEntrenoVivo.sesionId
      || `ses_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const res = await peticionAPI('entreno.php', 'POST', {
      sesion_id: sesionId,
      rutina_nombre: estadoEntrenoVivo.rutinaNombre || 'Entrenamiento',
      duracion_sec: duracionSec,
      series: seriesParaEnviar
    });
    Storage.limpiarEntrenoTemporal(AppState.usuario.id);
    estadoEntrenoVivo = null;
    sesionMinimizada = false;
    detenerRelojEntreno();
    detenerCronometro();
    await liberarPantallaEncendida();

    document.getElementById('titulo-entreno-hoy').textContent = 'Entrenamiento de Hoy';
    document.getElementById('subtitulo-entreno-hoy').textContent = '¡Última sesión registrada con éxito!';
    document.getElementById('contenedor-series-vivo').innerHTML = `
      <div class="card">
        <h3>🎉 ¡Entrenamiento Completado!</h3>
        <p class="muted" style="margin-top: 6px;">${escaparHTML(res.mensaje)}</p>
      </div>
    `;
    document.getElementById('btn-guardar-sesion').classList.add('hidden');
    actualizarInterfazEstado(false);
    window.dispatchEvent(new CustomEvent('gym:entreno-guardado'));
  } catch (err) {
    alert(err.message + ' — Tus series siguen a salvo en la memoria del teléfono.');
  }
}

function manejarEventosContenedorVivo() {
  const contenedor = document.getElementById('contenedor-series-vivo');
  if (!contenedor) return;

  contenedor.addEventListener('input', (e) => {
    const input = e.target.closest('input[data-campo]');
    if (!input || !estadoEntrenoVivo) return;

    const { ej, serie, campo } = input.dataset;
    const serieObj = estadoEntrenoVivo.ejercicios[ej]?.series[serie];
    if (!serieObj) return;

    serieObj[campo] = input.value;
    input.classList.remove('input-error');
    estadoEntrenoVivo.activeSet = { exIdx: Number(ej), setIdx: Number(serie) };

    if (serieObj.completada && !esSerieValida(serieObj)) {
      serieObj.completada = false;
      const serieItem = input.closest('.serie-item');
      const btnCheck = serieItem?.querySelector('button[data-check-ej]');
      if (serieItem) serieItem.classList.remove('serie-completada');
      if (btnCheck) {
        btnCheck.classList.remove('btn-check-done');
        btnCheck.classList.add('btn-outline');
      }
      actualizarMetricasEntrenoUI(estadoEntrenoVivo);
    }

    guardarRespaldoLocal();
  });

  contenedor.addEventListener('keydown', (e) => {
    const input = e.target.closest('input[data-campo]');
    if (!input || e.key !== 'Enter') return;
    e.preventDefault();

    const fila = input.closest('.serie-row');
    if (!fila) return;

    if (input.dataset.campo === 'peso') {
      fila.querySelector('input[data-campo="repeticiones"]')?.focus();
    } else {
      input.blur();
      fila.querySelector('button[data-check-ej]')?.focus();
    }
  });

  contenedor.addEventListener('click', (e) => {
    if (!estadoEntrenoVivo) return;
    const soloLectura = AppState.esModoLectura();

    const btnCollapse = e.target.closest('[data-aw-toggle-collapse]');
    if (btnCollapse) {
      const idx = Number(btnCollapse.dataset.awToggleCollapse);
      estadoEntrenoVivo.collapsedCompleted[idx] = !estadoEntrenoVivo.collapsedCompleted[idx];
      guardarRespaldoLocal();
      renderizarSeriesEnVivo();
      return;
    }

    if (soloLectura) return;

    const btnFocusSet = e.target.closest('[data-aw-focus-set]');
    if (btnFocusSet) {
      const [ejIdx, sIdx] = btnFocusSet.dataset.awFocusSet.split('-').map(Number);
      estadoEntrenoVivo.activeSet = { exIdx: ejIdx, setIdx: sIdx };
      estadoEntrenoVivo.openRirPicker = null;
      renderizarSeriesEnVivo();
      return;
    }

    const btnToggleRir = e.target.closest('[data-toggle-rir]');
    if (btnToggleRir) {
      const key = btnToggleRir.dataset.toggleRir;
      estadoEntrenoVivo.openRirPicker = estadoEntrenoVivo.openRirPicker === key ? null : key;
      renderizarSeriesEnVivo();
      return;
    }

    const btnPickRir = e.target.closest('[data-pick-rir]');
    if (btnPickRir) {
      const [ejIdx, sIdx] = btnPickRir.dataset.pickRir.split('-').map(Number);
      const serieObj = estadoEntrenoVivo.ejercicios[ejIdx]?.series[sIdx];
      if (!serieObj) return;
      serieObj.rir = String(btnPickRir.dataset.rirVal);
      estadoEntrenoVivo.openRirPicker = null;
      guardarRespaldoLocal();
      renderizarSeriesEnVivo();
      return;
    }

    const btnTune = e.target.closest('[data-tune-campo]');
    if (btnTune) {
      const ejIdx = Number(btnTune.dataset.tuneEj);
      const sIdx = Number(btnTune.dataset.tuneSerie);
      const campo = btnTune.dataset.tuneCampo;
      const delta = Number(btnTune.dataset.tuneDelta);
      const serieObj = estadoEntrenoVivo.ejercicios[ejIdx]?.series[sIdx];
      if (!serieObj) return;

      if (campo === 'peso') {
        const base = serieObj.peso !== '' ? Number(serieObj.peso) : (Number(serieObj.peso_anterior) || 0);
        serieObj.peso = String(Math.max(0, Math.round((base + delta) * 10) / 10));
      } else {
        const base = serieObj.repeticiones !== '' ? Number(serieObj.repeticiones) : (Number(serieObj.reps_anterior) || 0);
        serieObj.repeticiones = String(Math.max(1, Math.round(base + delta)));
      }
      estadoEntrenoVivo.activeSet = { exIdx: ejIdx, setIdx: sIdx };
      guardarRespaldoLocal();
      renderizarSeriesEnVivo();
      return;
    }

    const btnCopyPrevSet = e.target.closest('[data-copiar-prev-set]');
    if (btnCopyPrevSet) {
      const [ejIdx, sIdx] = btnCopyPrevSet.dataset.copiarPrevSet.split('-').map(Number);
      const ej = estadoEntrenoVivo.ejercicios[ejIdx];
      const prev = ej?.series[sIdx - 1];
      const cur = ej?.series[sIdx];
      if (!prev || !cur) return;

      cur.peso = prev.peso !== '' ? prev.peso : (prev.peso_anterior || '');
      cur.repeticiones = prev.repeticiones !== '' ? prev.repeticiones : (prev.reps_anterior || '');
      if (prev.rir !== '') cur.rir = prev.rir;
      estadoEntrenoVivo.activeSet = { exIdx: ejIdx, setIdx: sIdx };
      guardarRespaldoLocal();
      renderizarSeriesEnVivo();
      return;
    }

    const btnCopiar = e.target.closest('button[data-copiar-ej]');
    if (btnCopiar) {
      const ejIdx = Number(btnCopiar.dataset.copiarEj);
      const sIdx = Number(btnCopiar.dataset.copiarSerie);
      const serieObj = estadoEntrenoVivo.ejercicios[ejIdx]?.series[sIdx];
      if (!serieObj) return;

      serieObj.peso = serieObj.peso_anterior ?? '';
      serieObj.repeticiones = serieObj.reps_anterior ?? '';
      estadoEntrenoVivo.activeSet = { exIdx: ejIdx, setIdx: sIdx };
      guardarRespaldoLocal();
      renderizarSeriesEnVivo();
      return;
    }

    const btnAddSerie = e.target.closest('button[data-add-serie]');
    if (btnAddSerie) {
      const ejIdx = Number(btnAddSerie.dataset.addSerie);
      const ejercicio = estadoEntrenoVivo.ejercicios[ejIdx];
      if (!ejercicio) return;

      const ultima = ejercicio.series[ejercicio.series.length - 1] || null;
      const pesoAnt = ultima ? String(ultima.peso || ultima.peso_anterior || '') : '';
      const repsAnt = ultima ? String(ultima.repeticiones || ultima.reps_anterior || '') : '';
      const tieneRef = pesoAnt !== '' && repsAnt !== '';

      ejercicio.series.push({
        numero_serie: ejercicio.series.length + 1,
        peso: '',
        repeticiones: '',
        rir: '',
        rir_anterior: ultima ? (ultima.rir !== '' ? ultima.rir : (ultima.rir_anterior || '1')) : '1',
        peso_anterior: pesoAnt,
        reps_anterior: repsAnt,
        completada: false,
        texto_anterior: tieneRef ? `${pesoAnt}kg × ${repsAnt}` : 'Sin marca previa'
      });

      estadoEntrenoVivo.activeSet = { exIdx: ejIdx, setIdx: ejercicio.series.length - 1 };
      guardarRespaldoLocal();
      renderizarSeriesEnVivo();
      return;
    }

    const btnDelSerie = e.target.closest('button[data-del-serie]');
    if (btnDelSerie) {
      const ejIdx = Number(btnDelSerie.dataset.delSerie);
      const ejercicio = estadoEntrenoVivo.ejercicios[ejIdx];
      if (!ejercicio || ejercicio.series.length <= 1) return;
      ejercicio.series.pop();
      estadoEntrenoVivo.openRirPicker = null;
      guardarRespaldoLocal();
      renderizarSeriesEnVivo();
      return;
    }

    const btnCheck = e.target.closest('button[data-check-ej]');
    if (btnCheck) {
      const ejIdx = Number(btnCheck.dataset.checkEj);
      const sIdx = Number(btnCheck.dataset.checkSerie);
      const serieObj = estadoEntrenoVivo.ejercicios[ejIdx]?.series[sIdx];
      const serieItem = btnCheck.closest('.serie-item');
      if (!serieObj) return;

      if (!serieObj.completada) {
        const pesoOk = esNumeroNoNegativo(serieObj.peso);
        const repsOk = esRepeticionValida(serieObj.repeticiones);

        if (!pesoOk || !repsOk) {
          const inputPeso = serieItem?.querySelector('input[data-campo="peso"]');
          const inputReps = serieItem?.querySelector('input[data-campo="repeticiones"]');
          if (inputPeso) inputPeso.classList.toggle('input-error', !pesoOk);
          if (inputReps) inputReps.classList.toggle('input-error', !repsOk);
          (!pesoOk ? inputPeso : inputReps)?.focus();
          return;
        }
        if (serieObj.rir === '' && serieObj.rir_anterior !== '') {
          serieObj.rir = String(serieObj.rir_anterior);
        }
      }

      serieObj.completada = !serieObj.completada;
      estadoEntrenoVivo.openRirPicker = null;
      if (serieObj.completada) {
        enfocarSiguienteSeriePendiente(ejIdx, sIdx);
      } else {
        estadoEntrenoVivo.activeSet = { exIdx: ejIdx, setIdx: sIdx };
      }

      guardarRespaldoLocal();
      renderizarSeriesEnVivo();

      if (serieObj.completada) {
        const animBtn = contenedor.querySelector(`button[data-check-ej="${ejIdx}"][data-check-serie="${sIdx}"]`);
        animBtn?.classList.add('btn-check-pop');
        if ('vibrate' in navigator) {
          navigator.vibrate(40);
        }
        const { descansoDefaultSec } = obtenerPreferenciasTimer();
        iniciarCronometro(descansoDefaultSec);
      }
    }
  });
}

function manejarNavegacionSesionActiva() {
  document.querySelectorAll('[data-aw-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!estadoEntrenoVivo) return;
      estadoEntrenoVivo.viewMode = btn.dataset.awMode === 'list' ? 'list' : 'focus';
      estadoEntrenoVivo.openRirPicker = null;
      guardarRespaldoLocal();
      renderizarSeriesEnVivo();
    });
  });

  document.getElementById('aw-exercise-stepper')?.addEventListener('click', (e) => {
    if (!estadoEntrenoVivo) return;
    const jump = e.target.closest('[data-aw-jump]');
    if (jump) {
      const idx = Number(jump.dataset.awJump);
      estadoEntrenoVivo.currentExIdx = idx;
      estadoEntrenoVivo.openRirPicker = null;
      const pend = estadoEntrenoVivo.ejercicios[idx]?.series.findIndex(s => !s.completada) ?? 0;
      estadoEntrenoVivo.activeSet = { exIdx: idx, setIdx: Math.max(0, pend) };
      guardarRespaldoLocal();
      renderizarSeriesEnVivo();
      if (estadoEntrenoVivo.viewMode === 'list') {
        document.getElementById(`aw-ex-card-${idx}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    if (e.target.closest('[data-aw-open-add]') && !AppState.esModoLectura()) {
      abrirSheetAnadirEjercicio({
        catalogo: obtenerEjerciciosCache(),
        onSeleccionar: agregarEjercicioEnSesion
      });
    }
  });

  document.getElementById('aw-bottom-bar')?.addEventListener('click', (e) => {
    if (!estadoEntrenoVivo || AppState.esModoLectura()) return;

    if (e.target.closest('[data-aw-prev]')) {
      if (estadoEntrenoVivo.currentExIdx > 0) {
        estadoEntrenoVivo.currentExIdx--;
        estadoEntrenoVivo.openRirPicker = null;
        guardarRespaldoLocal();
        renderizarSeriesEnVivo();
      }
      return;
    }
    if (e.target.closest('[data-aw-next]')) {
      if (estadoEntrenoVivo.currentExIdx < estadoEntrenoVivo.ejercicios.length - 1) {
        estadoEntrenoVivo.currentExIdx++;
        estadoEntrenoVivo.openRirPicker = null;
        guardarRespaldoLocal();
        renderizarSeriesEnVivo();
      }
      return;
    }
    if (e.target.closest('[data-aw-finish]')) {
      finalizarYGuardarEntreno();
      return;
    }
    if (e.target.closest('[data-aw-open-add]')) {
      abrirSheetAnadirEjercicio({
        catalogo: obtenerEjerciciosCache(),
        onSeleccionar: agregarEjercicioEnSesion
      });
      return;
    }
    if (e.target.closest('[data-aw-discard]')) {
      cancelarEntrenoActivo();
    }
  });
}

export function initEntreno() {
  manejarEventosContenedorVivo();
  manejarNavegacionSesionActiva();

  document.getElementById('btn-iniciar-entreno').addEventListener('click', () => cargarEntrenoDelDia());
  document.getElementById('select-dia-entreno')?.addEventListener('change', () => {
    const btnIniciar = document.getElementById('btn-iniciar-entreno');
    if (btnIniciar) btnIniciar.dataset.diaBase = '';
  });
  document.getElementById('btn-guardar-sesion').addEventListener('click', finalizarYGuardarEntreno);
  document.getElementById('btn-finalizar-cabecera')?.addEventListener('click', finalizarYGuardarEntreno);
  document.getElementById('btn-minimizar-entreno')?.addEventListener('click', minimizarEntreno);
  document.getElementById('barra-entreno-minimizada')?.addEventListener('click', expandirEntreno);
  document.getElementById('btn-abrir-descanso')?.addEventListener('click', () => {
    if (estaCronometroActivo()) {
      expandirCronometro();
    } else {
      const { descansoDefaultSec } = obtenerPreferenciasTimer();
      iniciarCronometro(descansoDefaultSec);
    }
  });
  document.getElementById('btn-cancelar-entreno')?.addEventListener('click', cancelarEntrenoActivo);
  document.getElementById('btn-cancelar-entreno-abajo')?.addEventListener('click', cancelarEntrenoActivo);
}
