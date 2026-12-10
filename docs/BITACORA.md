# Reglas del proyecto

## Contexto
- Proyecto: gym-pwa-1 - [Sistema de gestion de entrenamiento]
- Stack: [HTML/CSS/JS puro, React,PHP.]
- Estructura: [carpetas y archivos principales]

## Reglas de trabajo
1. Haz SOLO lo que se pide. No refactorices ni renombres nada extra.
2. Antes de editar, explica tu plan en 3-5 puntos y espera mi aprobación.
3. Nunca escribas claves o credenciales en el código.
4. No borres archivos ni ejecutes comandos destructivos sin preguntarme.
5. Código simple, comentado y fácil de entender para un estudiante.

## Documentación obligatoria
Al terminar CADA tarea, agrega una entrada AL FINAL de `docs/BITACORA.md`
con el formato de la plantilla. No borres entradas previas.


### 2026-12-08 - Mejora visual móvil de la sección Entrenar
- **Pedido:** Mejorar la interfaz de la sección Entrenar para usarla en el celular durante el entrenamiento, modificando CSS principalmente y sin tocar la lógica JS ni el backend.
- **Archivos modificados:** `css/components.css`, `docs/BITACORA.md`
- **Qué hice y por qué:** Se ampliaron las áreas táctiles de los inputs numéricos y del botón `✓` en `.serie-row`, ocultando los spinners y fijando `1rem` para evitar auto-zoom en iOS. Se usaron variables de tema en `.serie-item` para compatibilidad en modo claro/oscuro, se agrandó la barra de progreso y botones principales de `#sec-entrenar`, y se añadió `padding-bottom` y `tabular-nums` en `.timer-banner` para que el cronómetro no tape los botones finales.
- **Cómo probarlo:** Abrir la app en viewport móvil (~360px–390px) tanto en tema oscuro como claro, iniciar una rutina en Entrenar, editar peso/reps/RIR, marcar series con `✓` para activar el cronómetro y hacer scroll hasta el botón de guardar.
- **Pendiente / dudas:** Ninguna; queda pendiente probarlo visualmente en el navegador/celular del usuario.


### 2026-12-08 - Corrección de zona horaria a America/Lima en entrenos e historial
- **Pedido:** Evitar que los entrenamientos nocturnos en Perú (UTC-5) se guarden con la fecha del día siguiente por usar `CURRENT_DATE` (UTC) en PostgreSQL, sin cambiar el esquema ni datos existentes.
- **Archivos modificados:** `api/entreno.php`, `api/progreso.php`, `js/modules/progreso.js`, `docs/BITACORA.md`
- **Qué hice y por qué:** Se reemplazó `CURRENT_DATE` por `(CURRENT_TIMESTAMP AT TIME ZONE 'America/Lima')::date` al guardar series en `api/entreno.php` (junto con `date_default_timezone_set('America/Lima')`) y al filtrar el rango semanal/mensual en `api/progreso.php`. También se corrigió `exportarHistorialCSV()` en `js/modules/progreso.js` para usar la fecha local del navegador en vez de `toISOString()` (UTC).
- **Cómo probarlo:** Guardar una serie después de las 19:00 hora de Perú (cuando UTC ya es el día siguiente) y verificar en Progreso que aparece bajo la fecha local correcta y que el CSV descargado lleva la fecha local.
- **Pendiente / dudas:** Ninguna; `php -l` pasó sin errores y queda pendiente probar contra la BD después de las 19:00 UTC-5.


### 2026-12-08 - Cronómetro por timestamp y verificación al volver en timer.js
- **Pedido:** Corregir el cronómetro de descanso en `js/modules/timer.js` para que al pausarse `setInterval` en segundo plano o al bloquear el celular, calcule contra la hora de fin (`tiempoFinMs`) y al volver a la app detecte si ya terminó y dispare la alarma, sin cambiar el diseño ni otros módulos.
- **Archivos modificados:** `js/modules/timer.js`, `docs/BITACORA.md`
- **Qué hice y por qué:** Se centralizó el cálculo contra `tiempoFinMs` en `actualizarCronometro()`, ejecutándola tanto en `setInterval` como al volver mediante `visibilitychange`, `focus` y `pageshow`. `detenerCronometro()` ahora reinicia `tiempoFinMs = 0` antes de sonar la alarma para evitar duplicados, y se reutiliza un `AudioContext` desbloqueado al iniciar el descanso junto con soporte seguro de `ServiceWorkerRegistration.showNotification` / `Notification`.
- **Cómo probarlo:** Iniciar una serie con `✓`, bloquear el celular o cambiar de app durante los 2 minutos de descanso y volver después de cumplirse el tiempo; la barra debe cerrarse al instante y disparar vibración/sonido/notificación.
- **Pendiente / dudas:** Queda pendiente probarlo en un dispositivo móvil real (Android/iOS) bloqueando la pantalla.


