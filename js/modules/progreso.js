import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escaparHTML } from '../core/utils.js';

let instanciaGrafico = null;
let rangoActual = 'semana';
let metricaActual = 'peso_maximo';
let subtabActual = 'lista';

const METRICAS_CONFIG = {
  peso_maximo: { label: 'Peso Máximo (kg)', prPrefix: 'PR' },
  volumen: { label: 'Volumen Sesión (kg)', prPrefix: 'Mejor vol.' },
  e1rm: { label: '1RM Estimado (kg)', prPrefix: 'Mejor 1RM' }
};

function formatearDuracionSeg(segundos) {
  if (segundos === null || segundos === undefined || segundos === '' || Number.isNaN(Number(segundos))) {
    return '';
  }
  const total = Math.max(0, Math.round(Number(segundos)));
  const mins = Math.floor(total / 60);
  const horas = Math.floor(mins / 60);
  const remMin = mins % 60;
  if (horas > 0) return `${horas}h ${remMin}m`;
  if (mins > 0) return `${mins} min`;
  return `${total}s`;
}

function formatearFecha(fechaStr, opciones) {
  if (!fechaStr) return '';
  const fecha = new Date(`${fechaStr}T12:00:00`);
  if (Number.isNaN(fecha.getTime())) return fechaStr;
  return fecha.toLocaleDateString('es-PE', opciones);
}

export async function cargarHistorialResumen(rango = rangoActual) {
  rangoActual = rango;
  const targetId = AppState.obtenerTargetId();
  const contenedor = document.getElementById('contenedor-historial-fechas');
  if (!contenedor) return;

  try {
    const respuesta = await peticionAPI(`progreso.php?accion=historial&rango=${rango}&usuario_id=${targetId}`);
    const filas = Array.isArray(respuesta) ? respuesta : [];

    const diasSet = new Set();
    let sumaSeries = 0;
    let sumaVolumen = 0;
    const sesionesOrden = [];
    const sesionesMapa = {};

    filas.forEach(f => {
      diasSet.add(f.fecha_dia);
      const totalSeries = Number(f.total_series) || 0;
      const volumen = Number(f.volumen_total) || 0;
      sumaSeries += totalSeries;
      sumaVolumen += volumen;

      const key = f.sesion_key || f.fecha_dia;
      if (!sesionesMapa[key]) {
        sesionesMapa[key] = {
          sesion_key: key,
          fecha_dia: f.fecha_dia,
          rutina_nombre: f.rutina_nombre || 'Entrenamiento',
          duracion_sec: f.duracion_sec ?? null,
          ejercicios: [],
          totalSeries: 0,
          totalVolumen: 0
        };
        sesionesOrden.push(sesionesMapa[key]);
      }

      sesionesMapa[key].ejercicios.push(f);
      sesionesMapa[key].totalSeries += totalSeries;
      sesionesMapa[key].totalVolumen += volumen;
    });

    document.getElementById('stat-dias').textContent = diasSet.size;
    document.getElementById('stat-series').textContent = sumaSeries;
    document.getElementById('stat-volumen').textContent = Math.round(sumaVolumen).toLocaleString('es-PE');

    if (!sesionesOrden.length) {
      contenedor.innerHTML = `
        <div class="card historial-vacio">
          <p class="muted">Aún no tienes entrenamientos registrados en ${rango === 'semana' ? 'esta semana' : 'este mes'}.</p>
        </div>
      `;
      return;
    }

    contenedor.innerHTML = sesionesOrden.map(ses => {
      const fechaTexto = formatearFecha(ses.fecha_dia, { day: 'numeric', month: 'short', year: 'numeric' });
      const duracionTxt = formatearDuracionSeg(ses.duracion_sec);

      const ejerciciosHTML = ses.ejercicios.map(item => {
        const tieneMejor = item.mejor_peso !== null && item.mejor_peso !== undefined
          && item.mejor_reps !== null && item.mejor_reps !== undefined;
        const detalleMejor = tieneMejor
          ? `Mejor: ${escaparHTML(item.mejor_peso)}kg × ${escaparHTML(item.mejor_reps)}`
          : `Máx: ${escaparHTML(item.peso_max)} kg`;

        return `
          <div class="session-ex-row">
            <div class="session-ex-left">
              <span class="session-ex-name">${escaparHTML(item.total_series)}× ${escaparHTML(item.ejercicio)}</span>
              <span class="badge historial-badge-grupo">${escaparHTML(item.grupo_muscular)}</span>
            </div>
            <span class="muted session-ex-best">${detalleMejor}</span>
          </div>
        `;
      }).join('');

      return `
        <div class="session-card">
          <div class="session-header">
            <div>
              <h4 class="session-title">${escaparHTML(ses.rutina_nombre)}</h4>
              <p class="muted session-sub">${escaparHTML(fechaTexto)}${duracionTxt ? ` • ${escaparHTML(duracionTxt)}` : ''}</p>
            </div>
            <div class="session-stats">
              <strong class="session-vol">${Math.round(ses.totalVolumen).toLocaleString('es-PE')} kg</strong>
              <span class="muted session-series">${ses.totalSeries} ${ses.totalSeries === 1 ? 'serie' : 'series'}</span>
            </div>
          </div>
          <div class="session-ex-list">${ejerciciosHTML}</div>
        </div>
      `;
    }).join('');
  } catch (err) {
    contenedor.innerHTML = `
      <div class="card historial-vacio">
        <p class="muted historial-error">No se pudo cargar el historial.</p>
      </div>
    `;
  }
}

