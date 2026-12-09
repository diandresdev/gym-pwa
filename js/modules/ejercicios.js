import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escaparHTML } from '../core/utils.js';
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

let ejerciciosCache = [];
let filtroTexto = '';
let filtroGrupo = 'Todos';
let mostrarFormularioNuevo = false;

function normalizarTexto(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function obtenerGruposDisponibles(ejercicios) {
  const grupos = [];
  ejercicios.forEach(ej => {
    const grupo = ej.grupo_muscular || 'General';
    if (!grupos.includes(grupo)) grupos.push(grupo);
  });
  return ['Todos', ...grupos];
}

function sincronizarVisibilidadFormulario(soloLectura) {
  if (soloLectura) mostrarFormularioNuevo = false;

  const cardCrear = document.getElementById('card-nuevo-ejercicio');
  const cardImportar = document.getElementById('card-importar-json');
  const btnToggle = document.getElementById('btn-toggle-nuevo-ejercicio');

  if (cardCrear) {
    cardCrear.classList.toggle('hidden', soloLectura || !mostrarFormularioNuevo);
  }
  if (cardImportar) {
    cardImportar.classList.toggle('hidden', soloLectura);
  }
  if (btnToggle) {
    btnToggle.classList.toggle('hidden', soloLectura);
    btnToggle.setAttribute('aria-expanded', String(!soloLectura && mostrarFormularioNuevo));
  }
}

function renderizarFiltrosGrupo() {
  const contenedor = document.getElementById('filtros-grupo-ejercicios');
  if (!contenedor) return;

  if (!ejerciciosCache.length) {
    filtroGrupo = 'Todos';
    contenedor.innerHTML = '';
    contenedor.classList.add('hidden');
    return;
  }

  const grupos = obtenerGruposDisponibles(ejerciciosCache);
  if (!grupos.includes(filtroGrupo)) {
    filtroGrupo = 'Todos';
  }

  contenedor.classList.remove('hidden');
  contenedor.innerHTML = grupos.map(grupo => {
    const activo = filtroGrupo === grupo;
    return `<button type="button" class="muscle-chip${activo ? ' active' : ''}" data-grupo="${escaparHTML(grupo)}" aria-pressed="${activo}">${escaparHTML(grupo)}</button>`;
  }).join('');
}

function renderizarListaEjercicios() {
  const contenedor = document.getElementById('lista-ejercicios');
  if (!contenedor) return;

  const soloLectura = AppState.esModoLectura();

  if (!ejerciciosCache.length) {
    const mensajeVacio = soloLectura
      ? 'Este usuario aún no tiene ejercicios registrados.'
      : 'No hay ejercicios registrados aún. Usa "⚡ Pack Base" abajo para empezar al toque.';
    contenedor.innerHTML = `<div class="card ejercicios-vacio"><p class="muted">${mensajeVacio}</p></div>`;
    return;
  }

  const q = normalizarTexto(filtroTexto);
  const filtrados = ejerciciosCache.filter(ej => {
    const grupo = ej.grupo_muscular || 'General';
    const coincideGrupo = filtroGrupo === 'Todos' || grupo === filtroGrupo;
    const coincideTexto = !q
      || normalizarTexto(ej.nombre).includes(q)
      || normalizarTexto(grupo).includes(q);
    return coincideGrupo && coincideTexto;
  });

  if (!filtrados.length) {
    contenedor.innerHTML = '<div class="card ejercicios-vacio"><p class="muted">No se encontraron ejercicios con ese filtro.</p></div>';
    return;
  }

  contenedor.innerHTML = filtrados.map(ej => {
    const grupo = ej.grupo_muscular || 'General';
    const equipo = ej.equipo ? ` • ${escaparHTML(ej.equipo)}` : '';
    return `
      <div class="ejercicio-card">
        <div class="ejercicio-info">
          <p class="ejercicio-nombre">${escaparHTML(ej.nombre)}</p>
          <p class="ejercicio-meta">
            <span class="badge">${escaparHTML(grupo)}</span>${equipo ? `<span class="muted">${equipo}</span>` : ''}
          </p>
        </div>
        ${!soloLectura ? `<button type="button" class="btn-icon-remove" data-del-ej="${escaparHTML(ej.id)}" aria-label="Eliminar ${escaparHTML(ej.nombre)}" title="Eliminar ejercicio">✕</button>` : ''}
      </div>
    `;
  }).join('');
}

export async function cargarEjercicios() {
  const targetId = AppState.obtenerTargetId();
  const respuesta = await peticionAPI(`ejercicios.php?usuario_id=${targetId}`);
  ejerciciosCache = Array.isArray(respuesta) ? respuesta : [];
  const soloLectura = AppState.esModoLectura();

  sincronizarVisibilidadFormulario(soloLectura);

  const selectAsignar = document.getElementById('asig-ejercicio');
  const selectGrafico = document.getElementById('filtro-ejercicio-grafico');

  if (!ejerciciosCache.length) {
    if (selectAsignar) selectAsignar.innerHTML = `<option value="">Crea un ejercicio primero</option>`;
    if (selectGrafico) selectGrafico.innerHTML = `<option value="">Sin ejercicios</option>`;
  } else {
    const opcionesHTML = ejerciciosCache
      .map(ej => `<option value="${escaparHTML(ej.id)}">${escaparHTML(ej.nombre)} (${escaparHTML(ej.grupo_muscular)})</option>`)
      .join('');
    if (selectAsignar) selectAsignar.innerHTML = opcionesHTML;
    if (selectGrafico) selectGrafico.innerHTML = opcionesHTML;
  }

  renderizarFiltrosGrupo();
  renderizarListaEjercicios();
}

async function enviarJSONImportacion(contenidoJSON) {
  const data = await peticionAPI('importar.php', 'POST', contenidoJSON);
  alert(data.mensaje || '¡Ejercicios y rutinas importados con éxito!');
  await cargarEjercicios();
  await cargarRutinas();
}

export function initEjercicios() {
  document.getElementById('buscar-ejercicio')?.addEventListener('input', (e) => {
    filtroTexto = e.target.value;
    renderizarListaEjercicios();
  });

  document.getElementById('filtros-grupo-ejercicios')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-grupo]');
    if (!btn) return;
    filtroGrupo = btn.dataset.grupo || 'Todos';
    renderizarFiltrosGrupo();
    renderizarListaEjercicios();
  });

  document.getElementById('btn-toggle-nuevo-ejercicio')?.addEventListener('click', () => {
    if (AppState.esModoLectura()) return;
    mostrarFormularioNuevo = !mostrarFormularioNuevo;
    sincronizarVisibilidadFormulario(false);
    if (mostrarFormularioNuevo) {
      document.getElementById('ej-nombre')?.focus();
    }
  });

  document.getElementById('btn-cerrar-nuevo-ejercicio')?.addEventListener('click', () => {
    mostrarFormularioNuevo = false;
    sincronizarVisibilidadFormulario(AppState.esModoLectura());
  });

  document.getElementById('lista-ejercicios')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-del-ej]');
    if (!btn || AppState.esModoLectura()) return;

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
      mostrarFormularioNuevo = false;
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
      let contenidoJSON;
      try {
        contenidoJSON = JSON.parse(event.target.result);
      } catch (err) {
        alert('El archivo no es un JSON válido: ' + err.message);
        input.value = '';
        return;
      }

      try {
        await enviarJSONImportacion(contenidoJSON);
      } catch (err) {
        alert('Error al importar JSON: ' + err.message);
      } finally {
        input.value = '';
      }
    };

    reader.onerror = function () {
      alert('No se pudo leer el archivo.');
      input.value = '';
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