# Requerimiento y plan de implementacion V2 multi-proveedor ESL

Fecha: 2026-09-18  
Estado: Propuesta V2 para aprobacion  
Alcance: `backend`, `frontend-administrator`, `frontend-customer`, `DamaProductD` y base de datos
Base de datos V2: `fast-price` (greenfield, esquema nuevo)

## 1. Resumen ejecutivo

La plataforma debe permitir que un administrador asigne a cada empresa cliente un proveedor de etiquetas electronicas (ESL) y configure una conexion propia para ese cliente. Desde ese momento, el backend debe resolver el proveedor por el contexto autenticado de la empresa y ejecutar las operaciones mediante un adaptador neutral. `frontend-customer` no debe conocer credenciales ni rutas especificas del fabricante; solo debe consumir capacidades y operaciones neutrales expuestas por el backend.

La primera entrega mantendra una sola conexion ESL activa por empresa. El modelo admitira varias conexiones historicas y quedara preparado para una futura asignacion por tienda, sin habilitar flotas mixtas dentro de una empresa en esta fase.

ZKONG sera el primer adaptador y conservara el comportamiento actual durante la migracion. Agregar el siguiente proveedor debe requerir implementar y probar un adaptador, registrar su esquema de configuracion y declarar sus capacidades, sin modificar los modulos de productos, etiquetas ni los portales.

La V2 se implementara sobre una base de datos nueva llamada `fast-price`, con tablas neutrales y nomenclatura consistente de industria. No se arrastrara la estructura legacy `zkong*` al nuevo esquema.

La V2 se considera una evolucion mayor del producto: nuevo plano de datos, nuevo contrato neutral, nuevo modelo de capacidades y mejoras de seguridad/operacion obligatorias sobre V1.

## 1.1 Decision estrategica: V2 completa vs evolucion incremental

Se evaluaron dos caminos para `backend`, `frontend-administrator`, `frontend-customer` y `DamaProductD`:

| Opcion | Ventajas | Riesgos/costo | Veredicto |
|---|---|---|---|
| V2 paralela completa (nuevas apps y nueva BD desde cero) | Diseno limpio, libertad total de refactor | Doble mantenimiento, migracion de datos compleja, alto riesgo de regresion funcional, mas tiempo hasta valor | No recomendada para aplicaciones |
| Evolucion incremental con nucleo V2 interno (strangler pattern) | Menor riesgo, continuidad operativa, reutiliza pruebas y flujos actuales, permite optimizar por capas | Requiere disciplina de compatibilidad temporal y limpieza progresiva | Opcion recomendada |

Decision: no conviene crear una V2 paralela de aplicaciones completas. La mejor opcion es construir una V2 de arquitectura dentro de los proyectos actuales (nucleo de proveedores, modelo neutral, rutas neutrales, capacidades y seguridad), usando una base de datos nueva `fast-price` como plano de datos V2.

Justificacion para el estado actual (un solo proveedor activo):

- No hay retorno inmediato en duplicar cuatro aplicaciones si aun no existe segundo proveedor en produccion.
- La prioridad de industria ESL es aislamiento por tenant, contratos estables, idempotencia, observabilidad y onboarding rapido de nuevos adaptadores.
- El camino incremental permite llegar antes a un sistema funcional y auditable, con menor riesgo para operaciones actuales.

Resultado esperado de esta decision:

- `Version funcional mejorada` en una sola linea de producto.
- Base de datos neutral nueva (`fast-price`) preparada para multi-proveedor real.
- Alta de nuevo proveedor por adaptador + schema + capacidades, sin reescribir dominio ni portales.

## 1.2 Convenciones de nombres para tablas V2

Para V2 se usara `snake_case`, plural y prefijo `esl_` para tablas de integracion de proveedor. Los nombres deben ser neutrales, legibles y sin marca comercial.

Convencion objetivo:

- Tablas de dominio: `companies`, `stores`, `products`, `labels`, `departments`, `users`.
- Tablas de integracion ESL: `esl_providers`, `esl_connections`, `esl_store_mappings`, `esl_resource_mappings`, `esl_operation_logs`, `esl_connection_audit_logs`.
- Campos de identificadores externos: `external_id`, `external_store_id`, `external_parent_id`.
- Campos de trazabilidad: `created_at`, `updated_at`, `created_by`, `updated_by`.

## 1.3 Definicion de V2 respecto a V1

Para este proyecto, V2 significa una plataforma funcionalmente nueva y mejorada, no solo un renombre de endpoints.

Principios de V2:

- Neutralidad real por proveedor: ninguna capa de dominio depende de nombres o reglas propietarias.
- Multi-tenant estricto: resolucion por empresa autenticada y aislamiento fuerte de datos/operaciones.
- Seguridad by design: secretos fuera del frontend y sin exposicion en logs o respuestas.
- Capabilities-first UX: las pantallas muestran solo funciones soportadas por la conexion activa.
- Operacion enterprise: idempotencia, auditoria, observabilidad y recuperacion ante fallos.
- Onboarding repetible: agregar un proveedor nuevo no implica rediseñar el dominio.

## 1.4 Estructura fisica obligatoria en el repositorio

La V2 se desarrollara en una carpeta nueva en la raiz del repositorio: `V2/`.

Estructura base obligatoria:

- `V2/apps/backend-v2`
- `V2/apps/frontend-administrator-v2`
- `V2/apps/frontend-customer-v2`
- `V2/apps/dama-productd-v2`
- `V2/packages/shared-contracts`
- `V2/packages/provider-sdk`
- `V2/packages/shared-ui`
- `V2/infrastructure/db`
- `V2/infrastructure/observability`
- `V2/infrastructure/security`
- `V2/scripts`
- `V2/docs`

Regla de organizacion:

- Los desarrollos de V2 no se mezclan con el codigo V1.
- Las integraciones de proveedores nuevos se agregan en el flujo V2.
- Las decisiones de arquitectura, onboarding y runbooks se documentan en `V2/docs`.

## 2. Problema actual

El codigo actual funciona como una integracion directa con ZKONG, no como una plataforma multi-proveedor:

- `provider_setting` almacena configuracion global por nombre y no contiene `empresa_id` ni una conexion de proveedor.
- `Empresa`, `Tienda`, `Articulo`, templates y access points contienen nombres e identificadores `zkong*`.
- `provider.service.js` mezcla autenticacion, transporte HTTP, normalizacion, reglas de negocio, errores y operaciones ZKONG.
- Las rutas publicas incluyen `/providers/zkong`, `/labels/zkong` y `/articles/zkong`.
- Los dos frontends tienen tipos, servicios, metodos y banderas `Zkong` o `syncToZkong`.
- `frontend-customer` persiste cuenta y contrasena del proveedor en `localStorage` bajo `esl.customer.zkong.credentials` y las adjunta a peticiones. Esto debe eliminarse.
- IDs de tienda se asumen numericos y los IDs de template se asumen enteros, restricciones que no son portables.
- Capacidades como templates, media o access points se muestran como si todos los proveedores las soportaran.

Consecuencia: seleccionar otro proveedor para una empresa no cambia el flujo real; se necesitarian cambios repetidos en dominio, rutas, UI y persistencia para cada fabricante.

## 3. Objetivo

Implementar una arquitectura multi-proveedor donde:

