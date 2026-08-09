CREATE TABLE IF NOT EXISTS empresa (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre VARCHAR(150) NOT NULL,
  direccion VARCHAR(150) NOT NULL,
  telefono VARCHAR(150) NOT NULL,
  pagina_web VARCHAR(20) NULL UNIQUE,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fecha_inicio TIMESTAMPTZ NULL,
  fecha_expiracion TIMESTAMPTZ NULL
);

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS empresa UUID NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_usuarios_empresa'
  ) THEN
    ALTER TABLE usuarios
      ADD CONSTRAINT fk_usuarios_empresa
      FOREIGN KEY (empresa) REFERENCES empresa(id)
      ON UPDATE CASCADE
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_usuarios_empresa ON usuarios(empresa);