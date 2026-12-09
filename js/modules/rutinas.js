import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escaparHTML } from '../core/utils.js';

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
  const soloLectura = AppState.esModoLectura();

  const cardsEdicion = document.querySelectorAll('#sec-rutinas > .card');
  cardsEdicion.forEach(c => c.classList.toggle('hidden', soloLectura));

  const selectRutina = document.getElementById('asig-rutina');
  const contenedor = document.getElementById('lista-rutinas');

  if (contenedor) {
    contenedor.innerHTML = `
      <div class="card rutinas-estado">
        <p class="muted">Cargando rutinas…</p>
      </div>
    `;
  }

  try {
    const rutinas = await peticionAPI(`rutinas.php?usuario_id=${targetId}`);

    if (!rutinas.length) {
      const mensajeVacio = soloLectura
        ? 'Este usuario aún no tiene rutinas.'
        : 'Aún no tienes rutinas';
      selectRutina.innerHTML = `<option value="">Crea un día de rutina primero</option>`;
      contenedor.innerHTML = `
        <div class="card rutinas-estado">
          <p class="muted">${mensajeVacio}</p>
        </div>
      `;
      return;
    }

    selectRutina.innerHTML = rutinas.map(r => 
      `<option value="${escaparHTML(r.id)}">${escaparHTML(DIAS_NOMBRES[r.dia_semana])} • ${escaparHTML(r.nombre)}</option>`
    ).join('');

    contenedor.innerHTML = rutinas.map(r => {
      const listaEj = r.ejercicios.length
        ? r.ejercicios.map(e => `
            <div class="list-item">
              <div style="padding-right: 10px;">
                <strong style="color: var(--text); font-weight: 500; font-size: 0.95rem;">${escaparHTML(e.nombre)}</strong>
                <span class="muted" style="margin-left: 6px; font-size: 0.82rem;">${escaparHTML(e.series_objetivo)} series</span>
              </div>
              ${!soloLectura ? `
                <button type="button" class="btn-icon-remove" data-quitar-asig="${escaparHTML(e.asignacion_id)}" title="Quitar ejercicio" aria-label="Quitar ejercicio">
                  ✕
                </button>
              ` : ''}
            </div>
          `).join('')
        : `
          <div class="list-item" style="justify-content: center; padding: 18px 20px;">
            <span class="muted" style="font-size: 0.88rem;">Sin ejercicios asignados</span>
          </div>
        `;

      return `
        <div class="list-group">
          <div class="list-header">
            <div>
              <span class="badge" style="margin-bottom: 4px;">${escaparHTML(DIAS_NOMBRES[r.dia_semana])}</span>
              <h3 style="margin: 2px 0 0; font-size: 1.12rem; font-weight: 700; color: var(--text);">${escaparHTML(r.nombre)}</h3>
            </div>
            ${!soloLectura ? `
              <button type="button" class="btn-borrar-text" data-del-rutina="${escaparHTML(r.id)}">
                Eliminar
              </button>
            ` : ''}
          </div>
          ${listaEj}
        </div>
      `;
    }).join('');

    contenedor.querySelectorAll('[data-del-rutina]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('¿Seguro que deseas eliminar esta rutina? Se perderán las asignaciones de ejercicios.')) return;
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
  } catch (err) {
    if (contenedor) {
      contenedor.innerHTML = `
        <div class="card rutinas-estado">
          <p class="muted rutinas-error">No se pudieron cargar las rutinas.</p>
        </div>
      `;
    }
  }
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