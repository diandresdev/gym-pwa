import { peticionAPI, invalidarCacheCSV } from '../core/api.js';
import { AppState } from '../core/state.js';
import { Storage } from '../core/storage.js';
import { abrirEnlaceVideo } from '../core/utils.js';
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
  abrirSheetAnadirEjercicio,
  abrirSheetOpcionesEjercicioEntreno,
  abrirSheetConfirmarTerminar,
  abrirSheetCelebracionEntreno
} from './entreno-ui.js';
import { openSheet, closeSheet, mostrarToast } from '../main.js';

const LIMITE_90_MIN_MS = 90 * 60 * 1000;
let estadoEntrenoVivo = null;
let intervaloTranscurrido = null;
let sesionMinimizada = false;
let sincronizandoColaPromesa = null;

function generarSesionIdCliente() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ses_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `ses_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function esErrorConectividad(err) {
  if (!navigator.onLine) return true;
  if (err?.esErrorRed || err?.name === 'AbortError') return true;
  if (err?.status >= 500) return false;
  return /tiempo de espera|failed to fetch|networkerror|load failed/i.test(String(err?.message || ''));
}

export function actualizarIndicadorColaOffline() {
  const banners = [
    document.getElementById('banner-cola-offline-entreno'),
    document.getElementById('banner-cola-offline-hist')
  ].filter(Boolean);
  if (!banners.length) return;

  const uid = AppState.usuario?.id;
  const soloLectura = AppState.esModoLectura();
  const pendientes = (uid && !soloLectura) ? Storage.obtenerColaOffline(uid).length : 0;
  const enSync = Boolean(sincronizandoColaPromesa);

  banners.forEach(banner => {
    banner.classList.toggle('hidden', pendientes === 0);
    const txtEl = banner.querySelector('[data-sync-pending-text]');
    const btnEl = banner.querySelector('[data-sync-cola-btn]');
    if (txtEl && pendientes > 0) {
      txtEl.textContent = `⏳ ${pendientes} ${pendientes === 1 ? 'sesión pendiente' : 'sesiones pendientes'} de sincronizar`;
    }
    if (btnEl) {
      btnEl.disabled = enSync;
      btnEl.textContent = enSync ? 'Sincronizando…' : 'Sincronizar ahora';
    }
  });
}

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
  const overlay = document.getElementById('active-workout-overlay');
  const barraMinimizada = document.getElementById('barra-entreno-minimizada');
  const awBottomBar = document.getElementById('aw-bottom-bar');
  const btnAbrirDescanso = document.getElementById('btn-abrir-descanso');
  const btnFinalizar = document.getElementById('btn-finalizar-entreno');
  const navInferior = document.getElementById('nav-inferior');
  const appVisible = !document.getElementById('app-view')?.classList.contains('hidden');
  const soloLectura = AppState.esModoLectura();

  const expandido = enCurso && !sesionMinimizada;
  const minimizado = enCurso && sesionMinimizada;

  if (overlay) overlay.classList.toggle('hidden', !expandido);
  if (barraMinimizada) barraMinimizada.classList.toggle('hidden', !minimizado);
  if (awBottomBar) awBottomBar.classList.toggle('hidden', !expandido || soloLectura);
  if (navInferior && appVisible) navInferior.classList.toggle('hidden', expandido);

  if (btnAbrirDescanso) btnAbrirDescanso.classList.toggle('hidden', !expandido || soloLectura);
  if (btnFinalizar) btnFinalizar.classList.toggle('hidden', !expandido || soloLectura);
}

function minimizarEntreno() {
  if (!estadoEntrenoVivo) return;
  if (AppState.esModoLectura()) {
    estadoEntrenoVivo = null;
    sesionMinimizada = false;
    detenerRelojEntreno();
    document.getElementById('contenedor-series-vivo').innerHTML = '';
    actualizarInterfazEstado(false);
    return;
  }
  sesionMinimizada = true;
  actualizarInterfazEstado(true);
}

function expandirEntreno() {
  if (!estadoEntrenoVivo) return;
  sesionMinimizada = false;
  actualizarInterfazEstado(true);
}

function renderizarSeriesEnVivo() {
  renderizarEntrenoUI(estadoEntrenoVivo, AppState.esModoLectura());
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

  if (AppState.esModoLectura()) {
    estadoEntrenoVivo = null;
    sesionMinimizada = false;
    detenerRelojEntreno();
    actualizarInterfazEstado(false);
    if (contenedor) contenedor.innerHTML = '';
    return;
  }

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
    actualizarInterfazEstado(true);
    iniciarRelojEntreno();
    renderizarSeriesEnVivo();
  } else {
    estadoEntrenoVivo = null;
    sesionMinimizada = false;
    detenerRelojEntreno();
    actualizarInterfazEstado(false);
  }
}

export function cancelarEntrenoActivo() {
  if (!estadoEntrenoVivo) return;

  openSheet(`
    <h3 id="gt-sheet-title" class="gt-sheet-title">¿Descartar entrenamiento?</h3>
    <p class="muted" style="margin-bottom: 16px;">Se perderán las series no guardadas de esta sesión.</p>
    <div class="gt-sheet-actions">
      <button type="button" class="btn btn-outline" id="discard-seguir">Seguir</button>
      <button type="button" class="btn btn-danger" id="discard-confirmar">Sí, descartar</button>
    </div>
  `, (content) => {
    content.querySelector('#discard-seguir')?.addEventListener('click', closeSheet);
    content.querySelector('#discard-confirmar')?.addEventListener('click', async () => {
      closeSheet();
      Storage.limpiarEntrenoTemporal(AppState.usuario.id);
      estadoEntrenoVivo = null;
      sesionMinimizada = false;
      detenerRelojEntreno();
      detenerCronometro();
      await liberarPantallaEncendida();

      document.getElementById('contenedor-series-vivo').innerHTML = '';
      actualizarInterfazEstado(false);
      mostrarToast('Entrenamiento descartado', 'info');
      window.dispatchEvent(new CustomEvent('gym:entreno-cancelado'));
    });
  });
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
      mostrarToast('Esta rutina no tiene ejercicios asignados todavía.', 'info');
      actualizarInterfazEstado(false);
      return;
    }

    const tituloFijo = document.getElementById('titulo-rutina-activa');
    const tituloMin = document.getElementById('min-entreno-nombre');
    if (tituloFijo) tituloFijo.textContent = datos.rutina.nombre;
    if (tituloMin) tituloMin.textContent = datos.rutina.nombre;

    const ahoraMs = Date.now();
    estadoEntrenoVivo = {
      sesionId: generarSesionIdCliente(),
      rutinaNombre: datos.rutina.nombre,
      diaBase: diaElegido,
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
            completada: false
          });
        }

        return {
          ejercicio_id: ej.ejercicio_id,
          nombre: ej.nombre,
          grupo_muscular: ej.grupo_muscular,
          video_url: ej.video_url || null,
          nota: ej.nota_tecnica || '',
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
    mostrarToast(err.message, 'error');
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
    completada: false
  }));

  estadoEntrenoVivo.ejercicios.push({
    ejercicio_id: ej.id,
    nombre: ej.nombre,
    grupo_muscular: ej.grupo_muscular || 'General',
    video_url: ej.video_url || null,
    nota: ej.nota_tecnica || '',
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

function calcularResumenEntrenoVivo() {
  if (!estadoEntrenoVivo) return null;

  let hechas = 0;
  let pendientes = 0;
  let volumenKg = 0;
  const seriesParaEnviar = [];
  const porEjercicio = [];
  const notas = {};

  estadoEntrenoVivo.ejercicios.forEach(ej => {
    let ejMaxPeso = -1;
    let ejMax1RM = -1;
    const notaEj = String(ej.nota || '').trim().slice(0, 500);

    ej.series.forEach(s => {
      if (s.completada && esSerieValida(s)) {
        hechas++;
        const peso = Number(s.peso);
        const reps = Number(s.repeticiones);
        volumenKg += peso * reps;

        const rirFinal = s.rir !== '' && s.rir !== undefined && s.rir !== null
          ? Number(s.rir)
          : (Number(s.rir_anterior) || 0);

        seriesParaEnviar.push({
          ejercicio_id: ej.ejercicio_id,
          numero_serie: s.numero_serie,
          peso,
          repeticiones: reps,
          rir: Math.max(0, Math.min(10, rirFinal))
        });

        const e1rm = peso * (1 + reps / 30);
        if (peso > ejMaxPeso) ejMaxPeso = peso;
        if (e1rm > ejMax1RM) ejMax1RM = e1rm;
      } else {
        pendientes++;
      }
    });

    if (ejMaxPeso >= 0) {
      if (notaEj) {
        notas[String(ej.ejercicio_id)] = notaEj;
      }
      porEjercicio.push({
        nombre: ej.nombre,
        maxPeso: ejMaxPeso,
        max1RM: ejMax1RM
      });
    }
  });

  const duracionMs = estadoEntrenoVivo.inicioMs
    ? Math.max(0, Date.now() - estadoEntrenoVivo.inicioMs)
    : 0;

  return {
    rutinaNombre: estadoEntrenoVivo.rutinaNombre || 'Entrenamiento',
    diaBase: estadoEntrenoVivo.diaBase ?? null,
    duracionMs,
    duracionSeg: Math.round(duracionMs / 1000),
    duracionTexto: formatearDuracion(duracionMs),
    hechas,
    pendientes,
    volumenKg,
    seriesParaEnviar,
    notas,
    porEjercicio
  };
}

async function detectarNuevosPRs(porEjercicio) {
  if (!porEjercicio.length) return [];
  try {
    const targetId = AppState.obtenerTargetId();
    const filasCsv = await peticionAPI(`progreso.php?accion=csv&usuario_id=${targetId}`);
    if (!Array.isArray(filasCsv) || !filasCsv.length) return [];

    const prevMap = {};
    filasCsv.forEach(row => {
      const clave = String(row.ejercicio || '').trim().toLowerCase();
      if (!clave) return;
      const peso = Number(row.peso) || 0;
      const reps = Number(row.repeticiones) || 0;
      const e1rm = peso * (1 + reps / 30);
      if (!prevMap[clave]) {
        prevMap[clave] = { maxPeso: peso, max1RM: e1rm };
      } else {
        if (peso > prevMap[clave].maxPeso) prevMap[clave].maxPeso = peso;
        if (e1rm > prevMap[clave].max1RM) prevMap[clave].max1RM = e1rm;
      }
    });

    const prs = [];
    const vistos = new Set();
    porEjercicio.forEach(ej => {
      const clave = String(ej.nombre || '').trim().toLowerCase();
      if (!clave || vistos.has(clave)) return;
      const prev = prevMap[clave];
      if (!prev || (prev.maxPeso <= 0 && prev.max1RM <= 0)) return;
      if (ej.maxPeso > prev.maxPeso || ej.max1RM > prev.max1RM + 0.05) {
        vistos.add(clave);
        prs.push({ nombre: ej.nombre, peso: ej.maxPeso });
      }
    });
    return prs;
  } catch {
    return [];
  }
}

async function finalizarLimpiezaEntrenoActivo() {
  if (AppState.usuario?.id) {
    Storage.limpiarEntrenoTemporal(AppState.usuario.id);
  }
  estadoEntrenoVivo = null;
  sesionMinimizada = false;
  detenerRelojEntreno();
  detenerCronometro();
  await liberarPantallaEncendida();

  const cont = document.getElementById('contenedor-series-vivo');
  if (cont) cont.innerHTML = '';
  actualizarInterfazEstado(false);
  closeSheet();
}

export async function sincronizarColaOffline({ silencioso = true } = {}) {
  if (sincronizandoColaPromesa) {
    return sincronizandoColaPromesa;
  }

  const usuarioId = AppState.usuario?.id;
  if (!AppState.token || !usuarioId) {
    actualizarIndicadorColaOffline();
    return { sincronizadas: 0, pendientes: 0 };
  }

  const colaInicial = Storage.obtenerColaOffline(usuarioId);
  if (!colaInicial.length) {
    actualizarIndicadorColaOffline();
    return { sincronizadas: 0, pendientes: 0 };
  }

  if (!navigator.onLine) {
    actualizarIndicadorColaOffline();
    if (!silencioso) {
      mostrarToast('Aún sin conexión. Se subirá automáticamente al volver la señal.', 'info');
    }
    return { sincronizadas: 0, pendientes: colaInicial.length };
  }

  sincronizandoColaPromesa = (async () => {
    let sincronizadas = 0;
    let huboRechazo4xx = false;

    for (const item of colaInicial) {
      try {
        await peticionAPI('entreno.php', 'POST', {
          sesion_id: item.sesion_id,
          rutina_nombre: item.rutina_nombre,
          duracion_sec: item.duracion_sec,
          series: item.series,
          notas: item.notas || undefined
        });
        Storage.eliminarSesionDeCola(item.sesion_id);
        sincronizadas++;
      } catch (err) {
        if (err?.status === 401) {
          break;
        }
        if (err?.status >= 400 && err?.status < 500) {
          Storage.eliminarSesionDeCola(item.sesion_id);
          huboRechazo4xx = true;
          mostrarToast(err.message || 'Una sesión pendiente no pasó validación y se descartó de la cola.', 'error');
          continue;
        }
        if (!silencioso) {
          mostrarToast(err.message || 'No se pudo completar la sincronización ahora.', 'info');
        }
        break;
      }
    }

    return { sincronizadas, huboRechazo4xx };
  })();

  actualizarIndicadorColaOffline();

  let resultado = { sincronizadas: 0, huboRechazo4xx: false };
  try {
    resultado = await sincronizandoColaPromesa;
  } finally {
    sincronizandoColaPromesa = null;
    actualizarIndicadorColaOffline();
  }

  if (resultado.sincronizadas > 0) {
    invalidarCacheCSV(usuarioId);
    mostrarToast(
      `${resultado.sincronizadas} ${resultado.sincronizadas === 1 ? 'sesión sincronizada' : 'sesiones sincronizadas'}`,
      'success'
    );
    window.dispatchEvent(new CustomEvent('gym:entreno-guardado', { detail: { desdeColaOffline: true } }));
    window.dispatchEvent(new CustomEvent('gym:cola-sincronizada'));
  } else if (!silencioso && !resultado.huboRechazo4xx && Storage.obtenerColaOffline(usuarioId).length === 0) {
    mostrarToast('Todo sincronizado', 'success');
  }

  return {
    sincronizadas: resultado.sincronizadas,
    pendientes: Storage.obtenerColaOffline(usuarioId).length
  };
}

async function ejecutarGuardadoEntreno(btnGuardar = null) {
  if (!estadoEntrenoVivo) return;

  const resumen = calcularResumenEntrenoVivo();
  if (!resumen || !resumen.seriesParaEnviar.length) {
    mostrarToast('Completa peso, reps y marca al menos una serie con ✓.', 'error');
    return;
  }

  if (!estadoEntrenoVivo.sesionId) {
    estadoEntrenoVivo.sesionId = generarSesionIdCliente();
    guardarRespaldoLocal();
  }

  const sesionId = estadoEntrenoVivo.sesionId;
  const payload = {
    sesion_id: sesionId,
    rutina_nombre: resumen.rutinaNombre,
    duracion_sec: resumen.duracionSeg,
    series: resumen.seriesParaEnviar,
    notas: Object.keys(resumen.notas || {}).length ? resumen.notas : undefined
  };

  const guardarEnColaOffline = async () => {
    Storage.encolarSesionOffline({
      ...payload,
      usuario_id: AppState.usuario.id,
      dia_base: resumen.diaBase ?? null
    });
    await finalizarLimpiezaEntrenoActivo();
    actualizarIndicadorColaOffline();
    window.dispatchEvent(new CustomEvent('gym:entreno-guardado', {
      detail: {
        rutinaNombre: resumen.rutinaNombre,
        diaBase: resumen.diaBase,
        offline: true
      }
    }));
    mostrarToast('Sin conexión: sesión guardada en el teléfono. Se subirá sola al volver la señal.', 'info');
  };

  if (btnGuardar) {
    btnGuardar.disabled = true;
    btnGuardar.textContent = 'Guardando…';
  }

  if (!navigator.onLine) {
    await guardarEnColaOffline();
    return;
  }

  try {
    const prs = await detectarNuevosPRs(resumen.porEjercicio);

    await peticionAPI('entreno.php', 'POST', payload);

    await finalizarLimpiezaEntrenoActivo();
    actualizarIndicadorColaOffline();

    window.dispatchEvent(new CustomEvent('gym:entreno-guardado', {
      detail: {
        rutinaNombre: resumen.rutinaNombre,
        diaBase: resumen.diaBase
      }
    }));

    abrirSheetCelebracionEntreno({
      rutinaNombre: resumen.rutinaNombre,
      seriesHechas: resumen.seriesParaEnviar.length,
      duracionTexto: resumen.duracionTexto,
      volumenKg: resumen.volumenKg,
      prs
    });
  } catch (err) {
    if (esErrorConectividad(err)) {
      await guardarEnColaOffline();
      return;
    }

    if (btnGuardar) {
      btnGuardar.disabled = false;
      btnGuardar.textContent = 'Guardar entrenamiento';
    }
    mostrarToast(`${err.message} — Tus series siguen a salvo en el teléfono.`, 'error');
  }
}

function finalizarYGuardarEntreno() {
  if (!estadoEntrenoVivo) return;
  const resumen = calcularResumenEntrenoVivo();
  if (!resumen) return;

  abrirSheetConfirmarTerminar({
    rutinaNombre: resumen.rutinaNombre,
    duracionTexto: resumen.duracionTexto,
    hechas: resumen.hechas,
    pendientes: resumen.pendientes,
    volumenKg: resumen.volumenKg,
    onGuardar: (btn) => ejecutarGuardadoEntreno(btn),
    onDescartar: () => cancelarEntrenoActivo()
  });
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

    const btnVideo = e.target.closest('[data-aw-video-url]');
    if (btnVideo) {
      abrirEnlaceVideo(btnVideo.dataset.awVideoUrl);
      return;
    }

    if (soloLectura) return;

    const btnOptEx = e.target.closest('[data-aw-ex-options]');
    if (btnOptEx) {
      const ejIdx = Number(btnOptEx.dataset.awExOptions);
      const ejercicio = estadoEntrenoVivo.ejercicios[ejIdx];
      if (!ejercicio) return;
      abrirSheetOpcionesEjercicioEntreno({
        ejercicio,
        puedeQuitar: estadoEntrenoVivo.ejercicios.length > 1,
        onGuardarNota: async (nota) => {
          ejercicio.nota = nota;
          guardarRespaldoLocal();
          renderizarSeriesEnVivo();
          if (navigator.onLine && ejercicio.ejercicio_id) {
            try {
              await peticionAPI('ejercicios.php', 'POST', {
                accion: 'guardar_nota',
                id: ejercicio.ejercicio_id,
                nota_tecnica: nota
              });
            } catch (_) {}
          }
          mostrarToast(nota ? 'Nota guardada' : 'Nota eliminada', 'info');
        },
        onQuitar: () => {
          estadoEntrenoVivo.ejercicios.splice(ejIdx, 1);
          if (estadoEntrenoVivo.currentExIdx >= estadoEntrenoVivo.ejercicios.length) {
            estadoEntrenoVivo.currentExIdx = Math.max(0, estadoEntrenoVivo.ejercicios.length - 1);
          }
          estadoEntrenoVivo.openRirPicker = null;
          guardarRespaldoLocal();
          renderizarSeriesEnVivo();
          mostrarToast('Ejercicio quitado de la sesión', 'info');
        }
      });
      return;
    }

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

      ejercicio.series.push({
        numero_serie: ejercicio.series.length + 1,
        peso: '',
        repeticiones: '',
        rir: '',
        rir_anterior: ultima ? (ultima.rir !== '' ? ultima.rir : (ultima.rir_anterior || '1')) : '1',
        peso_anterior: pesoAnt,
        reps_anterior: repsAnt,
        completada: false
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

  document.getElementById('btn-iniciar-entreno')?.addEventListener('click', () => cargarEntrenoDelDia());
  document.getElementById('btn-finalizar-entreno')?.addEventListener('click', finalizarYGuardarEntreno);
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
}