### 2026-12-08 - Tema claro/oscuro en historial de progreso
- **Pedido:** Eliminar los colores fijos (`#ffffff` y `rgba(255, 255, 255, ...)`) en `cargarHistorialResumen()` de `js/modules/progreso.js` usando variables de tema con clases en `css/components.css` para que sea legible en tema claro.
- **Archivos modificados:** `css/components.css`, `js/modules/progreso.js`, `docs/BITACORA.md`
- **Qué hice y por qué:** Se crearon clases dedicadas (`.historial-vacio`, `.historial-grupo`, `.historial-header`, `.historial-titulo`, `.historial-badge`, `.historial-badge-grupo`, `.historial-meta`, `.historial-sub`, `.historial-error`) usando `var(--text)`, `var(--surface)`, `var(--surface-alt)`, `var(--border)` y `var(--text-muted)`, y se reemplazaron los estilos inline de `cargarHistorialResumen()`.
- **Cómo probarlo:** Entrar a la pestaña Progreso con entrenamientos registrados (y también sin registros) y alternar entre tema oscuro y tema claro con el botón `◐` para comprobar la legibilidad.
- **Pendiente / dudas:** Ninguna; `node --check` pasó sin errores y queda pendiente la revisión visual en navegador.


### 2026-12-08 - Sanitización XSS con escaparHTML centralizado
- **Pedido:** Centralizar `escaparHTML()` sin duplicarla y aplicarla en todas las inserciones dinámicas con `innerHTML` en `rutinas.js`, `entreno.js`, `progreso.js` y `compartir.js` (además de `ejercicios.js`), sin cambiar lógica ni diseño.
- **Archivos modificados:** `js/core/utils.js` (nuevo), `js/modules/ejercicios.js`, `js/modules/rutinas.js`, `js/modules/entreno.js`, `js/modules/progreso.js`, `js/modules/compartir.js`, `docs/BITACORA.md`
- **Qué hice y por qué:** Se extrajo `escaparHTML()` de `ejercicios.js` a `js/core/utils.js` para reutilizarla en todos los módulos y se escaparon nombres, correos, grupos musculares, textos anteriores, mensajes de respuesta e IDs/valores inyectados en atributos HTML dentro de `innerHTML`.
- **Cómo probarlo:** Crear un ejercicio, rutina o usuario con caracteres como `<img src=x onerror=alert(1)>` o `<b>Test</b>` y verificar que se renderiza como texto literal en Catálogo, Rutinas, Entrenar, Progreso y Modo Compartido sin ejecutar HTML/JS.
- **Pendiente / dudas:** Ninguna; `node --check` y la prueba unitaria de `escaparHTML` pasaron correctamente. Queda pendiente la prueba visual en navegador si deseas verificar con un perfil compartido.


### 2026-12-08 - Micro-interacciones móviles en la sección Entrenar
- **Pedido:** Hacer la sección Entrenar más interactiva en el celular (animación al marcar `✓`, vibración corta, transición suave en barra de progreso y salto de foco automático entre campos), respetando `prefers-reduced-motion` y sin cambiar guardado ni backend.
- **Archivos modificados:** `css/components.css`, `js/modules/entreno.js`, `docs/BITACORA.md`
- **Qué hice y por qué:** Se reemplazó la reconstrucción completa de `#contenedor-series-vivo` al pulsar `✓` por el cambio directo de clases de la fila y `actualizarBarraProgreso()`, permitiendo animar el botón con `@keyframes checkPop` y deslizar suavemente `.progress-bar-fill`. Se añadió vibración corta (`navigator.vibrate(40)`) al completar, salto de foco con `Enter` + `enterkeyhint` (`peso` → `repeticiones` → `rir` → `✓`), y `@media (prefers-reduced-motion: reduce)`.
- **Cómo probarlo:** Iniciar un entrenamiento en móvil o DevTools, escribir en peso/reps/RIR pulsando Siguiente/Enter para comprobar el salto de foco, y marcar varias series con `✓` verificando la animación, vibración y avance suave de la barra (y comprobar con `prefers-reduced-motion` activado que las animaciones se desactivan).
- **Pendiente / dudas:** Ninguna; `node --check` pasó sin errores y queda pendiente probar la vibración y teclado virtual en un celular real.


