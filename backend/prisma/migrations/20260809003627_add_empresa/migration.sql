-- DropForeignKey
ALTER TABLE "usuarios" DROP CONSTRAINT "usuarios_tipo_usuario_fkey";

-- AlterTable
ALTER TABLE "usuarios" ADD COLUMN     "empresa" UUID;

-- CreateTable
CREATE TABLE "empresa" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nombre" VARCHAR(150) NOT NULL,
    "direccion" VARCHAR(150) NOT NULL,
    "telefono" VARCHAR(150) NOT NULL,
    "pagina_web" VARCHAR(20),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "fecha_creacion" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fecha_inicio" TIMESTAMPTZ(6),
    "fecha_expiracion" TIMESTAMPTZ(6),

    CONSTRAINT "empresa_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "empresa_pagina_web_key" ON "empresa"("pagina_web");

-- CreateIndex
CREATE INDEX "idx_usuarios_empresa" ON "usuarios"("empresa");

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_tipo_usuario_fkey" FOREIGN KEY ("tipo_usuario") REFERENCES "tipo_usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_empresa_fkey" FOREIGN KEY ("empresa") REFERENCES "empresa"("id") ON DELETE SET NULL ON UPDATE CASCADE;
