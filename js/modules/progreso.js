import { peticionAPI, obtenerCSVCompartido } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escaparHTML } from '../core/utils.js';
import { obtenerColorAcentoRutina } from './rutinas.js';
import { cargarEntrenoDelDia } from './entreno.js';
import { openSheet, goBackSheet, closeSheet, mostrarToast } from '../main.js';

let instanciaGrafico = null;
let metricaActual = 'peso_maximo';
let subtabActual = 'lista';
let modoCarpetas = 'routine'; // 'routine' | 'date'
let semanaMuscularActual = 'current'; // 'current' | 'previous'
let rutinaCarpetaAbierta = null;
let subcarpetasAbiertas = {};
let ultimoTargetHist = null;
let sesionesCache = [];

const MUSCULO_META = [
  { nombre: 'Pecho', color: '#2f80ed' },
  { nombre: 'Espalda', color: '#22c55e' },
  { nombre: 'Pierna', color: '#8b5cf6' },
  { nombre: 'Hombro', color: '#f59e0b' },
  { nombre: 'Brazo', color: '#ec4899' },
  { nombre: 'Core / Otros', color: '#06b6d4' }
];
let rutinasHistorialCache = [];
let csvDetalleCache = { targetId: null, filas: null };

function normalizarTextoHist(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function obtenerNombreVisibleRutinaHist(rutina, targetId) {
  try {
    const raw = localStorage.getItem(`gym_rutinas_meta_${targetId}`);
    const mapa = raw ? JSON.parse(raw) : {};
    const meta = mapa && typeof mapa === 'object' ? mapa[String(rutina.id)] : null;
    return (meta?.nombreAlias || rutina.nombre || '').trim();
  } catch {
    return (rutina.nombre || '').trim();
  }
}

function buscarRutinaParaRepetir(ses) {
  if (!Array.isArray(rutinasHistorialCache) || !rutinasHistorialCache.length) return null;
  const targetId = AppState.obtenerTargetId();
  const normSes = normalizarTextoHist(ses.rutina_nombre);

  if (normSes && normSes !== 'entrenamiento') {
    const porNombre = rutinasHistorialCache.find(r => {
      const nVis = normalizarTextoHist(obtenerNombreVisibleRutinaHist(r, targetId));
      const nOrig = normalizarTextoHist(r.nombre);
      return nVis === normSes || nOrig === normSes;
    });
    if (porNombre) return porNombre;
  }

  const nombresEj = new Set(
    (ses.ejercicios || []).map(item => normalizarTextoHist(item.ejercicio)).filter(Boolean)
  );
  if (!nombresEj.size) return null;

  let mejor = null;
  let maxCoincidencias = 0;
  rutinasHistorialCache.forEach(r => {
    let matches = 0;
    (r.ejercicios || []).forEach(e => {
      if (nombresEj.has(normalizarTextoHist(e.nombre))) matches++;
    });
    if (matches > maxCoincidencias) {
      maxCoincidencias = matches;
      mejor = r;
    }
  });
  return maxCoincidencias >= 1 ? mejor : null;
}

const METRICAS_CONFIG = {
  peso_maximo: { label: 'Peso Máximo (kg)', subtitle: 'Mejor peso (PR)' },
  volumen: { label: 'Volumen Sesión (kg)', subtitle: 'Mejor volumen en sesión' },
  e1rm: { label: '1RM Estimado (kg)', subtitle: 'Mejor 1RM estimado' }
};

function obtenerFechaLima(fecha = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(fecha);
}

function obtenerInicioSemanaLima() {
  const hoyStr = obtenerFechaLima();
  const base = new Date(`${hoyStr}T12:00:00Z`);
  const dia = base.getUTCDay();
  const diaISO = dia === 0 ? 7 : dia;
  base.setUTCDate(base.getUTCDate() - (diaISO - 1));
  return base.toISOString().slice(0, 10);
}

function formatearDuracionSeg(segundos) {
  if (segundos === null || segundos === undefined || segundos === '' || Number.isNaN(Number(segundos))) {
    return '';
  }
  const total = Math.max(0, Math.round(Number(segundos)));
  const mins = Math.floor(total / 60);
  const horas = Math.floor(mins / 60);
  const remMin = mins % 60;
  if (horas > 0) return `${horas}h ${remMin}m`;
  if (mins > 0) return `${mins} min`;
  return `${total}s`;
}

function formatearFecha(fechaStr, opciones) {
  if (!fechaStr) return '';
  const fecha = new Date(`${fechaStr}T12:00:00`);
  if (Number.isNaN(fecha.getTime())) return fechaStr;
  return fecha.toLocaleDateString('es-PE', opciones);
}

function obtenerClaveMes(fechaStr) {
  return String(fechaStr || '').slice(0, 7) || 'sin-fecha';
}

function obtenerEtiquetaMes(fechaStr) {
  if (!fechaStr) return 'Sin fecha';
  const f = new Date(`${fechaStr}T12:00:00`);
  if (Number.isNaN(f.getTime())) return fechaStr;
  const texto = f.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function obtenerEtiquetaSemanaMes(fechaStr) {
  const f = new Date(`${fechaStr}T12:00:00`);
  if (Number.isNaN(f.getTime())) return 'Semana 1';
  const semana = Math.ceil(f.getDate() / 7);
  return `Semana ${semana}`;
}

function obtenerInsigniaDia(fechaStr) {
  const f = new Date(`${fechaStr}T12:00:00`);
  if (Number.isNaN(f.getTime())) {
    return { dia: '--', mes: '', diaSemana: '' };
  }
  return {
    dia: String(f.getDate()).padStart(2, '0'),
    mes: f.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '').toUpperCase(),
    diaSemana: f.toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '')
  };
}

function formatearFechaRelativa(fechaStr) {
  if (!fechaStr) return '';
  const hoy = new Date();
  const f = new Date(`${fechaStr}T12:00:00`);
  if (Number.isNaN(f.getTime())) return fechaStr;
  const hoyMed = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate(), 12, 0, 0);
  const diffDias = Math.round((hoyMed - f) / 86400000);
  if (diffDias === 0) return 'Hoy';
  if (diffDias === 1) return 'Ayer';
  if (diffDias > 1 && diffDias < 7) return `Hace ${diffDias} días`;
  return formatearFecha(fechaStr, { day: 'numeric', month: 'short' });
}