### 2026-12-08 - Estilo móvil, contraste y estados claros en Rutinas
- **Pedido:** Aplicar el mismo estilo móvil de Entrenar a la sección Rutinas (área táctil mínima de 44px, buen contraste en tema claro/oscuro y estados claros de carga y vacío).
- **Archivos modificados:** `css/components.css`, `js/modules/rutinas.js`, `docs/BITACORA.md`
- **Qué hice y por qué:** Se ampliaron a `>= 44px` los botones `.btn-icon-remove` y `.btn-borrar-text`, y a `46px–48px` con `1rem` los inputs, selects y botones principales dentro de `#sec-rutinas`. Se reemplazaron bordes/fondos fijos por `var(--border)` y `var(--surface-alt)` mejorando contraste en tema claro, y en `cargarRutinas()` se añadieron estados `"Cargando rutinas…"`, `"Aún no tienes rutinas"` y captura de errores con `try/catch`.
- **Cómo probarlo:** Abrir la pestaña Rutinas en vista móvil en tema oscuro y tema claro, probar crear/asignar/quitar/eliminar y comprobar el estado vacío en una cuenta sin rutinas y durante la carga.
- **Pendiente / dudas:** Ninguna; `node --check` pasó sin errores y queda pendiente revisar Ejercicios o Progreso si el usuario decide continuar con ellas.


### 2026-12-08 - Rediseño visual completo (Dark Electric Fitness + tema claro)
- **Pedido:** Rediseñar toda la app con estética fitness premium (tema oscuro con acento verde lima eléctrico, degradados, tipografía más grande y en negrita, cifras grandes en entrenamiento, dock inferior con ícono activo resaltado y animaciones respetando `prefers-reduced-motion`), manteniendo el tema claro y sin tocar JS ni backend.
- **Archivos modificados:** `css/variables.css`, `css/main.css`, `css/components.css`, `index.html`, `docs/BITACORA.md`
- **Qué hice y por qué:** Se definió la nueva paleta en `css/variables.css` (lima eléctrico `#b8ff2c` en oscuro y `#5aa300` contrastado en tema claro) y se eliminó el `:root` duplicado en `css/components.css`. Se escaló la tipografía (`h1` 2rem, inputs de series a `1.25rem` 800, KPIs a `1.5rem`, cronómetro a `1.35rem`), se añadieron tarjetas `24px` con degradado y animación de entrada (`cardEnter` / `sectionFadeIn`), botones con degradado eléctrico y resplandor, barra de progreso luminosa, dock inferior con ícono activo iluminado, y `@media (prefers-reduced-motion: reduce)`. En `index.html` se añadió `<meta name="theme-color" content="#080a0e" />`.
- **Cómo probarlo:** Abrir la app en móvil o DevTools (360px–430px), recorrer Acceso, Entrenar, Rutinas, Ejercicios y Progreso alternando tema oscuro y claro, marcar series con `✓` y probar también con `prefers-reduced-motion` activado.
- **Pendiente / dudas:** Ninguna; todas las variables CSS fueron verificadas contra `css/variables.css` y queda pendiente la inspección visual en navegador/móvil.


### 2026-12-08 - Rediseño visual limpio estilo tabla (tema oscuro azul vivo + tema claro)
- **Pedido:** Rediseñar toda la app con estilo moderno y limpio tipo apps de entrenamiento (fondo casi negro, tarjetas gris oscuro, acento azul vivo `#1a8cff`, pantalla de entreno tipo tabla, filas con cambio de color/animación corta al marcar `✓`, cronómetro grande, barra inferior resaltada, transiciones 150–250ms y `prefers-reduced-motion`), manteniendo tema claro y sin tocar JS ni backend.
- **Archivos modificados:** `css/variables.css`, `css/main.css`, `css/components.css`, `index.html`, `docs/BITACORA.md`
- **Qué hice y por qué:** Se actualizó la paleta en `css/variables.css` (`#0b0d10`, `#15181e`, `#1e232b`, `#1a8cff` en oscuro y `#f4f6f9`, `#ffffff`, `#0f7ae5` en tema claro) con radios consistentes (`16px` / `12px`). En `css/components.css` se estilizó `#contenedor-series-vivo .card` como tabla limpia de series (encabezado en mayúsculas, filas separadas por divisores de `1px`, números `1.15rem` en negrita y animación `serieCompletadaFlash` + `checkPop` al completar), botón principal grande (`52px`), cronómetro con tiempo `1.4rem` y dock inferior con elemento activo resaltado en azul, respetando `prefers-reduced-motion`. En `index.html` se ajustó `theme-color` a `#0b0d10`.
- **Cómo probarlo:** Abrir la app en móvil o DevTools, probar Entrenar (iniciar sesión, editar pesos/reps, marcar `✓` y revisar tabla + cronómetro), Rutinas, Ejercicios y Progreso alternando tema oscuro y claro.
- **Pendiente / dudas:** Ninguna; las 22 variables CSS usadas fueron validadas y queda pendiente la revisión visual en navegador/móvil.


