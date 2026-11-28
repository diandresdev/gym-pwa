import { avisar, confirmar } from '../core/ui.js';
import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { cargarRutinas } from './rutinas.js';

const PLANTILLA_BASE = {
  ejercicios: [
    { nombre: "Press de Banca", grupo_muscular: "Pecho" },
    { nombre: "Press Inclinado con Mancuernas", grupo_muscular: "Pecho" },
    { nombre: "Jalón al Pecho", grupo_muscular: "Espalda" },
    { nombre: "Remo con Barra", grupo_muscular: "Espalda" },
    { nombre: "Press Militar", grupo_muscular: "Hombro" },
    { nombre: "Elevaciones Laterales", grupo_muscular: "Hombro" },
    { nombre: "Curl de Bíceps con Barra", grupo_muscular: "Brazo" },
    { nombre: "Extensión de Tríceps en Polea", grupo_muscular: "Brazo" },
    { nombre: "Sentadilla Libre", grupo_muscular: "Pierna" },
    { nombre: "Prensa de 45°", grupo_muscular: "Pierna" },
    { nombre: "Hip Thrust", grupo_muscular: "Pierna" },
    { nombre: "Peso Muerto Rumano", grupo_muscular: "Pierna" },
    { nombre: "Curl Femoral", grupo_muscular: "Pierna" }
  ],
  rutinas: [
    {
      dia: 1,
      nombre_rutina: "Torso A",
      ejercicios: [
        { nombre: "Press de Banca", series_objetivo: 3 },
        { nombre: "Jalón al Pecho", series_objetivo: 3 },
        { nombre: "Press Militar", series_objetivo: 3 },
        { nombre: "Elevaciones Laterales", series_objetivo: 3 },
        { nombre: "Curl de Bíceps con Barra", series_objetivo: 3 }
      ]
    },
    {
      dia: 2,
      nombre_rutina: "Pierna A",
      ejercicios: [
        { nombre: "Sentadilla Libre", series_objetivo: 3 },
        { nombre: "Prensa de 45°", series_objetivo: 3 },
        { nombre: "Hip Thrust", series_objetivo: 3 },
        { nombre: "Curl Femoral", series_objetivo: 3 }
      ]
    },
    {
      dia: 4,
      nombre_rutina: "Torso B",
      ejercicios: [
        { nombre: "Press Inclinado con Mancuernas", series_objetivo: 3 },
        { nombre: "Remo con Barra", series_objetivo: 3 },
        { nombre: "Elevaciones Laterales", series_objetivo: 3 },
        { nombre: "Extensión de Tríceps en Polea", series_objetivo: 3 }
      ]
    },
    {
      dia: 5,
      nombre_rutina: "Pierna B",
      ejercicios: [
        { nombre: "Peso Muerto Rumano", series_objetivo: 3 },
        { nombre: "Hip Thrust", series_objetivo: 3 },
        { nombre: "Prensa de 45°", series_objetivo: 3 },
        { nombre: "Curl Femoral", series_objetivo: 3 }
      ]
    }
  ]
};

