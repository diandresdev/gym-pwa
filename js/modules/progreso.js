import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escaparHTML } from '../core/utils.js';

let instanciaGrafico = null;
let rangoActual = 'semana';

export async function cargarHistorialResumen(rango = rangoActual) {
  rangoActual = rango;
  const targetId = AppState.obtenerTargetId();
  const contenedor = document.getElementById('contenedor-historial-fechas');
  if (!contenedor) return;

  try {
    const filas = await peticionAPI(`progreso.php?accion=historial&rango=${rango}&usuario_id=${targetId}`);

    const diasSet = new Set();
    let sumaSeries = 0;
    let sumaVolumen = 0;
    const agrupadoPorDia = {};

    filas.forEach(f => {
      diasSet.add(f.fecha_dia);
      sumaSeries += Number(f.total_series);
      sumaVolumen += Number(f.volumen_total);

      if (!agrupadoPorDia[f.fecha_dia]) {
        agrupadoPorDia[f.fecha_dia] = [];
      }
      agrupadoPorDia[f.fecha_dia].push(f);
    });

    document.getElementById('stat-dias').textContent = diasSet.size;
    document.getElementById('stat-series').textContent = sumaSeries;
    document.getElementById('stat-volumen').textContent = Math.round(sumaVolumen).toLocaleString('es-PE');

    const fechas = Object.keys(agrupadoPorDia);
    if (!fechas.length) {
      contenedor.innerHTML = `
        <div class="card historial-vacio">
          <p class="muted">Aún no tienes entrenamientos registrados en ${rango === 'semana' ? 'esta semana' : 'este mes'}.</p>
        </div>
      `;
      return;
    }

    // Renderizado del historial agrupado en listas unificadas
    contenedor.innerHTML = fechas.map(fecha => {
      const items = agrupadoPorDia[fecha];
      return `
        <div class="list-group historial-grupo">
          <!-- Cabecera de fecha de entrenamiento -->
          <div class="list-header historial-header">
            <strong class="historial-titulo">🗓️ ${escaparHTML(fecha)}</strong>
            <span class="badge historial-badge">
              ${items.length} ej.
            </span>
          </div>
          
          <!-- Lista de Ejercicios hechos ese día -->
          ${items.map(item => `
            <div class="list-item">
              <div>
                <strong class="historial-titulo">${escaparHTML(item.ejercicio)}</strong>
                <div class="historial-grupo-wrap">
                  <span class="badge historial-badge-grupo">${escaparHTML(item.grupo_muscular)}</span>
                </div>
              </div>
              <div class="historial-meta">
                <strong class="historial-titulo">${escaparHTML(item.total_series)} series</strong>
                <span class="muted historial-sub">Máx: ${escaparHTML(item.peso_max)} kg</span>
              </div>
            </div>
          `).join('')}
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

export async function actualizarGrafico() {
  await cargarHistorialResumen(rangoActual);

  const select = document.getElementById('filtro-ejercicio-grafico');
  const ejercicioId = select.value;
  const canvas = document.getElementById('grafico-pesos');

  if (!ejercicioId || !canvas) return;

  const targetId = AppState.obtenerTargetId();
  const datos = await peticionAPI(`progreso.php?accion=grafico&usuario_id=${targetId}&ejercicio_id=${ejercicioId}`);

  const etiquetasMes = datos.map(d => d.mes);
  const pesosMaximos = datos.map(d => Number(d.peso_maximo));

  const esClaro = document.documentElement.getAttribute('data-theme') === 'light';
  const colorLinea = esClaro ? '#000000' : '#ffffff';
  const colorGrilla = esClaro ? '#e5e5ea' : '#262626';

  if (instanciaGrafico) {
    instanciaGrafico.destroy();
  }

  instanciaGrafico = new Chart(canvas, {
    type: 'line',
    data: {
      labels: etiquetasMes.length ? etiquetasMes : ['Sin datos'],
      datasets: [{
        label: 'Peso Máximo (kg)',
        data: pesosMaximos.length ? pesosMaximos : [0],
        borderColor: colorLinea,
        backgroundColor: colorLinea,
        borderWidth: 2.5,
        pointRadius: 4,
        tension: 0.25
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: colorLinea }, grid: { color: colorGrilla } },
        y: { ticks: { color: colorLinea }, grid: { color: colorGrilla }, beginAtZero: false }
      }
    }
  });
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
  document.getElementById('filtro-ejercicio-grafico').addEventListener('change', actualizarGrafico);
  document.getElementById('btn-descargar-csv').addEventListener('click', exportarHistorialCSV);

  document.querySelectorAll('[data-rango-hist]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-rango-hist]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      cargarHistorialResumen(btn.dataset.rangoHist);
    });
  });
}