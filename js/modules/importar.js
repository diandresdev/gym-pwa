import { peticionAPI } from '../core/api.js';

const MAX_BYTES = 1024 * 1024; // 1 MB

export function initImportar(alTerminar) {
  const input = document.getElementById('archivo-importar');
  if (!input) return;

  input.addEventListener('change', async () => {
    const archivo = input.files[0];
    input.value = ''; // permite volver a elegir el mismo archivo
    if (!archivo) return;

    if (archivo.size > MAX_BYTES) {
      alert('El archivo es muy grande (máximo 1 MB).');
      return;
    }

    let contenido;
    try {
      contenido = JSON.parse(await archivo.text());
    } catch (_) {
      alert('El archivo no es un JSON válido.');
      return;
    }

    try {
      const res = await peticionAPI('importar.php', 'POST', contenido);
      const r = res.resumen || {};
      let msg = `Importación completada.\nEjercicios nuevos: ${r.ejercicios_nuevos ?? 0}\nRutinas nuevas: ${r.rutinas_nuevas ?? 0}\nEjercicios asignados a rutinas: ${r.asignaciones ?? 0}`;
      if (res.avisos && res.avisos.length) {
        msg += `\n\nAvisos:\n- ${res.avisos.join('\n- ')}`;
      }
      alert(msg);
      await alTerminar();
    } catch (err) {
      alert(err.message);
    }
  });
}
