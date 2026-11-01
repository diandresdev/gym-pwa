import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escapeHTML as esc } from '../core/utils.js';

const DIAS_NOMBRES = {
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
  7: 'Domingo'
};

export async function cargarRutinas() {
  const targetId = AppState.obtenerTargetId();
  const rutinas = await peticionAPI(`rutinas.php?usuario_id=${targetId}`);
  const soloLectura = AppState.esModoLectura();

  // Ocultar tarjetas de edición si vemos el perfil de otra persona
  const cardsEdicion = document.querySelectorAll('#sec-rutinas > .card');
  cardsEdicion.forEach(c => c.classList.toggle('hidden', soloLectura));

  const selectRutina = document.getElementById('asig-rutina');
  const contenedor = document.getElementById('lista-rutinas');

  if (!rutinas.length) {
    selectRutina.innerHTML = `<option value="">Crea un día de rutina primero</option>`;
    contenedor.innerHTML = `<div class="card"><p class="muted">No hay rutinas configuradas.</p></div>`;
    return;
  }

  selectRutina.innerHTML = rutinas.map(r => 
    `<option value="${esc(r.id)}">${DIAS_NOMBRES[r.dia_semana]} - ${esc(r.nombre)}</option>`
  ).join('');

  contenedor.innerHTML = rutinas.map(r => {
    const listaEj = r.ejercicios.length
      ? r.ejercicios.map(e => `
          <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-top: 1px solid var(--border);">
            <div>
              <span>${esc(e.nombre)}</span>
              <span class="muted" style="margin-left: 6px;">(${esc(e.series_objetivo)} series)</span>
            </div>
            ${!soloLectura ? `<button class="btn btn-outline btn-sm" data-quitar-asig="${esc(e.asignacion_id)}">✕</button>` : ''}
          </div>
        `).join('')
      : `<p class="muted" style="margin-top: 8px;">Sin ejercicios asignados</p>`;

    return `
      <div class="card">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <div>
            <span class="muted">${DIAS_NOMBRES[r.dia_semana]}</span>
            <h3>${esc(r.nombre)}</h3>
          </div>
          ${!soloLectura ? `<button class="btn btn-outline btn-sm" data-del-rutina="${esc(r.id)}">Eliminar</button>` : ''}
        </div>
        ${listaEj}
      </div>
    `;
  }).join('');

  contenedor.querySelectorAll('[data-del-rutina]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('¿Eliminar este día de rutina?\n\nSe quitarán sus ejercicios asignados. Tu historial de series no se borra.')) return;
      try {
        await peticionAPI('rutinas.php', 'POST', {
          accion: 'eliminar_rutina',
          rutina_id: btn.dataset.delRutina
        });
        await cargarRutinas();
      } catch (err) {
        alert(err.message);
      }
    });
  });

  contenedor.querySelectorAll('[data-quitar-asig]').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        await peticionAPI('rutinas.php', 'POST', {
          accion: 'quitar_ejercicio',
          asignacion_id: btn.dataset.quitarAsig
        });
        await cargarRutinas();
      } catch (err) {
        alert(err.message);
      }
    });
  });
}

export function initRutinas() {
  document.getElementById('btn-crear-rutina').addEventListener('click', async () => {
    const inputNombre = document.getElementById('rutina-nombre');
    const selectDia = document.getElementById('rutina-dia');
    const nombre = inputNombre.value.trim();

    if (!nombre) return;

    try {
      await peticionAPI('rutinas.php', 'POST', {
        accion: 'crear_rutina',
        nombre,
        dia_semana: selectDia.value
      });
      inputNombre.value = '';
      await cargarRutinas();
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById('btn-asignar-ejercicio').addEventListener('click', async () => {
    const rutinaId = document.getElementById('asig-rutina').value;
    const ejercicioId = document.getElementById('asig-ejercicio').value;
    const series = document.getElementById('asig-series').value || 3;

    if (!rutinaId || !ejercicioId) return;

    try {
      await peticionAPI('rutinas.php', 'POST', {
        accion: 'asignar_ejercicio',
        rutina_id: rutinaId,
        ejercicio_id: ejercicioId,
        series_objetivo: series
      });
      await cargarRutinas();
    } catch (err) {
      alert(err.message);
    }
  });
}