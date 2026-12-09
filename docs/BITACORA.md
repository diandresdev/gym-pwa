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