1. `frontend-administrator` permita seleccionar una empresa, asignar un proveedor ESL, configurar su conexion, probarla, activarla, desactivarla y consultar su salud.
2. El backend determine la conexion activa a partir de `empresaId`, nunca a partir de un valor enviado libremente por `frontend-customer`.
3. Las operaciones de tiendas, productos, etiquetas, bind/unbind, templates, access points, media y estado pasen por un contrato comun de proveedor.
4. Cada adaptador transforme entre el modelo canonico de la plataforma y el contrato propietario.
5. `frontend-customer` reciba el proveedor efectivo, su estado y sus capacidades sin recibir secretos.
6. ZKONG migre al nuevo contrato sin interrupcion funcional y las rutas legacy tengan una ventana de compatibilidad medible.
7. Incorporar un proveedor nuevo no obligue a agregar columnas con su marca ni condicionales por fabricante en los modulos de negocio.
8. Mejorar confiabilidad, seguridad, trazabilidad y rendimiento respecto a V1 con criterios medibles de aceptacion operativa.

## 4. Alcance funcional

### 4.1 Administracion de proveedores

El administrador podra:

- Consultar el catalogo de proveedores disponibles.
- Ver las capacidades declaradas y la version del adaptador.
- Crear o editar una conexion para una empresa.
- Completar un formulario dinamico segun el esquema del proveedor.
- Guardar secretos sin que el API vuelva a retornarlos.
- Probar la conexion antes de activarla.
- Activar una conexion valida como proveedor principal de la empresa.
- Desactivar o rotar credenciales.
- Ver ultima prueba, ultima sincronizacion, latencia y error sanitizado.
- Ejecutar una evaluacion previa al cambio de proveedor con conteos de tiendas, etiquetas, productos, bindings y recursos sin correspondencia.
- Consultar auditoria de altas, cambios, pruebas, activaciones y operaciones remotas.

### 4.2 Comportamiento del backend

Para toda operacion ESL el backend debera:

1. Obtener `empresaId` del JWT o validar acceso administrativo al `empresaId` solicitado.
2. Resolver la unica conexion activa de la empresa.
3. Validar que la capacidad solicitada este soportada.
4. Cargar configuracion no sensible y resolver secretos solo en servidor.
5. Invocar el adaptador registrado.
6. Normalizar respuesta, errores, IDs externos y estado de sincronizacion.
7. Registrar correlacion, duracion, resultado e identificador de operacion.
8. Impedir cualquier acceso cruzado entre empresas.

La parametrizacion de destino no la define el frontend en cada llamada. El backend decide automaticamente el proveedor destino usando `empresaId` autenticada + conexion activa + capacidades vigentes.

Si no existe una conexion activa, el backend respondera un error neutral `PROVIDER_NOT_CONFIGURED`. Si la capacidad no existe, respondera `PROVIDER_CAPABILITY_NOT_SUPPORTED`; la UI no debe intentar la operacion en condiciones normales.

### 4.3 Comportamiento de frontend-customer

El portal cliente debera:

- Consultar `GET /api/v1/provider-context` al iniciar sesion y al cambiar de empresa.
- Usar nombres neutrales: proveedor, tienda externa, sincronizar, publicar, vincular y desvincular.
- Mostrar u ocultar controles segun capacidades devueltas por el backend.
- Consumir exclusivamente rutas neutrales.
- No solicitar, almacenar, mostrar ni transmitir credenciales del fabricante.
- Mostrar estados neutrales y un `correlationId` util para soporte.
- Mantener el flujo funcional cuando una capacidad opcional no este disponible.

### 4.4 Alcance funcional de CRM ESL

La V2 se comportara como un CRM especializado en operaciones ESL por empresa:

- Gestion de ciclo de vida de conexion por cliente (alta, prueba, activacion, rotacion, baja).
- Historial operativo por cliente, proveedor, tienda y recurso.
- Estado de salud de integraciones y trazabilidad por `correlationId`.
- Vista de mapeos entre recursos internos y externos por conexion.
- Bandeja de incidencias de sincronizacion con clasificacion de errores normalizados.
- Panel de capacidades efectivas para cada empresa y proveedor.
- Evidencia auditable de quien cambio, cuando cambio y que impacto tiene.

## 5. Reglas de negocio

1. Una empresa tendra como maximo una conexion ESL activa en la fase inicial.
2. Una conexion pertenece exactamente a una empresa y a un proveedor.
3. Una conexion solo puede activarse despues de una prueba exitosa no anterior al periodo configurable, inicialmente 24 horas.
4. Activar una conexion desactiva la anterior en la misma transaccion, pero no elimina configuracion, mapeos ni auditoria.
5. Cambiar de proveedor no migra ni desvincula dispositivos automaticamente.
6. El cambio exige evaluacion previa y confirmacion explicita si existen etiquetas vinculadas, operaciones pendientes o recursos sin mapeo.
7. Los identificadores remotos son texto opaco. No se asumira que son numericos, UUID ni globalmente unicos.
8. La unicidad de un identificador remoto se evaluara dentro de `provider_connection + resource_type`.
9. Los productos conservaran un identificador canonico interno. Cuando exista GTIN, se almacenara por separado del SKU o codigo propietario.
10. Las operaciones mutables aceptaran `Idempotency-Key` o generaran una clave interna persistida para evitar duplicados por reintentos.
11. Los errores propietarios solo se guardaran en auditoria sanitizada; el contrato publico usara codigos neutrales.
12. Las funciones no soportadas no se simularan. Se declararan ausentes en la matriz de capacidades.

## 5.1 Mejoras obligatorias de V2 sobre V1

### Backend y arquitectura

- Separar por capas: dominio, aplicacion, adaptadores, infraestructura y transporte HTTP.
- Contratos tipados para comandos y resultados de proveedor con validacion estricta en entrada/salida.
- Desacoplar trabajos masivos de memoria local hacia cola persistente con reintentos controlados.
- Idempotencia obligatoria en operaciones mutables (publish, bind, unbind, refresh, media).
- Estandarizar errores en `application/problem+json` con codigos neutrales.

### Seguridad y cumplimiento

- Cifrado de secretos con versionado y rotacion; nunca retornar secretos en APIs.
- Politica de minimo privilegio para usuarios admin/customer y para credenciales de proveedor.
- Allowlist de destinos externos y controles anti-SSRF para endpoints configurables.
- Auditoria forense de cambios de conexion con before/after redactado y actor identificado.

### Datos y consistencia

- IDs externos tratados como opacos en todo el dominio y almacenamiento.
- Mapeos de recursos por conexion para evitar colisiones entre proveedores o tenants.
- Reconciliacion por diferencias con estados canonicos (`synced`, `pending`, `error`, `detached`).
- Estrategia de archivado para logs operativos de alto volumen.

### Frontend administrator

- Contexto de empresa unico y coherente entre modulos, con cancelacion de respuestas obsoletas.
- Pantalla de conexion por empresa basada en schema dinamico (sin condicionales por marca).
- Preflight obligatorio antes de activar/cambiar proveedor.
- Vistas operativas gobernadas por capacidades efectivas de la conexion.

### Frontend customer

- Eliminacion total de captura/almacenamiento/envio de credenciales de proveedor.
- Contexto de proveedor de solo lectura con estados y capacidades.
- Degradacion funcional segura cuando una capacidad no esta disponible.

