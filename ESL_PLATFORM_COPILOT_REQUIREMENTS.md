# Requerimiento para GitHub Copilot — Plataforma Multi-Tenant y Multi-Proveedor de Gestión de Etiquetas Electrónicas (ESL)

## 1. Objetivo general

Evolucionar el proyecto existente hacia una **plataforma SaaS multi-tenant y multi-proveedor para administración y gestión de etiquetas electrónicas (ESL)**. Una misma empresa debe poder operar simultáneamente etiquetas de ZKONG y de otros fabricantes, sin exponer sus plataformas directamente a los clientes finales.

ZKONG será el primer adaptador, construido a partir de la funcionalidad probada en V1. No debe convertirse en el modelo de dominio ni en una restricción de una conexión por empresa.

La plataforma debe permitir que el propietario/administrador de la solución gestione múltiples empresas/clientes y que cada cliente administre exclusivamente sus propias:

- sucursales/localizaciones;
- etiquetas electrónicas (ESL);
- access points (AP);
- productos;
- templates;
- vinculaciones producto ↔ etiqueta;
- operaciones de actualización/refresco;
- usuarios y permisos.

V2 utilizará aplicaciones y base de datos nuevas dentro de la estructura `V2`, con un conjunto de datos de negocio vacío. El proyecto existente se audita únicamente para reutilizar comportamiento probado, contratos útiles, conocimiento de ZKONG y componentes compatibles. No se migrarán registros, IDs ni configuraciones operativas de V1 porque todo su contenido corresponde a pruebas.

---

# 2. Estructura actual esperada del proyecto

El repositorio contiene o contendrá como mínimo:

```text
/
├── frontend-customer/
├── frontend-administrator/
├── backend/
├── encriptar/
└── ...
```

### `frontend-customer`

Portal web para los clientes finales.

Responsabilidades:

- login;
- dashboard;
- administración de productos;
- administración de etiquetas;
- visualización y filtro del fabricante/proveedor de cada etiqueta;
- asignación de etiquetas;
- consulta de estado;
- administración de sucursales;
- templates disponibles;
- operaciones sobre etiquetas;
- visualización de errores y operaciones pendientes;
- auditoría de las operaciones que correspondan al cliente.

### `frontend-administrator`

Portal interno del propietario de la plataforma.

Responsabilidades:

- administrar empresas/clientes;
- administrar usuarios;
- administrar sucursales;
- administrar inventario global de ESL;
- asignar ESL a empresas;
- administrar proveedores;
- administrar múltiples conexiones de proveedor por empresa;
- administrar el adaptador e integración ZKONG;
- administrar templates;
- monitorear APs/ESLs;
- consultar logs y auditoría;
- administrar configuración;
- monitorear jobs y operaciones;
- controlar límites y capacidad contratada.

### `backend`

API principal Node.js.

Debe convertirse en la **capa de dominio, broker y abstracción** entre los portales y todos los proveedores ESL.

El frontend nunca debe conectarse directamente a ZKONG ni a otro proveedor.

### `encriptar`

Contiene actualmente un script Python relacionado con autenticación/encriptación para obtener los datos necesarios para conectarse al API ZKONG.

Copilot debe:

1. estudiar primero el script existente;
2. documentar exactamente qué hace;
3. identificar qué información devuelve;
4. identificar cómo se utiliza para obtener autenticación contra ZKONG;
5. evitar duplicar lógica;
6. migrar de forma controlada su flujo a Node.js con `node:crypto` cuando las pruebas de paridad lo validen;
7. mantener secretos fuera del código fuente.

No modificarlo ni reemplazarlo sin comprender primero su funcionamiento.

---

# 3. REGLA PRINCIPAL: AUDITAR ANTES DE IMPLEMENTAR

Antes de realizar cualquier cambio, Copilot debe analizar exhaustivamente:

## Backend

- estructura de carpetas;
- framework utilizado;
- módulos;
- controllers;
- services;
- repositories;
- DTOs;
- entidades/models;
- middlewares;
- guards;
- autenticación;
- autorización;
- configuración;
- variables de entorno;
- logging;
- manejo de errores;
- integración actual con ZKONG;
- tests;
- migrations;
- ORM/query builder utilizado.

## Frontends

Analizar ambos:

```text
frontend-customer
frontend-administrator
```

Revisar:

- framework y versión;
- estructura;
- routing;
- autenticación;
- guards;
- interceptors;
- componentes;
- servicios;
- manejo de estado;
- UI library;
- estilos;
- manejo de errores;
- configuración de environments;
- build;
- tests.

### Convencion obligatoria de componentes V2

En `frontend-customer-v2` y `frontend-administrator-v2`, cada componente debe organizarse en su propia carpeta y mantener sus responsabilidades separadas en archivos independientes:

- `nombre-componente.component.ts` para la logica y configuracion;
- `nombre-componente.component.html` para el template;
- `nombre-componente.component.css` para los estilos;
- `nombre-componente.component.spec.ts` para las pruebas unitarias.

No se permite incluir templates HTML ni estilos CSS inline dentro del archivo TypeScript del componente. Las pruebas deben permanecer junto al componente que validan y cada componente nuevo debe incluir cobertura de sus estados y comportamientos relevantes.

## Base de datos

