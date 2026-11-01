import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';

let instanciaGrafico = null;

export async function actualizarGrafico() {
  const select = document.getElementById('filtro-ejercicio-grafico');
  const ejercicioId = select.value;
  const canvas = document.getElementById('grafico-pesos');

  if (!ejercicioId || !canvas) return;
  if (typeof Chart === 'undefined') return; // sin internet no carga la librería del gráfico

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
      plugins: {
        legend: { display: false }
      },
      scales: {
        x: {
          ticks: { color: colorLinea },
          grid: { color: colorGrilla }
        },
        y: {
          ticks: { color: colorLinea },
          grid: { color: colorGrilla },
          beginAtZero: false
        }
      }
    }
  });
}

// Escapa comillas y neutraliza fórmulas (=, +, -, @) para que Excel no las ejecute
function celdaCSV(valor) {
  let t = String(valor ?? '');
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return `"${t.replace(/"/g, '""')}"`;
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
        celdaCSV(f.ejercicio),
        celdaCSV(f.grupo_muscular),
        f.numero_serie,
        f.peso,
        f.repeticiones,
        f.rir
      ].join(','))
    ];

    // Prefijo BOM (\uFEFF) para que Excel reconozca tildes correctamente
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
    alert(err.message);
  }
}

export function initProgreso() {
  document.getElementById('filtro-ejercicio-grafico').addEventListener('change', actualizarGrafico);
  document.getElementById('btn-descargar-csv').addEventListener('click', exportarHistorialCSV);
}