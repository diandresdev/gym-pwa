import { peticionAPI } from '../core/api.js';
import { AppState } from '../core/state.js';
import { Storage } from '../core/storage.js';

export function aplicarTema(temaOscuro) {
  if (temaOscuro) {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', 'light');
  }
}

function mostrarMensajeAuth(texto) {
  const el = document.getElementById('auth-mensaje');
  if (el) el.textContent = texto;
}

export function initAuth(alIniciarSesion) {
  const tabs = document.querySelectorAll('.tab-btn');
  const forms = {
    login: document.getElementById('form-login'),
    registro: document.getElementById('form-registro'),
    recuperar: document.getElementById('form-recuperar')
  };

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      mostrarMensajeAuth('');
      Object.values(forms).forEach(f => f.classList.add('hidden'));
      forms[tab.dataset.tab].classList.remove('hidden');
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

  forms.recuperar.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await peticionAPI('auth.php', 'POST', {
        accion: 'recuperar',
        correo: document.getElementById('rec-correo').value,
        palabra_secreta: document.getElementById('rec-secreto').value,
        nueva_password: document.getElementById('rec-pass').value
      });
      mostrarMensajeAuth(res.mensaje);
      forms.recuperar.reset();
      tabs[0].click();
    } catch (err) {
      mostrarMensajeAuth(err.message);
    }
  });

  document.getElementById('btn-tema').addEventListener('click', async () => {
    const nuevoTemaOscuro = document.documentElement.getAttribute('data-theme') === 'light';
    aplicarTema(nuevoTemaOscuro);
    if (AppState.usuario) {
      AppState.usuario.tema_oscuro = nuevoTemaOscuro;
      Storage.guardarSesion(AppState.token, AppState.usuario);
      try {
        await peticionAPI('auth.php', 'POST', { accion: 'cambiar_tema', tema_oscuro: nuevoTemaOscuro });
      } catch (_) {}
    }
  });

  document.getElementById('btn-salir').addEventListener('click', async () => {
    // Invalida el token también en el servidor (antes solo se borraba en el teléfono)
    try {
      await peticionAPI('auth.php', 'POST', { accion: 'logout' });
    } catch (_) {}
    Storage.borrarSesion();
    AppState.usuario = null;
    AppState.token = null;
    AppState.perfilVistoId = null;
    document.getElementById('app-view').classList.add('hidden');
    document.getElementById('nav-inferior').classList.add('hidden');
    document.getElementById('auth-view').classList.remove('hidden');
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