import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { Storage } from '../core/storage.js';
import { escaparHTML } from '../core/utils.js';
import { detenerCronometro, establecerPreferenciasTimer } from './timer.js';
import { openSheet, closeSheet, mostrarToast } from '../main.js';

const COLORES_AVATAR = {
  blue: '#2f80ed',
  green: '#22c55e',
  amber: '#f59e0b',
  pink: '#ec4899',
  violet: '#8b5cf6'
};

const NIVELES_PERFIL = ['Principiante', 'Intermedio', 'Avanzado'];
const OBJETIVOS_PERFIL = ['Fuerza', 'Hipertrofia', 'Bajar grasa'];
const OPCIONES_DESCANSO = [60, 90, 120, 180];

let perfilActualVisto = null;
let statsActuales = { entrenos: 0, volumen_kg: 0, racha_dias: 0, records: 0 };

export function aplicarTema(temaOscuro) {
  if (temaOscuro) {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', 'light');
  }

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', temaOscuro ? '#0f1115' : '#f4f6f9');
  }

  sincronizarSwitchTemaUI();
}

function sincronizarSwitchTemaUI() {
  const switchTema = document.querySelector('#pref-toggles button[data-pref-tema]');
  if (!switchTema) return;
  const esOscuro = document.documentElement.getAttribute('data-theme') !== 'light';
  switchTema.classList.toggle('active', esOscuro);
  switchTema.setAttribute('aria-checked', String(esOscuro));
}

function mostrarMensajeAuth(texto) {
  const el = document.getElementById('auth-mensaje');
  if (el) el.textContent = texto;
}

