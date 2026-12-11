import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escaparHTML } from '../core/utils.js';
import { openSheet, closeSheet, mostrarToast } from '../main.js';

let callbackCambioPerfil = null;

function confirmarRevocarCompartido(usuarioId, nombre) {
  const html = `
    <h3 id="gt-sheet-title" class="gt-sheet-title">Revocar acceso compartido</h3>
    <p class="muted" style="margin-bottom: 16px;">Se quitará el acceso mutuo con <strong>${escaparHTML(nombre)}</strong>. Podrás volver a invitarle más adelante.</p>
    <div class="gt-sheet-actions">
      <button type="button" class="btn btn-outline" id="revocar-cancelar">Cancelar</button>
      <button type="button" class="btn btn-danger" id="revocar-confirmar">Revocar</button>
    </div>
  `;

  openSheet(html, (content) => {
    content.querySelector('#revocar-cancelar')?.addEventListener('click', closeSheet);
    content.querySelector('#revocar-confirmar')?.addEventListener('click', async () => {
      try {
        const res = await peticionAPI('compartir.php', 'POST', {
          accion: 'revocar',
          usuario_id: usuarioId
        });
        closeSheet();
        mostrarToast(res.mensaje || 'Acceso compartido revocado', 'success');

        const estabaViendo = Number(AppState.perfilVistoId) === Number(usuarioId);
        if (estabaViendo && AppState.usuario) {
          AppState.perfilVistoId = Number(AppState.usuario.id);
        }

        if (estabaViendo && typeof callbackCambioPerfil === 'function') {
          await callbackCambioPerfil();
        } else {
          await cargarDatosCompartidos();
        }
      } catch (err) {
        mostrarToast(err.message, 'error');
      }
    });
  });
}

export async function cargarDatosCompartidos() {
  const res = await peticionAPI('compartir.php');
  const selector = document.getElementById('selector-perfil');
  const contenedorSol = document.getElementById('lista-solicitudes');
  const contenedorActivos = document.getElementById('lista-compartidos-activos');

  // Llenar selector superior de cuentas
  const valorActual = AppState.perfilVistoId || AppState.usuario.id;
  const disponibles = Array.isArray(res.perfiles_disponibles) ? res.perfiles_disponibles : [];
  selector.innerHTML = [
    `<option value="${escaparHTML(AppState.usuario.id)}">Mi cuenta (${escaparHTML(AppState.usuario.nombre)})</option>`,
    ...disponibles.map(p => `<option value="${escaparHTML(p.id)}">Viendo a: ${escaparHTML(p.nombre)}</option>`)
  ].join('');
  selector.value = String(valorActual);
  if (selector.value !== String(valorActual)) {
    selector.value = String(AppState.usuario.id);
    AppState.perfilVistoId = Number(AppState.usuario.id);
  }

  // Mostrar solicitudes pendientes por aprobar
  const pendientes = Array.isArray(res.solicitudes_pendientes) ? res.solicitudes_pendientes : [];
  if (!pendientes.length) {
    contenedorSol.innerHTML = `<p class="muted">No tienes solicitudes pendientes.</p>`;
  } else {
    contenedorSol.innerHTML = pendientes.map(s => `
      <div class="compartir-item">
        <div class="compartir-item-info">
          <strong>${escaparHTML(s.nombre)}</strong>
          <p class="muted">${escaparHTML(s.correo)} quiere compartir progreso</p>
        </div>
        <div class="compartir-item-actions">
          <button type="button" class="btn btn-sm" data-sol="${escaparHTML(s.solicitud_id)}" data-dec="aceptar">Aceptar</button>
          <button type="button" class="btn btn-outline btn-sm" data-sol="${escaparHTML(s.solicitud_id)}" data-dec="rechazar" aria-label="Rechazar solicitud">✕</button>
        </div>
      </div>
    `).join('');

    contenedorSol.querySelectorAll('button[data-sol]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          const resp = await peticionAPI('compartir.php', 'POST', {
            accion: 'responder',
            solicitud_id: btn.dataset.sol,
            decision: btn.dataset.dec
          });
          mostrarToast(resp.mensaje || 'Solicitud actualizada', 'success');
          await cargarDatosCompartidos();
        } catch (err) {
          mostrarToast(err.message, 'error');
        }
      });
    });
  }

  // Mostrar vínculos aceptados (ver en lectura o revocar)
  if (contenedorActivos) {
    const activos = Array.isArray(res.compartidos_activos) ? res.compartidos_activos : [];
    if (!activos.length) {
      contenedorActivos.innerHTML = '';
    } else {
      contenedorActivos.innerHTML = `
        <p class="muted compartir-subtitulo">Vínculos activos</p>
        ${activos.map(a => {
          const viendo = Number(AppState.perfilVistoId) === Number(a.usuario_id);
          return `
            <div class="compartir-item">
              <div class="compartir-item-info">
                <strong>${escaparHTML(a.nombre)}</strong>
                <p class="muted">${escaparHTML(a.correo)}</p>
              </div>
              <div class="compartir-item-actions">
                ${viendo
                  ? `<span class="badge">Viendo</span>`
                  : `<button type="button" class="btn btn-outline btn-sm" data-ver-perfil="${escaparHTML(a.usuario_id)}">Ver</button>`}
                <button type="button" class="btn btn-danger btn-sm" data-revocar-id="${escaparHTML(a.usuario_id)}" data-revocar-nombre="${escaparHTML(a.nombre)}">Revocar</button>
              </div>
            </div>
          `;
        }).join('')}
      `;

      contenedorActivos.querySelectorAll('button[data-ver-perfil]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const idDestino = Number(btn.dataset.verPerfil);
          if (!idDestino) return;
          AppState.perfilVistoId = idDestino;
          selector.value = String(idDestino);
          if (typeof callbackCambioPerfil === 'function') {
            await callbackCambioPerfil();
          }
        });
      });

      contenedorActivos.querySelectorAll('button[data-revocar-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          confirmarRevocarCompartido(Number(btn.dataset.revocarId), btn.dataset.revocarNombre || 'este usuario');
        });
      });
    }
  }
}

export function initCompartir(alCambiarPerfil) {
  callbackCambioPerfil = alCambiarPerfil;

  document.getElementById('btn-invitar').addEventListener('click', async () => {
    const input = document.getElementById('compartir-correo');
    const correo = input.value.trim();
    if (!correo) return;

    try {
      const res = await peticionAPI('compartir.php', 'POST', {
        accion: 'invitar',
        correo
      });
      input.value = '';
      mostrarToast(res.mensaje || 'Invitación enviada', 'success');
    } catch (err) {
      mostrarToast(err.message, 'error');
    }
  });

  document.getElementById('selector-perfil').addEventListener('change', async (e) => {
    AppState.perfilVistoId = Number(e.target.value);
    await alCambiarPerfil();
  });
}
