/**
 * Escapa caracteres especiales HTML para prevenir inyección XSS en plantillas innerHTML.
 */
export function escaparHTML(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

/**
 * Dispara un Android Intent mediante un enlace temporal para delegar al SO
 * sin provocar navegación directa ni disparar beforeunload en la PWA activa.
 */
function dispararIntentSinUnload(intentUrl) {
  const enlace = document.createElement('a');
  enlace.href = intentUrl;
  enlace.rel = 'noopener noreferrer';
  enlace.style.display = 'none';
  document.body.appendChild(enlace);
  enlace.click();
  setTimeout(() => {
    enlace.remove();
  }, 0);
}

/**
 * Abre un enlace de video demostrativo priorizando apertura nativa:
 * - Android + TikTok: Intent nativo para búsquedas (snssdk1233) o videos (https) sin unload.
 * - iOS Standalone: location.assign para activar Universal Links nativos.
 * - Resto de navegadores: nueva pestaña segura.
 */
export function abrirEnlaceVideo(url) {
  if (!url) return;
  let parsed;
  try {
    parsed = new URL(String(url).trim(), window.location.href);
  } catch {
    return;
  }

  if (!/^https?:$/i.test(parsed.protocol)) return;

  const ua = navigator.userAgent || '';
  const esAndroid = /Android/i.test(ua);
  const esTikTok = /(^|\.)tiktok\.com$/i.test(parsed.hostname);
  const esIOS = (/iPad|iPhone|iPod/.test(ua)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
    && !window.MSStream;
  const esStandalone = window.matchMedia?.('(display-mode: standalone)').matches
    || window.navigator.standalone === true;

  if (esAndroid && esTikTok) {
    const fallback = encodeURIComponent(parsed.href);
    const queryBusqueda = /^\/search\/?$/i.test(parsed.pathname)
      ? (parsed.searchParams.get('q') || '').trim()
      : '';

    const intentUrl = queryBusqueda
      ? `intent://search/result/keyword?keyword=${encodeURIComponent(queryBusqueda)}#Intent;scheme=snssdk1233;package=com.zhiliaoapp.musically;S.browser_fallback_url=${fallback};end`
      : `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=https;package=com.zhiliaoapp.musically;S.browser_fallback_url=${fallback};end`;

    dispararIntentSinUnload(intentUrl);
    return;
  }

  if (esIOS && esStandalone) {
    window.location.assign(parsed.href);
    return;
  }

  window.open(parsed.href, '_blank', 'noopener,noreferrer');
}