function formatearVolumenCompacto(volumen) {
  const num = Number(volumen) || 0;
  if (num >= 1000) {
    return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(Math.round(num));
}

function formatearMiembroDesde(creadoEn) {
  if (!creadoEn) return 'Cuenta activa';
  const fecha = new Date(creadoEn);
  if (Number.isNaN(fecha.getTime())) return 'Cuenta activa';
  const texto = fecha.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  return `Miembro desde ${texto}`;
}

function limpiarVistaYSalir(mensajeAuth = '') {
  detenerCronometro();
  closeSheet();
  Storage.borrarSesion();
  AppState.usuario = null;
  AppState.token = null;
  AppState.perfilVistoId = null;
  perfilActualVisto = null;

  document.getElementById('app-splash')?.classList.add('hidden');
  document.getElementById('app-view')?.classList.add('hidden');
  document.getElementById('nav-inferior')?.classList.add('hidden');
  document.getElementById('barra-entreno-minimizada')?.classList.add('hidden');
  document.getElementById('auth-view')?.classList.remove('hidden');
  window.dispatchEvent(new CustomEvent('gym:sync-install-ui'));
  mostrarMensajeAuth(mensajeAuth);
}

export function manejarSesionExpirada(mensaje) {
  limpiarVistaYSalir(mensaje || 'Tu sesión ha expirado. Inicia sesión nuevamente.');
}

async function alternarTemaGlobal() {
  const nuevoTemaOscuro = document.documentElement.getAttribute('data-theme') === 'light';
  aplicarTema(nuevoTemaOscuro);
  if (AppState.usuario) {
    AppState.usuario.tema_oscuro = nuevoTemaOscuro;
    Storage.guardarSesion(AppState.token, AppState.usuario);
    try {
      await peticionAPI('auth.php', 'POST', { accion: 'cambiar_tema', tema_oscuro: nuevoTemaOscuro });
    } catch (_) {}
  }
}

function renderizarCabeceraYDatos(usuarioPerfil, stats, soloLectura) {
  const colorKey = COLORES_AVATAR[usuarioPerfil?.avatar_color] ? usuarioPerfil.avatar_color : 'blue';
  const hex = COLORES_AVATAR[colorKey];
  const nombre = usuarioPerfil?.nombre || 'Usuario';
  const inicial = nombre.trim().charAt(0).toUpperCase() || 'G';

  const avatarEl = document.getElementById('perfil-avatar');
  if (avatarEl) {
    avatarEl.textContent = inicial;
    avatarEl.style.backgroundColor = `${hex}26`;
    avatarEl.style.borderColor = hex;
    avatarEl.style.color = hex;
  }

  const saludoEl = document.getElementById('saludo-usuario');
  const correoEl = document.getElementById('perfil-correo');
  const desdeEl = document.getElementById('perfil-desde');
  const badgeLectura = document.getElementById('perfil-badge-lectura');
  const btnEditar = document.getElementById('btn-editar-perfil');
  const cardPref = document.getElementById('card-perfil-preferencias');
  const cardCuenta = document.getElementById('card-perfil-cuenta');
  const btnImportar = document.getElementById('btn-perfil-importar-json');

  if (saludoEl) saludoEl.textContent = nombre;
  if (correoEl) correoEl.textContent = usuarioPerfil?.correo || '';
  if (desdeEl) desdeEl.textContent = formatearMiembroDesde(usuarioPerfil?.creado_en);
  if (badgeLectura) badgeLectura.classList.toggle('hidden', !soloLectura);
  if (btnEditar) btnEditar.classList.toggle('hidden', soloLectura);
  if (cardPref) cardPref.classList.toggle('hidden', soloLectura);
  if (cardCuenta) cardCuenta.classList.toggle('hidden', soloLectura);
  if (btnImportar) {
    btnImportar.disabled = soloLectura;
    btnImportar.classList.toggle('hidden', soloLectura);
  }

  const statsEl = document.getElementById('perfil-stats');
  if (statsEl) {
    const items = [
      [stats?.entrenos ?? 0, 'Entrenos'],
      [formatearVolumenCompacto(stats?.volumen_kg ?? 0), 'Volumen kg'],
      [stats?.racha_dias ?? 0, 'Racha días'],
      [stats?.records ?? 0, 'Récords']
    ];
    statsEl.innerHTML = items.map(([valor, etiqueta]) => `
      <div class="perfil-stat-item">
        <strong>${escaparHTML(valor)}</strong>
        <span>${escaparHTML(etiqueta)}</span>
      </div>
    `).join('');
  }

  const datosEl = document.getElementById('perfil-mis-datos');
  if (datosEl) {
    const tarjetas = [
      ['Peso', usuarioPerfil?.peso_kg !== null && usuarioPerfil?.peso_kg !== undefined ? `${usuarioPerfil.peso_kg} kg` : null, 'Añadir'],
      ['Altura', usuarioPerfil?.altura_cm !== null && usuarioPerfil?.altura_cm !== undefined ? `${usuarioPerfil.altura_cm} cm` : null, 'Añadir'],
      ['Nivel', usuarioPerfil?.nivel || null, 'Elegir'],
      ['Objetivo', usuarioPerfil?.objetivo || null, 'Elegir']
    ];

    datosEl.innerHTML = tarjetas.map(([titulo, valor, cta]) => `
      <button type="button" class="perfil-dato-tile" data-abrir-editar-perfil="1" ${soloLectura ? 'disabled' : ''}>
        <span class="perfil-dato-label">${escaparHTML(titulo)}</span>
        ${valor
          ? `<strong class="perfil-dato-val">${escaparHTML(valor)}</strong>`
          : `<strong class="perfil-dato-cta">${soloLectura ? 'Sin definir' : `+ ${escaparHTML(cta)}`}</strong>`}
      </button>
    `).join('');
  }
}

function renderizarPreferencias() {
  if (!AppState.usuario) return;

  const descansoActual = [60, 90, 120, 180].includes(Number(AppState.usuario.descanso_default_sec))
    ? Number(AppState.usuario.descanso_default_sec)
    : 90;
  const sonidoOn = AppState.usuario.sonido_descanso !== false;
  const vibracionOn = AppState.usuario.vibracion_descanso !== false;
  const temaOscuroOn = document.documentElement.getAttribute('data-theme') !== 'light';

  const contRest = document.getElementById('pref-descanso-btns');
  if (contRest) {
    contRest.innerHTML = OPCIONES_DESCANSO.map(seg => {
      const activo = descansoActual === seg;
      const texto = `${seg}s`;
      return `
        <button type="button" class="perfil-rest-btn${activo ? ' active' : ''}" data-pref-rest="${seg}" aria-pressed="${activo}">
          ${texto}
        </button>
      `;
    }).join('');
  }

  const contToggles = document.getElementById('pref-toggles');
  if (contToggles) {
    contToggles.innerHTML = `
      <div class="perfil-toggle-row">
        <div>
          <strong>Sonido al terminar</strong>
          <p class="muted">Reproduce un tono al finalizar el descanso</p>
        </div>
        <button type="button" class="gt-switch${sonidoOn ? ' active' : ''}" data-pref-toggle="sonido_descanso" role="switch" aria-checked="${sonidoOn}" aria-label="Sonido al terminar">
          <span class="gt-switch-thumb"></span>
        </button>
      </div>
      <div class="perfil-toggle-row">
        <div>
          <strong>Vibración al terminar</strong>
          <p class="muted">Vibra el dispositivo al terminar el descanso</p>
        </div>
        <button type="button" class="gt-switch${vibracionOn ? ' active' : ''}" data-pref-toggle="vibracion_descanso" role="switch" aria-checked="${vibracionOn}" aria-label="Vibración al terminar">
          <span class="gt-switch-thumb"></span>
        </button>
      </div>
      <div class="perfil-toggle-row">
        <div>
          <strong>Tema oscuro</strong>
          <p class="muted">Alterna entre apariencia oscura y clara</p>
        </div>
        <button type="button" class="gt-switch${temaOscuroOn ? ' active' : ''}" data-pref-tema="1" role="switch" aria-checked="${temaOscuroOn}" aria-label="Tema oscuro">
          <span class="gt-switch-thumb"></span>
        </button>
      </div>
    `;
  }
}

async function guardarPreferenciasEnServidor(nuevasPrefs) {
  if (!AppState.usuario || AppState.esModoLectura()) return;

  AppState.usuario.descanso_default_sec = nuevasPrefs.descanso_default_sec;
  AppState.usuario.sonido_descanso = nuevasPrefs.sonido_descanso;
  AppState.usuario.vibracion_descanso = nuevasPrefs.vibracion_descanso;
  Storage.guardarSesion(AppState.token, AppState.usuario);

  establecerPreferenciasTimer({
    descansoDefaultSec: nuevasPrefs.descanso_default_sec,
    sonidoDescanso: nuevasPrefs.sonido_descanso,
    vibracionDescanso: nuevasPrefs.vibracion_descanso
  });
  renderizarPreferencias();

  try {
    const res = await peticionAPI('auth.php', 'POST', {
      accion: 'actualizar_preferencias',
      descanso_default_sec: nuevasPrefs.descanso_default_sec,
      sonido_descanso: nuevasPrefs.sonido_descanso,
      vibracion_descanso: nuevasPrefs.vibracion_descanso
    });
    if (res?.schema_perfil_listo !== undefined) {
      AppState.schemaPerfilListo = Boolean(res.schema_perfil_listo);
    }
    mostrarToast('Preferencias guardadas', 'success');
  } catch (err) {
    mostrarToast(err.message, 'error');
  }
}

function abrirSheetEditarPerfil() {
  if (!AppState.usuario || AppState.esModoLectura()) return;
  const u = perfilActualVisto || AppState.usuario;
  const colorActual = COLORES_AVATAR[u.avatar_color] ? u.avatar_color : 'blue';

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Editar perfil</h3>
    <div class="gt-sheet-form">
      <div class="gt-field">
        <label class="muted" for="pf-nombre">Nombre</label>
        <input id="pf-nombre" type="text" maxlength="60" value="${escaparHTML(u.nombre || '')}" placeholder="Tu nombre" />
      </div>

      <div class="gt-field">
        <span class="muted gt-field-label">Color del avatar</span>
        <div class="pf-color-row">
          ${Object.entries(COLORES_AVATAR).map(([key, hex]) => `
            <button type="button" class="pf-color-btn${colorActual === key ? ' active' : ''}" data-pf-pick="color" data-val="${key}" aria-label="Color ${key}" aria-pressed="${colorActual === key}" style="background-color: ${hex};"></button>
          `).join('')}
        </div>
      </div>

      <div class="pf-grid-2">
        <div class="gt-field">
          <label class="muted" for="pf-peso">Peso (kg)</label>
          <input id="pf-peso" type="number" inputmode="decimal" step="0.1" min="20" max="400" value="${u.peso_kg !== null && u.peso_kg !== undefined ? escaparHTML(u.peso_kg) : ''}" placeholder="70" />
        </div>
        <div class="gt-field">
          <label class="muted" for="pf-altura">Altura (cm)</label>
          <input id="pf-altura" type="number" inputmode="numeric" min="100" max="250" value="${u.altura_cm !== null && u.altura_cm !== undefined ? escaparHTML(u.altura_cm) : ''}" placeholder="172" />
        </div>
      </div>

      <div class="gt-field">
        <span class="muted gt-field-label">Nivel</span>
        <div class="pf-chip-grid">
          ${NIVELES_PERFIL.map(niv => {
            const on = u.nivel === niv;
            return `<button type="button" class="pf-pick-chip${on ? ' active' : ''}" data-pf-pick="nivel" data-val="${escaparHTML(niv)}" aria-pressed="${on}">${escaparHTML(niv)}</button>`;
          }).join('')}
        </div>
      </div>

      <div class="gt-field">
        <span class="muted gt-field-label">Objetivo</span>
        <div class="pf-chip-grid">
          ${OBJETIVOS_PERFIL.map(obj => {
            const on = u.objetivo === obj;
            return `<button type="button" class="pf-pick-chip${on ? ' active' : ''}" data-pf-pick="objetivo" data-val="${escaparHTML(obj)}" aria-pressed="${on}">${escaparHTML(obj)}</button>`;
          }).join('')}
        </div>
      </div>

      <div class="gt-sheet-actions">
        <button type="button" class="btn btn-outline" id="pf-cancelar">Cancelar</button>
        <button type="button" class="btn" id="pf-guardar">Guardar</button>
      </div>
    </div>
  `;

  openSheet(html, (content) => {
    content.querySelectorAll('[data-pf-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        const grupo = btn.dataset.pfPick;
        const estabaActivo = btn.classList.contains('active');
        content.querySelectorAll(`[data-pf-pick="${grupo}"]`).forEach(item => {
          item.classList.remove('active');
          item.setAttribute('aria-pressed', 'false');
        });
        if (grupo === 'color' || !estabaActivo) {
          btn.classList.add('active');
          btn.setAttribute('aria-pressed', 'true');
        }
      });
    });

    content.querySelector('#pf-cancelar')?.addEventListener('click', closeSheet);

    content.querySelector('#pf-guardar')?.addEventListener('click', async () => {
      const nombre = content.querySelector('#pf-nombre')?.value.trim() || '';
      const pesoRaw = content.querySelector('#pf-peso')?.value.trim() || '';
      const alturaRaw = content.querySelector('#pf-altura')?.value.trim() || '';

      if (!nombre) {
        mostrarToast('Escribe tu nombre.', 'error');
        return;
      }

      const pesoNum = pesoRaw === '' ? null : Number(pesoRaw);
      if (pesoNum !== null && (Number.isNaN(pesoNum) || pesoNum < 20 || pesoNum > 400)) {
        mostrarToast('El peso debe estar entre 20 y 400 kg.', 'error');
        return;
      }

      const alturaNum = alturaRaw === '' ? null : Number(alturaRaw);
      if (alturaNum !== null && (Number.isNaN(alturaNum) || alturaNum < 100 || alturaNum > 250)) {
        mostrarToast('La altura debe estar entre 100 y 250 cm.', 'error');
        return;
      }

      const color = content.querySelector('[data-pf-pick="color"].active')?.dataset.val || 'blue';
      const nivel = content.querySelector('[data-pf-pick="nivel"].active')?.dataset.val || null;
      const objetivo = content.querySelector('[data-pf-pick="objetivo"].active')?.dataset.val || null;

      try {
        const res = await peticionAPI('auth.php', 'POST', {
          accion: 'actualizar_perfil',
          nombre,
          avatar_color: color,
          peso_kg: pesoNum,
          altura_cm: alturaNum,
          nivel,
          objetivo
        });

        if (res.usuario) {
          AppState.usuario = { ...AppState.usuario, ...res.usuario };
          perfilActualVisto = AppState.usuario;
          Storage.guardarSesion(AppState.token, AppState.usuario);
        }
        if (res.schema_perfil_listo !== undefined) {
          AppState.schemaPerfilListo = Boolean(res.schema_perfil_listo);
        }

        renderizarCabeceraYDatos(AppState.usuario, statsActuales, false);
        closeSheet();
        mostrarToast('Perfil actualizado', 'success');
      } catch (err) {
        mostrarToast(err.message, 'error');
      }
    });
  });
}

function abrirSheetCambiarPassword() {
  if (!AppState.usuario || AppState.esModoLectura()) return;

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Cambiar contraseña</h3>
    <form id="form-cambiar-password" class="gt-sheet-form">
      <div class="gt-field">
        <label class="muted" for="cp-actual">Contraseña actual</label>
        <input id="cp-actual" type="password" required autocomplete="current-password" placeholder="Tu contraseña actual" />
      </div>
      <div class="gt-field">
        <label class="muted" for="cp-nueva">Nueva contraseña (mín. 6 caracteres)</label>
        <input id="cp-nueva" type="password" required minlength="6" autocomplete="new-password" placeholder="Nueva contraseña" />
      </div>
      <div class="gt-field">
        <label class="muted" for="cp-confirmar">Repetir nueva contraseña</label>
        <input id="cp-confirmar" type="password" required minlength="6" autocomplete="new-password" placeholder="Confirma tu nueva contraseña" />
      </div>
      <div class="gt-sheet-actions">
        <button type="button" class="btn btn-outline" id="cp-cancelar">Cancelar</button>
        <button type="submit" class="btn">Actualizar</button>
      </div>
    </form>
  `;

  openSheet(html, (content) => {
    content.querySelector('#cp-cancelar')?.addEventListener('click', closeSheet);
    content.querySelector('#form-cambiar-password')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const actual = content.querySelector('#cp-actual')?.value || '';
      const nueva = content.querySelector('#cp-nueva')?.value || '';
      const confirmar = content.querySelector('#cp-confirmar')?.value || '';

      if (!actual) {
        mostrarToast('Ingresa tu contraseña actual.', 'error');
        return;
      }
      if (nueva.length < 6) {
        mostrarToast('La nueva contraseña debe tener al menos 6 caracteres.', 'error');
        return;
      }
      if (nueva !== confirmar) {
        mostrarToast('Las contraseñas nuevas no coinciden.', 'error');
        return;
      }

      try {
        const res = await peticionAPI('auth.php', 'POST', {
          accion: 'cambiar_password',
          password_actual: actual,
          nueva_password: nueva
        });
        closeSheet();
        mostrarToast(res.mensaje || 'Contraseña actualizada', 'success');
      } catch (err) {
        mostrarToast(err.message, 'error');
      }
    });
  });
}

