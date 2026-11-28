# Mejoras de Gym Track PWA

## Visual y movimiento
- Color de marca (lima → verde) en botones, progreso, checks y navegación; funciona en tema oscuro y claro.
- Animaciones de entrada, check con "pop", barra de progreso con brillo, números que suben.
- Íconos SVG en vez de emojis en la navegación y la cabecera.
- Respeta `prefers-reduced-motion`.

## Inicio
- Saludo según la hora, frase del día, semana (L–D) con días entrenados y racha.

## Entrenamiento en vivo
- Botones − / + para peso (±2.5 kg) y repeticiones.
- Detección de récord (PR): aviso, confeti y vibración.
- Cronómetro con anillo, +15 s y alerta en los últimos 10 s.
- Salta solo a la siguiente serie pendiente.
- Resumen final: duración, series, volumen y récords.

## Progreso
- Gráfico con degradado y tooltip; se redibuja al cambiar de tema.
- Historial con colores que ahora funcionan en tema claro.

## Técnicas
- `alert()`/`confirm()` reemplazados por avisos y diálogos propios (`js/core/ui.js`).
- Escape de HTML en los textos dinámicos (evita XSS).
- Service worker: cachea módulos, íconos y Chart.js; rutas relativas; abre sin internet.
- Íconos PNG reales (192/512/maskable) para poder instalar la PWA.
- Se quitó `user-scalable=no` (accesibilidad) y se añadió `viewport-fit=cover`.

## Archivos nuevos
`css/dynamic.css`, `js/core/ui.js`, `js/modules/inicio.js`, `icons/*`

## Pendiente recomendado (backend, no tocado)
- `api/config/auth_guard.php`: desactivar `display_errors` en producción.
- `api/config/db.php`: limitar CORS (`Access-Control-Allow-Origin`) a tu dominio.
