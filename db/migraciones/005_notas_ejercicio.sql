-- Migración 005: Nota técnica persistente por ejercicio (solo aditiva)
-- Permite guardar indicaciones técnicas por ejercicio y reutilizarlas entre sesiones.
-- Las filas antiguas permanecen válidas con nota_tecnica en NULL.

ALTER TABLE ejercicios
  ADD COLUMN IF NOT EXISTS nota_tecnica TEXT NULL;
