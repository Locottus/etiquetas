# Migraciones Precios V2

## Migración aplicada

- `infrastructure/db/migrations/017_pricing_promotions_domain.sql`
- `infrastructure/db/migrations/018_price_processing_leases.sql`
- `infrastructure/db/migrations/019_pricing_idempotency.sql`

## Tablas nuevas

- `product_prices`
- `price_history`
- `scheduled_price_changes`
- `price_lists`
- `price_list_items`
- `price_rules`
- `promotions`
- `promotion_assignments`
- `promotion_conflicts`
- `price_publication_events`

## Migraciones posteriores y estado de despliegue (28/11/2026)

- `020_ai_assistant.sql`: migración existente; confirmar su estado con el
  migrador antes de desplegar.
- `021_promotion_lifecycle_audit.sql`: habilita los tipos de entidad necesarios
  para auditar cambios de promociones y listas.
- `022_price_list_assignments.sql`: agrega asignaciones explícitas por tienda y
  canal, prioridades e integridad referencial para listas e ítems.

La evidencia previa del repositorio registra 017–019 aplicadas en RDS. Esta
intervención no consultó ni modificó RDS: 021 y 022 no fueron aplicadas aquí y
deben verificarse/aplicarse con respaldo antes de desplegar el backend que las
requiere. No arrancar el backend nuevo contra un esquema que no haya pasado
`db:audit`/readiness.

## Integración con scripts

Se actualizó `apps/backend-v2/scripts/database.js` para incluir la migración 017 en:

- `db:migrate`
- `db:init`

También se actualizó:

- `apps/backend-v2/src/db/schema-health.js` para validar presencia de tablas nuevas
- `infrastructure/db/fast-price-v2.schema.sql` con el baseline extendido

## Ejecución real en RDS

Migración ejecutada sobre RDS (esquema `esl_v2`) el 2026-11-09:

- `npm run db:migrate` (pre-check): 017 pendiente
- `npm run db:backup` (TLS verificado):
  - dump: `C:\Users\herli\AppData\Local\Temp\esl-v2-backups\esl_v2-2026-11-09T17-15-57-977Z.dump`
  - sha256: `44caf9e06aaf55c087513f2d954b18cbe4b215884ccea6d838e1739b288efaa7`
- `npm run db:migrate -- --apply`: 017 aplicada
- validación posterior:
  - `npm run db:migrate` => 017 `applied: true`
  - `npm run db:audit` => controles runtime OK incluyendo tablas nuevas
