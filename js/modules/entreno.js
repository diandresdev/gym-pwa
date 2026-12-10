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

function actualizarInterfazEstado(enCurso) {
  const tarjetaInicio = document.getElementById('tarjeta-inicio-entreno');
  const cabeceraFija = document.getElementById('cabecera-entreno-fija');
  const barraMinimizada = document.getElementById('barra-entreno-minimizada');
  const contenedorSeries = document.getElementById('contenedor-series-vivo');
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

function actualizarBarraProgreso() {
  if (!estadoEntrenoVivo || !estadoEntrenoVivo.ejercicios) return;
  let total = 0;
  let hechas = 0;
  estadoEntrenoVivo.ejercicios.forEach(ej => {
    ej.series.forEach(s => {
      total++;
      if (s.completada) hechas++;
    });
  });

  const porcentaje = total > 0 ? Math.round((hechas / total) * 100) : 0;
  const barra = document.getElementById('barra-progreso-series');
  const texto = document.getElementById('texto-progreso-series');
  if (barra) barra.style.width = `${porcentaje}%`;
  if (texto) texto.textContent = `${hechas} de ${total} series (${porcentaje}%)`;
}

export async function verificarEntrenoPendiente() {
  const contenedor = document.getElementById('contenedor-series-vivo');
  const btnGuardar = document.getElementById('btn-guardar-sesion');
  const btnIniciar = document.getElementById('btn-iniciar-entreno');

  if (AppState.esModoLectura()) {
    sesionMinimizada = false;
    detenerRelojEntreno();
    btnIniciar.textContent = 'Ver Rutina del Día';
    btnGuardar.classList.add('hidden');
    actualizarInterfazEstado(false);
    contenedor.innerHTML = '';
    return;
  }

  btnIniciar.textContent = '⚡ Empezar Entrenamiento';
  const respaldo = Storage.obtenerEntrenoTemporal(AppState.usuario.id);

  if (respaldo && respaldo.ejercicios && respaldo.ejercicios.length) {
    if (!respaldo.inicioMs) {
      respaldo.inicioMs = Date.now();
    }
    if (!respaldo.sesionId) {
      respaldo.sesionId = `ses_${respaldo.inicioMs}_${Math.random().toString(36).slice(2, 8)}`;
    }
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
      ejercicios: datos.ejercicios.map(ej => {
        const totalSeries = Number(ej.series_objetivo) || 3;
        const seriesArr = [];

        for (let i = 1; i <= totalSeries; i++) {
          const ant = (ej.marca_anterior || []).find(m => Number(m.numero_serie) === i) || null;
          seriesArr.push({
            numero_serie: i,
            peso: '',
            repeticiones: '',
            rir: ant ? ant.rir : 1,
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
          descanso_segundos: Number(ej.descanso_segundos) || 120,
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

function renderizarSeriesEnVivo() {
  const contenedor = document.getElementById('contenedor-series-vivo');
  const btnGuardar = document.getElementById('btn-guardar-sesion');
  const soloLectura = AppState.esModoLectura();

  if (!estadoEntrenoVivo || !estadoEntrenoVivo.ejercicios.length) {
    contenedor.innerHTML = '';
    btnGuardar.classList.add('hidden');
    return;
  }

  actualizarBarraProgreso();

  contenedor.innerHTML = estadoEntrenoVivo.ejercicios.map((ej, ejIdx) => `
    <div class="card">
      <div class="entreno-ej-header">
        <h3>${escaparHTML(ej.nombre)}</h3>
        <span class="badge">${escaparHTML(ej.grupo_muscular)}</span>
      </div>

      <div class="serie-row serie-table-head muted">
        <span>Serie</span>
        <span>KG</span>
        <span>Reps</span>
        <span>✓</span>
      </div>

      ${ej.series.map((s, sIdx) => {
        const tieneMarcaPrevia = String(s.peso_anterior ?? '') !== '' && String(s.reps_anterior ?? '') !== '';
        return `
          <div class="serie-item ${s.completada ? 'serie-completada' : ''}">
            <div class="serie-row">
              <strong>#${escaparHTML(s.numero_serie)}</strong>
              <input type="number" step="0.5" enterkeyhint="next" placeholder="${escaparHTML(s.peso_anterior || 'kg')}" value="${escaparHTML(s.peso)}" 
                data-ej="${ejIdx}" data-serie="${sIdx}" data-campo="peso" ${soloLectura ? 'disabled' : ''} />
              <input type="number" enterkeyhint="done" placeholder="${escaparHTML(s.reps_anterior || 'reps')}" value="${escaparHTML(s.repeticiones)}" 
                data-ej="${ejIdx}" data-serie="${sIdx}" data-campo="repeticiones" ${soloLectura ? 'disabled' : ''} />
              <button type="button" class="btn ${s.completada ? 'btn-check-done' : 'btn-outline'}" 
                data-check-ej="${ejIdx}" data-check-serie="${sIdx}" ${soloLectura ? 'disabled' : ''}>
                ✓
              </button>
            </div>
            ${tieneMarcaPrevia && !soloLectura ? `
              <button type="button" class="serie-anterior-btn" data-copiar-ej="${ejIdx}" data-copiar-serie="${sIdx}" title="Tocar para copiar valores anteriores">
                Anterior: <strong>${escaparHTML(s.texto_anterior)}</strong>
              </button>
            ` : `
              <p class="muted serie-anterior">
                Anterior: <strong>${escaparHTML(s.texto_anterior)}</strong>
              </p>
            `}
          </div>
        `;
      }).join('')}

      ${!soloLectura ? `
        <button type="button" class="btn btn-outline btn-add-serie" data-add-serie="${ejIdx}">
          + Añadir serie
        </button>
      ` : ''}
    </div>
  `).join('');

  btnGuardar.classList.toggle('hidden', soloLectura || sesionMinimizada);

  contenedor.querySelectorAll('input[data-campo]').forEach(input => {
    input.addEventListener('input', () => {
      const { ej, serie, campo } = input.dataset;
      const serieObj = estadoEntrenoVivo.ejercicios[ej].series[serie];
      serieObj[campo] = input.value;
      input.classList.remove('input-error');

      // Si borra un valor requerido de una serie marcada, se desmarca para no guardar vacíos
      if (serieObj.completada && !esSerieValida(serieObj)) {
        serieObj.completada = false;
        const serieItem = input.closest('.serie-item');
        const btnCheck = serieItem?.querySelector('button[data-check-ej]');
        if (serieItem) serieItem.classList.remove('serie-completada');
        if (btnCheck) {
          btnCheck.classList.remove('btn-check-done');
          btnCheck.classList.add('btn-outline');
        }
        actualizarBarraProgreso();
      }

      guardarRespaldoLocal();
    });

    // Al pulsar Enter/Siguiente en el teclado móvil, avanza de KG a REPS y luego al check
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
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
  });

  contenedor.querySelectorAll('button[data-copiar-ej]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ejIdx = Number(btn.dataset.copiarEj);
      const sIdx = Number(btn.dataset.copiarSerie);
      const serieObj = estadoEntrenoVivo.ejercicios[ejIdx]?.series[sIdx];
      if (!serieObj) return;

      serieObj.peso = serieObj.peso_anterior ?? '';
      serieObj.repeticiones = serieObj.reps_anterior ?? '';

      const serieItem = btn.closest('.serie-item');
      const inputPeso = serieItem?.querySelector('input[data-campo="peso"]');
      const inputReps = serieItem?.querySelector('input[data-campo="repeticiones"]');
      if (inputPeso) {
        inputPeso.value = serieObj.peso;
        inputPeso.classList.remove('input-error');
      }
      if (inputReps) {
        inputReps.value = serieObj.repeticiones;
        inputReps.classList.remove('input-error');
      }

      guardarRespaldoLocal();
    });
  });

  contenedor.querySelectorAll('button[data-add-serie]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ejIdx = Number(btn.dataset.addSerie);
      const ejercicio = estadoEntrenoVivo.ejercicios[ejIdx];
      if (!ejercicio) return;

      const ultima = ejercicio.series[ejercicio.series.length - 1] || null;
      const pesoAnt = ultima ? (String(ultima.peso || ultima.peso_anterior || '')) : '';
      const repsAnt = ultima ? (String(ultima.repeticiones || ultima.reps_anterior || '')) : '';
      const tieneRef = pesoAnt !== '' && repsAnt !== '';

      ejercicio.series.push({
        numero_serie: ejercicio.series.length + 1,
        peso: '',
        repeticiones: '',
        rir: ultima ? ultima.rir : 1,
        peso_anterior: pesoAnt,
        reps_anterior: repsAnt,
        completada: false,
        texto_anterior: tieneRef ? `${pesoAnt}kg × ${repsAnt}` : 'Sin marca previa'
      });

      guardarRespaldoLocal();
      renderizarSeriesEnVivo();
    });
  });

  contenedor.querySelectorAll('button[data-check-ej]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ejIdx = Number(btn.dataset.checkEj);
      const sIdx = Number(btn.dataset.checkSerie);
      const serieObj = estadoEntrenoVivo.ejercicios[ejIdx].series[sIdx];
      const serieItem = btn.closest('.serie-item');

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
      }

      serieObj.completada = !serieObj.completada;
      guardarRespaldoLocal();

      // Actualizar solo la fila y la barra evita re-renderizar todo y conserva la animación
      if (serieItem) serieItem.classList.toggle('serie-completada', serieObj.completada);
      btn.classList.toggle('btn-check-done', serieObj.completada);
      btn.classList.toggle('btn-outline', !serieObj.completada);
      actualizarBarraProgreso();

      if (serieObj.completada) {
        if ('vibrate' in navigator) {
          navigator.vibrate(40);
        }
        const { descansoDefaultSec } = obtenerPreferenciasTimer();
        iniciarCronometro(descansoDefaultSec);
      }
    });
  });
}

async function finalizarYGuardarEntreno() {
  if (!estadoEntrenoVivo) return;

  const seriesParaEnviar = [];
  estadoEntrenoVivo.ejercicios.forEach(ej => {
    ej.series.forEach(s => {
      if (s.completada && esSerieValida(s)) {
        seriesParaEnviar.push({
          ejercicio_id: ej.ejercicio_id,
          numero_serie: s.numero_serie,
          peso: Number(s.peso),
          repeticiones: Number(s.repeticiones),
          rir: Number(s.rir) || 0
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

export function initEntreno() {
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