### 2026-12-08 - Rediseño estructural de la sección Entrenar (cabecera fija, tabla y + Añadir serie)
- **Pedido:** Rediseñar la estructura y layout de la sección Entrenar (cabecera fija con tiempo transcurrido y botón Finalizar, tarjetas de ejercicio con tabla de 4 columnas `SERIE | KG | REPS | ✓`, botón `+ Añadir serie` al final de cada ejercicio, cronómetro inferior claro con tiempo grande y mayor aire visual), sin tocar backend, BD ni la lógica de guardado/API.
- **Archivos modificados:** `index.html`, `css/components.css`, `js/modules/entreno.js`, `docs/BITACORA.md`
- **Qué hice y por qué:** En `index.html` se agregó `#cabecera-entreno-fija` (`sticky`) con `#tiempo-transcurrido`, `#btn-finalizar-cabecera`, `#btn-cancelar-entreno` y la barra de progreso, separada de `#tarjeta-inicio-entreno`, y se simplificó `#barra-cronometro` con etiqueta y tiempo grande. En `js/modules/entreno.js` se añadió el contador de duración usando `inicioMs`, la tabla de 4 columnas (manteniendo `rir` internamente para no alterar el payload), y el botón `+ Añadir serie` con respaldo en `localStorage`, conservando intactas todas las llamadas `peticionAPI`. En `css/components.css` se aplicó el layout tipo tabla, cabecera fija, botón añadir serie y cronómetro inferior claro.
- **Cómo probarlo:** Iniciar un entrenamiento en Entrenar, comprobar la cabecera fija con el reloj avanzando al hacer scroll, agregar una serie con `+ Añadir serie`, completar series con `✓`, verificar el cronómetro inferior grande y pulsar Finalizar desde la cabecera o el botón inferior.
- **Pendiente / dudas:** Ninguna; `node --check` y la validación de los 21 IDs del DOM pasaron correctamente. Queda pendiente la prueba visual y de guardado en navegador/móvil.


### 2026-12-08 - Inputs vacíos con placeholder, copiar Anterior, validación de series y caducidad de respaldo
- **Pedido:** Evitar campos pre-llenados al iniciar entreno: iniciar peso y reps vacíos usando la marca anterior como `placeholder` y texto `"Anterior: ..."`, copiar los valores al tocar `"Anterior: ..."`, impedir marcar `✓` o guardar con peso/reps vacíos resaltando el campo faltante, y descartar `gym_temp_workout_*` si es de otro día (Lima) o tiene > 12h, sin tocar `api/`, BD ni el payload de guardado.
- **Archivos modificados:** `js/core/storage.js`, `js/modules/entreno.js`, `css/components.css`, `docs/BITACORA.md`
- **Qué hice y por qué:** En `storage.js` se guarda `inicioMs` y `fechaLima` (`America/Lima`) en cada respaldo temporal y `obtenerEntrenoTemporal()` descarta automáticamente respaldos de otro día calendario en Lima, > 12 horas o sin marca de tiempo. En `entreno.js` los campos `peso` y `repeticiones` inician en `''` con `placeholder` de la marca anterior (`peso_anterior`/`reps_anterior`), la línea `"Anterior: ..."` es un botón tocable que rellena esa fila, y se valida `esSerieValida()` (peso `>= 0` no vacío y reps `> 0`) al pulsar `✓`, al borrar un campo ya marcado y al guardar. En `css/components.css` se añadieron estilos para `.serie-anterior-btn`, `.input-error` y `::placeholder`.
- **Cómo probarlo:** Iniciar una rutina (los campos deben salir vacíos con placeholder gris), tocar `✓` sin llenar datos (resalta en rojo el campo faltante), tocar `"Anterior: ..."` para autocompletar esa fila, marcar `✓` y guardar; además, probar en DevTools modificando `fechaLima` o `inicioMs` de `gym_temp_workout_*` en `localStorage` y recargando para comprobar que se descarta.
- **Pendiente / dudas:** Ninguna; `node --check` y 4 pruebas unitarias de caducidad en `Storage` pasaron correctamente. Queda pendiente la prueba manual completa en navegador/móvil.


