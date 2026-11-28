let intervaloTimer = null;
let tiempoFinMs = 0;
let duracionMs = 0;
const CIRCUNFERENCIA = 119.38; // 2π × r(19)
let wakeLock = null;

// Mantiene la pantalla del celular encendida durante el entrenamiento
export async function activarPantallaEncendida() {
  if ('wakeLock' in navigator) {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
    } catch (_) {}
  }
}

export async function liberarPantallaEncendida() {
  if (wakeLock) {
    try {
      await wakeLock.release();
      wakeLock = null;
    } catch (_) {}
  }
}

// Genera una alarma limpia sin necesitar archivos MP3 externos
function emitirAlarmaFinDescanso() {
  if ('vibrate' in navigator) {
    navigator.vibrate([300, 120, 300]);
  }

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();

    [0, 0.25].forEach(offset => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime + offset);
      gain.gain.setValueAtTime(0.25, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.18);
    });
  } catch (_) {}

  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('¡Descanso terminado!', {
      body: 'Es hora de tu siguiente serie.'
    });
  }
}

function pintarCronometro() {
  const restanteMs = Math.max(0, tiempoFinMs - Date.now());
  const restanteSeg = Math.ceil(restanteMs / 1000);
  document.getElementById('tiempo-restante').textContent = formatearSegundos(restanteSeg);

  const arco = document.getElementById('timer-arco');
  if (arco && duracionMs > 0) {
    arco.style.strokeDashoffset = String(CIRCUNFERENCIA * (1 - restanteMs / duracionMs));
  }
  document.getElementById('barra-cronometro')?.classList.toggle('urgente', restanteSeg <= 10 && restanteSeg > 0);
  return restanteSeg;
}

function formatearSegundos(totalSegundos) {
  const min = Math.floor(totalSegundos / 60);
  const seg = totalSegundos % 60;
  return `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
}

export function iniciarCronometro(segundos = 120) {
  detenerCronometro();

  const barra = document.getElementById('barra-cronometro');
  const textoTiempo = document.getElementById('tiempo-restante');

  duracionMs = segundos * 1000;
  tiempoFinMs = Date.now() + duracionMs;
  barra.classList.remove('hidden', 'urgente');
  textoTiempo.textContent = formatearSegundos(segundos);
  pintarCronometro();

  intervaloTimer = setInterval(() => {
    const restanteSeg = pintarCronometro();

    if (restanteSeg <= 0) {
      detenerCronometro();
      emitirAlarmaFinDescanso();
    }
  }, 300);
}

export function detenerCronometro() {
  if (intervaloTimer) {
    clearInterval(intervaloTimer);
    intervaloTimer = null;
  }
  const barra = document.getElementById('barra-cronometro');
  if (barra) barra.classList.add('hidden');
}

export function initTimer() {
  document.getElementById('btn-saltar-timer').addEventListener('click', detenerCronometro);
  document.getElementById('btn-mas-timer')?.addEventListener('click', () => {
    if (!intervaloTimer) return;
    tiempoFinMs += 15000;
    duracionMs += 15000;
    pintarCronometro();
  });

  // Si el usuario vuelve a abrir la pantalla, recalcula al instante
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && intervaloTimer) pintarCronometro();
  });
}