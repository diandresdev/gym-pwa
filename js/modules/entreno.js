import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { Storage } from '../core/storage.js';
import { avisar, confirmar, escaparHTML, vibrar, toast, confetti, contar } from '../core/ui.js';
import { cargarInicio } from './inicio.js';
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

  document.getElementById('hero-inicio')?.classList.toggle('hidden', enCurso);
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
  if (!(await confirmar('¿Salir del entrenamiento actual? Se descartarán las series no guardadas.', { si: 'Salir', no: 'Seguir entrenando' }))) return;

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
    vibrar(12);
    document.getElementById('subtitulo-entreno-hoy').textContent = 'Marca cada serie con (✓) para activar el descanso';

    estadoEntrenoVivo = {
      rutinaNombre: datos.rutina.nombre,
      inicio: Date.now(),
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
          // mejor peso de la sesión anterior: sirve para detectar récords (PR)
          pesoPrevioMax: Math.max(0, ...(ej.marca_anterior || []).map(m => Number(m.peso) || 0)),
          prAvisado: false,
          series: seriesArr
        };
      })
    };

    await activarPantallaEncendida();
    guardarRespaldoLocal();
    actualizarInterfazEstado(true);
    renderizarSeriesEnVivo();
  } catch (err) {
    avisar(err.message);
  }
}

const ICONO_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

function campoSerie({ etiqueta, campo, valor, ejIdx, sIdx, paso, modo, conPasos, soloLectura }) {
  const dis = soloLectura ? 'disabled' : '';
  const datos = `data-ej="${ejIdx}" data-serie="${sIdx}" data-campo="${campo}"`;
  return `
    <div class="campo">
      <span>${etiqueta}</span>
      <input type="number" inputmode="${modo}" step="${paso}" min="0" placeholder="0"
        value="${escaparHTML(valor)}" ${datos} ${dis} />
      ${conPasos ? `
        <span class="pasos">
          <button type="button" data-paso="${-paso}" ${datos} ${dis} aria-label="Restar ${paso}">−</button>
          <button type="button" data-paso="${paso}" ${datos} ${dis} aria-label="Sumar ${paso}">+</button>
        </span>` : ''}
    </div>`;
}

function renderizarSeriesEnVivo(serieAnimada = null) {
  const contenedor = document.getElementById('contenedor-series-vivo');
  const btnGuardar = document.getElementById('btn-guardar-sesion');
  const soloLectura = AppState.esModoLectura();

  if (!estadoEntrenoVivo || !estadoEntrenoVivo.ejercicios.length) {
    contenedor.innerHTML = '';
    btnGuardar.classList.add('hidden');
    return;
  }

  actualizarBarraProgreso();

  contenedor.innerHTML = estadoEntrenoVivo.ejercicios.map((ej, ejIdx) => {
    const hechas = ej.series.filter(s => s.completada).length;
    const completo = hechas === ej.series.length;

    return `
    <div class="card ej-card ${completo ? 'ej-completo' : ''}">
      <div class="ej-head">
        <div>
          <h3>${escaparHTML(ej.nombre)}</h3>
          <span class="badge">${escaparHTML(ej.grupo_muscular)}</span>${ej.prAvisado ? '<span class="badge badge-pr">🏆 Récord</span>' : ''}
        </div>
        <div class="ej-dots" role="img" aria-label="${hechas} de ${ej.series.length} series">
          ${ej.series.map(s => `<i class="${s.completada ? 'on' : ''}"></i>`).join('')}
        </div>
      </div>

      ${ej.series.map((s, sIdx) => `
        <div class="serie-item ${s.completada ? 'serie-completada' : ''} ${serieAnimada === `${ejIdx}-${sIdx}` ? 'pop' : ''}">
          <div class="serie-top">
            <strong>Serie ${s.numero_serie}</strong>
            <span class="muted">Anterior: <b>${escaparHTML(s.texto_anterior)}</b></span>
          </div>
          <div class="serie-grid">
            ${campoSerie({ etiqueta: 'Peso (kg)', campo: 'peso', valor: s.peso, ejIdx, sIdx, paso: 2.5, modo: 'decimal', conPasos: true, soloLectura })}
            ${campoSerie({ etiqueta: 'Reps', campo: 'repeticiones', valor: s.repeticiones, ejIdx, sIdx, paso: 1, modo: 'numeric', conPasos: true, soloLectura })}
            ${campoSerie({ etiqueta: 'RIR', campo: 'rir', valor: s.rir, ejIdx, sIdx, paso: 1, modo: 'numeric', conPasos: false, soloLectura })}
            <button type="button" class="check ${s.completada ? 'hecho' : ''}" aria-label="Marcar serie ${s.numero_serie} como lista"
              data-check-ej="${ejIdx}" data-check-serie="${sIdx}" ${soloLectura ? 'disabled' : ''}>${ICONO_CHECK}</button>
          </div>
        </div>
      `).join('')}
    </div>`;
  }).join('');

  btnGuardar.classList.toggle('hidden', soloLectura);

  const entradaDe = (ej, serie, campo) =>
    contenedor.querySelector(`input[data-ej="${ej}"][data-serie="${serie}"][data-campo="${campo}"]`);

  contenedor.querySelectorAll('input[data-campo]').forEach(input => {
    input.addEventListener('input', () => {
      const { ej, serie, campo } = input.dataset;
      estadoEntrenoVivo.ejercicios[ej].series[serie][campo] = input.value;
      guardarRespaldoLocal();
    });
  });

  // Botones − / + para ajustar peso y repeticiones sin abrir el teclado
  contenedor.querySelectorAll('button[data-paso]').forEach(btn => {
    btn.addEventListener('click', () => {
      const { ej, serie, campo, paso } = btn.dataset;
      const input = entradaDe(ej, serie, campo);
      const nuevo = Math.max(0, Math.round(((parseFloat(input.value) || 0) + Number(paso)) * 10) / 10);
      input.value = nuevo;
      estadoEntrenoVivo.ejercicios[ej].series[serie][campo] = String(nuevo);
      guardarRespaldoLocal();
      vibrar(8);
    });
  });

  contenedor.querySelectorAll('button[data-check-ej]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ejIdx = Number(btn.dataset.checkEj);
      const sIdx = Number(btn.dataset.checkSerie);
      const ej = estadoEntrenoVivo.ejercicios[ejIdx];
      const serieObj = ej.series[sIdx];

      serieObj.completada = !serieObj.completada;

      let esRecord = false;
      if (serieObj.completada) {
        const peso = Number(serieObj.peso) || 0;
        if (ej.pesoPrevioMax > 0 && peso > ej.pesoPrevioMax && !ej.prAvisado) {
          ej.prAvisado = true;
          esRecord = true;
        }
      }

      guardarRespaldoLocal();
      renderizarSeriesEnVivo(serieObj.completada ? `${ejIdx}-${sIdx}` : null);

      if (!serieObj.completada) return;

      if (esRecord) {
        toast(`🏆 ¡Nuevo récord en ${ej.nombre}!`, 'pr', 3800);
        confetti(60);
        vibrar([30, 40, 30, 40, 70]);
      } else {
        vibrar(18);
      }

      const todasListas = estadoEntrenoVivo.ejercicios.every(e => e.series.every(x => x.completada));
      if (todasListas) {
        detenerCronometro();
        if (!esRecord) toast('💪 ¡Todas las series listas! Finaliza para guardar.', 'ok', 4200);
        document.getElementById('btn-guardar-sesion')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      iniciarCronometro(ej.descanso_segundos || 120);
      // lleva la vista a la siguiente serie pendiente
      setTimeout(() => {
        document.querySelector('#contenedor-series-vivo .serie-item:not(.serie-completada)')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
    });
  });
}

