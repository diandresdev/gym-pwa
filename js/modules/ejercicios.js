import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { cargarRutinas } from './rutinas.js';

export async function cargarEjercicios() {
  const targetId = AppState.obtenerTargetId();
  const ejercicios = await peticionAPI(`ejercicios.php?usuario_id=${targetId}`);
  const soloLectura = AppState.esModoLectura();

  const cardCrear = document.getElementById('card-nuevo-ejercicio');
  const cardImportar = document.getElementById('card-importar-json');
  if (cardCrear) cardCrear.classList.toggle('hidden', soloLectura);
  if (cardImportar) cardImportar.classList.toggle('hidden', soloLectura);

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
        <strong>${ej.nombre}</strong>
        <p class="muted">${ej.grupo_muscular}</p>
      </div>
      ${!soloLectura ? `<button class="btn btn-outline btn-sm" data-del-ej="${ej.id}">Borrar</button>` : ''}
    </div>
  `).join('');

  const opcionesHTML = ejercicios.map(ej => `<option value="${ej.id}">${ej.nombre} (${ej.grupo_muscular})</option>`).join('');
  selectAsignar.innerHTML = opcionesHTML;
  selectGrafico.innerHTML = opcionesHTML;

  contenedor.querySelectorAll('[data-del-ej]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await peticionAPI('ejercicios.php', 'POST', {
        accion: 'eliminar',
        id: btn.dataset.delEj
      });
      await cargarEjercicios();
    });
  });
}

export function initEjercicios() {
  document.getElementById('btn-crear-ejercicio').addEventListener('click', async () => {
    const inputNombre = document.getElementById('ej-nombre');
    const selectGrupo = document.getElementById('ej-grupo');
    const nombre = inputNombre.value.trim();

    if (!nombre) return;

    try {
      await peticionAPI('ejercicios.php', 'POST', {
        accion: 'crear',
        nombre,
        grupo_muscular: selectGrupo.value
      });
      inputNombre.value = '';
      await cargarEjercicios();
    } catch (err) {
      alert(err.message);
    }
  });

  const inputJSON = document.getElementById('jsonFileInput');
  if (inputJSON) {
    inputJSON.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = async function(event) {
        try {
          const contenidoJSON = JSON.parse(event.target.result);
          const data = await peticionAPI('importar.php', 'POST', contenidoJSON);
          alert(data.mensaje || '¡Ejercicios y rutinas importados con éxito!');
          inputJSON.value = '';
          await cargarEjercicios();
          await cargarRutinas();
        } catch (err) {
          alert('Error al importar JSON: ' + err.message);
          inputJSON.value = '';
        }
      };
      reader.readAsText(file);
    });
  }
}