### DamaProductD

- Payload neutral (`publishToProvider`) sin campos ni inferencias propietarias.
- Separar resultado de importacion local del resultado de publicacion remota.
- Mensajeria y logs neutrales orientados a soporte operativo.

## 6. Modelo de datos propuesto (V2 en fast-price)

La V2 usara un esquema nuevo en `fast-price` con nombres neutrales. No se crean columnas `zkong*` en V2. El legado se tratara como fuente temporal de migracion o carga inicial, no como dependencia estructural.

### 6.1 `esl_providers`

Catalogo desplegado con la aplicacion:

| Campo | Tipo | Proposito |
|---|---|---|
| `id` | UUID | Identificador interno |
| `code` | varchar unico | Clave estable, por ejemplo `zkong` |
| `display_name` | varchar | Nombre administrativo |
| `adapter_key` | varchar | Adaptador registrado en backend |
| `adapter_version` | varchar | Version contractual |
| `config_schema` | jsonb | JSON Schema de campos no sensibles y secretos |
| `capabilities` | jsonb | Capacidades y limites predeterminados |
| `active` | boolean | Disponible para nuevas conexiones |

El catalogo no contendra credenciales ni URLs particulares de clientes.

### 6.2 `esl_connections`

Configuracion por empresa:

| Campo | Tipo | Proposito |
|---|---|---|
| `id` | UUID | Identificador de conexion |
| `empresa_id` | UUID FK | Cliente propietario |
| `provider_id` | UUID FK | Proveedor seleccionado |
| `name` | varchar | Nombre operativo |
| `status` | varchar | `draft`, `testing`, `active`, `error`, `inactive` |
| `config` | jsonb | Endpoint, region, idioma y opciones no sensibles |
| `secret_ref` | varchar nullable | Referencia al gestor de secretos |
| `secret_ciphertext` | text nullable | Compatibilidad cifrada si no hay secret manager |
| `secret_version` | integer | Version para rotacion e invalidacion de cache |
| `capability_overrides` | jsonb | Limites detectados para la cuenta |
| `last_test_at` | timestamptz | Ultima prueba |
| `last_test_status` | varchar | Resultado normalizado |
| `last_error_code` | varchar nullable | Error neutral |
| `last_sync_at` | timestamptz nullable | Ultima sincronizacion exitosa |
| auditoria | timestamps/usuario | Creacion y actualizacion |

Indice parcial unico: una sola fila con `status = 'active'` por `empresa_id`.

### 6.3 `esl_store_mappings`

Relacion explicita entre tienda local y tienda remota:

| Campo | Tipo | Proposito |
|---|---|---|
| `id` | UUID | Identificador |
| `connection_id` | UUID FK | Conexion propietaria |
| `tienda_id` | UUID FK | Tienda local |
| `external_id` | varchar | ID remoto opaco |
| `external_parent_id` | varchar nullable | Merchant, agency o jerarquia equivalente |
| `status` | varchar | Estado normalizado |
| `metadata` | jsonb | Datos especificos no secretos |
| `last_sync_at` | timestamptz nullable | Ultima reconciliacion |

Unico por `(connection_id, tienda_id)` y por `(connection_id, external_id)`.

### 6.4 `esl_resource_mappings`

Correspondencia para recursos cuyo ID depende del fabricante:

| Campo | Tipo | Proposito |
|---|---|---|
| `connection_id` | UUID FK | Conexion |
| `resource_type` | varchar | `product`, `label`, `template`, `access_point`, `media` |
| `local_id` | UUID | ID canonico local |
| `external_id` | varchar | ID remoto opaco |
| `external_store_id` | varchar nullable | Alcance remoto |
| `metadata` | jsonb | Atributos propietarios |
| `last_seen_at` | timestamptz nullable | Reconciliacion |

Unico por `(connection_id, resource_type, local_id)` y por `(connection_id, resource_type, external_id, external_store_id)`.

La integridad del `local_id` polimorfico se validara en servicio. Si el segundo adaptador demuestra que esta tabla dificulta consultas o integridad, se separara por tipo.

### 6.5 `esl_operation_logs`

Bitacora tecnica y de idempotencia:

- `id`, `connection_id`, `empresa_id`, `operation_type`, `resource_type`, `local_id`.
- `idempotency_key`, `correlation_id`, `status`, `attempt`, `duration_ms`.
- `provider_code`, `normalized_code`, mensaje sanitizado y payload redactado.
- `started_at`, `completed_at`, `next_retry_at`.

No se guardaran contrasenas, API keys, tokens ni payloads sin redaccion.

### 6.6 `esl_connection_audit_logs`

Bitacora de gobierno y cambios de configuracion:

- `id`, `connection_id`, `empresa_id`, `event_type`, `actor_user_id`, `actor_role`.
- `before_snapshot`, `after_snapshot` (siempre redactados en secretos).
- `ip_address`, `user_agent`, `correlation_id`.
- `created_at`.

Eventos minimos: `connection_created`, `connection_updated`, `connection_tested`, `connection_activated`, `connection_deactivated`, `secret_rotated`.

## 7. Contrato del adaptador

El backend registrara adaptadores por `adapter_key`. El dominio no importara modulos con marcas de proveedor.

```javascript
{
  key: 'zkong',
  version: '1.0.0',
  getCapabilities(),
  validateConfiguration(config, secrets),
  testConnection(context),
  listStores(context, query),
  upsertStore(context, store),
  deactivateStore(context, externalStoreId),
  listProducts(context, query),
  publishProducts(context, products, options),
  deleteProducts(context, products, options),
  listLabels(context, query),
  bindLabels(context, bindings, options),
  unbindLabels(context, bindings, options),
  refreshLabels(context, labels, options),
  listTemplates(context, query),
  bindTemplates(context, bindings, options),
  listAccessPoints(context, query),
  uploadMedia(context, media, options),
  deleteMedia(context, media, options),
  normalizeError(error)
}
```

Solo `getCapabilities`, `validateConfiguration`, `testConnection` y `normalizeError` seran obligatorios. El registro rechazara un adaptador que declare una capacidad sin implementar su metodo.

### 7.1 Capacidades normalizadas

```json
{
  "stores": { "read": true, "write": true, "delete": true },
  "products": { "read": true, "publish": true, "delete": true, "maxBatch": 500 },
  "labels": { "read": true, "bind": true, "unbind": true, "refresh": true, "maxBatch": 50 },
  "templates": { "read": true, "bind": true },
  "accessPoints": { "read": true, "assign": true },
  "media": { "upload": true, "delete": true },
  "webhooks": false,
  "operationStatus": false
}
```

Los limites efectivos seran la interseccion de capacidades del adaptador, configuracion de la cuenta y limites internos de seguridad.

### 7.2 Resultado normalizado

```json
{
  "success": true,
  "operationId": "uuid",
  "correlationId": "uuid",
  "status": "succeeded",
  "processed": 10,
  "succeeded": 9,
  "failed": 1,
  "items": [],
  "provider": { "code": "zkong", "requestId": "opaque" }
}
```

La respuesta publica no incluira payload crudo salvo en un endpoint diagnostico restringido a administradores y con redaccion.

### 7.3 Onboarding de un proveedor nuevo usando su manual API

Objetivo: que un manual API de proveedor ESL sea suficiente para crear los endpoints pertinentes sin tocar modulos de dominio.

