# Batch Binding por Excel - Formato de Archivo

## Encabezados Recomendados

Los siguientes encabezados son reconocidos automáticamente (case-insensitive):

| Campo | Aliases | Tipo | Obligatorio | Descripción |
|-------|---------|------|------------|------------|
| **productCode** | code, itemBarcode, barcode | String | Sí | Código del producto a vincular (barcode del artículo) |
| **priceTagCode** | eslBarcode, priceTagBarCode, etiqueta | String | Sí | Código de la etiqueta de precio a vincular |
| **storeId** | zkongStoreId, store_id | String | Sí* | ID numérico de tienda ZKONG (se puede usar por defecto si todos usan la misma) |
| **shelfNum** | shelf, posicion, location | String | No | Número de estante/posición (opcional) |
| **apMac** | ap_mac, accessPoint | String | No | MAC del Access Point para refresh (opcional) |

*storeId es obligatorio si no se proporciona como valor por defecto en la interfaz.

## Ejemplo de Archivo

```csv
productCode,priceTagCode,storeId,shelfNum,apMac
2000123456,A0A3B807F374,1588041156676,A-01,A0A3B962E350
2000123457,A0A3B807F375,1588041156676,A-02,A0A3B962E350
2000123458,A0A3B807F376,1588041156676,A-03,A0A3B962E350
200012345,A0A3B807F377,1588041156676,,
```

## Validaciones

- **productCode**: Requerido, debe coincidir con código de producto en ZKONG
- **priceTagCode**: Requerido, debe ser código válido de etiqueta disponible
- **storeId**: Requerido (como columna o valor por defecto), debe ser numérico
- Máximo de filas por importación: 500

## Comportamiento

1. El sistema valida cada fila antes de procesar
2. Solo procesa filas sin errores de validación
3. Las filas con errores se reportan sin procesar
4. Genera reporte detallado de éxitos y fallos
5. Todos los bindings se sincronizan con ZKONG en tiempo real
