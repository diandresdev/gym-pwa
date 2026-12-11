import { escaparHTML } from '../core/utils.js';
import { openSheet, closeSheet } from '../main.js';

function encontrarIndiceSeriePendiente(ej) {
  const idx = ej.series.findIndex(s => !s.completada);
  return idx >= 0 ? idx : Math.max(0, ej.series.length - 1);
}

export function actualizarMetricasEntrenoUI(estado) {
  if (!estado || !estado.ejercicios) return;

  let total = 0;
  let hechas = 0;
  let volumen = 0;

  estado.ejercicios.forEach(ej => {
    ej.series.forEach(s => {
      total++;
      if (s.completada) {
        hechas++;
        volumen += (Number(s.peso) || 0) * (Number(s.repeticiones) || 0);
      }
    });
  });

  const porcentaje = total > 0 ? Math.round((hechas / total) * 100) : 0;
  const barra = document.getElementById('barra-progreso-series');
  const volEl = document.getElementById('aw-volumen-vivo');
  const serEl = document.getElementById('aw-series-vivo');
  const minSerEl = document.getElementById('min-entreno-series');
  const minProgEl = document.getElementById('min-entreno-progreso');

  if (barra) barra.style.width = `${porcentaje}%`;
  if (volEl) volEl.textContent = `${Math.round(volumen).toLocaleString('es-PE')} kg`;
  if (serEl) serEl.textContent = `${hechas}/${total}`;
  if (minSerEl) minSerEl.textContent = `${hechas} / ${total} series`;
  if (minProgEl) minProgEl.style.width = `${porcentaje}%`;
}

function renderizarStepperEjercicios(estado, soloLectura) {
  const stepper = document.getElementById('aw-exercise-stepper');
  if (!stepper || !estado) return;

  const esEnfoque = estado.viewMode !== 'list';
  const pills = estado.ejercicios.map((ej, idx) => {
    const hechas = ej.series.filter(s => s.completada).length;
    const total = ej.series.length;
    const completo = total > 0 && hechas === total;
    const actual = esEnfoque && Number(estado.currentExIdx) === idx;
    const nombreCorto = ej.nombre.length > 14 ? `${ej.nombre.slice(0, 13)}…` : ej.nombre;

    let cls = 'aw-step-pill';
    if (actual) cls += ' is-current';
    else if (completo) cls += ' is-done';

    return `
      <button type="button" class="${cls}" data-aw-jump="${idx}" role="tab" aria-selected="${actual}">
        <span>${idx + 1}. ${escaparHTML(nombreCorto)}</span>
        ${completo ? '<strong>✓</strong>' : (hechas > 0 ? `<span class="aw-step-count">${hechas}/${total}</span>` : '')}
      </button>
    `;
  }).join('');

  stepper.innerHTML = pills + (!soloLectura
    ? `<button type="button" class="aw-step-pill aw-step-add" data-aw-open-add="1">+ Añadir</button>`
    : '');
}

