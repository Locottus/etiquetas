# Guia tecnica: carga de imagenes en ZKONG para backend + frontend-administrator + frontend-customer

## 1) Objetivo
Habilitar la carga de imagenes (y opcionalmente audio/video) hacia ZKONG desde ambos portales, utilizando el backend como pasarela segura.

Esta guia documenta:
- Como funciona la API de ZKONG para upload de imagenes.
- Diferencias entre endpoints de ZKONG que parecen similares.
- Diseno recomendado para implementarlo en este proyecto.
- Contratos API internos propuestos para ambos frontends.
- Validaciones, seguridad, pruebas y plan de despliegue.

## 2) Fuentes revisadas
- Manual API local: [docs/ZKONG_API_3_2.txt](docs/ZKONG_API_3_2.txt)
- Backend actual:
  - [backend/src/modules/providers/provider.service.js](backend/src/modules/providers/provider.service.js)
  - [backend/src/modules/providers/provider.routes.js](backend/src/modules/providers/provider.routes.js)
  - [backend/src/middlewares/spreadsheet-upload.middleware.js](backend/src/middlewares/spreadsheet-upload.middleware.js)
  - [backend/src/app.js](backend/src/app.js)
- Frontends actuales:
  - [frontend-administrator/src/app/pages/files.page.ts](frontend-administrator/src/app/pages/files.page.ts)
  - [frontend-customer/src/app/pages/files.page.ts](frontend-customer/src/app/pages/files.page.ts)

## 3) Endpoints ZKONG relevantes para media

## 3.1 Upload de imagen para producto tipo imagen
- Endpoint ZKONG: POST /zk/item/uploadPicItem
- Content-Type: multipart/form-data
- Uso: crear/subir imagen para "picture product".
- Campos clave (segun manual):
  - Header: Authorization
  - Query: merchantId, barCode, modelColor, modelSize, picSize
  - Query opcional: itemTitle, parseAlgorithm, storeId
  - Body multipart: multipartFile
- Limite: 600 KB
- Ejemplo de error conocido: code 10038, "Image size is too large".

Referencia en manual alrededor de seccion 3.3 en [docs/ZKONG_API_3_2.txt](docs/ZKONG_API_3_2.txt).

## 3.2 Upload de imagen para producto ordinario
- Endpoint ZKONG: POST /zk/itemPic/uploadItemPic
- Content-Type: multipart/form-data
- Uso: subir informacion de imagen para productos ordinarios (no "picture product").
- Campos clave:
  - Header: Authorization
  - Query: merchantId, barcode, picNum
  - Query opcional: storeId
  - Body multipart: multipartFile
- Limite: 600 KB
- Nota importante: el manual mezcla barCode/barcode en ejemplos.

Referencia en manual alrededor de seccion 3.4 en [docs/ZKONG_API_3_2.txt](docs/ZKONG_API_3_2.txt).

## 3.3 Eliminar imagenes de producto
- Endpoint ZKONG: POST /zk/item/delItemPic
- Content-Type: application/json
- Campos clave:
  - Header: Authorization
  - Body: barcode, picIndex (lista de 1..10), storeId opcional
- Uso: borrar una o varias posiciones de imagen en producto.

Referencia en manual alrededor de seccion 3.5 en [docs/ZKONG_API_3_2.txt](docs/ZKONG_API_3_2.txt).

## 3.4 Upload de media de comerciante (imagenes/audio)
- Endpoint ZKONG: POST /lcd/content/upload
- Uso: subir media reusable de comerciante.
- Segun descripcion acepta:
  - Imagen: jpeg, bmp, gif, png, jpg
  - Audio: mp3, wma, wav
  - Tamano maximo: 10 MB
- Respuesta esperada: data como ruta relativa, por ejemplo group1/M00/.../file.png

Nota de compatibilidad: el manual indica content type application/json, pero define file como MultipartFile. En practica debe probarse como multipart/form-data (es la forma consistente para enviar archivo).

