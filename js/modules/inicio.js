import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { contar } from '../core/ui.js';

const FRASES = [
  'La constancia le gana al talento.',
  'Hoy suma una serie más que ayer.',
  'No tiene que ser perfecto, tiene que ser hecho.',
  'Tu yo de mañana te lo va a agradecer.',
  'Un entrenamiento a la vez.',
  'Mide tu progreso, no tu prisa.',
  'Calienta, respira y a darle.'
];

const iso = d => d.toLocaleDateString('en-CA'); // YYYY-MM-DD en hora local

export function saludoPorHora() {
  const h = new Date().getHours();
  if (h < 6) return 'Buenas noches';
  if (h < 12) return 'Buenos días';
  if (h < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

// Racha = entrenos seguidos permitiendo 1 día de descanso entre cada uno
function calcularRacha(fechasOrdenadasDesc, hoy) {
  if (!fechasOrdenadasDesc.length) return 0;
  const MS = 86400000;
  const primera = new Date(fechasOrdenadasDesc[0] + 'T00:00:00');
  if ((hoy - primera) / MS > 2) return 0;
  let racha = 1;
  for (let i = 1; i < fechasOrdenadasDesc.length; i++) {
    const a = new Date(fechasOrdenadasDesc[i - 1] + 'T00:00:00');
    const b = new Date(fechasOrdenadasDesc[i] + 'T00:00:00');
    if ((a - b) / MS <= 2) racha++; else break;
  }
  return racha;
}

export async function cargarInicio() {
  const contSemana = document.getElementById('hero-semana');
  if (!contSemana) return;

  const dias = new Set();
  try {
    const filas = await peticionAPI(`progreso.php?accion=historial&rango=mes&usuario_id=${AppState.obtenerTargetId()}`);
    filas.forEach(f => dias.add(f.fecha_dia));
  } catch (_) { /* sin conexión: mostramos la semana vacía */ }

  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const lunes = new Date(hoy); lunes.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));

  let hechosSemana = 0;
  contSemana.innerHTML = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((n, i) => {
    const d = new Date(lunes); d.setDate(lunes.getDate() + i);
    const hecho = dias.has(iso(d));
    if (hecho) hechosSemana++;
    const esHoy = iso(d) === iso(hoy);
    return `<div class="dia ${hecho ? 'hecho' : ''} ${esHoy ? 'hoy' : ''}" style="--i:${i}">
      <span class="punto">${hecho ? '✓' : d.getDate()}</span><span>${n}</span></div>`;
  }).join('');

  const racha = calcularRacha([...dias].sort().reverse(), hoy);
  const chip = document.getElementById('hero-racha');
  if (chip) {
    chip.textContent = racha > 0 ? `🔥 Racha de ${racha}` : '✨ Empieza tu racha';
    chip.classList.toggle('activa', racha > 0);
  }

  contar(document.getElementById('hero-stat-semana'), hechosSemana);
  contar(document.getElementById('hero-stat-mes'), dias.size);
  contar(document.getElementById('hero-stat-racha'), racha);

  const frase = document.getElementById('hero-frase');
  if (frase) {
    const diaDelAnio = Math.floor((hoy - new Date(hoy.getFullYear(), 0, 0)) / 86400000);
    frase.textContent = FRASES[diaDelAnio % FRASES.length];
  }
}
