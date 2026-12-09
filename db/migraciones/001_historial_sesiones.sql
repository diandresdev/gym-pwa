-- Migración 001: Metadatos de sesión en historial_series (solo aditiva)
-- Permite agrupar entrenamientos por sesion_id, mostrar rutina_nombre y duracion_sec.
-- Las filas antiguas permanecen válidas con estas columnas en NULL.

ALTER TABLE historial_series
  ADD COLUMN IF NOT EXISTS sesion_id VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS rutina_nombre VARCHAR(120) NULL,
  ADD COLUMN IF NOT EXISTS duracion_sec INTEGER NULL;

CREATE INDEX IF NOT EXISTS idx_historial_series_usuario_sesion
  ON historial_series (usuario_id, sesion_id);
