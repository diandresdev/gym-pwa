import { AppState } from './state.js';
import { Storage } from './storage.js';

const TIMEOUT_API_MS = 10000;
const TTL_CSV_MS = 15000;
const cacheCSV = new Map();

export function invalidarCacheCSV(targetId = null) {
  if (targetId !== null && targetId !== undefined) {
    cacheCSV.delete(String(targetId));
    return;
  }
  cacheCSV.clear();
}

export async function obtenerCSVCompartido(targetId, { forzar = false } = {}) {
  const clave = String(targetId || '');
  if (!clave) return [];

  const entrada = cacheCSV.get(clave);
  const ahora = Date.now();
  if (!forzar && entrada) {
    if (entrada.promesa) return entrada.promesa;
    if (Array.isArray(entrada.datos) && (ahora - entrada.ts) < TTL_CSV_MS) {
      return entrada.datos;
    }
  }

  const promesa = peticionAPI(`progreso.php?accion=csv&usuario_id=${clave}`)
    .then((filas) => {
      const lista = Array.isArray(filas) ? filas : [];
      cacheCSV.set(clave, { datos: lista, ts: Date.now(), promesa: null });
      return lista;
    })
    .catch((err) => {
      cacheCSV.delete(clave);
      throw err;
    });

  cacheCSV.set(clave, { datos: null, ts: ahora, promesa });
  return promesa;
}

export async function peticionAPI(endpoint, metodo = 'GET', body = null) {
  const headers = {
    'Content-Type': 'application/json'
  };

  const habiaSesionActiva = Boolean(AppState.token);
  if (AppState.token) {
    headers['Authorization'] = `Bearer ${AppState.token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_API_MS);

  const opciones = {
    method: metodo,
    headers,
    signal: controller.signal
  };

  if (body && metodo !== 'GET') {
    opciones.body = JSON.stringify(body);
  }

  let respuesta;
  try {
    respuesta = await fetch(`./api/${endpoint}`, opciones);
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error('Tiempo de espera agotado. Revisa tu conexión.');
      timeoutErr.esErrorRed = true;
      timeoutErr.esTimeout = true;
      throw timeoutErr;
    }
    const netErr = new Error(err?.message || 'Error de conexión con el servidor.');
    netErr.esErrorRed = true;
    throw netErr;
  } finally {
    clearTimeout(timeoutId);
  }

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
    invalidarCacheCSV();
    Storage.borrarSesion();
    AppState.usuario = null;
    AppState.token = null;
    AppState.perfilVistoId = null;
    window.dispatchEvent(new CustomEvent('gym:sesion-expirada', { detail: { mensaje } }));
    const authErr = new Error(mensaje);
    authErr.status = 401;
    throw authErr;
  }

  if (!respuesta.ok) {
    const httpErr = new Error(datos.error || 'Error en la comunicación con el servidor');
    httpErr.status = respuesta.status;
    throw httpErr;
  }

  if (metodo !== 'GET' && /^(entreno|progreso|importar|ejercicios)\.php/.test(endpoint)) {
    invalidarCacheCSV();
  }

  return datos;
}
