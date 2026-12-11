import { AppState } from './core/state.js';
import { Storage } from './core/storage.js';
import { peticionAPI } from './core/api.js';
import { initAuth, aplicarTema, cargarPerfilV2, manejarSesionExpirada } from './modules/auth.js';
import { initEjercicios, cargarEjercicios } from './modules/ejercicios.js';
import { initRutinas, cargarRutinas, hidratarRutinasDesdeCache } from './modules/rutinas.js';
import { initTimer, establecerPreferenciasTimer, obtenerPreferenciasTimer } from './modules/timer.js';
import { initEntreno, verificarEntrenoPendiente, hayEntrenoActivo, sincronizarColaOffline, actualizarIndicadorColaOffline } from './modules/entreno.js';
import { initProgreso, actualizarGrafico } from './modules/progreso.js';
import { initCompartir, cargarDatosCompartidos } from './modules/compartir.js';

let seccionActiva = 'entrenar';
let sheetStack = [];
let sheetOnMountActual = null;
let devModeActivo = false;
let deferredInstallPrompt = null;

function esAppInstaladaStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function esDispositivoIOS() {
  return (/iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
    && !window.MSStream;
}

function sincronizarBotonesInstalacion() {
  const oculto = esAppInstaladaStandalone() || (!deferredInstallPrompt && !esDispositivoIOS());
  document.getElementById('btn-instalar-auth')?.classList.toggle('hidden', oculto);
  document.getElementById('btn-instalar-perfil')?.classList.toggle('hidden', oculto);
}

function abrirSheetInstruccionesIOS() {
  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Instalar en tu iPhone o iPad</h3>
    <p class="muted" style="margin-bottom: 14px;">Agrega GymTrack a tu pantalla de inicio en 2 pasos desde Safari:</p>
    <div class="ios-install-steps">
      <div class="ios-install-step">
        <span class="ios-install-num">1</span>
        <span>Toca el botón <strong>Compartir</strong> (ícono de cuadrado con flecha hacia arriba).</span>
      </div>
      <div class="ios-install-step">
        <span class="ios-install-num">2</span>
        <span>Desliza hacia abajo y elige <strong>"Agregar a pantalla de inicio"</strong>.</span>
      </div>
    </div>
    <button type="button" class="btn" id="ios-install-cerrar">Entendido</button>
  `;
  openSheet(html, (content) => {
    content.querySelector('#ios-install-cerrar')?.addEventListener('click', closeSheet);
  });
}

async function manejarClickInstalarApp() {
  if (esAppInstaladaStandalone()) {
    sincronizarBotonesInstalacion();
    return;
  }

  if (deferredInstallPrompt) {
    try {
      await deferredInstallPrompt.prompt();
      const resultado = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      sincronizarBotonesInstalacion();
      if (resultado?.outcome === 'accepted') {
        mostrarToast('¡Instalación iniciada!', 'success');
      }
    } catch (_) {
      sincronizarBotonesInstalacion();
    }
    return;
  }

  if (esDispositivoIOS()) {
    abrirSheetInstruccionesIOS();
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  sincronizarBotonesInstalacion();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  sincronizarBotonesInstalacion();
  mostrarToast('¡GymTrack instalada en tu dispositivo!', 'success');
});

export function mostrarToast(mensaje, tipo = 'info') {
  const container = document.getElementById('gt-toast-container');
  if (!container || !mensaje) return;

  const toast = document.createElement('div');
  toast.className = `gt-toast gt-toast-${tipo}`;
  toast.textContent = String(mensaje);
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('gt-toast-out');
    setTimeout(() => toast.remove(), 220);
  }, 2500);
}

function sincronizarBarraSheet() {
  const btnBack = document.getElementById('gt-sheet-back');
  if (btnBack) {
    btnBack.classList.toggle('hidden', sheetStack.length === 0);
  }
}

export function estaSheetAbierto() {
  const backdrop = document.getElementById('gt-sheet-backdrop');
  return Boolean(backdrop && !backdrop.classList.contains('hidden'));
}

export function openSheet(html, onMount = null) {
  const backdrop = document.getElementById('gt-sheet-backdrop');
  const content = document.getElementById('gt-sheet-content');
  const sheet = document.getElementById('gt-sheet');
  if (!backdrop || !content) return;

  if (!estaSheetAbierto()) {
    sheetStack = [];
  } else if (content.innerHTML) {
    sheetStack.push({ html: content.innerHTML, onMount: sheetOnMountActual });
  }

  content.innerHTML = html;
  sheetOnMountActual = typeof onMount === 'function' ? onMount : null;
  backdrop.classList.remove('hidden');
  sincronizarBarraSheet();
  inicializarTogglesPassword(content);
  if (sheetOnMountActual) sheetOnMountActual(content);
  content.scrollTop = 0;
  if (sheet) sheet.scrollTop = 0;
}

export function goBackSheet() {
  const anterior = sheetStack.pop();
  if (!anterior) {
    closeSheet();
    return;
  }
  const content = document.getElementById('gt-sheet-content');
  const sheet = document.getElementById('gt-sheet');
  if (!content) return;

  content.innerHTML = anterior.html;
  sheetOnMountActual = anterior.onMount || null;
  sincronizarBarraSheet();
  inicializarTogglesPassword(content);
  if (sheetOnMountActual) sheetOnMountActual(content);
  content.scrollTop = 0;
  if (sheet) sheet.scrollTop = 0;
}

export function closeSheet() {
  const backdrop = document.getElementById('gt-sheet-backdrop');
  const content = document.getElementById('gt-sheet-content');
  if (backdrop) backdrop.classList.add('hidden');
  if (content) content.innerHTML = '';
  sheetStack = [];
  sheetOnMountActual = null;
  sincronizarBarraSheet();
}

function inicializarTogglesPassword(root = document.body) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('input[type="password"]:not([data-pw-toggle])').forEach(input => {
    input.setAttribute('data-pw-toggle', '1');
    const wrap = document.createElement('div');
    wrap.className = 'pw-field-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pw-toggle-btn';
    btn.textContent = 'Mostrar';
    btn.setAttribute('aria-label', 'Mostrar u ocultar contraseña');
    btn.setAttribute('aria-pressed', 'false');

    btn.addEventListener('click', () => {
      const estabaOculto = input.type === 'password';
      input.type = estabaOculto ? 'text' : 'password';
      btn.textContent = estabaOculto ? 'Ocultar' : 'Mostrar';
      btn.setAttribute('aria-pressed', String(estabaOculto));
    });

    wrap.appendChild(btn);
  });
}

function configurarBottomSheet() {
  const backdrop = document.getElementById('gt-sheet-backdrop');
  const btnBack = document.getElementById('gt-sheet-back');
  const btnClose = document.getElementById('gt-sheet-close');

  btnBack?.addEventListener('click', goBackSheet);
  btnClose?.addEventListener('click', closeSheet);
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) closeSheet();
  });
}

function activarSeccion(destino) {
  const secciones = ['entrenar', 'historial', 'ejercicios', 'perfil'];

  if (!secciones.includes(destino)) return;
  seccionActiva = destino;

  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.sec === destino);
  });

  secciones.forEach(sec => {
    const el = document.getElementById(`sec-${sec}`);
    if (el) el.classList.toggle('hidden', sec !== destino);
  });

  if (destino === 'historial') {
    actualizarGrafico();
  } else if (destino === 'perfil') {
    cargarPerfilV2();
    renderizarPanelDesarrollador();
  }
}

function configurarNavegacion() {
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      activarSeccion(btn.dataset.sec);
    });
  });
}

function asegurarSentinelHistorial() {
  if (!history.state || !history.state.gtNav) {
    history.pushState({ gtNav: true }, '');
  }
}

function configurarProteccionNavegacion() {
  asegurarSentinelHistorial();

  window.addEventListener('popstate', () => {
    const overlayEntreno = document.getElementById('active-workout-overlay');
    const appVisible = !document.getElementById('app-view')?.classList.contains('hidden');

    if (estaSheetAbierto()) {
      goBackSheet();
      asegurarSentinelHistorial();
      return;
    }

    if (appVisible && overlayEntreno && !overlayEntreno.classList.contains('hidden')) {
      document.getElementById('btn-minimizar-entreno')?.click();
      asegurarSentinelHistorial();
      return;
    }

    if (appVisible && seccionActiva !== 'entrenar') {
      activarSeccion('entrenar');
      asegurarSentinelHistorial();
      return;
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (hayEntrenoActivo()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}

function renderizarPanelDesarrollador() {
  const switchBtn = document.getElementById('btn-toggle-dev-mode');
  const panel = document.getElementById('perfil-dev-panel');
  const info = document.getElementById('perfil-dev-info');
  if (!switchBtn || !panel || !info) return;

  switchBtn.classList.toggle('active', devModeActivo);
  switchBtn.setAttribute('aria-checked', String(devModeActivo));
  panel.classList.toggle('hidden', !devModeActivo);

  if (!devModeActivo) return;

  const prefs = obtenerPreferenciasTimer();
  const uid = AppState.usuario?.id;
  const tieneRespaldo = uid ? Boolean(localStorage.getItem(`gym_temp_workout_${uid}`)) : false;
  const tieneHorarioFlex = Boolean(localStorage.getItem(`gym_semana_flexible_${AppState.obtenerTargetId()}`));
  const schemaListo = AppState.schemaPerfilListo === undefined ? 'Sin verificar' : (AppState.schemaPerfilListo ? 'Migración 002 aplicada' : 'Modo compatible (faltan columnas 002)');

  info.innerHTML = `
    <div class="perfil-dev-item"><span>Usuario activo</span><strong>#${AppState.usuario?.id ?? '--'}</strong></div>
    <div class="perfil-dev-item"><span>Perfil visto</span><strong>#${AppState.obtenerTargetId() ?? '--'} (${AppState.esModoLectura() ? 'Lectura' : 'Propio'})</strong></div>
    <div class="perfil-dev-item"><span>Tema</span><strong>${document.documentElement.getAttribute('data-theme') === 'light' ? 'Claro' : 'Oscuro'}</strong></div>
    <div class="perfil-dev-item"><span>Descanso / Sonido / Vibración</span><strong>${prefs.descansoDefaultSec}s / ${prefs.sonidoDescanso ? 'Sí' : 'No'} / ${prefs.vibracionDescanso ? 'Sí' : 'No'}</strong></div>
    <div class="perfil-dev-item"><span>Borrador entreno / Horario flex</span><strong>${tieneRespaldo ? 'Activo' : 'Vacío'} / ${tieneHorarioFlex ? 'Personalizado' : 'Base'}</strong></div>
    <div class="perfil-dev-item"><span>Esquema usuarios</span><strong>${schemaListo}</strong></div>
  `;
}

function configurarAccionesPerfilExtra() {
  document.getElementById('btn-perfil-exportar-csv')?.addEventListener('click', () => {
    document.getElementById('btn-descargar-csv')?.click();
  });

  document.getElementById('btn-perfil-importar-json')?.addEventListener('click', () => {
    if (AppState.esModoLectura()) return;
    document.getElementById('jsonFileInput')?.click();
  });

  document.getElementById('btn-toggle-dev-mode')?.addEventListener('click', () => {
    devModeActivo = !devModeActivo;
    renderizarPanelDesarrollador();
  });

  document.getElementById('btn-volver-mi-cuenta')?.addEventListener('click', async () => {
    const selector = document.getElementById('selector-perfil');
    if (selector && AppState.usuario) {
      selector.value = String(AppState.usuario.id);
      AppState.perfilVistoId = Number(AppState.usuario.id);
      await recargarDatosApp();
    }
  });

  document.getElementById('btn-instalar-auth')?.addEventListener('click', manejarClickInstalarApp);
  document.getElementById('btn-instalar-perfil')?.addEventListener('click', manejarClickInstalarApp);

  const mqlStandalone = window.matchMedia('(display-mode: standalone)');
  mqlStandalone.addEventListener?.('change', sincronizarBotonesInstalacion);
  window.addEventListener('gym:sync-install-ui', sincronizarBotonesInstalacion);
  sincronizarBotonesInstalacion();
}

export async function recargarDatosApp({ perfilPrefetch = null } = {}) {
  actualizarIndicadorColaOffline();
  if (navigator.onLine) {
    await sincronizarColaOffline({ silencioso: true });
  }
  await Promise.allSettled([
    cargarDatosCompartidos(),
    verificarEntrenoPendiente()
  ]);
  await Promise.allSettled([
    cargarEjercicios(),
    cargarRutinas(),
    actualizarGrafico(),
    cargarPerfilV2(perfilPrefetch)
  ]);
  actualizarIndicadorColaOffline();
  renderizarPanelDesarrollador();
}

function ocultarSplash() {
  document.getElementById('app-splash')?.classList.add('hidden');
}

async function mostrarPantallaPrincipal(perfilPrefetch = null) {
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('app-view').classList.remove('hidden');
  document.getElementById('nav-inferior').classList.remove('hidden');
  document.getElementById('saludo-usuario').textContent = AppState.usuario.nombre || 'Usuario';

  establecerPreferenciasTimer({
    descansoDefaultSec: AppState.usuario?.descanso_default_sec ?? 90,
    sonidoDescanso: AppState.usuario?.sonido_descanso ?? true,
    vibracionDescanso: AppState.usuario?.vibracion_descanso ?? true
  });

  activarSeccion('entrenar');
  hidratarRutinasDesdeCache(AppState.obtenerTargetId());
  sincronizarBotonesInstalacion();
  ocultarSplash();
  asegurarSentinelHistorial();
  await recargarDatosApp({ perfilPrefetch });
}

// Inicialización de la App
document.addEventListener('DOMContentLoaded', async () => {
  configurarBottomSheet();
  configurarNavegacion();
  configurarProteccionNavegacion();
  configurarAccionesPerfilExtra();
  inicializarTogglesPassword(document.body);

  initAuth(mostrarPantallaPrincipal);
  initEjercicios();
  initRutinas();
  initTimer({ debeMantenerPantalla: hayEntrenoActivo });
  initEntreno();
  initProgreso();
  initCompartir(recargarDatosApp);

  window.addEventListener('gym:entreno-guardado', () => {
    cargarPerfilV2();
    renderizarPanelDesarrollador();
  });

  window.addEventListener('gym:plantilla-cargada', async () => {
    await cargarEjercicios();
    await actualizarGrafico();
  });

  window.addEventListener('gym:cola-sincronizada', async () => {
    await Promise.allSettled([
      cargarEjercicios(),
      cargarRutinas(),
      actualizarGrafico(),
      cargarPerfilV2()
    ]);
    renderizarPanelDesarrollador();
  });

  window.addEventListener('online', () => {
    sincronizarColaOffline({ silencioso: false });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      sincronizarColaOffline({ silencioso: true });
    }
  });

  document.querySelectorAll('[data-sync-cola-btn]').forEach(btn => {
    btn.addEventListener('click', () => {
      sincronizarColaOffline({ silencioso: false });
    });
  });

  window.addEventListener('gym:sesion-expirada', (e) => {
    closeSheet();
    ocultarSplash();
    manejarSesionExpirada(e.detail?.mensaje);
    actualizarIndicadorColaOffline();
  });

  const sesionGuardada = Storage.obtenerSesion();
  if (sesionGuardada && sesionGuardada.token && sesionGuardada.usuario) {
    AppState.token = sesionGuardada.token;
    AppState.usuario = sesionGuardada.usuario;
    AppState.perfilVistoId = sesionGuardada.usuario.id;
    aplicarTema(sesionGuardada.usuario.tema_oscuro);

    try {
      const resPerfil = await peticionAPI('auth.php?accion=perfil');
      if (resPerfil?.usuario) {
        AppState.usuario = resPerfil.usuario;
        Storage.guardarSesion(AppState.token, resPerfil.usuario);
        aplicarTema(resPerfil.usuario.tema_oscuro);
      }
      await mostrarPantallaPrincipal(resPerfil);
    } catch (_) {
      // Si dio 401, el interceptor ya disparó gym:sesion-expirada y borró el token
      if (!AppState.token) {
        ocultarSplash();
        return;
      }
      // Modo offline o error temporal: abrir con sesión guardada y caché local
      await mostrarPantallaPrincipal();
    }
  } else {
    document.getElementById('auth-view')?.classList.remove('hidden');
    sincronizarBotonesInstalacion();
    ocultarSplash();
  }
});

// Registro del Service Worker y Gatillo de Actualización Automática
if ('serviceWorker' in navigator) {
  let swRegistration = null;
  let refreshing = false;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then((registration) => {
        swRegistration = registration;
        console.log('ServiceWorker registrado con éxito');
        registration.update();
      })
      .catch((err) => {
        console.log('Error al registrar ServiceWorker: ', err);
      });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && swRegistration) {
      swRegistration.update().catch(() => {});
    }
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!refreshing) {
      refreshing = true;
      window.location.reload();
    }
  });
}
