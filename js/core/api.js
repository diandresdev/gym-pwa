import { AppState } from './state.js';
import { Storage } from './storage.js';

export async function peticionAPI(endpoint, metodo = 'GET', body = null) {
  const headers = {
    'Content-Type': 'application/json'
  };

  const habiaSesionActiva = Boolean(AppState.token);
  if (AppState.token) {
    headers['Authorization'] = `Bearer ${AppState.token}`;
  }

  const opciones = {
    method: metodo,
    headers
  };

  if (body && metodo !== 'GET') {
    opciones.body = JSON.stringify(body);
  }

  const respuesta = await fetch(`./api/${endpoint}`, opciones);

  let datos = {};
  try {
    datos = await respuesta.json();
  } catch (_) {
    datos = {};
  }

  const esAuthPublico = endpoint.startsWith('auth.php')
    && body
    && ['login', 'registro', 'recuperar'].includes(body.accion);

  if (respuesta.status === 401 && habiaSesionActiva && !esAuthPublico) {
    const mensaje = datos.error || 'Tu sesión ha expirado. Inicia sesión nuevamente.';
    Storage.borrarSesion();
    AppState.usuario = null;
    AppState.token = null;
    AppState.perfilVistoId = null;
    window.dispatchEvent(new CustomEvent('gym:sesion-expirada', { detail: { mensaje } }));
    throw new Error(mensaje);
  }

  if (!respuesta.ok) {
    throw new Error(datos.error || 'Error en la comunicación con el servidor');
  }

  return datos;
}