### 2026-12-08 - Apariencia global inspirada en el prototipo (CSS propio + Inter)
- **Pedido:** Adaptar la apariencia global de Gym Track a la paleta del prototipo (`#0f1115`, `#181b22`, `#272c38`, `#2f80ed`, `#22c55e`, `#f59e0b`), fuente Inter, tarjetas, botones y barra inferior anclada en CSS propio (sin Tailwind, sin tocar `js/` ni `api/`), conservando `.input-error`, `.serie-anterior-btn`, placeholders, áreas táctiles de `44–46px`, `prefers-reduced-motion` y tema claro.
- **Archivos modificados:** `css/variables.css`, `css/main.css`, `css/components.css`, `index.html`, `docs/BITACORA.md`
- **Qué hice y por qué:** Se tradujo la paleta exacta del prototipo a `css/variables.css` (con tema claro en `[data-theme="light"]` y `--text-muted: #475569` para mantener contraste > 6.7:1). En `css/main.css` se configuró la tipografía `Inter` y el contenedor centrado `#0f1115` sobre `#090b0e`. En `css/components.css` se aplicaron tarjetas `#181b22` con bordes `#272c38`, botones `#2f80ed`, barra inferior anclada estilo prototipo y se conservaron adaptados `.input-error`, `.serie-anterior-btn`, `::placeholder`, áreas táctiles `≥ 44px` y `@media (prefers-reduced-motion: reduce)`. En `index.html` se cargó Inter y se añadió el encabezado visual de marca en `#auth-view` sin modificar `id` ni `data-*`.
- **Cómo probarlo:** Abrir la app en móvil y escritorio, verificar acceso (`#auth-view`), barra superior, barra inferior fija, tarjetas e inputs en tema oscuro y tema claro, además de probar `.input-error`, `.serie-anterior-btn` y cronómetro en Entrenar.
- **Pendiente / dudas:** Queda pendiente la inspección visual en navegador real (ver detalle de elementos a revisar en la entrega).


### 2026-12-08 - Etapa 2: Nueva navegación (Entreno / Historial / Ejercicios / Perfil)
- **Pedido:** Implementar la nueva navegación del prototipo (`Entreno`, `Historial`, `Ejercicios`, `Perfil`) en `index.html` y `js/main.js`, moviendo Rutinas dentro de Entreno, uniendo Progreso con Historial y pasando cuenta/compartir a Perfil, sin tocar `api/`, BD ni módulos en `js/modules/`.
- **Archivos modificados:** `index.html`, `js/main.js`, `css/components.css`, `docs/BITACORA.md`
- **Qué hice y por qué:** En `index.html` se reestructuraron las 4 secciones (`#sec-entrenar` con `#sec-rutinas` integrado debajo, `#sec-historial`, `#sec-ejercicios`, `#sec-perfil` con `#saludo-usuario`, `#selector-perfil`, `#btn-salir` y Modo Compartido), se actualizó `.top-bar` con logo y `#header-titulo` dinámico, y se reemplazaron los botones de `#nav-inferior` con los íconos SVG del prototipo (`data-sec` = `entrenar`, `historial`, `ejercicios`, `perfil`). En `js/main.js` se actualizó `configurarNavegacion()` para alternar las 4 nuevas secciones, actualizar `#header-titulo` y llamar `actualizarGrafico()` en `historial`. En `css/components.css` se añadieron estilos propios para `.top-bar-brand`, `.nav-icon svg`, `.rutinas-en-entreno` y `.perfil-cuenta-row`.
- **Cómo probarlo:** Iniciar sesión y recorrer las 4 pestañas de la barra inferior (Entreno, Historial, Ejercicios, Perfil), crear/asignar una rutina dentro de Entreno, revisar resumen y gráfico en Historial, cambiar de perfil/tema/compartir y cerrar sesión desde Perfil.
- **Pendiente / dudas:** Ninguna; `node --check js/main.js` y la verificación de los 61 IDs del DOM pasaron sin errores. Queda pendiente la prueba funcional y visual en navegador/móvil.


