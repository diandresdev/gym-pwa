import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { escaparHTML } from '../core/utils.js';

export async function cargarDatosCompartidos() {
  const res = await peticionAPI('compartir.php');
  const selector = document.getElementById('selector-perfil');
  const contenedorSol = document.getElementById('lista-solicitudes');

  // Llenar selector superior de cuentas
  const valorActual = AppState.perfilVistoId || AppState.usuario.id;
  selector.innerHTML = [
    `<option value="${escaparHTML(AppState.usuario.id)}">Mi cuenta (${escaparHTML(AppState.usuario.nombre)})</option>`,
    ...res.perfiles_disponibles.map(p => `<option value="${escaparHTML(p.id)}">Viendo a: ${escaparHTML(p.nombre)}</option>`)
  ].join('');
  selector.value = String(valorActual);

  // Mostrar solicitudes pendientes por aprobar
  if (!res.solicitudes_pendientes.length) {
    contenedorSol.innerHTML = `<p class="muted">No tienes solicitudes pendientes.</p>`;
    return;
  }

  contenedorSol.innerHTML = res.solicitudes_pendientes.map(s => `
    <div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-top: 1px solid var(--border);">
      <div>
        <strong>${escaparHTML(s.nombre)}</strong>
        <p class="muted">${escaparHTML(s.correo)} quiere compartir progreso</p>
      </div>
      <div style="display: flex; gap: 6px;">
        <button class="btn btn-sm" data-sol="${escaparHTML(s.solicitud_id)}" data-dec="aceptar">Aceptar</button>
        <button class="btn btn-outline btn-sm" data-sol="${escaparHTML(s.solicitud_id)}" data-dec="rechazar">✕</button>
      </div>
    </div>
  `).join('');

  contenedorSol.querySelectorAll('button[data-sol]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await peticionAPI('compartir.php', 'POST', {
        accion: 'responder',
        solicitud_id: btn.dataset.sol,
        decision: btn.dataset.dec
      });
      await cargarDatosCompartidos();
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