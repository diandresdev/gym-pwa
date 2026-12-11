## Reglas de trabajo
1. Haz SOLO la etapa que se pide. No refactorices ni renombres nada extra.
2. Antes de editar, explica tu plan y espera mi aprobación.
3. Nunca escribas claves ni cadenas de conexión en el código.
4. No borres archivos ni ejecutes comandos destructivos sin preguntarme.
5. Puedes editar index.html, css/, js/ y api/ SOLO si la etapa lo requiere. Conserva el formato de las respuestas de la API que el frontend ya usa, salvo que la etapa lo cambie explícitamente.
6. Cambios de base de datos: NUNCA ejecutes SQL ni te conectes a la base. Escribe un archivo en db/migraciones/NNN_nombre.sql con cambios SOLO ADITIVOS (ADD COLUMN IF NOT EXISTS, columnas que acepten NULL, CREATE ... IF NOT EXISTS). Prohibido DROP, DELETE, TRUNCATE o cambiar el tipo de una columna existente. Yo lo ejecuto manualmente.
7. El código debe seguir funcionando con filas antiguas que tengan esas columnas nuevas en NULL.
8. No uses Tailwind ni librerías nuevas: estilos en CSS propio.