V2 utilizará PostgreSQL con la nueva base `fast-price` y un schema versionado propio. La base V1 puede inspeccionarse para comprender relaciones o comportamientos, pero no es fuente de datos ni condiciona los nombres/tablas V2.

La inicialización de V2 debe crear únicamente estructura, catálogos técnicos y configuración no secreta. Empresas, usuarios, tiendas, productos, etiquetas, bindings y conexiones comienzan vacíos, salvo fixtures explícitos en ambientes de desarrollo/test.

---

# 4. REGLA CRÍTICA SOBRE LA BASE DE DATOS V2

La base `fast-price` es greenfield y constituye el único data plane de V2. Debe:

1. crear el modelo multi-tenant y multi-proveedor definido para V2;
2. utilizar UUID internos y mappings externos por conexión;
3. aplicar cambios mediante migraciones de esquema V2 versionadas;
4. sembrar solamente catálogos técnicos, incluyendo ZKONG sin credenciales;
5. mantener fixtures de prueba separados y prohibidos en producción;
6. no leer, copiar, transformar ni conciliar registros de V1.

No desarrollar ETL, backfills, dual-write, compatibilidad de IDs ni cutover de datos desde V1. La reutilización permitida es de código, conocimiento funcional y pruebas adaptadas al nuevo dominio.

---

# 5. Modelo conceptual multi-tenant

La plataforma debe tratar cada empresa como un **Tenant**.

Conceptualmente:

```text
Platform
│
├── Company / Tenant A
│   ├── Users
│   ├── Locations
│   ├── Products
│   ├── ESL Devices
│   ├── Access Points
│   ├── Templates
│   ├── Bindings
│   └── Operations
│
├── Company / Tenant B
│   ├── Users
│   ├── Locations
│   ├── Products
│   ├── ESL Devices
│   ├── Access Points
│   ├── Templates
│   ├── Bindings
│   └── Operations
│
└── Platform Administration
```

Un cliente jamás debe poder consultar o modificar información de otro tenant.

---

# 6. Aislamiento multi-tenant

El aislamiento debe implementarse principalmente en backend.

No confiar en:

```text
tenantId enviado por Angular
companyId enviado por el usuario
storeId enviado por el frontend
```

como mecanismo de seguridad.

El backend debe determinar el tenant a partir del usuario autenticado.

Flujo conceptual:

```text
JWT
 ↓
User
 ↓
Company/Tenant
 ↓
Allowed Locations
 ↓
Allowed Resources
```

Todos los queries que correspondan a recursos tenant-scoped deben aplicar el aislamiento correspondiente.

Ejemplo conceptual:

```sql
SELECT *
FROM products
WHERE company_id = :authenticatedCompanyId;
```

No permitir:

```text
GET /companies/{otroTenantId}/products
```

si el usuario no tiene autorización explícita para acceder a ese tenant.

---

# 7. Roles

Diseñar o adaptar el sistema existente para soportar como mínimo:

## Plataforma

### SUPER_ADMIN

Acceso total.

Puede:

- administrar empresas;
- administrar usuarios;
- administrar inventario global;
- administrar integraciones;
- administrar ZKONG;
- administrar templates globales;
- consultar auditoría;
- configurar plataforma.

## Cliente

### COMPANY_ADMIN

Puede administrar su empresa.

### COMPANY_OPERATOR

Puede administrar:

- productos;
- etiquetas;
- bindings;
- operaciones autorizadas.

### COMPANY_VIEWER

Solo lectura.

Si ya existe un modelo de roles en el proyecto, reutilizarlo y evolucionarlo.

---

# 8. Abstracción del proveedor ESL

NO acoplar el dominio de negocio directamente a ZKONG.

Crear una capa de abstracción conceptual:

```text
ESL Domain
    │
    ▼
Provider Broker / Dispatcher
    │
    ├── ZKONG Adapter
    ├── Provider B Adapter
    └── Future providers
```

Ejemplo conceptual:

```typescript
interface ESLProvider {
    authenticate(): Promise<void>;

    getDevices(...): Promise<ESLDevice[]>;

    getDevice(...): Promise<ESLDevice>;

    bindDevice(...): Promise<BindingResult>;

    batchBind(...): Promise<BatchOperationResult>;

    unbindDevice(...): Promise<OperationResult>;

    batchUnbind(...): Promise<BatchOperationResult>;

    refresh(...): Promise<OperationResult>;

    getTemplates(...): Promise<Template[]>;

    importTemplate(...): Promise<Template>;

    exportTemplate(...): Promise<Buffer>;

    enableTemplate(...): Promise<void>;

    disableTemplate(...): Promise<void>;

    getAccessPoints(...): Promise<AccessPoint[]>;

    getDeviceStatus(...): Promise<DeviceStatus>;
}
```

Los nombres pueden adaptarse al framework existente.

El objetivo es que el dominio no dependa de endpoints ZKONG.

## 8.1 Multiproveedor granular por etiqueta

Una empresa puede tener cero, una o varias conexiones activas, incluso varias cuentas del mismo proveedor. No debe existir una restricción de "una conexión activa por empresa".

```text
JWT -> companyId
Label -> connectionId -> providerId -> adapterKey
Binding -> hereda connectionId de Label
Product -> neutral; puede tener mappings en N conexiones
```

Reglas obligatorias:

