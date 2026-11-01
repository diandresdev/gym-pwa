import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { Storage } from '../core/storage.js';
import { iniciarCronometro, detenerCronometro, activarPantallaEncendida, liberarPantallaEncendida } from './timer.js';

let estadoEntrenoVivo = null;

function obtenerDiaSemanaISO() {
  const dia = new Date().getDay();
  return dia === 0 ? 7 : dia;
}

function guardarRespaldoLocal() {
  if (!AppState.esModoLectura() && estadoEntrenoVivo) {
    Storage.guardarEntrenoTemporal(AppState.usuario.id, estadoEntrenoVivo);
  }
}

function actualizarBotonesCabecera(enCurso) {
  const btnIniciar = document.getElementById('btn-iniciar-entreno');
  const btnCancelar = document.getElementById('btn-cancelar-entreno');
  const soloLectura = AppState.esModoLectura();

  if (btnIniciar) btnIniciar.classList.toggle('hidden', enCurso);
  if (btnCancelar) btnCancelar.classList.toggle('hidden', !enCurso || soloLectura);
}

export async function verificarEntrenoPendiente() {
  const contenedor = document.getElementById('contenedor-series-vivo');
  const btnGuardar = document.getElementById('btn-guardar-sesion');
  const btnIniciar = document.getElementById('btn-iniciar-entreno');

  if (AppState.esModoLectura()) {
    btnIniciar.textContent = 'Ver Rutina de Hoy';
    btnIniciar.classList.remove('hidden');
    btnGuardar.classList.add('hidden');
    actualizarBotonesCabecera(false);
    contenedor.innerHTML = '';
    return;
  }

  btnIniciar.textContent = 'Empezar Entrenamiento';
  const respaldo = Storage.obtenerEntrenoTemporal(AppState.usuario.id);

  if (respaldo && respaldo.ejercicios && respaldo.ejercicios.length) {
    estadoEntrenoVivo = respaldo;
    document.getElementById('titulo-entreno-hoy').textContent = respaldo.rutinaNombre;
    document.getElementById('subtitulo-entreno-hoy').textContent = 'Sesión en curso restaurada';
    actualizarBotonesCabecera(true);
    renderizarSeriesEnVivo();
  } else {
    actualizarBotonesCabecera(false);
  }
}

export async function cancelarEntrenoActivo() {
  if (!confirm('¿Salir del entrenamiento actual? Se descartarán las series no guardadas.')) return;

  Storage.limpiarEntrenoTemporal(AppState.usuario.id);
  estadoEntrenoVivo = null;
  detenerCronometro();
  await liberarPantallaEncendida();

  document.getElementById('titulo-entreno-hoy').textContent = 'Entrenamiento de Hoy';
  document.getElementById('subtitulo-entreno-hoy').textContent = 'Inicia tu rutina programada para hoy';
  document.getElementById('contenedor-series-vivo').innerHTML = '';
  document.getElementById('btn-guardar-sesion').classList.add('hidden');
  actualizarBotonesCabecera(false);
}

