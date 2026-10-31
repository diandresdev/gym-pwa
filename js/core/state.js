export const AppState = {
  usuario: null,
  token: null,
  perfilVistoId: null, // null = mi propia cuenta, número = ID de cuenta compartida

  esModoLectura() {
    return this.perfilVistoId !== null && Number(this.perfilVistoId) !== Number(this.usuario?.id);
  },

  obtenerTargetId() {
    return this.perfilVistoId || this.usuario?.id;
  }
};