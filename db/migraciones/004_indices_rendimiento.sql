-- Migración 004: Índices de rendimiento para consultas de historial y progreso (solo aditiva)
-- Optimiza consultas por usuario + fecha y por usuario + ejercicio + fecha en historial_series.

CREATE INDEX IF NOT EXISTS idx_historial_series_usuario_fecha
  ON historial_series (usuario_id, fecha DESC);

CREATE INDEX IF NOT EXISTS idx_historial_series_usuario_ej_fecha
  ON historial_series (usuario_id, ejercicio_id, fecha DESC);
