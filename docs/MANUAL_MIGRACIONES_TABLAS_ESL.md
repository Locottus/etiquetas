# Manual de Altas y Cambios de Tablas

Fecha: 2026-08-08
Workspace: C:/angular/etiquetas

## 1. Objetivo

Este manual describe el proceso correcto para:

- crear tablas nuevas en el proyecto
- modificar tablas existentes
- mantener sincronizados Prisma ORM, migraciones versionadas y scripts SQL manuales

Aplica al backend ubicado en `backend/` y a la base PostgreSQL principal del proyecto.

## 2. Componentes involucrados

Archivos y carpetas clave:

- `backend/prisma/schema.prisma`
- `backend/prisma/migrations/`
- `backend/scripts/prisma-migrate-deploy.cjs`
- `backend/sql/postgresql/`
- `backend/sql/sqlserver/`

Regla general:

1. Prisma es la fuente principal del modelo de datos operativo del backend.
2. Las migraciones Prisma son el mecanismo oficial para aplicar cambios en PostgreSQL.
3. Los scripts en `backend/sql/postgresql` y `backend/sql/sqlserver` se mantienen como referencia operativa y compatibilidad manual.

## 3. Reglas obligatorias

Antes de cambiar tablas, seguir estas reglas:

1. No editar migraciones antiguas ya aplicadas.
2. Siempre crear una migracion nueva para cada cambio de esquema.
3. Si el cambio afecta datos existentes, pensar primero en compatibilidad de la migracion.
4. Si se agrega una nueva FK sobre tablas con datos, preferir empezar como nullable y luego endurecerla en una segunda migracion.
5. Si se renombra una columna o tabla, revisar cuidadosamente impacto en codigo, seeds, consultas y frontends.
6. Mantener nombres SQL en `snake_case` y usar `@map(...)` en Prisma cuando el nombre de propiedad sea camelCase.

## 4. Flujo para crear una tabla nueva

Ejemplo: agregar una tabla `empresa`.

### Paso 1. Editar el modelo Prisma

Agregar el modelo en `backend/prisma/schema.prisma`.

Ejemplo:

```prisma
model Empresa {
  id              String    @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  nombre          String    @db.VarChar(150)
  direccion       String    @db.VarChar(150)
  telefono        String    @db.VarChar(150)
  paginaWeb       String?   @unique @map("pagina_web") @db.VarChar(20)
  activo          Boolean   @default(true)
  fechaCreacion   DateTime  @default(now()) @map("fecha_creacion") @db.Timestamptz(6)
  fechaInicio     DateTime? @map("fecha_inicio") @db.Timestamptz(6)
  fechaExpiracion DateTime? @map("fecha_expiracion") @db.Timestamptz(6)
  usuarios        Usuario[]

  @@map("empresa")
}
```

### Paso 2. Si corresponde, declarar relaciones

Si otra tabla referencia la nueva entidad, agregar la FK en el modelo relacionado.

Ejemplo en `Usuario`:

```prisma
empresaId String?  @map("empresa") @db.Uuid
empresa   Empresa? @relation(fields: [empresaId], references: [id])

@@index([empresaId], map: "idx_usuarios_empresa")
```

Nota: en presencia de datos existentes, usar nullable al inicio evita que la migracion falle por filas viejas sin valor.

### Paso 3. Validar el schema

Desde `backend/` ejecutar:

```powershell
npx prisma validate
npm run db:generate
```

Esto confirma que el schema es sintacticamente valido y que Prisma Client puede regenerarse.

### Paso 4. Crear la migracion

Desde `backend/` ejecutar:

```powershell
npm run db:migrate:dev -- --name add_empresa
```

Resultado esperado:

- se crea una carpeta nueva dentro de `backend/prisma/migrations/`
- Prisma aplica el cambio sobre la base local
- Prisma regenera el client

### Paso 5. Revisar el SQL generado

Abrir el archivo:

- `backend/prisma/migrations/<timestamp>_add_empresa/migration.sql`

Verificar:

- `CREATE TABLE` correcto
- tipos correctos
- `UNIQUE` e indices esperados
- `FOREIGN KEY` correcta
- comportamiento `ON DELETE` y `ON UPDATE` adecuado

### Paso 6. Actualizar scripts SQL manuales

Agregar scripts equivalentes en:

- `backend/sql/postgresql/`
- `backend/sql/sqlserver/`

Ejemplo de nombres:

- `003_empresa.sql`
- `004_empresa_seed.sql`

Regla practica:

- `00x_*_schema.sql` para estructura
- `00x_*_seed.sql` para datos iniciales o backfill

### Paso 7. Probar el cambio

Validar al menos:

1. Prisma generate sin errores.
2. Migracion aplicada correctamente.
3. Insercion y lectura de la nueva tabla.
4. Relaciones funcionando si hubo FK.

## 5. Flujo para modificar una tabla existente

Ejemplos:

- agregar columna nueva
- agregar indice
- agregar FK
- cambiar nullability
- agregar unique

### Caso A. Agregar columna nullable o con default

Es el caso mas simple.

1. Editar `backend/prisma/schema.prisma`.
2. Ejecutar `npx prisma validate`.
3. Ejecutar `npm run db:generate`.
4. Crear migracion con `npm run db:migrate:dev -- --name nombre_del_cambio`.
5. Revisar SQL generado.
6. Actualizar scripts manuales si corresponde.

### Caso B. Agregar columna obligatoria a tabla con datos

No conviene hacerlo en un solo paso si ya existen filas.

Flujo recomendado:

1. Crear la columna como nullable.
2. Aplicar migracion.
3. Hacer backfill de datos existentes.
4. Crear segunda migracion para volverla obligatoria.

Ejemplo real:

- primero agregar `empresaId String?`
- poblar `usuarios.empresa`
- luego pasar a `empresaId String`

### Caso C. Agregar una FK a tabla con datos

Flujo recomendado:

1. Agregar la columna FK nullable.
2. Crear la relacion en Prisma.
3. Aplicar migracion.
4. Insertar o relacionar datos existentes.
5. Si el negocio lo exige, endurecer a no-null en una migracion posterior.

### Caso D. Renombrar columnas o tablas

Prisma puede interpretar ciertos cambios como drop + create.

Antes de ejecutar la migracion:

1. revisar cuidadosamente el SQL generado
2. confirmar que no se perderan datos
3. si Prisma propone una operacion destructiva no deseada, ajustar manualmente la estrategia

## 6. Comandos oficiales del proyecto

Desde `backend/`:

Validar schema:

```powershell
npx prisma validate
```

Regenerar cliente Prisma:

```powershell
npm run db:generate
```

Crear y aplicar migracion en desarrollo:

```powershell
npm run db:migrate:dev -- --name nombre_del_cambio
```

Ver estado de migraciones:

```powershell
npm run db:migrate:status
```

Aplicar migraciones pendientes en despliegue:

```powershell
npm run db:migrate:deploy
```

## 7. Importante sobre drift y reset

`prisma migrate dev` puede detectar drift entre:

- la historia de migraciones en `backend/prisma/migrations/`
- el estado real de tu base local

Si eso ocurre, Prisma puede pedir reset del schema local.

Implicacion:

- puedes perder datos locales no alineados con la historia de migraciones

Por eso:

1. no trabajar manualmente sobre la base local sin reflejarlo en migraciones
2. no usar `migrate dev` contra ambientes compartidos o productivos
3. usar `db:migrate:deploy` en contenedores, QA o produccion

## 8. Seeds y backfill de datos

Cuando el cambio introduce una tabla nueva o una FK nueva, suele ser necesario agregar datos iniciales o poblar relaciones existentes.

Ejemplos:

- crear una empresa por defecto
- asociar el usuario admin a una empresa
- completar una nueva columna antes de volverla obligatoria

Buenas practicas:

1. hacer seeds idempotentes
2. usar `WHERE NOT EXISTS` o validaciones equivalentes
3. no asumir que la tabla esta vacia

## 9. Checklist para cada cambio

Antes de cerrar una modificacion de esquema, confirmar:

1. `schema.prisma` actualizado
2. migracion nueva creada
3. SQL generado revisado
4. Prisma Client regenerado
5. scripts manuales PostgreSQL actualizados si aplica
6. scripts manuales SQL Server actualizados si aplica
7. seed o backfill agregado si aplica
8. pruebas basicas realizadas

## 10. Ejemplo resumido de trabajo

Caso: agregar `empresa` y relacionarla con `usuarios`.

Secuencia:

1. agregar `model Empresa` en Prisma
2. agregar `empresaId` y relacion `empresa` en `Usuario`
3. correr `npx prisma validate`
4. correr `npm run db:generate`
5. correr `npm run db:migrate:dev -- --name add_empresa`
6. revisar la migracion generada
7. crear `backend/sql/postgresql/003_empresa.sql`
8. crear `backend/sql/postgresql/004_empresa_seed.sql`
9. crear equivalentes en `backend/sql/sqlserver/`
10. validar que el admin pueda quedar asociado a una empresa existente

## 11. Que no hacer

No hacer esto:

1. editar una migracion vieja ya aplicada
2. cambiar la base manualmente y olvidarse de Prisma
3. crear FK obligatorias sobre datos existentes sin plan de backfill
4. ejecutar `migrate dev` en produccion
5. asumir que SQL Server y PostgreSQL manejan `UNIQUE NULL` igual

## 12. Punto de inicio recomendado para futuros cambios

Siempre empezar por este orden:

1. editar `backend/prisma/schema.prisma`
2. validar con Prisma
3. crear migracion nueva
4. revisar SQL generado
5. alinear scripts SQL manuales
6. probar datos reales del caso cambiado