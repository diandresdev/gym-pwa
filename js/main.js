import { AppState } from './core/state.js';
import { Storage } from './core/storage.js';
import { initAuth, aplicarTema } from './modules/auth.js';
import { initEjercicios, cargarEjercicios } from './modules/ejercicios.js';
import { initRutinas, cargarRutinas } from './modules/rutinas.js';
import { initTimer } from './modules/timer.js';
import { initEntreno, verificarEntrenoPendiente } from './modules/entreno.js';
import { initProgreso, actualizarGrafico } from './modules/progreso.js';
import { initCompartir, cargarDatosCompartidos } from './modules/compartir.js';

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
  const secciones = ['entrenar', 'historial', 'ejercicios', 'perfil'];
  const titulos = {
    entrenar: 'Entreno',
    historial: 'Historial',
    ejercicios: 'Ejercicios',
    perfil: 'Perfil'
  };

  botonesNav.forEach(btn => {
    btn.addEventListener('click', () => {
      botonesNav.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const destino = btn.dataset.sec;
      secciones.forEach(sec => {
        const el = document.getElementById(`sec-${sec}`);
        if (el) el.classList.toggle('hidden', sec !== destino);
      });

      const headerTitulo = document.getElementById('header-titulo');
      if (headerTitulo && titulos[destino]) {
        headerTitulo.textContent = titulos[destino];
      }

      if (destino === 'historial') {
        actualizarGrafico();
      }
    });
  });
}

// Inicialización de la App
document.addEventListener('DOMContentLoaded', () => {
  configurarNavegacion();
  initAuth(mostrarPantallaPrincipal);
  initEjercicios();
  initRutinas();
  initTimer();
  initEntreno();
  initProgreso();
  initCompartir(recargarDatosApp);

  const sesionGuardada = Storage.obtenerSesion();
  if (sesionGuardada && sesionGuardada.token && sesionGuardada.usuario) {
    AppState.token = sesionGuardada.token;
    AppState.usuario = sesionGuardada.usuario;
    AppState.perfilVistoId = sesionGuardada.usuario.id;
    aplicarTema(sesionGuardada.usuario.tema_oscuro);
    mostrarPantallaPrincipal();
  }
}); // <-- Aquí se cerró correctamente el DOMContentLoaded

// Registro del Service Worker y Gatillo de Actualización Automática
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then((registration) => {
        console.log('ServiceWorker registrado con éxito');
        registration.update();
      })
      .catch((err) => {
        console.log('Error al registrar ServiceWorker: ', err);
      });
  });

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!refreshing) {
      refreshing = true;
      window.location.reload();
    }
  });
}