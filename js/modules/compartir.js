import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escapeHTML as esc } from '../core/utils.js';

export async function cargarDatosCompartidos() {
  const res = await peticionAPI('compartir.php');
  const selector = document.getElementById('selector-perfil');
  const contenedorSol = document.getElementById('lista-solicitudes');

  // Llenar selector superior de cuentas
  const valorActual = AppState.perfilVistoId || AppState.usuario.id;
  selector.innerHTML = [
    `<option value="${esc(AppState.usuario.id)}">Mi cuenta (${esc(AppState.usuario.nombre)})</option>`,
    ...res.perfiles_disponibles.map(p => `<option value="${esc(p.id)}">Viendo a: ${esc(p.nombre)}</option>`)
  ].join('');
  selector.value = String(valorActual);

  // Si la cuenta que estaba viendo ya no está disponible (permiso revocado), volver a la mía
  if (selector.value !== String(valorActual)) {
    AppState.perfilVistoId = AppState.usuario.id;
    selector.value = String(AppState.usuario.id);
  }

  // Mostrar solicitudes pendientes por aprobar
  if (!res.solicitudes_pendientes.length) {
    contenedorSol.innerHTML = `<p class="muted">No tienes solicitudes pendientes.</p>`;
    return;
  }

  contenedorSol.innerHTML = res.solicitudes_pendientes.map(s => `
    <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-top: 1px solid var(--border);">
      <div>
        <strong>${esc(s.nombre)}</strong>
        <p class="muted">${esc(s.correo)} quiere compartir progreso</p>
      </div>
      <div style="display: flex; gap: 6px;">
        <button class="btn btn-sm" data-sol="${esc(s.solicitud_id)}" data-dec="aceptar">Aceptar</button>
        <button class="btn btn-outline btn-sm" data-sol="${esc(s.solicitud_id)}" data-dec="rechazar">✕</button>
      </div>
    </div>
  `).join('');

  contenedorSol.querySelectorAll('button[data-sol]').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        await peticionAPI('compartir.php', 'POST', {
          accion: 'responder',
          solicitud_id: btn.dataset.sol,
          decision: btn.dataset.dec
        });
        await cargarDatosCompartidos();
      } catch (err) {
        alert(err.message);
      }
    });
  });
}

export function initCompartir(alCambiarPerfil) {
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
      alert(res.mensaje);
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById('selector-perfil').addEventListener('change', async (e) => {
    AppState.perfilVistoId = Number(e.target.value);
    await alCambiarPerfil();
  });
}
