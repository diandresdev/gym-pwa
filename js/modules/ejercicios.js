import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escapeHTML as esc } from '../core/utils.js';

export async function cargarEjercicios() {
  const targetId = AppState.obtenerTargetId();
  const ejercicios = await peticionAPI(`ejercicios.php?usuario_id=${targetId}`);
  const soloLectura = AppState.esModoLectura();

  // Ocultar formularios de creación/importación si está en modo lectura
  document.querySelectorAll('#sec-ejercicios [data-edicion]').forEach(c => {
    c.classList.toggle('hidden', soloLectura);
  });

  const contenedor = document.getElementById('lista-ejercicios');
  const selectAsignar = document.getElementById('asig-ejercicio');
  const selectGrafico = document.getElementById('filtro-ejercicio-grafico');

  if (!ejercicios.length) {
    contenedor.innerHTML = `<div class="card"><p class="muted">No hay ejercicios registrados aún.</p></div>`;
    selectAsignar.innerHTML = `<option value="">Crea un ejercicio primero</option>`;
    selectGrafico.innerHTML = `<option value="">Sin ejercicios</option>`;
    return;
  }

  contenedor.innerHTML = ejercicios.map(ej => `
    <div class="card" style="display: flex; justify-content: space-between; align-items: center; padding: 14px 18px;">
      <div>
        <strong>${esc(ej.nombre)}</strong>
        <p class="muted">${esc(ej.grupo_muscular)}${ej.equipo ? ' · ' + esc(ej.equipo) : ''}</p>
      </div>
      ${!soloLectura ? `<button class="btn btn-outline btn-sm" data-del-ej="${esc(ej.id)}">Borrar</button>` : ''}
    </div>
  `).join('');

  const opcionesHTML = ejercicios.map(ej => `<option value="${esc(ej.id)}">${esc(ej.nombre)} (${esc(ej.grupo_muscular)})</option>`).join('');
  selectAsignar.innerHTML = opcionesHTML;
  selectGrafico.innerHTML = opcionesHTML;

  // Eventos para borrar ejercicio
  contenedor.querySelectorAll('[data-del-ej]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('¿Borrar este ejercicio?\n\nSe borrará TAMBIÉN todo su historial de series y se quitará de tus rutinas. No se puede deshacer.')) return;
      try {
        await peticionAPI('ejercicios.php', 'POST', {
          accion: 'eliminar',
          id: btn.dataset.delEj
        });
        await cargarEjercicios();
      } catch (err) {
        alert(err.message);
      }
    });
  });
}

export function initEjercicios() {
  document.getElementById('btn-crear-ejercicio').addEventListener('click', async () => {
    const inputNombre = document.getElementById('ej-nombre');
    const selectGrupo = document.getElementById('ej-grupo');
    const selectEquipo = document.getElementById('ej-equipo');
    const nombre = inputNombre.value.trim();

    if (!nombre) return;

    try {
      await peticionAPI('ejercicios.php', 'POST', {
        accion: 'crear',
        nombre,
        grupo_muscular: selectGrupo.value,
        equipo: selectEquipo ? selectEquipo.value : 'Peso libre'
      });
      inputNombre.value = '';
      await cargarEjercicios();
    } catch (err) {
      alert(err.message);
    }
  });
}
