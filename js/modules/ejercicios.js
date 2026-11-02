import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { cargarRutinas } from './rutinas.js';

let catalogoCache = [];
let grupoFiltroActivo = 'Todos';
let textoBusqueda = '';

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

function renderizarListaFiltrada() {
  const contenedor = document.getElementById('lista-ejercicios');
  const soloLectura = AppState.esModoLectura();

  if (!catalogoCache.length) {
    const mensajeVacio = soloLectura
      ? 'Este usuario aún no tiene ejercicios registrados.'
      : 'No hay ejercicios registrados aún. Abre "⚙️ Gestión de Datos" arriba y usa "⚡ Pack Base".';
    contenedor.innerHTML = `<div class="card" style="text-align: center; padding: 24px;"><p class="muted" style="margin: 0;">${mensajeVacio}</p></div>`;
    return;
  }

  const filtrados = catalogoCache.filter(ej => {
    const coincideGrupo = grupoFiltroActivo === 'Todos' ||
      (ej.grupo_muscular || '').toLowerCase().includes(grupoFiltroActivo.toLowerCase());
    const coincideTexto = !textoBusqueda ||
      (ej.nombre || '').toLowerCase().includes(textoBusqueda.toLowerCase());
    return coincideGrupo && coincideTexto;
  });

  if (!filtrados.length) {
    contenedor.innerHTML = `<div class="card" style="text-align: center; padding: 22px;"><p class="muted" style="margin: 0;">No hay ejercicios que coincidan con el filtro.</p></div>`;
    return;
  }

  const porGrupo = {};
  filtrados.forEach(ej => {
    const grupo = ej.grupo_muscular || 'General';
    if (!porGrupo[grupo]) porGrupo[grupo] = [];
    porGrupo[grupo].push(ej);
  });

  contenedor.innerHTML = Object.entries(porGrupo).map(([grupo, items]) => `
    <div class="list-group">
      <div class="list-header" style="cursor: default;">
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
        alert('No se pudo borrar el ejercicio: ' + err.message);
      }
    });
  });
}

export async function cargarEjercicios() {
  const targetId = AppState.obtenerTargetId();
  const respuesta = await peticionAPI(`ejercicios.php?usuario_id=${targetId}`);
  catalogoCache = Array.isArray(respuesta) ? respuesta : [];
  const soloLectura = AppState.esModoLectura();

  const cardCrear = document.getElementById('card-nuevo-ejercicio');
  const cardImportar = document.getElementById('card-importar-json');
  if (cardCrear) cardCrear.classList.toggle('hidden', soloLectura);
  if (cardImportar) cardImportar.classList.toggle('hidden', soloLectura);

  const selectAsignar = document.getElementById('asig-ejercicio');
  const selectGrafico = document.getElementById('filtro-ejercicio-grafico');

  if (!catalogoCache.length) {
    selectAsignar.innerHTML = `<option value="">Crea un ejercicio primero</option>`;
    selectGrafico.innerHTML = `<option value="">Sin ejercicios</option>`;
  } else {
    const opcionesHTML = catalogoCache
      .map(ej => `<option value="${escaparHTML(ej.id)}">${escaparHTML(ej.nombre)} (${escaparHTML(ej.grupo_muscular)})</option>`)
      .join('');
    selectAsignar.innerHTML = opcionesHTML;
    selectGrafico.innerHTML = opcionesHTML;
  }

  renderizarListaFiltrada();
}

async function enviarJSONImportacion(contenidoJSON) {
  const data = await peticionAPI('importar.php', 'POST', contenidoJSON);
  alert(data.mensaje || '¡Ejercicios y rutinas importados con éxito!');
  await cargarEjercicios();
  await cargarRutinas();
}

export function initEjercicios() {
  // Eventos de los chips de filtro por músculo
  document.querySelectorAll('#filtros-musculo .chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#filtros-musculo .chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      grupoFiltroActivo = chip.dataset.grupo;
      renderizarListaFiltrada();
    });
  });

  // Buscador en tiempo real
  document.getElementById('buscar-ejercicio')?.addEventListener('input', (e) => {
    textoBusqueda = e.target.value.trim();
    renderizarListaFiltrada();
  });

  document.getElementById('btn-limpiar-todo')?.addEventListener('click', async () => {
    if (!confirm('⚠️ ¿Estás seguro de eliminar TODOS tus ejercicios y rutinas? Esta acción no se puede deshacer.')) return;

    try {
      const data = await peticionAPI('importar.php', 'POST', { accion: 'limpiar_todo' });
      alert(data.mensaje || 'Datos eliminados correctamente.');
      await cargarEjercicios();
      await cargarRutinas();
    } catch (err) {
      alert('Error al limpiar: ' + err.message);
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
      alert(err.message);
    }
  });

  document.getElementById('jsonFileInput')?.addEventListener('change', (e) => {
    const input = e.target;
    const file = input.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async function (event) {
      try {
        const contenidoJSON = JSON.parse(event.target.result);
        await enviarJSONImportacion(contenidoJSON);
      } catch (err) {
        alert('Error al importar JSON: ' + err.message);
      } finally {
        input.value = '';
      }
    };
    reader.readAsText(file);
  });

  document.getElementById('btn-cargar-plantilla')?.addEventListener('click', async () => {
    if (!confirm('¿Cargar el pack de ejercicios y rutinas Torso/Pierna (3 series por ejercicio)?')) return;
    try {
      await enviarJSONImportacion(PLANTILLA_BASE);
    } catch (err) {
      alert('Error al cargar plantilla: ' + err.message);
    }
  });
}