- cada etiqueta pertenece a exactamente una conexión de proveedor a la vez;
- seleccionar una etiqueta determina el proveedor al cual se enviará la operación;
- el frontend no puede sobrescribir `connectionId`, `providerCode` ni credenciales en bind/unbind/refresh;
- el backend carga la etiqueta, valida tenant y obtiene su conexión persistida;
- antes del binding, el producto debe existir o publicarse en esa misma conexión;
- el mismo producto local puede vincularse con etiquetas de proveedores distintos mediante mappings independientes;
- cambiar una etiqueta de conexión exige un flujo auditado de unbind, reconciliación, remapeo y activación;
- un binding cruzado entre empresa, conexión, etiqueta, producto o tienda debe rechazarse.

Las operaciones sin etiqueta previa, como discovery o importación de inventario, reciben un `connectionId` explícito elegido de un catálogo autorizado devuelto por backend.

## 8.2 Broker de proveedores

El broker no será un proxy HTTP genérico. Debe resolver tenant/recurso/conexión, validar mappings y capacidades efectivas, cargar secretos server-side, seleccionar el adaptador desde un registry por `adapterKey`, normalizar DTOs/errores, aplicar resiliencia y registrar auditoría/métricas.

Los controladores y clientes específicos de cada fabricante viven dentro de su adaptador. No crear condicionales `if provider === ...` distribuidos por servicios de dominio o frontends.

---

# 9. Integración ZKONG

Utilizar como referencia la documentación proporcionada:

```text
Zkong Api 3.2.pdf
```

La documentación contiene, entre otros:

- autenticación;
- productos;
- ESL;
- binding;
- batch binding;
- unbinding;
- AP;
- estados;
- templates;
- importación de templates;
- exportación de templates;
- enable/disable de templates;
- stores;
- callbacks;
- operaciones relacionadas con permisos.

La documentación indica que existen operaciones de:

```text
Product synchronization
Equipment operation
Binding
Batch binding
Batch unbinding
AP management
ESL query/status
Template import
Template export
Template enable
Template disable
Store template query
```

No inventar endpoints que no estén documentados.

Cuando la API documentada no cubra una funcionalidad requerida, dejarla explícitamente marcada como:

```text
NOT_DOCUMENTED
```

y no simular una implementación.

---

# 10. Identificadores externos

Nunca utilizar directamente un ID ZKONG como PK principal del dominio.

Ejemplo:

```text
ESL
-----------------------
id                  UUID interno
company_id          UUID
location_id         UUID
connection_id       UUID de conexión ESL
provider             derivado de la conexión
provider_device_id   ID externo
barcode              ...
mac_address         ...
serial_number       ...
model                ...
status               ...
```

Lo mismo aplica para:

- merchantId;
- storeId;
- templateId;
- ESL ID;
- AP ID;
- cualquier identificador ZKONG.

Los identificadores externos deben ser texto opaco y estar acotados por `connection_id`. Esto permite que dos proveedores o cuentas reutilicen un valor sin colisión.

---

# 11. Inventario de etiquetas

Crear o evolucionar una entidad equivalente a:

```text
ESLDevice
```

Debe permitir conocer:

- propietario/tenant;
- ubicación;
- proveedor;
- conexión de proveedor;
- identificador externo;
- barcode;
- MAC;
- serial;
- modelo;
- tamaño;
- resolución;
- hardware type;
- estado;
- batería;
- estado de conexión;
- fecha de incorporación;
- fecha de asignación;
- fecha de instalación;
- estado de inventario.

Estados recomendados:

```text
AVAILABLE
RESERVED
ASSIGNED
INSTALLED
ONLINE
OFFLINE
DAMAGED
RETIRED
```

No introducir estados duplicados si ya existe un modelo equivalente.

---

# 12. Inventario global

El administrador de la plataforma debe poder manejar:

```text
Inventario global
│
├── Disponible
├── Reservado
├── Asignado
├── Instalado
├── Dañado
└── Retirado
```

Ejemplo:

```text
Total: 10,000 ESL

Cliente A: 1,000
Cliente B: 2,000
Cliente C: 500

Disponible: 6,500
```

La plataforma debe saber quién es el propietario lógico de cada dispositivo.

---

# 13. Locations / Stores

Una empresa puede tener múltiples ubicaciones:

```text
Company
│
├── Store A
├── Store B
└── Store C
```

Cada location debe poder tener un mapping de `storeId` por conexión de proveedor cuando corresponda.

Modelo conceptual:

```text
Location
-----------------
id
company_id
name
address
status

ProviderStoreMapping
-----------------
connection_id
location_id
provider_store_id
status
```

No asumir que `storeId` ZKONG es equivalente al ID interno.

---

# 14. Access Points

Administrar APs como recursos asociados a una ubicación.

Debe ser posible:

- listar;
- consultar estado;
- identificar MAC;
- conocer ubicación;
- consultar proveedor;
- conocer último estado conocido;
- detectar offline;
- detectar problemas de comunicación.

El documento ZKONG incluye operaciones para agregar/eliminar AP y consultar información/estado.

Implementarlas solamente después de verificar exactamente los endpoints y parámetros existentes.

---

# 15. Productos

El producto debe pertenecer al tenant:

```text
Company
   │
   └── Product
```

Debe contemplar como mínimo los campos que el proveedor maneja, según corresponda:

- barcode;
- SKU;
- product code;
- title;
- short title;
- category;
- brand;
- origin;
- unit;
- specification;
- original price;
- selling price;
- member price;
- stock;
- QR;
- NFC;
- promotion;
- custom fields.