function renderizarTarjetaEjercicio(ej, ejIdx, estado, soloLectura, esModoLista) {
  const hechas = ej.series.filter(s => s.completada).length;
  const todasHechas = ej.series.length > 0 && hechas === ej.series.length;
  const colapsada = esModoLista && todasHechas && Boolean(estado.collapsedCompleted?.[ejIdx]);

  if (colapsada) {
    return `
      <button type="button" class="card aw-collapsed-card" data-aw-toggle-collapse="${ejIdx}">
        <div class="aw-collapsed-left">
          <span class="aw-collapsed-check">✓</span>
          <div>
            <strong>${escaparHTML(ej.nombre)}</strong>
            <span class="muted">${hechas} ${hechas === 1 ? 'serie completada' : 'series completadas'}</span>
          </div>
        </div>
        <span class="muted aw-collapsed-ver">Ver ▾</span>
      </button>
    `;
  }

  const pendingIdx = encontrarIndiceSeriePendiente(ej);
  const activeSetIdx = (estado.activeSet && Number(estado.activeSet.exIdx) === ejIdx)
    ? Number(estado.activeSet.setIdx)
    : pendingIdx;

  const filasHTML = ej.series.map((s, sIdx) => {
    const tieneMarcaPrevia = String(s.peso_anterior ?? '') !== '' && String(s.reps_anterior ?? '') !== '';
    const esEnfocada = !soloLectura && !s.completada && sIdx === activeSetIdx;
    const rirKey = `${ejIdx}-${sIdx}`;
    const rirAbierto = !soloLectura && estado.openRirPicker === rirKey;
    const rirVal = s.rir !== '' && s.rir !== undefined && s.rir !== null ? String(s.rir) : '';
    const rirDisplay = rirVal !== '' ? (Number(rirVal) >= 4 ? '4+' : rirVal) : (s.rir_anterior !== undefined && s.rir_anterior !== '' ? String(s.rir_anterior) : '1');
    const rirEsGhost = rirVal === '';

    return `
      <div class="serie-item${s.completada ? ' serie-completada' : ''}${esEnfocada ? ' serie-enfocada' : ''}" data-serie-item="${ejIdx}-${sIdx}">
        <div class="serie-row serie-row-5">
          <button type="button" class="serie-num-btn${s.completada ? ' is-done' : (esEnfocada ? ' is-active' : '')}" data-aw-focus-set="${ejIdx}-${sIdx}" aria-label="Serie ${escaparHTML(s.numero_serie)}">
            #${escaparHTML(s.numero_serie)}
          </button>
          <input type="number" inputmode="decimal" step="0.5" enterkeyhint="next" placeholder="${escaparHTML(s.peso_anterior || 'kg')}" value="${escaparHTML(s.peso)}"
            data-ej="${ejIdx}" data-serie="${sIdx}" data-campo="peso" ${soloLectura ? 'disabled' : ''} />
          <input type="number" inputmode="numeric" enterkeyhint="done" placeholder="${escaparHTML(s.reps_anterior || 'reps')}" value="${escaparHTML(s.repeticiones)}"
            data-ej="${ejIdx}" data-serie="${sIdx}" data-campo="repeticiones" ${soloLectura ? 'disabled' : ''} />
          <button type="button" class="serie-rir-btn${rirEsGhost ? ' is-ghost' : ''}${rirAbierto ? ' is-open' : ''}" data-toggle-rir="${rirKey}" ${soloLectura ? 'disabled' : ''} aria-expanded="${rirAbierto}" aria-label="RIR serie ${escaparHTML(s.numero_serie)}">
            ${escaparHTML(rirDisplay)}
          </button>
          <button type="button" class="btn ${s.completada ? 'btn-check-done' : 'btn-outline'}"
            data-check-ej="${ejIdx}" data-check-serie="${sIdx}" ${soloLectura ? 'disabled' : ''} aria-label="Completar serie ${escaparHTML(s.numero_serie)}">
            ✓
          </button>
        </div>

        ${rirAbierto ? `
          <div class="aw-rir-picker" role="group" aria-label="Seleccionar RIR">
            <span class="muted aw-rir-label">RIR:</span>
            <div class="aw-rir-pills">
              ${[0, 1, 2, 3, 4].map(val => {
                const label = val === 4 ? '4+' : String(val);
                const on = rirVal === String(val);
                return `<button type="button" class="aw-rir-pill${on ? ' active' : ''}" data-pick-rir="${rirKey}" data-rir-val="${val}" aria-pressed="${on}">${label}</button>`;
              }).join('')}
            </div>
          </div>
        ` : ''}

        ${esEnfocada && !rirAbierto ? `
          <div class="aw-quick-tune">
            ${tieneMarcaPrevia ? `
              <button type="button" class="serie-anterior-btn aw-ant-inline" data-copiar-ej="${ejIdx}" data-copiar-serie="${sIdx}" title="Tocar para copiar valores anteriores">
                Ant: <strong>${escaparHTML(s.peso_anterior)}×${escaparHTML(s.reps_anterior)}</strong>
              </button>
            ` : `<span class="muted aw-ant-txt">Sin marca</span>`}
            <div class="aw-tune-btns">
              <button type="button" class="aw-tune-btn" data-tune-ej="${ejIdx}" data-tune-serie="${sIdx}" data-tune-campo="peso" data-tune-delta="-2.5">-2.5</button>
              <button type="button" class="aw-tune-btn" data-tune-ej="${ejIdx}" data-tune-serie="${sIdx}" data-tune-campo="peso" data-tune-delta="2.5">+2.5</button>
              <button type="button" class="aw-tune-btn" data-tune-ej="${ejIdx}" data-tune-serie="${sIdx}" data-tune-delta="5" data-tune-campo="peso">+5kg</button>
              <button type="button" class="aw-tune-btn aw-tune-accent" data-tune-ej="${ejIdx}" data-tune-serie="${sIdx}" data-tune-campo="repeticiones" data-tune-delta="1">+1 rep</button>
              ${sIdx > 0 ? `<button type="button" class="aw-tune-btn" data-copiar-prev-set="${ejIdx}-${sIdx}" title="Copiar serie anterior">=S${sIdx}</button>` : ''}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  const videoUrl = ej.video_url || `https://www.tiktok.com/search?q=${encodeURIComponent(ej.nombre)}`;

  return `
    <div class="card aw-exercise-card" id="aw-ex-card-${ejIdx}">
      <div class="entreno-ej-header">
        <div class="aw-ej-title-wrap">
          <div class="aw-ej-badges">
            <span class="badge">${escaparHTML(ej.grupo_muscular || 'General')}</span>
            ${esModoLista && todasHechas ? `<button type="button" class="aw-collapse-btn" data-aw-toggle-collapse="${ejIdx}">✓ Ocultar</button>` : ''}
          </div>
          <h3>${escaparHTML(ej.nombre)}</h3>
          ${ej.nota ? `<p class="aw-ex-note">📝 ${escaparHTML(ej.nota)}</p>` : ''}
        </div>
        <div class="aw-ej-actions">
          <button type="button" class="aw-tiktok-link" data-aw-video-url="${escaparHTML(videoUrl)}" title="Ver técnica en TikTok">▶ Ver</button>
          ${!soloLectura ? `<button type="button" class="aw-ex-dots-btn" data-aw-ex-options="${ejIdx}" aria-label="Opciones de ${escaparHTML(ej.nombre)}">•••</button>` : ''}
        </div>
      </div>

      <div class="serie-row serie-row-5 serie-table-head muted">
        <span>Serie</span>
        <span>KG</span>
        <span>Reps</span>
        <span>RIR</span>
        <span>✓</span>
      </div>

      ${filasHTML}

      ${!soloLectura ? `
        <div class="aw-card-footer-btns">
          <button type="button" class="btn btn-outline btn-add-serie" data-add-serie="${ejIdx}">
            + Añadir serie
          </button>
          ${ej.series.length > 1 ? `
            <button type="button" class="btn btn-outline aw-del-serie-btn" data-del-serie="${ejIdx}">
              - Quitar
            </button>
          ` : ''}
        </div>
      ` : ''}
    </div>
  `;
}

function renderizarBarraInferiorEntreno(estado, soloLectura) {
  const bar = document.getElementById('aw-bottom-bar');
  if (!bar) return;

  if (!estado || !estado.ejercicios.length || soloLectura) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }

  bar.classList.remove('hidden');
  const esEnfoque = estado.viewMode !== 'list';
  const idx = Number(estado.currentExIdx) || 0;
  const total = estado.ejercicios.length;
  const esPrimero = idx <= 0;
  const esUltimo = idx >= total - 1;

  const accionesComunes = `
    <div class="aw-bottom-actions">
      <button type="button" class="btn btn-outline aw-btn-add-ex" data-aw-open-add="1">+ Añadir ejercicio</button>
      <button type="button" class="btn btn-danger aw-btn-discard" data-aw-discard="1">Descartar rutina</button>
    </div>
  `;

  if (esEnfoque) {
    bar.innerHTML = `
      <div class="aw-focus-nav">
        <button type="button" class="btn btn-outline aw-nav-prev" data-aw-prev="1" ${esPrimero ? 'disabled' : ''}>← Ant.</button>
        <span class="aw-nav-counter">Ej. ${idx + 1} de ${total}</span>
        ${esUltimo
          ? `<button type="button" class="btn aw-nav-finish" data-aw-finish="1">Finalizar ✓</button>`
          : `<button type="button" class="btn aw-nav-next" data-aw-next="1">Siguiente →</button>`}
      </div>
      ${accionesComunes}
    `;
  } else {
    bar.innerHTML = accionesComunes;
  }
}

export function renderizarEntrenoUI(estado, soloLectura) {
  const contenedor = document.getElementById('contenedor-series-vivo');
  if (!contenedor) return;

  if (!estado || !estado.ejercicios.length) {
    contenedor.innerHTML = '';
    renderizarBarraInferiorEntreno(null, soloLectura);
    return;
  }

  const esEnfoque = estado.viewMode !== 'list';
  const btnFocus = document.getElementById('btn-aw-enfoque');
  const btnList = document.getElementById('btn-aw-lista');
  if (btnFocus) {
    btnFocus.classList.toggle('active', esEnfoque);
    btnFocus.setAttribute('aria-pressed', String(esEnfoque));
  }
  if (btnList) {
    btnList.classList.toggle('active', !esEnfoque);
    btnList.setAttribute('aria-pressed', String(!esEnfoque));
  }

  if (estado.currentExIdx >= estado.ejercicios.length) {
    estado.currentExIdx = Math.max(0, estado.ejercicios.length - 1);
  }

  actualizarMetricasEntrenoUI(estado);
  renderizarStepperEjercicios(estado, soloLectura);

  if (esEnfoque) {
    const idx = Number(estado.currentExIdx) || 0;
    contenedor.innerHTML = renderizarTarjetaEjercicio(estado.ejercicios[idx], idx, estado, soloLectura, false);
  } else {
    contenedor.innerHTML = estado.ejercicios
      .map((ej, idx) => renderizarTarjetaEjercicio(ej, idx, estado, soloLectura, true))
      .join('');
  }

  renderizarBarraInferiorEntreno(estado, soloLectura);
}

export function abrirSheetAnadirEjercicio({ catalogo, onSeleccionar }) {
  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Añadir ejercicio a la sesión</h3>
    <div class="gt-field" style="margin-bottom: 12px;">
      <input type="search" id="aw-add-ex-search" placeholder="Buscar ejercicio o grupo..." aria-label="Buscar ejercicio" />
    </div>
    <div id="aw-add-ex-list" class="modal-rutinas-lista"></div>
  `;

  openSheet(html, (content) => {
    const listEl = content.querySelector('#aw-add-ex-list');
    const searchEl = content.querySelector('#aw-add-ex-search');

    const renderLista = (q = '') => {
      const norm = q.trim().toLowerCase();
      const filtrados = (catalogo || []).filter(e =>
        !norm || String(e.nombre || '').toLowerCase().includes(norm) || String(e.grupo_muscular || '').toLowerCase().includes(norm)
      );

      if (!filtrados.length) {
        listEl.innerHTML = '<p class="muted" style="text-align: center; padding: 16px 0;">No se encontraron ejercicios en tu catálogo.</p>';
        return;
      }

      listEl.innerHTML = filtrados.map(e => `
        <button type="button" class="modal-rutina-pick" data-aw-pick-add="${escaparHTML(e.id)}">
          <div>
            <strong class="modal-pick-nombre">${escaparHTML(e.nombre)}</strong>
            <span class="muted modal-pick-meta">${escaparHTML(e.grupo_muscular || 'General')}</span>
          </div>
          <span class="modal-pick-play">+</span>
        </button>
      `).join('');

      listEl.querySelectorAll('[data-aw-pick-add]').forEach(btn => {
        btn.addEventListener('click', () => {
          const ej = catalogo.find(item => String(item.id) === String(btn.dataset.awPickAdd));
          if (ej) {
            closeSheet();
            onSeleccionar(ej);
          }
        });
      });
    };

    renderLista('');
    searchEl?.addEventListener('input', (e) => renderLista(e.target.value));
    searchEl?.focus();
  });
}

export function abrirSheetOpcionesEjercicioEntreno({ ejercicio, puedeQuitar, onGuardarNota, onQuitar }) {
  const html = `
    <div class="sheet-rutina-head">
      <span class="badge">${escaparHTML(ejercicio.grupo_muscular || 'General')}</span>
      <h3 id="gt-sheet-title" class="gt-sheet-title" style="margin-top: 8px; margin-bottom: 2px;">${escaparHTML(ejercicio.nombre)}</h3>
      <p class="muted">Opciones rápidas de este ejercicio en la sesión</p>
    </div>
    <form id="aw-ex-nota-form" class="gt-sheet-form">
      <div class="gt-field">
        <label class="muted" for="aw-ex-nota-input">Nota técnica (se guarda para próximas sesiones)</label>
        <textarea id="aw-ex-nota-input" rows="3" maxlength="500" placeholder="Ej: Bajar más lento, agarre neutro, pausa 1s...">${escaparHTML(ejercicio.nota || '')}</textarea>
      </div>
      <div class="gt-sheet-actions">
        <button type="button" class="btn btn-outline" id="aw-ex-opt-cancel">Cerrar</button>
        <button type="submit" class="btn">Guardar nota</button>
      </div>
      ${puedeQuitar ? `<button type="button" class="btn btn-danger" id="aw-ex-opt-quitar">Quitar ejercicio de esta sesión</button>` : ''}
    </form>
  `;

  openSheet(html, (content) => {
    content.querySelector('#aw-ex-opt-cancel')?.addEventListener('click', closeSheet);
    content.querySelector('#aw-ex-nota-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const nota = content.querySelector('#aw-ex-nota-input')?.value.trim() || '';
      closeSheet();
      onGuardarNota(nota);
    });
    content.querySelector('#aw-ex-opt-quitar')?.addEventListener('click', () => {
      closeSheet();
      onQuitar();
    });
  });
}

export function abrirSheetConfirmarTerminar({
  rutinaNombre,
  duracionTexto,
  hechas,
  pendientes,
  volumenKg,
  onGuardar,
  onSeguir,
  onDescartar
}) {
  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">¿Terminar entrenamiento?</h3>
    <p class="muted aw-finish-head">${escaparHTML(rutinaNombre)} • ${escaparHTML(duracionTexto)}</p>
    <div class="aw-finish-stats-3">
      <div>
        <span class="aw-finish-stat-label">HECHAS</span>
        <strong class="aw-finish-stat-val is-green">${escaparHTML(hechas)}</strong>
      </div>
      <div>
        <span class="aw-finish-stat-label">PENDIENTES</span>
        <strong class="aw-finish-stat-val is-neutral">${escaparHTML(pendientes)}</strong>
      </div>
      <div>
        <span class="aw-finish-stat-label">VOLUMEN</span>
        <strong class="aw-finish-stat-val is-blue">${Math.round(volumenKg).toLocaleString('es-PE')} kg</strong>
      </div>
    </div>
    <button type="button" class="btn btn-finish-emerald" id="aw-finish-save-btn">Guardar entrenamiento</button>
    <div class="aw-finish-sub-actions">
      <button type="button" class="btn btn-outline" id="aw-finish-continue-btn">Seguir entrenando</button>
      <button type="button" class="btn btn-danger" id="aw-finish-discard-btn">Descartar sesión</button>
    </div>
  `;

  openSheet(html, (content) => {
    content.querySelector('#aw-finish-save-btn')?.addEventListener('click', (e) => {
      onGuardar?.(e.currentTarget);
    });
    content.querySelector('#aw-finish-continue-btn')?.addEventListener('click', () => {
      closeSheet();
      onSeguir?.();
    });
    content.querySelector('#aw-finish-discard-btn')?.addEventListener('click', () => {
      closeSheet();
      onDescartar?.();
    });
  });
}

export function abrirSheetCelebracionEntreno({
  rutinaNombre,
  seriesHechas,
  duracionTexto,
  volumenKg,
  prs = [],
  onContinuar
}) {
  const tienePrs = Array.isArray(prs) && prs.length > 0;
  const html = `
    <div class="aw-celebrate-wrap">
      <div class="aw-celebrate-icon" aria-hidden="true">
        <svg fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" />
        </svg>
      </div>
      <h3 id="gt-sheet-title" class="gt-sheet-title" style="margin-bottom: 4px;">¡Entrenamiento guardado!</h3>
      <p class="muted">${escaparHTML(rutinaNombre)} • ${escaparHTML(seriesHechas)} ${seriesHechas === 1 ? 'serie' : 'series'}</p>

      <div class="aw-celebrate-stats-2">
        <div>
          <span class="aw-finish-stat-label">DURACIÓN</span>
          <strong>${escaparHTML(duracionTexto)}</strong>
        </div>
        <div>
          <span class="aw-finish-stat-label">VOLUMEN</span>
          <strong class="is-green">${Math.round(volumenKg).toLocaleString('es-PE')} kg</strong>
        </div>
      </div>

      ${tienePrs ? `
        <div class="aw-celebrate-prs">
          <div class="aw-celebrate-prs-title">🏆 Nuevos Récords Personales</div>
          <div class="aw-celebrate-pr-list">
            ${prs.map(pr => `
              <div class="aw-celebrate-pr-row">
                <span>${escaparHTML(pr.nombre)}</span>
                <strong>${escaparHTML(pr.peso)} kg</strong>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <button type="button" class="btn" id="aw-celebrate-continue-btn">Continuar</button>
    </div>
  `;

  openSheet(html, (content) => {
    content.querySelector('#aw-celebrate-continue-btn')?.addEventListener('click', () => {
      closeSheet();
      onContinuar?.();
    });
  });
}