### 2026-12-08 - Etapa 3: Sesión minimizable, ventana flotante de descanso y aviso de 90 min
- **Pedido:** Mejorar la vista de Entreno incluyendo sesión minimizable a una barra flotante, ventana flotante de descanso (`-15s` / `+15s`, saltar y píldora minimizada) y aviso visual al llegar a los 90 minutos, conservando `gym_temp_workout_*`, validaciones, `"Anterior: …"`, placeholders, llamadas `peticionAPI` y sin tocar `api/`, `js/core/` ni otros módulos.
- **Archivos modificados:** `index.html`, `js/modules/entreno.js`, `js/modules/timer.js`, `css/components.css`, `docs/BITACORA.md`
- **Qué hice y por qué:** En `index.html` se agregó `#barra-entreno-minimizada` bajo `.top-bar`, botones de minimizar (`#btn-minimizar-entreno`) y abrir descanso (`#btn-abrir-descanso`) junto con `#aviso-90min` en `#cabecera-entreno-fija`, además de la ventana flotante `#barra-cronometro` (`-15s`, `+15s`, `Saltar`, barra de progreso y minimizar) y `#pildora-descanso`. En `js/modules/entreno.js` se implementaron `minimizarEntreno()` / `expandirEntreno()` (sin borrar `estadoEntrenoVivo` ni `gym_temp_workout_*`) y la detección de `>= 90` minutos en `actualizarTiempoTranscurrido()`. En `js/modules/timer.js` se añadieron `ajustarCronometro()`, `minimizarCronometro()`, `expandirCronometro()` y sincronización de la barra y píldora manteniendo el cálculo por timestamp `tiempoFinMs`. En `css/components.css` se agregaron los estilos propios del prototipo respetando tema claro y `prefers-reduced-motion`.
- **Cómo probarlo:** Iniciar un entrenamiento, minimizarlo con el botón chevron para ver `#barra-entreno-minimizada` y navegar por otras pestañas/rutinas y reabrirlo; marcar una serie para abrir el descanso flotante, probar `-15s`/`+15s`, minimizar a píldora y saltar; y simular `inicioMs` de hace 91 min en `localStorage` para comprobar `#aviso-90min`.
- **Pendiente / dudas:** Ninguna; `node --check`, la validación de los 22 IDs y las 27 variables CSS pasaron sin errores. Queda pendiente la prueba funcional y visual en navegador/móvil.


### 2026-12-08 - Etapa 4: Buscador en tiempo real y filtros por grupo muscular en Ejercicios
- **Pedido:** Mejorar la vista de Ejercicios en `index.html`, `js/modules/ejercicios.js` y `css/components.css` para añadir buscador en tiempo real y filtros por grupo muscular inspirados en `prototipo/gymtrack_pwa-prototipo.html`, conservando todos los IDs, funciones (crear, borrar, importar JSON, cargar plantilla, limpiar todo), permisos de solo lectura y llamadas/formato de API sin usar Tailwind ni librerías nuevas.
- **Archivos modificados:** `index.html`, `js/modules/ejercicios.js`, `css/components.css`, `docs/BITACORA.md`
- **Qué hice y por qué:** En `index.html` se añadió en `#sec-ejercicios` la barra superior con `#buscar-ejercicio` (ícono SVG de lupa) y `#btn-toggle-nuevo-ejercicio` (`+ Crear`), el carril `#filtros-grupo-ejercicios`, el formulario `#card-nuevo-ejercicio` desplegable (con `#btn-cerrar-nuevo-ejercicio`), `#lista-ejercicios` al frente y `#card-importar-json` debajo. En `js/modules/ejercicios.js` se agregó `ejerciciosCache`, `filtroTexto` y `filtroGrupo`, separando `cargarEjercicios()` de `renderizarFiltrosGrupo()` y `renderizarListaEjercicios()` con búsqueda insensible a mayúsculas/acentos y chips dinámicos (`Todos` + grupos presentes), manteniendo intactos `#asig-ejercicio` y `#filtro-ejercicio-grafico` con el catálogo completo, las peticiones `peticionAPI`, `escaparHTML()` y el ocultamiento de edición en `AppState.esModoLectura()`. En `css/components.css` se añadieron estilos propios (`.ejercicios-toolbar`, `.search-input-wrap`, `.muscle-filters`, `.muscle-chip`, `.ejercicios-lista`, `.ejercicio-card`, `.ejercicios-vacio`) compatibles con tema oscuro/claro y `prefers-reduced-motion`.
- **Cómo probarlo:** Ir a la pestaña Ejercicios, escribir en `#buscar-ejercicio` (por nombre o grupo, con o sin tildes), tocar los chips de `#filtros-grupo-ejercicios`, abrir `+ Crear` para añadir un ejercicio, borrar uno con `✕`, probar `⚡ Pack Base` / `.json` / limpiar todo, verificar en Rutinas e Historial que sus selects conservan todos los ejercicios, y cambiar a un perfil compartido en Perfil para comprobar el modo solo lectura.
- **Pendiente / dudas:** Ninguna; `node --check js/modules/ejercicios.js`, la validación de los 16 IDs del DOM y las 25 variables CSS pasaron sin errores. Queda pendiente la prueba funcional y visual en navegador/móvil.


