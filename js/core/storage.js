const KEY_AUTH = 'gym_pwa_auth';

export const Storage = {
  guardarSesion(token, usuario) {
    localStorage.setItem(KEY_AUTH, JSON.stringify({ token, usuario }));
  },

  obtenerSesion() {
    const raw = localStorage.getItem(KEY_AUTH);
    return raw ? JSON.parse(raw) : null;
  },

  borrarSesion() {
    localStorage.removeItem(KEY_AUTH);
  },

  // Guarda cada serie al instante en el celular por si se va el internet en el gym
  guardarEntrenoTemporal(usuarioId, datosSeries) {
    localStorage.setItem(`gym_temp_workout_${usuarioId}`, JSON.stringify(datosSeries));
  },

  obtenerEntrenoTemporal(usuarioId) {
    const raw = localStorage.getItem(`gym_temp_workout_${usuarioId}`);
    return raw ? JSON.parse(raw) : null;
  },

  limpiarEntrenoTemporal(usuarioId) {
    localStorage.removeItem(`gym_temp_workout_${usuarioId}`);
  }
};