function abrirSheetConfirmarSalida() {
  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">¿Cerrar sesión?</h3>
    <p class="muted" style="margin-bottom: 16px;">Tendrás que volver a ingresar con tu correo y contraseña para acceder a tu cuenta.</p>
    <div class="gt-sheet-actions">
      <button type="button" class="btn btn-outline" id="salir-cancelar">Cancelar</button>
      <button type="button" class="btn btn-danger" id="salir-confirmar">Cerrar sesión</button>
    </div>
  `;

  openSheet(html, (content) => {
    content.querySelector('#salir-cancelar')?.addEventListener('click', closeSheet);
    content.querySelector('#salir-confirmar')?.addEventListener('click', () => {
      limpiarVistaYSalir('');
    });
  });
}

export async function cargarPerfilV2(prefetchedRes = null) {
  if (!AppState.usuario) return;

  const targetId = AppState.obtenerTargetId();
  const soloLectura = AppState.esModoLectura();

  try {
    const usarPrefetch = Boolean(
      prefetchedRes
      && prefetchedRes.usuario
      && Number(prefetchedRes.usuario.id) === Number(targetId)
    );
    const res = usarPrefetch
      ? prefetchedRes
      : await peticionAPI(`auth.php?accion=perfil&usuario_id=${targetId}`);
    if (res.usuario) {
      perfilActualVisto = res.usuario;
      statsActuales = res.estadisticas || { entrenos: 0, volumen_kg: 0, racha_dias: 0, records: 0 };
      AppState.schemaPerfilListo = Boolean(res.schema_perfil_listo);

      if (res.es_propio && !soloLectura) {
        AppState.usuario = { ...AppState.usuario, ...res.usuario };
        Storage.guardarSesion(AppState.token, AppState.usuario);
        establecerPreferenciasTimer({
          descansoDefaultSec: AppState.usuario.descanso_default_sec ?? 90,
          sonidoDescanso: AppState.usuario.sonido_descanso ?? true,
          vibracionDescanso: AppState.usuario.vibracion_descanso ?? true
        });
      }

      renderizarCabeceraYDatos(perfilActualVisto, statsActuales, soloLectura);
      if (!soloLectura) {
        renderizarPreferencias();
      }
      return;
    }
  } catch (_) {
    // Fallback con los datos locales actuales si falla la carga de perfil
  }

  perfilActualVisto = soloLectura ? { nombre: 'Perfil compartido', correo: '' } : AppState.usuario;
  renderizarCabeceraYDatos(perfilActualVisto, statsActuales, soloLectura);
  if (!soloLectura) {
    renderizarPreferencias();
  }
}

function abrirSheetRecuperarPassword() {
  const correoPrevio = document.getElementById('login-correo')?.value.trim() || '';

  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Recuperar cuenta</h3>
    <p class="muted" style="margin-bottom: 14px;">Ingresa tu correo, la palabra secreta que definiste al crear tu cuenta y una nueva contraseña.</p>
    <form id="form-recuperar-sheet" class="gt-sheet-form">
      <div class="gt-field">
        <label class="muted" for="rec-correo">Correo registrado</label>
        <input id="rec-correo" type="email" required autocomplete="email" value="${escaparHTML(correoPrevio)}" placeholder="tu@correo.com" />
      </div>
      <div class="gt-field">
        <label class="muted" for="rec-secreto">Palabra secreta</label>
        <input id="rec-secreto" type="text" required autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Tu palabra secreta" />
      </div>
      <div class="gt-field">
        <label class="muted" for="rec-pass">Nueva contraseña (mín. 6 caracteres)</label>
        <input id="rec-pass" type="password" required minlength="6" autocomplete="new-password" placeholder="Nueva contraseña" />
      </div>
      <div class="gt-field">
        <label class="muted" for="rec-pass-confirm">Confirmar nueva contraseña</label>
        <input id="rec-pass-confirm" type="password" required minlength="6" autocomplete="new-password" placeholder="Repite tu contraseña" />
      </div>
      <div class="gt-sheet-actions">
        <button type="button" class="btn btn-outline" id="rec-cancelar">Cancelar</button>
        <button type="submit" class="btn">Restablecer</button>
      </div>
    </form>
  `;

  openSheet(html, (content) => {
    const foco = content.querySelector(correoPrevio ? '#rec-secreto' : '#rec-correo');
    setTimeout(() => foco?.focus(), 60);

    content.querySelector('#rec-cancelar')?.addEventListener('click', closeSheet);
    content.querySelector('#form-recuperar-sheet')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const correo = content.querySelector('#rec-correo')?.value.trim() || '';
      const secreto = content.querySelector('#rec-secreto')?.value || '';
      const nuevaPass = content.querySelector('#rec-pass')?.value || '';
      const confirmarPass = content.querySelector('#rec-pass-confirm')?.value || '';

      if (nuevaPass.length < 6) {
        mostrarToast('La nueva contraseña debe tener al menos 6 caracteres.', 'error');
        return;
      }
      if (nuevaPass !== confirmarPass) {
        mostrarToast('Las contraseñas nuevas no coinciden.', 'error');
        return;
      }

      try {
        const res = await peticionAPI('auth.php', 'POST', {
          accion: 'recuperar',
          correo,
          palabra_secreta: secreto,
          nueva_password: nuevaPass
        });
        closeSheet();
        const loginCorreo = document.getElementById('login-correo');
        const loginPass = document.getElementById('login-pass');
        if (loginCorreo && correo) loginCorreo.value = correo;
        if (loginPass) {
          loginPass.value = '';
          loginPass.focus();
        }
        mostrarMensajeAuth(res.mensaje || 'Contraseña actualizada correctamente.');
        mostrarToast('Contraseña restablecida', 'success');
      } catch (err) {
        mostrarToast(err.message, 'error');
      }
    });
  });
}