### 2026-12-08 - Etapa 5: Rutinas y vista semanal flexible en Entreno
- **Pedido:** Mejorar Rutinas y la vista semanal dentro de Entreno en `index.html`, `js/modules/rutinas.js`, `js/modules/entreno.js` y `css/components.css`, tomando como referencia `prototipo/gymtrack_pwa-prototipo.html` (semana con rutinas por día, mover de día, restaurar horario base y elegir cualquier rutina), conservando los IDs y flujos actuales (`crear_rutina`, `asignar_ejercicio`, borrar rutina/ejercicio, iniciar entrenamiento, borradores `gym_temp_workout_*` y modo solo lectura), sin tocar `api/` ni usar Tailwind/librerías nuevas.
- **Archivos modificados:** `index.html`, `js/modules/rutinas.js`, `js/modules/entreno.js`, `css/components.css`, `docs/BITACORA.md`
- **Qué hice y por qué:** En `index.html` se reestructuró `#tarjeta-inicio-entreno` como calendario semanal flexible (`#tira-semana`, `#etiqueta-hoy`, `#btn-restaurar-horario`, `#dia-seleccionado-detalle` y `#acciones-dia-extra`), se añadió `#modal-rutina-accion` y en `#sec-rutinas` se incorporó el encabezado con `#btn-toggle-nueva-rutina` (`+ Nueva Rutina`), `#card-crear-rutina`, `#lista-rutinas` y `#card-asignar-ejercicio` manteniendo todos los IDs originales. En `js/modules/rutinas.js` se implementó el horario flexible en `localStorage` (`gym_semana_flexible_<usuario>`), la detección de rutinas realizadas en la semana actual (`progreso.php?accion=historial&rango=semana` con fallback seguro), tarjetas de día libre con rutina pendiente sugerida, modales de mover de día y elegir cualquier rutina, y tarjetas de `#lista-rutinas` con `"Mover día"`, `"Entrenar hoy"` y `"Eliminar"`. En `js/modules/entreno.js` se habilitó `cargarEntrenoDelDia(diaBaseOverride)` para iniciar rutinas movidas o elegidas por su `dia_semana` base sin alterar `api/entreno.php`, y se emitieron eventos `gym:entreno-guardado` / `gym:entreno-cancelado` para actualizar la semana. En `css/components.css` se añadieron estilos propios compatibles con tema oscuro/claro y `prefers-reduced-motion`.
- **Cómo probarlo:** En **Entreno**, recorrer los 7 días en `#tira-semana`, iniciar la rutina del día o elegir otra desde `"Elegir otra rutina para hoy"`, mover una rutina a otro día y probar `"Restaurar horario base"`, crear/asignar/quitar/eliminar en **Mis Rutinas**, guardar un entrenamiento para comprobar el indicador `✓` en la semana y el borrador `gym_temp_workout_*`, y revisar un perfil compartido en modo solo lectura.
- **Pendiente / dudas:** Ninguna; `node --check` en `rutinas.js` y `entreno.js`, la validación de los 37 IDs del DOM y las 25 variables CSS pasaron sin errores. Queda pendiente la prueba funcional y visual en navegador/móvil.


### 2026-12-08 - Etapa 6: Historial por sesiones, récords y gráficos (Chart.js + migración aditiva)
- **Pedido:** Mejorar el historial por sesiones, récords y gráficos en `index.html`, `js/modules/progreso.js`, `js/modules/entreno.js`, `css/components.css`, `api/entreno.php`, `api/progreso.php` y `db/migraciones/001_historial_sesiones.sql`, incorporando de forma aditiva `sesion_id`, `rutina_nombre` y `duracion_sec`, conservando CSV, filtros de rango, permisos de solo lectura y compatibilidad con filas antiguas en `NULL`, sin ejecutar SQL ni añadir librerías.
- **Archivos modificados:** `db/migraciones/001_historial_sesiones.sql` (nuevo), `api/entreno.php`, `api/progreso.php`, `js/modules/entreno.js`, `index.html`, `js/modules/progreso.js`, `css/components.css`, `docs/BITACORA.md`
- **Qué hice y por qué:** Se creó la migración aditiva `001_historial_sesiones.sql` (`ADD COLUMN IF NOT EXISTS` en `NULL` + índice `idx_historial_series_usuario_sesion`). En `api/entreno.php` y `js/modules/entreno.js` se agregaron `sesion_id`, `rutina_nombre` y `duracion_sec` al guardar una sesión manteniendo intacto el arreglo `series`. En `api/progreso.php` se agruparon `accion=historial` y `accion=grafico` por sesión (`COALESCE(NULLIF(h.sesion_id, ''), TO_CHAR(h.fecha, 'YYYY-MM-DD'))`) conservando `fecha_dia`, `ejercicio`, `mes`, `peso_maximo` y `accion=csv`. En `index.html` y `js/modules/progreso.js` se dividió `#sec-historial` en subtabs (`Historial` con tarjetas por sesión y `Progreso y Gráficas` con selector `Peso Máx` / `Volumen` / `1RM Est.`, badge `#badge-pr-grafico` y `Chart.js` + fallback SVG), con estilos propios en `css/components.css`.
- **Cómo probarlo:** Ejecutar primero `db/migraciones/001_historial_sesiones.sql` en NeonDB; luego verificar en Historial que las sesiones antiguas (`NULL`) siguen apareciendo agrupadas por día y sin errores; completar y guardar un entrenamiento nuevo para comprobar que se registra con su `rutina_nombre`, duración y mejor serie por ejercicio; cambiar a **Progreso y Gráficas**, alternar entre `Peso Máx`, `Volumen` y `1RM Est.` verificando el `PR`, probar la descarga CSV y revisar un perfil compartido en solo lectura.
- **Pendiente / dudas:** Queda pendiente que el usuario ejecute `db/migraciones/001_historial_sesiones.sql` en NeonDB y pruebe el guardado y gráficas en el navegador.


