# Ajuste Paso 4 - Obtencion de datos y confirmacion de envio

Este ajuste reemplaza el enfoque de "ejecutar manualmente un SELECT y luego un UPDATE" por una configuracion declarativa en `MAPPING_FILE` (`productMapping.json`) con multiples queries SQL secuenciales.

## Objetivo

- Mantener en un solo lugar la logica de obtencion (`SELECT`) y confirmacion (`UPDATE`) de la cola incremental.
- Permitir agregar varias consultas una debajo de otra, en orden, sin tocar codigo.
- Ejecutar los `UPDATE` solo despues de un envio exitoso al backend.

## Estructura propuesta en productMapping.json

```json
{
  "apiEndpoint": "/articles/import",
  "batchSize": 100,
  "syncToZkong": true,
  "sqlQueries": [
    {
      "name": "leer_cambios_pendientes",
      "type": "select",
      "query": "SELECT Accion, ItemCode, ItemName, CodeBars, PrecioConImp, PctDesc3, PctDesc6, PrecioX3, TotalX3, PrecioX6, TotalX6 FROM dbo.EtiquetasCambios WHERE Enviado = 0 ORDER BY Id",
      "runAfterSync": false,
      "timeoutSeconds": 300,
      "continueOnError": false
    },
    {
      "name": "marcar_cambios_enviados",
      "type": "update",
      "query": "UPDATE dbo.EtiquetasCambios SET Enviado = 1 WHERE Enviado = 0",
      "runAfterSync": true,
      "timeoutSeconds": 120,
      "continueOnError": false
    }
  ],
  "mappings": {
    "Codigo Articulo": ["productCode", "productSku"],
    "Descripcion": ["itemTitle"],
    "Codigo de Barras": ["barCode"],
    "Precio Unitario con Imp": ["custFeature3"],
    "Precio Unitario x3 und": ["custFeature4"],
    "Precio Unitario x6 und": ["custFeature5"],
    "Total x3 und": ["custFeature6"],
    "Total x6 und": ["custFeature7"]
  }
}
```

## Regla de ejecucion secuencial

1. Se ejecutan en orden las queries con `runAfterSync = false`.
2. La ultima query `type = "select"` se toma como dataset para mapear y enviar.
3. Se envia al backend Fast-Price/ZKong en lotes.
4. Si no hubo errores (`Failed = 0` y sin errores de lote), se ejecutan en orden las queries con `runAfterSync = true`.

## Notas tecnicas

- Si `sqlQueries` no existe, el sistema sigue usando `QUERY_FILE` (`ejecutaQuery.sql`) como hasta ahora.
- Cada step puede usar `query` (inline) o `queryFile` (archivo .sql externo).
- `continueOnError = false` corta la secuencia ante error (recomendado para integridad).
- Para evitar confirmar de mas, la query de `UPDATE` puede sofisticarse con claves de corrida o una tabla temporal de ids enviados.