function inferirNombreRutina(ejerciciosDia, rutinas) {
  if (!Array.isArray(rutinas) || !rutinas.length || !ejerciciosDia.length) {
    return 'Entrenamiento';
  }
  const nombresDia = new Set(ejerciciosDia.map(e => String(e.ejercicio || '').trim().toLowerCase()));
  let mejorRutina = null;
  let mejorCoincidencias = 0;

  rutinas.forEach(r => {
    const lista = r.ejercicios || [];
    let matches = 0;
    lista.forEach(e => {
      if (nombresDia.has(String(e.nombre || '').trim().toLowerCase())) {
        matches++;
      }
    });
    if (matches > mejorCoincidencias) {
      mejorCoincidencias = matches;
      mejorRutina = r.nombre;
    }
  });

  return mejorCoincidencias >= 2 ? mejorRutina : 'Entrenamiento';
}

function combinarHistorialCompleto(filasRecientes, filasCsv, rutinas) {
  const sesionesOrden = [];
  const sesionesMapa = {};
  const fechasCubiertas = new Set();

  (Array.isArray(filasRecientes) ? filasRecientes : []).forEach(f => {
    const fechaDia = String(f.fecha_dia || '').slice(0, 10);
    if (fechaDia) fechasCubiertas.add(fechaDia);

    const key = f.sesion_key || fechaDia;
    const totalSeries = Number(f.total_series) || 0;
    const volumen = Number(f.volumen_total) || 0;

    if (!sesionesMapa[key]) {
      sesionesMapa[key] = {
        sesion_key: key,
        fecha_dia: fechaDia,
        rutina_nombre: f.rutina_nombre || 'Entrenamiento',
        duracion_sec: f.duracion_sec ?? null,
        ejercicios: [],
        totalSeries: 0,
        totalVolumen: 0
      };
      sesionesOrden.push(sesionesMapa[key]);
    }

    sesionesMapa[key].ejercicios.push(f);
    sesionesMapa[key].totalSeries += totalSeries;
    sesionesMapa[key].totalVolumen += volumen;
  });

  // Agregar sesiones antiguas (> 30 días) obtenidas desde accion=csv agrupadas por día
  const antiguasPorFecha = {};
  (Array.isArray(filasCsv) ? filasCsv : []).forEach(row => {
    const fechaDia = String(row.fecha || '').slice(0, 10);
    if (!fechaDia || fechasCubiertas.has(fechaDia)) return;

    if (!antiguasPorFecha[fechaDia]) {
      antiguasPorFecha[fechaDia] = {};
    }
    const nombreEj = row.ejercicio || 'Ejercicio';
    if (!antiguasPorFecha[fechaDia][nombreEj]) {
      antiguasPorFecha[fechaDia][nombreEj] = {
        ejercicio: nombreEj,
        grupo_muscular: row.grupo_muscular || 'General',
        total_series: 0,
        peso_max: 0,
        volumen_total: 0,
        mejor_peso: null,
        mejor_reps: null,
        mejor_score: -1
      };
    }

    const item = antiguasPorFecha[fechaDia][nombreEj];
    const peso = Number(row.peso) || 0;
    const reps = Number(row.repeticiones) || 0;
    const score = peso * reps;

    item.total_series += 1;
    item.volumen_total += score;
    if (peso > item.peso_max) item.peso_max = peso;
    if (score > item.mejor_score || (score === item.mejor_score && peso > (item.mejor_peso || 0))) {
      item.mejor_score = score;
      item.mejor_peso = peso;
      item.mejor_reps = reps;
    }
  });

  Object.keys(antiguasPorFecha)
    .sort((a, b) => b.localeCompare(a))
    .forEach(fechaDia => {
      const ejerciciosArr = Object.values(antiguasPorFecha[fechaDia]);
      const totalSeries = ejerciciosArr.reduce((acc, e) => acc + e.total_series, 0);
      const totalVolumen = ejerciciosArr.reduce((acc, e) => acc + e.volumen_total, 0);

      sesionesOrden.push({
        sesion_key: `csv_${fechaDia}`,
        fecha_dia: fechaDia,
        rutina_nombre: inferirNombreRutina(ejerciciosArr, rutinas),
        duracion_sec: null,
        ejercicios: ejerciciosArr,
        totalSeries,
        totalVolumen
      });
    });

  sesionesOrden.sort((a, b) => String(b.fecha_dia).localeCompare(String(a.fecha_dia)));
  return sesionesOrden;
}

function calcularRutinasHechasSemana(sesiones, rutinas) {
  const inicioSemana = obtenerInicioSemanaLima();
  const hoyLima = obtenerFechaLima();
  const ejerciciosSemana = new Set();

  sesiones.forEach(ses => {
    if (ses.fecha_dia >= inicioSemana && ses.fecha_dia <= hoyLima) {
      ses.ejercicios.forEach(item => {
        if (item.ejercicio) {
          ejerciciosSemana.add(String(item.ejercicio).trim().toLowerCase());
        }
      });
    }
  });

  if (!Array.isArray(rutinas) || !rutinas.length) {
    const diasSemana = new Set(
      sesiones.filter(s => s.fecha_dia >= inicioSemana && s.fecha_dia <= hoyLima).map(s => s.fecha_dia)
    );
    return `${diasSemana.size}`;
  }

  let hechas = 0;
  rutinas.forEach(r => {
    const tiene = (r.ejercicios || []).some(e =>
      ejerciciosSemana.has(String(e.nombre || '').trim().toLowerCase())
    );
    if (tiene) hechas++;
  });

  return `${hechas}/${rutinas.length}`;
}