export async function cargarEntrenoDelDia() {
  const targetId = AppState.obtenerTargetId();
  const diaHoy = obtenerDiaSemanaISO();

  try {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }

    const datos = await peticionAPI(`entreno.php?usuario_id=${targetId}&dia_semana=${diaHoy}`);

    if (!datos.rutina || !datos.ejercicios.length) {
      document.getElementById('titulo-entreno-hoy').textContent = 'Día de Descanso';
      document.getElementById('subtitulo-entreno-hoy').textContent = 'No tienes ejercicios programados para hoy en la pestaña Rutinas.';
      document.getElementById('contenedor-series-vivo').innerHTML = '';
      document.getElementById('btn-guardar-sesion').classList.add('hidden');
      actualizarBotonesCabecera(false);
      return;
    }

    document.getElementById('titulo-entreno-hoy').textContent = datos.rutina.nombre;
    document.getElementById('subtitulo-entreno-hoy').textContent = 'Completa cada serie para iniciar los 2 min de descanso';

    estadoEntrenoVivo = {
      rutinaNombre: datos.rutina.nombre,
      ejercicios: datos.ejercicios.map(ej => {
        const totalSeries = Number(ej.series_objetivo) || 3;
        const seriesArr = [];

        for (let i = 1; i <= totalSeries; i++) {
          const ant = (ej.marca_anterior || []).find(m => Number(m.numero_serie) === i) || null;
          seriesArr.push({
            numero_serie: i,
            peso: ant ? ant.peso : '',
            repeticiones: ant ? ant.repeticiones : '',
            rir: ant ? ant.rir : 1,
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

    await activarPantallaEncendida();
    guardarRespaldoLocal();
    actualizarBotonesCabecera(true);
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

  contenedor.innerHTML = estadoEntrenoVivo.ejercicios.map((ej, ejIdx) => `
    <div class="card">
      <div style="margin-bottom: 10px;">
        <span class="muted">${ej.grupo_muscular}</span>
        <h3>${ej.nombre}</h3>
      </div>

      <div class="serie-row muted" style="font-size: 0.75rem; font-weight: 600; text-align: center;">
        <span>Serie</span>
        <span>Peso (kg)</span>
        <span>Reps</span>
        <span>RIR</span>
        <span>Listo</span>
      </div>

      ${ej.series.map((s, sIdx) => `
        <div class="serie-item ${s.completada ? 'serie-completada' : ''}" style="margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--border);">
          <p class="muted" style="font-size: 0.75rem; margin-bottom: 4px;">
            Anterior: <strong>${s.texto_anterior}</strong>
          </p>
          <div class="serie-row">
            <strong style="text-align: center;">#${s.numero_serie}</strong>
            <input type="number" step="0.5" placeholder="kg" value="${s.peso}" 
              data-ej="${ejIdx}" data-serie="${sIdx}" data-campo="peso" ${soloLectura ? 'disabled' : ''} />
            <input type="number" placeholder="reps" value="${s.repeticiones}" 
              data-ej="${ejIdx}" data-serie="${sIdx}" data-campo="repeticiones" ${soloLectura ? 'disabled' : ''} />
            <input type="number" min="0" max="5" placeholder="RIR" value="${s.rir}" 
              data-ej="${ejIdx}" data-serie="${sIdx}" data-campo="rir" ${soloLectura ? 'disabled' : ''} />
            <button type="button" class="btn ${s.completada ? 'btn-check-done' : 'btn-outline'}" 
              style="padding: 9px 0;" data-check-ej="${ejIdx}" data-check-serie="${sIdx}" ${soloLectura ? 'disabled' : ''}>
              ✓
            </button>
          </div>
        </div>
      `).join('')}
    </div>
  `).join('');

  btnGuardar.classList.toggle('hidden', soloLectura);

  contenedor.querySelectorAll('input[data-campo]').forEach(input => {
    input.addEventListener('input', () => {
      const { ej, serie, campo } = input.dataset;
      estadoEntrenoVivo.ejercicios[ej].series[serie][campo] = input.value;
      guardarRespaldoLocal();
    });
  });

  contenedor.querySelectorAll('button[data-check-ej]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ejIdx = Number(btn.dataset.checkEj);
      const sIdx = Number(btn.dataset.checkSerie);
      const serieObj = estadoEntrenoVivo.ejercicios[ejIdx].series[sIdx];

      serieObj.completada = !serieObj.completada;
      guardarRespaldoLocal();
      renderizarSeriesEnVivo();

      if (serieObj.completada) {
        const segs = estadoEntrenoVivo.ejercicios[ejIdx].descanso_segundos || 120;
        iniciarCronometro(segs);
      }
    });
  });
}

async function finalizarYGuardarEntreno() {
  if (!estadoEntrenoVivo) return;

  const seriesParaEnviar = [];
  estadoEntrenoVivo.ejercicios.forEach(ej => {
    ej.series.forEach(s => {
      if (s.completada && Number(s.repeticiones) > 0) {
        seriesParaEnviar.push({
          ejercicio_id: ej.ejercicio_id,
          numero_serie: s.numero_serie,
          peso: Number(s.peso) || 0,
          repeticiones: Number(s.repeticiones),
          rir: Number(s.rir) || 0
        });
      }
    });
  });

  if (!seriesParaEnviar.length) {
    alert('Marca al menos una serie con el botón (✓) y pon las repeticiones antes de guardar.');
    return;
  }

  try {
    const res = await peticionAPI('entreno.php', 'POST', { series: seriesParaEnviar });
    Storage.limpiarEntrenoTemporal(AppState.usuario.id);
    estadoEntrenoVivo = null;
    detenerCronometro();
    await liberarPantallaEncendida();

    document.getElementById('titulo-entreno-hoy').textContent = 'Entrenamiento de Hoy';
    document.getElementById('subtitulo-entreno-hoy').textContent = 'Sesión guardada correctamente';
    document.getElementById('contenedor-series-vivo').innerHTML = `
      <div class="card">
        <h3>¡Entrenamiento Completado!</h3>
        <p class="muted" style="margin-top: 6px;">${res.mensaje}</p>
      </div>
    `;
    document.getElementById('btn-guardar-sesion').classList.add('hidden');
    actualizarBotonesCabecera(false);
  } catch (err) {
    alert(err.message + ' — Tus series siguen a salvo en la memoria del teléfono.');
  }
}

export function initEntreno() {
  document.getElementById('btn-iniciar-entreno').addEventListener('click', cargarEntrenoDelDia);
  document.getElementById('btn-guardar-sesion').addEventListener('click', finalizarYGuardarEntreno);
  document.getElementById('btn-cancelar-entreno')?.addEventListener('click', cancelarEntrenoActivo);
}