Checklist minimo por proveedor:

1. Definir `provider profile` con `code`, autenticacion, rate limits, errores y version de API.
2. Mapear endpoints del manual a capacidades canonicas (`stores`, `products`, `labels`, `templates`, `accessPoints`, `media`).
3. Implementar adaptador en `providers/adapters/<provider-code>` con el contrato comun.
4. Declarar `config_schema` (campos, secretos, validaciones) y `capabilities` en `esl_providers`.
5. Registrar normalizacion de errores propietarios hacia codigos neutrales.
6. Agregar pruebas contractuales y fixtures sanitizados del proveedor.
7. Habilitar feature flag por empresa para activacion gradual.

Regla de oro: no se crean rutas de dominio por marca (`/xxx/<proveedor>`). Los endpoints externos del manual se encapsulan dentro del adaptador; las rutas publicas siguen siendo neutrales.

Entregables tecnicos por proveedor nuevo:

- `adapter` + `mapper` de requests/responses.
- `schema` de configuracion y secretos.
- `error map` neutral.
- `contract tests` + `integration tests`.
- `runbook` operativo (auth, cuotas, retries, fallas conocidas).

## 8. API neutral propuesta

### 8.1 Administracion

- `GET /api/v1/esl-providers`
- `GET /api/v1/esl-providers/:code/schema`
- `GET /api/v1/companies/:empresaId/provider-connections`
- `POST /api/v1/companies/:empresaId/provider-connections`
- `PATCH /api/v1/companies/:empresaId/provider-connections/:connectionId`
- `POST /api/v1/companies/:empresaId/provider-connections/:connectionId/test`
- `POST /api/v1/companies/:empresaId/provider-connections/:connectionId/preflight`
- `POST /api/v1/companies/:empresaId/provider-connections/:connectionId/activate`
- `POST /api/v1/companies/:empresaId/provider-connections/:connectionId/deactivate`
- `POST /api/v1/companies/:empresaId/provider-connections/:connectionId/rotate-secret`
- `GET /api/v1/companies/:empresaId/provider-operations`

### 8.2 Operacion compartida

- `GET /api/v1/provider-context`
- `GET /api/v1/provider/stores`
- `POST /api/v1/provider/stores/sync-local`
- `GET /api/v1/provider/products/live`
- `POST /api/v1/provider/products/sync-local`
- `POST /api/v1/provider/products/publish`
- `GET /api/v1/provider/labels/live`
- `POST /api/v1/provider/labels/sync-local`
- `POST /api/v1/provider/labels/bind`
- `POST /api/v1/provider/labels/unbind`
- `POST /api/v1/provider/labels/refresh`
- Rutas equivalentes para templates, access points y media, condicionadas por capacidades.

Las rutas existentes continuaran temporalmente como fachadas hacia el nuevo dispatcher y devolveran encabezados `Deprecation` y `Sunset` cuando todos los consumidores internos hayan migrado.

### 8.2.1 Regla de resolucion de proveedor por empresa

Para cualquier ruta neutral bajo `/api/v1/provider/*`, el backend ejecuta este flujo:

1. Resolver `empresaId` desde JWT o validar alcance administrativo.
2. Cargar `esl_connections` activa de la empresa.
3. Validar capacidad requerida para la operacion.
4. Obtener `adapter_key` desde `esl_providers` y resolver adaptador en `ProviderRegistry`.
5. Construir contexto seguro (config no sensible + secretos en servidor + mapeos).
6. Ejecutar operacion y normalizar respuesta/error.

Si no hay conexion activa: `PROVIDER_NOT_CONFIGURED`.
Si no existe capacidad: `PROVIDER_CAPABILITY_NOT_SUPPORTED`.
Si la conexion es invalida: `PROVIDER_CONNECTION_INVALID`.

### 8.3 Contexto retornado al portal cliente

```json
{
  "empresaId": "uuid",
  "provider": {
    "code": "zkong",
    "displayName": "ZKONG",
    "connectionStatus": "active",
    "lastSuccessfulSyncAt": "2026-09-18T12:00:00Z"
  },
  "capabilities": {},
  "stores": [
    { "id": "local-uuid", "name": "Tienda central", "mapped": true, "externalDisplayId": "12345" }
  ]
}
```

No se retornaran `baseUrl`, cuenta, contrasena, API key, client secret, access token ni referencias internas al vault.

### 8.4 Errores

Adoptar gradualmente `application/problem+json` de RFC 9457:

```json
{
  "type": "https://api.fast-price.com/problems/provider-not-configured",
  "title": "ESL provider is not configured",
  "status": 409,
  "detail": "The company has no active ESL provider connection.",
  "instance": "/provider/labels/sync-local",
  "code": "PROVIDER_NOT_CONFIGURED",
  "correlationId": "uuid",
  "retryable": false
}
```

Codigos iniciales: `PROVIDER_NOT_CONFIGURED`, `PROVIDER_CONNECTION_INVALID`, `PROVIDER_UNAVAILABLE`, `PROVIDER_RATE_LIMITED`, `PROVIDER_TIMEOUT`, `PROVIDER_CAPABILITY_NOT_SUPPORTED`, `PROVIDER_MAPPING_MISSING`, `PROVIDER_AUTH_FAILED` y `PROVIDER_OPERATION_REJECTED`.

## 9. Diseno de frontend-administrator

### 9.1 Ubicacion

Crear una vista `Proveedores ESL` dentro del detalle de empresa. La configuracion deja de ser global en la pagina actual de Settings.

### 9.2 Flujo

1. Seleccionar empresa.
2. Mostrar conexion activa y salud.
3. Elegir proveedor desde el catalogo.
4. Renderizar formulario desde `config_schema`, usando controles apropiados por tipo y marcando secretos.
5. Guardar como `draft`.
6. Probar conexion y mostrar resultado sanitizado.
7. Sincronizar o mapear tiendas remotas.
8. Ejecutar preflight.
9. Activar con confirmacion del impacto.
10. Mostrar capacidades disponibles y auditoria.

La UI no debe contener `if provider === 'zkong'` para construir formularios. Los campos, etiquetas, obligatoriedad y ayudas provienen del esquema; los flujos operativos se gobiernan por capacidades.

### 9.3 Navegacion multiempresa en frontend-administrator

El ajuste es obligatorio porque el administrador puede cambiar de empresa mientras permanece autenticado. Actualmente Labels, Products, Templates y Access Points mantienen selectores locales independientes; varias cargas asincronicas escriben sus resultados sin comprobar que la empresa siga seleccionada. Ademas, existen stores remotos y credenciales cargados globalmente.

Se implementaran las siguientes reglas:

1. Crear un `AdminCompanyContextService` como fuente unica del `selectedCompanyId` para modulos operativos. El contexto podra reflejarse en el query param `empresaId` para navegacion, recarga y enlaces profundos.
2. Mantener la ultima seleccion durante la sesion administrativa, pero validar que la empresa siga visible para el usuario antes de restaurarla. El valor guardado nunca concede acceso.
3. Toda consulta de labels, productos, tiendas, templates, access points, media, operaciones y contexto de proveedor incluira el `empresaId` seleccionado o una ruta administrativa bajo `/companies/:empresaId`.
4. El backend revalidara en cada request que el usuario es administrador y que el recurso, tienda, conexion y operacion pertenecen a la empresa indicada. El frontend no es una frontera de seguridad.
5. Cambiar de empresa cancelara las peticiones anteriores mediante `switchMap`/cancelacion HTTP o incrementara un identificador de generacion. Una respuesta solo podra actualizar signals si su empresa y generacion coinciden con el contexto vigente.
6. Los flags `loading`, `saving`, `syncing` y el polling de jobs se asociaran a `empresaId + operationId`; un job iniciado para A no seguira actualizando la vista al navegar a B.
7. Antes de cargar la nueva empresa se limpiaran labels, productos, stores, templates, AP, media result, seleccion de filas, historial, filtros dependientes, formularios de edicion, archivos pendientes, previews y mensajes de operacion.
8. Ninguna accion de guardar, borrar, bind, unbind, sync o upload usara solo el `selectedCompanyId` leido al terminar. Capturara el contexto al iniciar y abortara si este cambia antes de confirmar o enviar.
9. Stores remotos y capacidades se cachearan por `connectionId` o `empresaId`, nunca en una lista global. Cambiar o rotar la conexion invalidara ese cache.
10. Products y Templates dejaran de cargar todas las tiendas al iniciar; cargaran `GET /stores?empresaId=...` al seleccionar la empresa.
11. Labels reemplazara `zkongStores` global por `providerStores` de la conexion activa de la empresa y no mezclara stores de conexiones diferentes en opciones de binding.
12. Files incorporara selector obligatorio de empresa y tienda mapeada. Eliminara la entrada libre de `merchantId` y `storeId` para el flujo normal; los identificadores avanzados solo podran existir en diagnostico restringido y auditado.
13. Companies dejara de representar una empresa como un store remoto ZKONG. El CRUD de empresa sera local y su panel `Proveedores ESL` administrara conexion y mapeos remotos por separado.
14. Settings conservara solo configuracion global de la plataforma. Cuenta, password, URL, idioma, merchant y store del proveedor se moveran a la conexion de la empresa.
15. Los nombres de servicios y tipos de frontend seran neutrales: `ProviderConnectionService`, `ProviderStore`, `ProviderContext`, `syncToProvider` y `publishToProvider`.

Patron minimo para evitar respuestas obsoletas:

```typescript
const requestCompanyId = this.companyContext.selectedCompanyId();
const requestGeneration = this.contextGeneration;
const result = await this.service.list(requestCompanyId);

if (
  requestGeneration !== this.contextGeneration ||
  requestCompanyId !== this.companyContext.selectedCompanyId()
) {
  return;
}

this.records.set(result);
```

Se preferira `switchMap` cuando el servicio conserve Observables de `HttpClient`; el guard de generacion sera necesario para flujos basados en Promises, imports y polling que no puedan cancelarse de forma confiable.

### 9.4 Estado esperado por pagina administrativa

| Pagina | Ajuste multiempresa requerido |
|---|---|
| Labels | Contexto compartido, stores/capacidades por empresa, cancelacion, limpieza de bind/import y rutas neutrales |
| Products | Tiendas por empresa, `publishToProvider`, cancelacion y limpieza de editor/import |
| Templates | IDs externos opacos, capacidades, listas por conexion y cancelacion de cargas |
| Access Points | Mostrar solo si hay capacidad, scope empresa/tienda y cancelar sync/asignacion al cambiar contexto |
| Files | Selector empresa/tienda, media por capacidad y sin IDs remotos libres en el flujo normal |
| Companies | Separar empresa local, conexion ESL y mapeos de stores remotos |
| Settings | Retirar credenciales globales del proveedor |
| Dashboard/Audit | Filtrar por empresa seleccionada o mostrar explicitamente vista global, sin mezclar ambos modos |

## 10. Diseno de frontend-customer

1. Crear `ProviderContextService` con cache por sesion y recarga tras login.
2. Sustituir `ZkongCredentialsService`; durante la migracion dejara de adjuntar credenciales y luego sera eliminado.
3. Migrar servicios a rutas neutrales y renombrar metodos `FromZkong`/`ToZkong`.
4. Sustituir `syncToZkong` por `publishToProvider` o `syncToProvider` en contratos publicos.
5. Sustituir tipos `ZkongStoreRecord` por `ProviderStore` y fuentes `zkong` por `provider`.
6. Ocultar templates, media, AP, refresh o acciones CRUD segun capacidades.
7. Mantener identificadores del fabricante solo como valores informativos `externalDisplayId`, nunca como campos requeridos por la UI general.
8. Eliminar la pagina de credenciales para clientes o reemplazarla por una pagina de estado de conexion de solo lectura.

### 10.1 Impacto y ajustes requeridos en DamaProductD

`DamaProductD` forma parte del alcance obligatorio porque extrae productos desde SAP Business One o Excel y los importa al backend Fast-Price. Aunque no se conecta directamente a la API ZKONG, su contrato actual esta acoplado al proveedor:

- Lee `Empresa.ZkongStoreId` de la respuesta de login.
- Agrega `zkongStoreId` a cada fila antes de importarla.
- Envia la bandera `syncToZkong` a `/articles/import`.
- Usa `SyncToZkong` en `ProductMappingConfig` y `syncToZkong` en `productMapping.json`.
- Sus modelos, logs y resumen de ejecucion mencionan ZKONG.

El ajuste requerido es neutralizar el cliente, no convertirlo en administrador de proveedores:

1. Mantener la empresa asociada al usuario autenticado como unico alcance de importacion. No agregar un selector de empresa salvo que en el futuro se autoricen usuarios multiempresa.
2. Eliminar la inyeccion de `zkongStoreId` en `Form1`; el backend resolvera la conexion activa y el mapeo de tienda de la empresa.
3. Sustituir `syncToZkong` por `publishToProvider` en el payload, configuracion y modelos. El backend aceptara ambos nombres durante la ventana de compatibilidad.
4. Sustituir `SyncToZkong` por `PublishToProvider` y migrar `productMapping.json` conservando lectura temporal del nombre anterior.
5. Dejar de depender de `FastPriceEmpresa.ZkongStoreId`, `MerchantId` y `AgencyId` para decidir el destino. Opcionalmente consumir `provider-context` para mostrar proveedor efectivo, estado y capacidades sin secretos.
6. Cambiar logs y resumen a terminos neutrales: `proveedor ESL`, `publicado`, `sincronizado` y `error de proveedor`.
7. Mantener `/articles/import` como endpoint de dominio neutral; su implementacion backend sera responsable de despachar al proveedor activo.
8. Si `publishToProvider=true` y la empresa no tiene conexion activa o no soporta publicacion de productos, mostrar el error normalizado y conservar claramente el resultado de importacion local.
9. No almacenar credenciales, IDs de conexion, URLs ni claves del proveedor en `dbsettings.json` o `productMapping.json`.

Compatibilidad: durante una version, el backend aceptara `syncToZkong` como alias de `publishToProvider` y DamaProductD aceptara ambas claves de configuracion, dando prioridad a la neutral. La aplicacion dejara de enviar `zkongStoreId` desde el primer release compatible con el dispatcher.

## 11. Seguridad y aislamiento

