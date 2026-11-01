import { AppState } from './core/state.js';
import { Storage } from './core/storage.js';
import { initAuth, aplicarTema } from './modules/auth.js';
import { initEjercicios, cargarEjercicios } from './modules/ejercicios.js';
import { initRutinas, cargarRutinas } from './modules/rutinas.js';
import { initTimer } from './modules/timer.js';
import { initEntreno, verificarEntrenoPendiente } from './modules/entreno.js';
import { initProgreso, actualizarGrafico } from './modules/progreso.js';
import { initCompartir, cargarDatosCompartidos } from './modules/compartir.js';
import { initImportar } from './modules/importar.js';

export async function recargarDatosApp() {
  await cargarDatosCompartidos();
  await cargarEjercicios();
  await cargarRutinas();
  await verificarEntrenoPendiente();
  await actualizarGrafico();
}

async function mostrarPantallaPrincipal() {
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('app-view').classList.remove('hidden');
  document.getElementById('nav-inferior').classList.remove('hidden');
  document.getElementById('saludo-usuario').textContent = `Hola, ${AppState.usuario.nombre}`;
  await recargarDatosApp();
}

function configurarNavegacion() {
  const botonesNav = document.querySelectorAll('.nav-item');
  const secciones = ['entrenar', 'rutinas', 'ejercicios', 'progreso'];

  botonesNav.forEach(btn => {
    btn.addEventListener('click', () => {
      botonesNav.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const destino = btn.dataset.sec;
      secciones.forEach(sec => {
        const el = document.getElementById(`sec-${sec}`);
        el.classList.toggle('hidden', sec !== destino);
      });

      if (destino === 'progreso') {
        actualizarGrafico();
      }
    });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  configurarNavegacion();
  initAuth(mostrarPantallaPrincipal);
  initEjercicios();
  initRutinas();
  initTimer();
  initEntreno();
  initProgreso();
  initCompartir(recargarDatosApp);
  initImportar(recargarDatosApp);

  // Si el servidor dice que la sesión ya no vale, volver al login
  window.addEventListener('sesion-expirada', () => {
    document.getElementById('app-view').classList.add('hidden');
    document.getElementById('nav-inferior').classList.add('hidden');
    document.getElementById('auth-view').classList.remove('hidden');
    const msg = document.getElementById('auth-mensaje');
    if (msg) msg.textContent = 'Tu sesión expiró. Inicia sesión de nuevo.';
  });

  const sesionGuardada = Storage.obtenerSesion();
  if (sesionGuardada && sesionGuardada.token && sesionGuardada.usuario) {
    AppState.token = sesionGuardada.token;
    AppState.usuario = sesionGuardada.usuario;
    AppState.perfilVistoId = sesionGuardada.usuario.id;
    aplicarTema(sesionGuardada.usuario.tema_oscuro);
    mostrarPantallaPrincipal().catch(() => {});
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
});