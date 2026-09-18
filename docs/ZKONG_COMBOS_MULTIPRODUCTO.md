# Combos multiproducto en etiquetas ZKONG

Fecha de validacion: 2026-09-18

## Objetivo

Mostrar varios productos existentes en una misma etiqueta electronica mediante un template ZKONG multiproducto.

En ZKONG esto no crea un producto combo nuevo. La composicion se realiza vinculando una ESL fisica y un template `sceneNumber = 4` con una lista ordenada de productos.

## Contrato oficial usado

La API ZKONG 3.2 define `POST /zk/bind/bindMulti` para multiple product template binding. El request requiere:

```json
{
  "storeId": 1584608946868,
  "templateId": 1523,
  "priceTagCode": "100005939",
  "shelfNum": "",
  "itemOrders": [
    { "itemCode": "000", "order": 1 },
    { "itemCode": "022241", "order": 2 }
  ]
}
```

Reglas aplicadas:

- El template debe ser `sceneNumber = 4`.
- `itemOrders` contiene entre 1 y 10 productos.
- `itemCode` corresponde al `productCode` publicado en ZKONG.
- `order` empieza en 1 y determina el orden del producto dentro del template.
- `priceTagCode` es el barcode de la ESL fisica, no el codigo del producto.
- `templateId` siempre se envia expresamente.
- Si el template informa `itemNum`, la seleccion no puede superar esa capacidad.
- Los codigos se normalizan y deduplican conservando el primer orden elegido.
- Todos los productos deben existir y estar activos en la misma empresa de la etiqueta.

## Referencias

- [ZKONG API 3.2, seccion 4.5](ZKONG_API_3_2.txt): contrato `bindMulti`, `itemOrders`, `priceTagCode`, `storeId` y `templateId`.
- [ZKONG API 3.2, listado de templates](ZKONG_API_3_2.txt): `sceneNumber = 4` identifica templates multiproducto y `itemNum` informa su capacidad.
- [ZKONG System Manual](../ZKONG%20System%20Manual.txt): distingue templates single-product y multi-product e indica que los productos relacionados se vinculan en el orden correspondiente.
- [Sitio oficial ZKONG](https://www.zkong.com/): presenta ZKONG Cloud Platform y las ESL como parte de su plataforma de gestion de informacion de productos.
- [Bluetooth SIG Electronic Shelf Label Profile 1.0](https://www.bluetooth.com/specifications/specs/electronic-shelf-label-profile-1-0/): referencia de industria para control y actualizacion de ESL mediante un cliente GATT. No sustituye el contrato cloud propietario de ZKONG.

La web publica de ZKONG no documenta los parametros de `bindMulti`; por eso el contrato tecnico se toma del documento oficial API 3.2 entregado con el proyecto y no de ejemplos comerciales de terceros.

## Implementacion en frontend-customer

La pagina Products incorpora el bloque configurable `multiProductCombo`:

1. Seleccionar tienda.
2. Sincronizar templates multiproducto.
3. Seleccionar un template scene 4.
4. Seleccionar una ESL de la tienda que tenga `priceTagBarCode`.
5. Elegir productos existentes del catalogo.
6. Ordenarlos con subir/bajar.
7. Aplicar el combo.

El boton `Preparar ejemplo` selecciona automaticamente la primera tienda disponible, el primer template scene 4, la primera ESL con barcode y hasta dos productos existentes. El usuario debe revisar el orden antes de ejecutar el bind.

Todos los textos se incluyeron en ingles, espanol, frances y portugues dentro del modulo `products`, por lo que admiten los overrides por empresa existentes. La visibilidad completa del bloque se controla desde `campo_visibilidad_personalizada` con:

```text
componente = products
campo = multiProductCombo
visible = true|false
```

## Seguridad

- Customer puede listar y sincronizar templates, consultar historial y ejecutar bind solo sobre su empresa del JWT.
- Un intento de usar otra empresa responde `403 AUTH_FORBIDDEN`.
- Antes del bind, el backend obtiene la etiqueta y valida ownership.
- Las credenciales ZKONG se resuelven en backend y no se envian desde el nuevo servicio customer.
- Los productos del request se verifican contra el catalogo activo de la empresa.

## Validacion realizada

Con PostgreSQL AWS configurado en `backend/.env` se comprobo:

- Base de datos: disponible.
- Empresa Damas: 16,600 productos activos.
- Productos usados por el test de ejemplo: `000` y `022241`.
- Listado customer de templates de su empresa: HTTP 200.
- Intento customer sobre otra empresa: HTTP 403 `AUTH_FORBIDDEN`.
- Sincronizacion ZKONG de scene 4: HTTP 200.
- Templates scene 4 disponibles para la tienda Damas: 0.
- ESL locales con `priceTagBarCode` en esa tienda: 0.

Por tanto, el flujo de seleccion y contrato esta probado, pero no se ejecuto un bind fisico en la cuenta real. Para completar esa prueba se debe crear o importar en ZKONG un template multiproducto compatible con el modelo/tamano de la ESL y sincronizar al menos una etiqueta fisica con barcode.