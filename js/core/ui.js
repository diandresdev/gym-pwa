// Utilidades de interfaz: avisos, diálogos, confeti, vibración y números animados.
const reducirMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function escaparHTML(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

export function vibrar(patron = 15) {
  if ('vibrate' in navigator) navigator.vibrate(patron);
}

let temporizadorToast = null;

export function toast(texto, tipo = 'ok', duracion = 3200) {
  let el = document.getElementById('toast-host');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast-host';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.className = `toast toast-${tipo}`;
  el.textContent = texto;
  void el.offsetWidth; // reinicia la animación
  el.classList.add('visible');
  clearTimeout(temporizadorToast);
  temporizadorToast = setTimeout(() => el.classList.remove('visible'), duracion);
}

// Sustituto directo de alert(): detecta si el mensaje es un error
export function avisar(texto) {
  const esError = /error|no se pudo|inválid|invalid|expirada|no coinciden|falta/i.test(texto);
  toast(texto, esError ? 'error' : 'ok', esError ? 4200 : 3200);
}

// Sustituto de confirm(): devuelve una promesa<boolean>
export function confirmar(mensaje, { si = 'Confirmar', no = 'Cancelar', peligro = true } = {}) {
  return new Promise(resolver => {
    const fondo = document.createElement('div');
    fondo.className = 'modal-fondo';
    fondo.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <p>${escaparHTML(mensaje)}</p>
        <div class="modal-acciones">
          <button type="button" class="btn btn-outline" data-r="no">${escaparHTML(no)}</button>
          <button type="button" class="btn ${peligro ? 'btn-danger' : ''}" data-r="si">${escaparHTML(si)}</button>
        </div>
      </div>`;
    const cerrar = valor => { fondo.remove(); resolver(valor); };
    fondo.addEventListener('click', e => {
      if (e.target === fondo) cerrar(false);
      const r = e.target.closest('[data-r]')?.dataset.r;
      if (r) cerrar(r === 'si');
    });
    document.body.appendChild(fondo);
    fondo.querySelector('[data-r="no"]').focus();
  });
}

export function confetti(cantidad = 70) {
  if (reducirMovimiento()) return;
  const colores = ['#c4f542', '#4ade80', '#fbbf24', '#60a5fa', '#f472b6'];
  const capa = document.createElement('div');
  capa.className = 'confeti';
  for (let i = 0; i < cantidad; i++) {
    const p = document.createElement('i');
    p.style.setProperty('--dx', `${(Math.random() - 0.5) * 340}px`);
    p.style.setProperty('--dy', `${160 + Math.random() * 360}px`);
    p.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
    p.style.background = colores[i % colores.length];
    p.style.animationDelay = `${Math.random() * 0.15}s`;
    capa.appendChild(p);
  }
  document.body.appendChild(capa);
  setTimeout(() => capa.remove(), 2200);
}

// Número que "sube" hasta su valor final
export function contar(el, hasta, { duracion = 700, formato = n => Math.round(n).toLocaleString('es-PE') } = {}) {
  if (!el) return;
  if (reducirMovimiento() || !isFinite(hasta)) { el.textContent = formato(hasta); return; }
  const inicio = performance.now();
  const paso = ahora => {
    const t = Math.min(1, (ahora - inicio) / duracion);
    el.textContent = formato(hasta * (1 - Math.pow(1 - t, 3)));
    if (t < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}
