let intervaloTimer = null;
let tiempoFinMs = 0;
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

function formatearSegundos(totalSegundos) {
  const min = Math.floor(totalSegundos / 60);
  const seg = totalSegundos % 60;
  return `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
}

export function iniciarCronometro(segundos = 120) {
  detenerCronometro();

  const barra = document.getElementById('barra-cronometro');
  const textoTiempo = document.getElementById('tiempo-restante');

  tiempoFinMs = Date.now() + segundos * 1000;
  barra.classList.remove('hidden');
  textoTiempo.textContent = formatearSegundos(segundos);

  intervaloTimer = setInterval(() => {
    const restanteSeg = Math.max(0, Math.ceil((tiempoFinMs - Date.now()) / 1000));
    textoTiempo.textContent = formatearSegundos(restanteSeg);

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

  // Si el usuario vuelve a abrir la pantalla, recalcula al instante
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && intervaloTimer) {
      const restanteSeg = Math.max(0, Math.ceil((tiempoFinMs - Date.now()) / 1000));
      document.getElementById('tiempo-restante').textContent = formatearSegundos(restanteSeg);
    }
  });
}