- Los secretos viven en backend. Preferencia: secret manager/KMS; alternativa transitoria: AES-256-GCM con clave maestra fuera de la base y rotacion versionada.
- Nunca guardar secretos nuevos en `provider_setting`, JSON plano, logs, auditoria, respuestas o navegador.
- Los endpoints de configuracion requieren administrador y validacion explicita de `empresaId`.
- Los endpoints customer ignoran cualquier `empresaId`, `connectionId` o credencial de proveedor no autorizados por el JWT.
- Aplicar allowlist de hosts por proveedor/region para evitar SSRF mediante `baseUrl` configurable; bloquear loopback, link-local y redes privadas salvo excepcion administrada.
- TLS obligatorio para conexiones externas.
- Cache de tokens segmentada por `connection_id + secret_version`, nunca solo por cuenta/URL.
- Redactar encabezados Authorization, cookies, passwords, API keys, tokens y campos definidos como secretos en el esquema.
- Limitar concurrencia y volumen por conexion para que una empresa no agote cuotas de otra.
- OAuth, cuando el proveedor lo soporte, se ejecuta como cliente confidencial en backend. No se exponen client secrets ni tokens al SPA.
- Registrar quien cambio, probo o activo una conexion y conservar antes/despues sin secretos.

## 12. Resiliencia y observabilidad

- Timeouts por operacion y adaptador.
- Reintentos solo para operaciones idempotentes o protegidas por clave de idempotencia.
- Backoff exponencial con jitter y respeto de `Retry-After`.
- Circuit breaker por `connection_id`, no global por proveedor.
- Cola persistente para cargas masivas; no usar solo mapas en memoria para trabajos que deben sobrevivir reinicios.
- Correlation ID de extremo a extremo.
- Metricas por proveedor y conexion: tasa de exito, latencia, timeouts, rate limit, profundidad de cola y antiguedad de ultima sincronizacion.
- Health global sin secretos y diagnostico detallado restringido.
- Si se incorporan webhooks, normalizarlos en un sobre CloudEvents y verificar firma, timestamp y proteccion contra replay.

## 13. Plan de implementacion

Este plan implementa una `V2 modular` sin bifurcar aplicaciones completas. Cuando se menciona V2 en este documento significa capa nueva de arquitectura y contrato sobre base de datos nueva `fast-price`, no un segundo backend/frontend en paralelo.

### Fase -1. Bootstrap de proyectos V2 en carpeta raiz

Objetivo: establecer una base limpia y gobernable para el programa V2.

- Crear carpeta `V2/` en la raiz con estructura de `apps`, `packages`, `infrastructure`, `scripts` y `docs`.
- Publicar blueprint de arquitectura, roadmap y plantilla de onboarding de proveedores.
- Definir convenciones de nombres, versionado y ownership por modulo.
- Definir politica de ramas, revisiones y criterios de merge para V2.

Criterio de salida: el equipo puede iniciar desarrollo paralelo de V2 con limites claros de arquitectura y gobierno tecnico.

### Fase 0. Contrato y caracterizacion de ZKONG

Objetivo: congelar el comportamiento que no debe cambiar.

- Inventariar todas las operaciones actuales y completar la matriz de capacidades ZKONG.
- Crear fixtures sanitizados de respuestas exitosas y errores.
- Agregar pruebas de caracterizacion para auth, stores, productos, labels, bind/unbind, templates, AP y media.
- Definir OpenAPI de rutas neutrales y esquemas Zod compartidos en backend.
- Definir codigos de error y estados canonicos.
- Definir SLO iniciales V2 (latencia p95, tasa de error, tiempo de recuperacion y exito de sync por proveedor).

Criterio de salida: las pruebas detectan cualquier diferencia del adaptador respecto al flujo actual.

### Fase 1. Persistencia multi-tenant y secretos (base de datos V2 `fast-price`)

- Crear la base de datos nueva `fast-price` y su esquema inicial V2.
- Crear migraciones para las tablas `esl_providers`, `esl_connections`, `esl_store_mappings`, `esl_resource_mappings`, `esl_operation_logs`, `esl_connection_audit_logs`.
- Sembrar `esl_providers(code='zkong')` con esquema y capacidades.
- Definir estrategia de carga inicial: `empty-start` o `bootstrap-etl` desde legado segun entorno (dev/qa/prod).
- Implementar cifrado o integracion con secret manager.
- Mantener `provider_setting` solo como puente temporal de lectura durante la transicion; nuevas escrituras van a `esl_connections`.
- Agregar indices operativos para consultas por `empresa_id`, `connection_id`, `resource_type`, `status`, `updated_at` y llaves de idempotencia.
- Definir estrategia de particion o archivado para `esl_operation_logs` cuando el volumen lo requiera.

Criterio de salida: V2 opera contra `fast-price`, cada empresa resuelve una conexion propia y los secretos no se devuelven al cliente.

### Fase 2. Nucleo de proveedores y adaptador ZKONG (backend V2)

- Crear `ProviderRegistry`, `ProviderResolver`, `ProviderDispatcher` y `ProviderOperationService`.
- Extraer el transporte y normalizacion actuales a `providers/adapters/zkong`.
- Implementar el contrato y la matriz de capacidades.
- Separar contexto, mapeo, auth/cache y errores de las reglas de negocio.
- Mantener fachadas legacy apuntando al dispatcher.
- Incorporar circuit breaker, retry con jitter y metricas por `connection_id`.
- Crear plantilla de scaffolding para proveedores nuevos basada en manual API (adaptador, schema, errores, pruebas).

Criterio de salida: las pruebas de caracterizacion pasan usando el adaptador y ninguna ruta nueva importa directamente `zkong.provider.js`.

### Fase 3. API y frontend-administrator (admin V2 por capacidades)

- Implementar catalogo, CRUD de conexiones, test, preflight, activate/deactivate y auditoria.
- Crear la vista `Proveedores ESL` por empresa.
- Renderizar configuracion dinamica y flujo de mapeo de tiendas.
- Mover la configuracion ZKONG global de Settings a conexiones por empresa.
- Crear `AdminCompanyContextService`, sincronizarlo con navegacion y aplicar scoping estricto a cada modulo operativo.
- Cancelar o descartar respuestas obsoletas y detener polling/jobs al cambiar de empresa.
- Migrar Companies, Files, Labels, Products, Templates y Access Points segun la matriz multiempresa.
- Agregar RBAC y pruebas de aislamiento entre empresas.
- Agregar controles de experiencia operativa: estados de degradacion, correlation ID visible y guia de accion para soporte.
- Implementar modulo CRM de incidencias ESL con filtros por empresa, proveedor, conexion, severidad y estado.

Criterio de salida: un administrador puede navegar rapidamente entre dos empresas, asignar y activar conexiones diferentes, y operar sin datos, stores, drafts, jobs ni credenciales cruzados.

### Fase 4. Rutas neutrales y frontend-customer (customer V2 sin secretos)

- Implementar `provider-context` y operaciones neutrales.
- Migrar labels, productos, templates, AP, media y handheld por bloques.
- Eliminar envio de credenciales desde el navegador.
- Condicionar UI por capacidades.
- Migrar DamaProductD a `publishToProvider`, retirar la inyeccion de `zkongStoreId` y neutralizar modelos, configuracion y logs.
- Agregar telemetria de uso de rutas legacy.
- Implementar feature flags por modulo para activar V2 gradualmente por empresa.

