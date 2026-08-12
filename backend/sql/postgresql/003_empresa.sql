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

CREATE TABLE IF NOT EXISTS tienda (
  id UUID PRIMARY KEY,
  empresa_id UUID REFERENCES empresa(id) ON DELETE CASCADE,
  nombre VARCHAR(200) NOT NULL,
  codigo VARCHAR(100),
  direccion TEXT,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS etiqueta (
  id UUID PRIMARY KEY,
  empresa_id UUID REFERENCES empresa(id) ON DELETE CASCADE,
  tienda_id UUID REFERENCES tienda(id) ON DELETE SET NULL,
  codigo VARCHAR(100) NOT NULL,
  codigo_zkong VARCHAR(100),
  nombre VARCHAR(200),
  descripcion TEXT,
  estado VARCHAR(50) NOT NULL DEFAULT 'pendiente',
  item_barcode VARCHAR(100),
  store_id VARCHAR(100),
  metadata JSONB DEFAULT '{}'::jsonb,
  fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fecha_sincronizacion TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_tienda_empresa_id ON tienda(empresa_id);
CREATE INDEX IF NOT EXISTS idx_etiqueta_empresa_id ON etiqueta(empresa_id);
CREATE INDEX IF NOT EXISTS idx_etiqueta_tienda_id ON etiqueta(tienda_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_etiqueta_empresa_codigo ON etiqueta(empresa_id, codigo);