function renderizarFilaSesion(ses, mostrarTagRutina) {
  const ins = obtenerInsigniaDia(ses.fecha_dia);
  const durTxt = formatearDuracionSeg(ses.duracion_sec);
  const meta = `${ins.diaSemana}${durTxt ? ` • ${durTxt}` : ''}`;

  return `
    <button type="button" class="hist-session-row" data-hist-sesion="${escaparHTML(ses.sesion_key)}">
      <div class="hist-session-left">
        <div class="hist-day-badge">
          <strong>${escaparHTML(Number(ins.dia) || ins.dia)}</strong>
          <span>${escaparHTML(ins.mes)}</span>
        </div>
        <div class="hist-session-info">
          <div class="hist-session-title-row">
            <strong>${escaparHTML(meta)}</strong>
            ${mostrarTagRutina ? `<span class="badge">${escaparHTML(ses.rutina_nombre)}</span>` : ''}
          </div>
          <span class="muted">${ses.totalSeries} ${ses.totalSeries === 1 ? 'serie registrada' : 'series registradas'}</span>
        </div>
      </div>
      <div class="hist-session-right">
        <strong class="hist-session-vol">${Math.round(ses.totalVolumen).toLocaleString('es-PE')} kg</strong>
        <span class="hist-session-chev" aria-hidden="true">›</span>
      </div>
    </button>
  `;
}

