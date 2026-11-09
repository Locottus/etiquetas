# Promociones y Precios V2

## Modelo de promociones

La tabla `promotions` soporta:

- `discount_type`: `percent`, `amount`, `fixed_price`, `multibuy`
- prioridad (`priority`)
- compatibilidad (`stackable`)
- vigencia (`starts_at`, `ends_at`, `timezone`)

Asignación por alcance en `promotion_assignments`:

- `store_id`
- `product_id`
- `category`
- `brand`

## Resolución determinista

`PromotionService.resolvePromotion()`:

1. filtra promociones activas y vigentes
2. ordena por prioridad y luego por id
3. aplica reglas de stackability
4. registra conflictos en `promotion_conflicts`

La salida siempre devuelve `finalAmount` y promociones aplicadas.

