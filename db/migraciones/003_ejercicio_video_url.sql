-- Migración 003: URL de video demostrativo en ejercicios (solo aditiva)
-- Permite guardar enlaces de TikTok/YouTube resueltos por ejercicio.
-- Las filas antiguas permanecen válidas con video_url en NULL.

ALTER TABLE ejercicios
  ADD COLUMN IF NOT EXISTS video_url TEXT NULL;
