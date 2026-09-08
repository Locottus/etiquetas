-- CreateTable
CREATE TABLE "personalizacion_texto_ui" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "empresa_id" UUID NOT NULL,
    "portal" VARCHAR(20) NOT NULL,
    "idioma" VARCHAR(2) NOT NULL,
    "modulo" VARCHAR(60) NOT NULL,
    "clave" VARCHAR(120) NOT NULL,
    "texto" VARCHAR(500) NOT NULL,
    "fecha_creacion" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fecha_actualizacion" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "personalizacion_texto_ui_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "idx_personalizacion_texto_ui_empresa_portal_idioma_modulo_clave" ON "personalizacion_texto_ui"("empresa_id", "portal", "idioma", "modulo", "clave");

-- CreateIndex
CREATE INDEX "idx_personalizacion_texto_ui_empresa_portal_idioma_modulo" ON "personalizacion_texto_ui"("empresa_id", "portal", "idioma", "modulo");

-- AddForeignKey
ALTER TABLE "personalizacion_texto_ui" ADD CONSTRAINT "personalizacion_texto_ui_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
