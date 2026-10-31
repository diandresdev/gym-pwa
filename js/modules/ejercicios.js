import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';

export async function cargarEjercicios() {
  const targetId = AppState.obtenerTargetId();
  const ejercicios = await peticionAPI(`ejercicios.php?usuario_id=${targetId}`);
  const soloLectura = AppState.esModoLectura();

  // Ocultar formulario de creación si está en modo lectura
  const cardCrear = document.querySelector('#sec-ejercicios .card');
  if (cardCrear) cardCrear.classList.toggle('hidden', soloLectura);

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

  // Eventos para borrar ejercicio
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
}
// Agrega esto dentro de tu módulo de ejercicios.js
export function renderImportarJSON(container) {
    const importCard = document.createElement('div');
    importCard.className = 'card-apple p-4 mb-4';
    importCard.innerHTML = `
        <div class="flex items-center justify-between">
            <div>
                <h4 class="text-sm font-medium text-white">Importación Rápida</h4>
                <p class="text-xs text-neutral-400">Carga tu archivo .json con ejercicios y rutinas</p>
            </div>
            <label class="cursor-pointer bg-neutral-800 hover:bg-neutral-700 text-white text-xs px-3 py-2 rounded-xl transition-all flex items-center gap-2 border border-neutral-700">
                <span>📂 Seleccionar JSON</span>
                <input type="file" id="jsonFileInput" accept=".json" class="hidden">
            </label>
        </div>
    `;

    // Escuchar el evento de cambio del input file
    importCard.querySelector('#jsonFileInput').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async function(event) {
            try {
                const contenidoJSON = JSON.parse(event.target.result);
                
                const res = await fetch('/api/importar.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(contenidoJSON)
                });
                
                const data = await res.json();
                if (data.exito) {
                    alert('¡Ejercicios y rutinas importados con éxito!');
                    location.reload();
                } else {
                    alert('Error: ' + data.error);
                }
            } catch (err) {
                alert('El archivo JSON no tiene un formato válido.');
            }
        };
        reader.readAsText(file);
    });

    container.prepend(importCard);
}