Criterio de salida: customer funciona sin claves `esl.customer.zkong.credentials` y sin llamar rutas con marca; DamaProductD importa y publica productos sin enviar campos especificos de ZKONG.

### Fase 4.1 DamaProductD V2 (cliente de importacion neutral)

- Publicar release de `DamaProductD` con contratos neutrales (`publishToProvider`) y fallback temporal de lectura de claves legacy.
- Retirar acoplamientos a `ZkongStoreId`, `MerchantId`, `AgencyId` y cualquier inferencia de destino fuera del backend.
- Incluir validaciones de capacidad y manejo de errores normalizados para escenarios `PROVIDER_NOT_CONFIGURED` y `PROVIDER_CAPABILITY_NOT_SUPPORTED`.
- Mantener pruebas de importacion local separadas de pruebas de publicacion remota para diagnostico claro.

Criterio de salida: DamaProductD opera como cliente de dominio (importador), no como cliente de proveedor.

### Fase 5. Segundo proveedor piloto

- Seleccionar un proveedor con documentacion API, sandbox y dispositivos de prueba.
- Completar checklist de onboarding y registrar esquema/capacidades.
- Implementar primero `testConnection`, stores, products y labels; ampliar segun soporte real.
- Ejecutar las mismas pruebas contractuales que ZKONG.
- Probar dos empresas simultaneas, una por proveedor.
- Verificar que el proveedor se integre solo mediante adaptador y registro, sin crear rutas por marca ni cambios de dominio.

Criterio de salida: ambos clientes operan en paralelo y agregar el adaptador no cambia los modulos de dominio ni componentes customer.

### Fase 6. Retiro de legado

- Medir cero consumo de rutas y campos legacy durante un periodo acordado.
- Retirar credenciales globales y rutas `/zkong`.
- Cambiar escritura dual a lectura exclusiva del modelo neutral.
- Eliminar columnas `zkong*` solo en una migracion posterior, con respaldo y verificacion.
- Actualizar imports Excel para usar `externalStoreId` y aliases temporales documentados.
- Cerrar deuda tecnica residual con checklist de codigo muerto, rutas obsoletas y llaves de configuracion antiguas.

Criterio de salida: busqueda de codigo no encuentra dependencias de fabricante fuera de adaptadores, migraciones historicas y pruebas propias del adaptador.

### Fase 7. Optimizacion y estabilidad post-cutover

- Ajustar indices y planes de consulta en `fast-price` segun trazas reales de produccion.
- Afinar lotes de sincronizacion por proveedor/cuenta para balancear throughput y limites remotos.
- Definir politicas de retencion para `esl_operation_logs` y `esl_connection_audit_logs`.
- Ejecutar simulaciones de carga y caos controlado (timeouts, rate limits, caidas parciales de proveedor).
- Consolidar panel de observabilidad con SLO, error budget y alertas accionables.
- Incorporar tableros CRM ejecutivos: empresas con incidentes activos, MTTR por proveedor y tendencia de exito de sincronizaciones.

Criterio de salida: V2 opera estable en produccion con SLO cumplidos y runbooks validados.

## 14. Estrategia de migracion sin interrupcion

1. Provisionar `fast-price` y desplegar esquema V2 completo.
2. Activar API neutral apuntando a V2, manteniendo legacy en modo compatibilidad.
3. Ejecutar `bootstrap-etl` opcional para empresas/productos/tiendas/labels si el entorno requiere continuidad de datos historicos.
4. Migrar frontend-administrator y despues frontend-customer a rutas neutrales V2.
5. Migrar DamaProductD a `publishToProvider` contra V2.
6. Validar reconciliacion por empresa: conteos e IDs de stores, productos, labels, templates, AP y bindings.
7. Ejecutar cutover definitivo de trafico a V2 y congelar escrituras legacy.
8. Retirar rutas/campos legacy por ventanas controladas.

Rollback: volver temporalmente el trafico a legacy solo si el cutover falla. Nunca borrar mapeos ni desvincular etiquetas como parte del rollback de software.

## 14.1 Por que no una V2 paralela completa de aplicaciones

No se recomienda levantar `backend-v2`, `frontend-customer-v2`, `frontend-administrator-v2` y `DamaProductD-v2` como soluciones separadas en este momento porque:

- Duplicaria costos de desarrollo, QA, despliegue, monitoreo y soporte.
- Exigiria sincronizacion bidireccional o migraciones repetidas durante meses.
- Aumentaria riesgo de drift funcional entre versiones y de incidentes por comportamientos inconsistentes.

La estrategia aprobada es `V2 por capas` en el mismo producto, con cortes de compatibilidad medibles y retiro de legado por evidencia de uso. Esta decision no impide usar una base de datos nueva `fast-price`; al contrario, la establece como plano de datos oficial de V2.

## 15. Pruebas requeridas

### Backend

- Contrato comun ejecutado contra cada adaptador.
- Resolucion correcta por empresa y rechazo cross-tenant.
- Una sola conexion activa por empresa bajo concurrencia.
- Cifrado, redaccion y rotacion de secretos.
- Validacion de URL y SSRF.
- Capacidades faltantes y errores normalizados.
- Idempotencia, timeout, retry, rate limit y circuit breaker.
- Backfill y lectura/escritura dual.
- Compatibilidad de rutas legacy.
- Pruebas de resiliencia por proveedor: timeout, retry, circuit breaker y recuperacion.
- Pruebas de carga en operaciones masivas con colas persistentes e idempotencia.

### Frontend-administrator

- Formulario dinamico por esquema.
- Secretos enmascarados y nunca rehidratados.
- Test obligatorio antes de activar.
- Preflight y confirmacion de cambio.
- Dos empresas con proveedores/configuraciones diferentes.
- Estados vacio, cargando, error, sin capacidad y conexion inactiva.
- Cambio rapido A-B-A con respuestas deliberadamente desordenadas; solo la ultima seleccion actualiza la vista.
- Persistencia del contexto entre paginas y restauracion segura desde query param/sesion.
- Limpieza de formularios, archivos, selecciones, resultados y polling al cambiar empresa.
- Stores, templates, AP, media y capacidades nunca se mezclan entre conexiones.
- Files exige empresa/tienda mapeada y no permite IDs remotos libres en el flujo normal.
- El intento de forzar por URL un `empresaId` o recurso no autorizado es rechazado por backend.

### Frontend-customer

- Resolucion de contexto desde JWT.
- No existe persistencia de credenciales de proveedor.
- Controles visibles segun capacidades.
- Operaciones neutrales para dos proveedores simulados.
- Mensajes por error normalizado y correlation ID.
- Flujos mobile/handheld sin asumir IDs ZKONG numericos.

### DamaProductD

- Login con usuario asociado a empresa y resolucion del proveedor exclusivamente en backend.
- Importacion local con `publishToProvider=false` sin requerir conexion ESL.
- Importacion con `publishToProvider=true` para dos empresas con proveedores distintos, usando usuarios separados y sin mezclar destinos.
- Ausencia de `zkongStoreId`, credenciales o IDs de conexion en el payload.
- Compatibilidad temporal de lectura de `syncToZkong` y prioridad de `publishToProvider`.
- Resumen correcto cuando la persistencia local tiene exito y la publicacion remota falla.
- Error neutral cuando no existe proveedor activo o no se soporta publicacion de productos.

### E2E