Referencia en manual alrededor de seccion 7.5 en [docs/ZKONG_API_3_2.txt](docs/ZKONG_API_3_2.txt).

## 3.5 Upload de video de comerciante
- Endpoint ZKONG: POST /lcd/content/uploadVideo
- Formatos: mp4, avi, rmvb, flv, 3gp
- Limite: 100 MB
- Respuesta: data con ruta relativa de archivo.

Referencia en manual alrededor de seccion 7.6 en [docs/ZKONG_API_3_2.txt](docs/ZKONG_API_3_2.txt).

## 4) Como encaja con el backend actual
Hoy el backend ya tiene:
- Autenticacion ZKONG y token por medio de [backend/src/modules/providers/zkong.provider.js](backend/src/modules/providers/zkong.provider.js).
- Patrones robustos de llamada HTTP a ZKONG en [backend/src/modules/providers/provider.service.js](backend/src/modules/providers/provider.service.js).
- Manejo de credenciales guardadas y override por request en [backend/src/modules/providers/provider.routes.js](backend/src/modules/providers/provider.routes.js).

Pero aun no tiene:
- Wrappers de provider para upload multipart a ZKONG.
- Endpoints propios para carga/eliminacion de media.
- UI funcional en pagina de archivos (ambos frontends muestran placeholder).

## 5) Diseno recomendado (backend)

## 5.1 Nuevos metodos en provider.service
Agregar funciones nuevas en [backend/src/modules/providers/provider.service.js]:
- uploadZkongPictureProduct(credentials, payload, file)
  - target: /zk/item/uploadPicItem
- uploadZkongOrdinaryProductImage(credentials, payload, file)
  - target: /zk/itemPic/uploadItemPic
- deleteZkongProductImages(credentials, payload)
  - target: /zk/item/delItemPic
- uploadZkongMerchantMedia(credentials, payload, file)
  - target: /lcd/content/upload
- uploadZkongMerchantVideo(credentials, payload, file)
  - target: /lcd/content/uploadVideo

Implementar helper comun:
- executeZkongMultipart(url, token, language, query, file, extraFields)

Requisitos del helper:
- Construir URL con query params.
- Crear FormData y adjuntar archivo.
- Enviar headers Authorization y Language.
- Timeouts y manejo de error homologo a executeZkongRequest.
- Normalizar errores con providerCode/providerMessage.

## 5.2 Nuevas rutas backend
Agregar en [backend/src/modules/providers/provider.routes.js] endpoints bajo /api/v1/providers/zkong/media:
- POST /zkong/media/picture-products
- POST /zkong/media/product-images
- DELETE /zkong/media/product-images
- POST /zkong/media/merchant-assets
- POST /zkong/media/merchant-videos

Sugerencia de permisos:
- frontend-administrator: mantener requireAdmin.
- frontend-customer: habilitar uso no-admin para su empresa/tienda, validando tenancy en backend.

Sugerencia de control de tenancy:
- Si usuario no admin, forzar merchant/store segun su contexto permitido (o segun store mapeada de su empresa).
- No confiar ciegamente en storeId enviado por cliente.

## 5.3 Middleware de archivos
Crear middleware dedicado, similar a [backend/src/middlewares/spreadsheet-upload.middleware.js], por ejemplo:
- [backend/src/middlewares/media-upload.middleware.js]

Con validaciones:
- Limite de tamano configurable por tipo:
  - imagen producto: 600 KB
  - merchant asset: 10 MB
  - video: 100 MB
- Lista blanca de mime types/extensiones.
- Errores codificados:
  - MEDIA_FILE_REQUIRED
  - MEDIA_FILE_TYPE_NOT_ALLOWED
  - MEDIA_FILE_TOO_LARGE