function escaparHTML(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export async function cargarEjercicios() {
  const targetId = AppState.obtenerTargetId();
  const respuesta = await peticionAPI(`ejercicios.php?usuario_id=${targetId}`);
  const ejercicios = Array.isArray(respuesta) ? respuesta : [];
  const soloLectura = AppState.esModoLectura();

  const cardCrear = document.getElementById('card-nuevo-ejercicio');
  const cardImportar = document.getElementById('card-importar-json');
  if (cardCrear) cardCrear.classList.toggle('hidden', soloLectura);
  if (cardImportar) cardImportar.classList.toggle('hidden', soloLectura);

  const contenedor = document.getElementById('lista-ejercicios');
  const selectAsignar = document.getElementById('asig-ejercicio');
  const selectGrafico = document.getElementById('filtro-ejercicio-grafico');

  if (!ejercicios.length) {
    const mensajeVacio = soloLectura
      ? 'Este usuario aún no tiene ejercicios registrados.'
      : 'No hay ejercicios registrados aún. Usa "⚡ Pack Base" arriba para empezar al toque.';
    contenedor.innerHTML = `<div class="card" style="text-align: center; padding: 24px;"><p class="muted" style="margin: 0;">${mensajeVacio}</p></div>`;
    selectAsignar.innerHTML = `<option value="">Crea un ejercicio primero</option>`;
    selectGrafico.innerHTML = `<option value="">Sin ejercicios</option>`;
    return;
  }

  // Agrupar ejercicios por grupo muscular en listas limpias tipo iOS
  const porGrupo = {};
  ejercicios.forEach(ej => {
    const grupo = ej.grupo_muscular || 'General';
    if (!porGrupo[grupo]) porGrupo[grupo] = [];
    porGrupo[grupo].push(ej);
  });

  contenedor.innerHTML = Object.entries(porGrupo).map(([grupo, items]) => `
    <div class="list-group">
      <div class="list-header">
        <span class="badge">${escaparHTML(grupo)}</span>
        <span class="muted" style="font-size: 0.78rem;">${items.length} ${items.length === 1 ? 'ejercicio' : 'ejercicios'}</span>
      </div>
      ${items.map(ej => `
        <div class="list-item">
          <strong style="color: var(--text); font-weight: 500; font-size: 0.96rem;">${escaparHTML(ej.nombre)}</strong>
          ${!soloLectura ? `<button type="button" class="btn-borrar-text" data-del-ej="${escaparHTML(ej.id)}">Borrar</button>` : ''}
        </div>
      `).join('')}
    </div>
  `).join('');

  const opcionesHTML = ejercicios
    .map(ej => `<option value="${escaparHTML(ej.id)}">${escaparHTML(ej.nombre)} (${escaparHTML(ej.grupo_muscular)})</option>`)
    .join('');
  selectAsignar.innerHTML = opcionesHTML;
  selectGrafico.innerHTML = opcionesHTML;

  contenedor.querySelectorAll('[data-del-ej]').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        await peticionAPI('ejercicios.php', 'POST', {
          accion: 'eliminar',
          id: btn.dataset.delEj
        });
        await cargarEjercicios();
        await cargarRutinas();
      } catch (err) {
        avisar('No se pudo borrar el ejercicio: ' + err.message);
      }
    });
  });
}

async function enviarJSONImportacion(contenidoJSON) {
  const data = await peticionAPI('importar.php', 'POST', contenidoJSON);
  avisar(data.mensaje || '¡Ejercicios y rutinas importados con éxito!');
  await cargarEjercicios();
  await cargarRutinas();
}

export function initEjercicios() {
  document.getElementById('btn-limpiar-todo')?.addEventListener('click', async () => {
    if (!await confirmar('⚠️ ¿Estás seguro de eliminar TODOS tus ejercicios y rutinas? Esta acción no se puede deshacer.')) return;

    try {
      const data = await peticionAPI('importar.php', 'POST', { accion: 'limpiar_todo' });
      avisar(data.mensaje || 'Datos eliminados correctamente.');
      await cargarEjercicios();
      await cargarRutinas();
    } catch (err) {
      avisar('Error al limpiar: ' + err.message);
    }
  });

  document.getElementById('btn-crear-ejercicio')?.addEventListener('click', async () => {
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
      avisar(err.message);
    }
  });

  document.getElementById('jsonFileInput')?.addEventListener('change', (e) => {
    const input = e.target;
    const file = input.files[0];
    if (!file) return;

    const reader = new FileReader();

    reader.onload = async function (event) {
      let contenidoJSON;
      try {
        contenidoJSON = JSON.parse(event.target.result);
      } catch (err) {
        avisar('El archivo no es un JSON válido: ' + err.message);
        input.value = '';
        return;
      }

      try {
        await enviarJSONImportacion(contenidoJSON);
      } catch (err) {
        avisar('Error al importar JSON: ' + err.message);
      } finally {
        input.value = '';
      }
    };

    reader.onerror = function () {
      avisar('No se pudo leer el archivo.');
      input.value = '';
    };

    reader.readAsText(file);
  });

  document.getElementById('btn-cargar-plantilla')?.addEventListener('click', async () => {
    if (!await confirmar('¿Cargar el pack de ejercicios y rutinas Torso/Pierna (3 series por ejercicio)?', { si: 'Cargar pack', peligro: false })) return;
    try {
      await enviarJSONImportacion(PLANTILLA_BASE);
    } catch (err) {
      avisar('Error al cargar plantilla: ' + err.message);
    }
  });
}