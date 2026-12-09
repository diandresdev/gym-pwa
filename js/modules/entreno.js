import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { Storage } from '../core/storage.js';
import { escaparHTML } from '../core/utils.js';
import { iniciarCronometro, detenerCronometro, activarPantallaEncendida, liberarPantallaEncendida } from './timer.js';

let estadoEntrenoVivo = null;

function obtenerDiaSemanaISO() {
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
  const btnIniciar = document.getElementById('btn-iniciar-entreno');
  const btnCancelar = document.getElementById('btn-cancelar-entreno');
  const btnCancelarAbajo = document.getElementById('btn-cancelar-entreno-abajo');
  const cajaSelectorDia = document.getElementById('caja-selector-dia-entreno');
  const wrapProgreso = document.getElementById('progreso-entreno-wrap');
  const badgeEstado = document.getElementById('badge-estado-entreno');
  const soloLectura = AppState.esModoLectura();

  if (btnIniciar) btnIniciar.classList.toggle('hidden', enCurso);
  if (cajaSelectorDia) cajaSelectorDia.classList.toggle('hidden', enCurso);
  if (wrapProgreso) wrapProgreso.classList.toggle('hidden', !enCurso);
  if (btnCancelar) btnCancelar.classList.toggle('hidden', !enCurso || soloLectura);
  if (btnCancelarAbajo) btnCancelarAbajo.classList.toggle('hidden', !enCurso || soloLectura);

  if (badgeEstado) {
    badgeEstado.textContent = enCurso ? '🔥 Entrenamiento en curso' : 'Listo para entrenar';
  }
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
    btnIniciar.textContent = 'Ver Rutina del Día';
    btnGuardar.classList.add('hidden');
    actualizarInterfazEstado(false);
    contenedor.innerHTML = '';
    return;
  }

  btnIniciar.textContent = '⚡ Empezar Entrenamiento';
  const respaldo = Storage.obtenerEntrenoTemporal(AppState.usuario.id);

  if (respaldo && respaldo.ejercicios && respaldo.ejercicios.length) {
    estadoEntrenoVivo = respaldo;
    document.getElementById('titulo-entreno-hoy').textContent = respaldo.rutinaNombre;
    document.getElementById('subtitulo-entreno-hoy').textContent = 'Sesión restaurada desde memoria local';
    actualizarInterfazEstado(true);
    renderizarSeriesEnVivo();
  } else {
    actualizarInterfazEstado(false);
  }
}

export async function cancelarEntrenoActivo() {
  if (!confirm('¿Salir del entrenamiento actual? Se descartarán las series no guardadas.')) return;

  Storage.limpiarEntrenoTemporal(AppState.usuario.id);
  estadoEntrenoVivo = null;
  detenerCronometro();
  await liberarPantallaEncendida();

  document.getElementById('titulo-entreno-hoy').textContent = 'Entrenamiento de Hoy';
  document.getElementById('subtitulo-entreno-hoy').textContent = 'Selecciona el día o inicia tu rutina programada';
  document.getElementById('contenedor-series-vivo').innerHTML = '';
  document.getElementById('btn-guardar-sesion').classList.add('hidden');
  actualizarInterfazEstado(false);
}

