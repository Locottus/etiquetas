# Promociones y Precios V2

## Modelo de promociones

La tabla `promotions` almacena:

- `discount_type`: `percent`, `amount`, `fixed_price`
- prioridad (`priority`)
- compatibilidad (`stackable`)
- vigencia (`starts_at`, `ends_at`, `timezone`)

`multibuy` no está habilitado en la API ni en el portal: requiere contexto de
cantidad de cesta y una representación comercial independiente del precio
unitario que se publica en una etiqueta. Los registros antiguos de ese tipo se
excluyen del cálculo de precios efectivos. No habilitarlo hasta definir el
contrato de cesta y, si aplica, validar su representación en hardware.

Asignación por alcance en `promotion_assignments`:

- `store_id`
- `product_id`
- `category`
- `brand`

## Administración

- `GET /api/v2/companies/:companyId/promotions` lista promociones de cualquier
  estado y vigencia; los filtros `status`, `activeAt`, `storeId` y `productId`
  son opcionales.
- `PATCH /api/v2/companies/:companyId/promotions/:promotionId/status` activa o
  desactiva una promoción. Desactivar requiere motivo de al menos tres
  caracteres y registra actor, motivo, estado anterior/nuevo y correlación.
- `GET /api/v2/companies/:companyId/promotions/:promotionId/history` consulta
  ese historial dentro del alcance de la empresa.

La migración `021_promotion_lifecycle_audit.sql` habilita `promotion` en el
registro de auditoría de entidades; aplícala antes de desplegar el backend que
permite cambiar estados.

## Resolución determinista

`PromotionService.resolvePromotion()`:

1. filtra promociones activas y vigentes
2. ordena por prioridad y luego por id
3. aplica reglas de stackability
4. registra conflictos en `promotion_conflicts`

La salida siempre devuelve `finalAmount` y promociones aplicadas.

## Listas de precios (28/11/2026)

Las listas se asignan explícitamente por tienda y/o canal. Se crean inactivas,
requieren artículos y asignaciones activos antes de activarse, y solo se editan
cuando están inactivas. Desactivar requiere motivo. Las mutaciones quedan
registradas en el historial auditable.

La resolución compara especificidad, prioridad numérica ascendente y desempates
estables; el artículo específico de tienda prevalece sobre el general. La
publicación ESL calcula el precio efectivo por tienda para que un producto
compartido pueda publicar importes distintos a cada sucursal.

La migración 021 incorpora los tipos de auditoría del ciclo de promociones y
listas; la 022 crea asignaciones por tienda/canal y refuerza integridad
referencial. Ambas se aplicaron a `postgres.esl_v2` el 28/11/2026, con respaldo
TLS verificado y auditoría posterior satisfactoria. El backend local se
reconstruyó y la API pública respondió 200 en raíz, readiness y health después
de la actualización del usuario. Admin y Customer cargan sus pantallas login,
pero no se probaron rutas autenticadas ni hardware; confirmar esos puntos antes
de habilitar esta funcionalidad para clientes. Activar una lista no publica automáticamente todos sus productos; se
requiere el flujo de publicación existente. La publicación masiva al activar
una lista y las reglas de precio siguen pendientes. `multibuy` continúa
deshabilitado.