El API ZKONG documentado contempla estos conceptos para el binding/importación de productos.

No crear todos los campos obligatoriamente si el proyecto existente tiene un modelo de producto diferente. Diseñar una extensión compatible.

---

# 16. Binding producto ↔ ESL

El binding debe ser una entidad propia de la plataforma.

Conceptualmente:

```text
Product
   │
   │ binding
   ▼
ESLDevice
```

Debe registrar:

- company;
- location;
- product;
- ESL;
- template;
- fecha de binding;
- usuario que ejecutó;
- proveedor;
- conexión de proveedor heredada de la ESL;
- estado;
- última operación;
- errores.

No depender únicamente del binding almacenado por ZKONG.

Tu base de datos debe mantener el estado lógico de la plataforma.

El producto es neutral. Al hacer binding, backend resuelve o crea su mapping externo dentro de la conexión de la etiqueta. Una etiqueta solo puede tener un binding lógico pendiente/activo, protegido con constraint/transacción e idempotencia.

---

# 17. Operaciones asíncronas

Las operaciones contra cualquier proveedor deben diseñarse como operaciones potencialmente asíncronas.

No asumir:

```text
request → ZKONG → ESL actualizada inmediatamente
```

Diseñar:

```text
API
 ↓
Operation
 ↓
Queue
 ↓
Worker
 ↓
Provider Broker y adapter correspondiente
 ↓
Result
 ↓
Database
```

Operaciones:

```text
BIND
UNBIND
BATCH_BIND
BATCH_UNBIND
REFRESH
UPDATE_PRICE
RESTART
FLASH
IMPORT_TEMPLATE
ENABLE_TEMPLATE
DISABLE_TEMPLATE
```

Solo implementar las que correspondan al API disponible.

---

# 18. Queue / Jobs

Si el backend ya tiene una solución de jobs/queue, reutilizarla.

Si no existe, evaluar una solución adecuada para AWS y Node.js, preferentemente desacoplada del request HTTP.

Para AWS, evaluar:

```text
SQS
```

como mecanismo de cola.

No introducir infraestructura innecesaria sin revisar primero la arquitectura existente.

Los jobs deben soportar:

- retry;
- exponential backoff;
- idempotencia;
- timeout;
- dead-letter queue;
- logging;
- correlation ID;
- tenant ID;
- provider;
- external resource ID.

---

# 19. Idempotencia

Las operaciones críticas deben ser idempotentes.

Ejemplo:

```text
bind device A to product B
```

Si el mismo job se ejecuta dos veces, no debe crear dos bindings lógicos.

Utilizar:

```text
idempotency_key
```

o constraint único equivalente.

---

# 20. Auditoría

Registrar operaciones importantes:

```text
AuditLog
-----------------
id
company_id
user_id
action
resource_type
resource_id
provider
provider_operation
request_id
correlation_id
result
error
created_at
```

Auditar como mínimo:

- login relevante;
- cambios de usuarios;
- cambios de roles;
- creación de empresa;
- asignación de ESL;
- binding;
- unbinding;
- cambios de precio;
- importación de templates;
- enable/disable de templates;
- cambios de configuración;
- operaciones administrativas.

No guardar secretos ni tokens en logs.

---

# 21. Autenticación ZKONG

Estudiar primero el contenido de:

```text
/encriptar
```

El script Python actual realiza el proceso necesario para obtener autenticación/conexión con ZKONG.

Antes de migrarlo:

- documentar flujo;
- identificar RSA/public key;
- identificar credenciales;
- identificar token;
- identificar expiración;
- identificar endpoints;
- determinar si puede integrarse en Node.js;
- determinar si existe una dependencia Python real.

Preferencia:

```text
Node.js backend
       │
       ▼
ZKONG Authentication Service
```

El script actual obtiene `/zk/user/getErpPublicKey`, decodifica la clave DER Base64 como SPKI, cifra la contraseña con RSA PKCS#1 v1.5 y llama `/zk/user/login` con `account`, `loginType: 3` y la contraseña cifrada.

Migrarlo al adaptador ZKONG con `node:crypto` (`createPublicKey`, `publicEncrypt`, `RSA_PKCS1_PADDING`) sin agregar una librería criptográfica salvo necesidad demostrada. El cache de autenticación debe aislarse por `connectionId`, nunca ser global. Mantener Python temporalmente como fallback y retirarlo después de pruebas unitarias, paridad Python/Node, autenticación live controlada y rollback documentado.

Si no, mantener el script Python como componente aislado hasta disponer de una justificación técnica para reemplazarlo.

---

# 22. Secret management

Nunca almacenar:

```text
password
token
private key
RSA secret
ZKONG credentials
RDS password
```

en:

```text
source code
Git
Angular
database
logs
```

Evaluar integración con:

```text
AWS Secrets Manager
```

o el mecanismo de secretos ya utilizado por el proyecto.

El frontend nunca debe conocer credenciales de ningún proveedor. Cada conexión debe usar `secret_ref` en AWS Secrets Manager o un sobre cifrado independiente con rotación y versión.

---

# 23. Templates

Crear una abstracción propia de templates.

Conceptualmente:

```text
Template
----------------
id
company_id nullable
name
description
provider
provider_template_id
width
height
resolution
hardware_type
scene
version
status
definition
preview
created_by
updated_by
```