function formatearDuracion(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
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
    avisar('Marca al menos una serie con el botón ✓ y pon las repeticiones antes de guardar.');
    return;
  }

  const resumen = {
    series: seriesParaEnviar.length,
    volumen: seriesParaEnviar.reduce((a, s) => a + s.peso * s.repeticiones, 0),
    duracion: formatearDuracion(Date.now() - (estadoEntrenoVivo.inicio || Date.now())),
    records: estadoEntrenoVivo.ejercicios.filter(e => e.prAvisado).map(e => e.nombre)
  };

  try {
    const res = await peticionAPI('entreno.php', 'POST', { series: seriesParaEnviar });
    Storage.limpiarEntrenoTemporal(AppState.usuario.id);
    estadoEntrenoVivo = null;
    detenerCronometro();
    await liberarPantallaEncendida();

    document.getElementById('titulo-entreno-hoy').textContent = 'Entrenamiento de Hoy';
    document.getElementById('subtitulo-entreno-hoy').textContent = '¡Última sesión registrada con éxito!';
    document.getElementById('contenedor-series-vivo').innerHTML = `
      <div class="card resumen">
        <div class="resumen-emoji">🎉</div>
        <h3 style="margin-top: 6px;">¡Entrenamiento completado!</h3>
        <p class="muted" style="margin-top: 4px;">${escaparHTML(res.mensaje)}</p>
        <div class="stats-grid">
          <div class="stat-box"><span class="muted" style="font-size: 0.72rem;">Duración</span><strong style="font-size: 1.05rem;">${escaparHTML(resumen.duracion)}</strong></div>
          <div class="stat-box"><span class="muted" style="font-size: 0.72rem;">Series</span><strong id="res-series">0</strong></div>
          <div class="stat-box"><span class="muted" style="font-size: 0.72rem;">Volumen (kg)</span><strong id="res-volumen">0</strong></div>
        </div>
        ${resumen.records.length ? `<div class="resumen-prs">🏆 Récords: ${resumen.records.map(escaparHTML).join(', ')}</div>` : ''}
      </div>
    `;
    contar(document.getElementById('res-series'), resumen.series);
    contar(document.getElementById('res-volumen'), resumen.volumen, { duracion: 1000 });
    document.getElementById('btn-guardar-sesion').classList.add('hidden');
    actualizarInterfazEstado(false);
    // El hero de inicio se mantiene oculto un momento para que luzca el resumen
    document.getElementById('hero-inicio')?.classList.add('hidden');

    confetti(120);
    vibrar([40, 60, 40, 60, 120]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    cargarInicio();
  } catch (err) {
    avisar(err.message + ' — Tus series siguen a salvo en la memoria del teléfono.');
  }
}

export function initEntreno() {
  document.getElementById('btn-iniciar-entreno').addEventListener('click', cargarEntrenoDelDia);
  document.getElementById('btn-guardar-sesion').addEventListener('click', finalizarYGuardarEntreno);
  document.getElementById('btn-cancelar-entreno')?.addEventListener('click', cancelarEntrenoActivo);
  document.getElementById('btn-cancelar-entreno-abajo')?.addEventListener('click', cancelarEntrenoActivo);
}