### 2026-12-10 - Etapa 7 (Meta 3): Perfil v2, Preferencias, Bottom Sheet, navegación móvil y blindaje de sesión
- **Pedido:** Implementar la vista Perfil v2, preferencias conectadas al temporizador real, gestión de cuenta y perfiles compartidos (ver en lectura, invitar, aceptar/rechazar/revocar), Bottom Sheet reutilizable con pila de navegación, soporte `popstate` sin duplicar historial, `beforeunload` solo durante entreno activo, botones Mostrar/Ocultar en contraseñas, interceptación HTTP 401 y mejoras PWA en `index.html`, conservando IDs/flujos actuales y migración SQL aditiva.
- **Archivos modificados:** `db/migraciones/002_perfil_usuario.sql` (nuevo), `api/auth.php`, `api/compartir.php`, `index.html`, `js/core/api.js`, `js/main.js`, `js/modules/auth.js`, `js/modules/compartir.js`, `js/modules/timer.js`, `js/modules/entreno.js`, `css/components.css`, `docs/BITACORA.md`
- **Qué hice y por qué:** Se documentó la migración aditiva `002_perfil_usuario.sql` (`ADD COLUMN IF NOT EXISTS` y `CHECK ... NOT VALID`). En `api/auth.php` se detectan dinámicamente columnas existentes en `usuarios` y `historial_series.sesion_id` para degradar con seguridad si faltan migraciones, y se agregaron `GET ?accion=perfil` (datos + estadísticas reales: entrenos, volumen, racha en `America/Lima` y récords), `actualizar_perfil`, `actualizar_preferencias` y `cambiar_password` validando con `password_verify()` y guardando con `password_hash(..., PASSWORD_DEFAULT)`. En `api/compartir.php` y `js/modules/compartir.js` se mantuvo `perfiles_disponibles`/`solicitudes_pendientes` y se añadió `compartidos_activos` + `accion=revocar`. En `index.html`, `js/modules/auth.js`, `js/modules/timer.js`, `js/modules/entreno.js`, `js/core/api.js`, `js/main.js` y `css/components.css` se construyó Perfil v2 (cabecera con avatar coloreable, 4 estadísticas, tarjetas "Mis datos" deshabilitadas en solo lectura, preferencias de descanso `60s/90s/120s/180s` + sonido + vibración conectadas a `timer.js`/`entreno.js`, cambio de tema, cambio de clave, confirmación de cierre de sesión, Exportar CSV/Importar JSON, Modo desarrollador opcional), Bottom Sheet con pila (`‹ Volver`/`✕`), `popstate` con centinela único, `beforeunload` condicional, Mostrar/Ocultar en inputs `password`, interceptor HTTP 401, `crossorigin="use-credentials"` en manifest y `viewport-fit=cover` sin bloquear zoom, con CSS propio (`>= 12px`, `>= 44px`, `touch-action: manipulation` y `prefers-reduced-motion`).
- **Cómo probarlo:** Ejecutar manualmente `db/migraciones/002_perfil_usuario.sql` en NeonDB; abrir Perfil para comprobar cabecera, 4 estadísticas reales y edición de perfil/datos en Bottom Sheet; ajustar descanso/sonido/vibración/tema y probar en Entreno que el temporizador respeta la preferencia; probar Cambiar contraseña, Cerrar sesión con confirmación, invitar/aceptar/ver/revocar compartidos, Exportar CSV/Importar JSON, Modo desarrollador, botón físico Atrás en móvil, aviso al cerrar pestaña solo durante un entreno activo y expiración 401 invalidando el token.
- **Pendiente / dudas:** Queda pendiente que el usuario ejecute `db/migraciones/002_perfil_usuario.sql` en NeonDB y realice las pruebas funcionales en navegador y móvil.
