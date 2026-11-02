import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { cargarEntrenoDelDia } from './entreno.js';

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

  const panelEdicion = document.getElementById('panel-edicion-rutinas');
  if (panelEdicion) panelEdicion.classList.toggle('hidden', soloLectura);

  const selectRutina = document.getElementById('asig-rutina');
  const contenedor = document.getElementById('lista-rutinas');

  if (!rutinas.length) {
    selectRutina.innerHTML = `<option value="">Crea un día de rutina primero</option>`;
    contenedor.innerHTML = `
      <div class="card" style="text-align: center; padding: 24px;">
        <p class="muted" style="margin: 0;">No tienes rutinas configuradas aún. Abre "＋ Crear Día de Rutina" arriba.</p>
      </div>
    `;
    return;
  }

  selectRutina.innerHTML = rutinas.map(r => 
    `<option value="${r.id}">${DIAS_NOMBRES[r.dia_semana]} • ${r.nombre}</option>`
  ).join('');

  const diaHoyISO = new Date().getDay() === 0 ? 7 : new Date().getDay();

  contenedor.innerHTML = rutinas.map((r, idx) => {
    const esHoy = Number(r.dia_semana) === diaHoyISO;
    const abiertoPorDefecto = esHoy || idx === 0 ? 'open' : '';

    const listaEj = r.ejercicios.length
      ? r.ejercicios.map(e => `
          <div class="list-item">
            <div style="padding-right: 10px;">
              <strong style="color: var(--text); font-weight: 500; font-size: 0.95rem;">${e.nombre}</strong>
              <span class="muted" style="margin-left: 6px; font-size: 0.82rem;">${e.series_objetivo} series</span>
            </div>
            ${!soloLectura ? `
              <button type="button" class="btn-icon-remove" data-quitar-asig="${e.asignacion_id}" title="Quitar ejercicio">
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
      <details class="list-group" ${abiertoPorDefecto}>
        <summary class="list-header" style="list-style: none;">
          <div>
            <div style="display: flex; align-items: center; gap: 6px;">
              <span class="badge">${DIAS_NOMBRES[r.dia_semana]}</span>
              <span class="muted" style="font-size: 0.76rem;">${r.ejercicios.length} ej.</span>
            </div>
            <h3 style="margin: 4px 0 0; font-size: 1.12rem; font-weight: 700; color: var(--text);">${r.nombre}</h3>
          </div>
          <div style="display: flex; align-items: center; gap: 6px;">
            <button type="button" class="btn-play-day" data-entrenar-dia="${r.dia_semana}">
              ▶ Entrenar
            </button>
            ${!soloLectura ? `
              <button type="button" class="btn-borrar-text" data-del-rutina="${r.id}">
                Eliminar
              </button>
            ` : ''}
          </div>
        </summary>
        <div>
          ${listaEj}
        </div>
      </details>
    `;
  }).join('');

  // Botón directo para entrenar ese día desde la vista de Rutinas
  contenedor.querySelectorAll('[data-entrenar-dia]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const dia = btn.dataset.entrenarDia;
      const selectDiaEntreno = document.getElementById('select-dia-entreno');
      if (selectDiaEntreno) selectDiaEntreno.value = String(dia);

      document.querySelector('.nav-item[data-sec="entrenar"]')?.click();
      await cargarEntrenoDelDia();
    });
  });

  contenedor.querySelectorAll('[data-del-rutina]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!confirm('¿Seguro que deseas eliminar esta rutina?')) return;
      await peticionAPI('rutinas.php', 'POST', {
        accion: 'eliminar_rutina',
        rutina_id: btn.dataset.delRutina
      });
      await cargarRutinas();
    });
  });

  contenedor.querySelectorAll('[data-quitar-asig]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await peticionAPI('rutinas.php', 'POST', {
        accion: 'quitar_ejercicio',
        asignacion_id: btn.dataset.quitarAsig
      });
      await cargarRutinas();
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