export function initAuth(alIniciarSesion) {
  const tabs = document.querySelectorAll('#auth-view .tab-btn[data-tab]');
  const forms = {
    login: document.getElementById('form-login'),
    registro: document.getElementById('form-registro')
  };

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      mostrarMensajeAuth('');
      Object.values(forms).forEach(f => f?.classList.add('hidden'));
      forms[tab.dataset.tab]?.classList.remove('hidden');
    });
  });

  forms.login.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await peticionAPI('auth.php', 'POST', {
        accion: 'login',
        correo: document.getElementById('login-correo').value,
        password: document.getElementById('login-pass').value
      });
      activarSesion(res, alIniciarSesion);
    } catch (err) {
      mostrarMensajeAuth(err.message);
    }
  });

  forms.registro.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await peticionAPI('auth.php', 'POST', {
        accion: 'registro',
        nombre: document.getElementById('reg-nombre').value,
        correo: document.getElementById('reg-correo').value,
        password: document.getElementById('reg-pass').value,
        palabra_secreta: document.getElementById('reg-secreto').value
      });
      activarSesion(res, alIniciarSesion);
    } catch (err) {
      mostrarMensajeAuth(err.message);
    }
  });

  document.getElementById('btn-olvide-password')?.addEventListener('click', abrirSheetRecuperarPassword);

  document.getElementById('btn-salir')?.addEventListener('click', abrirSheetConfirmarSalida);
  document.getElementById('btn-editar-perfil')?.addEventListener('click', abrirSheetEditarPerfil);
  document.getElementById('btn-cambiar-password')?.addEventListener('click', abrirSheetCambiarPassword);

  document.getElementById('sec-perfil')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-abrir-editar-perfil]')) {
      abrirSheetEditarPerfil();
      return;
    }

    const btnRest = e.target.closest('[data-pref-rest]');
    if (btnRest && AppState.usuario && !AppState.esModoLectura()) {
      const descanso = Number(btnRest.dataset.prefRest);
      guardarPreferenciasEnServidor({
        descanso_default_sec: descanso,
        sonido_descanso: AppState.usuario.sonido_descanso !== false,
        vibracion_descanso: AppState.usuario.vibracion_descanso !== false
      });
      return;
    }

    const btnToggle = e.target.closest('[data-pref-toggle]');
    if (btnToggle && AppState.usuario && !AppState.esModoLectura()) {
      const clave = btnToggle.dataset.prefToggle;
      const actual = AppState.usuario[clave] !== false;
      const nuevas = {
        descanso_default_sec: Number(AppState.usuario.descanso_default_sec) || 90,
        sonido_descanso: AppState.usuario.sonido_descanso !== false,
        vibracion_descanso: AppState.usuario.vibracion_descanso !== false,
        [clave]: !actual
      };
      guardarPreferenciasEnServidor(nuevas);
      return;
    }

    if (e.target.closest('[data-pref-tema]')) {
      alternarTemaGlobal();
    }
  });
}

function activarSesion(res, callback) {
  AppState.token = res.token;
  AppState.usuario = res.usuario;
  AppState.perfilVistoId = res.usuario.id;
  Storage.guardarSesion(res.token, res.usuario);
  aplicarTema(res.usuario.tema_oscuro);
  callback();
}
