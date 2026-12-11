const KEY_AUTH = 'gym_pwa_auth';
const KEY_COLA_OFFLINE = 'gym_cola_offline_v1';
const MAX_EDAD_RESPALDO_MS = 12 * 60 * 60 * 1000; // 12 horas

function obtenerFechaLima(ms = Date.now()) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date(ms));
  const mapa = Object.fromEntries(partes.map(p => [p.type, p.value]));
  return `${mapa.year}-${mapa.month}-${mapa.day}`;
}

export const Storage = {
  guardarSesion(token, usuario) {
    localStorage.setItem(KEY_AUTH, JSON.stringify({ token, usuario }));
  },

  obtenerSesion() {
    const raw = localStorage.getItem(KEY_AUTH);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        localStorage.removeItem(KEY_AUTH);
        return null;
      }
      return parsed;
    } catch (_) {
      localStorage.removeItem(KEY_AUTH);
      return null;
    }
  },

  borrarSesion() {
    localStorage.removeItem(KEY_AUTH);
  },

  // Guarda cada serie al instante en el celular por si se va el internet en el gym
  guardarEntrenoTemporal(usuarioId, datosSeries) {
    const ahora = Date.now();
    const inicioMs = Number(datosSeries?.inicioMs) || ahora;
    const payload = {
      ...datosSeries,
      inicioMs,
      fechaLima: datosSeries?.fechaLima || obtenerFechaLima(inicioMs)
    };
    localStorage.setItem(`gym_temp_workout_${usuarioId}`, JSON.stringify(payload));
  },

  obtenerEntrenoTemporal(usuarioId) {
    const clave = `gym_temp_workout_${usuarioId}`;
    const raw = localStorage.getItem(clave);
    if (!raw) return null;

    try {
      const respaldo = JSON.parse(raw);
      if (!respaldo || typeof respaldo !== 'object' || Array.isArray(respaldo)) {
        localStorage.removeItem(clave);
        return null;
      }
      const inicioMs = Number(respaldo?.inicioMs);
      const fechaLima = respaldo?.fechaLima;
      const ahora = Date.now();

      // Descartar si no tiene marca de tiempo, es de otro día (Lima) o superó 12 horas
      if (
        !inicioMs ||
        !fechaLima ||
        fechaLima !== obtenerFechaLima(ahora) ||
        ahora - inicioMs > MAX_EDAD_RESPALDO_MS
      ) {
        localStorage.removeItem(clave);
        return null;
      }

      return respaldo;
    } catch (_) {
      localStorage.removeItem(clave);
      return null;
    }
  },

  limpiarEntrenoTemporal(usuarioId) {
    localStorage.removeItem(`gym_temp_workout_${usuarioId}`);
  },

  obtenerColaOffline(usuarioId = null) {
    try {
      const raw = localStorage.getItem(KEY_COLA_OFFLINE);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        localStorage.removeItem(KEY_COLA_OFFLINE);
        return [];
      }
      const valida = parsed.filter(item => item && typeof item === 'object' && item.sesion_id);
      if (usuarioId !== null && usuarioId !== undefined) {
        return valida.filter(item => Number(item.usuario_id) === Number(usuarioId));
      }
      return valida;
    } catch (_) {
      try {
        localStorage.removeItem(KEY_COLA_OFFLINE);
      } catch (_) {}
      return [];
    }
  },

  encolarSesionOffline(payloadSesion) {
    if (!payloadSesion || typeof payloadSesion !== 'object' || !payloadSesion.sesion_id || !payloadSesion.usuario_id) {
      return [];
    }
    try {
      const cola = this.obtenerColaOffline();
      const yaExiste = cola.some(item =>
        String(item.sesion_id) === String(payloadSesion.sesion_id)
        && Number(item.usuario_id) === Number(payloadSesion.usuario_id)
      );
      if (!yaExiste) {
        cola.push({
          ...payloadSesion,
          encolada_en: payloadSesion.encolada_en || Date.now()
        });
        localStorage.setItem(KEY_COLA_OFFLINE, JSON.stringify(cola));
      }
      return cola;
    } catch (_) {
      return [];
    }
  },

  eliminarSesionDeCola(sesionId) {
    if (!sesionId) return [];
    try {
      const filtrada = this.obtenerColaOffline().filter(
        item => String(item.sesion_id) !== String(sesionId)
      );
      if (!filtrada.length) {
        localStorage.removeItem(KEY_COLA_OFFLINE);
      } else {
        localStorage.setItem(KEY_COLA_OFFLINE, JSON.stringify(filtrada));
      }
      return filtrada;
    } catch (_) {
      return [];
    }
  }
};