function renderizarCarpetasHistorial() {
  const contenedor = document.getElementById('contenedor-historial-fechas');
  if (!contenedor) return;

  const btnRut = document.getElementById('hist-mode-routine');
  const btnDate = document.getElementById('hist-mode-date');
  if (btnRut) {
    const activo = modoCarpetas === 'routine';
    btnRut.classList.toggle('active', activo);
    btnRut.setAttribute('aria-selected', String(activo));
  }
  if (btnDate) {
    const activo = modoCarpetas === 'date';
    btnDate.classList.toggle('active', activo);
    btnDate.setAttribute('aria-selected', String(activo));
  }

  if (modoCarpetas === 'routine') {
    const targetId = AppState.obtenerTargetId();
    const porRutina = {};
    const ordenRutinas = [];
    const llaveNormal = {};

    const asegurarCarpeta = (nombreRaw) => {
      const nombre = String(nombreRaw || '').trim() || 'Entrenamiento';
      const norm = normalizarTextoHist(nombre);
      if (!llaveNormal[norm]) {
        llaveNormal[norm] = nombre;
        porRutina[nombre] = [];
        ordenRutinas.push(nombre);
      }
      return llaveNormal[norm];
    };

    (Array.isArray(rutinasHistorialCache) ? rutinasHistorialCache : []).forEach(r => {
      asegurarCarpeta(obtenerNombreVisibleRutinaHist(r, targetId));
    });

    sesionesCache.forEach(s => {
      const clave = asegurarCarpeta(s.rutina_nombre || 'Entrenamiento');
      porRutina[clave].push(s);
    });

    if (!ordenRutinas.length) {
      contenedor.innerHTML = `
        <div class="card historial-vacio">
          <p class="muted">Aún no tienes entrenamientos registrados.</p>
        </div>
      `;
      return;
    }

    if (!rutinaCarpetaAbierta || !porRutina[rutinaCarpetaAbierta]) {
      rutinaCarpetaAbierta = null;
      contenedor.innerHTML = `
        <div class="hist-folders-grid">
          ${ordenRutinas.map((nombre, idx) => {
            const lista = porRutina[nombre];
            const ultima = lista[0] || null;
            const acento = obtenerColorAcentoRutina(nombre, idx);
            const fechaSub = ultima ? formatearFechaRelativa(ultima.fecha_dia) : 'Sin sesiones aún';
            return `
              <button type="button" class="hist-folder-card rutina-accent-${acento}" data-open-rutina-folder="${escaparHTML(nombre)}">
                <div class="hist-folder-top">
                  <span class="hist-folder-icon-box" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z"/></svg>
                  </span>
                  <span class="badge routine-day-badge">${lista.length} ses.</span>
                </div>
                <div class="hist-folder-meta">
                  <strong>${escaparHTML(nombre)}</strong>
                  <span class="muted">${escaparHTML(fechaSub)}</span>
                </div>
              </button>
            `;
          }).join('')}
        </div>
      `;
      return;
    }

    const listaRut = porRutina[rutinaCarpetaAbierta];
    const acentoAbierto = obtenerColorAcentoRutina(rutinaCarpetaAbierta);
    const porMes = {};
    const ordenMeses = [];
    listaRut.forEach(s => {
      const mKey = obtenerClaveMes(s.fecha_dia);
      if (!porMes[mKey]) {
        porMes[mKey] = { label: obtenerEtiquetaMes(s.fecha_dia), sesiones: [] };
        ordenMeses.push(mKey);
      }
      porMes[mKey].sesiones.push(s);
    });

    contenedor.innerHTML = `
      <div class="hist-breadcrumb rutina-accent-${acentoAbierto}">
        <button type="button" class="hist-back-btn" data-hist-back="1">‹ Carpetas</button>
        <div class="hist-breadcrumb-right">
          <strong>${escaparHTML(rutinaCarpetaAbierta)}</strong>
          <span class="badge routine-day-badge">${listaRut.length}</span>
        </div>
      </div>
      ${listaRut.length ? `
        <div class="hist-accordion-list">
          ${ordenMeses.map((mKey, idx) => {
            const obj = porMes[mKey];
            const sfKey = `rut-${rutinaCarpetaAbierta}-${mKey}`;
            const abierto = subcarpetasAbiertas[sfKey] !== undefined ? subcarpetasAbiertas[sfKey] : idx === 0;
            return `
              <div class="hist-accordion">
                <button type="button" class="hist-accordion-trigger" data-toggle-subfolder="${escaparHTML(sfKey)}" aria-expanded="${abierto}">
                  <div class="hist-accordion-left">
                    <span>${abierto ? '📂' : '📁'}</span>
                    <div>
                      <strong>${escaparHTML(obj.label)}</strong>
                      <span class="muted">${obj.sesiones.length} ${obj.sesiones.length === 1 ? 'sesión' : 'sesiones'}</span>
                    </div>
                  </div>
                  <span class="hist-accordion-arrow${abierto ? ' is-open' : ''}" aria-hidden="true">▾</span>
                </button>
                ${abierto ? `<div class="hist-accordion-body">${obj.sesiones.map(s => renderizarFilaSesion(s, false)).join('')}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="card historial-vacio">
          <p class="muted">Aún no hay sesiones registradas para esta rutina.</p>
        </div>
      `}
    `;
    return;
  }

  if (!sesionesCache.length) {
    contenedor.innerHTML = `
      <div class="card historial-vacio">
        <p class="muted">Aún no tienes entrenamientos registrados.</p>
      </div>
    `;
    return;
  }

  // Modo "Por Fecha": Mes -> Semana -> Días
  const mesesMap = {};
  const mesesOrden = [];
  sesionesCache.forEach(s => {
    const mKey = obtenerClaveMes(s.fecha_dia);
    if (!mesesMap[mKey]) {
      mesesMap[mKey] = { label: obtenerEtiquetaMes(s.fecha_dia), semanas: {}, ordenSemanas: [], total: 0 };
      mesesOrden.push(mKey);
    }
    mesesMap[mKey].total++;
    const wLabel = obtenerEtiquetaSemanaMes(s.fecha_dia);
    if (!mesesMap[mKey].semanas[wLabel]) {
      mesesMap[mKey].semanas[wLabel] = [];
      mesesMap[mKey].ordenSemanas.push(wLabel);
    }
    mesesMap[mKey].semanas[wLabel].push(s);
  });

  contenedor.innerHTML = `
    <div class="hist-accordion-list">
      ${mesesOrden.map((mKey) => {
        const mObj = mesesMap[mKey];
        const mfKey = `date-m-${mKey}`;
        const mesAbierto = Boolean(subcarpetasAbiertas[mfKey]);

        return `
          <div class="hist-accordion">
            <button type="button" class="hist-accordion-trigger" data-toggle-subfolder="${escaparHTML(mfKey)}" aria-expanded="${mesAbierto}">
              <div class="hist-accordion-left">
                <span>${mesAbierto ? '📂' : '📁'}</span>
                <div>
                  <strong>${escaparHTML(mObj.label)}</strong>
                  <span class="muted">${mObj.total} ${mObj.total === 1 ? 'sesión' : 'sesiones'}</span>
                </div>
              </div>
              <span class="hist-accordion-arrow${mesAbierto ? ' is-open' : ''}" aria-hidden="true">▾</span>
            </button>
            ${mesAbierto ? `
              <div class="hist-accordion-body">
                ${mObj.ordenSemanas.map((wLabel, wIdx) => {
                  const wSesiones = mObj.semanas[wLabel];
                  const wfKey = `date-w-${mKey}-${wLabel}`;
                  const semAbierta = subcarpetasAbiertas[wfKey] !== undefined ? subcarpetasAbiertas[wfKey] : wIdx === 0;
                  return `
                    <div class="hist-subweek">
                      <button type="button" class="hist-subweek-trigger" data-toggle-subfolder="${escaparHTML(wfKey)}" aria-expanded="${semAbierta}">
                        <span>${escaparHTML(wLabel)} <em class="muted">(${wSesiones.length})</em></span>
                        <span class="hist-accordion-arrow${semAbierta ? ' is-open' : ''}" aria-hidden="true">▾</span>
                      </button>
                      ${semAbierta ? `<div class="hist-subweek-body">${wSesiones.map(s => renderizarFilaSesion(s, true)).join('')}</div>` : ''}
                    </div>
                  `;
                }).join('')}
              </div>
            ` : ''}
          </div>
        `;
      }).join('')}
    </div>
  `;
}

async function obtenerFilasCSVUsuario(targetId) {
  if (csvDetalleCache.targetId === targetId && Array.isArray(csvDetalleCache.filas)) {
    return csvDetalleCache.filas;
  }
  const lista = await obtenerCSVCompartido(targetId);
  csvDetalleCache = { targetId, filas: lista };
  return lista;
}

async function abrirDetalleSesionSheet(sesionKey) {
  const ses = sesionesCache.find(s => String(s.sesion_key) === String(sesionKey));
  if (!ses) return;

  const fechaTexto = formatearFecha(ses.fecha_dia, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
  const durTxt = formatearDuracionSeg(ses.duracion_sec);
  const soloLectura = AppState.esModoLectura();

  const renderEjercicios = (seriesDetalladas = null) => ses.ejercicios.map(item => {
    const tieneMejor = item.mejor_peso !== null && item.mejor_peso !== undefined
      && item.mejor_reps !== null && item.mejor_reps !== undefined;
    const badgeMejor = tieneMejor
      ? `${escaparHTML(item.mejor_peso)}×${escaparHTML(item.mejor_reps)}`
      : `Máx ${escaparHTML(item.peso_max)}kg`;

    const esClaveCsv = String(ses.sesion_key || '').startsWith('csv_');
    const setsDeDia = seriesDetalladas
      ? seriesDetalladas
          .filter(f => {
            if (f.ejercicio !== item.ejercicio) return false;
            if (!esClaveCsv && f.sesion_id) {
              return String(f.sesion_id) === String(ses.sesion_key);
            }
            return String(f.fecha).slice(0, 10) === ses.fecha_dia;
          })
          .sort((a, b) => Number(a.numero_serie) - Number(b.numero_serie))
      : [];

    return `
      <div class="hist-detail-ex">
        <div class="hist-detail-ex-head">
          <div>
            <strong>${escaparHTML(item.ejercicio)}</strong>
            <span class="badge historial-badge-grupo">${escaparHTML(item.grupo_muscular)}</span>
          </div>
          <span class="badge badge-success">${badgeMejor}</span>
        </div>
        ${setsDeDia.length ? `
          <div class="hist-detail-sets">
            ${setsDeDia.map(st => `
              <span class="hist-detail-set-pill">
                <strong>${escaparHTML(st.peso)}kg</strong> × ${escaparHTML(st.repeticiones)}
                <em class="muted">R${escaparHTML(st.rir ?? 0)}</em>
              </span>
            `).join('')}
          </div>
        ` : `<p class="muted" style="margin-top: 6px; font-size: 0.78rem;">${escaparHTML(item.total_series)} series • Vol: ${Math.round(Number(item.volumen_total) || 0)} kg</p>`}
      </div>
    `;
  }).join('');

  const html = `
    <div class="hist-detail-head">
      <span class="badge">${escaparHTML(fechaTexto)}</span>
      <h3 id="gt-sheet-title" class="gt-sheet-title" style="margin-top: 8px; margin-bottom: 4px;">${escaparHTML(ses.rutina_nombre)}</h3>
      <p class="muted">${durTxt ? `${escaparHTML(durTxt)} • ` : ''}${ses.totalSeries} series • <strong>${Math.round(ses.totalVolumen).toLocaleString('es-PE')} kg</strong></p>
    </div>
    <div id="hist-detail-ex-list" class="hist-detail-list">
      ${renderEjercicios(csvDetalleCache.targetId === AppState.obtenerTargetId() ? csvDetalleCache.filas : null)}
    </div>
    ${!soloLectura ? `
      <div class="hist-detail-footer hist-detail-footer-col">
        <button type="button" class="btn" id="hist-sheet-repetir">▶ Repetir esta rutina</button>
        <button type="button" class="btn btn-danger" id="hist-sheet-eliminar">Eliminar sesión del historial</button>
      </div>
    ` : ''}
  `;

  openSheet(html, (content) => {
    content.querySelector('#hist-sheet-repetir')?.addEventListener('click', async () => {
      if (AppState.esModoLectura()) return;
      const rutina = buscarRutinaParaRepetir(ses);
      closeSheet();
      document.querySelector('.nav-item[data-sec="entrenar"]')?.click();
      if (rutina && (rutina.ejercicios || []).length) {
        await cargarEntrenoDelDia(Number(rutina.dia_semana));
      } else {
        mostrarToast('No se encontró esa rutina configurada; elige una en Entrenar.', 'info');
      }
    });

    content.querySelector('#hist-sheet-eliminar')?.addEventListener('click', () => {
      if (AppState.esModoLectura()) return;
      openSheet(`
        <h3 id="gt-sheet-title" class="gt-sheet-title">¿Eliminar esta sesión?</h3>
        <p class="muted" style="margin-bottom: 16px;">
          Se borrarán permanentemente las ${escaparHTML(ses.totalSeries)} series de <strong>${escaparHTML(ses.rutina_nombre)}</strong> (${escaparHTML(fechaTexto)}).
        </p>
        <div class="gt-sheet-actions">
          <button type="button" class="btn btn-outline" id="hist-del-cancelar">Cancelar</button>
          <button type="button" class="btn btn-danger" id="hist-del-confirmar">Sí, eliminar</button>
        </div>
      `, (subContent) => {
        subContent.querySelector('#hist-del-cancelar')?.addEventListener('click', goBackSheet);
        subContent.querySelector('#hist-del-confirmar')?.addEventListener('click', async (ev) => {
          const btnConfirm = ev.currentTarget;
          btnConfirm.disabled = true;
          btnConfirm.textContent = 'Eliminando…';
          try {
            await peticionAPI('progreso.php', 'POST', {
              accion: 'eliminar_sesion',
              sesion_key: ses.sesion_key,
              fecha: ses.fecha_dia
            });
            csvDetalleCache = { targetId: null, filas: null };
            closeSheet();
            mostrarToast('Sesión eliminada del historial', 'success');
            await actualizarGrafico();
            window.dispatchEvent(new CustomEvent('gym:entreno-guardado'));
          } catch (err) {
            btnConfirm.disabled = false;
            btnConfirm.textContent = 'Sí, eliminar';
            mostrarToast(err.message || 'No se pudo eliminar la sesión', 'error');
          }
        });
      });
    });
  });

  if (csvDetalleCache.targetId !== AppState.obtenerTargetId() || !csvDetalleCache.filas) {
    try {
      const filasCsv = await obtenerFilasCSVUsuario(AppState.obtenerTargetId());
      const cont = document.getElementById('hist-detail-ex-list');
      if (cont && filasCsv.length) {
        cont.innerHTML = renderEjercicios(filasCsv);
      }
    } catch (_) {}
  }
}

export async function cargarHistorialResumen() {
  const targetId = AppState.obtenerTargetId();
  if (ultimoTargetHist !== targetId) {
    subcarpetasAbiertas = {};
    ultimoTargetHist = targetId;
  }
  const contenedor = document.getElementById('contenedor-historial-fechas');
  if (!contenedor) return;

  try {
    const [resHist, resCsv, resRutinas] = await Promise.allSettled([
      peticionAPI(`progreso.php?accion=historial&rango=mes&usuario_id=${targetId}`),
      obtenerCSVCompartido(targetId),
      peticionAPI(`rutinas.php?usuario_id=${targetId}`)
    ]);

    const filasRecientes = resHist.status === 'fulfilled' && Array.isArray(resHist.value) ? resHist.value : [];
    const filasCsv = resCsv.status === 'fulfilled' && Array.isArray(resCsv.value) ? resCsv.value : [];
    const rutinas = resRutinas.status === 'fulfilled' && Array.isArray(resRutinas.value) ? resRutinas.value : [];

    if (resHist.status !== 'fulfilled' && resCsv.status !== 'fulfilled') {
      throw new Error('Error al cargar historial');
    }

    csvDetalleCache = { targetId, filas: filasCsv };
    rutinasHistorialCache = rutinas;
    sesionesCache = combinarHistorialCompleto(filasRecientes, filasCsv, rutinas);

    const totalVolumen = sesionesCache.reduce((acc, s) => acc + s.totalVolumen, 0);
    const volTexto = totalVolumen >= 1000
      ? `${(totalVolumen / 1000).toFixed(1).replace(/\.0$/, '')}t`
      : `${Math.round(totalVolumen)} kg`;

    const statSesEl = document.getElementById('stat-sesiones');
    const statVolEl = document.getElementById('stat-volumen');
    const statSemEl = document.getElementById('stat-semana');
    if (statSesEl) statSesEl.textContent = String(sesionesCache.length);
    if (statVolEl) statVolEl.textContent = volTexto;
    if (statSemEl) statSemEl.textContent = calcularRutinasHechasSemana(sesionesCache, rutinas);

    renderizarCarpetasHistorial();
    renderizarAnaliticaMuscular();
  } catch (err) {
    sesionesCache = [];
    rutinasHistorialCache = [];
    csvDetalleCache = { targetId: null, filas: [] };
    renderizarAnaliticaMuscular();
    contenedor.innerHTML = `
      <div class="card historial-vacio">
        <p class="muted historial-error">No se pudo cargar el historial.</p>
      </div>
    `;
  }
}

/**
 * Desplaza una fecha ISO ('YYYY-MM-DD') una cantidad exacta de días calendario.
 */
function desplazarFechaISO(fechaISO, dias) {
  const base = new Date(`${fechaISO}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + dias);
  return base.toISOString().slice(0, 10);
}

/**
 * Normaliza el grupo muscular ignorando mayúsculas y tildes dentro de la taxonomía fija.
 */
function normalizarGrupoMuscular(grupo) {
  const txt = normalizarTextoHist(grupo);
  if (!txt) return 'Core / Otros';
  if (/(pecho|pectoral)/.test(txt)) return 'Pecho';
  if (/(espalda|dorsal|trapecio|lumbar)/.test(txt)) return 'Espalda';
  if (/(pierna|cuadricep|femoral|isquio|gluteo|gemelo|pantorrilla|aductor|abductor)/.test(txt)) return 'Pierna';
  if (/(hombro|deltoide)/.test(txt)) return 'Hombro';
  if (/(brazo|bicep|tricep|antebrazo)/.test(txt)) return 'Brazo';
  return 'Core / Otros';
}

/**
 * Agrupa las series registradas de la semana elegida (Lun-Dom Lima) frente a la previa.
 */
function calcularResumenMuscularSemanal(filasCsv = [], semanaMode = 'current') {
  const inicioSemanaVigente = obtenerInicioSemanaLima();
  const inicioObjetivo = semanaMode === 'previous'
    ? desplazarFechaISO(inicioSemanaVigente, -7)
    : inicioSemanaVigente;
  const finObjetivo = desplazarFechaISO(inicioObjetivo, 6);
  const inicioPrevia = desplazarFechaISO(inicioObjetivo, -7);
  const finPrevia = desplazarFechaISO(inicioObjetivo, -1);

  const acumulados = {};
  MUSCULO_META.forEach(m => {
    acumulados[m.nombre] = { ...m, series: 0, seriesPrevias: 0, volumen: 0 };
  });

  (filasCsv || []).forEach(fila => {
    const fecha = String(fila?.fecha || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return;

    const enObjetivo = fecha >= inicioObjetivo && fecha <= finObjetivo;
    const enPrevia = fecha >= inicioPrevia && fecha <= finPrevia;
    if (!enObjetivo && !enPrevia) return;

    const grupo = normalizarGrupoMuscular(fila?.grupo_muscular);
    const bucket = acumulados[grupo] || acumulados['Core / Otros'];
    if (enObjetivo) {
      const peso = Math.max(0, Number(fila?.peso || 0) || 0);
      const reps = Math.max(0, Number(fila?.repeticiones || 0) || 0);
      bucket.series += 1;
      bucket.volumen += peso * reps;
    }
    if (enPrevia) {
      bucket.seriesPrevias += 1;
    }
  });

  const grupos = Object.values(acumulados);
  const maxSeries = grupos.reduce((max, g) => Math.max(max, g.series), 0);
  const totalSeries = grupos.reduce((acc, g) => acc + g.series, 0);
  const totalVolumen = grupos.reduce((acc, g) => acc + g.volumen, 0);

  const activos = grupos
    .filter(g => g.series > 0 || g.seriesPrevias > 0)
    .map(g => {
      const delta = g.series - g.seriesPrevias;
      const pct = maxSeries > 0 ? Math.round((g.series / maxSeries) * 100) : 0;
      return { ...g, delta, pct };
    })
    .sort((a, b) => b.series - a.series || b.volumen - a.volumen || b.seriesPrevias - a.seriesPrevias);

  return {
    inicioObjetivo,
    finObjetivo,
    totalSeries,
    totalVolumen,
    grupos: activos
  };
}

/**
 * Renderiza la tarjeta semanal de volumen y series por grupo muscular en Historial.
 */
function renderizarAnaliticaMuscular() {
  const listaEl = document.getElementById('muscle-analytics-list');
  const resumenEl = document.getElementById('muscle-analytics-summary');
  if (!listaEl) return;

  const resumen = calcularResumenMuscularSemanal(csvDetalleCache.filas || [], semanaMuscularActual);
  const volLabel = `${Math.round(resumen.totalVolumen).toLocaleString('es-ES')} kg`;

  if (resumenEl) {
    resumenEl.textContent = resumen.totalSeries > 0
      ? `${resumen.totalSeries} ${resumen.totalSeries === 1 ? 'serie' : 'series'} • ${volLabel} (ref. 10–20 s/sem)`
      : '0 series registradas (ref. 10–20 s/sem)';
  }

  if (resumen.totalSeries === 0) {
    const labelSemana = semanaMuscularActual === 'previous' ? 'la semana pasada' : 'esta semana';
    listaEl.innerHTML = `<p class="muted muscle-analytics-empty">Sin series registradas en ${labelSemana}.</p>`;
    return;
  }

  listaEl.innerHTML = resumen.grupos.map(g => {
    const deltaClase = g.delta > 0 ? 'up' : (g.delta < 0 ? 'down' : 'flat');
    const deltaTexto = g.delta > 0 ? `+${g.delta}` : (g.delta < 0 ? String(g.delta) : '=');
    const volGrupo = `${Math.round(g.volumen).toLocaleString('es-ES')} kg`;
    const seriesLabel = `${g.series} ${g.series === 1 ? 'serie' : 'series'}`;

    return `
      <div class="muscle-stat-row">
        <div class="muscle-stat-top">
          <span class="muscle-stat-badge">
            <span class="muscle-stat-dot" style="background:${escaparHTML(g.color)}" aria-hidden="true"></span>
            <span>${escaparHTML(g.nombre)}</span>
          </span>
          <div class="muscle-stat-metrics">
            <span class="muscle-stat-sets">${seriesLabel}</span>
            <span class="muscle-delta-pill ${deltaClase}" title="Respecto a la semana anterior">${deltaTexto}</span>
            <span class="muscle-stat-vol">${volGrupo}</span>
          </div>
        </div>
        <div class="muscle-bar-track" aria-hidden="true">
          <div class="muscle-bar-fill" style="width:${g.pct}%;background:${escaparHTML(g.color)}"></div>
        </div>
      </div>
    `;
  }).join('');
}

function renderizarFallbackSVG(wrap, puntos, valores) {
  const w = 320;
  const h = 190;
  const padX = 28;
  const padY = 26;
  let minV = Math.min(...valores);
  let maxV = Math.max(...valores);
  if (minV === maxV) {
    minV = Math.max(0, minV - 5);
    maxV += 5;
  }

  const coords = puntos.map((p, i) => {
    const x = puntos.length === 1 ? w / 2 : padX + (i / (puntos.length - 1)) * (w - padX * 2);
    const y = h - padY - ((valores[i] - minV) / (maxV - minV)) * (h - padY * 2);
    return { x, y, label: p.label, val: valores[i] };
  });

  const poly = coords.map(c => `${c.x},${c.y}`).join(' ');
  const area = coords.length > 1
    ? `${coords[0].x},${h - padY} ${poly} ${coords[coords.length - 1].x},${h - padY}`
    : '';

  wrap.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" class="chart-svg-fallback" role="img" aria-label="Gráfica de progreso">
      <line x1="${padX}" y1="${h - padY}" x2="${w - padX}" y2="${h - padY}" stroke="var(--border)" stroke-width="1" />
      ${area ? `<polygon fill="var(--accent-soft)" points="${area}" />` : ''}
      <polyline fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${poly}" />
      ${coords.map(c => `
        <circle cx="${c.x}" cy="${c.y}" r="4.5" fill="var(--success)" stroke="var(--surface)" stroke-width="1.5" />
        <text x="${c.x}" y="${c.y - 9}" fill="var(--text)" font-size="10" font-weight="700" text-anchor="middle">${escaparHTML(c.val)}</text>
        <text x="${c.x}" y="${h - 7}" fill="var(--text-muted)" font-size="10" text-anchor="middle">${escaparHTML(c.label)}</text>
      `).join('')}
    </svg>
  `;
}

async function renderizarGraficoProgreso() {
  const select = document.getElementById('filtro-ejercicio-grafico');
  const canvas = document.getElementById('grafico-pesos');
  const svgWrap = document.getElementById('svg-chart-fallback');
  const estadoVacio = document.getElementById('grafico-estado-vacio');
  const tituloEl = document.getElementById('titulo-grafico-progreso');
  const badgePrEl = document.getElementById('badge-pr-grafico');
  const countEl = document.getElementById('chart-sessions-count');

  if (!select || !canvas) return;

  const ejercicioId = select.value;
  const meta = METRICAS_CONFIG[metricaActual] || METRICAS_CONFIG.peso_maximo;

  if (tituloEl) {
    tituloEl.textContent = meta.subtitle;
  }

  const mostrarVacio = (mensaje) => {
    if (instanciaGrafico) {
      instanciaGrafico.destroy();
      instanciaGrafico = null;
    }
    if (countEl) countEl.textContent = '0 sesiones';
    if (badgePrEl) badgePrEl.textContent = 'Sin datos';
    canvas.classList.add('hidden');
    svgWrap?.classList.add('hidden');
    if (estadoVacio) {
      estadoVacio.classList.remove('hidden');
      estadoVacio.innerHTML = `<p class="muted">${escaparHTML(mensaje)}</p>`;
    }
  };

  if (!ejercicioId) {
    mostrarVacio('Aún no hay series registradas para este ejercicio.');
    return;
  }

  try {
    const targetId = AppState.obtenerTargetId();
    const respuesta = await peticionAPI(`progreso.php?accion=grafico&usuario_id=${targetId}&ejercicio_id=${ejercicioId}`);
    const datos = Array.isArray(respuesta) ? respuesta : [];

    if (!datos.length) {
      mostrarVacio('Aún no hay series registradas para este ejercicio.');
      return;
    }

    const puntos = datos.map(d => {
      const fechaBase = d.fecha || d.mes;
      const etiqueta = d.fecha
        ? formatearFecha(d.fecha, { day: '2-digit', month: 'short' })
        : (d.mes || '');
      return {
        label: etiqueta || fechaBase,
        valor: Math.round((Number(d[metricaActual] ?? d.peso_maximo ?? 0)) * 10) / 10
      };
    });
    const valores = puntos.map(p => p.valor);
    const mejor = Math.max(...valores);

    if (countEl) countEl.textContent = `${puntos.length} ${puntos.length === 1 ? 'sesión' : 'sesiones'}`;
    if (badgePrEl) badgePrEl.textContent = `${mejor.toLocaleString('es-PE')} kg`;
    if (estadoVacio) estadoVacio.classList.add('hidden');

    if (typeof window.Chart !== 'undefined') {
      try {
        svgWrap?.classList.add('hidden');
        canvas.classList.remove('hidden');

        const esClaro = document.documentElement.getAttribute('data-theme') === 'light';
        const colorTexto = esClaro ? '#475569' : '#94a3b8';
        const colorGrilla = esClaro ? 'rgba(15, 23, 42, 0.08)' : 'rgba(39, 44, 56, 0.65)';
        const colorLinea = esClaro ? '#256bd0' : '#2f80ed';
        const colorRelleno = esClaro ? 'rgba(37, 107, 208, 0.14)' : 'rgba(47, 128, 237, 0.18)';
        const colorPunto = esClaro ? '#16a34a' : '#22c55e';

        if (instanciaGrafico) {
          instanciaGrafico.destroy();
        }

        instanciaGrafico = new window.Chart(canvas, {
          type: 'line',
          data: {
            labels: puntos.map(p => p.label),
            datasets: [{
              label: meta.label,
              data: valores,
              borderColor: colorLinea,
              backgroundColor: colorRelleno,
              borderWidth: 2.5,
              pointBackgroundColor: colorPunto,
              pointRadius: 4,
              tension: 0.3,
              fill: true
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: colorTexto, font: { size: 11 } }, grid: { color: colorGrilla } },
              y: { ticks: { color: colorTexto, font: { size: 11 } }, grid: { color: colorGrilla }, beginAtZero: false }
            }
          }
        });
        return;
      } catch (_) {}
    }

    if (svgWrap) {
      canvas.classList.add('hidden');
      svgWrap.classList.remove('hidden');
      renderizarFallbackSVG(svgWrap, puntos, valores);
    }
  } catch (err) {
    if (badgePrEl) badgePrEl.textContent = 'Error';
    if (countEl) countEl.textContent = '0 sesiones';
    canvas.classList.add('hidden');
    svgWrap?.classList.add('hidden');
    if (estadoVacio) {
      estadoVacio.classList.remove('hidden');
      estadoVacio.innerHTML = '<p class="muted historial-error">No se pudo cargar el gráfico.</p>';
    }
  }
}

export async function actualizarGrafico() {
  await cargarHistorialResumen();
  await renderizarGraficoProgreso();
}

function cambiarSubtabHistorial(subtab) {
  subtabActual = subtab === 'graficas' ? 'graficas' : 'lista';
  const panelLista = document.getElementById('panel-historial-lista');
  const panelGraficas = document.getElementById('panel-historial-graficas');

  if (panelLista) panelLista.classList.toggle('hidden', subtabActual !== 'lista');
  if (panelGraficas) panelGraficas.classList.toggle('hidden', subtabActual !== 'graficas');

  document.querySelectorAll('[data-subtab-hist]').forEach(btn => {
    const activo = btn.dataset.subtabHist === subtabActual;
    btn.classList.toggle('active', activo);
    btn.setAttribute('aria-selected', String(activo));
  });

  if (subtabActual === 'graficas') {
    renderizarGraficoProgreso();
  }
}

function escaparCeldaCSV(valor) {
  const txt = String(valor ?? '');
  if (/[",\r\n]/.test(txt)) {
    return `"${txt.replace(/"/g, '""')}"`;
  }
  return txt;
}

async function exportarHistorialCSV() {
  try {
    const targetId = AppState.obtenerTargetId();
    const filas = await peticionAPI(`progreso.php?accion=csv&usuario_id=${targetId}`);
    const lista = Array.isArray(filas) ? filas : [];

    if (!lista.length) {
      mostrarToast('Aún no hay series registradas para exportar.', 'info');
      return;
    }

    const cabeceras = [
      'Fecha',
      'Rutina',
      'Ejercicio',
      'Grupo Muscular',
      'Serie',
      'Peso (kg)',
      'Repeticiones',
      'RIR',
      'Volumen Serie (kg)',
      '1RM Estimado (kg)'
    ];

    const filasOrdenadas = [...lista].sort((a, b) => {
      const fA = String(a.fecha || '').slice(0, 10);
      const fB = String(b.fecha || '').slice(0, 10);
      if (fA !== fB) return fB.localeCompare(fA);
      const eCmp = String(a.ejercicio || '').localeCompare(String(b.ejercicio || ''), 'es');
      if (eCmp !== 0) return eCmp;
      return (Number(a.numero_serie) || 0) - (Number(b.numero_serie) || 0);
    });

    const lineasCSV = [
      cabeceras.map(escaparCeldaCSV).join(','),
      ...filasOrdenadas.map(f => {
        const fecha = String(f.fecha || '').slice(0, 10);
        const rutina = f.rutina_nombre || 'Entrenamiento';
        const ejercicio = f.ejercicio || '';
        const grupo = f.grupo_muscular || 'General';
        const serie = Number(f.numero_serie) || 1;
        const peso = Number(f.peso) || 0;
        const reps = Number(f.repeticiones) || 0;
        const rir = f.rir !== null && f.rir !== undefined && f.rir !== '' ? Number(f.rir) : 0;
        const volSerie = Math.round(peso * reps * 100) / 100;
        const e1rm = (peso > 0 && reps > 0)
          ? Math.round(peso * (1 + reps / 30) * 10) / 10
          : 0;

        return [
          fecha,
          rutina,
          ejercicio,
          grupo,
          serie,
          peso,
          reps,
          rir,
          volSerie,
          e1rm
        ].map(escaparCeldaCSV).join(',');
      })
    ];

    const blob = new Blob(['\uFEFF' + lineasCSV.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const fechaLocal = obtenerFechaLima();
    const link = document.createElement('a');
    link.href = url;
    link.download = `GymTrack_Historial_${fechaLocal}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch (err) {
    mostrarToast(err.message, 'error');
  }
}

export function initProgreso() {
  document.getElementById('filtro-ejercicio-grafico')?.addEventListener('change', renderizarGraficoProgreso);
  document.getElementById('btn-descargar-csv')?.addEventListener('click', exportarHistorialCSV);

  document.querySelectorAll('[data-subtab-hist]').forEach(btn => {
    btn.addEventListener('click', () => {
      cambiarSubtabHistorial(btn.dataset.subtabHist);
    });
  });

  document.querySelectorAll('[data-hist-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      modoCarpetas = btn.dataset.histMode === 'date' ? 'date' : 'routine';
      rutinaCarpetaAbierta = null;
      renderizarCarpetasHistorial();
    });
  });

  document.getElementById('contenedor-historial-fechas')?.addEventListener('click', (e) => {
    const btnFolder = e.target.closest('[data-open-rutina-folder]');
    if (btnFolder) {
      rutinaCarpetaAbierta = btnFolder.dataset.openRutinaFolder || null;
      renderizarCarpetasHistorial();
      return;
    }

    if (e.target.closest('[data-hist-back]')) {
      rutinaCarpetaAbierta = null;
      renderizarCarpetasHistorial();
      return;
    }

    const btnSub = e.target.closest('[data-toggle-subfolder]');
    if (btnSub) {
      const key = btnSub.dataset.toggleSubfolder;
      const actual = btnSub.getAttribute('aria-expanded') === 'true';
      subcarpetasAbiertas[key] = !actual;
      renderizarCarpetasHistorial();
      return;
    }

    const btnSes = e.target.closest('[data-hist-sesion]');
    if (btnSes) {
      abrirDetalleSesionSheet(btnSes.dataset.histSesion);
    }
  });

  document.querySelectorAll('[data-muscle-week]').forEach(btn => {
    btn.addEventListener('click', () => {
      semanaMuscularActual = btn.dataset.muscleWeek === 'previous' ? 'previous' : 'current';
      document.querySelectorAll('[data-muscle-week]').forEach(b => {
        const activo = b === btn;
        b.classList.toggle('active', activo);
        b.setAttribute('aria-selected', String(activo));
      });
      renderizarAnaliticaMuscular();
    });
  });

  document.querySelectorAll('[data-metrica-grafico]').forEach(btn => {
    btn.addEventListener('click', () => {
      metricaActual = btn.dataset.metricaGrafico || 'peso_maximo';
      document.querySelectorAll('[data-metrica-grafico]').forEach(b => {
        const activo = b === btn;
        b.classList.toggle('active', activo);
        b.setAttribute('aria-pressed', String(activo));
      });
      renderizarGraficoProgreso();
    });
  });
}
