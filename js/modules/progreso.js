import { avisar, confirmar, escaparHTML, contar } from '../core/ui.js';
import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';

let instanciaGrafico = null;

function fechaBonita(iso) {
  const d = new Date(iso + 'T00:00:00');
  return isNaN(d) ? iso : d.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' });
}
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

    contar(document.getElementById('stat-dias'), diasSet.size);
    contar(document.getElementById('stat-series'), sumaSeries);
    contar(document.getElementById('stat-volumen'), sumaVolumen);

    const fechas = Object.keys(agrupadoPorDia);
    if (!fechas.length) {
      contenedor.innerHTML = `
        <div class="card" style="text-align: center; padding: 24px; border: none; background: var(--surface-alt);">
          <p class="muted" style="margin: 0;">Aún no tienes entrenamientos registrados en ${rango === 'semana' ? 'esta semana' : 'este mes'}.</p>
        </div>
      `;
      return;
    }

    // Renderizado del historial agrupado en listas unificadas
    contenedor.innerHTML = fechas.map(fecha => {
      const items = agrupadoPorDia[fecha];
      return `
        <div class="list-group" style="margin-bottom: 16px;">
          <!-- Cabecera de fecha de entrenamiento -->
          <div style="display: flex; justify-content: space-between; align-items: center; padding: 14px 20px; background: var(--surface-alt); border-bottom: 1px solid var(--surface-alt);">
            <strong style="color: var(--text); font-size: 0.95rem;">🗓️ ${fechaBonita(fecha)}</strong>
            <span class="badge" style="background: var(--surface-alt); font-size: 0.65rem;">
              ${items.length} ej.
            </span>
          </div>
          
          <!-- Lista de Ejercicios hechos ese día -->
          ${items.map(item => `
            <div class="list-item" style="padding: 14px 20px;">
              <div>
                <strong style="font-size: 0.95rem; color: var(--text); display: block;">${escaparHTML(item.ejercicio)}</strong>
                <div style="margin-top: 4px;">
                  <span class="badge" style="font-size: 0.62rem; padding: 2px 6px;">${escaparHTML(item.grupo_muscular)}</span>
                </div>
              </div>
              <div style="text-align: right;">
                <strong style="font-size: 0.95rem; color: var(--text); display: block;">${item.total_series} series</strong>
                <span class="muted" style="font-size: 0.78rem;">Máx: ${item.peso_max} kg</span>
              </div>
            </div>
          `).join('')}
        </div>
      `;
    }).join('');
  } catch (err) {
    contenedor.innerHTML = `
      <div class="card" style="text-align: center; padding: 24px;">
        <p class="muted" style="margin: 0; color: #ff453a;">No se pudo cargar el historial.</p>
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

  const css = getComputedStyle(document.documentElement);
  const marca = css.getPropertyValue('--brand').trim() || '#c4f542';
  const textoSuave = css.getPropertyValue('--text-muted').trim() || '#8e8e93';
  const colorGrilla = css.getPropertyValue('--border').trim() || '#262626';

  if (instanciaGrafico) {
    instanciaGrafico.destroy();
  }

  const ctx = canvas.getContext('2d');
  const degradado = ctx.createLinearGradient(0, 0, 0, canvas.clientHeight || 210);
  degradado.addColorStop(0, marca + '66');
  degradado.addColorStop(1, marca + '00');

  instanciaGrafico = new Chart(canvas, {
    type: 'line',
    data: {
      labels: etiquetasMes.length ? etiquetasMes : ['Sin datos'],
      datasets: [{
        label: 'Peso Máximo (kg)',
        data: pesosMaximos.length ? pesosMaximos : [0],
        borderColor: marca,
        backgroundColor: degradado,
        fill: true,
        borderWidth: 3,
        pointRadius: 4,
        pointHoverRadius: 8,
        pointBackgroundColor: marca,
        pointBorderWidth: 0,
        tension: 0.38
      }]
    },
    options: {
      responsive: true,
      animation: { duration: 900, easing: 'easeOutQuart' },
      interaction: { intersect: false, mode: 'index' },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: c => ` ${c.parsed.y} kg` } }
      },
      scales: {
        x: { ticks: { color: textoSuave }, grid: { display: false } },
        y: { ticks: { color: textoSuave, callback: v => v + ' kg' }, grid: { color: colorGrilla }, beginAtZero: false }
      }
    }
  });
}

async function exportarHistorialCSV() {
  try {
    const targetId = AppState.obtenerTargetId();
    const filas = await peticionAPI(`progreso.php?accion=csv&usuario_id=${targetId}`);

    if (!filas.length) {
      avisar('Aún no hay series registradas para exportar.');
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
    const link = document.createElement('a');
    link.href = url;
    link.download = `entrenamiento_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch (err) {
    avisar(err.message);
  }
}

export function initProgreso() {
  // Redibuja el gráfico con los colores correctos al cambiar de tema
  document.addEventListener('tema-cambiado', () => actualizarGrafico());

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