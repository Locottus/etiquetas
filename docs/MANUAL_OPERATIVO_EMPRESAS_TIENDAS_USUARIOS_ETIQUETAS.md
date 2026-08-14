# Manual Operativo: Empresas, Tiendas, Usuarios y Etiquetas

Este manual describe como operar el sistema actual: crear empresas, tiendas, usuarios, entender sus relaciones y administrar etiquetas para sincronizacion con ZKONG.

## 1. Arquitectura Funcional

Entidades principales:

- Empresa (`empresa`): cliente o organizacion principal.
- Tienda (`tienda`): sucursal/punto de venta. Puede asociarse a una empresa.
- Usuario (`usuarios`): cuenta de acceso. Puede ser administrador global o usuario asociado a una empresa.
- Etiqueta (`etiqueta`): registro logico de etiqueta ESL y sus metadatos de sincronizacion.

Relaciones:

- Empresa 1:N Tiendas.
- Empresa 1:N Usuarios (usuarios no administradores).
- Empresa 1:N Etiquetas (por `empresaId`).
- Tienda 1:N Etiquetas (por `tiendaId`).

## 2. Requisitos Previos

- Backend activo en `http://localhost:5000`.
- Usuario con rol administrador para crear/editar empresas, tiendas, usuarios y etiquetas.
- Token JWT valido.

Login:

`POST /api/v1/auth/login`

```json
{
  "email": "herlich@gmail.com",
  "password": "password1"
}
```

El token se envía como header:

`Authorization: Bearer <token>`

## 3. Gestion de Empresas

Rutas:

- Listar: `GET /api/v1/empresas`
- Obtener por id: `GET /api/v1/empresas/:id`
- Crear: `POST /api/v1/empresas` (admin)
- Actualizar: `PATCH /api/v1/empresas/:id` (admin)

Payload de creacion recomendado:

```json
{
  "nombre": "Fast-Price.com",
  "direccion": "Zona 10, Guatemala",
  "telefono": "+502 0000-0000",
  "paginaWeb": "https://fast-price.com",
  "activo": true,
  "fechaInicio": "2026-08-14T00:00:00.000Z",
  "fechaExpiracion": null
}
```

Notas:

- `nombre`, `direccion`, `telefono` son obligatorios en creacion.
- Usar `activo=false` para suspender operacion de la empresa.

## 4. Gestion de Tiendas

Rutas:

- Listar: `GET /api/v1/stores`
- Obtener por id: `GET /api/v1/stores/:id`
- Crear: `POST /api/v1/stores` (admin)
- Actualizar: `PATCH /api/v1/stores/:id` (admin)

Payload de creacion recomendado:

```json
{
  "empresaId": "<UUID_EMPRESA>",
  "nombre": "Aldana",
  "codigo": "ALD-01",
  "direccion": "Zona 1",
  "activo": true
}
```

Notas:

- `empresaId` puede ser `null`, pero se recomienda asignarlo para trazabilidad.
- `codigo` ayuda para integraciones y carga masiva.

## 5. Gestion de Usuarios

Rutas:

- Tipos usuario: `GET /api/v1/auth/tipo-usuarios` (admin)
- Listar usuarios: `GET /api/v1/auth/users` (admin)
- Listar usuarios por empresa: `GET /api/v1/auth/users?empresaId=<UUID>` (admin)
- Crear usuario: `POST /api/v1/auth/users` (admin)
- Actualizar usuario: `PATCH /api/v1/auth/users/:id` (admin)
- Cambiar password: `PATCH /api/v1/auth/users/:id/password` (admin)

Payload de creacion recomendado:

```json
{
  "usuario": "operador@fast-price.com",
  "password": "passwordSegura123",
  "tipoUsuarioDescripcion": "operador",
  "activo": true,
  "esAdministrador": false,
  "empresaId": "<UUID_EMPRESA>"
}
```

Reglas practicas:

- Usuario administrador (`esAdministrador=true`) puede operar multiempresa.
- Usuario no administrador debe tener `empresaId` valido y empresa activa.
- Definir ventanas de vigencia (`fechaInicio`, `fechaExpiracion`) cuando aplique.

## 6. Gestion de Etiquetas

Rutas:

- Listar etiquetas: `GET /api/v1/labels`
- Listar por empresa: `GET /api/v1/labels?empresaId=<UUID>`
- Obtener por id: `GET /api/v1/labels/:id`
- Crear: `POST /api/v1/labels` (admin)
- Actualizar: `PATCH /api/v1/labels/:id` (admin)
- Importar/upsert por archivo: `POST /api/v1/labels/import` (admin)

Campos clave de etiqueta:

- `codigo`: identificador funcional de etiqueta.
- `codigoZkong`: codigo producto/codigo de referencia en ZKONG.
- `itemBarcode`: barcode/SKU de item.
- `nombre`, `descripcion`, `precio`.
- `empresaId`, `tiendaId`, `storeId`.
- `estado`: `pendiente | sincronizado | error | desvinculada`.
- `metadata`: datos extendidos de sync ZKONG.

Ejemplo de creacion:

