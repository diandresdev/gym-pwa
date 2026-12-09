let intervaloTimer = null;
let tiempoFinMs = 0;
let wakeLock = null;
let audioCtx = null;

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

// Reutiliza y desbloquea el contexto de audio durante un gesto del usuario
function obtenerAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;

  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

// Genera una alarma limpia sin necesitar archivos MP3 externos
function emitirAlarmaFinDescanso() {
  if ('vibrate' in navigator) {
    navigator.vibrate([300, 120, 300]);
  }

  try {
    const ctx = obtenerAudioContext();
    if (ctx) {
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
    }
  } catch (_) {}

  if ('Notification' in window && Notification.permission === 'granted') {
    const opciones = { body: 'Es hora de tu siguiente serie.' };
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready
        .then(reg => reg.showNotification('¡Descanso terminado!', opciones))
        .catch(() => {});
    } else {
      try {
        new Notification('¡Descanso terminado!', opciones);
      } catch (_) {}
    }
  }
}

function formatearSegundos(totalSegundos) {
  const min = Math.floor(totalSegundos / 60);
  const seg = totalSegundos % 60;
  return `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
}

// Calcula siempre contra tiempoFinMs para no depender de ticks de setInterval
function actualizarCronometro() {
  if (tiempoFinMs <= 0) return;

  const restanteSeg = Math.max(0, Math.ceil((tiempoFinMs - Date.now()) / 1000));
  const textoTiempo = document.getElementById('tiempo-restante');
  if (textoTiempo) {
    textoTiempo.textContent = formatearSegundos(restanteSeg);
  }

  if (restanteSeg <= 0) {
    // Detener antes de sonar evita alarmas duplicadas si coinciden eventos al volver
    detenerCronometro();
    emitirAlarmaFinDescanso();
  }
}

export function iniciarCronometro(segundos = 120) {
  detenerCronometro();
  obtenerAudioContext();

  const barra = document.getElementById('barra-cronometro');
  tiempoFinMs = Date.now() + segundos * 1000;
  if (barra) barra.classList.remove('hidden');

  actualizarCronometro();
  intervaloTimer = setInterval(actualizarCronometro, 300);
}

export function detenerCronometro() {
  tiempoFinMs = 0;
  if (intervaloTimer) {
    clearInterval(intervaloTimer);
    intervaloTimer = null;
  }
  const barra = document.getElementById('barra-cronometro');
  if (barra) barra.classList.add('hidden');
}

export function initTimer() {
  document.getElementById('btn-saltar-timer')?.addEventListener('click', detenerCronometro);

  // Si el usuario vuelve a abrir la pantalla o la app, recalcula y dispara alarma si ya venció
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      actualizarCronometro();
    }
  });
  window.addEventListener('focus', actualizarCronometro);
  window.addEventListener('pageshow', actualizarCronometro);
}