Debe existir diferencia entre:

```text
GLOBAL TEMPLATE
```

y:

```text
TENANT TEMPLATE
```

El administrador puede publicar templates globales.

Los clientes pueden utilizar templates habilitados para ellos.

---

# 24. Template Designer

No asumir que la API ZKONG permite construir gráficamente un template mediante JSON.

La documentación disponible confirma:

- importación de templates;
- exportación;
- habilitación;
- deshabilitación;
- consulta.

Pero no documenta un endpoint genérico del tipo:

```text
create template from JSON elements
```

Por tanto:

1. primero exportar un template real desde ZKONG;
2. analizar el ZIP/formato real;
3. determinar si es viable generar archivos compatibles;
4. solamente después construir un editor visual.

El diseño interno de tu plataforma NO debe depender del formato propietario ZKONG.

Ejemplo:

```json
{
  "canvas": {
    "width": 250,
    "height": 122
  },
  "elements": [
    {
      "type": "text",
      "field": "itemTitle",
      "x": 10,
      "y": 10
    },
    {
      "type": "price",
      "field": "price",
      "x": 100,
      "y": 50
    }
  ]
}
```

Esto es un modelo conceptual, no una afirmación de que ZKONG acepte este JSON.

---

# 25. Provider Adapter

Crear una separación clara:

```text
domain/
providers/
    esl-provider.interface.ts
    adapter-registry.ts
    provider-dispatcher.service.ts

providers/zkong/
    zkong-auth.service.ts
    zkong-client.ts
    zkong-device.service.ts
    zkong-product.service.ts
    zkong-template.service.ts
    zkong-store.service.ts
    zkong-ap.service.ts
    zkong-mapper.ts
```

Adaptar esta estructura al framework real detectado durante la auditoría.

ZKONG conserva en V2 la funcionalidad comprobada en V1, pero solo detrás de este adaptador. Cada nuevo fabricante obtiene su propio módulo, esquema de configuración, mappers, cliente, normalizador de errores y pruebas de contrato.

---

# 26. API propia

El frontend debe consumir exclusivamente endpoints propios.

Ejemplos conceptuales:

```text
GET    /api/v1/customers
GET    /api/v1/locations
GET    /api/v1/products
GET    /api/v1/esl
POST   /api/v1/esl/assign
POST   /api/v1/esl/bind
POST   /api/v1/esl/batch-bind
POST   /api/v1/esl/unbind
GET    /api/v1/templates
POST   /api/v1/templates
POST   /api/v1/templates/:id/publish
GET    /api/v1/operations
```

El bind conceptual recibe `productId`, `labelIds`, `templateId` opcional e `idempotencyKey`; no recibe credenciales ni destino de proveedor. Un batch con etiquetas de varias conexiones se divide server-side en suboperaciones por conexión y devuelve resultados parciales bajo una correlación común.

Los endpoints finales deben seguir las convenciones existentes del backend.

---

# 27. Frontend Customer

Crear o evolucionar:

```text
frontend-customer/
```

Módulos sugeridos:

```text
Dashboard
Products
ESL Devices
Locations
Templates
Bindings
Operations
Users
Profile
```

Dashboard:

```text
Total ESL
Online
Offline
Available
Assigned
Products
Pending operations
Failed operations
```

Debe mostrar estados claros y no exponer IDs internos del proveedor salvo que sea necesario para soporte.

El cliente debe ver a qué proveedor pertenece cada etiqueta comprada/asignada y filtrar por proveedor. Al hacer binding selecciona producto y etiqueta; la etiqueta decide el destino. Las acciones no soportadas se controlan con capacidades efectivas devueltas por backend.

---

# 28. Frontend Administrator

Crear o evolucionar:

```text
frontend-administrator/
```

Módulos:

```text
Dashboard
Companies
Users
Locations
ESL Inventory
ESL Providers
Provider Connections
ZKONG Adapter Configuration
Templates
APs
Operations
Jobs
Audit
System Configuration
```

El administrador debe poder:

```text
Crear empresa
 ↓
Crear/asignar usuarios
 ↓
Crear ubicación
 ↓
Asignar ESL
 ↓
Asignar AP
 ↓
Configurar cero, una o varias conexiones de proveedor
 ↓
Provisionar
```

El administrador debe crear varias conexiones por empresa, probarlas, activarlas, rotar secretos, ver capacidad/salud y asignar inventario a una conexión. Desactivar una conexión debe mostrar etiquetas, bindings y operaciones afectadas.

El wizard de alta de empresa debe permitir seleccionar múltiples proveedores y repetir un proveedor para configurar varias cuentas. Este paso es opcional: la empresa se registra primero como entidad neutral y puede agregar conexiones después.

La creación de empresa y las llamadas externas de proveedores no deben formar una transacción distribuida. Cada conexión se guarda, prueba y activa de forma independiente. Si una falla, la empresa y las conexiones exitosas permanecen; el onboarding muestra el estado por conexión y permite reintentar sin duplicar registros.

---

# 29. Provisioning

Diseñar un flujo formal de provisioning.

Ejemplo:

```text
1. Registrar empresa
2. Crear usuario administrador
3. Crear ubicación
4. Registrar una o más conexiones de proveedor
5. Registrar/descubrir ESL
6. Importar ESL al inventario interno
7. Asignar cada ESL al tenant y a una conexión de proveedor
8. Asociar ESL con location
9. Registrar AP
10. Validar conectividad
11. Importar/publicar templates
12. Importar productos
13. Crear bindings
14. Verificar estado
```

El paso 4 acepta `0..N` conexiones y no define proveedor predeterminado a nivel empresa. Una empresa sin conexión queda en onboarding pendiente, no inválida. El resultado del alta debe separar el estado de la empresa del resultado individual de cada conexión (`draft`, `testing`, `action_required`, `ready`, `active`).

Cada paso debe poder fallar y ser reintentado.

No implementar un proceso monolítico imposible de reanudar.

---

# 30. Modelo comercial

La arquitectura debe permitir posteriormente manejar:

```text
Subscription
Plan
ESL quota
Location quota
User quota
Feature flags
```

Ejemplo:

```text
Plan Business
-----------------
max_esl = 5000
max_locations = 10
max_users = 50
templates = true
api_access = true
```

No es obligatorio implementar billing completo en la primera fase, pero el modelo debe evitar bloquearlo.

---

# 31. ZKONG como proveedor interno

La plataforma debe poder manejar la posibilidad de que una cuenta ZKONG sea utilizada para múltiples clientes.

También debe permitir que una empresa use múltiples cuentas/proveedores en paralelo. `ProviderAccount`/`ESLConnection` representa una conexión operativa, no un proveedor global elegido para la empresa.

Por tanto, evaluar:

```text
ProviderAccount
-----------------
id
provider
name
credentials_reference
status
license_limit
used_capacity
```

y relación:

```text
ProviderAccount
      │
      ├── Tenant A
      ├── Tenant B
      └── Tenant C
```

o, si la cuenta ZKONG requiere aislamiento por merchant/store:

```text
ProviderAccount
      │
      ├── Merchant
      │      ├── Tenant A
      │      └── Tenant B
      │
      └── Merchant
             └── Tenant C
```

Copilot debe verificar contra el API y el modelo real antes de fijar esta estructura.

---

# 32. Licenciamiento ZKONG

La documentación muestra que existen límites de cantidad de etiquetas vinculadas por merchant.

Esto debe tratarse como una restricción externa del proveedor.

Crear capacidad para registrar:

```text
provider_license_limit
provider_used_capacity
```

y evitar que el sistema prometa al cliente una capacidad que el proveedor no permite.

Cuando sea posible, mostrar:

```text
ESL contratadas
ESL asignadas
ESL disponibles
Límite del proveedor
```

---

# 33. Manejo de errores del proveedor

No devolver directamente al cliente mensajes técnicos crudos de ZKONG.

Crear un mapper:

```text
ZKONG error
      ↓
ProviderError
      ↓
DomainError
      ↓
Customer-safe message
```

Mantener el código original del proveedor en logs/auditoría.

Ejemplo:

```text
Provider:
13030

Internal:
ESL_BINDING_FAILED

Customer:
"No fue posible vincular la etiqueta. La etiqueta puede estar
fuera de cobertura o ya vinculada."
```

---

# 34. Observabilidad

Implementar:

- structured logging;
- correlation ID;
- request ID;
- tenant ID;
- provider operation ID;
- provider connection ID;
- métricas;
- health checks;
- errores;
- duración de llamadas externas;
- retries;
- jobs pendientes.

Nunca loggear:

- passwords;
- tokens;
- private keys;
- Authorization headers;
- credenciales.

---

# 35. Seguridad

Aplicar como mínimo:

- OWASP API Security;
- input validation;
- DTO validation;
- authorization server-side;
- tenant isolation;
- RBAC;
- rate limiting;
- CORS correcto;
- CSRF donde aplique;
- secure headers;
- secrets management;
- encryption in transit;
- encryption at rest;
- audit logs;
- SQL injection prevention;
- protección contra IDOR;
- protección contra mass assignment;
- validación de archivos;
- límites de upload;
- antivirus/scanning si se habilitan archivos externos.

---

# 36. Upload de templates

Si se implementa importación:

- validar MIME;
- validar extensión;
- limitar tamaño;
- almacenar temporalmente;
- escanear;
- no ejecutar archivos;
- no confiar en nombre de archivo;
- generar nombre interno;
- almacenar en S3 si la arquitectura lo requiere;
- registrar checksum;
- auditar usuario/tenant.

---

# 37. API versioning

Mantener:

```text
/api/v1
```

o el mecanismo de versionado que ya exista.

No romper contratos existentes.

---

# 38. Base de datos y migrations

Todas las modificaciones del schema PostgreSQL V2 deben hacerse mediante migrations versionadas.

No modificar producción manualmente.

Antes de crear una migration:

1. revisar la versión actual del schema V2;
2. evaluar relaciones, constraints e índices afectados;
3. evaluar compatibilidad entre releases V2;
4. crear migration reversible cuando sea posible;
5. validar instalación desde cero y actualización entre versiones V2 soportadas.

Estas son migraciones de estructura V2, no migraciones de datos desde V1.

---

# 39. Índices

Evaluar índices para:

```text
company_id
location_id
provider
provider_device_id
barcode
serial_number
mac_address
status
created_at
```

y combinaciones frecuentes.

Especialmente:

```text
(company_id, status)
(company_id, location_id)
(company_id, barcode)
```

