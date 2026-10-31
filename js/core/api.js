import { AppState } from './state.js';

export async function peticionAPI(endpoint, metodo = 'GET', body = null) {
  const headers = {
    'Content-Type': 'application/json'
  };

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
  const datos = await respuesta.json();

  if (!respuesta.ok) {
    throw new Error(datos.error || 'Error en la comunicación con el servidor');
  }

  return datos;
}