```json
{
  "empresaId": "<UUID_EMPRESA>",
  "tiendaId": "<UUID_TIENDA>",
  "codigo": "816753723",
  "codigoZkong": "816753723",
  "nombre": "ZKONG 2.9 ESL-BWRY",
  "descripcion": "Etiqueta fisica",
  "precio": "188.75",
  "estado": "pendiente",
  "itemBarcode": "816753723",
  "storeId": "Aldana",
  "metadata": {
    "zkongStoreId": "1760015968050",
    "priceTagBarCode": "816753723",
    "unitName": 1,
    "attrCategory": "default",
    "attrName": "default",
    "custFeature1": "Fast-Price Labs",
    "custFeature2": "Aldana - Pasillo Central",
    "productSku": "816753723-A",
    "itemTitle": "ZKONG 2.9 ESL-BWRY Oferta Plus",
    "promotionText": "Oferta combo agosto"
  }
}
```

## 7. Carga Masiva de Etiquetas (Archivo)

Endpoint:

- `POST /api/v1/labels/import` (admin)

Comportamiento actual:

- La importacion hace **upsert por `codigo`**.
- Si `codigo` ya existe, actualiza campos de etiqueta y mezcla `metadata`.
- Si no existe, crea una nueva etiqueta.

Columnas soportadas en archivo (aliases):

- `codigo | code | etiqueta`
- `codigoZkong | zkongCode | productCode`
- `nombre | name | itemTitle`
- `descripcion | description | promotionText`
- `precio | price | originalPrice`
- `sku | itemBarcode | barcode | item_barcode | barCode`
- `empresa | company | empresanombre`
- `tienda | store | tiendaNombre | storeName`
- `estado | status`
- `zkongStoreId | storeIdZkong | storeId`
- `priceTagBarCode | eslBarcode | priceTagCode`
- `unitName | unit`
- `attrCategory`
- `attrName`
- `custFeature1`
- `custFeature2`

Payload del import:

```json
{
  "rows": [
    {
      "codigo": "816753723",
      "codigoZkong": "816753723",
      "nombre": "ZKONG 2.9 ESL-BWRY Oferta Plus",
      "descripcion": "Actualizacion masiva",
      "precio": "188.75",
      "sku": "816753723",
      "empresa": "Fast-Price.com",
      "tienda": "Aldana",
      "estado": "pendiente",
      "zkongStoreId": "1760015968050",
      "priceTagBarCode": "816753723",
      "unitName": 1,
      "attrCategory": "default",
      "attrName": "default",
      "custFeature1": "Fast-Price Labs",
      "custFeature2": "Aldana - Pasillo Central"
    }
  ],
  "companies": [
    { "id": "<UUID_EMPRESA>", "nombre": "Fast-Price.com" }
  ],
  "fallbackCompanyId": "<UUID_EMPRESA>"
}
```

## 8. Sincronizacion con ZKONG

Rutas provider:

- Sync individual: `POST /api/v1/providers/zkong/sync-label`
- Sync masivo backend: `POST /api/v1/providers/zkong/sync-labels-batch`
- Estado job masivo: `GET /api/v1/providers/zkong/sync-labels-batch/:jobId`
- Diagnostico: `POST /api/v1/providers/zkong/diagnostics`
- Lista stores ZKONG: `POST /api/v1/providers/zkong/stores`

Para que la sincronizacion funcione completo:

- `metadata.zkongStoreId` numerico valido.
- `itemBarcode` y/o `codigo` consistente.
- Para bind/refresh fisico:
  - `metadata.priceTagBarCode` o equivalente.

Notas de operacion:

- `batchImport code=17002` se considera exito.
- `refresh code=10000` se considera exito.
- Warning de bind existente puede aparecer cuando la etiqueta ya estaba vinculada.

## 9. Flujo Recomendado de Implementacion

1. Crear Empresa.
2. Crear Tienda asociada a Empresa.
3. Crear usuarios:
   - Admin global.
   - Operadores asociados por `empresaId`.
4. Crear/importar etiquetas con `codigo`, `itemBarcode`, `codigoZkong`, `zkongStoreId` y metadata relevante.
5. Ejecutar diagnostico ZKONG por etiqueta.
6. Sincronizar individual o masivo segun volumen.

## 10. Checklist de Operacion

Antes de sincronizar:

- Empresa activa.
- Tienda activa y asociada.
- Usuario con permisos.
- Etiqueta con `codigo` e identificadores coherentes.
- `metadata.zkongStoreId` correcto.
- Credenciales provider ZKONG configuradas.

Despues de sincronizar:

- Validar `batchImport` y `refresh`.
- Revisar warnings de bind.
- Confirmar cambio en etiqueta fisica.

## 11. Manejo de Errores Comunes

- `VALIDATION_ERROR`: revisar tipos/formatos de payload.
- `AUTH_INVALID_CREDENTIALS`: usuario o password incorrecto.
- `PROVIDER_SYNC_FAILED`: rechazo de ZKONG por payload o contexto tenant/store.
- `PROVIDER_TIMEOUT`: timeout de operacion con provider.
- `PROVIDER_QUEUE_FULL`: demasiadas solicitudes simultaneas.
- `BULK_JOB_NOT_FOUND`: job expirado del cache en memoria.

---

Documento generado para el estado actual del backend en `C:\angular\etiquetas` (2026-08-14).