No crear índices innecesarios; basarse en queries reales.

---

# 40. Concurrencia

Evitar doble asignación de una ESL.

Ejemplo:

```text
Usuario A → asigna ESL 001
Usuario B → asigna ESL 001
```

Debe ganar una sola operación.

Utilizar:

- unique constraints;
- transactions;
- optimistic locking;
- row locking;
- idempotency.

Según el caso.

---

# 41. Frontend security

El frontend no debe decidir:

```text
companyId
role
permissions
provider credentials
provider token
```

El backend debe ser la autoridad.

Los guards Angular son UX/security defense-in-depth, pero nunca sustituyen autorización backend.

---

# 42. Testing

Agregar o mantener:

## Unit tests

Para:

- services;
- mappers;
- provider adapter;
- authorization;
- tenant resolution;
- validation.

## Integration tests

Para:

- PostgreSQL;
- repositories;
- API;
- authentication.

## Provider tests

Mock de ZKONG:

```text
ZKONG success
ZKONG timeout
ZKONG 401
ZKONG 500
ZKONG business error
ZKONG rate limit
```

Agregar un adapter fake de Provider B para probar: misma empresa con dos proveedores activos, mismo producto mapeado en ambas conexiones, ruteo por etiqueta, rechazo de `connectionId` falsificado, batch con éxito parcial, aislamiento tenant/conexión y reconciliación de timeouts ambiguos sin bindings duplicados.

## E2E

Flujo mínimo:

```text
Admin crea empresa
 ↓
Admin crea usuario
 ↓
Admin configura dos conexiones y asigna cada ESL a una de ellas
 ↓
Cliente inicia sesión
 ↓
Cliente ve solamente sus ESL
 ↓
Cliente crea/importa producto
 ↓
Cliente realiza binding
 ↓
Backend genera job
 ↓
El adapter derivado de cada etiqueta ejecuta la operación
 ↓
Estado actualizado
```

---

# 43. Implementación limpia de V2 y reutilización selectiva

Copilot debe seguir esta estrategia:

No existe fase de migración de datos. V1 permanece como referencia de comportamiento y fuente de lógica ZKONG comprobada; V2 se instala con base limpia.

### Fase 0 — Discovery

No modificar código.

Entregar un reporte:

```text
PROJECT_STATUS.md
```

con:

- stack;
- arquitectura;
- módulos;
- DB;
- tablas;
- endpoints;
- auth;
- ZKONG integration;
- gaps;
- riesgos.

### Fase 1 — Foundation

- tenant resolution;
- roles;
- permissions;
- domain model;
- migrations;
- provider abstraction;
- múltiples conexiones activas por empresa;
- asignación de conexión por etiqueta y constraints de binding.

### Fase 2 — ZKONG Adapter

- authentication;
- devices;
- stores;
- products;
- bindings;
- templates;
- APs;
- status.
- migración de autenticación Python a Node con paridad y fallback controlado.

### Fase 2B — Multi-provider routing

- adapter registry y broker;
- ruteo por conexión persistida en la etiqueta;
- mappings de producto/tienda por conexión;
- adapter fake de segundo proveedor y pruebas de aislamiento.

### Fase 3 — Admin Portal

- companies;
- users;
- inventory;
- provisioning;
- providers.

### Fase 4 — Customer Portal

- dashboard;
- products;
- ESL;
- locations;
- templates;
- bindings.

### Fase 5 — Async operations

- queue;
- workers;
- retry;
- idempotency;
- audit.

### Fase 6 — Templates

Primero analizar formato real de exportación ZKONG.

Después decidir si se puede implementar diseñador visual.

### Fase 7 — Hardening

- security;
- observability;
- performance;
- testing;
- documentation.

---

# 44. Regla de implementación para Copilot

Antes de escribir código, Copilot debe:

1. inspeccionar el repositorio;
2. identificar qué existe;
3. identificar qué falta;
4. evitar duplicaciones;
5. explicar brevemente el plan;
6. implementar por fases;
7. mantener compilación/build funcionando;
8. ejecutar tests;
9. crear migrations;
10. actualizar documentación.

No realizar una reescritura masiva.

No eliminar código existente salvo que exista una razón documentada.

No inventar endpoints ZKONG.

No inventar tablas existentes.

No inventar credenciales.

No inventar funcionalidades no soportadas por la documentación.

---

# 45. Definition of Done

Una funcionalidad se considera terminada cuando:

- backend implementado;
- validación implementada;
- autorización implementada;
- tenant isolation verificado;
- migration creada cuando corresponda;
- tests agregados;
- logs adecuados;
- errores controlados;
- frontend conectado;
- documentación actualizada;
- build exitoso;
- tests exitosos.

---

# 46. Primera tarea que debe ejecutar Copilot

NO empezar creando nuevas tablas o módulos inmediatamente.

Primero ejecutar una auditoría completa.

Crear:

```text
docs/PROJECT_STATUS.md
```

Debe contener:

```text
1. Stack actual
2. Arquitectura actual
3. Estructura de carpetas
4. Backend
5. frontend-customer
6. frontend-administrator
7. Base de datos
8. Tabla empresas
9. Relación empresas ↔ usuarios
10. Autenticación
11. Roles
12. ZKONG integration existente
13. Script encriptar
14. Variables de entorno
15. AWS/RDS
16. Migrations
17. Tests
18. Gaps
19. Riesgos
20. Plan de implementación
```

