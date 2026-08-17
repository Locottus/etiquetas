# Batch Binding Masivo - Guía de Uso

## ¿Qué es Batch Binding?

Es una funcionalidad que permite vincular múltiples productos con etiquetas de precio de forma masiva desde un archivo Excel o CSV. Utiliza la API 4.1 de ZKONG (`bindItemPriceTag`) para realizar los bindings.

## Cómo usar

### 1. Preparar el archivo Excel
```
Encabezados recomendados (case-insensitive):

productCode (alias: code, itemBarcode, barcode) - REQUERIDO
priceTagCode (alias: eslBarcode, priceTagBarCode, etiqueta) - REQUERIDO  
storeId (alias: zkongStoreId, store_id) - REQUERIDO
shelfNum (alias: shelf, posicion, location) - Opcional
apMac (alias: ap_mac, accessPoint) - Opcional

Ejemplo:
┌─────────────┬──────────────┬─────────────────┬─────────┬───────────────┐
│ productCode │ priceTagCode │ storeId         │ shelfNum│ apMac         │
├─────────────┼──────────────┼─────────────────┼─────────┼───────────────┤
│ 2000123456  │ A0A3B807F374 │ 1588041156676   │ A-01    │ A0A3B962E350  │
│ 2000123457  │ A0A3B807F375 │ 1588041156676   │ A-02    │ A0A3B962E350  │
│ 2000123458  │ A0A3B807F376 │ 1588041156676   │         │               │
└─────────────┴──────────────┴─────────────────┴─────────┴───────────────┘
```

### 2. Acceder al panel de Batch Binding

En la página de **Etiquetas (Labels)**, debajo del formulario de alta/edición:

1. Expande la sección **"Batch Binding masivo por Excel"**
2. (Opcional) Especifica un **Store ID por defecto** si todas las filas usan la misma tienda
3. Carga el archivo Excel/CSV

### 3. Validar y confirmar

1. El sistema valida todas las filas automáticamente
2. Muestra vista previa con las primeras 10 filas
3. Reporta errores de validación si existen
4. Haz clic en **"Confirmar Binding Masivo"**

### 4. Ver resultados

El reporte muestra para cada fila:
- ✓ **Exitoso**: Binding completado correctamente
- ✗ **Error**: Motivo del fallo (producto no encontrado, etiqueta no disponible, etc.)

## Validaciones

### Campo `productCode`
- Obligatorio
- Debe ser código de producto válido en ZKONG
- Se envía como `itemBarCode` a ZKONG API

### Campo `priceTagCode`  
- Obligatorio
- Debe ser código de etiqueta válido y disponible
- Se envía como `priceTagCode` a ZKONG API

### Campo `storeId`
- Obligatorio (como columna O como valor por defecto)
- Debe ser numérico
- Debe corresponder a tienda válida en ZKONG

### Campo `shelfNum` (opcional)
- Se envía como `shelfNum` a ZKONG
- Información de ubicación en estante

### Campo `apMac` (opcional)
- MAC del Access Point
- Si se especifica, ZKONG usa ese AP para refresh de imagen
- La etiqueta debe estar en rango del AP

## Limitaciones

- **Máximo 500 filas por archivo** (límite de ZKONG API)
- **No hay rollback parcial** - Si procesa 10 filas y la 5ª falla, las primeras 4 quedan vinculadas
- **Requiere credenciales ZKONG activas** - Configura en Settings > ZKONG Credentials
- **Sincronización en tiempo real** - Cada binding se ejecuta inmediatamente (puede ser lento con muchas filas)

## Errores comunes

| Error | Causa | Solución |
|-------|-------|----------|
| "Store ID must be numeric" | storeId contiene caracteres | Verifica formato del storeId |
| "Product Code is required" | Fila sin productCode | Completa todas las filas o elimínalas |
| "Price Tag Code is required" | Fila sin priceTagCode | Completa todas las filas o elimínalas |
| "[100000886] esl unavailable" | Etiqueta no disponible en tienda | Verifica que la etiqueta existe y está libre |
| "Device not found" | ZKONG no encuentra el dispositivo | Verifica credenciales y tienda ZKONG |

## Ejemplo de flujo

```bash
1. Archivo: binding_julio_2026.xlsx
   - 50 filas con bindings
   
2. Cargar en interfaz UI
   
3. Sistema valida:
   - 49 filas válidas
   - 1 fila con error: falta priceTagCode en fila 35
   
4. Usuario elimina fila 35, recarga archivo
   - 50 filas válidas
   
5. Confirmar ejecución
   
6. Resultados:
   - 48 exitosos ✓
   - 2 errores ✗ (etiquetas no encontradas en ZKONG)
   
7. Revisar reporte y reintentar filas fallidas si es necesario
```

## API Técnica

### Endpoint
```
POST /api/v1/labels/batch-bind
Content-Type: application/json
Authorization: Bearer <token>

{
  "rows": [
    {
      "productCode": "2000123456",
      "priceTagCode": "A0A3B807F374",
      "storeId": "1588041156676",
      "shelfNum": "A-01",
      "apMac": "A0A3B962E350"
    }
  ],
  "defaultStoreId": "1588041156676"  // opcional
}
```

### Respuesta
```json
{
  "success": true,
  "data": {
    "validations": {
      "errors": []
    },
    "results": [
      {
        "rowIndex": 2,
        "productCode": "2000123456",
        "priceTagCode": "A0A3B807F374",
        "status": "success",
        "message": "Binding successful",
        "zkongResponse": { "code": 13006, "message": "..." }
      }
    ],
    "summary": {
      "totalRows": 1,
      "validRows": 1,
      "errorRows": 0,
      "status": "completed",
      "successCount": 1,
      "failureCount": 0,
      "message": "Binding completed: 1 successful, 0 failed"
    }
  }
}
```

## Rendimiento

- **5-10 filas**: < 30 segundos
- **50 filas**: ~3-5 minutos  
- **100 filas**: ~6-10 minutos
- **500 filas**: ~30-50 minutos

*El tiempo depende de la velocidad del servidor ZKONG*

## Contacto / Support

Para problemas con el batch binding:
1. Verifica la sección de errores en la UI
2. Revisa que credenciales ZKONG sean válidas (Settings)
3. Valida formato del archivo Excel (ver ejemplos)
4. Contacta soporte con archivo y reporte de errores
