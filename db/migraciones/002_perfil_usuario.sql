-- Migración 002: Campos de perfil y preferencias de usuario (solo aditiva)
-- Permite guardar avatar, datos corporales/objetivos y preferencias del temporizador.
-- Las filas antiguas permanecen válidas con columnas nuevas en NULL o sus valores por defecto.

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS avatar_color VARCHAR(20) DEFAULT 'blue',
  ADD COLUMN IF NOT EXISTS peso_kg NUMERIC(5,2) NULL,
  ADD COLUMN IF NOT EXISTS altura_cm SMALLINT NULL,
  ADD COLUMN IF NOT EXISTS nivel VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS objetivo VARCHAR(30) NULL,
  ADD COLUMN IF NOT EXISTS descanso_default_sec SMALLINT DEFAULT 90,
  ADD COLUMN IF NOT EXISTS sonido_descanso BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS vibracion_descanso BOOLEAN DEFAULT TRUE;

DO $$
BEGIN
  ALTER TABLE usuarios
    ADD CONSTRAINT chk_usuarios_peso_kg
    CHECK (peso_kg IS NULL OR (peso_kg >= 20 AND peso_kg <= 400)) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE usuarios
    ADD CONSTRAINT chk_usuarios_altura_cm
    CHECK (altura_cm IS NULL OR (altura_cm >= 100 AND altura_cm <= 250)) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE usuarios
    ADD CONSTRAINT chk_usuarios_descanso_default
    CHECK (descanso_default_sec IS NULL OR descanso_default_sec IN (60, 90, 120, 180)) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