No comenzar la siguiente fase hasta haber documentado correctamente el estado actual.

---

# 47. Entregables esperados

Durante la implementación mantener documentación:

```text
docs/
├── PROJECT_STATUS.md
├── ARCHITECTURE.md
├── MULTI_TENANCY.md
├── SECURITY.md
├── ZKONG_INTEGRATION.md
├── ESL_DOMAIN.md
├── TEMPLATE_ARCHITECTURE.md
├── PROVISIONING.md
├── OPERATIONS.md
├── DATABASE.md
├── API.md
└── DEPLOYMENT.md
```

---

# 48. Arquitectura objetivo

La arquitectura objetivo conceptual es:

```text
                       ┌──────────────────────┐
                       │      Customers       │
                       └──────────┬───────────┘
                                  │
                                  ▼
                    ┌──────────────────────────┐
                    │   frontend-customer      │
                    └────────────┬─────────────┘
                                 │
                                 │
                       ┌─────────▼─────────┐
                       │                   │
                       │   Backend API     │
                       │     Node.js       │
                       │                   │
                       └─────────┬─────────┘
                                 │
       ┌─────────────────────────┼──────────────────────────┐
       │                         │                          │
       ▼                         ▼                          ▼
 Tenant Domain             ESL Domain                Product Domain
       │                         │                          │
       └─────────────────────────┼──────────────────────────┘
                                 │
                                 ▼
                         Provider Broker
                         ┌───────┴────────┐
                         ▼                ▼
                     ZKONG Adapter     Provider B Adapter
                         │                │
                         ▼                ▼
                     ZKONG Cloud API   Provider B API
                         └───────┬────────┘
                             ▼
                         AP / ESL Hardware


                    ┌──────────────────────────┐
                    │ frontend-administrator   │
                    └────────────┬─────────────┘
                                 │
                                 ▼
                          Backend Admin APIs
```

---

# 49. Principio de negocio fundamental

La plataforma propia es el **sistema de registro de negocio**.

Cada fabricante ESL es un **sistema externo de ejecución/provisión de hardware**.

Por tanto:

```text
Nuestra DB
    =
    verdad comercial

Proveedores ESL
    =
    proveedor operativo externo
```

La plataforma debe poder continuar funcionando como sistema administrativo aunque temporalmente ZKONG esté:

- caído;
- lento;
- sin conexión;
- rechazando operaciones;
- con rate limit.

Las operaciones deben quedar registradas como pendientes/fallidas y ser reintentables.

---

# 50. Resultado esperado

Al finalizar las fases iniciales, el administrador debe poder:

```text
Crear empresa
    ↓
Crear usuarios
    ↓
Crear sucursal
    ↓
Registrar/asignar ESL
    ↓
Registrar AP
    ↓
Configurar una o más conexiones de proveedor
    ↓
Provisionar
```

Y el cliente debe poder:

```text
Login
 ↓
Dashboard
 ↓
Productos
 ↓
Etiquetas
 ↓
Asignar etiqueta
 ↓
Seleccionar template
 ↓
Actualizar producto/precio
 ↓
Enviar actualización
 ↓
Ver estado de operación
```

Todo esto debe ocurrir desde los portales propios, sin requerir que el cliente acceda directamente al portal de ningún fabricante.

---

# 51. Consideración especial sobre el API ZKONG

La documentación disponible es la versión:

```text
ZKONG API 3.2
Fecha indicada en el documento: 2024-04-10
```

Copilot debe tratar esta documentación como la referencia disponible para la implementación, pero debe distinguir entre:

```text
DOCUMENTADO
```

y:

```text
NO DOCUMENTADO
```

Si una operación necesaria no está documentada:

1. no inventarla;
2. documentar el gap;
3. buscar si ya existe implementación en el repositorio;
4. dejar una interfaz/abstracción preparada;
5. solicitar confirmación o documentación adicional cuando sea necesario.

---

# 52. Instrucción final para Copilot

Actúa como **Software Architect + Senior Full Stack Engineer + AWS Engineer + Security Engineer**.

No hagas una implementación superficial.

Primero comprende el proyecto existente.

Después evoluciona la plataforma hacia una arquitectura:

```text
Multi-Tenant
Secure
Provider-Agnostic
Event/Job Oriented
Auditable
Scalable
AWS-ready
```

La prioridad es preservar el trabajo existente y evolucionarlo de forma incremental.

La solución debe estar preparada para administrar:

```text
N empresas
×
N sucursales
×
N productos
×
N etiquetas ESL
```

sin mezclar información entre clientes.

La arquitectura debe permitir que mañana se pueda reemplazar o agregar un proveedor ESL sin reescribir el dominio principal.

La cardinalidad objetivo incluye `N conexiones de proveedor por empresa`, `N etiquetas por conexión` y `N mappings de producto por conexión`.

**No implementar funcionalidades ficticias. No asumir el formato interno de templates ZKONG. No exponer credenciales ZKONG. No confiar en tenant IDs enviados por el frontend. No modificar producción directamente.**

Empieza exclusivamente con:

```text
FASE 0 — DISCOVERY / AUDITORÍA
```

y genera:

```text
docs/PROJECT_STATUS.md
```

Antes de pasar a la implementación, utiliza ese documento como base para determinar las siguientes modificaciones reales necesarias en el repositorio.