export async function cargarEntrenoDelDia() {
  const targetId = AppState.obtenerTargetId();
  const diaElegido = obtenerDiaSemanaISO();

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

    document.getElementById('titulo-entreno-hoy').textContent = datos.rutina.nombre;
    document.getElementById('subtitulo-entreno-hoy').textContent = 'Marca cada serie con (✓) para activar el descanso';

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
    actualizarInterfazEstado(true);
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
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
        <h3>${escaparHTML(ej.nombre)}</h3>
        <span class="badge">${escaparHTML(ej.grupo_muscular)}</span>
      </div>

      <div class="serie-row muted" style="font-size: 0.74rem; font-weight: 600; text-align: center;">
        <span>Serie</span>
        <span>Peso (kg)</span>
        <span>Reps</span>
        <span>RIR</span>
        <span>Listo</span>
      </div>

      ${ej.series.map((s, sIdx) => `
        <div class="serie-item ${s.completada ? 'serie-completada' : ''}">
          <p class="muted" style="font-size: 0.74rem; margin-bottom: 4px;">
            Anterior: <strong>${escaparHTML(s.texto_anterior)}</strong>
          </p>
          <div class="serie-row">
            <strong style="text-align: center;">#${escaparHTML(s.numero_serie)}</strong>
            <input type="number" step="0.5" enterkeyhint="next" placeholder="kg" value="${escaparHTML(s.peso)}" 
              data-ej="${ejIdx}" data-serie="${sIdx}" data-campo="peso" ${soloLectura ? 'disabled' : ''} />
            <input type="number" enterkeyhint="next" placeholder="reps" value="${escaparHTML(s.repeticiones)}" 
              data-ej="${ejIdx}" data-serie="${sIdx}" data-campo="repeticiones" ${soloLectura ? 'disabled' : ''} />
            <input type="number" min="0" max="5" enterkeyhint="done" placeholder="RIR" value="${escaparHTML(s.rir)}" 
              data-ej="${ejIdx}" data-serie="${sIdx}" data-campo="rir" ${soloLectura ? 'disabled' : ''} />
            <button type="button" class="btn ${s.completada ? 'btn-check-done' : 'btn-outline'}" 
              style="padding: 10px 0;" data-check-ej="${ejIdx}" data-check-serie="${sIdx}" ${soloLectura ? 'disabled' : ''}>
              ✓
            </button>
          </div>
        </div>
      `).join('')}
    </div>
  `).join('');

  btnGuardar.classList.toggle('hidden', soloLectura);

  const siguienteCampo = { peso: 'repeticiones', repeticiones: 'rir' };

  contenedor.querySelectorAll('input[data-campo]').forEach(input => {
    input.addEventListener('input', () => {
      const { ej, serie, campo } = input.dataset;
      estadoEntrenoVivo.ejercicios[ej].series[serie][campo] = input.value;
      guardarRespaldoLocal();
    });

    // Al pulsar Enter/Siguiente en el teclado móvil, avanza al siguiente campo o al check
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();

      const fila = input.closest('.serie-row');
      if (!fila) return;

      const campoDestino = siguienteCampo[input.dataset.campo];
      if (campoDestino) {
        fila.querySelector(`input[data-campo="${campoDestino}"]`)?.focus();
      } else {
        input.blur();
        fila.querySelector('button[data-check-ej]')?.focus();
      }
    });
  });

  contenedor.querySelectorAll('button[data-check-ej]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ejIdx = Number(btn.dataset.checkEj);
      const sIdx = Number(btn.dataset.checkSerie);
      const serieObj = estadoEntrenoVivo.ejercicios[ejIdx].series[sIdx];

      serieObj.completada = !serieObj.completada;
      guardarRespaldoLocal();

      // Actualizar solo la fila y la barra evita re-renderizar todo y conserva la animación
      const serieItem = btn.closest('.serie-item');
      if (serieItem) serieItem.classList.toggle('serie-completada', serieObj.completada);
      btn.classList.toggle('btn-check-done', serieObj.completada);
      btn.classList.toggle('btn-outline', !serieObj.completada);
      actualizarBarraProgreso();

      if (serieObj.completada) {
        if ('vibrate' in navigator) {
          navigator.vibrate(40);
        }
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
    document.getElementById('subtitulo-entreno-hoy').textContent = '¡Última sesión registrada con éxito!';
    document.getElementById('contenedor-series-vivo').innerHTML = `
      <div class="card">
        <h3>🎉 ¡Entrenamiento Completado!</h3>
        <p class="muted" style="margin-top: 6px;">${escaparHTML(res.mensaje)}</p>
      </div>
    `;
    document.getElementById('btn-guardar-sesion').classList.add('hidden');
    actualizarInterfazEstado(false);
  } catch (err) {
    alert(err.message + ' — Tus series siguen a salvo en la memoria del teléfono.');
  }
}

export function initEntreno() {
  document.getElementById('btn-iniciar-entreno').addEventListener('click', cargarEntrenoDelDia);
  document.getElementById('btn-guardar-sesion').addEventListener('click', finalizarYGuardarEntreno);
  document.getElementById('btn-cancelar-entreno')?.addEventListener('click', cancelarEntrenoActivo);
  document.getElementById('btn-cancelar-entreno-abajo')?.addEventListener('click', cancelarEntrenoActivo);
}