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
 * Abre un enlace de video demostrativo priorizando apertura nativa:
 * - Android + TikTok: Intent explícito a com.zhiliaoapp.musically con fallback web.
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
    const intentUrl = `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=https;package=com.zhiliaoapp.musically;S.browser_fallback_url=${fallback};end`;
    window.location.href = intentUrl;
    return;
  }

  if (esIOS && esStandalone) {
    window.location.assign(parsed.href);
    return;
  }

  window.open(parsed.href, '_blank', 'noopener,noreferrer');
}