function renderizarFallbackSVG(wrap, puntos, valores) {
  const w = 320;
  const h = 190;
  const pad = 28;
  let minV = Math.min(...valores);
  let maxV = Math.max(...valores);
  if (minV === maxV) {
    minV = Math.max(0, minV - 5);
    maxV += 5;
  }

  const coords = puntos.map((p, i) => {
    const x = puntos.length === 1 ? w / 2 : pad + (i / (puntos.length - 1)) * (w - pad * 2);
    const y = h - pad - ((valores[i] - minV) / (maxV - minV)) * (h - pad * 2);
    return { x, y, label: p.label, val: valores[i] };
  });

  const poly = coords.map(c => `${c.x},${c.y}`).join(' ');
  wrap.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" class="chart-svg-fallback">
      <polyline fill="none" stroke="var(--accent)" stroke-width="3" points="${poly}" />
      ${coords.map(c => `
        <circle cx="${c.x}" cy="${c.y}" r="4.5" fill="var(--success)" />
        <text x="${c.x}" y="${c.y - 8}" fill="var(--text)" font-size="9" text-anchor="middle">${escaparHTML(c.val)}</text>
        <text x="${c.x}" y="${h - 6}" fill="var(--text-muted)" font-size="9" text-anchor="middle">${escaparHTML(c.label)}</text>
      `).join('')}
    </svg>
  `;
}

async function renderizarGraficoProgreso() {
  const select = document.getElementById('filtro-ejercicio-grafico');
  const canvas = document.getElementById('grafico-pesos');
  const estadoVacio = document.getElementById('grafico-estado-vacio');
  const tituloEl = document.getElementById('titulo-grafico-progreso');
  const badgePrEl = document.getElementById('badge-pr-grafico');

  if (!select || !canvas) return;

  const ejercicioId = select.value;
  const nombreEj = select.options[select.selectedIndex]?.textContent?.replace(/\s*\([^)]*\)\s*$/, '') || 'Ejercicio';
  const meta = METRICAS_CONFIG[metricaActual] || METRICAS_CONFIG.peso_maximo;

  if (tituloEl) {
    tituloEl.textContent = `${nombreEj} — ${meta.label}`;
  }

  if (!ejercicioId) {
    if (instanciaGrafico) {
      instanciaGrafico.destroy();
      instanciaGrafico = null;
    }
    if (badgePrEl) badgePrEl.textContent = 'Sin datos';
    canvas.classList.add('hidden');
    if (estadoVacio) {
      estadoVacio.classList.remove('hidden');
      estadoVacio.innerHTML = '<p class="muted">Aún no hay series registradas para este ejercicio.</p>';
    }
    return;
  }

  try {
    const targetId = AppState.obtenerTargetId();
    const respuesta = await peticionAPI(`progreso.php?accion=grafico&usuario_id=${targetId}&ejercicio_id=${ejercicioId}`);
    const datos = Array.isArray(respuesta) ? respuesta : [];

    if (!datos.length) {
      if (instanciaGrafico) {
        instanciaGrafico.destroy();
        instanciaGrafico = null;
      }
      if (badgePrEl) badgePrEl.textContent = 'Sin datos';
      canvas.classList.add('hidden');
      if (estadoVacio) {
        estadoVacio.classList.remove('hidden');
        estadoVacio.innerHTML = '<p class="muted">Aún no hay series registradas para este ejercicio.</p>';
      }
      return;
    }

    const puntos = datos.map(d => {
      const fechaBase = d.fecha || d.mes;
      const etiqueta = d.fecha
        ? formatearFecha(d.fecha, { day: '2-digit', month: 'short' })
        : (d.mes || '');
      return {
        label: etiqueta || fechaBase,
        valor: Math.round((Number(d[metricaActual] ?? d.peso_maximo ?? 0)) * 10) / 10
      };
    });
    const valores = puntos.map(p => p.valor);
    const mejor = Math.max(...valores);

    if (badgePrEl) {
      badgePrEl.textContent = `${meta.prPrefix}: ${mejor} kg`;
    }

    if (typeof window.Chart !== 'undefined') {
      if (estadoVacio) estadoVacio.classList.add('hidden');
      canvas.classList.remove('hidden');

      const esClaro = document.documentElement.getAttribute('data-theme') === 'light';
      const colorTexto = esClaro ? '#475569' : '#94a3b8';
      const colorGrilla = esClaro ? 'rgba(15, 23, 42, 0.08)' : 'rgba(39, 44, 56, 0.65)';
      const colorLinea = esClaro ? '#256bd0' : '#2f80ed';
      const colorRelleno = esClaro ? 'rgba(37, 107, 208, 0.14)' : 'rgba(47, 128, 237, 0.18)';
      const colorPunto = esClaro ? '#16a34a' : '#22c55e';

      if (instanciaGrafico) {
        instanciaGrafico.destroy();
      }

      instanciaGrafico = new window.Chart(canvas, {
        type: 'line',
        data: {
          labels: puntos.map(p => p.label),
          datasets: [{
            label: meta.label,
            data: valores,
            borderColor: colorLinea,
            backgroundColor: colorRelleno,
            borderWidth: 2.5,
            pointBackgroundColor: colorPunto,
            pointRadius: 4,
            tension: 0.3,
            fill: true
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: colorTexto, font: { size: 10 } }, grid: { color: colorGrilla } },
            y: { ticks: { color: colorTexto, font: { size: 10 } }, grid: { color: colorGrilla }, beginAtZero: false }
          }
        }
      });
    } else if (estadoVacio) {
      canvas.classList.add('hidden');
      estadoVacio.classList.remove('hidden');
      renderizarFallbackSVG(estadoVacio, puntos, valores);
    }
  } catch (err) {
    if (badgePrEl) badgePrEl.textContent = 'Error';
    canvas.classList.add('hidden');
    if (estadoVacio) {
      estadoVacio.classList.remove('hidden');
      estadoVacio.innerHTML = '<p class="muted historial-error">No se pudo cargar el gráfico.</p>';
    }
  }
}

export async function actualizarGrafico() {
  await cargarHistorialResumen(rangoActual);
  await renderizarGraficoProgreso();
}

function cambiarSubtabHistorial(subtab) {
  subtabActual = subtab === 'graficas' ? 'graficas' : 'lista';
  const panelLista = document.getElementById('panel-historial-lista');
  const panelGraficas = document.getElementById('panel-historial-graficas');

  if (panelLista) panelLista.classList.toggle('hidden', subtabActual !== 'lista');
  if (panelGraficas) panelGraficas.classList.toggle('hidden', subtabActual !== 'graficas');

  document.querySelectorAll('[data-subtab-hist]').forEach(btn => {
    const activo = btn.dataset.subtabHist === subtabActual;
    btn.classList.toggle('active', activo);
    btn.setAttribute('aria-selected', String(activo));
  });

  if (subtabActual === 'graficas') {
    renderizarGraficoProgreso();
  }
}

async function exportarHistorialCSV() {
  try {
    const targetId = AppState.obtenerTargetId();
    const filas = await peticionAPI(`progreso.php?accion=csv&usuario_id=${targetId}`);

    if (!filas.length) {
      alert('Aún no hay series registradas para exportar.');
      return;
    }

    const cabeceras = ['Fecha', 'Ejercicio', 'Grupo Muscular', 'Serie', 'Peso (kg)', 'Repeticiones', 'RIR'];
    const lineasCSV = [
      cabeceras.join(','),
      ...filas.map(f => [
        f.fecha,
        `"${f.ejercicio.replace(/"/g, '""')}"`,
        `"${f.grupo_muscular}"`,
        f.numero_serie,
        f.peso,
        f.repeticiones,
        f.rir
      ].join(','))
    ];

    const blob = new Blob(['\uFEFF' + lineasCSV.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const hoy = new Date();
    const fechaLocal = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    const link = document.createElement('a');
    link.href = url;
    link.download = `entrenamiento_${fechaLocal}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch (err) {
    alert(err.message);
  }
}

export function initProgreso() {
  document.getElementById('filtro-ejercicio-grafico')?.addEventListener('change', renderizarGraficoProgreso);
  document.getElementById('btn-descargar-csv')?.addEventListener('click', exportarHistorialCSV);

  document.querySelectorAll('[data-rango-hist]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-rango-hist]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      cargarHistorialResumen(btn.dataset.rangoHist);
    });
  });

  document.querySelectorAll('[data-subtab-hist]').forEach(btn => {
    btn.addEventListener('click', () => {
      cambiarSubtabHistorial(btn.dataset.subtabHist);
    });
  });

  document.querySelectorAll('[data-metrica-grafico]').forEach(btn => {
    btn.addEventListener('click', () => {
      metricaActual = btn.dataset.metricaGrafico || 'peso_maximo';
      document.querySelectorAll('[data-metrica-grafico]').forEach(b => {
        const activo = b === btn;
        b.classList.toggle('active', activo);
        b.setAttribute('aria-pressed', String(activo));
      });
      renderizarGraficoProgreso();
    });
  });
}