- Empresa A con ZKONG y empresa B con proveedor piloto en la misma ejecucion.
- Publicar producto, listar/sincronizar etiqueta, bind/unbind y verificar aislamiento.
- Rotar credencial de A sin afectar B.
- Deshabilitar una capacidad y comprobar degradacion funcional de UI.
- Simular timeout y rate limit sin duplicar operaciones.
- Validar cutover a V2 sobre `fast-price` sin perdida de aislamiento ni exposicion de secretos.

## 16. Criterios de aceptacion del requerimiento

1. El administrador asigna un proveedor a una empresa y activa la conexion despues de probarla.
2. Dos empresas pueden usar credenciales, endpoints y proveedores diferentes simultaneamente.
3. El backend selecciona el adaptador usando la empresa autenticada.
4. Un usuario customer no puede elegir otra conexion ni enviar credenciales propias para sobreescribirla.
5. Los secretos no aparecen en respuestas, navegador, logs ni auditoria.
6. Las rutas neutrales cubren las operaciones soportadas actuales.
7. ZKONG mantiene los flujos validados antes de la migracion.
8. La UI habilita funciones segun capacidades y no falla si una es opcional.
9. IDs externos aceptan texto opaco y se relacionan mediante mapeos por conexion.
10. Errores remotos se normalizan y conservan correlation ID.
11. Operaciones mutables reintentadas no generan duplicados.
12. Un segundo adaptador puede incorporarse sin modificar servicios de dominio ni paginas customer.
13. Existe preflight y rollback operativo para cambio de proveedor.
14. Las pruebas automatizadas demuestran aislamiento entre empresas.
15. DamaProductD importa productos sin campos ZKONG y el backend los publica mediante la conexion activa de la empresa autenticada.
16. frontend-administrator conserva un contexto de empresa coherente entre paginas y descarta respuestas, jobs y drafts del contexto anterior.
17. Ninguna lista o accion administrativa mezcla stores, recursos, capacidades o credenciales de conexiones pertenecientes a empresas distintas.
18. V2 opera sobre la base de datos nueva `fast-price` con tablas neutrales y sin columnas `zkong*` en el esquema V2.
19. V2 demuestra mejora operativa sobre V1 con SLO definidos, observabilidad por conexion y runbooks de recuperacion validados.
20. Las operaciones masivas de V2 son reintentables e idempotentes, y no dependen de estado en memoria para recuperarse de reinicios.
21. Con el manual API de un proveedor nuevo, el equipo puede integrar endpoints pertinentes mediante adaptador + schema + mapeos sin agregar rutas publicas por marca.
22. La parametrizacion de destino siempre se resuelve por empresa autenticada y conexion activa, no por valores libres enviados desde cliente.

## 17. Fuera de alcance inicial

- Dos proveedores activos simultaneamente dentro de una empresa.
- Seleccion de proveedor por etiqueta individual.
- Migracion fisica automatica de bindings entre fabricantes.
- Traduccion automatica de templates entre formatos propietarios.
- Compra, aprovisionamiento o firmware de dispositivos.
- Certificacion Bluetooth del hardware.
- Marketplace de adaptadores cargados dinamicamente en produccion.

La asignacion por tienda se evaluara despues del segundo proveedor. El esquema ya permite evolucionar agregando un alcance a la conexion, pero no debe habilitarse sin definir reglas de consistencia para productos, templates y operaciones masivas.

## 18. Riesgos y decisiones pendientes

| Riesgo/decision | Recomendacion |
|---|---|
| Secret manager disponible en despliegue | Confirmar antes de Fase 1; si no, implementar cifrado envelope transitorio |
| Cutover a base `fast-price` | Definir plan por entorno con checklist de validacion, ventanas y rollback controlado |
| Proveedor piloto | Exigir API documentada, sandbox, limites, webhooks y dispositivos de prueba |
| Flotas mixtas por tienda | Posponer; validar necesidad real despues del piloto |
| Templates incompatibles | Tratarlos como capacidad y recurso propietario mapeado, no como contrato universal |
| IDs/estados propietarios | Mantener valor remoto en metadata y exponer estado canonico |
| Trabajos masivos en memoria | Migrar a cola persistente antes de prometer recuperacion tras reinicio |
| Cambio de proveedor con labels vinculadas | Preflight obligatorio; ninguna desvinculacion automatica |
| Integridad de mapeo polimorfico | Revisar tras segundo adaptador y dividir tabla si las consultas lo justifican |

## 19. Referencias de industria

Estas referencias guian el diseno, pero no significan que las APIs propietarias de todos los fabricantes cumplan los mismos protocolos:

- [Bluetooth SIG Electronic Shelf Label Profile 1.0](https://www.bluetooth.com/specifications/specs/electronic-shelf-label-profile-1-0/): define como un cliente GATT controla y actualiza ESL mediante Bluetooth. Sirve para separar capacidades de dispositivo/protocolo de la API cloud de cada fabricante.
- [GS1 EPCIS 2.0 y CBV 2.0](https://www.gs1.org/standards/epcis): modelo interoperable para compartir que, cuando, donde, por que y como de productos y activos; incluye JSON/JSON-LD, API REST, datos de sensores y uso de identificadores GS1 Digital Link. Orienta IDs canonicos, ubicaciones, eventos y trazabilidad, sin obligar a implementar EPCIS completo en la primera fase.
- [OpenAPI Specification 3.1.1](https://spec.openapis.org/oas/v3.1.1.html): descripcion agnostica de APIs HTTP, schemas, seguridad y webhooks. Se usara para el contrato neutral y schemas discriminados de configuracion.
- [RFC 9457 - Problem Details for HTTP APIs](https://www.rfc-editor.org/rfc/rfc9457): formato `application/problem+json` para errores legibles por maquinas; reemplaza RFC 7807.
- [RFC 6749 - OAuth 2.0](https://www.rfc-editor.org/rfc/rfc6749): contempla client credentials para clientes confidenciales que actuan por cuenta propia. La autenticacion de proveedor debe ejecutarse en backend.
- [RFC 9700 / BCP 240 - OAuth 2.0 Security Best Current Practice](https://www.rfc-editor.org/rfc/rfc9700): practica vigente para TLS, minimo privilegio, proteccion de tokens y escenarios multi-proveedor; refuerza que los secretos deben permanecer en clientes confidenciales y no en SPA.
- [CloudEvents 1.0](https://cloudevents.io/): sobre comun para describir eventos de distintas fuentes. Es aplicable si nuevos proveedores notifican cambios por webhooks.

## 20. Definicion de terminado global

El programa multi-proveedor se considera terminado cuando ZKONG y un segundo proveedor pasan el mismo contrato automatizado, operan simultaneamente para empresas distintas, customer no contiene secretos ni consume rutas de fabricante, administrator gestiona conexiones por empresa, y toda dependencia de marca queda confinada a su adaptador, migraciones historicas y pruebas especificas.

Adicionalmente, la decision de arquitectura queda cerrada cuando:

- No existe backlog activo para crear aplicaciones paralelas V2 por separado.
- La base de datos neutral `fast-price` soporta onboardings de proveedor sin cambios de esquema por marca.
- La incorporacion de un nuevo proveedor se completa con adaptador + schema + capacidades + pruebas de contrato, sin cambios estructurales en modulos de dominio ni en pantallas customer.