## 5.4 Contrato de respuesta interno
Estandarizar respuesta backend hacia frontend:
- success
- data:
  - providerCode
  - providerMessage
  - providerOriginalMessage
  - mediaPath (si aplica)
  - endpointUsed
  - requestSummary
- requestId

## 6) Diseno recomendado (frontend-administrator)

## 6.1 Servicio
Crear servicio nuevo:
- [frontend-administrator/src/app/core/services/zkong-media.service.ts]

Metodos:
- uploadPictureProduct(file, params)
- uploadProductImage(file, params)
- deleteProductImages(params)
- uploadMerchantAsset(file, description)
- uploadMerchantVideo(file, description)

## 6.2 UI
Extender [frontend-administrator/src/app/pages/files.page.ts] con:
- Selector de modo:
  - Producto imagen
  - Imagen producto ordinario
  - Asset comerciante (img/audio)
  - Video comerciante
- Formularios de parametros por modo.
- Validaciones client-side de tamano y extension.
- Vista de resultado con:
  - Codigo proveedor
  - Mensaje proveedor
  - Ruta media devuelta
- Boton copiar ruta para reutilizar en templates.

## 6.3 Traducciones
Agregar llaves en:
- [frontend-administrator/src/app/core/services/localization.service.ts]

## 7) Diseno recomendado (frontend-customer)

## 7.1 Servicio
Crear:
- [frontend-customer/src/app/core/services/zkong-media.service.ts]

Con el mismo contrato del frontend admin para reuso mental y de pruebas.

## 7.2 UI
Extender [frontend-customer/src/app/pages/files.page.ts] con interfaz simplificada:
- Modos permitidos segun rol/contexto.
- Menos campos tecnicos cuando no sean necesarios.
- Mensajes claros en caso de permisos/tenant restringido.

## 7.3 Regla de negocio clave
No bloquear por flag de administrador para usar frontend-customer.
El backend debe decidir operaciones permitidas por tenancy y seguridad, no por ocultar botones.

## 8) Riesgos y decisiones importantes
- Inconsistencia del manual en content-type y naming (barCode/barcode).
- Dependencia de limites estrictos de tamano (600 KB) para imagen de producto.
- Necesidad de manejar errores de proveedor sin perder detalle.
- Si se permite upload desde customer, reforzar tenancy server-side.

## 9) Plan de implementacion por fases

Fase 1 (backend base)
- Middleware de upload media.
- Wrappers multipart en provider.service.
- Endpoints media en provider.routes.
- Pruebas unitarias minimas de validacion de archivos y mapping de errores.

Fase 2 (frontend-administrator)
- Servicio zkong-media.
- Pantalla files funcional completa.
- Mensajes y localizacion.

Fase 3 (frontend-customer)
- Servicio zkong-media.
- Pantalla files funcional simplificada.
- Reglas de tenancy y UX de errores.

Fase 4 (end-to-end)
- Pruebas manuales con archivos reales:
  - Imagen <= 600 KB
  - Imagen > 600 KB
  - Tipo invalido
  - Delete de picIndex multiples
  - Asset de comerciante (imagen/audio)
  - Video cerca de limite

## 10) Checklist de pruebas de aceptacion
- Login y credenciales ZKONG validas.
- Upload imagen producto tipo picture product devuelve success.
- Upload imagen producto ordinario devuelve success.
- Delete de imagen por picIndex funciona.
- Upload merchant asset devuelve ruta relativa en data.
- Errores de tamano/tipo se muestran con mensaje util.
- En frontend-customer, usuario no admin puede usar el flujo permitido.
- Todos los endpoints respetan requestId y formato de error del backend.

## 11) Recomendacion final
Para minimizar riesgo, empezar por:
1) /zk/itemPic/uploadItemPic y /zk/item/delItemPic (caso de uso mas directo para productos actuales).
2) Luego /zk/item/uploadPicItem (picture products).
3) Finalmente /lcd/content/upload y /lcd/content/uploadVideo para media reusable en templates.
