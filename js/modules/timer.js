let intervaloTimer = null;
let tiempoFinMs = 0;
let pausadoRestanteMs = 0;
let duracionTotalMs = 90000;
let timerMinimizado = false;
let wakeLock = null;
let audioCtx = null;
let descansoDefaultSec = 90;
let sonidoDescanso = true;
let vibracionDescanso = true;
let deberiaMantenerPantalla = () => false;

export function establecerPreferenciasTimer({
  descansoDefaultSec: nuevoDescanso,
  sonidoDescanso: nuevoSonido,
  vibracionDescanso: nuevaVibracion
} = {}) {
  const descNum = Number(nuevoDescanso);
  if ([60, 90, 120, 180].includes(descNum)) {
    descansoDefaultSec = descNum;
  }
  if (typeof nuevoSonido === 'boolean') {
    sonidoDescanso = nuevoSonido;
  }
  if (typeof nuevaVibracion === 'boolean') {
    vibracionDescanso = nuevaVibracion;
  }
}

export function obtenerPreferenciasTimer() {
  return {
    descansoDefaultSec,
    sonidoDescanso,
    vibracionDescanso
  };
}

// Mantiene la pantalla del celular encendida durante el entrenamiento
export async function activarPantallaEncendida() {
  if ('wakeLock' in navigator) {
    if (wakeLock && !wakeLock.released) return;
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
  if (vibracionDescanso && 'vibrate' in navigator) {
    navigator.vibrate([300, 120, 300]);
  }

  if (sonidoDescanso) {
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
  }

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

function renderizarVisibilidadCronometro() {
  const barra = document.getElementById('barra-cronometro');
  const pildora = document.getElementById('pildora-descanso');
  const btnPausar = document.getElementById('btn-pausar-timer');
  const activo = tiempoFinMs > 0 || pausadoRestanteMs > 0;

  if (barra) barra.classList.toggle('hidden', !activo || timerMinimizado);
  if (pildora) pildora.classList.toggle('hidden', !activo || !timerMinimizado);
  if (btnPausar) btnPausar.textContent = pausadoRestanteMs > 0 ? 'Reanudar' : 'Pausar';
  document.body.classList.toggle('has-docked-timer', Boolean(activo && !timerMinimizado));
}

// Calcula siempre contra tiempoFinMs para no depender de ticks de setInterval
function actualizarCronometro() {
  if (tiempoFinMs <= 0 && pausadoRestanteMs <= 0) return;

  const restanteMs = pausadoRestanteMs > 0
    ? pausadoRestanteMs
    : Math.max(0, tiempoFinMs - Date.now());
  const restanteSeg = Math.ceil(restanteMs / 1000);
  const texto = formatearSegundos(restanteSeg);

  const textoTiempo = document.getElementById('tiempo-restante');
  const textoPildora = document.getElementById('tiempo-restante-pildora');
  const barraProgreso = document.getElementById('barra-progreso-descanso');

  if (textoTiempo) textoTiempo.textContent = texto;
  if (textoPildora) textoPildora.textContent = texto;
  if (barraProgreso) {
    const pct = Math.max(0, Math.min(100, (restanteMs / Math.max(1, duracionTotalMs)) * 100));
    barraProgreso.style.width = `${pct}%`;
  }

  if (pausadoRestanteMs <= 0 && restanteSeg <= 0) {
    // Detener antes de sonar evita alarmas duplicadas si coinciden eventos al volver
    detenerCronometro();
    emitirAlarmaFinDescanso();
  }
}

export function estaCronometroActivo() {
  return tiempoFinMs > 0 || pausadoRestanteMs > 0;
}

export function minimizarCronometro() {
  if (!estaCronometroActivo()) return;
  timerMinimizado = true;
  renderizarVisibilidadCronometro();
}

export function expandirCronometro() {
  if (!estaCronometroActivo()) return;
  timerMinimizado = false;
  renderizarVisibilidadCronometro();
  actualizarCronometro();
}

export function pausarReanudarCronometro() {
  if (!estaCronometroActivo()) return;
  obtenerAudioContext();

  if (pausadoRestanteMs > 0) {
    tiempoFinMs = Date.now() + pausadoRestanteMs;
    pausadoRestanteMs = 0;
    if (!intervaloTimer) {
      intervaloTimer = setInterval(actualizarCronometro, 300);
    }
  } else {
    pausadoRestanteMs = Math.max(1000, tiempoFinMs - Date.now());
    tiempoFinMs = 0;
    if (intervaloTimer) {
      clearInterval(intervaloTimer);
      intervaloTimer = null;
    }
  }
  renderizarVisibilidadCronometro();
  actualizarCronometro();
}

export function ajustarCronometro(deltaSegundos) {
  if (!estaCronometroActivo()) return;
  obtenerAudioContext();

  if (pausadoRestanteMs > 0) {
    pausadoRestanteMs = Math.max(1000, pausadoRestanteMs + deltaSegundos * 1000);
    if (pausadoRestanteMs > duracionTotalMs) duracionTotalMs = pausadoRestanteMs;
    actualizarCronometro();
    return;
  }

  tiempoFinMs += deltaSegundos * 1000;
  const restanteMs = tiempoFinMs - Date.now();
  if (restanteMs > duracionTotalMs) {
    duracionTotalMs = restanteMs;
  }
  actualizarCronometro();
}

export function iniciarCronometro(segundos = null) {
  detenerCronometro();
  obtenerAudioContext();

  const segsFinal = (segundos === null || segundos === undefined || Number.isNaN(Number(segundos)))
    ? descansoDefaultSec
    : Number(segundos);
  duracionTotalMs = Math.max(1000, segsFinal * 1000);
  tiempoFinMs = Date.now() + duracionTotalMs;
  pausadoRestanteMs = 0;
  timerMinimizado = false;
  renderizarVisibilidadCronometro();

  actualizarCronometro();
  intervaloTimer = setInterval(actualizarCronometro, 300);
}

export function detenerCronometro() {
  tiempoFinMs = 0;
  pausadoRestanteMs = 0;
  timerMinimizado = false;
  if (intervaloTimer) {
    clearInterval(intervaloTimer);
    intervaloTimer = null;
  }
  document.getElementById('rest-presets-drawer')?.classList.add('hidden');
  document.getElementById('btn-rest-presets')?.setAttribute('aria-expanded', 'false');
  renderizarVisibilidadCronometro();
}

export function initTimer({ debeMantenerPantalla = null } = {}) {
  if (typeof debeMantenerPantalla === 'function') {
    deberiaMantenerPantalla = debeMantenerPantalla;
  }
  document.getElementById('btn-saltar-timer')?.addEventListener('click', detenerCronometro);
  document.getElementById('btn-saltar-pildora')?.addEventListener('click', detenerCronometro);
  document.getElementById('btn-minimizar-timer')?.addEventListener('click', minimizarCronometro);
  document.getElementById('btn-expandir-timer')?.addEventListener('click', expandirCronometro);
  document.getElementById('btn-pausar-timer')?.addEventListener('click', pausarReanudarCronometro);
  document.getElementById('btn-rest-minus')?.addEventListener('click', () => ajustarCronometro(-15));
  document.getElementById('btn-rest-plus')?.addEventListener('click', () => ajustarCronometro(15));

  document.getElementById('btn-rest-presets')?.addEventListener('click', () => {
    const drawer = document.getElementById('rest-presets-drawer');
    const btn = document.getElementById('btn-rest-presets');
    if (!drawer) return;
    const abrir = drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !abrir);
    btn?.setAttribute('aria-expanded', String(abrir));
  });

  document.getElementById('rest-presets-drawer')?.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-rest-preset]');
    if (!pill) return;
    const segs = Number(pill.dataset.restPreset);
    if (segs > 0) {
      iniciarCronometro(segs);
    }
  });

  // Si el usuario vuelve a abrir la pantalla o la app, recalcula, dispara alarma y reactiva Wake Lock
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      actualizarCronometro();
      if (deberiaMantenerPantalla()) {
        activarPantallaEncendida();
      }
    }
  });
  window.addEventListener('focus', actualizarCronometro);
  window.addEventListener('pageshow', actualizarCronometro);
}