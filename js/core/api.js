import { AppState } from './state.js';
import { Storage } from './storage.js';

export async function peticionAPI(endpoint, metodo = 'GET', body = null) {
  const headers = {
    'Content-Type': 'application/json'
  };

  const teniaSesion = Boolean(AppState.token);
  if (teniaSesion) {
    headers['Authorization'] = `Bearer ${AppState.token}`;
  }

  const opciones = {
    method: metodo,
    headers
  };

  if (body && metodo !== 'GET') {
    opciones.body = JSON.stringify(body);
  }

  let respuesta;
  try {
    respuesta = await fetch(`./api/${endpoint}`, opciones);
  } catch (_) {
    throw new Error('Sin conexión con el servidor. Revisa tu internet.');
  }

  // Si el servidor responde algo que no es JSON (p. ej. una página de error), no explotar
  let datos = null;
  try {
    datos = await respuesta.json();
  } catch (_) {
    datos = null;
  }

  // Sesión vencida o cerrada desde otro dispositivo: volver a la pantalla de acceso
  if (respuesta.status === 401 && teniaSesion) {
    Storage.borrarSesion();
    AppState.token = null;
    AppState.usuario = null;
    AppState.perfilVistoId = null;
    window.dispatchEvent(new Event('sesion-expirada'));
  }

  if (!respuesta.ok) {
    throw new Error((datos && datos.error) || 'Error en la comunicación con el servidor');
  }

  return datos ?? {};
}
